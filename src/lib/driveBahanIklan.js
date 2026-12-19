// Server-only: dipakai dari API route untuk menampilkan dan menghapus gambar.
// Web app Apps Script membatasi akses hanya ke file gambar berawalan
// "bahan-iklan-" di folder Arsip ERP Massive.
import { panggilAppsScript } from '@/lib/appsScriptBahanIklan'

export async function ambilGambarDrive(fileId) {
  const { base64, mimeType } = await panggilAppsScript({ aksi: 'ambil', fileId })
  return { buffer: Buffer.from(base64, 'base64'), mimeType: mimeType || 'image/jpeg' }
}

export async function hapusGambarDrive(fileId) {
  await panggilAppsScript({ aksi: 'hapus', fileId })
}
