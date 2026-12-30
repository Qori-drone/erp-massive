// Uang titip (Pribadi Owner): uang orang lain yang ikut tersimpan di cash /
// rekening owner. Koleksi Hot `pribadiTitipan`, 1 dokumen per orang (hemat read):
//   { nama, saldo, catatan: { [id]: { jenis: 'titip' | 'ambil', nominal, tanggal, jam, keterangan, dicatatPada } } }
// Ditulis lewat transaction: dokumen dibaca dulu, saldo dihitung ulang dari
// catatannya. Kas Terkini memakai saldo pada jam kas itu dicatat (titipanPada),
// jadi catatan yang disusulkan tetap terhitung di waktunya.
import { db } from '@/lib/firebase'
import { collection, doc, onSnapshot, runTransaction } from 'firebase/firestore'
import { waktuCatatan } from '@/lib/kasPribadi'

const KOLEKSI = 'pribadiTitipan'
const nilai = (c) => (c.jenis === 'ambil' ? -1 : 1) * (Number(c.nominal) || 0)
const jumlah = (daftar) => daftar.reduce((s, c) => s + nilai(c), 0)
export const samaNama = (a, b) => String(a || '').trim().toLowerCase() === String(b || '').trim().toLowerCase()

export const dengarTitipan = (onIsi, onGagal) => onSnapshot(collection(db, KOLEKSI),
  (s) => onIsi(s.docs.map((d) => ({ id: d.id, ...d.data() }))), onGagal)

// Riwayat satu orang, terbaru di atas; `sisa` = saldo setelah catatan itu.
export const riwayatTitipan = (orang) => {
  let sisa = 0
  return Object.entries(orang.catatan || {}).map(([id, c]) => ({ id, ...c, t: waktuCatatan(c) }))
    .sort((a, b) => a.t - b.t || String(a.dicatatPada).localeCompare(String(b.dicatatPada)))
    .map((c) => { sisa += nilai(c); return { ...c, sisa } }).reverse()
}

// Titipan yang masih dipegang pada suatu waktu -> [{ nama, nominal }].
export const titipanPada = (daftar, iso) => {
  const t = Date.parse(iso)
  return daftar.map((o) => ({ nama: o.nama, nominal: jumlah(Object.values(o.catatan || {}).filter((c) => waktuCatatan(c) <= t)) })).filter((x) => x.nominal)
}

// idOrang null = orang baru. idCatatan null = tambah. baru null = hapus.
export async function simpanTitipan({ idOrang, nama, idCatatan, baru }) {
  const ref = idOrang ? doc(db, KOLEKSI, idOrang) : doc(collection(db, KOLEKSI))
  await runTransaction(db, async (tx) => {
    const snap = await tx.get(ref)
    const isi = snap.exists() ? snap.data() : { nama: nama.trim(), catatan: {} }
    const catatan = { ...isi.catatan }
    if (idCatatan && !catatan[idCatatan]) throw new Error('Catatan ini sudah diubah atau dihapus di perangkat lain.')
    const dicatatPada = new Date().toISOString()
    if (baru) catatan[idCatatan || `${baru.tanggal}-${Date.now().toString(36)}`] = { ...(idCatatan ? { ...catatan[idCatatan], diubahPada: dicatatPada } : { dicatatPada }), ...baru }
    else delete catatan[idCatatan]
    const saldo = jumlah(Object.values(catatan))
    if (saldo < 0) throw new Error(`uang yang diambil melebihi titipan ${isi.nama} (kurang Rp ${(-saldo).toLocaleString('id-ID')}).`)
    if (Object.keys(catatan).length) tx.set(ref, { ...isi, catatan, saldo })
    else tx.delete(ref)
  })
  return ref.id
}
