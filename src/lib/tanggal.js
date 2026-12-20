// Tanggal LOKAL perangkat (bukan UTC) dalam format YYYY-MM-DD.
// `new Date().toISOString()` selalu berbasis UTC — di WIB (UTC+7), antara
// pukul 00.00–07.00 hasilnya masih tanggal KEMARIN. Pakai fungsi ini untuk
// mencatat "hari ini" (tanggal selesai, tanggal diambil, dsb).
export const tanggalLokal = (date = new Date()) => {
  const tahun = date.getFullYear()
  const bulan = String(date.getMonth() + 1).padStart(2, '0')
  const tgl = String(date.getDate()).padStart(2, '0')
  return `${tahun}-${bulan}-${tgl}`
}

// Bulan lokal dalam format YYYY-MM.
export const bulanLokal = (date = new Date()) => tanggalLokal(date).slice(0, 7)
