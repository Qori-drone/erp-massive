// Aturan penyimpanan transaksi Hot / Warm (permintaan owner, 24 Des 2026):
//
//   WARM = Selesai yang garansinya sudah habis, Selesai tanpa garansi,
//          dan Batal yang unitnya sudah diambil.
//   HOT  = semua transaksi lainnya — yang masih berjalan, yang belum diambil,
//          DAN yang sudah Selesai tapi garansinya masih berjalan.
//
// Jadi begitu unit diambil:
//  - Selesai + garansi masih berjalan  -> tetap di Hot (status 'Selesai',
//    garansiHinggaTanggal diisi), tampil di Garansi Berjalan.
//  - Selesai tanpa garansi / Batal     -> langsung dipindah ke Warm.
// Selesai di Hot yang garansinya sudah lewat dipindah ke Warm otomatis
// (sapuGaransiHabisKeWarm) setiap kali halaman Transaksi / Garansi dibuka.
//
// Margin Toko tetap dicatat SEKALI saat unit diambil (catatDeltaMargin pada
// tanggalDiambil), di mana pun datanya disimpan. Memindah Hot <-> Warm karena
// garansi habis TIDAK mengubah Margin Toko.
'use client'

import { db } from '@/lib/firebase'
import { dbWarm } from '@/lib/firebase-warm'
import { tanggalWIB, tambahHariTanggal } from '@/lib/tanggal'
import { catatDeltaMargin } from '@/lib/keuanganHarian'
import { catatRekap, bucketRekap } from '@/lib/rekapBulanan'
import { segarkanRingkas } from '@/lib/daftarRingkas'
import {
  doc, getDoc, setDoc, updateDoc, deleteDoc, collection, getDocs, query, where,
} from 'firebase/firestore'

const parseGaransiHari = (garansi) => {
  const m = (garansi || '').trim().toLowerCase().match(/^(\d+)\s*(hari|minggu|bulan|tahun)/)
  if (!m) return null
  const n = Number(m[1])
  const satuan = m[2]
  if (satuan === 'hari') return n
  if (satuan === 'minggu') return n * 7
  if (satuan === 'bulan') return n * 30
  if (satuan === 'tahun') return n * 365
  return null
}

// Tanggal garansi terjauh dari semua pekerjaan ('' = tanpa garansi). Sama
// persis dengan rumus di halaman detail & aksiTransaksiHot.
export const hitungGaransiHinggaTanggal = (pekerjaan, tanggalSelesaiDefault) => {
  let terjauh = ''
  for (const p of pekerjaan || []) {
    const hari = parseGaransiHari(p.garansi)
    if (hari === null) continue
    const basis = p.tanggalSelesai || tanggalSelesaiDefault
    if (!basis) continue
    const habis = tambahHariTanggal(basis, hari)
    if (!habis) continue
    if (!terjauh || habis > terjauh) terjauh = habis
  }
  return terjauh
}

// Garansi masih berjalan = habis hari ini masih dihitung berjalan (sama dengan
// halaman Garansi Berjalan selama ini: garansiHinggaTanggal >= hari ini).
export const garansiMasihBerjalan = (t, hariIni = tanggalWIB()) =>
  t.status === 'Selesai' && !!t.garansiHinggaTanggal && t.garansiHinggaTanggal >= hariIni

export const harusDiWarm = (t, hariIni = tanggalWIB()) =>
  t.status === 'Batal' || (t.status === 'Selesai' && !garansiMasihBerjalan(t, hariIni))

// Salin transaksi + pekerjaannya dari Hot ke Warm, verifikasi, baru hapus dari
// Hot. TIDAK menyentuh Margin Toko. `data` = isi dokumen transaksi (tanpa id).
export async function arsipkanKeWarm(id, data) {
  const snapPekerjaan = await getDocs(collection(db, 'transaksi', id, 'pekerjaan'))
  const dataFinal = { ...data }
  delete dataFinal.id
  await setDoc(doc(dbWarm, 'transaksi', id), dataFinal)
  const cekWarm = await getDoc(doc(dbWarm, 'transaksi', id))
  if (!cekWarm.exists()) {
    throw new Error('Gagal memverifikasi transaksi tersalin ke Warm, transaksi TIDAK dihapus dari Hot.')
  }
  for (const p of snapPekerjaan.docs) {
    await setDoc(doc(dbWarm, 'transaksi', id, 'pekerjaan', p.id), p.data())
  }
  for (const p of snapPekerjaan.docs) {
    await deleteDoc(doc(db, 'transaksi', id, 'pekerjaan', p.id))
  }
  await deleteDoc(doc(db, 'transaksi', id))
  await segarkanRingkas({ id, kodeToko: data.kodeToko }, { statusBaru: 'Selesai' })
}

// Unit diambil (status jadi 'Selesai' / 'Batal') untuk transaksi yang ada di
// Hot. `trx` = data transaksi sekarang, `updateData` = { status, tanggalDiambil, ... }.
// Return 'hot' (tetap di Hot karena garansi berjalan) atau 'warm' (dipindah).
// Kalau gagal pindah ke Warm, error dilempar dan status TIDAK diubah.
export async function tandaiDiambil(trx, updateData) {
  const id = trx.id
  const snapPekerjaan = await getDocs(collection(db, 'transaksi', id, 'pekerjaan'))
  const daftarPekerjaan = snapPekerjaan.docs.map((p) => p.data())
  const dataFinal = { ...trx, ...updateData }
  delete dataFinal.id
  dataFinal.garansiHinggaTanggal = dataFinal.status === 'Selesai'
    ? hitungGaransiHinggaTanggal(daftarPekerjaan, dataFinal.tanggalDiambil) : ''

  let lokasi
  if (harusDiWarm(dataFinal)) {
    await arsipkanKeWarm(id, dataFinal)
    lokasi = 'warm'
  } else {
    await updateDoc(doc(db, 'transaksi', id), { ...updateData, garansiHinggaTanggal: dataFinal.garansiHinggaTanggal })
    lokasi = 'hot'
  }

  let modalTF = 0, modalCash = 0, modalStok = 0
  daftarPekerjaan.forEach((p) => {
    modalTF += Number(p.modalTF) || 0
    modalCash += Number(p.modalCash) || 0
    modalStok += Number(p.modalStok) || 0
  })
  await catatDeltaMargin(dataFinal.kodeToko, dataFinal.tanggalDiambil, {
    masukCash: Number(dataFinal.bayarCash) || 0,
    masukTF: Number(dataFinal.nominalTF) || 0,
    modalTF,
    modalCash,
    modalStok,
  })
  catatRekap({ id, trx: dataFinal, pekerjaan: daftarPekerjaan, bucketLama: bucketRekap(trx) })
  return lokasi
}

// Pindahkan Selesai di Hot yang garansinya sudah lewat ke Warm. Hanya membaca
// dokumen yang garansinya sudah habis (filter rentang satu kolom, tanpa index
// tambahan) dan dijalankan paling banyak sekali per hari per perangkat/tab.
let sapuBerjalan = null
let sapuTerakhir = ''
export function sapuGaransiHabisKeWarm() {
  const hariIni = tanggalWIB()
  if (sapuTerakhir === hariIni) return sapuBerjalan || Promise.resolve(0)
  sapuTerakhir = hariIni
  sapuBerjalan = (async () => {
    let jumlah = 0
    try {
      const snap = await getDocs(query(collection(db, 'transaksi'),
        where('garansiHinggaTanggal', '>', ''), where('garansiHinggaTanggal', '<', hariIni)))
      for (const d of snap.docs) {
        const t = d.data()
        if (t.status !== 'Selesai') continue
        try {
          await arsipkanKeWarm(d.id, t)
          jumlah++
        } catch {
          // Dicoba lagi besok / saat halaman dibuka di perangkat lain.
        }
      }
    } catch {
      sapuTerakhir = '' // gagal membaca (mis. offline): boleh dicoba lagi
    }
    return jumlah
  })()
  return sapuBerjalan
}
