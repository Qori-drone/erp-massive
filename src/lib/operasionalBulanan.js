// Satu bulan satu dokumen (permintaan owner, 1 Jan 2027, hemat kuota read):
//   operasionalBulanan/{kodeToko}_{YYYY-MM} = { kodeToko, bulan, catatan: { [id]: isi } }
// Ditulis dalam transaction yang sama dengan catatan aslinya (`biayaOperasional`),
// lalu dipakai untuk menampilkan: tab Operasional & Profit cukup membaca 1 dokumen
// per toko, bukan satu per satu catatan. Rincian pemakaian & retur stok tidak ikut
// disalin; diambil dari catatan aslinya saat dibuka (muatCatatan).
import { db } from '@/lib/firebase'
import { FieldPath, collection, deleteField, doc, getDoc, query, where } from 'firebase/firestore'

const KOLEKSI = 'operasionalBulanan'
const TIDAK_DISALIN = ['id', 'stokPakai', 'stokRetur', 'stokAda']
const idBulanan = (b) => (b?.kodeToko && b.tanggal ? `${b.kodeToko}_${b.tanggal.slice(0, 7)}` : '')
// perluCek & stokCek yang dihapus datang sebagai deleteField(), bukan teks / true.
const salin = (b) => Object.fromEntries(Object.entries(b).filter(([k, v]) => v !== undefined && !TIDAK_DISALIN.includes(k) && !(['perluCek', 'stokCek'].includes(k) && typeof v === 'object')))

// daftar: [{ id, lama, baru }] (null = tidak ada). tulis = transaction / batch.
// mergeFields mengganti catatan itu saja, jadi dokumennya tidak perlu dibaca dulu.
export function tulisBulanan(tulis, daftar) {
  const dok = {}
  const taruh = (b, id, isi) => {
    const kunci = idBulanan(b)
    if (kunci) (dok[kunci] ||= { kodeToko: b.kodeToko, bulan: b.tanggal.slice(0, 7), catatan: {} }).catatan[id] = isi
  }
  daftar.forEach(({ id, lama, baru }) => {
    if (lama && idBulanan(lama) !== idBulanan(baru)) taruh(lama, id, deleteField())
    if (baru) taruh(baru, id, salin(baru))
  })
  Object.entries(dok).forEach(([kunci, d]) => tulis.set(doc(db, KOLEKSI, kunci), d,
    { mergeFields: ['kodeToko', 'bulan', ...Object.keys(d.catatan).map((id) => new FieldPath('catatan', id))] }))
}

export const kueriBulanan = (bulan, kodeToko) => query(collection(db, KOLEKSI), where('bulan', '==', bulan), ...(kodeToko ? [where('kodeToko', '==', kodeToko)] : []))
// Hasil kueriBulanan -> daftar catatan, terbaru dulu.
export const isiBulanan = (snap) => snap.docs.flatMap((d) => Object.entries(d.data().catatan || {}).map(([id, b]) => ({ ...b, id })))
  .sort((a, b) => b.tanggal.localeCompare(a.tanggal))
export const muatCatatan = async (id) => { const s = await getDoc(doc(db, 'biayaOperasional', id)); return s.exists() ? { ...s.data(), id } : null }
