// Sewa server untuk pekerjaan software (permintaan owner, 31 Des 2026).
//
// O&S yang menyewa: satu catatan `biayaOperasional` kategori 'Sewa Server' dengan
// sewaMulai (jam), sewaJam (lama) dan sewaSampai (ISO, akhir masa sewa). Selama
// masih jamnya, pekerjaan boleh memilihnya; biayanya DIBAGI RATA ke semua
// pekerjaan yang memakai (stokPakai, sama seperti stok), jadi modal pekerjaan
// lain ikut mengecil setiap ada yang bergabung — termasuk yang sudah diambil.
// Waktunya habis tanpa ada yang memakai = hangus rugi otomatis (serverHangus di
// lib/akunOperasional.js).
import { db } from '@/lib/firebase'
import { dbWarm } from '@/lib/firebase-warm'
import { catatDeltaMargin } from '@/lib/keuanganHarian'
import { BUCKET_BLM_DIAMBIL, bucketRekap, sinkronRekapBulanan } from '@/lib/rekapBulanan'
import { collection, doc, getDoc, query, runTransaction, updateDoc, where } from 'firebase/firestore'

export const KATEGORI_SERVER = 'Sewa Server'
export const sewaSampai = (tanggal, mulai, jam) => new Date(Date.parse(`${tanggal}T${mulai}:00+07:00`) + jam * 3600e3).toISOString()
export const masihJalan = (b) => Date.parse(b.sewaSampai) > Date.now()
export const jamSampai = (b) => new Date(Date.parse(b.sewaSampai) + 7 * 3600e3).toISOString().slice(11, 16).replace(':', '.')
// Semua server yang masih aktif (semua toko; saring kodeToko di pemakainya).
export const kueriServer = () => query(collection(db, 'biayaOperasional'), where('sewaSampai', '>', new Date().toISOString()))

// { idPekerjaan: nilai }, sisa pembagian ditanggung yang pertama.
export const bagiRata = (jumlah, ids) => {
  const urut = [...ids].sort()
  const dasar = Math.floor((jumlah || 0) / urut.length)
  return Object.fromEntries(urut.map((id, i) => [id, dasar + (i < (jumlah || 0) - dasar * urut.length ? 1 : 0)]))
}
// Bagian satu pekerjaan kalau ia ikut memakai server b.
export const jatahServer = (b, idPekerjaan = '~baru') => bagiRata(b.jumlah, new Set([...Object.keys(b.stokPakai || {}), idPekerjaan]))[idPekerjaan]

// Peserta baru -> { pakai: stokPakai dengan nilai terbaru, lain: jatah pekerjaan lain yang berubah }.
export const susunServer = (idSewa, b, peserta, kecuali) => {
  const nilai = Object.keys(peserta).length ? bagiRata(b.jumlah, Object.keys(peserta)) : {}
  const pakai = Object.fromEntries(Object.entries(peserta).map(([id, p]) => [id, { ...p, nilai: nilai[id] }]))
  const lain = Object.entries(pakai).filter(([id, p]) => id !== kecuali && b.stokPakai?.[id]?.nilai !== p.nilai)
    .map(([idPekerjaan, p]) => ({ idSewa, idPekerjaan, trx: p.trx, nilai: p.nilai }))
  return { pakai, lain }
}

// Menuliskan jatah baru ke pekerjaan lain (di Hot, atau Warm kalau unitnya sudah
// diambil) beserta margin & rekapnya. Selisih dihitung dari isi pekerjaannya
// sendiri, jadi aman diulang.
export async function samakanJatah(lain) {
  const perTrx = {}
  lain.forEach((x) => { (perTrx[x.trx] ||= []).push(x) })
  for (const [idTrx, daftar] of Object.entries(perTrx)) {
    let asal = db
    let snap = await getDoc(doc(db, 'transaksi', idTrx))
    if (!snap.exists()) { asal = dbWarm; snap = await getDoc(doc(dbWarm, 'transaksi', idTrx)) }
    if (!snap.exists()) continue
    const trx = snap.data()
    let selisih = 0
    for (const x of daftar) {
      const ref = doc(asal, 'transaksi', idTrx, 'pekerjaan', x.idPekerjaan)
      const p = (await getDoc(ref)).data()
      if (!p) continue
      const stokDipakai = (p.stokDipakai || []).map((s) => (s.id === x.idSewa ? { ...s, nilai: x.nilai } : s))
      const modalStok = stokDipakai.reduce((s, y) => s + (y.nilai || 0), 0)
      const beda = modalStok - (p.modalStok || 0)
      if (!beda) continue
      await updateDoc(ref, { stokDipakai, modalStok, margin: (p.margin || 0) - beda })
      selisih += beda
    }
    if (!selisih) continue
    if (bucketRekap(trx) !== BUCKET_BLM_DIAMBIL) await catatDeltaMargin(trx.kodeToko, trx.tanggalDiambil, { modalStok: selisih })
    await sinkronRekapBulanan({ id: idTrx, trx, dbPekerjaan: asal })
  }
}

// Bagi ulang: harga sewanya diubah, atau satu pekerjaan berhenti memakai (lepas).
export async function bagiUlangServer(idSewa, lepas) {
  let lain = []
  await runTransaction(db, async (tx) => {
    const ref = doc(db, 'biayaOperasional', idSewa)
    const snap = await tx.get(ref)
    if (!snap.exists()) return
    const b = snap.data()
    const peserta = { ...b.stokPakai }
    if (lepas) delete peserta[lepas]
    const h = susunServer(idSewa, b, peserta)
    lain = h.lain
    tx.update(ref, { stokPakai: h.pakai })
  })
  await samakanJatah(lain)
}
