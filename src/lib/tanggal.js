// Tanggal "hari ini" menurut WIB (Waktu Indonesia Barat, UTC+7) dalam format
// YYYY-MM-DD — SELALU WIB, apa pun zona waktu yang disetel di HP/komputer.
//
// Kenapa tidak `new Date().toISOString()`: itu berbasis UTC, jadi antara pukul
// 00.00–07.00 WIB hasilnya masih tanggal KEMARIN. Kenapa tidak jam lokal
// perangkat: HP/komputer bisa saja disetel ke zona lain (WITA/WIT/salah setel).
// WIB tidak punya musim panas, jadi cukup geser +7 jam dari UTC.
const SELISIH_WIB_MS = 7 * 60 * 60 * 1000

export const tanggalWIB = (date = new Date()) =>
  new Date(date.getTime() + SELISIH_WIB_MS).toISOString().slice(0, 10)

// Bulan menurut WIB dalam format YYYY-MM.
export const bulanWIB = (date = new Date()) => tanggalWIB(date).slice(0, 7)
