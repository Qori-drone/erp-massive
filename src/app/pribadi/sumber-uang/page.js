'use client'

import { AMBIL_TOKO, BULAN_MULAI, ID_OWNER } from '@/lib/uangToko'
import CatatanBulanan from '../_ui/CatatanBulanan'

const ATUR = {
  // Dulu bernama "Sumber Uang"; nama koleksi dan alamat halaman tidak diganti.
  koleksi: 'pribadiSumberUang', event: 'erp:sumber-uang-baru', judul: 'Pemasukan Pribadi', judulBaru: 'Uang Masuk Baru',
  labelTotal: 'Total Uang Masuk', labelKategori: 'Dari mana', contoh: 'Keterangan (opsional)',
  kategori: [AMBIL_TOKO, 'Bunga SeaBank', 'Diberi Orang Tua', 'Lain-lain'],
}
// Gaji owner dicatat di Pengambilan Gaji; di sini hanya ditampilkan & dijumlahkan.
ATUR.otomatis = {
  koleksi: 'ambilGaji', kolom: 'idKaryawan', nilai: ID_OWNER, sejak: `${BULAN_MULAI}-01`, halaman: '/pengambilan-gaji',
  jadi: (a) => ({ kategori: 'Gaji Toko', keterangan: a.keterangan, metode: 'Dari Pengambilan Gaji' }),
}
export default function SumberUangPage() { return <CatatanBulanan atur={ATUR} /> }
