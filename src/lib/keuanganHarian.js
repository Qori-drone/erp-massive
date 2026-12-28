// Rangkuman uang keluar-masuk toko per tanggal, disimpan sendiri sebagai
// dokumen agregat di Firestore HOT (koleksi 'keuanganHarian', 1 dokumen per
// kodeToko+tanggal) — BUKAN dihitung ulang dari seluruh data mentah
// (transaksi/pekerjaan/setoran/modalPusat) setiap kali halaman Kontrol
// Keuangan Toko dibuka. Dokumen ini di-update sedikit demi sedikit (delta)
// setiap kali ada transaksi yang mempengaruhi angkanya — lihat titik-titik
// pemanggilan catatDeltaKeuangan() di transaksi/[id]/layout.js dan
// setoran/page.js.
//
// ID dokumen: "{kodeToko}_{tanggal}" mis. "BTM_2026-07-18".
'use client'

import { db } from '@/lib/firebase'
import { doc, setDoc, increment } from 'firebase/firestore'

// PENTING: setoran & modal-dari-pusat dipecah per JENIS (bukan digabung 1
// kolom lagi) — supaya dulu halaman Kontrol Keuangan Toko (dihapus 29 Des 2026) bisa hitung "Saldo
// Seharusnya" terpisah untuk sisi Cash (Kas Susuk & Pemasukan) dan sisi MBS
// (Kas Modal Belanja Sp), sama seperti rumus di halaman Kas Opname:
//  - Cash:  modalSusukMasuk + masukCash - setoranUmum
//  - MBS:   mbsMasuk - modalCash - setoranTutupMBS
export const KOLOM_KEUANGAN = [
  'masukCash', 'masukTF', 'modalTF', 'modalCash',
  'setoranUmum', 'setoranTutupMBS', 'modalSusukMasuk', 'mbsMasuk',
]

// jenis setoran ('Setoran' / 'Tutup Buku MBS') -> kolom keuanganHarian yang sesuai.
export const kolomSetoran = (jenis) => jenis === 'Tutup Buku MBS' ? 'setoranTutupMBS' : 'setoranUmum'

// jenis modal dari pusat ('Modal Susuk' / 'MBS') -> kolom keuanganHarian yang sesuai.
export const kolomModalPusat = (jenis) => jenis === 'MBS' ? 'mbsMasuk' : 'modalSusukMasuk'

// Catatan mandiri toko (koleksi 'setoran') berisi 4 jenis: Setoran & Tutup
// Buku MBS (uang KELUAR ke pusat), Modal Susuk & MBS (uang MASUK dari pusat).
// jenis -> kolom keuanganHarian yang sesuai.
export const JENIS_MASUK_TOKO = ['Modal Susuk', 'MBS']
export const kolomJenisSetoran = (jenis) => JENIS_MASUK_TOKO.includes(jenis) ? kolomModalPusat(jenis) : kolomSetoran(jenis)

// deltaPerKolom: { masukCash: 50000, modalTF: -20000, ... } — kolom yang
// tidak disebut/0 tidak ikut ditulis (hemat write). Dipanggil setiap kali ada
// transaksi baru/edit/hapus yang mempengaruhi salah satu dari 6 kolom ini,
// SEGERA setelah write ke data mentahnya berhasil (supaya kalau gagal, tidak
// ada delta setengah jalan yang nyasar).
export async function catatDeltaKeuangan(kodeToko, tanggal, deltaPerKolom) {
  if (!kodeToko || !tanggal) return
  const kolomDipakai = KOLOM_KEUANGAN.filter((k) => deltaPerKolom[k])
  if (kolomDipakai.length === 0) return

  const id = `${kodeToko}_${tanggal}`
  const updateData = { kodeToko, tanggal }
  kolomDipakai.forEach((k) => { updateData[k] = increment(deltaPerKolom[k]) })

  await setDoc(doc(db, 'keuanganHarian', id), updateData, { merge: true })
}

// Terima 2 kumpulan bucket "tanggal -> {kolom: jumlah}" (kondisi SEBELUM &
// SESUDAH sebuah edit) lalu kirim selisihnya (delta) per tanggal+kolom ke
// Firestore. Dipakai untuk kasus edit (bukan create/delete polos) di mana
// nilai atau tanggalnya bisa berubah sekaligus.
export async function catatSelisihBucket(kodeToko, bucketSebelum, bucketSesudah) {
  const semuaTanggal = new Set([...Object.keys(bucketSebelum), ...Object.keys(bucketSesudah)])
  await Promise.all([...semuaTanggal].map((tanggal) => {
    const sebelum = bucketSebelum[tanggal] || {}
    const sesudah = bucketSesudah[tanggal] || {}
    const delta = {}
    KOLOM_KEUANGAN.forEach((k) => {
      const d = (sesudah[k] || 0) - (sebelum[k] || 0)
      if (d) delta[k] = d
    })
    return catatDeltaKeuangan(kodeToko, tanggal, delta)
  }))
}

// Bucket dari slot pembayaran (dipakai simpanPembayaran di halaman detail
// transaksi): tanggal -> {masukCash, masukTF}.
export const bucketDariSlotPembayaran = (slots) => {
  const bucket = {}
  ;(slots || []).forEach((s) => {
    const nominal = Number(s.nominal) || 0
    if (!nominal || !s.tanggal) return
    const kolom = s.via === 'Cash' ? 'masukCash' : 'masukTF'
    if (!bucket[s.tanggal]) bucket[s.tanggal] = {}
    bucket[s.tanggal][kolom] = (bucket[s.tanggal][kolom] || 0) + nominal
  })
  return bucket
}

// ---------------------------------------------------------------------------
// marginHarian — KOLEKSI TERPISAH dari keuanganHarian, khusus untuk Daftar
// Margin Toko. Bedanya dengan keuanganHarian:
//  - HANYA menghitung garapan yang statusnya sudah 'Selesai' (unit sudah
//    diambil customer) — garapan yang masih berjalan/belum diambil TIDAK
//    ikut dihitung sama sekali, sekalipun sudah ada pembayaran/modal masuk.
//  - Tanggalnya merujuk ke tanggalDiambil (kapan unit benar2 diambil),
//    BUKAN tanggal pembayaran/modal aktual seperti di keuanganHarian.
// Arus Kas Toko (keuanganHarian) sengaja TETAP pakai tanggal aktual — itu
// mencerminkan kapan uang benar2 keluar/masuk kas toko, beda tujuan dengan
// Margin Toko yang mencerminkan untung-rugi per garapan yang sudah tuntas.
//
// Ditulis SEKALI per garapan, tepat saat statusnya berubah jadi 'Selesai'
// (lihat transaksi/page.js handleUbahStatus untuk aksi cepat di list, dan
// transaksi/[id]/layout.js pindahKeWarm untuk aksi di halaman detail) — dan
// DIBALIK (delta negatif) kalau statusnya di-"Ulang" lagi sebelum sempat
// diarsipkan ke Warm (lihat handleUlangStatus).
export const KOLOM_MARGIN = ['masukCash', 'masukTF', 'modalTF', 'modalCash', 'modalStok']

export async function catatDeltaMargin(kodeToko, tanggalDiambil, deltaPerKolom) {
  if (!kodeToko || !tanggalDiambil) return
  const kolomDipakai = KOLOM_MARGIN.filter((k) => deltaPerKolom[k])
  if (kolomDipakai.length === 0) return

  const id = `${kodeToko}_${tanggalDiambil}`
  const updateData = { kodeToko, tanggal: tanggalDiambil }
  kolomDipakai.forEach((k) => { updateData[k] = increment(deltaPerKolom[k]) })

  await setDoc(doc(db, 'marginHarian', id), updateData, { merge: true })
}
