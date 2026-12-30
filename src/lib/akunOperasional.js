// Akun akuntansi untuk biaya operasional (acuan SAK EMKM, permintaan owner
// 27 Des 2026). Setiap catatan biayaOperasional punya field `akun`; kategori
// lama (Bensin, Lem LCD, dst) tetap ada sebagai rincian di bawah akun.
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
  'Acara': 'Gaji & kesejahteraan',
  'Bensin': 'Kendaraan',
  'Dapur Bersama': 'Gaji & kesejahteraan',
  'Iuran Sosial': 'Umum & iuran',
  'Keb. Administrasi': 'Perlengkapan toko',
  'Keb. Kebersihan': 'Perlengkapan toko',
  'Keb. Service': 'Biaya langsung servis',
  'Kendala Bangunan Ruko': 'Perbaikan & pemeliharaan',
  'Kendaraan': 'Kendaraan',
  'Langganan': 'Umum & iuran',
  'Marketing': 'Pemasaran',
  'Motor': 'Kendaraan',
  'Pajak': 'Umum & iuran',
  'Pulsa / Kuota': 'Listrik, air & internet',
  'Rekening': 'Beban keuangan',
  'Service Motor': 'Kendaraan',
  'Sewa': 'Sewa dibayar di muka',
  'Sosial': 'Gaji & kesejahteraan',
  'Stok': AKUN_STOK,
  'Utilitas': 'Listrik, air & internet',
}
// Pengecualian menurut nama kategori (lebih dulu dari grupnya).
const AKUN_PER_KATEGORI = [
  [/^angsuran/i, 'Angsuran pinjaman'],
  [/^alat service/i, 'Perlengkapan toko'],
  [/^bahan latihan lcd/i, 'Biaya langsung servis'],
  [/^bahan latihan/i, 'Pelatihan'],
  [/^baterai multitester/i, 'Perlengkapan toko'],
  [/^(korek|lilin|obat nyamuk)/i, 'Perlengkapan toko'],
  [/^iuran sampah/i, 'Umum & iuran'],
  [/massiveindonesia\.com/i, 'Pemasaran'],
]

// Akun bawaan sebuah kategori ({ grup, nama } atau { grup, kategori }).
export const akunBawaan = (k) => {
  const nama = k?.nama || k?.kategori || ''
  return AKUN_PER_KATEGORI.find(([pola]) => pola.test(nama))?.[1] || AKUN_PER_GRUP[k?.grup] || 'Umum & iuran'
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
