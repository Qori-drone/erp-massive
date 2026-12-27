'use client'

import CatatanBulanan from '../_ui/CatatanBulanan'

// Kolomnya mengikuti catatan pengeluaran harian owner: tanggal, kategori,
// keterangan, nominal, metode bayar.
const ATUR = {
  koleksi: 'pribadiKonsumsi', event: 'erp:konsumsi-baru', judul: 'Konsumsi Rumah Tangga', judulBaru: 'Pengeluaran Baru',
  labelTotal: 'Total Pengeluaran', labelKategori: 'Kategori', contoh: 'Untuk apa? Misal: Soto, bensin, sabun',
  kategori: ['Makan & Minum', 'Transportasi', 'Kebutuhan Rumah', 'Anak', 'Kesehatan', 'Hiburan', 'Lain-lain'],
  metode: ['Cash', 'Kartu Kredit', 'QRIS / Transfer'],
}
export default function KonsumsiPage() { return <CatatanBulanan atur={ATUR} /> }
