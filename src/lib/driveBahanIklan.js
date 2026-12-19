// Server-only: dipakai dari API route, jangan diimport ke komponen client
// karena memakai private key Service Account.
import { google } from 'googleapis'
import { Readable } from 'stream'

// Folder "Arsip ERP Massive" di Drive. Service Account erp-massive-sheets
// sudah berstatus writer di folder ini.
const FOLDER_ID = process.env.GOOGLE_DRIVE_BAHAN_IKLAN_FOLDER_ID || '1nk_pG6Yt5SrLhlelkDYjhPBOTHgYlDg8'

function getDrive() {
  const clientEmail = process.env.GOOGLE_SHEETS_CLIENT_EMAIL
  const privateKey = (process.env.GOOGLE_SHEETS_PRIVATE_KEY || '').replace(/\\n/g, '\n')
  if (!clientEmail || !privateKey) {
    throw new Error('GOOGLE_SHEETS_CLIENT_EMAIL / GOOGLE_SHEETS_PRIVATE_KEY belum diisi di Environment Variables Vercel')
  }
  const auth = new google.auth.JWT(clientEmail, null, privateKey, ['https://www.googleapis.com/auth/drive'])
  return google.drive({ version: 'v3', auth })
}

export async function uploadGambarDrive(buffer, mimeType, namaFile) {
  const drive = getDrive()
  const res = await drive.files.create({
    requestBody: { name: namaFile, parents: [FOLDER_ID] },
    media: { mimeType, body: Readable.from(buffer) },
    fields: 'id',
    supportsAllDrives: true,
  })
  return res.data.id
}

const PREFIX_NAMA = 'bahan-iklan-'

// Hanya file yang diunggah halaman Bahan Iklan FB (nama berawalan
// "bahan-iklan-" di folder bahan iklan) yang boleh dibaca atau dihapus,
// supaya file lain di folder yang sama (misalnya arsip) tidak tersentuh.
async function pastikanFileBahanIklan(drive, fileId) {
  const meta = await drive.files.get({ fileId, fields: 'name, parents, mimeType', supportsAllDrives: true })
  const { name, parents, mimeType } = meta.data
  if (!name?.startsWith(PREFIX_NAMA) || !parents?.includes(FOLDER_ID) || !mimeType?.startsWith('image/')) {
    throw new Error('File bukan bahan iklan')
  }
  return meta.data
}

export async function ambilGambarDrive(fileId) {
  const drive = getDrive()
  const meta = { data: await pastikanFileBahanIklan(drive, fileId) }
  const res = await drive.files.get(
    { fileId, alt: 'media', supportsAllDrives: true },
    { responseType: 'stream' }
  )
  return { stream: res.data, mimeType: meta.data.mimeType || 'image/jpeg' }
}

export async function hapusGambarDrive(fileId) {
  const drive = getDrive()
  await pastikanFileBahanIklan(drive, fileId)
  await drive.files.delete({ fileId, supportsAllDrives: true })
}

