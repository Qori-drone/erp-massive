// Rangkuman profit (permintaan owner, 29 Des 2026):
//   profit = margin − operasional − gaji semua orang
//
// Disusun dua tingkat (2 Jan 2027, lihat lib/tim.js):
//   hasil toko = margin − gaji teknisi
//   profit     = hasil toko − biaya pusat (gaji tim pusat + operasional)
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
import { timDari } from '@/lib/tim'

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
  const gajiTim = (tim) => barisGaji.filter((k) => timDari(k) === tim).map((k) => [k.nama, k.total])
  const ada = (l) => l.filter(([, n]) => n)
  return rapikan({
    margin, operasional: beban.map(([a, n]) => [namaAkun(a), n]), lain,
    gajiTeknisi: ada(gajiTim('toko')), gajiPusat: ada([...gajiTim('pusat'), ...Object.entries(luar)]),
  })
}

const rapikan = ({ margin, operasional, gajiTeknisi, gajiPusat, lain }) => {
  const urut = (l) => [...l].sort((a, b) => b[1] - a[1])
  const h = { margin, operasional: urut(operasional), gajiTeknisi: urut(gajiTeknisi), gajiPusat: urut(gajiPusat), lain: urut(lain) }
  h.totalOperasional = jumlah(h.operasional)
  h.totalGajiTeknisi = jumlah(h.gajiTeknisi)
  h.totalGajiPusat = jumlah(h.gajiPusat)
  h.hasilToko = margin - h.totalGajiTeknisi
  h.biayaPusat = h.totalGajiPusat + h.totalOperasional
  h.totalLain = jumlah(h.lain)
  h.profit = h.hasilToko - h.biayaPusat
  h.sisa = h.profit - h.totalLain
  return h
}

// Beberapa bulan jadi satu (mis. setahun).
export const gabungProfit = (daftar) => {
  const satukan = (kunci) => Object.entries(daftar.reduce((m, h) => { h[kunci].forEach(([a, n]) => { m[a] = (m[a] || 0) + n }); return m }, {}))
  return rapikan({ margin: daftar.reduce((s, h) => s + h.margin, 0), operasional: satukan('operasional'), gajiTeknisi: satukan('gajiTeknisi'), gajiPusat: satukan('gajiPusat'), lain: satukan('lain') })
}
