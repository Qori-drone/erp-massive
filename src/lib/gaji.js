// Presensi, penentuan gaji & pengambilan gaji (dari spreadsheet "Presensi,
// Prestasi & Payroll"). Rumusnya sama dengan sheet:
//   poin keberangkatan = Shift Pagi + Shift Siang + Bonus + 2 × (Bonus + Masuk)
//   uang makan         = hari yang benar-benar masuk (Pagi, Siang, Bonus + Masuk)
//   bagi hasil         = persen × margin teknisi (anak magang, mis. 20%)
//   borongan           = bayaran tetap sebulan, menggantikan gaji/hari & uang makan;
//                        kehadiran tidak dihitung. Bonus margin = kelebihan margin
//                        di atas 3,5 × borongan, dibagi 3,5 (performa tetap 3,5)
//   total gaji         = poin × gaji/hari + makan × uang makan/hari + bagi hasil + bonus
//                        (borongan: borongan + bonus margin + bagi hasil + bonus)
//   performa           = margin teknisi (rekapMargin) ÷ total gaji
//   dibawa saat gajian = total gaji − kasbon
//
// Koleksi di Firestore Hot (1 dokumen per bulan, ID "YYYY-MM"):
//   presensiBulan : { bulan, hari: { [idKaryawan]: { '01': 'pagi', … } } }
//   gajiBulan     : { bulan, karyawan: { [idKaryawan]: { gajiHarian, uangMakan, borongan, bagiHasil, bonus: [{ nominal, ket }] } } }
//   ambilGaji     : 1 dokumen per pengambilan { tanggal, bulan, idKaryawan, nama, kategori, nominal, keterangan }
//                   bulan = gaji bulan mana yang diambil (bisa beda dari bulan tanggalnya)
//
// Fungsi murni (tanpa Firestore) supaya bisa diuji.

// rencana: boleh diisi sebelum harinya (libur & ijin sudah pasti dari awal;
// kehadiran baru terbukti di harinya).
export const STATUS_PRESENSI = [
  { kunci: 'pagi', label: 'Shift Pagi', poin: 1, makan: 1, warna: 'bg-green-100 text-green-700' },
  { kunci: 'siang', label: 'Shift Siang', poin: 1, makan: 1, warna: 'bg-teal-100 text-teal-700' },
  { kunci: 'bonus', label: 'Bonus', poin: 1, makan: 0, rencana: true, warna: 'bg-purple-100 text-purple-700' },
  { kunci: 'bonusMasuk', label: 'Bonus + Masuk', poin: 2, makan: 1, warna: 'bg-blue-100 text-blue-700' },
  { kunci: 'ijin', label: 'Ijin', poin: 0, makan: 0, rencana: true, warna: 'bg-amber-100 text-amber-700' },
  { kunci: 'sakit', label: 'Sakit', poin: 0, makan: 0, warna: 'bg-red-100 text-red-600' },
  { kunci: 'tanpaBonus', label: 'Tidak Dapat Bonus', poin: 0, makan: 0, warna: 'bg-gray-200 text-gray-600' },
]
export const statusPresensi = (kunci) => STATUS_PRESENSI.find((s) => s.kunci === kunci)
export const TARGET_PERFORMA = 3.5
export const KATEGORI_AMBIL = ['Kasbon', 'Gaji']

const angka = (x) => Number(x) || 0

// hari: { '01': 'pagi', … } -> { poin, makan, jumlah: { pagi: 23, … } }
export const hitungPresensi = (hari) => {
  const hasil = { poin: 0, makan: 0, jumlah: {} }
  Object.values(hari || {}).forEach((k) => {
    const s = statusPresensi(k)
    if (!s) return
    hasil.poin += s.poin
    hasil.makan += s.makan
    hasil.jumlah[k] = (hasil.jumlah[k] || 0) + 1
  })
  return hasil
}

export const hitungGaji = ({ hari, aturan, margin, ambil }) => {
  const p = hitungPresensi(hari)
  const borongan = angka(aturan?.borongan)
  const gajiPokok = borongan || p.poin * angka(aturan?.gajiHarian)
  const uangMakan = borongan ? 0 : p.makan * angka(aturan?.uangMakan)
  const batasBonus = borongan * TARGET_PERFORMA
  const bonusMargin = borongan ? Math.max(0, Math.round((angka(margin) - batasBonus) / TARGET_PERFORMA)) : 0
  const bonus = (aturan?.bonus || []).reduce((s, b) => s + angka(b.nominal), 0)
  const bagiHasil = Math.max(0, Math.round((angka(margin) * angka(aturan?.bagiHasil)) / 100))
  const total = gajiPokok + uangMakan + bonusMargin + bagiHasil + bonus
  const jumlahAmbil = (kategori) => (ambil || []).filter((a) => a.kategori === kategori).reduce((s, a) => s + angka(a.nominal), 0)
  const kasbon = jumlahAmbil('Kasbon')
  const gajiDiambil = jumlahAmbil('Gaji')
  return {
    ...p, borongan, batasBonus, bonusMargin, gajiPokok, uangMakan, bagiHasil, bonus, total, kasbon, gajiDiambil,
    margin: angka(margin),
    performa: total > 0 ? angka(margin) / total : null,
    saatGajian: total - kasbon,
    sisa: total - kasbon - gajiDiambil,
  }
}

// Tarif bulan ini; kalau belum diisi: tarif bulan sebelumnya, lalu master
// karyawan. Bonus tidak ikut terbawa.
export const aturanGaji = (id, bulanIni, bulanLalu, karyawan) => {
  const ada = bulanIni?.karyawan?.[id]
  if (ada) return ada
  const dasar = bulanLalu?.karyawan?.[id] || karyawan
  return { gajiHarian: angka(dasar?.gajiHarian), uangMakan: angka(dasar?.uangMakan), borongan: angka(dasar?.borongan), bagiHasil: angka(dasar?.bagiHasil ?? karyawan?.bagiHasil), bonus: [] }
}

// Margin per nama teknisi dari dokumen-dokumen rekapMargin sebulan.
export const marginPerTeknisi = (daftarDok) => {
  const hasil = {}
  daftarDok.forEach((dok) => Object.values(dok || {}).forEach((isi) => {
    if (!isi || typeof isi !== 'object') return
    for (let n = 1; isi[`teknisi${n}`]; n += 1) {
      hasil[isi[`teknisi${n}`]] = (hasil[isi[`teknisi${n}`]] || 0) + angka(isi[`marginTeknisi${n}`])
    }
  }))
  return hasil
}

export const formatPerforma = (x) => (x === null || x === undefined ? '–' : x.toLocaleString('id-ID', { minimumFractionDigits: 2, maximumFractionDigits: 2 }))
