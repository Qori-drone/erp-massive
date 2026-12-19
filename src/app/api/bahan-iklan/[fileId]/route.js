// Menampilkan gambar bahan iklan dari Drive (diambil lewat web app Apps Script),
// dan memindahkannya ke sampah Drive saat dihapus.
import { NextResponse } from 'next/server'
import { ambilGambarDrive, hapusGambarDrive } from '@/lib/driveBahanIklan'

const ID_VALID = /^[A-Za-z0-9_-]{10,}$/

export async function GET(_request, { params }) {
  const { fileId } = await params
  if (!ID_VALID.test(fileId)) return NextResponse.json({ error: 'ID tidak valid.' }, { status: 400 })
  try {
    const { buffer, mimeType } = await ambilGambarDrive(fileId)
    return new Response(buffer, {
      headers: {
        'Content-Type': mimeType,
        'Cache-Control': 'private, max-age=3600',
      },
    })
  } catch (e) {
    return NextResponse.json({ error: e.message || 'Gambar tidak ditemukan.' }, { status: 404 })
  }
}

export async function DELETE(_request, { params }) {
  const { fileId } = await params
  if (!ID_VALID.test(fileId)) return NextResponse.json({ error: 'ID tidak valid.' }, { status: 400 })
  try {
    await hapusGambarDrive(fileId)
    return NextResponse.json({ ok: true })
  } catch (e) {
    return NextResponse.json({ error: e.message || 'Gagal menghapus gambar.' }, { status: 500 })
  }
}
