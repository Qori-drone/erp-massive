// Rangkuman profit (permintaan owner, 29 Des 2026):
//   profit = margin − operasional − gaji semua orang
//
// - margin      : rekapMargin (semua toko), menurut bulan unit diambil.
// - operasional : biayaOperasional yang termasuk beban (lib/akunOperasional.js).
//   Angsuran pinjaman, sewa dibayar di muka, stok & aset BUKAN beban, jadi
//   dilaporkan terpisah sebagai "uang keluar lain".
// - gaji        : total gaji di Penentuan Gaji, ditambah pengambilan orang di
//   luar karyawan (Keluarga Qori) — sama seperti "Gaji Semua Tim" di sheet.
//
// Fungsi murni (tanpa Firestore) supaya bisa diuji.
import { AKUN_STOK, labelAkun, ringkasAkun } from '@/lib/akunOperasional'

const jumlah = (l) => l.reduce((s, [, n]) => s + n, 0)
const angka = (x) => Number(x) || 0
// Di biaya operasional akun ini isinya konsumsi & acara, bukan gaji.
const namaAkun = (a) => (a === 'Gaji & kesejahteraan' ? 'Konsumsi & kesejahteraan' : labelAkun(a))

export const hitungProfit = ({ rekapMargin, rekapModalStok = [], biaya, barisGaji, ambil }) => {
  const margin = rekapMargin.reduce((s, d) => s + angka(d?.total), 0)
  const { beban, bukan } = ringkasAkun(biaya)
  // Sparepart yang terpakai sudah mengurangi margin, jadi di "uang keluar lain"
  // hanya tambahan stoknya (dibeli − terpakai); minus = stok lama yang terpakai.
  const terpakai = rekapModalStok.reduce((s, d) => s + angka(d?.total), 0)
  const stok = (bukan.find(([a]) => a === AKUN_STOK)?.[1] || 0) - terpakai
  const lain = [...bukan.filter(([a]) => a !== AKUN_STOK), ...(stok ? [['Tambahan stok sparepart', stok]] : [])]
  const idKaryawan = new Set(barisGaji.map((k) => k.id))
  const luar = {}
  ambil.filter((a) => !idKaryawan.has(a.idKaryawan)).forEach((a) => { luar[a.nama] = (luar[a.nama] || 0) + angka(a.nominal) })
  const gaji = [...barisGaji.map((k) => [k.nama, k.total]), ...Object.entries(luar)].filter(([, n]) => n)
  return rapikan({ margin, operasional: beban.map(([a, n]) => [namaAkun(a), n]), gaji, lain })
}

const rapikan = ({ margin, operasional, gaji, lain }) => {
  const urut = (l) => [...l].sort((a, b) => b[1] - a[1])
  const h = { margin, operasional: urut(operasional), gaji: urut(gaji), lain: urut(lain) }
  h.totalOperasional = jumlah(h.operasional)
  h.totalGaji = jumlah(h.gaji)
  h.totalLain = jumlah(h.lain)
  h.profit = margin - h.totalOperasional - h.totalGaji
  h.sisa = h.profit - h.totalLain
  return h
}

// Beberapa bulan jadi satu (mis. setahun).
export const gabungProfit = (daftar) => {
  const satukan = (kunci) => Object.entries(daftar.reduce((m, h) => { h[kunci].forEach(([a, n]) => { m[a] = (m[a] || 0) + n }); return m }, {}))
  return rapikan({ margin: daftar.reduce((s, h) => s + h.margin, 0), operasional: satukan('operasional'), gaji: satukan('gaji'), lain: satukan('lain') })
}
