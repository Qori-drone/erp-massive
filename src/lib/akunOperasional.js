// Akun akuntansi untuk biaya operasional (acuan SAK EMKM, permintaan owner
// 27 Des 2026). Setiap catatan biayaOperasional punya field `akun`; kategori
// (lib/kategoriOperasional.js) adalah rincian di bawah akun.
//
// Tidak semua uang keluar adalah beban: angsuran pinjaman, langganan dibayar di
// muka, pembelian aset, dan prive dikelompokkan terpisah (AKUN_BUKAN_BEBAN).
//
// `perluCek` (teks, opsional) di sebuah catatan = ada yang masih harus
// dilengkapi owner; hilang begitu catatannya dibuka lalu disimpan.

export const AKUN_BEBAN = [
  'Biaya langsung servis', 'Gaji & kesejahteraan', 'Sewa', 'Langganan', 'Listrik, air & internet', 'Kendaraan',
  'Pemasaran', 'Perlengkapan toko', 'Perbaikan & pemeliharaan', 'Pelatihan', 'Umum & iuran',
  'Penyusutan', 'Beban keuangan',
]
// Sewa ruko disebut langganan (permintaan owner, 1 Jan 2027). Nama akunnya di data
// tetap 'Sewa' supaya di profit punya baris sendiri.
// Wifi dicatat sebagai langganan, jadi akun listrik & air tinggal berisi pulsa selain itu.
const LABEL_AKUN = { Sewa: 'Langganan ruko', 'Listrik, air & internet': 'Listrik, air & pulsa' }
export const labelAkun = (a) => LABEL_AKUN[a] || a
export const AKUN_HANGUS = 'Hangus rugi' // otomatis, tidak dipilih sendiri
export const AKUN_STOK = 'Persediaan sparepart' // lihat lib/stok.js
export const AKUN_DIMUKA = 'Dibayar di muka' // langganan > 1 bulan, lihat lib/langganan.js
export const AKUN_BUKAN_BEBAN = [AKUN_STOK, 'Angsuran pinjaman', AKUN_DIMUKA, 'Aset tetap', 'Prive (pribadi)']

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
  'Langganan': 'Langganan',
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

// Stok yang keluar di luar transaksi (rusak, hilang, latihan). Barang hangus &
// refund yang kurang dari harga beli punya catatan sendiri dengan `rugi`
// (lib/retur.js), supaya masuk di bulan kejadiannya, bukan bulan belanjanya.
export const rugiStok = (b) => (b.stokQty ? Math.round((b.jumlah || 0) * (b.stokKeluar || 0) / b.stokQty) : 0)

// Stok lama yang didata ulang (stokAwal) tidak punya uang keluar: hanya ruginya.
// Satu catatan -> [[akun, nominal]]. Hampir selalu satu; belanja stok yang
// sebagian barangnya keluar di luar transaksi (rusak, hilang, latihan) terbagi:
// bagian itu jadi beban, sisanya tetap persediaan.
export const bagianAkun = (b) => {
  const a = akunBiaya(b)
  const jumlah = b.jumlah || 0
  const keluar = a === AKUN_STOK ? rugiStok(b) : 0
  if (b.rugi) return [[AKUN_HANGUS, b.rugi], [a, jumlah - b.rugi]].filter(([, n]) => n)
  // Jatah bulanan langganan: jadi beban, mengurangi yang dibayar di muka.
  if (b.amortisasi) return [[a, b.amortisasi], [AKUN_DIMUKA, -b.amortisasi]]
  if (b.stokAwal) return keluar > 0 ? [[AKUN_HANGUS, keluar]] : []
  return keluar > 0 ? [[AKUN_HANGUS, keluar], [a, jumlah - keluar]].filter(([, n]) => n) : [[a, jumlah]]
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
