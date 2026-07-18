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

export const KOLOM_KEUANGAN = [
  'masukCash', 'masukTF', 'modalTF', 'modalCash', 'setoranKeluar', 'modalMasukPusat',
]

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
