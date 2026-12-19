import { dbMedsos } from '@/lib/firebase-medsos'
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

// Bahan iklan FB (gambar + caption) disimpan di Firestore project medsos yang
// sama dengan halaman "Postingan FB". Gambar disimpan sebagai data URL JPEG
// yang sudah dikecilkan, karena dokumen Firestore dibatasi 1 MiB.
const KOLEKSI = 'bahan_iklan'
const MAKS_SISI = 1000
const MAKS_BYTE_DATA_URL = 900 * 1024

export function subscribeBahanIklan(callback) {
  const q = query(collection(dbMedsos, KOLEKSI), orderBy('createdAt', 'desc'))
  return onSnapshot(q, (snap) => {
    callback(snap.docs.map((d) => ({ id: d.id, ...d.data() })))
  })
}

// Mengecilkan dan mengompres gambar di browser, lalu mengembalikan data URL JPEG.
export function kecilkanGambar(file) {
  return new Promise((resolve, reject) => {
    if (!file || !file.type.startsWith('image/')) {
      reject(new Error('File harus berupa gambar'))
      return
    }
    const url = URL.createObjectURL(file)
    const img = new Image()
    img.onload = () => {
      URL.revokeObjectURL(url)
      const skala = Math.min(1, MAKS_SISI / Math.max(img.width, img.height))
      const canvas = document.createElement('canvas')
      canvas.width = Math.round(img.width * skala)
      canvas.height = Math.round(img.height * skala)
      const ctx = canvas.getContext('2d')
      ctx.fillStyle = '#ffffff'
      ctx.fillRect(0, 0, canvas.width, canvas.height)
      ctx.drawImage(img, 0, 0, canvas.width, canvas.height)
      let kualitas = 0.8
      let dataUrl = canvas.toDataURL('image/jpeg', kualitas)
      while (dataUrl.length > MAKS_BYTE_DATA_URL && kualitas > 0.4) {
        kualitas -= 0.1
        dataUrl = canvas.toDataURL('image/jpeg', kualitas)
      }
      if (dataUrl.length > MAKS_BYTE_DATA_URL) {
        reject(new Error('Gambar terlalu besar setelah dikecilkan, pilih gambar lain'))
        return
      }
      resolve(dataUrl)
    }
    img.onerror = () => {
      URL.revokeObjectURL(url)
      reject(new Error('Gagal membaca gambar'))
    }
    img.src = url
  })
}

// Gambar diunggah ke Google Drive lewat API route; Firestore hanya menyimpan
// ID file Drive dan caption.
export async function tambahBahanIklan({ gambar, caption }) {
  const res = await fetch('/api/bahan-iklan', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ gambar }),
  })
  const data = await res.json()
  if (!res.ok) throw new Error(data.error || 'Gagal mengunggah gambar')
  return addDoc(collection(dbMedsos, KOLEKSI), {
    driveFileId: data.fileId,
    caption: (caption || '').trim(),
    createdAt: serverTimestamp(),
  })
}

// Sumber gambar untuk <img>: file Drive lewat API route, atau data URL lama.
export function srcGambar(item) {
  return item.driveFileId ? `/api/bahan-iklan/${item.driveFileId}` : item.gambar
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

// Clipboard browser hanya menerima PNG untuk gambar, jadi JPEG dari Drive
// diubah dulu ke PNG di browser.
export async function jadikanPng(blob) {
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
