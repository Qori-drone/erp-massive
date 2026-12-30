'use client'

import CatatanBulanan from '../_ui/CatatanBulanan'
import { DAFTAR_HUTANG } from '../_ui/umum'

// Kolomnya mengikuti catatan pengeluaran harian owner: tanggal, kategori,
// keterangan, nominal, metode bayar. Metode 'Hutang' punya
// field tambahan `hutang` (hutang yang mana).
const ATUR = {
  koleksi: 'pribadiKonsumsi', event: 'erp:konsumsi-baru', judul: 'Konsumsi Rumah Tangga', judulBaru: 'Pengeluaran Baru',
  labelTotal: 'Total Pengeluaran', labelKategori: 'Kategori', contoh: 'Untuk apa? Misal: Soto, bensin, sabun',
  kategori: ['Makan & Minum', 'Transportasi', 'Kebutuhan Rumah', 'Anak', 'Kesehatan', 'Hiburan', 'Admin TF', 'Lain-lain'],
  metode: ['Cash', 'TF/QRIS', 'Hutang'],
  hutang: [...DAFTAR_HUTANG, 'Lain-lain'],
}
export default function KonsumsiPage() { return <CatatanBulanan atur={ATUR} /> }
