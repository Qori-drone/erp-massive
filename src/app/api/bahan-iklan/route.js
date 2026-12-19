// Menerima gambar bahan iklan (data URL JPEG hasil kompres dari browser),
// menyimpannya ke Google Drive, dan mengembalikan ID file-nya.
import { NextResponse } from 'next/server'
import { uploadGambarDrive } from '@/lib/driveBahanIklan'

const MAKS_BYTE = 2 * 1024 * 1024
const PREFIX = 'data:image/jpeg;base64,'

export async function POST(request) {
  try {
    const { gambar } = await request.json()
    if (typeof gambar !== 'string' || !gambar.startsWith(PREFIX)) {
      return NextResponse.json({ error: 'Format gambar tidak valid.' }, { status: 400 })
    }
    const buffer = Buffer.from(gambar.slice(PREFIX.length), 'base64')
    if (buffer.length === 0 || buffer.length > MAKS_BYTE) {
      return NextResponse.json({ error: 'Ukuran gambar tidak valid.' }, { status: 400 })
    }
    const namaFile = `bahan-iklan-${Date.now()}.jpg`
    const fileId = await uploadGambarDrive(buffer, 'image/jpeg', namaFile)
    return NextResponse.json({ fileId })
  } catch (e) {
    return NextResponse.json({ error: e.message || 'Gagal mengunggah gambar.' }, { status: 500 })
  }
}
