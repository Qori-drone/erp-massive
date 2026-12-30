// Menyimpan data staf (koleksi `karyawan`). Dipakai halaman Staf.
//
// Riwayat pengerjaan dikenali dari NAMA, bukan id: transaksi menyimpan "Jabatan
// Panggilan" ("Teknisi Afif"), rekapMargin menyimpan nama lengkap. Supaya
// mengganti nama / panggilan / jabatan tidak memutus riwayat:
//  - sebutan lamanya dicatat di `namaLama`, ikut dicocokkan (lib/rincianMargin.js
//    & cocokkanTeknisi di halaman transaksi / garansi);
//  - kalau nama lengkapnya berubah, nama di rekapMargin ikut diganti dalam satu
//    transaction dengan data stafnya (tersimpan semua atau tidak sama sekali).
import { db } from '@/lib/firebase'
import { collection, doc, getDocs, runTransaction, setDoc } from 'firebase/firestore'

export const rapikan = (s) => String(s || '').replace(/\s+/g, ' ').trim()
const kecil = (s) => rapikan(s).toLowerCase()
const sebutan = (k) => [rapikan(k.nama), rapikan(k.namaPanggilan), rapikan(`${k.jabatan || ''} ${k.namaPanggilan || k.nama || ''}`)].filter(Boolean)

// Pesan kalau nama / panggilan sudah dipakai staf lain (termasuk yang nonaktif):
// kalau sama, riwayat dua orang akan tercampur.
export const namaBentrok = (isi, semua, id) => {
  const milikLain = (nilai) => semua.find((k) => k.id !== id && [k.nama, k.namaPanggilan, ...(k.namaLama || [])].some((n) => kecil(n) === kecil(nilai)))
  const lain = milikLain(isi.namaPanggilan) || milikLain(isi.nama)
  return lain ? `Nama ini sudah dipakai ${rapikan(lain.nama)}. Beri nama panggilan yang berbeda, supaya riwayatnya tidak tercampur.` : ''
}

export async function tambahStaf(isi, semua) {
  const dasar = kecil(isi.nama).replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '') || 'staf'
  let id = dasar
  for (let n = 2; semua.some((k) => k.id === id); n++) id = `${dasar}-${n}`
  await setDoc(doc(db, 'karyawan', id), { ...isi, statusAktif: true })
}

export async function ubahStaf(lama, isi) {
  const baru = { ...lama, ...isi }
  const sekarang = sebutan(baru).map(kecil)
  const namaLama = [...new Set([...(lama.namaLama || []), ...sebutan(lama)])].filter((n) => !sekarang.includes(kecil(n)))
  const data = { ...isi, ...(namaLama.length || lama.namaLama ? { namaLama } : {}) }
  const ref = doc(db, 'karyawan', lama.id)
  const dari = rapikan(lama.nama)
  const ke = rapikan(baru.nama)
  if (dari === ke || lama.role === 'owner') { await setDoc(ref, data, { merge: true }); return }

  const rekap = (await getDocs(collection(db, 'rekapMargin'))).docs.map((d) => d.id)
  await runTransaction(db, async (tx) => {
    const dok = await Promise.all(rekap.map((r) => tx.get(doc(db, 'rekapMargin', r))))
    dok.forEach((s, i) => {
      const ganti = {}
      Object.entries(s.data() || {}).forEach(([kode, v]) => {
        if (!v || typeof v !== 'object') return
        Object.keys(v).filter((f) => /^teknisi\d+$/.test(f) && v[f] === dari).forEach((f) => { ganti[kode] = { ...ganti[kode], [f]: ke } })
      })
      if (Object.keys(ganti).length) tx.set(doc(db, 'rekapMargin', rekap[i]), ganti, { merge: true })
    })
    tx.set(ref, data, { merge: true })
  })
}

export const ubahStatusStaf = (id, statusAktif, tanggal) => setDoc(doc(db, 'karyawan', id), { statusAktif, tanggalKeluar: statusAktif ? '' : tanggal }, { merge: true })
