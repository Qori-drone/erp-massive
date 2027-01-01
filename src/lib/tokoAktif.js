// Toko yang sudah tutup: tidak ditawarkan lagi saat mencatat hal BARU. Riwayat,
// laporan dan saringannya tetap bisa dibuka. Batursari (BTM) tutup 31 Juli 2026.
export const TOKO_TUTUP = ['BTM']
export const masihBuka = (kode) => !TOKO_TUTUP.includes(kode)

// Pilihan toko untuk formulir. `punya` = toko milik catatan yang sedang diubah,
// supaya catatan lama Batursari tidak berpindah toko. Isi: kode atau { kode }.
export const tokoUntukIsi = (daftar, punya) => daftar.filter((t) => { const k = t?.kode ?? t; return masihBuka(k) || (!!punya && k === punya) })

// Akun login milik toko yang sudah tutup: tidak bisa masuk.
export const akunTutup = (user) => user?.role === 'toko' && !masihBuka(user.kodeToko)
