// Sparepart cacat dari pekerjaan (permintaan owner, 2 Jan 2027): O&S berlaku
// seperti toko sparepart. Returnya `diajukan` dulu, lalu O&S memutuskan:
//   diterima — margin teknisi tidak terpotong; selanjutnya urusan O&S dengan toko
//              sparepart (di bawah), termasuk kalau akhirnya hangus.
//   ditolak  — nilainya jadi biaya pekerjaan: mengurangi margin & poin teknisinya,
//              di bulan ditolaknya (satu entri rekap `{transaksi}-retur-{id}`).
//
// Retur ke toko sparepart (permintaan owner, 1 Jan 2027). Barang ditandai retur
// dengan alasan (cacat / user batal), lalu hasilnya salah satu dari:
//   uang  — refund: satu catatan operasional bernominal minus (`returDari`). Lewat
//           cash (kas O&S), TF (pusat), atau nyaldo (uang pusat di toko sparepart).
//           Kalau kembalinya kurang dari harga beli, selisihnya jadi `rugi`.
//   ganti — ditukar barang & harga yang sama: kembali jadi stok, tanpa catatan.
//   tukar — ditukar barang / harga lain: catatan minus untuk barang lama dan belanja
//           stok baru; yang bergerak hanya selisih harganya.
//   rugi  — hangus: catatan tanpa uang keluar (jumlah 0, nonTunai) dengan `rugi`,
//           jadi beban di bulan barang itu hangus.
import { db } from '@/lib/firebase'
import { deleteField, doc, getDoc, runTransaction } from 'firebase/firestore'
import { isiDibayar, simpanBanyakBiaya, simpanBiaya } from '@/lib/operasional'
import { AKUN_STOK, KATEGORI_STOK, hitungStokAda, namaStok, nilaiAmbil, sisaStok } from '@/lib/stok'
import { tanggalWIB } from '@/lib/tanggal'
import { sinkronRekapBulanan } from '@/lib/rekapBulanan'
import { catatDeltaMargin } from '@/lib/keuanganHarian'

const refStok = (id) => doc(db, 'biayaOperasional', id)
// Field retur `rid` yang baru, setelah dipastikan statusnya masih `dari`.
const ganti = (b, rid, dari, x) => {
  const r = b?.stokRetur?.[rid]
  if (!r || r.status !== dari) throw new Error('Retur ini sudah diubah di perangkat lain. Muat ulang halaman.')
  if (dari === 'ganti' && sisaStok(b) < r.qty) throw new Error('Barang penggantinya sudah dipakai.')
  const baru = { ...r, ...x }
  if (['menunggu', 'diajukan'].includes(x.status)) ['kembali', 'biaya', 'selesai', 'via', 'saldoToko', 'barangBaru', 'namaBaru'].forEach((k) => delete baru[k])
  return { [`stokRetur.${rid}`]: baru, stokAda: hitungStokAda({ ...b, stokRetur: { ...b.stokRetur, [rid]: baru } }) }
}
const ubahSaja = (b, rid, dari, x) => runTransaction(db, async (tx) => {
  const snap = await tx.get(refStok(b.id))
  tx.update(refStok(b.id), ganti(snap.data(), rid, dari, x))
})

const catatan = (b, isi) => ({
  ...KATEGORI_STOK, sub: '', kodeToko: b.kodeToko, akun: AKUN_STOK, returDari: b.id, ...isi,
})

export const ALASAN_RETUR = { cacat: 'Cacat', batal: 'User batal' }
export const VIA = { toko: 'Cash', pusat: 'TF', saldo: 'Nyaldo' }
// Field pembayaran sebuah nominal menurut jalurnya.
export const isiVia = (via, nominal, saldoToko) => (via === 'saldo' ? { cash: 0, tfPusat: 0, saldo: nominal, saldoToko } : isiDibayar(via, nominal))

// ---------- Keputusan O&S ----------
const biayaPekerjaan = async (b, r, tanggal, batal) => {
  try {
    await sinkronRekapBulanan({
      id: `${r.kerja.id}-retur-${r.rid}`, trx: { kodeToko: b.kodeToko, jenisUnit: r.kerja.jenisUnit, status: 'Selesai', tanggalDiambil: tanggal, diambilPada: new Date().toISOString() },
      pekerjaan: batal ? [] : [{ teknisi: r.kerja.teknisi, kategori: r.kerja.kategori, biayaDeal: 0, modalStok: r.nilai }],
    })
    await catatDeltaMargin(b.kodeToko, tanggal, { modalStok: batal ? -r.nilai : r.nilai })
  } catch { throw new Error('keputusannya sudah tersimpan, tapi margin teknisinya belum ikut. Periksa koneksi, lalu buka lagi dan putuskan ulang.') }
}
export const terimaRetur = (b, r) => ubahSaja(b, r.rid, 'diajukan', { status: 'menunggu', diterima: tanggalWIB() })
export async function tolakRetur(b, r) {
  const tanggal = tanggalWIB()
  await ubahSaja(b, r.rid, 'diajukan', { status: 'ditolak', selesai: tanggal })
  await biayaPekerjaan(b, r, tanggal)
}
// Salah memutuskan: kembali menunggu keputusan.
export async function ubahKeputusan(b, r) {
  await ubahSaja(b, r.rid, r.status, { status: 'diajukan' })
  if (r.status === 'ditolak') await biayaPekerjaan(b, r, r.selesai, true)
}

// Tidak jadi diretur: kembali ke rak, tanpa bekas.
export const batalRetur = (b, r) => runTransaction(db, async (tx) => {
  const isi = (await tx.get(refStok(b.id))).data()
  if (isi?.stokRetur?.[r.rid]?.status !== r.status) throw new Error('Retur ini sudah diubah di perangkat lain. Muat ulang halaman.')
  tx.update(refStok(b.id), { [`stokRetur.${r.rid}`]: deleteField(), stokAda: true })
})
export const tukarSama = (b, r) => ubahSaja(b, r.rid, 'menunggu', { status: 'ganti', selesai: tanggalWIB() })

export async function catatRefund(b, r, { nominal, via, saldoToko, tanggal, olehToko }) {
  if (!(nominal > 0) || nominal > r.nilai) throw new Error('Refund harus lebih dari 0 dan tidak melebihi harga belinya.')
  if (via === 'saldo' && !saldoToko) throw new Error('Pilih toko sparepartnya.')
  await simpanBiaya(null, catatan(b, {
    jumlah: -nominal, ...isiVia(via, -nominal, saldoToko), keterangan: `Refund ${namaStok(b)}`, tanggal,
    ...(nominal < r.nilai ? { rugi: r.nilai - nominal } : {}), ...(olehToko ? { olehToko: true } : {}),
  }), { ref: refStok(b.id), ubah: (isi, idBiaya) => ganti(isi, r.rid, 'menunggu', { status: 'uang', kembali: nominal, via, ...(via === 'saldo' ? { saldoToko } : {}), biaya: idBiaya, selesai: tanggal }) })
}

// Barang pengganti berbeda / beda harga. barang: { stokNama, sub, stokJenis,
// stokUniversal }, harga = total barang pengganti. via: jalur selisihnya; untuk
// barang lebih murah boleh 'hilang' (sisanya tidak kembali -> rugi).
export async function tukarLain(b, r, { barang, harga, via, saldoToko, tanggal }) {
  if (!barang?.stokNama || !(harga > 0)) throw new Error('Pilih barang pengganti dan isi harganya.')
  const kurang = harga - r.nilai // + tambah bayar, - sisanya kembali
  if (kurang && via === 'saldo' && !saldoToko) throw new Error('Pilih toko sparepartnya.')
  const nilaiTukar = Math.min(harga, r.nilai)
  const hilang = kurang < 0 && via === 'hilang'
  const polos = { cash: 0, tfPusat: 0 }
  await simpanBanyakBiaya([
    { lama: null, data: catatan(b, {
      jumlah: hilang ? -harga : -r.nilai, tukar: -nilaiTukar, ...(kurang < 0 && !hilang ? isiVia(via, kurang, saldoToko) : polos),
      ...(hilang ? { rugi: -kurang } : {}), keterangan: `Retur ${namaStok(b)}`, tanggal,
    }) },
    { lama: null, data: {
      ...KATEGORI_STOK, kodeToko: b.kodeToko, akun: AKUN_STOK, jumlah: harga, tukar: nilaiTukar, ...(kurang > 0 ? isiVia(via, kurang, saldoToko) : polos),
      ...barang, ...(b.beliDi ? { beliDi: b.beliDi } : {}), stokQty: r.qty, tukarDari: b.id, keterangan: `Tukar dari ${namaStok(b)}`, tanggal,
    } },
  ], { ref: refStok(b.id), ubah: (isi, idBiaya, ids) => ganti(isi, r.rid, 'menunggu', { status: 'tukar', biaya: idBiaya, barangBaru: ids[1], namaBaru: barang.stokNama, selesai: tanggal }) })
}

const catatHangus = (b, nilai, ubah) => simpanBiaya(null, catatan(b, {
  jumlah: 0, cash: 0, tfPusat: 0, nonTunai: true, rugi: nilai, keterangan: `Hangus ${namaStok(b)}`, tanggal: tanggalWIB(),
}), { ref: refStok(b.id), ubah })

// Returnya ditolak dan barangnya tidak bisa dipakai.
export const hangusRetur = (b, r) => catatHangus(b, r.nilai, (isi, idBiaya) => ganti(isi, r.rid, 'menunggu', { status: 'rugi', biaya: idBiaya, selesai: tanggalWIB() }))

// Barang di rak langsung dinyatakan hangus.
export const hangusStok = (b, qty) => {
  const nilai = nilaiAmbil(b, qty)
  return catatHangus(b, nilai, (isi, idBiaya) => {
    if (qty < 1 || qty > sisaStok(isi) || nilaiAmbil(isi, qty) !== nilai) throw new Error('Stoknya baru saja berubah. Coba lagi.')
    const baru = { qty, nilai, tanggal: tanggalWIB(), selesai: tanggalWIB(), status: 'rugi', biaya: idBiaya }
    return { [`stokRetur.${idBiaya}`]: baru, stokAda: hitungStokAda({ ...isi, stokRetur: { ...isi.stokRetur, [idBiaya]: baru } }) }
  })
}

// Salah pilih hasil: kembali ke "menunggu", semua catatannya ikut dihapus.
export async function bukaLagiRetur(b, r) {
  if (r.status === 'ditolak') return ubahKeputusan(b, r)
  const lama = (await Promise.all([r.biaya, r.barangBaru].filter(Boolean).map((id) => getDoc(refStok(id))))).filter((d) => d.exists()).map((d) => ({ ...d.data(), id: d.id }))
  if (!lama.length) return ubahSaja(b, r.rid, r.status, { status: 'menunggu' })
  await simpanBanyakBiaya(lama.map((x) => ({ lama: x, data: null })), { ref: refStok(b.id), ubah: (isi) => ganti(isi, r.rid, r.status, { status: 'menunggu' }) })
}
