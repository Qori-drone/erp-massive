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

// ---------- Grup (link grup FB / komunitas yang disematkan) ----------
// Sama persis dengan koleksi "grup" di aplikasi Kontrol Medsos — halaman
// "Postingan FB" di ERP ini membaca & menulis ke Firestore yang sama, jadi
// datanya selalu tersinkron dengan aplikasi Kontrol Medsos.
export function subscribeGrup(callback) {
  const q = query(collection(dbMedsos, 'grup'), orderBy('anggota', 'desc'))
  return onSnapshot(q, (snap) => {
    callback(snap.docs.map((d) => ({ id: d.id, ...d.data() })))
  })
}

export async function tambahGrup({ nama, url, kategori, kelompok, catatan, anggota }) {
  return addDoc(collection(dbMedsos, 'grup'), {
    nama: nama.trim(),
    url: url.trim(),
    kategori: (kategori || '').trim(),
    kelompok: (kelompok || '').trim(),
    catatan: (catatan || '').trim(),
    anggota: Number(anggota) || 0,
    privasi: 'publik',
    createdAt: serverTimestamp(),
  })
}

export async function updateGrup(id, fields) {
  return updateDoc(doc(dbMedsos, 'grup', id), fields)
}

export async function hapusGrup(id) {
  return deleteDoc(doc(dbMedsos, 'grup', id))
}
