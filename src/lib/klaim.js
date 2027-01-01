// Klaim garansi (permintaan owner, 2 Jan 2027).
//
// Transaksi yang diklaim TIDAK diubah angkanya. Klaim = transaksi baru
// (`{id asal}-K1`, `-K2`, …) yang menempel lewat `klaimDari` + `klaimKe`, jadi
// omset, modal, margin & poin teknisinya masuk di bulan klaimnya selesai. Di
// transaksi asal hanya ada penandanya:
//   klaim: { K1: { id, tanggal, keluhan, hasil: proses|selesai|batal|refund, selesai, part } }
//
// 1. Tanpa tambah modal : biaya 0, modal 0 — hanya riwayat.
// 2. Tambah modal       : sparepart dari stok mengurangi margin teknisinya.
// 3. Full refund        : pembayaran minus sebesar yang dulu dibayar, dibagi ke
//    teknisi menurut biaya pengerjaan aslinya.
//
// Sparepart lama yang dilepas & diretur: jadi catatan stok tanpa uang keluar
// (`stokAwal`, nilainya = modal dulu) yang diajukan ke O&S, dan nilainya
// mengurangi modal klaim (`bekas` di pekerjaan, modalStok bisa minus). Kalau O&S
// menolak, nilainya jadi biaya pekerjaan lagi (tolakRetur di lib/retur.js).
//
// Masa garansi tetap ikut transaksi asal. Setelah full refund, garansinya berakhir.
import { db } from '@/lib/firebase'
import { dbWarm } from '@/lib/firebase-warm'
import { collection, deleteField, doc, getDoc, getDocs, updateDoc, writeBatch } from 'firebase/firestore'
import { AKUN_STOK, BELUM_BERES, KATEGORI_STOK } from '@/lib/stok'
import { simpanBiaya } from '@/lib/operasional'
import { namaSparepart } from '@/lib/daftarUnit'
import { bucketDariSlotPembayaran, catatSelisihBucket } from '@/lib/keuanganHarian'
import { catatRekap } from '@/lib/rekapBulanan'
import { arsipkanKeWarm } from '@/lib/simpanArsip'
import { segarkanRingkas } from '@/lib/daftarRingkas'
import { tanggalWIB } from '@/lib/tanggal'

const angka = (n) => Number(n) || 0
const jumlah = (l) => l.reduce((s, x) => s + angka(x.nilai), 0)
export const HASIL_KLAIM = { proses: 'Sedang diproses', selesai: 'Selesai', batal: 'Batal', refund: 'Full refund' }
export const daftarKlaim = (t) => Object.entries(t?.klaim || {}).map(([ke, k]) => ({ ke, ...k })).sort((a, b) => Number(a.ke.slice(1)) - Number(b.ke.slice(1)))
export const klaimBerjalan = (t) => daftarKlaim(t).find((k) => k.hasil === 'proses')
export const sudahRefund = (t) => daftarKlaim(t).some((k) => k.hasil === 'refund')
export const nilaiBekas = (p) => jumlah(p?.bekas || [])

// Transaksi bisa sedang di Hot atau sudah di Warm.
const cari = async (id) => {
  for (const [d, sumber] of [[db, 'hot'], [dbWarm, 'warm']]) {
    const ref = doc(d, 'transaksi', id)
    const s = await getDoc(ref)
    if (s.exists()) return { ref, data: s.data(), sumber, d }
  }
  return null
}
const isiPekerjaan = async (d, id) => (await getDocs(collection(d, 'transaksi', id, 'pekerjaan'))).docs.map((x) => ({ id: x.id, ...x.data() }))

// Sparepart yang sekarang terpasang dari satu pekerjaan asal: [{ kunci, nama, qty,
// nilai, idStok? }]. Kalau sudah pernah diklaim, ikut keadaan setelah klaim terakhir.
// Sebelum 2027 sparepart dibeli langsung, jadi nilainya dari modal TF / cash.
const partTerpasang = (asal, p) => {
  const terakhir = daftarKlaim(asal).filter((k) => k.part?.[p.id]).pop()
  if (terakhir) return terakhir.part[p.id]
  const stok = (p.stokDipakai || []).map((x) => ({ kunci: `${p.id}-${x.id}`, nama: x.nama, qty: x.qty, nilai: x.nilai, idStok: x.id }))
  const beli = (asal.tanggalMasuk || '') < '2027-01-01' ? angka(p.modalTF) + angka(p.modalCash) : 0
  const bagian = namaSparepart(p.subKategori) || p.subKategori || p.kategori || 'Sparepart'
  return [...stok, ...(beli > 0 ? [{ kunci: `${p.id}-beli`, nama: `${bagian} ${asal.merk || ''}`.trim(), qty: 1, nilai: beli }] : [])]
}

const pekerjaanKlaim = (asal, p) => ({
  teknisi: p?.teknisi || '', kategori: p?.kategori || 'Lain-lain', subKategori: p?.subKategori || '', rincian: 'Klaim garansi',
  garansi: '', tanggalSelesai: '', modalTF: 0, tanggalTF: '', modalCash: 0, biayaDeal: 0, margin: 0,
  ...(p ? { pekerjaanAsal: p.id, partLama: partTerpasang(asal, p) } : {}),
})

// Membuka klaim. Mengembalikan id transaksi klaimnya.
export async function bukaKlaim({ id, keluhan, idPekerjaan }) {
  const a = await cari(id)
  if (!a) throw new Error('Transaksinya tidak ditemukan.')
  if (klaimBerjalan(a.data)) throw new Error('Transaksi ini masih punya klaim yang sedang diproses.')
  if (sudahRefund(a.data)) throw new Error('Transaksi ini sudah full refund.')
  const pekerjaan = await isiPekerjaan(a.d, id)
  const ke = `K${Math.max(0, ...daftarKlaim(a.data).map((k) => Number(k.ke.slice(1)))) + 1}`
  const idKlaim = `${id}-${ke}`
  const hariIni = tanggalWIB()
  const t = a.data
  const salin = Object.fromEntries(['kodeToko', 'karyawan', 'sapaan', 'namaPelanggan', 'noHp', 'alamat', 'kecamatan', 'kabupaten', 'jenisUnit', 'merk', 'kelengkapan']
    .map((k) => [k, t[k] ?? '']))
  const penanda = { [`klaim.${ke}`]: { id: idKlaim, tanggal: hariIni, keluhan, hasil: 'proses' } }
  const batch = writeBatch(db)
  batch.set(doc(db, 'transaksi', idKlaim), {
    ...salin, kodeService: idKlaim, kerusakan: keluhan, status: 'Masih Proses', tanggalMasuk: hariIni,
    klaimDari: id, klaimKe: ke, klaimDibayar: angka(t.bayarCash) + angka(t.nominalTF), klaimGaransi: t.garansiHinggaTanggal || '',
  })
  batch.set(doc(collection(db, 'transaksi', idKlaim, 'pekerjaan')), pekerjaanKlaim(t, pekerjaan.find((p) => p.id === idPekerjaan) || pekerjaan[0]))
  if (a.sumber === 'hot') batch.update(a.ref, penanda)
  else await updateDoc(a.ref, penanda)
  await batch.commit()
  if (a.sumber === 'hot') await segarkanRingkas({ ...t, id })
  return idKlaim
}

// Klaim selesai / batal / dibuka lagi: tandai di transaksi asalnya.
export async function tandaiKlaim(trx, hasil) {
  const a = await cari(trx.klaimDari)
  if (!a) return
  const dasar = `klaim.${trx.klaimKe}`
  const isi = { [`${dasar}.hasil`]: hasil, [`${dasar}.selesai`]: hasil === 'proses' ? '' : tanggalWIB() }
  if (hasil === 'selesai') {
    const part = {}
    ;(await isiPekerjaan(db, trx.id)).filter((p) => p.pekerjaanAsal).forEach((p) => {
      const lepas = (p.bekas || []).map((x) => x.kunci)
      part[p.pekerjaanAsal] = [
        ...(part[p.pekerjaanAsal] || []), ...(p.partLama || []).filter((x) => !lepas.includes(x.kunci)),
        ...(p.stokDipakai || []).map((x) => ({ kunci: `${p.id}-${x.id}`, nama: x.nama, qty: x.qty, nilai: x.nilai, idStok: x.id })),
      ]
    })
    isi[`${dasar}.part`] = part
  }
  await updateDoc(a.ref, isi)
  // Sudah refund: garansinya berakhir, jadi tidak ada alasan lagi tinggal di Hot.
  if (hasil === 'refund') {
    await updateDoc(a.ref, { garansiHinggaTanggal: '' })
    if (a.sumber === 'hot') await arsipkanKeWarm(trx.klaimDari, (await getDoc(a.ref)).data())
  } else if (a.sumber === 'hot') await segarkanRingkas({ ...a.data, id: trx.klaimDari })
}

// Transaksi klaimnya dihapus: penandanya hilang, garansinya kembali seperti semula.
export async function hapusTandaKlaim(trx) {
  const a = await cari(trx.klaimDari)
  if (!a) return
  const refund = a.data.klaim?.[trx.klaimKe]?.hasil === 'refund'
  await updateDoc(a.ref, { [`klaim.${trx.klaimKe}`]: deleteField(), ...(refund ? { garansiHinggaTanggal: trx.klaimGaransi || '' } : {}) })
  if (a.sumber === 'hot') await segarkanRingkas({ ...a.data, id: trx.klaimDari })
}

// ---------- Sparepart lama yang dilepas ----------
export async function returBekas({ trx, pekerjaan, part }) {
  const sumber = part.idStok ? (await getDoc(doc(db, 'biayaOperasional', part.idStok))).data() : null
  const tanggal = tanggalWIB()
  const rid = `r${Date.now().toString(36)}${Math.random().toString(36).slice(2, 6)}`
  await simpanBiaya(null, {
    ...KATEGORI_STOK, kodeToko: trx.kodeToko, akun: AKUN_STOK, tanggal, jumlah: part.nilai, cash: 0, tfPusat: 0, nonTunai: true, stokAwal: true,
    sub: sumber?.sub || '', stokNama: part.nama, stokQty: part.qty, keterangan: `Dilepas dari klaim ${trx.namaPelanggan || ''}`.trim(),
    ...(sumber?.beliDi ? { beliDi: sumber.beliDi } : {}), ...(sumber?.stokJenis ? { stokJenis: sumber.stokJenis } : {}),
    stokRetur: { [rid]: {
      qty: part.qty, nilai: part.nilai, tanggal, alasan: 'cacat', status: 'diajukan', klaim: true, trx: trx.id, nama: trx.namaPelanggan || '', merk: trx.merk || '',
      kerja: { id: trx.id, teknisi: pekerjaan.teknisi || '', kategori: pekerjaan.kategori || '', jenisUnit: trx.jenisUnit || '' },
    } },
  }, {
    ref: doc(db, 'transaksi', trx.id, 'pekerjaan', pekerjaan.id),
    ubah: (p, id) => {
      if ((p.bekas || []).some((x) => x.kunci === part.kunci)) throw new Error('Sparepart ini sudah ditandai retur.')
      return { bekas: [...(p.bekas || []), { id, kunci: part.kunci, nama: part.nama, qty: part.qty, nilai: part.nilai }], modalStok: angka(p.modalStok) - part.nilai, margin: angka(p.margin) + part.nilai }
    },
  })
}

// Tidak jadi diretur. tanpaPekerjaan: pekerjaannya ikut dihapus / sudah di Warm.
export async function batalBekas({ idTrx, pekerjaan, bekas, tanpaPekerjaan }) {
  const s = await getDoc(doc(db, 'biayaOperasional', bekas.id))
  if (!s.exists()) return
  const b = s.data()
  if (Object.keys(b.stokPakai || {}).length || Object.values(b.stokRetur || {}).some((r) => !BELUM_BERES.includes(r.status))) {
    throw new Error(`Retur ${bekas.nama} sudah ada hasilnya. Buka lagi dulu returnya di Stok.`)
  }
  await simpanBiaya({ id: s.id, ...b }, null, tanpaPekerjaan ? undefined : {
    ref: doc(db, 'transaksi', idTrx, 'pekerjaan', pekerjaan.id),
    ubah: (p) => ({ bekas: (p.bekas || []).filter((x) => x.id !== bekas.id), modalStok: angka(p.modalStok) + bekas.nilai, margin: angka(p.margin) - bekas.nilai }),
  })
}
export const batalSemuaBekas = async (pekerjaan) => {
  for (const p of pekerjaan) for (const bekas of p.bekas || []) await batalBekas({ pekerjaan: p, bekas, tanpaPekerjaan: true })
}

// ---------- Full refund ----------
// Yang bisa dikembalikan: { nominal, part: [{ ...part, pekerjaanAsal }] }.
export async function siapkanRefund(trx) {
  const a = await cari(trx.klaimDari)
  if (!a) throw new Error('Transaksi asalnya tidak ditemukan.')
  const [asal, klaim] = await Promise.all([isiPekerjaan(a.d, trx.klaimDari), isiPekerjaan(db, trx.id)])
  const sudah = klaim.flatMap((p) => (p.bekas || []).map((x) => x.kunci))
  return {
    nominal: angka(a.data.bayarCash) + angka(a.data.nominalTF), asal, klaim, dataAsal: a.data,
    part: asal.flatMap((p) => partTerpasang(a.data, p).filter((x) => !sudah.includes(x.kunci)).map((x) => ({ ...x, pekerjaanAsal: p.id }))),
  }
}

// Mencatat uang yang dikembalikan & sparepart yang diretur. Aman diulang kalau
// terputus di tengah. Mengembalikan data transaksi klaim terbaru; penutupannya
// (status Selesai) lewat ubahStatusHot.
export async function catatFullRefund({ trx, via, kunciRetur }) {
  const { nominal, asal, klaim, dataAsal, part } = await siapkanRefund(trx)
  if (!(nominal > 0)) throw new Error('Transaksi asalnya belum pernah dibayar, jadi tidak ada uang yang dikembalikan.')
  const hariIni = tanggalWIB()
  // Uangnya dibagi menurut biaya pengerjaan aslinya: 1 unit 2 teknisi tetap adil.
  const total = asal.reduce((s, p) => s + angka(p.biayaDeal), 0)
  const bagian = asal.map((p) => Math.round(nominal * (total ? angka(p.biayaDeal) / total : 1 / asal.length)))
  if (bagian.length) bagian[0] += nominal - bagian.reduce((s, n) => s + n, 0)
  const batch = writeBatch(db)
  const tujuan = {}
  asal.forEach((p, i) => {
    const ada = klaim.find((k) => k.pekerjaanAsal === p.id)
    const idBaru = ada?.id || `refund-${p.id}`
    tujuan[p.id] = { id: idBaru, teknisi: p.teknisi || '', kategori: p.kategori || '' }
    const modal = angka(ada?.modalTF) + angka(ada?.modalCash) + angka(ada?.modalStok)
    const isi = { teknisi: p.teknisi || '', biayaDeal: -bagian[i], margin: -bagian[i] - modal, rincian: 'Full refund' }
    if (ada) batch.update(doc(db, 'transaksi', trx.id, 'pekerjaan', idBaru), isi)
    else batch.set(doc(db, 'transaksi', trx.id, 'pekerjaan', idBaru), { ...pekerjaanKlaim(dataAsal, p), ...isi })
  })
  const slotLama = trx.pembayaranSlot || []
  const slot = [...slotLama.filter((s) => angka(s.nominal) > 0), { nominal: -nominal, via, tanggal: hariIni }]
  const dari = (cash) => slot.filter((s) => (s.via === 'Cash') === cash).reduce((s, x) => s + angka(x.nominal), 0)
  const uang = {
    pembayaranSlot: slot, bayarCash: dari(true), nominalTF: dari(false), tanggalBayar: hariIni,
    bayarVia: [...new Set(slot.filter((s) => s.via !== 'Cash').map((s) => s.via))].join(', '), refund: { nominal, via, tanggal: hariIni },
  }
  batch.update(doc(db, 'transaksi', trx.id), uang)
  await batch.commit()
  const baru = { ...trx, ...uang }
  await catatSelisihBucket(trx.kodeToko, bucketDariSlotPembayaran(slotLama), bucketDariSlotPembayaran(slot))
  for (const x of part.filter((y) => kunciRetur.includes(y.kunci))) {
    await returBekas({ trx, pekerjaan: tujuan[x.pekerjaanAsal], part: x })
  }
  catatRekap({ id: trx.id, trx: baru })
  return baru
}
