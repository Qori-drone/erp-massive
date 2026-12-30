'use client'

import { AMBIL_TOKO } from '@/lib/uangToko'
import CatatanBulanan from '../_ui/CatatanBulanan'

const ATUR = {
  koleksi: 'pribadiSumberUang', event: 'erp:sumber-uang-baru', judul: 'Sumber Uang', judulBaru: 'Uang Masuk Baru',
  labelTotal: 'Total Uang Masuk', labelKategori: 'Dari mana', contoh: 'Keterangan (opsional)',
  kategori: [AMBIL_TOKO, 'Bunga SeaBank', 'Diberi Orang Tua', 'Lain-lain'],
}
export default function SumberUangPage() { return <CatatanBulanan atur={ATUR} /> }
