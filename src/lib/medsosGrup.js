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
// Link grup disimpan dalam satu bentuk baku: https://www.facebook.com/groups/<kode>
// (tanpa garis miring di akhir, tanpa ?locale=..., tanpa /members dsb.)
export function rapikanLinkGrup(url) {
  const s = (url || '').trim()
  const m = s.match(/facebook\.com\/groups\/([^/?#\s]+)/i)
  return m ? `https://www.facebook.com/groups/${m[1]}` : s
}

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
    url: rapikanLinkGrup(url),
    kategori: (kategori || '').trim(),
    kelompok: (kelompok || '').trim(),
    catatan: (catatan || '').trim(),
    anggota: Number(anggota) || 0,
    privasi: 'publik',
    createdAt: serverTimestamp(),
  })
}

export async function updateGrup(id, fields) {
  const data = 'url' in fields ? { ...fields, url: rapikanLinkGrup(fields.url) } : fields
  return updateDoc(doc(dbMedsos, 'grup', id), data)
}

export async function hapusGrup(id) {
  return deleteDoc(doc(dbMedsos, 'grup', id))
}
