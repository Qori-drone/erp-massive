// Semua patokan tanggal & jam di aplikasi ini = WIB (Waktu Indonesia Barat,
// UTC+7) — apa pun zona waktu yang disetel di HP/komputer, dan juga di server
// (Vercel berjalan dalam UTC).
//
// Kenapa tidak `new Date().toISOString()`: itu berbasis UTC, jadi antara pukul
// 00.00–07.00 WIB hasilnya masih tanggal KEMARIN. Kenapa tidak jam lokal
// perangkat: HP/komputer bisa saja disetel ke zona lain (WITA/WIT/salah setel).
// WIB tidak punya musim panas, jadi cukup geser +7 jam dari UTC.

export const ZONA_WIB = 'Asia/Jakarta'
const SELISIH_WIB_MS = 7 * 60 * 60 * 1000
const POLA_TANGGAL = /^(\d{4})-(\d{2})-(\d{2})/

// Tanggal menurut WIB, format YYYY-MM-DD. Tanpa argumen = hari ini.
export const tanggalWIB = (date = new Date()) =>
  new Date(date.getTime() + SELISIH_WIB_MS).toISOString().slice(0, 10)

// Bulan menurut WIB, format YYYY-MM. Tanpa argumen = bulan ini.
export const bulanWIB = (date = new Date()) => tanggalWIB(date).slice(0, 7)

// Tahun menurut WIB (angka). Tanpa argumen = tahun ini.
export const tahunWIB = (date = new Date()) => Number(tanggalWIB(date).slice(0, 4))

// Jam menurut WIB untuk dicatat/ditampilkan, mis. "23.05".
export const jamWIB = (date = new Date(), opsi = { hour: '2-digit', minute: '2-digit' }) =>
  date.toLocaleTimeString('id-ID', { ...opsi, timeZone: ZONA_WIB })

// Tanggal + jam menurut WIB untuk tampilan (mis. waktu upload dari Firestore).
export const waktuWIB = (date, opsi) => date.toLocaleString('id-ID', { ...opsi, timeZone: ZONA_WIB })

// 'YYYY-MM-DD' + n hari -> 'YYYY-MM-DD'. Hitungan kalender murni (tidak
// terpengaruh zona waktu perangkat). Return '' kalau format tidak dikenali.
export const tambahHariTanggal = (str, n) => {
  const m = String(str || '').match(POLA_TANGGAL)
  if (!m) return ''
  return new Date(Date.UTC(Number(m[1]), Number(m[2]) - 1, Number(m[3]) + n)).toISOString().slice(0, 10)
}

// Mundur N hari dari hari ini (WIB), format YYYY-MM-DD.
export const tanggalWIBMundur = (n) => tambahHariTanggal(tanggalWIB(), -n)

// Mundur N bulan dari bulan ini (WIB), format YYYY-MM.
export const bulanWIBMundur = (n) => {
  const [y, m] = bulanWIB().split('-').map(Number)
  return new Date(Date.UTC(y, m - 1 - n, 1)).toISOString().slice(0, 7)
}

// Format tanggal untuk tampilan bahasa Indonesia, mis. "Senin, 21 Desember 2026".
// Tanggal saja (YYYY-MM-DD) ditampilkan apa adanya tanpa bergeser hari karena
// zona perangkat; nilai yang punya jam ditampilkan menurut WIB.
export const formatTanggalID = (str, opsi) => {
  if (!str) return ''
  const s = String(str)
  if (/^\d{4}-\d{2}-\d{2}$/.test(s)) {
    return new Date(s + 'T00:00:00Z').toLocaleDateString('id-ID', { ...opsi, timeZone: 'UTC' })
  }
  const d = new Date(s)
  if (isNaN(d.getTime())) return s
  return d.toLocaleDateString('id-ID', { ...opsi, timeZone: ZONA_WIB })
}

// Jam sebuah catatan, mis. "22.15". Dicatat di hari lain (susulan): "dicatat 2 Jan 08.10".
export const jamDicatat = (b) => {
  if (!b?.dicatat) return ''
  const waktu = new Date(b.dicatat), jam = waktuWIB(waktu, { hour: '2-digit', minute: '2-digit' })
  return tanggalWIB(waktu) === b.tanggal ? jam : `dicatat ${waktuWIB(waktu, { day: 'numeric', month: 'short' })} ${jam}`
}
