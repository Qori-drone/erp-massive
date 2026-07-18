// Integrasi Google Sheets/Drive — dipakai untuk mengarsipkan data Cold (yang
// sudah "beku"/tidak butuh dibuka lagi kecuali untuk audit langka) ke luar
// Firestore, sekaligus fitur "Cek Data Lawas" untuk mencarinya kembali.
//
// PENTING soal struktur: 1 FILE SPREADSHEET PER TAHUN (bukan digabung 1 file
// besar), dan di dalam file itu 1 TAB/SHEET PER BULAN — supaya kalaupun
// volume transaksi membesar drastis di masa depan (ribuan per hari), tidak
// pernah mentok batas 10 juta sel per file Google Sheets, karena tahun
// berikutnya otomatis bikin file baru.
//
// File ini hanya boleh dipanggil dari SERVER (API route / server action) —
// jangan diimport dari komponen client, karena berisi private key.
import { google } from 'googleapis'

const SCOPES = [
  'https://www.googleapis.com/auth/spreadsheets',
  'https://www.googleapis.com/auth/drive',
]

// Nama field di .env.local wajib diisi lewat setup Service Account —
// lihat komentar di .env.local untuk cara mendapatkannya.
function getAuthClient() {
  const clientEmail = process.env.GOOGLE_SHEETS_CLIENT_EMAIL
  const privateKey = (process.env.GOOGLE_SHEETS_PRIVATE_KEY || '').replace(/\\n/g, '\n')
  if (!clientEmail || !privateKey) {
    throw new Error('GOOGLE_SHEETS_CLIENT_EMAIL / GOOGLE_SHEETS_PRIVATE_KEY belum diisi di .env.local')
  }
  return new google.auth.JWT(clientEmail, null, privateKey, SCOPES)
}

const BULAN_NAMA = [
  'Januari', 'Februari', 'Maret', 'April', 'Mei', 'Juni',
  'Juli', 'Agustus', 'September', 'Oktober', 'November', 'Desember',
]

// Kolom baku untuk 1 baris arsip — gabungan info transaksi + 1 item
// pekerjaan (kalau 1 transaksi punya 3 item pekerjaan, jadi 3 baris dengan
// info transaksi yang sama, supaya gampang di-filter/dicari per baris tanpa
// perlu "buka" struktur bersarang lagi.
export const KOLOM_ARSIP = [
  'kodeToko', 'kodeService', 'tanggalMasuk', 'tanggalDiambil', 'status',
  'namaPelanggan', 'noHp', 'alamat', 'kecamatan', 'kabupaten',
  'jenisUnit', 'merk', 'kerusakan', 'karyawan',
  // Kolom pekerjaan (kosong kalau transaksi tidak punya item pekerjaan)
  'pekerjaanTeknisi', 'pekerjaanKategori', 'pekerjaanSubKategori', 'pekerjaanRincian',
  'pekerjaanGaransi', 'pekerjaanBiayaDeal', 'pekerjaanModalTF', 'pekerjaanModalCash',
  'bayarCash', 'nominalTF', 'bayarVia',
]

// Cari file spreadsheet arsip untuk 1 tahun tertentu di dalam folder arsip.
// Kalau belum ada, buat baru (nama file: "Arsip ERP Massive {tahun}") dan
// taruh di folder arsip yang sudah di-share ke service account.
export async function cariAtauBuatSpreadsheetTahun(tahun) {
  const auth = getAuthClient()
  const drive = google.drive({ version: 'v3', auth })
  const sheets = google.sheets({ version: 'v4', auth })
  const folderId = process.env.GOOGLE_DRIVE_ARCHIVE_FOLDER_ID
  if (!folderId || folderId === 'ISI_DENGAN_ID_FOLDER_DRIVE_KAMU') {
    throw new Error('GOOGLE_DRIVE_ARCHIVE_FOLDER_ID belum diisi di .env.local')
  }

  const namaFile = `Arsip ERP Massive ${tahun}`
  const cari = await drive.files.list({
    q: `name='${namaFile}' and '${folderId}' in parents and trashed=false`,
    fields: 'files(id, name)',
  })

  if (cari.data.files && cari.data.files.length > 0) {
    return cari.data.files[0].id
  }

  const dibuat = await drive.files.create({
    requestBody: {
      name: namaFile,
      mimeType: 'application/vnd.google-apps.spreadsheet',
      parents: [folderId],
    },
    fields: 'id',
  })
  const spreadsheetId = dibuat.data.id

  // Hapus sheet default "Sheet1" nanti setelah tab bulan pertama dibuat
  // (Sheets tidak boleh 0 sheet, jadi urutannya: buat tab bulan dulu, baru
  // hapus Sheet1) — dilakukan di dalam pastikanSheetBulan().
  return spreadsheetId
}

// Pastikan tab/sheet untuk bulan tertentu ada di dalam spreadsheet tahun
// itu, dengan header kolom di baris 1. Kalau belum ada, dibuat.
export async function pastikanSheetBulan(spreadsheetId, bulanKe1sampai12) {
  const auth = getAuthClient()
  const sheets = google.sheets({ version: 'v4', auth })
  const namaSheet = BULAN_NAMA[bulanKe1sampai12 - 1]

  const meta = await sheets.spreadsheets.get({ spreadsheetId })
  const sheetAda = meta.data.sheets.find((s) => s.properties.title === namaSheet)
  const sheet1 = meta.data.sheets.find((s) => s.properties.title === 'Sheet1')

  if (!sheetAda) {
    await sheets.spreadsheets.batchUpdate({
      spreadsheetId,
      requestBody: {
        requests: [{ addSheet: { properties: { title: namaSheet } } }],
      },
    })
    await sheets.spreadsheets.values.update({
      spreadsheetId,
      range: `${namaSheet}!A1`,
      valueInputOption: 'RAW',
      requestBody: { values: [KOLOM_ARSIP] },
    })
    // Sheet1 default cuma dihapus SETELAH ada minimal 1 sheet lain (spreadsheet
    // tidak boleh kosong sheet sama sekali).
    if (sheet1) {
      await sheets.spreadsheets.batchUpdate({
        spreadsheetId,
        requestBody: {
          requests: [{ deleteSheet: { sheetId: sheet1.properties.sheetId } }],
        },
      })
    }
  }

  return namaSheet
}

// Tulis banyak baris sekaligus ke tab bulan tertentu (dipanggil sekali per
// batch arsip, BUKAN per transaksi — sesuai prinsip "kirim massal berkala").
export async function tambahBarisArsip(spreadsheetId, namaSheet, barisArray) {
  if (barisArray.length === 0) return
  const auth = getAuthClient()
  const sheets = google.sheets({ version: 'v4', auth })
  const values = barisArray.map((row) => KOLOM_ARSIP.map((k) => row[k] ?? ''))
  await sheets.spreadsheets.values.append({
    spreadsheetId,
    range: `${namaSheet}!A1`,
    valueInputOption: 'RAW',
    insertDataOption: 'INSERT_ROWS',
    requestBody: { values },
  })
}

// Cari kata kunci di 1 tab bulan tertentu — dipakai fitur "Cek Data Lawas".
// Tarik seluruh isi tab itu (bukan query server-side, Sheets tidak
// menyediakan itu), lalu filter di kode. Wajar untuk fitur yang jarang
// dipakai & datanya sudah dipecah per bulan (jadi ukurannya tetap kecil).
export async function cariDiSheetBulan(spreadsheetId, namaSheet, kataKunci) {
  const auth = getAuthClient()
  const sheets = google.sheets({ version: 'v4', auth })
  let resp
  try {
    resp = await sheets.spreadsheets.values.get({
      spreadsheetId, range: `${namaSheet}!A1:Z100000`,
    })
  } catch {
    return [] // tab bulan itu belum pernah dibuat / tidak ada datanya
  }
  const rows = resp.data.values || []
  if (rows.length < 2) return []
  const header = rows[0]
  const kunciLower = kataKunci.toLowerCase()
  const KOLOM_DICARI = ['namaPelanggan', 'noHp', 'kodeService', 'merk', 'kerusakan']
  return rows.slice(1)
    .map((r) => Object.fromEntries(header.map((h, i) => [h, r[i] ?? ''])))
    .filter((r) => KOLOM_DICARI.some((k) => (r[k] || '').toLowerCase().includes(kunciLower)))
}

export { BULAN_NAMA }
