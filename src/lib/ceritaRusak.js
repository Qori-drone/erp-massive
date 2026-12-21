// "Cerita sebelum rusak" = keluhan + riwayat sebelum rusak dalam satu teks.
// Dipakai untuk tampilan HP, form edit, dan penggabungan data lama:
// - isian tanpa huruf/angka (mis. "-") dianggap kosong,
// - kalau salah satu sudah tercakup di yang lain (atau sama persis), tidak diulang,
// - sambungan diberi titik dan diawali huruf kapital.
const bermakna = (s) => /[\p{L}\p{N}]/u.test(s || '')
const inti = (s) => (s || '').toLowerCase().replace(/[^\p{L}\p{N}]+/gu, '')

export function gabungCeritaRusak(trx) {
  let a = (trx.kerusakan || '').trim()
  let b = (trx.riwayatKerusakan || '').trim()
  if (!bermakna(a)) a = ''
  if (!bermakna(b)) b = ''
  if (!a || !b) return a || b
  const ia = inti(a), ib = inti(b)
  if (ia.includes(ib)) return a
  if (ib.includes(ia)) return b
  const akhirKoma = /[,;:]$/.test(a)
  const sambung = akhirKoma ? ' ' : /[.!?]$/.test(a) ? ' ' : '. '
  const bb = akhirKoma ? b : b.charAt(0).toUpperCase() + b.slice(1)
  return `${a}${sambung}${bb}`
}
