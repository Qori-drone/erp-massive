// KUR BRI toko (dari kuitansi pinjaman, 26 Nov 2024): pokok 60.000.000, 36 bulan,
// angsuran 1.825.316 tiap tanggal 25 — persis bunga 6% efektif per tahun.
// Angsuran pertama Des 2024, terakhir Nov 2027. Bunga = beban; pokok = bukan
// beban, jadi satu pembayaran dicatat sebagai dua biaya.
export const KATEGORI_KUR = 'Angsuran [KUR BRI]'
export const KATEGORI_BUNGA_KUR = 'Bunga [KUR BRI]'
export const ANGSURAN_KUR = 1825316
const POKOK = 60000000
const LAMA = 36

// tanggal bayar -> { ke, bunga, pokok, sisa } | null kalau di luar masa pinjaman.
export const jadwalKur = (tanggal) => {
  const [y, m] = String(tanggal || '').split('-').map(Number)
  const ke = (y - 2024) * 12 + m - 11
  if (!(ke >= 1 && ke <= LAMA)) return null
  let sisa = POKOK
  for (let i = 1; ; i++) {
    const bunga = Math.round(sisa * 0.005)
    const pokok = i === LAMA ? sisa : ANGSURAN_KUR - bunga
    sisa -= pokok
    if (i === ke) return { ke, bunga: ANGSURAN_KUR - pokok, pokok, sisa }
  }
}
