// Daftar ringkas unit yang diam (permintaan owner, 2 Jan 2027, hemat kuota read):
// unit yang belum diambil & yang garansinya berjalan jarang berubah, tapi dulu
// dibaca satu per satu (beserta pekerjaannya) setiap halaman Transaksi dibuka.
//   daftarRingkas/{kodeToko}_blmDiambil — Selesai / Batal (Blm Diambil)
//   daftarRingkas/{kodeToko}_garansi    — Selesai, garansinya masih tercatat di Hot
//   isi: { kodeToko, jenis, isi: { [idTransaksi]: { trx, pekerjaan: [...] } } }
//
// Transaksi aslinya tetap di `transaksi` dan tetap jadi sumber yang benar; yang di
// sini salinan untuk menampilkan kartu. Setiap menulis transaksi, panggil
// segarkanRingkas: isinya selalu disalin ulang dari aslinya, bukan ditebak.
// Penjaganya: jumlahnya dicocokkan saat halaman dibuka (cocokkanRingkas, 1 read), dan
// isi satu unit dicocokkan saat rinciannya dibuka (cocokkanUnit).
import { db } from '@/lib/firebase'
import { FieldPath, collection, deleteField, doc, getCountFromServer, getDoc, getDocs, query, setDoc, where, writeBatch } from 'firebase/firestore'

const KOLEKSI = 'daftarRingkas'
export const STATUS_BLM_DIAMBIL = ['Selesai (Blm Diambil)', 'Batal (Blm Diambil)']
const JENIS = ['blmDiambil', 'garansi']
export const jenisRingkas = (t) => (STATUS_BLM_DIAMBIL.includes(t?.status) ? 'blmDiambil' : t?.status === 'Selesai' && t.garansiHinggaTanggal ? 'garansi' : '')

const kueriAsli = (jenis) => query(collection(db, 'transaksi'), ...(jenis === 'garansi'
  ? [where('garansiHinggaTanggal', '>', '')] : [where('status', 'in', STATUS_BLM_DIAMBIL)]))
const isiPekerjaan = async (id) => (await getDocs(collection(db, 'transaksi', id, 'pekerjaan'))).docs.map((d) => ({ id: d.id, ...d.data() }))

export const kueriRingkas = (jenis) => query(collection(db, KOLEKSI), where('jenis', '==', jenis))
// Snapshot kueriRingkas -> { daftar: [trx], pekerjaan: { [id]: [...] } }
export const uraiRingkas = (snap) => {
  const semua = snap.docs.flatMap((d) => Object.entries(d.data().isi || {}))
  return { daftar: semua.map(([id, x]) => ({ ...x.trx, id })), pekerjaan: Object.fromEntries(semua.map(([id, x]) => [id, x.pekerjaan || []])) }
}

// Salin ulang satu transaksi ke daftarnya; yang sudah pindah / dihapus dikeluarkan.
// `trx` = datanya sebelum diubah. Unit yang dari awal tidak ada di daftar & tidak
// masuk daftar tidak dibaca ulang sama sekali (statusBaru diisi kalau statusnya berubah).
// Tidak pernah menggagalkan aksi utamanya.
export async function segarkanRingkas(trx, { statusBaru } = {}) {
  if (!trx?.id || !trx.kodeToko) return
  if (!jenisRingkas(trx) && !(statusBaru && (STATUS_BLM_DIAMBIL.includes(statusBaru) || statusBaru === 'Selesai'))) return
  try {
    const s = await getDoc(doc(db, 'transaksi', trx.id))
    const t = s.exists() ? s.data() : null
    const tujuan = jenisRingkas(t)
    const salinan = tujuan ? { trx: t, pekerjaan: await isiPekerjaan(trx.id) } : null
    const batch = writeBatch(db)
    for (const kodeToko of new Set([trx.kodeToko, t?.kodeToko || trx.kodeToko])) {
      for (const jenis of JENIS) {
        const isi = salinan && jenis === tujuan && kodeToko === t.kodeToko ? salinan : deleteField()
        batch.set(doc(db, KOLEKSI, `${kodeToko}_${jenis}`), { kodeToko, jenis, isi: { [trx.id]: isi } }, { mergeFields: ['kodeToko', 'jenis', new FieldPath('isi', trx.id)] })
      }
    }
    await batch.commit()
  } catch { /* dibetulkan cocokkanRingkas saat halaman dibuka lagi */ }
}

// Susun ulang seluruh daftar satu jenis dari transaksi aslinya.
export async function susunRingkas(jenis) {
  const asli = (await getDocs(kueriAsli(jenis))).docs.map((d) => ({ id: d.id, t: d.data() })).filter(({ t }) => jenisRingkas(t) === jenis)
  const perToko = Object.fromEntries((await getDocs(kueriRingkas(jenis))).docs.map((d) => [d.data().kodeToko, {}]))
  await Promise.all(asli.map(async ({ id, t }) => { (perToko[t.kodeToko] ||= {})[id] = { trx: t, pekerjaan: await isiPekerjaan(id) } }))
  await Promise.all(Object.entries(perToko).map(([kodeToko, isi]) => setDoc(doc(db, KOLEKSI, `${kodeToko}_${jenis}`), { kodeToko, jenis, isi })))
}
// Jumlahnya harus sama dengan aslinya (1 read). Beda -> disusun ulang.
export async function cocokkanRingkas(jenis, jumlah) {
  const n = (await getCountFromServer(kueriAsli(jenis))).data().count
  if (n !== jumlah) await susunRingkas(jenis)
}

const samakan = (x) => (Array.isArray(x) ? x.map(samakan) : x && typeof x === 'object' ? Object.fromEntries(Object.keys(x).sort().map((k) => [k, samakan(x[k])])) : x)
const sama = (a, b) => JSON.stringify(samakan(a)) === JSON.stringify(samakan(b))
// Rincian satu unit dibuka: bandingkan salinannya dengan aslinya.
export async function cocokkanUnit({ trx, salinan, pekerjaan }) {
  if (!jenisRingkas(trx)) return null
  const asli = await isiPekerjaan(trx.id)
  const urut = (l) => [...(l || [])].sort((a, b) => a.id.localeCompare(b.id))
  if (!sama(trx, salinan) || !sama(urut(asli), urut(pekerjaan))) await segarkanRingkas(trx)
  return asli
}
