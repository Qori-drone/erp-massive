// Rekap keuangan BULANAN per toko (permintaan owner, 24 Des 2026).
//
// Ada 5 koleksi di Firestore Hot, masing-masing 1 dokumen per toko per bulan:
//   rekapOmsetCash  — omset cash (bayarCash)
//   rekapOmsetTF    — omset non-cash / TF (nominalTF)
//   rekapModalCash  — modal cash (jumlah modalCash semua pekerjaan)
//   rekapModalTF    — modal TF (jumlah modalTF semua pekerjaan)
//   rekapMargin     — margin = omset cash + omset TF - modal TF - modal cash
//
// ID dokumen: "{kodeToko}_{YYYY-MM}" menurut BULAN UNIT DIAMBIL (tanggalDiambil),
// mis. "QT_2026-12". Transaksi yang unitnya belum diambil masuk ke dokumen
// "{kodeToko}_BlmDiambil" dan pindah ke dokumen bulannya begitu diambil
// (kalau diklaim garansi / diulang prosesnya, kembali ke BlmDiambil).
//
// Isi dokumen: satu field per transaksi — nama field = kode transaksi (ID
// dokumen transaksi), isinya nilai transaksi itu (0 tidak dicatat) — plus
// `total` (jumlah semua field transaksi), `kodeToko`, dan `bulan`.
// Jadi rekap sebulan cukup dibaca dengan 1 dokumen.
//
// Pendamping: rekapTanggalDiambil/{kodeToko}_{YYYY-MM} — field = kode transaksi,
// isi = tanggal unit diambil (YYYY-MM-DD). Dipakai halaman Pendapatan untuk
// mengurutkan & mengelompokkan per tanggal diambil. Tidak ada untuk BlmDiambil.
//
// Dipanggil setiap kali ada perubahan yang mempengaruhi angkanya: simpan /
// hapus pekerjaan, simpan pembayaran, unit diambil, klaim garansi / ulangi
// proses — di HP (aksiTransaksiHot.js, simpanArsip.js) maupun desktop.
// Ditulis lewat transaction: nilai lama dibaca dari dokumen rekapnya sendiri,
// jadi menyimpan berulang kali tidak membuat angkanya dobel.
'use client'

import { db } from '@/lib/firebase'
import { doc, collection, getDocs, runTransaction, increment, deleteField } from 'firebase/firestore'

export const KOLEKSI_REKAP = {
  omsetCash: 'rekapOmsetCash',
  omsetTF: 'rekapOmsetTF',
  modalCash: 'rekapModalCash',
  modalTF: 'rekapModalTF',
  margin: 'rekapMargin',
}
const JENIS = Object.keys(KOLEKSI_REKAP)
export const KOLEKSI_TANGGAL_DIAMBIL = 'rekapTanggalDiambil'
export const BUCKET_BLM_DIAMBIL = 'BlmDiambil'

// Bulan tempat sebuah transaksi dicatat: bulan unit diambil, atau BlmDiambil.
export const bucketRekap = (t) =>
  t && (t.status === 'Selesai' || t.status === 'Batal') && t.tanggalDiambil
    ? t.tanggalDiambil.slice(0, 7) : BUCKET_BLM_DIAMBIL

export const nilaiRekap = (t, pekerjaan) => {
  const omsetCash = Number(t?.bayarCash) || 0
  const omsetTF = Number(t?.nominalTF) || 0
  let modalTF = 0, modalCash = 0
  ;(pekerjaan || []).forEach((p) => {
    modalTF += Number(p.modalTF) || 0
    modalCash += Number(p.modalCash) || 0
  })
  return { omsetCash, omsetTF, modalCash, modalTF, margin: omsetCash + omsetTF - modalTF - modalCash }
}

// id          : ID dokumen transaksi (= kode transaksi)
// trx         : data transaksi SESUDAH perubahan (kodeToko, status, tanggalDiambil, bayarCash, nominalTF)
// pekerjaan   : daftar pekerjaan sesudah perubahan; kalau tidak diisi dibaca dari dbPekerjaan (default Hot)
// bucketLama  : bucket sebelum perubahan, kalau status/tanggal diambil ikut berubah
export async function sinkronRekapBulanan({ id, trx, pekerjaan, dbPekerjaan, bucketLama }) {
  if (!id || !trx?.kodeToko) return
  const daftar = pekerjaan
    || (await getDocs(collection(dbPekerjaan || db, 'transaksi', id, 'pekerjaan'))).docs.map((d) => d.data())
  const nilai = nilaiRekap(trx, daftar)
  const kodeToko = trx.kodeToko
  const bucket = bucketRekap(trx)
  const pindah = !!bucketLama && bucketLama !== bucket
  const refBaru = JENIS.map((j) => doc(db, KOLEKSI_REKAP[j], `${kodeToko}_${bucket}`))
  const refLama = pindah ? JENIS.map((j) => doc(db, KOLEKSI_REKAP[j], `${kodeToko}_${bucketLama}`)) : []
  const tglDiambil = bucket !== BUCKET_BLM_DIAMBIL ? trx.tanggalDiambil : ''
  const refTglBaru = tglDiambil ? doc(db, KOLEKSI_TANGGAL_DIAMBIL, `${kodeToko}_${bucket}`) : null
  const refTglLama = pindah && bucketLama !== BUCKET_BLM_DIAMBIL ? doc(db, KOLEKSI_TANGGAL_DIAMBIL, `${kodeToko}_${bucketLama}`) : null

  await runTransaction(db, async (tx) => {
    const snapBaru = await Promise.all(refBaru.map((r) => tx.get(r)))
    const snapLama = await Promise.all(refLama.map((r) => tx.get(r)))
    const snapTglBaru = refTglBaru ? await tx.get(refTglBaru) : null
    const snapTglLama = refTglLama ? await tx.get(refTglLama) : null
    if (snapTglLama?.exists() && snapTglLama.data()[id] !== undefined) {
      tx.set(refTglLama, { [id]: deleteField() }, { merge: true })
    }
    if (snapTglBaru && (!snapTglBaru.exists() || snapTglBaru.data()[id] !== tglDiambil)) {
      tx.set(refTglBaru, { kodeToko, bulan: bucket, [id]: tglDiambil }, { merge: true })
    }
    snapLama.forEach((s, i) => {
      const lama = s.exists() ? s.data()[id] : undefined
      if (lama === undefined) return
      tx.set(refLama[i], { [id]: deleteField(), total: increment(-(Number(lama) || 0)) }, { merge: true })
    })
    snapBaru.forEach((s, i) => {
      const tersimpan = s.exists() ? s.data()[id] : undefined
      const lama = Number(tersimpan) || 0
      const v = nilai[JENIS[i]]
      if (v) {
        if (tersimpan === undefined || lama !== v) {
          tx.set(refBaru[i], { kodeToko, bulan: bucket, [id]: v, total: increment(v - lama) }, { merge: true })
        }
      } else if (tersimpan !== undefined) {
        tx.set(refBaru[i], { [id]: deleteField(), total: increment(-lama) }, { merge: true })
      }
    })
  })
}

// Versi "jangan sampai menggagalkan aksi utama": dipakai setelah data
// transaksinya sendiri sudah tersimpan.
export const catatRekap = (arg) => { sinkronRekapBulanan(arg).catch(() => {}) }
