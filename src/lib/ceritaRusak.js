// "Cerita sebelum rusak" (tampilan HP) = keluhan + riwayat sebelum rusak dalam
// satu teks. Data lama yang masih terpisah di dua kolom tetap tampil utuh.
export function gabungCeritaRusak(trx) {
  const a = (trx.kerusakan || '').trim(), b = (trx.riwayatKerusakan || '').trim()
  if (!a || !b) return a || b
  return `${a}${/[.!?]$/.test(a) ? '' : '.'} ${b}`
}
