// Toko yang sudah tutup: tidak ditawarkan lagi saat mencatat hal BARU. Riwayat,
// laporan dan saringannya hanya untuk periode sampai akhir tahun tutupnya. Batursari (BTM) tutup 31 Juli 2026.
export const TOKO_TUTUP = ['BTM']
export const masihBuka = (kode) => !TOKO_TUTUP.includes(kode)

// Pilihan toko untuk formulir. `punya` = toko milik catatan yang sedang diubah,
// supaya catatan lama Batursari tidak berpindah toko. Isi: kode atau { kode }.
export const tokoUntukIsi = (daftar, punya) => daftar.filter((t) => { const k = t?.kode ?? t; return masihBuka(k) || (!!punya && k === punya) })

// Akun login milik toko yang sudah tutup: tidak bisa masuk.
export const akunTutup = (user) => user?.role === 'toko' && !masihBuka(user.kodeToko)

// Saringan toko di riwayat & laporan: toko yang sudah tutup hanya muncul kalau
// periodenya ('YYYY' / 'YYYY-MM'; '' = tanpa periode) masih di tahun tutupnya.
const TERAKHIR = '2026-12'
export const tokoDiPeriode = (daftar, periode) => daftar.filter((t) => masihBuka(t?.kode ?? t) || String(periode) <= TERAKHIR.slice(0, String(periode).length))
// Pilihan yang berlaku: toko yang tidak ada di periode itu kembali ke bawaan, dan
// kalau tinggal satu toko langsung toko itu.
export const tokoBerlaku = (pilihan, kode, bawaan) => (kode.length === 1 ? kode[0] : kode.includes(pilihan) ? pilihan : bawaan)
