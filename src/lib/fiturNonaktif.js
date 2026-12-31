// Fitur yang SEMENTARA DIMATIKAN (permintaan owner, 24 Des 2026) — menunggu
// diperbaiki satu per satu. Dipilih dari yang datanya sudah tidak berubah sejak
// Juli 2026. Akibatnya:
//  - menunya hilang dari sidebar desktop & laci HP;
//  - kalau dibuka lewat alamat langsung, hanya tampil pesan (halamannya tidak
//    dipasang sama sekali, jadi tidak membaca / menulis Firestore).
// Data di Firestore tidak dihapus. Menyalakan lagi: hapus barisnya dari sini.
//
// CATATAN: /laporan & /kontrol-setoran masih membaca koleksi lama 'setoran', yang
// tidak diisi lagi sejak 30 Des 2026 — sesuaikan ke lib/setoran.js sebelum
// dinyalakan.
export const FITUR_NONAKTIF = [
  '/kontrol-tf',
  '/kpi',
  '/laporan',
  '/cek-data-lawas',
  '/kas-pusat',
  '/aset',
  '/kontrol-setoran',
  '/kasbon',
  '/master/toko',
  '/master/karyawan',
]
export const fiturNonaktif = (pathname) =>
  FITUR_NONAKTIF.some((p) => pathname === p || pathname.startsWith(p + '/'))

// Tampilan laptop / komputer dimatikan sementara (permintaan owner, 1 Jan 2027):
// perbedaannya dengan tampilan HP berisiko salah catat. false = nyala lagi.
export const DESKTOP_NONAKTIF = true
