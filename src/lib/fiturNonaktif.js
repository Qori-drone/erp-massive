// Fitur yang SEMENTARA DIMATIKAN (permintaan owner, 24 Des 2026) — menunggu
// diperbaiki satu per satu. Dipilih dari yang datanya sudah tidak berubah sejak
// Juli 2026. Akibatnya:
//  - menunya hilang dari sidebar desktop & laci HP;
//  - kalau dibuka lewat alamat langsung, hanya tampil pesan (halamannya tidak
//    dipasang sama sekali, jadi tidak membaca / menulis Firestore).
// Data di Firestore tidak dihapus. Menyalakan lagi: hapus barisnya dari sini.
export const FITUR_NONAKTIF = [
  '/kontrol-tf',
  '/presensi',
  '/kpi',
  '/penggajian',
  '/laporan',
  '/kontrol-keuangan-toko',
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
