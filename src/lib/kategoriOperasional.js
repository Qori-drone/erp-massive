// Kategori biaya operasional (disusun ulang 31 Des 2026, permintaan owner):
// 8 kelompok, 40 kategori, dan `sub` = barang / jenis yang dibeli berulang supaya
// tinggal diketuk. Yang dipakai aplikasi adalah koleksi `kategoriOperasional`
// { grup, nama, frekuensi, sub: [], urut, aktif }; daftar ini isi awalnya.
// Sub baru bisa ditambah langsung dari formulir biaya atau Kelola Kategori.
// Nama toko / motor / rekening tidak lagi memakai kurung siku di nama kategori.
const H = 'Harian / Dadakan', B = 'Rutin Bulanan', T = 'Rutin Tahunan'

const DAFTAR = {
  'Bahan & Alat Service': [
    ['Lem & Solasi', H, ['Lem LCD', 'Lem Dextone', 'Lem UV', 'Lem Bakar', 'Solasi Listrik Hitam', 'Solasi Kertas', 'Solasi Antistatis', 'Solasi Aluminium Foil', 'Double Tip Busa']],
    ['Solder & Timah', H, ['Timah Gulung / Tenol', 'Timah Cair', 'Solder Wick', 'Flux', 'Kabel Jumper']],
    ['Cairan Service', H, ['IPA', 'Thinner', 'Glue Breaker', 'Anti Karat']],
    ['Alat Service', H, ['Mata Solder', 'Mata Pisau', 'Baterai Multitester', 'Tang', 'Capit Buaya', 'Kabel Power', 'Alat Tes']],
    ['Bahan Service Lain', H, ['Plastik Seal']],
    ['Ongkir & Retur', H, ['Ongkir Barang Batal', 'Ongkir Retur', 'Ongkir Pelanggan']],
    ['Sewa Server', H, ['UnlockTool']], // per jam, dibagi ke pekerjaan (lib/server.js)
    ['Stok Sparepart', H, ['Keytune / Switch', 'Konektor Cas', 'Speaker', 'Buzzer', 'Tombol', 'Komponen Mesin']],
  ],
  'Dapur & Tim': [
    ['Air Galon', H, ['Isi Ulang 1 Galon', 'Isi Ulang 2 Galon', 'Isi Ulang 3 Galon']],
    ['Beras', H, ['Beras Ngawiti Mas', 'Beras Tanak Mas', 'Beras Anak Raja', 'Beras Kano', 'Beras Lahap']],
    ['Minuman & Cemilan', H, ['Es Teh', 'Es Jeruk', 'Es Lainnya', 'Jajan & Gorengan', 'Buah', 'Energen', 'Anget Sari', 'Good Day', 'Nescafe', 'Kapal Api', 'Teh', 'Gula']],
    ['Makan & Acara Tim', H, ['Makan Bersama', 'Purna Magang', 'Syukuran', 'Acara Lainnya']],
    ['Hadiah & Hampers', T, ['Hampers Idul Fitri']],
  ],
  'Kebutuhan Toko': [
    ['Alat Tulis & Label', H, ['Label', 'Solasi Bening Kecil', 'Solasi Bening Besar', 'Pulpen', 'Isi Binder', 'Spidol', 'Tinta Spidol', 'Correction Tape', 'Double Tip']],
    ['Cetak & Fotokopi', H, ['Cetak Nota', 'Print / Fotokopi', 'Laminating', 'Lowongan Kerja']],
    ['Kebersihan & Harian', H, ['Sabun Cuci Piring', 'Sabun Lantai', 'Tisu', 'Obat Nyamuk / Semut', 'Korek', 'Lilin', 'Baterai']],
    ['Perbaikan Ruko', H, ['Lampu', 'Baut, Lem & Perkakas', 'Bahan Bangunan', 'Pintu & Kunci', 'Rak & Perabot', 'Servis Alat Toko']],
  ],
  'Tagihan': [
    ['Listrik', B, ['Listrik Toko', 'Listrik Kamar Mandi Umum']],
    ['Air PDAM', B, []],
    ['Wifi', B, ['Wifi Bulanan', 'Pemasangan Wifi']],
    ['Pulsa & Kuota Toko', H, ['Nomor Admin Q-TECH', 'Nomor Admin Daleman']],
    ['Iuran & Sampah', H, ['Jimpitan', 'Iuran Sampah', 'Iuran RT', 'Iuran 17 Agustus']],
    ['Sewa Ruko', T, []],
    ['Langganan', T, ['Shopee VIP', 'Borneo Schematic']],
    ['Pajak', T, []],
  ],
  'Motor': [
    ['Bensin Revo', H, ['Bensin SPBU', 'Bensin Eceran']],
    ['Bensin Supra', H, ['Bensin SPBU', 'Bensin Eceran']],
    ['Servis Revo', H, ['Ganti Oli', 'Tambal / Pompa Ban', 'Ganti Ban', 'Rantai & Gir', 'Busi & Kelistrikan', 'Rem', 'Servis Mesin']],
    ['Servis Supra', H, ['Ganti Oli', 'Tambal / Pompa Ban', 'Ganti Ban', 'Rantai & Gir', 'Busi & Kelistrikan', 'Rem', 'Servis Mesin']],
    ['STNK & Plat', T, ['STNK Revo', 'STNK Supra', 'Plat Revo', 'Plat Supra']],
  ],
  'Pemasaran': [
    ['Iklan Online', H, ['Instagram Ads', 'Facebook Ads']],
    ['Brosur & Kartu Nama', H, ['Kartu Nama', 'Poster / Brosur', 'MMT / Spanduk']],
    ['Website', T, ['Domain', 'Hosting', 'Pembuatan Website']],
  ],
  // Admin Bank = biaya bulanan rekening. Admin TF = biaya tambahan saat transfer
  // untuk toko (yang pribadi masuk Konsumsi Rumah Tangga).
  'Keuangan': [
    ['Admin Bank', B, ['BCA Qori', 'BRI Qori', 'BRI Hanna', 'SeaBank Qori', 'SeaBank Hanna', 'DANA Qori']],
    ['Admin TF', H, []],
    ['Angsuran KUR', B, []],
    ['Bunga KUR', B, []],
    ['Bunga Pinjaman Lain', B, ['Bunga SeaBank']],
  ],
  'Lain-lain': [
    ['Pelatihan', H, ['Kursus']],
    ['Lain-lain', H, []],
  ],
}

export const GRUP_OPERASIONAL = Object.keys(DAFTAR)
export const KATEGORI_AWAL = Object.entries(DAFTAR).flatMap(([grup, l]) => l.map(([nama, frekuensi, sub]) => ({ grup, nama, frekuensi, sub })))
  .map((k, i) => ({ ...k, urut: i + 1 }))

const posisi = (g) => { const i = GRUP_OPERASIONAL.indexOf(g); return i < 0 ? 99 : i }
export const urutkanKategori = (l) => [...l].sort((a, b) => posisi(a.grup) - posisi(b.grup) || a.grup.localeCompare(b.grup) || (a.urut || 999) - (b.urut || 999) || a.nama.localeCompare(b.nama))
// Teks "a, b, c" <-> daftar sub (Kelola Kategori).
export const bacaSub = (teks) => [...new Map(String(teks || '').split(',').map((s) => s.trim().replace(/\s+/g, ' ')).filter(Boolean).map((s) => [s.toLowerCase(), s])).values()]
