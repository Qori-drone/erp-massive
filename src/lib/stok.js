// Stok sparepart (permintaan owner, 27 Des 2026).
//
// Tidak ada koleksi stok terpisah: SATU BELANJA STOK = SATU CATATAN di
// `biayaOperasional` dengan akun 'Persediaan sparepart'. Jadi nominalnya hanya
// dicatat sekali. Belanja stok bukan beban; barangnya baru jadi modal saat
// dipakai di sebuah pekerjaan (modalStok), dan ikut mengurangi margin.
//
// Field tambahan di catatan itu:
//   stokNama  — nama barang
//   beliDi    — tempat belinya (pilihan di lib/daftarUnit.js, tokoSparepartDari)
//   stokQty   — jumlah barang yang dibeli (kosong = belum diisi, belum bisa dipakai)
//   stokKeluar— berkurang di luar transaksi (rusak, hilang, latihan) -> jadi beban
//   stokPakai — { [idPekerjaan]: { trx, nama, merk, qty, nilai, tanggal } }
//   stokCek   — true: sisanya belum pernah dicocokkan dengan barang aslinya
//   stokRetur — { [id]: { qty, nilai, tanggal, alasan, trx?, nama?, merk?, status,
//               kembali?, via?, biaya?, barangBaru? } } barang diretur. alasan: cacat |
//               batal. status: menunggu | uang (refund) | tukar (jadi barang lain) |
//               ganti (ditukar barang sama, tetap stok) | rugi (hangus). Lihat lib/retur.js
//   stokAda   — lihat hitungStokAda di bawah
//   stokAwal  — true: stok lama yang didata ulang, tidak ada uang keluar (nonTunai)
//   stokArsip — true: catatan lama yang tidak dipakai lagi sebagai stok
// Catatan dengan `returDari` (id barang) = refund (nominal minus) atau hangus (rugi).
// Sisa selalu dihitung dari situ, tidak disimpan, supaya tidak bisa selisih.
//
// Satu pintu (31 Des 2026): sparepart hanya masuk lewat belanja stok (O&S atau
// pusat); pekerjaan hanya memilih dari stok, tidak ada lagi belanja langsung.
//
// Di pekerjaan: modalStok (Rp) dan stokDipakai [{ id, nama, qty, nilai }].
// Modal stok TIDAK masuk keuanganHarian: uangnya sudah keluar saat belanja.
'use client'

import { db } from '@/lib/firebase'
import { AKUN_STOK } from '@/lib/akunOperasional'
import { bagiUlangServer, masihJalan, susunServer } from '@/lib/server'
import { tanggalWIB } from '@/lib/tanggal'
import { doc, collection, query, where, updateDoc, deleteField, runTransaction } from 'firebase/firestore'

export { AKUN_STOK }
export const KATEGORI_STOK = { frekuensi: 'Harian / Dadakan', grup: 'Bahan & Alat Service', kategori: 'Stok Sparepart' }

const angka = (n) => Number(n) || 0
export const namaStok = (b) => b.stokNama || b.keterangan || b.kategori || 'Tanpa nama'
export const adaPemakaian = (b) => Object.keys(b.stokPakai || {}).length > 0 || Object.keys(b.stokRetur || {}).length > 0

// kecuali = id pekerjaan yang tidak ikut dihitung (sedang diubah).
export const totalPakai = (b, kecuali) => Object.entries(b.stokPakai || {}).reduce((s, [id, p]) => (
  id === kecuali ? s : { qty: s.qty + angka(p.qty), nilai: s.nilai + angka(p.nilai) }), { qty: 0, nilai: 0 })
// Barang cacat yang tidak ada di rak; yang sudah diganti kembali jadi stok.
export const totalRetur = (b) => Object.values(b.stokRetur || {}).reduce((s, r) => (
  r.status === 'ganti' ? s : { qty: s.qty + angka(r.qty), nilai: s.nilai + angka(r.nilai) }), { qty: 0, nilai: 0 })
export const returMenunggu = (b) => Object.entries(b.stokRetur || {}).filter(([, r]) => r.status === 'menunggu').map(([rid, r]) => ({ rid, ...r }))
export const sisaStok = (b, kecuali) => Math.max(0, angka(b.stokQty) - angka(b.stokKeluar) - totalPakai(b, kecuali).qty - totalRetur(b).qty)
export const nilaiKeluar = (b) => (angka(b.stokQty) ? Math.round(angka(b.jumlah) * angka(b.stokKeluar) / angka(b.stokQty)) : 0)
export const nilaiSisa = (b, kecuali) => {
  if (!angka(b.stokQty)) return angka(b.jumlah)
  if (sisaStok(b, kecuali) === 0) return 0
  return Math.max(0, angka(b.jumlah) - nilaiKeluar(b) - totalPakai(b, kecuali).nilai - totalRetur(b).nilai)
}
export const hargaStok = (b) => (angka(b.stokQty) ? Math.round(angka(b.jumlah) / angka(b.stokQty)) : 0)
// Modal untuk mengambil `qty` barang. Jumlah yang tidak berubah memakai nilai
// lamanya; pengambil barang terakhir menanggung sisa pembulatan.
export const nilaiAmbil = (b, qty, idPekerjaan) => {
  const lama = b.stokPakai?.[idPekerjaan]
  if (lama && angka(lama.qty) === qty) return angka(lama.nilai)
  return qty >= sisaStok(b, idPekerjaan) ? nilaiSisa(b, idPekerjaan) : Math.round(angka(b.jumlah) * qty / angka(b.stokQty))
}

// stokAda (disimpan): masih ada sisanya, belum diisi jumlahnya, atau ada retur
// yang menunggu. Yang dibaca sehari-hari hanya yang stokAda, jadi stok yang sudah
// habis tidak ikut memakan kuota read.
export const hitungStokAda = (b) => !b.stokArsip && !b.returDari && !b.sewaSampai && (!angka(b.stokQty) || sisaStok(b) > 0 || returMenunggu(b).length > 0)

// Semua barang yang pernah dibeli (termasuk yang habis).
export const kueriStok = (kodeToko) => query(collection(db, 'biayaOperasional'),
  where('akun', '==', AKUN_STOK), ...(kodeToko ? [where('kodeToko', '==', kodeToko)] : []))
export const kueriStokAda = (kodeToko) => query(collection(db, 'biayaOperasional'),
  where('stokAda', '==', true), ...(kodeToko ? [where('kodeToko', '==', kodeToko)] : []))

const idRetur = () => `r${Date.now().toString(36)}${Math.random().toString(36).slice(2, 6)}`

// Barang di rak diretur (cacat / user batal): keluar dari stok, menunggu hasilnya (lib/retur.js).
export const ajukanRetur = (id, qty, alasan) => runTransaction(db, async (tx) => {
  const ref = doc(db, 'biayaOperasional', id)
  const snap = await tx.get(ref)
  if (!snap.exists()) throw new Error('Barang ini sudah dihapus.')
  const b = snap.data()
  if (qty < 1 || qty > sisaStok(b)) throw new Error(`Sisa ${namaStok(b)} tinggal ${sisaStok(b)}.`)
  const isi = { qty, nilai: nilaiAmbil(b, qty), tanggal: tanggalWIB(), alasan, status: 'menunggu' }
  tx.update(ref, { [`stokRetur.${idRetur()}`]: isi, stokAda: true })
})

// Dipanggil di dalam runTransaction (Hot) saat pekerjaan disimpan: mengurangi /
// mengembalikan stok sekaligus, lalu mengembalikan field untuk pekerjaannya.
// SEMUA pembacaan dilakukan sebelum penulisan pertama (syarat Firestore).
export async function pindahkanStok(tx, { idPekerjaan, trx, lama, pilihan, cacat = [], tanggal }) {
  const mau = Object.fromEntries((pilihan || []).filter((x) => x.qty > 0).map((x) => [x.id, x.qty]))
  const rusak = Object.fromEntries(cacat.filter((x) => x.qty > 0).map((x) => [x.id, x.qty]))
  const idLama = (lama || []).map((x) => x.id)
  const ids = [...new Set([...idLama, ...Object.keys(mau), ...Object.keys(rusak)])]
  const snap = await Promise.all(ids.map((id) => tx.get(doc(db, 'biayaOperasional', id))))
  const dipakai = []
  const ubah = []
  let lain = [] // jatah sewa server pekerjaan lain yang ikut berubah
  ids.forEach((id, i) => {
    const qty = mau[id] || 0
    if (!snap[i].exists()) {
      const l = (lama || []).find((x) => x.id === id)
      if (qty && l && l.qty === qty) { dipakai.push(l); return }
      if (qty) throw new Error('Barang stok yang dipilih sudah dihapus dari operasional.')
      return
    }
    const b = snap[i].data()
    const siapa = { trx: trx.id, nama: trx.namaPelanggan || '', merk: trx.merk || '' }
    if (b.sewaSampai) {
      const peserta = { ...b.stokPakai }
      if (qty && !peserta[idPekerjaan] && !masihJalan(b)) throw new Error(`Waktu sewa ${namaStok(b)} sudah habis.`)
      if (qty) peserta[idPekerjaan] = { ...siapa, qty: 1, tanggal: peserta[idPekerjaan]?.tanggal || tanggal }
      else delete peserta[idPekerjaan]
      const h = susunServer(id, b, peserta, idPekerjaan)
      if (qty) dipakai.push({ id, nama: namaStok(b), qty: 1, nilai: h.pakai[idPekerjaan].nilai, sewa: true })
      lain = [...lain, ...h.lain]
      ubah.push([id, { stokPakai: h.pakai }])
      return
    }
    // Yang cacat keluar lebih dulu, sisanya baru dipakai.
    const isi = {}
    const n = rusak[id] || 0
    let baru = b
    if (n) {
      if (n + qty > sisaStok(b, idPekerjaan)) throw new Error(`Stok ${namaStok(b)} tinggal ${sisaStok(b, idPekerjaan)}.`)
      const rid = idRetur()
      isi[`stokRetur.${rid}`] = { ...siapa, qty: n, nilai: nilaiAmbil(b, n, idPekerjaan), tanggal, alasan: 'cacat', status: 'menunggu' }
      baru = { ...b, stokRetur: { ...b.stokRetur, [rid]: isi[`stokRetur.${rid}`] } }
    }
    const pakai = { ...b.stokPakai }
    delete pakai[idPekerjaan]
    if (qty) {
      const sisa = sisaStok(baru, idPekerjaan)
      if (qty > sisa) throw new Error(`Stok ${namaStok(b)} tinggal ${sisa}.`)
      const nilai = nilaiAmbil(baru, qty, idPekerjaan)
      dipakai.push({ id, nama: namaStok(b), qty, nilai })
      pakai[idPekerjaan] = { ...siapa, qty, nilai, tanggal: b.stokPakai?.[idPekerjaan]?.tanggal || tanggal }
    }
    isi[`stokPakai.${idPekerjaan}`] = pakai[idPekerjaan] || deleteField()
    isi.stokAda = hitungStokAda({ ...baru, stokPakai: pakai })
    ubah.push([id, isi])
  })
  ubah.forEach(([id, isi]) => tx.update(doc(db, 'biayaOperasional', id), isi))
  return { stokDipakai: dipakai, modalStok: dipakai.reduce((s, x) => s + x.nilai, 0), lain }
}

// Pekerjaan / transaksinya dihapus: barangnya kembali ke stok.
// Sewa server dibagi ulang ke pekerjaan yang tersisa.
export const kembalikanStok = (pekerjaan) => Promise.all((pekerjaan.stokDipakai || []).map((x) => x.sewa ? bagiUlangServer(x.id, pekerjaan.id) :
  updateDoc(doc(db, 'biayaOperasional', x.id), { [`stokPakai.${pekerjaan.id}`]: deleteField(), stokAda: true })
    .catch((e) => { if (e?.code !== 'not-found') throw e })))
