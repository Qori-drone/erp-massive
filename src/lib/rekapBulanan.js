// Rekap keuangan BULANAN per toko (permintaan owner, 24 Des 2026).
//
// Ada 6 koleksi di Firestore Hot, masing-masing 1 dokumen per toko per bulan:
//   rekapOmsetCash  — omset cash (bayarCash)
//   rekapOmsetTF    — omset non-cash / TF (nominalTF)
//   rekapModalCash  — modal cash (jumlah modalCash semua pekerjaan)
//   rekapModalTF    — modal TF (jumlah modalTF semua pekerjaan)
//   rekapModalStok  — modal dari stok sparepart (jumlah modalStok, lihat lib/stok.js)
//   rekapMargin     — margin = omset cash + omset TF - modal TF - modal cash - modal stok
//
// ID dokumen: "{kodeToko}_{YYYY-MM}" menurut BULAN UNIT DIAMBIL (tanggalDiambil),
// mis. "QT_2026-12". Transaksi yang unitnya belum diambil masuk ke dokumen
// "{kodeToko}_BlmDiambil" dan pindah ke dokumen bulannya begitu diambil
// (kalau diklaim garansi / diulang prosesnya, kembali ke BlmDiambil).
//
// Isi dokumen: satu field per transaksi — nama field = kode transaksi (ID
// dokumen transaksi), isinya { nominal, tanggalDiambil } (tanggalDiambil
// 'YYYY-MM-DD', kosong untuk BlmDiambil; nominal 0 tidak dicatat) — plus
// `total` (jumlah nominal semua transaksi), `kodeToko`, dan `bulan`.
// Jadi rekap sebulan cukup dibaca dengan 1 dokumen.
//
// Khusus rekapMargin, isi per transaksinya dilengkapi jenis unit, teknisi,
// kategori, dan margin tiap teknisi — lihat lib/rincianMargin.js.
//
// Dipanggil setiap kali ada perubahan yang mempengaruhi angkanya: simpan /
// hapus pekerjaan, simpan pembayaran, unit diambil, klaim garansi / ulangi
// proses — di HP (aksiTransaksiHot.js, simpanArsip.js) maupun desktop.
// Ditulis lewat transaction: nilai lama dibaca dari dokumen rekapnya sendiri,
// jadi menyimpan berulang kali tidak membuat angkanya dobel.
'use client'

import { db } from '@/lib/firebase'
import { doc, collection, getDocs, runTransaction, increment, deleteField, FieldPath } from 'firebase/firestore'
import { rincianMargin } from '@/lib/rincianMargin'

export const KOLEKSI_REKAP = {
  omsetCash: 'rekapOmsetCash',
  omsetTF: 'rekapOmsetTF',
  modalCash: 'rekapModalCash',
  modalTF: 'rekapModalTF',
  modalStok: 'rekapModalStok',
  margin: 'rekapMargin',
}
const JENIS = Object.keys(KOLEKSI_REKAP)
export const BUCKET_BLM_DIAMBIL = 'BlmDiambil'

// Isi satu field transaksi -> { nominal, tanggalDiambil }. (Data awal yang
// masih berupa angka saja tetap terbaca.)
export const bacaEntriRekap = (v) => (typeof v === 'number'
  ? { nominal: v, tanggalDiambil: '' }
  : { nominal: Number(v?.nominal) || 0, tanggalDiambil: typeof v?.tanggalDiambil === 'string' ? v.tanggalDiambil : '' })
export const bukanFieldTransaksi = (k) => k === 'kodeToko' || k === 'bulan' || k === 'total'

// Bulan tempat sebuah transaksi dicatat: bulan unit diambil, atau BlmDiambil.
export const bucketRekap = (t) =>
  t && (t.status === 'Selesai' || t.status === 'Batal') && t.tanggalDiambil
    ? t.tanggalDiambil.slice(0, 7) : BUCKET_BLM_DIAMBIL

export const nilaiRekap = (t, pekerjaan) => {
  const omsetCash = Number(t?.bayarCash) || 0
  const omsetTF = Number(t?.nominalTF) || 0
  let modalTF = 0, modalCash = 0, modalStok = 0
  ;(pekerjaan || []).forEach((p) => {
    modalTF += Number(p.modalTF) || 0
    modalCash += Number(p.modalCash) || 0
    modalStok += Number(p.modalStok) || 0
  })
  return { omsetCash, omsetTF, modalCash, modalTF, modalStok, margin: omsetCash + omsetTF - modalTF - modalCash - modalStok }
}

// Master Karyawan (untuk nama lengkap teknisi), cukup dibaca sekali per sesi.
let janjiKaryawan = null
const ambilKaryawan = () => {
  janjiKaryawan ||= getDocs(collection(db, 'karyawan')).then((s) => s.docs.map((d) => d.data()))
    .catch((e) => { janjiKaryawan = null; throw e })
  return janjiKaryawan
}

const samaIsi = (a, b) => {
  if (!a || typeof a !== 'object') return false
  const kunci = Object.keys(b)
  return Object.keys(a).length === kunci.length && kunci.every((k) => a[k] === b[k])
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
  const tglDiambil = bucket !== BUCKET_BLM_DIAMBIL ? (trx.tanggalDiambil || '') : ''
  const rincian = nilai.margin ? rincianMargin(trx, daftar, await ambilKaryawan().catch(() => [])) : {}

  await runTransaction(db, async (tx) => {
    const snapBaru = await Promise.all(refBaru.map((r) => tx.get(r)))
    const snapLama = await Promise.all(refLama.map((r) => tx.get(r)))
    snapLama.forEach((s, i) => {
      const lama = s.exists() ? s.data()[id] : undefined
      if (lama === undefined) return
      tx.set(refLama[i], { [id]: deleteField(), total: increment(-bacaEntriRekap(lama).nominal) }, { merge: true })
    })
    snapBaru.forEach((s, i) => {
      const tersimpan = s.exists() ? s.data()[id] : undefined
      const entri = bacaEntriRekap(tersimpan)
      const lama = tersimpan === undefined ? 0 : entri.nominal
      const v = nilai[JENIS[i]]
      if (v) {
        // diambilPada = jamnya, untuk memisah unit sebelum & sesudah setoran (lib/isiSetoran.js).
        const isi = { nominal: v, tanggalDiambil: tglDiambil, ...(tglDiambil && trx.diambilPada && JENIS[i].startsWith('modal') ? { diambilPada: trx.diambilPada } : {}), ...(JENIS[i] === 'margin' ? rincian : {}) }
        if (!samaIsi(tersimpan, isi)) {
          // mergeFields: isi transaksi ini DIGANTI utuh (bukan digabung), supaya
          // teknisi2 yang sudah dihapus tidak tertinggal. Total dihitung dari
          // dokumen yang dibaca di transaction ini — increment() tidak bisa
          // dipakai bersama mergeFields (total lama jadi terhapus).
          const total = (Number(s.exists() ? s.data().total : 0) || 0) + v - lama
          tx.set(refBaru[i], { kodeToko, bulan: bucket, [id]: isi, total },
            { mergeFields: ['kodeToko', 'bulan', 'total', new FieldPath(id)] })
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
