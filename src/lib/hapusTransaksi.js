// Hapus transaksi (HP: tombol di bawah rincian) — untuk input yang dobel.
//
// 1. Salinan lengkap (transaksi + pekerjaan) disimpan dulu ke koleksi
//    'transaksiDihapus' di Hot, supaya salah hapus masih bisa dikembalikan.
// 2. Transaksi & pekerjaannya dihapus sekaligus (batch) dari Hot / Warm.
// 3. Angkanya dikeluarkan dari keuangan harian, Margin Toko, dan rekap bulanan
//    — kebalikan dari yang dicatat saat pembayaran / pekerjaan disimpan dan
//    saat unit diambil. Sparepart yang diambil dari stok kembali ke stok.
'use client'

import { db } from '@/lib/firebase'
import { dbWarm } from '@/lib/firebase-warm'
import { bucketDariSlotPembayaran, catatSelisihBucket, catatDeltaMargin } from '@/lib/keuanganHarian'
import { sinkronRekapBulanan, bucketRekap, nilaiRekap, BUCKET_BLM_DIAMBIL } from '@/lib/rekapBulanan'
import { kembalikanStok } from '@/lib/stok'
import { segarkanRingkas } from '@/lib/daftarRingkas'
import { batalSemuaBekas, daftarKlaim, hapusTandaKlaim } from '@/lib/klaim'
import { doc, getDoc, setDoc, collection, getDocs, writeBatch } from 'firebase/firestore'

// Bucket "tanggal -> kolom" keuangan harian milik satu transaksi.
const bucketTransaksi = (t, pekerjaan) => {
  const slot = (t.pembayaranSlot || []).some((s) => Number(s.nominal) > 0)
    ? t.pembayaranSlot
    // Data lama tanpa slot pembayaran: tanggal bayar, atau tanggal masuk.
    : [
      { nominal: t.bayarCash, via: 'Cash', tanggal: t.tanggalBayar || t.tanggalMasuk },
      { nominal: t.nominalTF, via: t.bayarVia || 'TF', tanggal: t.tanggalBayar || t.tanggalMasuk },
    ]
  const bucket = bucketDariSlotPembayaran(slot)
  const tambah = (tanggal, kolom, nilai) => {
    const n = Number(nilai) || 0
    if (!n || !tanggal) return
    bucket[tanggal] = { ...(bucket[tanggal] || {}), [kolom]: (bucket[tanggal]?.[kolom] || 0) + n }
  }
  pekerjaan.forEach((p) => {
    tambah(p.tanggalTF, 'modalTF', p.modalTF)
    tambah(t.tanggalMasuk, 'modalCash', p.modalCash)
  })
  return bucket
}

// sumber = 'hot' | 'warm' (tempat transaksinya disimpan). Error dilempar kalau
// transaksinya GAGAL dihapus. Return { angkaBeres }: false kalau transaksinya
// sudah terhapus tapi ada angka rekap yang gagal diperbarui.
export async function hapusTransaksi({ id, sumber, oleh }) {
  const dbAsal = sumber === 'warm' ? dbWarm : db
  const refTrx = doc(dbAsal, 'transaksi', id)
  const snap = await getDoc(refTrx)
  if (!snap.exists()) throw new Error('Transaksi tidak ditemukan, mungkin sudah dihapus.')
  const trx = snap.data()
  const snapPekerjaan = await getDocs(collection(dbAsal, 'transaksi', id, 'pekerjaan'))
  const pekerjaan = snapPekerjaan.docs.map((p) => ({ id: p.id, ...p.data() }))

  if (daftarKlaim(trx).length) throw new Error('Transaksi ini punya klaim garansi. Hapus klaimnya dulu.')
  // Yang returnya sudah ada hasilnya menggagalkan penghapusan sebelum ada yang berubah.
  await batalSemuaBekas(pekerjaan)

  const waktu = new Date().toISOString()
  await setDoc(doc(db, 'transaksiDihapus', `${id}_${waktu.replace(/\D/g, '')}`), {
    transaksi: trx, pekerjaan, idTransaksi: id, sumber: sumber === 'warm' ? 'warm' : 'hot',
    kodeToko: trx.kodeToko || '', dihapusPada: waktu, dihapusOleh: oleh || '',
  })

  const batch = writeBatch(dbAsal)
  snapPekerjaan.docs.forEach((p) => batch.delete(doc(dbAsal, 'transaksi', id, 'pekerjaan', p.id)))
  batch.delete(refTrx)
  await batch.commit()
  if (sumber !== 'warm') await segarkanRingkas({ ...trx, id })

  const nilai = nilaiRekap(trx, pekerjaan)
  const sudahDiambil = bucketRekap(trx) !== BUCKET_BLM_DIAMBIL
  const hasil = await Promise.allSettled([
    trx.kodeToko ? catatSelisihBucket(trx.kodeToko, bucketTransaksi(trx, pekerjaan), {}) : null,
    sudahDiambil ? catatDeltaMargin(trx.kodeToko, trx.tanggalDiambil, {
      masukCash: -nilai.omsetCash, masukTF: -nilai.omsetTF, modalTF: -nilai.modalTF, modalCash: -nilai.modalCash, modalStok: -nilai.modalStok,
    }) : null,
    // Nilai 0 = field transaksinya dihapus dari semua dokumen rekap.
    sinkronRekapBulanan({ id, trx: { ...trx, bayarCash: 0, nominalTF: 0 }, pekerjaan: [] }),
    ...pekerjaan.map(kembalikanStok),
    trx.klaimDari ? hapusTandaKlaim(trx) : null,
  ])
  return { angkaBeres: hasil.every((h) => h.status === 'fulfilled') }
}
