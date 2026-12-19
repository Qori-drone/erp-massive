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

export async function tambahBahanIklan({ gambar, caption }) {
  return addDoc(collection(dbMedsos, KOLEKSI), {
    gambar,
    caption: (caption || '').trim(),
    createdAt: serverTimestamp(),
  })
}

export async function updateCaptionBahanIklan(id, caption) {
  return updateDoc(doc(dbMedsos, KOLEKSI, id), { caption: (caption || '').trim() })
}

export async function hapusBahanIklan(id) {
  return deleteDoc(doc(dbMedsos, KOLEKSI, id))
}
