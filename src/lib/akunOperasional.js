// Akun akuntansi untuk biaya operasional (acuan SAK EMKM, permintaan owner
// 27 Des 2026). Setiap catatan biayaOperasional punya field `akun`; kategori
// (lib/kategoriOperasional.js) adalah rincian di bawah akun.
//
// Tidak semua uang keluar adalah beban: angsuran pinjaman, sewa dibayar di
// muka, pembelian aset, dan prive dikelompokkan terpisah (AKUN_BUKAN_BEBAN).
//
// `perluCek` (teks, opsional) di sebuah catatan = ada yang masih harus
// dilengkapi owner; hilang begitu catatannya dibuka lalu disimpan.

export const AKUN_BEBAN = [
  'Biaya langsung servis', 'Gaji & kesejahteraan', 'Sewa', 'Listrik, air & internet', 'Kendaraan',
  'Pemasaran', 'Perlengkapan toko', 'Perbaikan & pemeliharaan', 'Pelatihan', 'Umum & iuran',
  'Penyusutan', 'Beban keuangan',
]
export const AKUN_STOK = 'Persediaan sparepart' // lihat lib/stok.js
export const AKUN_BUKAN_BEBAN = [AKUN_STOK, 'Angsuran pinjaman', 'Sewa dibayar di muka', 'Aset tetap', 'Prive (pribadi)']

const AKUN_PER_GRUP = {
  'Bahan & Alat Service': 'Biaya langsung servis',
  'Dapur & Tim': 'Gaji & kesejahteraan',
  'Kebutuhan Toko': 'Perlengkapan toko',
  'Tagihan': 'Listrik, air & internet',
  'Motor': 'Kendaraan',
  'Pemasaran': 'Pemasaran',
  'Keuangan': 'Beban keuangan',
}
// Pengecualian menurut nama kategori (lebih dulu dari grupnya).
const AKUN_PER_KATEGORI = {
  'Alat Service': 'Perlengkapan toko',
  'Stok Sparepart': AKUN_STOK,
  'Perbaikan Ruko': 'Perbaikan & pemeliharaan',
  'Iuran & Sampah': 'Umum & iuran',
  'Sewa Ruko': 'Sewa dibayar di muka',
  'Langganan': 'Umum & iuran',
  'Pajak': 'Umum & iuran',
  'Angsuran KUR': 'Angsuran pinjaman',
  'Pelatihan': 'Pelatihan',
}

// Akun bawaan sebuah kategori ({ grup, nama } atau { grup, kategori }).
export const akunBawaan = (k) => {
  const nama = k?.nama || k?.kategori || ''
  return AKUN_PER_KATEGORI[nama] || (/^angsuran/i.test(nama) && 'Angsuran pinjaman') || AKUN_PER_GRUP[k?.grup] || 'Umum & iuran'
}
export const akunBiaya = (b) => b.akun || akunBawaan(b)
export const bukanBeban = (akun) => AKUN_BUKAN_BEBAN.includes(akun)

// Satu catatan -> [[akun, nominal]]. Hampir selalu satu; belanja stok yang
// sebagian barangnya keluar di luar transaksi (rusak, hilang, latihan) terbagi:
// bagian itu jadi beban, sisanya tetap persediaan.
export const bagianAkun = (b) => {
  const a = akunBiaya(b)
  const jumlah = b.jumlah || 0
  const keluar = a === AKUN_STOK && b.stokQty ? Math.round(jumlah * (b.stokKeluar || 0) / b.stokQty) : 0
  return keluar > 0 ? [['Biaya langsung servis', keluar], [a, jumlah - keluar]].filter(([, n]) => n) : [[a, jumlah]]
}

// Daftar biaya -> { beban: [[akun, total]], bukan: [[akun, total]], totalBeban, totalBukan }
export const ringkasAkun = (daftar) => {
  const m = {}
  daftar.forEach((b) => bagianAkun(b).forEach(([a, n]) => { m[a] = (m[a] || 0) + n }))
  const semua = Object.entries(m).sort((a, b) => b[1] - a[1])
  const beban = semua.filter(([a]) => !bukanBeban(a))
  const bukan = semua.filter(([a]) => bukanBeban(a))
  const jumlah = (l) => l.reduce((s, [, n]) => s + n, 0)
  return { beban, bukan, totalBeban: jumlah(beban), totalBukan: jumlah(bukan) }
}
