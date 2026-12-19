// Server-only: dipakai dari API route.
// Gambar bahan iklan disimpan ke Google Drive lewat web app Google Apps Script
// "ERP Bahan Iklan - Upload Drive" yang berjalan atas nama pemilik akun Gmail,
// karena Service Account tidak punya kuota penyimpanan di Drive Gmail pribadi.
// Web app itu sendiri membatasi akses hanya ke file gambar berawalan
// "bahan-iklan-" di folder Arsip ERP Massive.
const APPS_SCRIPT_URL = process.env.APPS_SCRIPT_BAHAN_IKLAN_URL || 'https://script.google.com/macros/s/AKfycbyp8LNIaulyW-La4psMPJaJM6QBlVBWAMcof0kE66hPMOa3TzS_ULo7N6GFK8slTMf8/exec'

async function panggilAppsScript(body) {
  const res = await fetch(APPS_SCRIPT_URL, {
    method: 'POST',
    headers: { 'Content-Type': 'text/plain;charset=utf-8' },
    body: JSON.stringify(body),
    redirect: 'follow',
    cache: 'no-store',
  })
  const teks = await res.text()
  let data
  try {
    data = JSON.parse(teks)
  } catch {
    throw new Error('Respon penyimpanan Drive tidak valid')
  }
  if (data.error) throw new Error(data.error)
  return data
}

export async function uploadGambarDrive(buffer) {
  const { fileId } = await panggilAppsScript({ aksi: 'upload', base64: buffer.toString('base64') })
  return fileId
}

export async function ambilGambarDrive(fileId) {
  const { base64, mimeType } = await panggilAppsScript({ aksi: 'ambil', fileId })
  return { buffer: Buffer.from(base64, 'base64'), mimeType: mimeType || 'image/jpeg' }
}

export async function hapusGambarDrive(fileId) {
  await panggilAppsScript({ aksi: 'hapus', fileId })
}
