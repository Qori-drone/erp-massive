// Aksi tulis untuk transaksi yang masih di Hot (daftar Transaksi aktif), dipakai
// popup edit per bagian di tampilan HP.
//
// PENTING: logika di sini SALINAN dari halaman detail transaksi
// (src/app/transaksi/[id]/layout.js) — simpanPekerjaan, hapusPekerjaan,
// simpanPembayaran, handleUbahStatus, handleUlangStatus,
// bukaLagiDariWarm, buatPesan.
// Halaman lama sengaja belum diubah. Selama keduanya masih dipakai, perubahan
// aturan (keuangan harian, Margin Toko, pindah ke Warm, dsb) harus dilakukan di
// KEDUA tempat supaya hasilnya tetap sama.

import { db } from '@/lib/firebase'
import { dbWarm } from '@/lib/firebase-warm'
import { tanggalWIB } from '@/lib/tanggal'
import { tandaiDiambil } from '@/lib/simpanArsip'
import { catatRekap, bucketRekap } from '@/lib/rekapBulanan'
import { segarkanRingkas } from '@/lib/daftarRingkas'
import { kembalikanStok, pindahkanStok } from '@/lib/stok'
import { batalSemuaBekas, nilaiBekas, tandaiKlaim } from '@/lib/klaim'
import { nomorWA } from '@/lib/nomorWA'
import {
  catatSelisihBucket, bucketDariSlotPembayaran, catatDeltaKeuangan, catatDeltaMargin,
} from '@/lib/keuanganHarian'
import {
  doc, getDoc, setDoc, updateDoc, addDoc, deleteDoc, collection, getDocs, runTransaction,
} from 'firebase/firestore'

const formatRp = (n) => 'Rp ' + (n || 0).toLocaleString('id-ID')
export const parseAngka = (nilai) => (nilai ?? '').toString().replace(/\./g, '').replace(/\D/g, '')
export const formatAngka = (nilai) => {
  if (!nilai && nilai !== 0) return ''
  return Number(nilai.toString().replace(/\D/g, '')).toLocaleString('id-ID')
}

// Harus sama persis dengan fallback text di notaPDF.js & halaman detail.
export const CATATAN_DONASI_DEFAULT = 'Untuk beasiswa kursus & pendidikan tim kami. Terima kasih!'

const ALIAS_SAPAAN = {
  bapak: 'Pak', pak: 'Pak', ibu: 'Bu', bu: 'Bu',
  mas: 'Mas', mbak: 'Mbak', kak: 'Kak',
  tuan: 'Tuan', nyonya: 'Nyonya', tn: 'Tuan', ny: 'Nyonya',
}
const namaDenganSapaan = (sapaanTersimpan, nama) => {
  if (sapaanTersimpan) return `${sapaanTersimpan} ${nama || ''}`.trim()
  const kataPertama = (nama || '').trim().split(/\s+/)[0]?.toLowerCase().replace(/\.$/, '')
  const sapaanTerdeteksi = kataPertama && ALIAS_SAPAAN[kataPertama]
  return `${sapaanTerdeteksi || 'Kak'} ${nama || ''}`.trim()
}
const formatEstimasiBiaya = (trx) => {
  const min = trx.estimasiBiayaMin || trx.estimasiBiaya || 0
  const max = trx.estimasiBiayaMax || 0
  if (!min && !max) return null
  if (max && max !== min) return `${formatRp(min)} - ${formatRp(max)}`
  return formatRp(min || max)
}

// ---------- Teknisi ----------
export const labelTeknisi = (k) => `${k.jabatan || ''} ${k.namaPanggilan || k.nama || ''}`.trim()
// Teknisi yang langsung terpilih di formulir pekerjaan: Afif (permintaan owner,
// 1 Jan 2027). Kalau Afif tidak aktif lagi: teknisi aktif lain.
const TEKNISI_BAWAAN = 'Afif'
export const teknisiBawaan = (daftarKaryawan) => {
  const aktif = daftarKaryawan.filter((k) => k.statusAktif)
  const k = aktif.find((x) => x.namaPanggilan?.trim() === TEKNISI_BAWAAN) || aktif.find((x) => x.jabatan === 'Teknisi') || aktif[0]
  return k ? labelTeknisi(k) : ''
}
export const cocokkanTeknisi = (namaTersimpan, daftarKaryawan) => {
  if (!namaTersimpan) return namaTersimpan
  const normal = (s) => (s || '').trim().toLowerCase().replace(/\s+/g, ' ')
  const cocok = daftarKaryawan.find((k) =>
    normal(labelTeknisi(k)) === normal(namaTersimpan) ||
    normal(k.nama) === normal(namaTersimpan) ||
    normal(k.namaPanggilan) === normal(namaTersimpan))
  return cocok ? labelTeknisi(cocok) : namaTersimpan
}

// ---------- Pekerjaan ----------
export const formPekerjaanKosong = {
  teknisi: '', kategori: '', subKategori: '',
  rincian: '', garansi: '', tanggalSelesai: '',
  modalTF: '', tanggalTF: '', modalCash: '', biayaDeal: '', stok: [], cacat: [],
}

// form.stok = [{ id, qty }]: sparepart yang diambil dari stok (lib/stok.js).
// form.cacat = [{ id, qty }]: yang batal dipakai karena cacat, masuk daftar retur.
// modalTF & modalCash = biaya mitra / jasa (di transaksi lama: belanja sparepart).
// Return false kalau isian wajib (teknisi, kategori) belum lengkap.
export async function simpanPekerjaanHot({ trx, pekerjaanLama, form }) {
  if (!form.teknisi || !form.kategori) return false
  const id = trx.id
  const modalTF = Number(parseAngka(form.modalTF || '0')) || 0
  const modalCash = Number(parseAngka(form.modalCash || '0')) || 0
  const biayaDeal = Number(parseAngka(form.biayaDeal || '0')) || 0
  const data = {
    teknisi: form.teknisi, kategori: form.kategori,
    subKategori: form.subKategori, rincian: form.rincian,
    garansi: form.garansi, tanggalSelesai: form.tanggalSelesai || '',
    modalTF, tanggalTF: modalTF > 0 ? (form.tanggalTF || '') : '',
    modalCash, biayaDeal, margin: biayaDeal - modalTF - modalCash + nilaiBekas(pekerjaanLama),
  }
  const tglModalCash = trx.tanggalMasuk
  const bucketSesudah = {}
  if (data.modalTF > 0 && data.tanggalTF) bucketSesudah[data.tanggalTF] = { modalTF: data.modalTF }
  if (data.modalCash > 0 && tglModalCash) {
    bucketSesudah[tglModalCash] = { ...(bucketSesudah[tglModalCash] || {}), modalCash: data.modalCash }
  }

  const bucketSebelum = {}
  if (pekerjaanLama) {
    const lama = pekerjaanLama
    if (lama.modalTF > 0 && lama.tanggalTF) {
      bucketSebelum[lama.tanggalTF] = { modalTF: lama.modalTF }
    }
    if (lama.modalCash > 0 && tglModalCash) {
      bucketSebelum[tglModalCash] = { ...(bucketSebelum[tglModalCash] || {}), modalCash: lama.modalCash }
    }
  }
  const stokLama = pekerjaanLama?.stokDipakai || []
  const pilihanStok = (form.stok || []).filter((x) => x.qty > 0)
  const cacat = (form.cacat || []).filter((x) => x.qty > 0)
  if (stokLama.length || pilihanStok.length || cacat.length) {
    // Pekerjaan & sisa stok disimpan sekaligus: dua orang tidak bisa mengambil
    // barang terakhir yang sama.
    const ref = pekerjaanLama ? doc(db, 'transaksi', id, 'pekerjaan', pekerjaanLama.id) : doc(collection(db, 'transaksi', id, 'pekerjaan'))
    await runTransaction(db, async (tx) => {
      const stok = await pindahkanStok(tx, { idPekerjaan: ref.id, trx, lama: stokLama, pilihan: pilihanStok, cacat, kerja: { teknisi: data.teknisi, kategori: data.kategori }, tanggal: tanggalWIB() })
      // Sparepart lama yang diretur dari klaim ikut mengurangi modalnya.
      const isi = { ...data, ...stok, modalStok: stok.modalStok - nilaiBekas(pekerjaanLama), margin: data.margin - stok.modalStok }
      if (pekerjaanLama) tx.update(ref, isi)
      else tx.set(ref, isi)
    })
  } else if (pekerjaanLama) {
    await updateDoc(doc(db, 'transaksi', id, 'pekerjaan', pekerjaanLama.id), data)
  } else {
    await addDoc(collection(db, 'transaksi', id, 'pekerjaan'), data)
  }

  if (trx.kodeToko) {
    catatSelisihBucket(trx.kodeToko, bucketSebelum, bucketSesudah).catch(() => {})
  }
  catatRekap({ id, trx })
  return true
}

export async function hapusPekerjaanHot({ trx, pekerjaan }) {
  const lama = pekerjaan
  await batalSemuaBekas([lama])
  await deleteDoc(doc(db, 'transaksi', trx.id, 'pekerjaan', lama.id))
  if (trx.kodeToko) {
    const tglModalCash = trx.tanggalMasuk
    if (lama.modalTF > 0 && lama.tanggalTF) {
      catatDeltaKeuangan(trx.kodeToko, lama.tanggalTF, { modalTF: -lama.modalTF }).catch(() => {})
    }
    if (lama.modalCash > 0 && tglModalCash) {
      catatDeltaKeuangan(trx.kodeToko, tglModalCash, { modalCash: -lama.modalCash }).catch(() => {})
    }
  }
  catatRekap({ id: trx.id, trx })
  await kembalikanStok(lama)
  await segarkanRingkas(trx)
}

// ---------- Pembayaran ----------
const slotKosong = () => ({ nominal: '', via: '', tanggal: '' })

// Skema lama (bayarCash + nominalTF/bayarVia) -> 3 slot pembayaran.
export const migrasiPembayaran = (data) => {
  if (Array.isArray(data.pembayaranSlot) && data.pembayaranSlot.length > 0) {
    const slot = [0, 1, 2].map((i) => {
      const s = data.pembayaranSlot[i] || {}
      return {
        nominal: s.nominal ? s.nominal.toString() : '',
        via: s.via || '',
        tanggal: s.tanggal || '',
      }
    })
    return {
      diskon: data.diskon || '', alasanDiskon: data.alasanDiskon || '',
      slot,
      bonusNominal: data.bonusNominal || '', bonusAlasan: data.bonusAlasan || '',
      pakaiCatatanDefault: !data.bonusAlasan,
    }
  }
  const slot = [
    data.bayarCash > 0
      ? { nominal: data.bayarCash.toString(), via: 'Cash', tanggal: data.tanggalBayar || '' }
      : slotKosong(),
    data.nominalTF > 0
      ? { nominal: data.nominalTF.toString(), via: data.bayarVia || '', tanggal: data.tanggalBayar || '' }
      : slotKosong(),
    slotKosong(),
  ]
  return {
    diskon: data.diskon || '', alasanDiskon: data.alasanDiskon || '',
    slot,
    bonusNominal: data.bonusNominal || '', bonusAlasan: data.bonusAlasan || '',
    pakaiCatatanDefault: !data.bonusAlasan,
  }
}

export const hitungPembayaran = (pembayaran, totalBiaya) => {
  const totalBayar = pembayaran.slot.reduce(
    (s, sl) => s + (Number(parseAngka(sl.nominal?.toString() || '0')) || 0), 0)
  const diskonVoucher = Number(parseAngka(pembayaran.diskon?.toString() || '0')) || 0
  const biayaAkhir = Math.max(totalBiaya - diskonVoucher, 0)
  return {
    totalBayar, biayaAkhir,
    sisaBayar: biayaAkhir - totalBayar,
    kelebihanBayar: totalBayar - biayaAkhir,
  }
}

// Pembayaran yang nominalnya diisi tapi cara bayarnya belum dipilih tidak
// terhitung sebagai cash maupun TF — jadi tidak boleh disimpan.
export const pembayaranTanpaVia = (slot) => (slot || []).findIndex((s) =>
  (Number(parseAngka(s.nominal?.toString() || '0')) || 0) > 0 && !s.via)

export async function simpanPembayaranHot({ trx, pembayaran, totalBiaya }) {
  const { kelebihanBayar } = hitungPembayaran(pembayaran, totalBiaya)
  const slotBersih = pembayaran.slot.map((s) => ({
    nominal: Number(parseAngka(s.nominal?.toString() || '0')) || 0,
    via: s.via || '',
    tanggal: s.tanggal || '',
  }))
  const bayarCash = slotBersih.filter((s) => s.via === 'Cash').reduce((sum, s) => sum + s.nominal, 0)
  const nonCash = slotBersih.filter((s) => s.via && s.via !== 'Cash')
  const nominalTF = nonCash.reduce((sum, s) => sum + s.nominal, 0)
  const bayarVia = [...new Set(nonCash.filter((s) => s.nominal > 0).map((s) => s.via))].join(', ')
  const tanggalBayar = slotBersih.map((s) => s.tanggal).filter(Boolean).sort().pop() || ''

  const slotSebelum = Array.isArray(trx.pembayaranSlot) ? trx.pembayaranSlot : []
  const bucketSebelum = bucketDariSlotPembayaran(slotSebelum)
  const bucketSesudah = bucketDariSlotPembayaran(slotBersih)

  await updateDoc(doc(db, 'transaksi', trx.id), {
    pembayaranSlot: slotBersih,
    bayarCash, nominalTF, bayarVia, tanggalBayar,
    diskon: Number(parseAngka(pembayaran.diskon?.toString() || '0')) || 0,
    alasanDiskon: pembayaran.alasanDiskon || '',
    bonusNominal: kelebihanBayar > 0 ? kelebihanBayar : 0,
    bonusAlasan: pembayaran.pakaiCatatanDefault ? CATATAN_DONASI_DEFAULT : (pembayaran.bonusAlasan || ''),
  })

  if (trx.kodeToko) {
    catatSelisihBucket(trx.kodeToko, bucketSebelum, bucketSesudah).catch(() => {})
  }
  catatRekap({ id: trx.id, trx: { ...trx, bayarCash, nominalTF } })
  await segarkanRingkas(trx)
}

// ---------- Status ----------
// Unit diambil (Selesai/Batal): aturan simpan Hot/Warm ada di simpanArsip.js —
// Selesai dengan garansi berjalan tetap di Hot, sisanya pindah ke Warm.

// Return { ok: true, lokasi? } atau { ok: false, pesan } (gagal pindah ke Warm —
// status TIDAK diubah, sama seperti halaman detail). lokasi = 'hot' | 'warm'
// untuk status Selesai/Batal (di mana transaksinya sekarang disimpan).
export async function ubahStatusHot({ trx, statusBaru }) {
  const updateData = { status: statusBaru }
  // Tanggal menurut WIB, bukan UTC — lihat src/lib/tanggal.js.
  if (statusBaru === 'Selesai (Blm Diambil)') updateData.tanggalDone = tanggalWIB()
  if (statusBaru === 'Selesai' || statusBaru === 'Batal') Object.assign(updateData, { tanggalDiambil: tanggalWIB(), diambilPada: new Date().toISOString() })

  if (statusBaru === 'Selesai' || statusBaru === 'Batal') {
    try {
      if (trx.klaimDari) await tandaiKlaim(trx, trx.refund ? 'refund' : statusBaru === 'Batal' ? 'batal' : 'selesai')
      const lokasi = await tandaiDiambil(trx, updateData)
      await segarkanRingkas(trx, { statusBaru })
      return { ok: true, lokasi }
    } catch (e) {
      return { ok: false, pesan: 'Gagal memindahkan transaksi ke Warm: ' + e.message + '\n\nStatus TIDAK diubah, silakan coba lagi.' }
    }
  }

  await updateDoc(doc(db, 'transaksi', trx.id), updateData)
  await segarkanRingkas(trx, { statusBaru })
  return { ok: true }
}

export const STATUS_BISA_ULANG = ['Selesai', 'Batal', 'Selesai (Blm Diambil)', 'Batal (Blm Diambil)']

export async function ulangStatusHot({ trx }) {
  if (!STATUS_BISA_ULANG.includes(trx.status)) return
  if (trx.klaimDari && trx.tanggalDiambil) await tandaiKlaim(trx, 'proses')
  if ((trx.status === 'Selesai' || trx.status === 'Batal') && trx.tanggalDiambil) {
    const snapPekerjaan = await getDocs(collection(db, 'transaksi', trx.id, 'pekerjaan'))
    let modalTF = 0, modalCash = 0, modalStok = 0
    snapPekerjaan.docs.forEach((p) => {
      const d = p.data()
      modalTF += Number(d.modalTF) || 0
      modalCash += Number(d.modalCash) || 0
      modalStok += Number(d.modalStok) || 0
    })
    await catatDeltaMargin(trx.kodeToko, trx.tanggalDiambil, {
      masukCash: -(Number(trx.bayarCash) || 0),
      masukTF: -(Number(trx.nominalTF) || 0),
      modalTF: -modalTF,
      modalCash: -modalCash,
      modalStok: -modalStok,
    })
  }
  await updateDoc(doc(db, 'transaksi', trx.id), {
    status: 'Masih Proses',
    tanggalDone: '',
    tanggalDiambil: '',
    garansiHinggaTanggal: '',
  })
  catatRekap({ id: trx.id, trx: { ...trx, status: 'Masih Proses', tanggalDone: '', tanggalDiambil: '' }, bucketLama: bucketRekap(trx) })
  await segarkanRingkas(trx)
}

// Klaim Garansi / Ulangi Proses dari arsip Warm (HP): kebalikan pindahKeWarm.
// SALINAN bukaLagiDariWarm di halaman detail, dengan dua beda kecil:
// data transaksi dibaca ulang dari Warm (bukan dari state layar), dan
// pekerjaan disalin LEBIH DULU — supaya begitu transaksinya muncul di daftar
// Aktif, pekerjaannya sudah lengkap. Pastikan tersalin ke Hot, baru hapus dari
// Warm; Margin Toko yang dicatat saat diambil dibalik pakai modal pekerjaan.
// Return data transaksi versi Hot (tanpa id).
export async function bukaLagiDariWarmHot({ id }) {
  const snapTrx = await getDoc(doc(dbWarm, 'transaksi', id))
  if (!snapTrx.exists()) throw new Error('Transaksi tidak ditemukan di arsip.')
  const lama = snapTrx.data()
  if (lama.klaimDari) await tandaiKlaim({ ...lama, id }, 'proses')
  const snapPekerjaan = await getDocs(collection(dbWarm, 'transaksi', id, 'pekerjaan'))
  const dataHot = { ...lama, status: 'Masih Proses', tanggalDone: '', tanggalDiambil: '', garansiHinggaTanggal: '' }

  for (const p of snapPekerjaan.docs) {
    await setDoc(doc(db, 'transaksi', id, 'pekerjaan', p.id), p.data())
  }
  await setDoc(doc(db, 'transaksi', id), dataHot)
  const cekHot = await getDoc(doc(db, 'transaksi', id))
  if (!cekHot.exists()) throw new Error('Transaksi gagal tersalin ke data aktif (Hot).')
  for (const p of snapPekerjaan.docs) {
    await deleteDoc(doc(dbWarm, 'transaksi', id, 'pekerjaan', p.id))
  }
  await deleteDoc(doc(dbWarm, 'transaksi', id))

  if ((lama.status === 'Selesai' || lama.status === 'Batal') && lama.tanggalDiambil) {
    let modalTF = 0, modalCash = 0, modalStok = 0
    snapPekerjaan.docs.forEach((p) => {
      const d = p.data()
      modalTF += Number(d.modalTF) || 0
      modalCash += Number(d.modalCash) || 0
      modalStok += Number(d.modalStok) || 0
    })
    await catatDeltaMargin(lama.kodeToko, lama.tanggalDiambil, {
      masukCash: -(Number(lama.bayarCash) || 0),
      masukTF: -(Number(lama.nominalTF) || 0),
      modalTF: -modalTF,
      modalCash: -modalCash,
      modalStok: -modalStok,
    })
  }
  catatRekap({ id, trx: dataHot, pekerjaan: snapPekerjaan.docs.map((p) => p.data()), bucketLama: bucketRekap(lama) })
  return dataHot
}

// ---------- Pesan WA ----------
export const STATUS_NOTA_TINGGAL = ['Diterima', 'Masih Proses', 'Pending (Mitra)', 'Pending (User)', 'Klaim Garansi']

export function buatPesanNotaTinggal(trx) {
  const noHp = nomorWA(trx.noHp)
  const baris = [`Halo ${namaDenganSapaan(trx.sapaan, trx.namaPelanggan)},`, ``,
    `Terima kasih sudah mempercayakan perangkat Kakak kepada kami.`, ``,
    `Detail service:`, `- No. Service : ${trx.kodeService}`,
    `- Perangkat   : ${trx.merk}`, `- Keluhan     : ${trx.kerusakan}`]
  if (trx.estimasiPengerjaan) baris.push(`- Est. Waktu  : ${trx.estimasiPengerjaan}`)
  if (formatEstimasiBiaya(trx)) baris.push(`- Est. Biaya  : ${formatEstimasiBiaya(trx)}`)
  baris.push(``, `Pantau status: https://massiveindonesia.com/cek-status-service/?nomor=${trx.kodeService}`)
  baris.push(``, `Kami akan hubungi Kakak jika ada perkembangan. Terima kasih!`)
  return { judul: 'Nota Tinggal', pesan: baris.join('\n'), noHp }
}
