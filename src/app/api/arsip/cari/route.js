// API route server-side untuk fitur "Cek Data Lawas" — mencari kata kunci
// di dalam arsip Google Sheets (data Cold yang sudah dipindah keluar dari
// Firestore). Sengaja lewat API route (bukan dipanggil langsung dari
// komponen client) karena googleSheets.js butuh private key Service Account
// yang tidak boleh sampai terkirim ke browser.
import { tahunWIB } from '@/lib/tanggal'
import { NextResponse } from 'next/server'
import { cariDiSheetBulan, BULAN_NAMA } from '@/lib/googleSheets'
import { google } from 'googleapis'

export async function GET(request) {
  const { searchParams } = new URL(request.url)
  const kataKunci = (searchParams.get('kata') || '').trim()
  const tahunParam = searchParams.get('tahun')

  if (!kataKunci || kataKunci.length < 2) {
    return NextResponse.json({ error: 'Kata kunci minimal 2 karakter.' }, { status: 400 })
  }

  try {
    // Kalau tahun tidak dipilih, cari di 5 tahun terakhir sekaligus (arsip
    // biasanya baru dibuat untuk tahun-tahun yang sudah benar-benar lama,
    // jadi rentang ini cukup aman & tidak akan terlalu berat).
    const tahunSekarang = tahunWIB()
    const daftarTahun = tahunParam
      ? [Number(tahunParam)]
      : Array.from({ length: 5 }, (_, i) => tahunSekarang - i)

    const hasilSemua = []
    for (const tahun of daftarTahun) {
      let spreadsheetId
      try {
        spreadsheetId = await cariSpreadsheetTahunTanpaBuat(tahun)
      } catch {
        continue
      }
      if (!spreadsheetId) continue

      // Cari di semua 12 tab bulan — tab yang belum pernah dibuat otomatis
      // dilewati (cariDiSheetBulan mengembalikan array kosong kalau gagal).
      const hasilTahunIni = await Promise.all(
        BULAN_NAMA.map((_, idx) => cariDiSheetBulan(spreadsheetId, BULAN_NAMA[idx], kataKunci))
      )
      hasilTahunIni.forEach((rows) => {
        rows.forEach((r) => hasilSemua.push({ ...r, _tahunArsip: tahun }))
      })
    }

    return NextResponse.json({ hasil: hasilSemua })
  } catch (e) {
    return NextResponse.json({ error: e.message || 'Gagal mencari data arsip.' }, { status: 500 })
  }
}

// Sama seperti cariAtauBuatSpreadsheetTahun tapi TIDAK membuat file baru
// kalau belum ada — untuk pencarian, tahun yang belum pernah diarsipkan
// harus dilewati saja, bukan malah bikin file kosong baru.
async function cariSpreadsheetTahunTanpaBuat(tahun) {
  const clientEmail = process.env.GOOGLE_SHEETS_CLIENT_EMAIL
  const privateKey = (process.env.GOOGLE_SHEETS_PRIVATE_KEY || '').replace(/\\n/g, '\n')
  const folderId = process.env.GOOGLE_DRIVE_ARCHIVE_FOLDER_ID
  if (!clientEmail || !privateKey || !folderId) return null

  const auth = new google.auth.JWT(clientEmail, null, privateKey, ['https://www.googleapis.com/auth/drive.readonly'])
  const drive = google.drive({ version: 'v3', auth })
  const namaFile = `Arsip ERP Massive ${tahun}`
  const cari = await drive.files.list({
    q: `name='${namaFile}' and '${folderId}' in parents and trashed=false`,
    fields: 'files(id, name)',
  })
  return cari.data.files && cari.data.files.length > 0 ? cari.data.files[0].id : null
}
