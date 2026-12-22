import { dbMedsos } from '@/lib/firebase-medsos'
import { panggilAppsScript } from '@/lib/appsScriptBahanIklan'
import {
  collection,
  onSnapshot,
  addDoc,
  updateDoc,
  deleteDoc,
  doc,
  serverTimestamp,
  query,
  orderBy,
} from 'firebase/firestore'

// Bahan iklan FB: gambar disimpan utuh (tanpa dikecilkan atau dikompres) di
// Google Drive lewat web app Apps Script; Firestore project medsos hanya
// menyimpan ID file Drive dan caption.
const KOLEKSI = 'bahan_iklan'
const TIPE_DIIZINKAN = ['image/jpeg', 'image/png', 'image/webp', 'image/gif']
const MAKS_BYTE = 20 * 1024 * 1024

export function subscribeBahanIklan(callback) {
  const q = query(collection(dbMedsos, KOLEKSI), orderBy('createdAt', 'desc'))
  return onSnapshot(q, (snap) => {
    callback(snap.docs.map((d) => ({ id: d.id, ...d.data() })))
  })
}

// Membaca file gambar apa adanya. dataUrl dipakai untuk pratinjau, base64
// dikirim ke Drive tanpa perubahan apa pun.
export function bacaGambarAsli(file) {
  return new Promise((resolve, reject) => {
    if (!file || !TIPE_DIIZINKAN.includes(file.type)) {
      reject(new Error('Format gambar harus JPG, PNG, WebP, atau GIF'))
      return
    }
    if (file.size > MAKS_BYTE) {
      reject(new Error('Ukuran gambar maksimal 20 MB'))
      return
    }
    const reader = new FileReader()
    reader.onload = () => {
      const dataUrl = String(reader.result)
      resolve({ dataUrl, base64: dataUrl.slice(dataUrl.indexOf(',') + 1), mimeType: file.type })
    }
    reader.onerror = () => reject(new Error('Gagal membaca gambar'))
    reader.readAsDataURL(file)
  })
}

// Gambar dikirim langsung dari browser ke Apps Script (tidak lewat server
// Vercel yang membatasi ukuran kiriman sekitar 4,5 MB).
export async function tambahBahanIklan({ gambar, caption }) {
  const { fileId } = await panggilAppsScript({ aksi: 'upload', base64: gambar.base64, mimeType: gambar.mimeType })
  return addDoc(collection(dbMedsos, KOLEKSI), {
    driveFileId: fileId,
    mimeType: gambar.mimeType,
    caption: (caption || '').trim(),
    createdAt: serverTimestamp(),
  })
}

// Sumber gambar untuk <img>: file Drive lewat API route, atau data URL lama.
export function srcGambar(item) {
  return item.driveFileId ? `/api/bahan-iklan/${item.driveFileId}` : item.gambar
}

// Mengambil gambar utuh resolusi asli sebagai Blob (untuk disalin).
// Pertama dicoba lewat API route (biasanya sudah ada di cache browser karena
// gambarnya sedang tampil di kartu, jadi cepat); kalau gagal, lewat Apps Script.
const cacheBlob = new Map()

export async function ambilBlobGambar(item) {
  const kunci = item.driveFileId || item.id
  if (cacheBlob.has(kunci)) return cacheBlob.get(kunci)
  const blob = await ambilBlobGambarBaru(item)
  cacheBlob.set(kunci, blob)
  return blob
}

async function ambilBlobGambarBaru(item) {
  if (item.driveFileId) {
    try {
      const res = await fetch(`/api/bahan-iklan/${item.driveFileId}`)
      const tipe = res.headers.get('content-type') || ''
      if (res.ok && tipe.startsWith('image/')) return await res.blob()
    } catch {
      // lanjut lewat Apps Script
    }
    const { base64, mimeType } = await panggilAppsScript({ aksi: 'ambil', fileId: item.driveFileId })
    const biner = atob(base64)
    const bytes = new Uint8Array(biner.length)
    for (let i = 0; i < biner.length; i++) bytes[i] = biner.charCodeAt(i)
    return new Blob([bytes], { type: mimeType || 'image/jpeg' })
  }
  const res = await fetch(item.gambar)
  return res.blob()
}

export async function updateCaptionBahanIklan(id, caption) {
  return updateDoc(doc(dbMedsos, KOLEKSI, id), { caption: (caption || '').trim() })
}

export async function hapusBahanIklan(item) {
  if (item.driveFileId) {
    const res = await fetch(`/api/bahan-iklan/${item.driveFileId}`, { method: 'DELETE' })
    if (!res.ok) {
      const data = await res.json().catch(() => ({}))
      throw new Error(data.error || 'Gagal menghapus gambar dari Drive')
    }
  }
  return deleteDoc(doc(dbMedsos, KOLEKSI, item.id))
}

// Clipboard browser hanya menerima PNG untuk gambar. Gambar non-PNG diubah ke
// PNG dengan resolusi yang sama (PNG tidak mengurangi ketajaman).
export async function jadikanPng(blob) {
  if (blob.type === 'image/png') return blob
  const bitmap = await createImageBitmap(blob)
  const canvas = document.createElement('canvas')
  canvas.width = bitmap.width
  canvas.height = bitmap.height
  canvas.getContext('2d').drawImage(bitmap, 0, 0)
  bitmap.close?.()
  return new Promise((resolve, reject) => {
    canvas.toBlob((b) => (b ? resolve(b) : reject(new Error('Gagal membuat PNG'))), 'image/png')
  })
}
