// Web app Google Apps Script "ERP Bahan Iklan - Upload Drive" yang menyimpan
// gambar bahan iklan ke Drive atas nama pemilik akun Gmail. Bisa dipanggil
// dari browser maupun server (respon JSON, tanpa preflight CORS).
export const APPS_SCRIPT_BAHAN_IKLAN_URL =
  process.env.NEXT_PUBLIC_APPS_SCRIPT_BAHAN_IKLAN_URL ||
  'https://script.google.com/macros/s/AKfycbyp8LNIaulyW-La4psMPJaJM6QBlVBWAMcof0kE66hPMOa3TzS_ULo7N6GFK8slTMf8/exec'

export async function panggilAppsScript(body) {
  const res = await fetch(APPS_SCRIPT_BAHAN_IKLAN_URL, {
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
