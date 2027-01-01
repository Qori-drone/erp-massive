'use client'

// Popup edit per bagian untuk rincian kartu transaksi di HP (dibuka dari ikon
// pensil/tambah di judul tiap bagian). Semua aksi tulis memakai
// src/lib/aksiTransaksiHot.js supaya aturannya sama dengan halaman detail.

import { useEffect, useState } from 'react'
import { db } from '@/lib/firebase'
import { doc, updateDoc, collection, getDoc, getDocs, query, where } from 'firebase/firestore'
import {
  parseAngka, formatAngka, CATATAN_DONASI_DEFAULT,
  labelTeknisi, cocokkanTeknisi, teknisiBawaan, formPekerjaanKosong,
  simpanPekerjaanHot, hapusPekerjaanHot,
  migrasiPembayaran, hitungPembayaran, simpanPembayaranHot, pembayaranTanpaVia,
  ubahStatusHot, ulangStatusHot, buatPesanNotaTinggal,
} from '@/lib/aksiTransaksiHot'
import { catatRekap } from '@/lib/rekapBulanan'
import { segarkanRingkas } from '@/lib/daftarRingkas'
import { hapusTransaksi } from '@/lib/hapusTransaksi'
import { batalBekas, bukaKlaim, catatFullRefund, returBekas, siapkanRefund } from '@/lib/klaim'
import { tanggalWIB } from '@/lib/tanggal'
import { saranStok } from '@/lib/saranStok'
import PilihUnit from '@/components/PilihUnit'
import PilihSubKategori from '@/components/PilihSubKategori'
import { hargaStok, kueriStokAda, namaStok, nilaiAmbil, sisaStok } from '@/lib/stok'
import { useAuth } from '@/lib/auth'
import { gabungCeritaRusak } from '@/lib/ceritaRusak'
import { rapikanNoHp } from '@/lib/nomorWA'
import PilihKelengkapan from '@/components/PilihKelengkapan'

const formatRp = (n) => 'Rp ' + (n || 0).toLocaleString('id-ID')
const SAPAAN_LIST = ['Kak', 'Mas', 'Mbak', 'Pak', 'Bu', 'Tuan', 'Nyonya']
const SATUAN_PENGERJAAN_LIST = ['jam', 'hari', 'minggu', 'bulan']
const VIA_BAYAR = ['Cash', 'e-Wallet Dana', 'e-Wallet ShopeePay', 'QRIS BRI', 'TF BCA', 'TF BRI', 'TF Seabank']
const GARANSI_LIST = ['1 Minggu', '1 Bulan', '1 Tahun']
const STATUS_WARNA = {
  'Diterima': 'bg-blue-100 text-blue-700',
  'Masih Proses': 'bg-yellow-100 text-yellow-700',
  'Pending (Mitra)': 'bg-orange-100 text-orange-700',
  'Pending (User)': 'bg-purple-100 text-purple-700',
  'Selesai (Blm Diambil)': 'bg-green-100 text-green-700',
  'Batal (Blm Diambil)': 'bg-red-100 text-red-600',
  'Klaim Garansi': 'bg-purple-200 text-purple-800',
}
const capitalizeFirst = (str) => str.charAt(0).toUpperCase() + str.slice(1)
// Kotak isian popup edit HP: tulisan gelap 15px (tidak ikut warna mode gelap),
// ramping, garis tipis, cincin biru saat diketuk.
const kelasDasar = 'border border-gray-300 rounded-lg px-3 py-1.5 leading-5 text-[15px] text-gray-900 placeholder:text-gray-400 bg-white min-w-0 focus:outline-none focus:border-blue-500 focus:ring-2 focus:ring-blue-100 disabled:bg-gray-50 disabled:text-gray-500'
const kelasInput = `${kelasDasar} w-full`

// ---------- Kerangka popup ----------
function LembarEdit({ judul, onTutup, onSimpan, labelSimpan = 'Simpan', warnaSimpan = 'bg-blue-600', labelProses = 'Menyimpan…', menyimpan, children, bawahKiri }) {
  return (
    <div className="fixed inset-0 z-[60] bg-black/50 flex items-end md:items-center md:justify-center md:p-6" onClick={menyimpan ? undefined : onTutup}>
      <div className="lembar-edit w-full md:max-w-lg max-h-[92dvh] md:max-h-full bg-white text-gray-900 rounded-t-2xl md:rounded-2xl shadow-2xl flex flex-col" onClick={(e) => e.stopPropagation()}>
        <div className="shrink-0 flex items-center justify-between px-4 pt-3 pb-2 border-b border-gray-100">
          <h3 className="font-bold text-[15px] text-gray-900">{judul}</h3>
          <button onClick={onTutup} disabled={menyimpan} aria-label="Tutup"
            className="w-9 h-9 -mr-2 flex items-center justify-center text-gray-400 text-lg">✕</button>
        </div>
        <div className="flex-1 min-h-0 overflow-y-auto overscroll-contain px-4 py-3 flex flex-col gap-2.5">
          {children}
        </div>
        {onSimpan && (
          <div className="shrink-0 flex gap-2 px-4 pt-2 pb-3 border-t border-gray-100">
            {bawahKiri}
            <button onClick={onTutup} disabled={menyimpan}
              className="flex-1 h-10 rounded-lg bg-gray-100 text-gray-700 text-sm font-medium">Batal</button>
            <button onClick={onSimpan} disabled={menyimpan}
              className={`flex-1 h-10 rounded-lg text-white text-sm font-semibold disabled:opacity-60 ${warnaSimpan}`}>
              {menyimpan ? labelProses : labelSimpan}
            </button>
          </div>
        )}
      </div>
    </div>
  )
}

// Satu isian. Default: label di kiri, isian di kanan (hemat tempat, sama dengan
// gaya rincian). atas: label kecil di atas (untuk isian berdampingan).
// div: pakai <div> bila isinya berupa tombol (label tidak boleh membungkus tombol).
function Isian({ label, catatan, atas, div, children }) {
  const Tag = div ? 'div' : 'label'
  if (atas) {
    return (
      <Tag className="block min-w-0">
        <span className="text-[12px] text-gray-500 mb-0.5 block">{label}{catatan && <span className="text-gray-400"> {catatan}</span>}</span>
        {children}
      </Tag>
    )
  }
  return (
    <Tag className="grid grid-cols-[6.25rem_minmax(0,1fr)] gap-x-2 items-start">
      <span className="text-[13px] text-gray-500 leading-tight pt-[9px]">
        {label}{catatan && <span className="block text-[11px] text-gray-400">{catatan}</span>}
      </span>
      <div className="min-w-0">{children}</div>
    </Tag>
  )
}

// Jalankan simpan dengan penanda "Menyimpan…" & tangkap error supaya popup
// tidak menggantung kalau koneksi bermasalah.
function useSimpan(gagal = 'Gagal menyimpan') {
  const [menyimpan, setMenyimpan] = useState(false)
  const jalankan = async (fn) => {
    if (menyimpan) return
    setMenyimpan(true)
    try {
      await fn()
    } catch (e) {
      alert(`${gagal}: ${e?.message || e}`)
    } finally {
      setMenyimpan(false)
    }
  }
  return [menyimpan, jalankan]
}

// ---------- Pemilik ----------
function PopupPemilik({ trx, onTutup }) {
  const [f, setF] = useState(() => ({
    sapaan: trx.sapaan || 'Kak',
    noHp: trx.noHp || '',
    alamat: trx.alamat || '',
    kecamatan: trx.kecamatan || '',
    kabupaten: trx.kabupaten || '',
  }))
  const [isLokal, setIsLokal] = useState(trx.kecamatan === 'Mranggen' && trx.kabupaten === 'Demak')
  const [menyimpan, jalankan] = useSimpan()
  const ubah = (k, kapital) => (e) => setF((x) => ({ ...x, [k]: kapital ? capitalizeFirst(e.target.value) : e.target.value }))

  const simpan = () => jalankan(async () => {
    // No WA boleh kosong (pelanggan tanpa nomor) -> disimpan sebagai "-".
    await updateDoc(doc(db, 'transaksi', trx.id), {
      sapaan: f.sapaan, noHp: rapikanNoHp(f.noHp), alamat: f.alamat, kecamatan: f.kecamatan, kabupaten: f.kabupaten,
    })
    await segarkanRingkas(trx)
    onTutup()
  })

  return (
    <LembarEdit judul="Ubah Pemilik" onTutup={onTutup} onSimpan={simpan} menyimpan={menyimpan}>
      <Isian label="Nama">
        <div className="flex items-center gap-2.5">
          <select value={f.sapaan} onChange={ubah('sapaan')} aria-label="Sapaan" className={`${kelasDasar} w-[5.5rem] shrink-0`}>
            {SAPAAN_LIST.map((s) => <option key={s} value={s}>{s}</option>)}
          </select>
          <span className="flex-1 min-w-0 text-[15px] font-semibold text-gray-900 break-words">{trx.namaPelanggan || '-'}</span>
          <span className="shrink-0 text-gray-300" title="Nama tidak bisa diubah" aria-label="Nama tidak bisa diubah">
            <svg viewBox="0 0 24 24" className="w-4 h-4" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
              <rect x="5" y="11" width="14" height="10" rx="2" /><path d="M8 11V7a4 4 0 0 1 8 0v4" />
            </svg>
          </span>
        </div>
      </Isian>
      <Isian label="No WA">
        <input value={f.noHp} onChange={ubah('noHp')} inputMode="tel" placeholder="08xx (boleh kosong)" className={kelasInput} />
      </Isian>
      <Isian label="Alamat">
        <input value={f.alamat} onChange={ubah('alamat', true)} placeholder="Nama jalan, RT/RW, dsb" className={kelasInput} />
      </Isian>
      <Isian label="Kec / Kab" div>
        <div className="grid grid-cols-2 gap-2">
          <input value={f.kecamatan} onChange={ubah('kecamatan', true)} readOnly={isLokal} placeholder="Kecamatan" aria-label="Kecamatan"
            className={`${kelasInput} ${isLokal ? '!bg-gray-50 !text-gray-700' : ''}`} />
          <input value={f.kabupaten} onChange={ubah('kabupaten', true)} readOnly={isLokal} placeholder="Kabupaten" aria-label="Kabupaten"
            className={`${kelasInput} ${isLokal ? '!bg-gray-50 !text-gray-700' : ''}`} />
        </div>
        <button type="button" aria-pressed={isLokal}
          onClick={() => {
            const lokal = !isLokal
            setIsLokal(lokal)
            setF((x) => lokal ? { ...x, kecamatan: 'Mranggen', kabupaten: 'Demak' } : { ...x, kecamatan: '', kabupaten: '' })
          }}
          className={`mt-2 inline-flex items-center gap-1.5 h-8 px-3 rounded-full border text-[13px] font-medium transition-colors ${
            isLokal ? 'bg-blue-50 border-blue-500 text-blue-700' : 'bg-white border-gray-300 text-gray-700'
          }`}>
          <span aria-hidden="true">{isLokal ? '✓' : '📍'}</span> Lokal Mranggen, Demak
        </button>
      </Isian>
    </LembarEdit>
  )
}

// ---------- Unit (termasuk status) ----------
const pisahEstimasiPengerjaan = (str) => {
  if (!str) return { angka: '', satuan: 'hari' }
  const trimmed = str.trim()
  const cocok = SATUAN_PENGERJAAN_LIST.find((s) => trimmed.toLowerCase().endsWith(s))
  if (!cocok) return { angka: trimmed, satuan: 'hari' }
  return { angka: trimmed.slice(0, trimmed.length - cocok.length).trim(), satuan: cocok }
}

// Pilihan status mengikuti tombol status di halaman detail (Mulai, Mitra, User,
// Done, Cancel, Ulang Status). "Diambil" ada di bagian Pengambilan.
const opsiStatus = (s) => {
  const bisa = (arr) => arr.includes(s)
  const o = [{ kunci: 'sekarang', status: s, label: s, sekarang: true }]
  if (bisa(['Diterima', 'Klaim Garansi', 'Pending (Mitra)', 'Pending (User)'])) o.push({ kunci: 'proses', status: 'Masih Proses', label: 'Masih Proses' })
  if (bisa(['Masih Proses', 'Pending (User)'])) o.push({ kunci: 'mitra', status: 'Pending (Mitra)', label: 'Pending (Mitra)' })
  if (bisa(['Masih Proses', 'Pending (Mitra)'])) o.push({ kunci: 'user', status: 'Pending (User)', label: 'Pending (User)' })
  if (bisa(['Masih Proses', 'Pending (Mitra)', 'Pending (User)'])) {
    o.push({ kunci: 'done', status: 'Selesai (Blm Diambil)', label: 'Selesai (Blm Diambil)' })
    o.push({ kunci: 'cancel', status: 'Batal (Blm Diambil)', label: 'Batal (Blm Diambil)' })
  }
  if (bisa(['Selesai (Blm Diambil)', 'Batal (Blm Diambil)'])) o.push({ kunci: 'ulang', status: 'Masih Proses', label: '↺ Buka lagi (Masih Proses)', ulang: true })
  return o
}

function PopupUnit({ trx, pekerjaan, onTutup }) {
  const [f, setF] = useState(() => ({
    jenisUnit: trx.jenisUnit || 'HP Android',
    merk: trx.merk || '',
    kelengkapan: trx.kelengkapan || '',
  }))
  const opsi = opsiStatus(trx.status)
  const [pilihStatus, setPilihStatus] = useState('sekarang')
  const [pilihUnit, setPilihUnit] = useState(false)
  const [menyimpan, jalankan] = useSimpan()

  const simpan = () => jalankan(async () => {
    if (!f.merk.trim()) { alert('Merk / tipe wajib diisi.'); return }
    // Unit batal tapi sparepart masih tercatat dipakai: ingatkan dulu.
    const terpasang = pekerjaan.flatMap((p) => (p.stokDipakai || []).map((x) => `${x.nama} ×${x.qty}`))
    if (opsi.find((x) => x.kunci === pilihStatus)?.status?.startsWith('Batal') && pilihStatus !== 'sekarang' && terpasang.length
      && !confirm(`Masih ada sparepart yang tercatat dipakai: ${terpasang.join(', ')}.\n\nKalau tidak jadi dipasang, batalkan dulu di bagian Pekerjaan supaya kembali ke stok.\n\nTetap tandai batal?`)) return
    await updateDoc(doc(db, 'transaksi', trx.id), {
      jenisUnit: f.jenisUnit,
      merk: f.merk,
      kelengkapan: f.kelengkapan || '',
    })
    await segarkanRingkas(trx)
    const o = opsi.find((x) => x.kunci === pilihStatus)
    if (o && !o.sekarang) {
      if (o.ulang) await ulangStatusHot({ trx })
      else {
        const hasil = await ubahStatusHot({ trx, statusBaru: o.status })
        if (!hasil.ok) { alert(hasil.pesan); return }
      }
    }
    onTutup()
  })

  return (
    <LembarEdit judul="Ubah Unit" onTutup={onTutup} onSimpan={simpan} menyimpan={menyimpan}>
      <Isian label="Unit" div>
        <button type="button" aria-label="Pilih unit" onClick={() => setPilihUnit(true)} className={`${kelasInput} h-auto! py-1.5 flex items-center gap-2 text-left`}>
          <span className="flex-1 min-w-0"><span className="block break-words">{f.merk || 'Pilih unit'}</span><span className="block text-[12px] text-gray-500">{f.jenisUnit}</span></span>
          <span aria-hidden="true" className="text-gray-400">›</span>
        </button>
        {pilihUnit && <PilihUnit untuk="unit" onPilih={(x) => setF((p) => ({ ...p, ...x }))} onTutup={() => setPilihUnit(false)} />}
      </Isian>
      <Isian label="Kelengkapan" div>
        <PilihKelengkapan jenisUnit={f.jenisUnit} value={f.kelengkapan} kelasPemicu={kelasInput}
          onChange={(v) => setF((x) => ({ ...x, kelengkapan: v }))} />
      </Isian>
      {/* Status: selebar popup, grid 2 kolom dengan tombol sama besar. */}
      <Isian label="Status unit" atas div>
        <div className="grid grid-cols-2 gap-2 mt-1">
          {opsi.map((o) => {
            const dipilih = pilihStatus === o.kunci
            return (
              <button key={o.kunci} type="button" onClick={() => setPilihStatus(o.kunci)} aria-pressed={dipilih}
                className={`h-10 px-2 rounded-lg text-[13px] font-medium flex items-center justify-center gap-1 text-center leading-tight ${
                  o.ulang ? 'bg-gray-100 text-gray-700' : STATUS_WARNA[o.status] || 'bg-gray-100 text-gray-600'
                } ${dipilih ? 'ring-2 ring-blue-500 ring-offset-1' : ''}`}>
                {dipilih && <span aria-hidden="true" className="text-blue-600">✓</span>}
                <span>{o.label}</span>
              </button>
            )
          })}
        </div>
        {opsi.length === 1 && <p className="text-[11px] text-gray-400 mt-1">Tidak ada perubahan status yang tersedia dari status ini.</p>}
      </Isian>
    </LembarEdit>
  )
}

// ---------- Keluhan (cerita sebelum rusak + riwayat service) ----------
// "Cerita sebelum rusak" menggabungkan keluhan & riwayat sebelum rusak. Saat
// disimpan, ceritanya masuk ke kolom keluhan dan kolom riwayat sebelum rusak
// dikosongkan (isinya sudah ikut di cerita), supaya tidak tampil dobel.
function PopupKeluhan({ trx, onTutup }) {
  const [f, setF] = useState(() => ({ cerita: gabungCeritaRusak(trx), riwayatService: trx.riwayatService || '' }))
  const [menyimpan, jalankan] = useSimpan()
  const ubah = (k) => (e) => setF((x) => ({ ...x, [k]: capitalizeFirst(e.target.value) }))
  const simpan = () => jalankan(async () => {
    await updateDoc(doc(db, 'transaksi', trx.id), {
      kerusakan: f.cerita.trim(),
      riwayatKerusakan: '',
      riwayatService: f.riwayatService,
    })
    await segarkanRingkas(trx)
    onTutup()
  })
  return (
    <LembarEdit judul="Ubah Keluhan" onTutup={onTutup} onSimpan={simpan} menyimpan={menyimpan}>
      <Isian label="Cerita sebelum rusak">
        <textarea value={f.cerita} onChange={ubah('cerita')} rows={3} placeholder="LCD pecah setelah jatuh dari motor..." className={`${kelasInput} resize-none`} />
      </Isian>
      <Isian label="Riwayat service">
        <textarea value={f.riwayatService} onChange={ubah('riwayatService')} rows={2} placeholder="Pernah service sebelumnya..." className={`${kelasInput} resize-none`} />
      </Isian>
    </LembarEdit>
  )
}

// ---------- Hasil Analisa (analisa fisik & mesin + yang disepakati) ----------
// Lama & biaya disepakati ikut di sini karena baru disepakati setelah analisa.
function PopupHasilAnalisa({ trx, onTutup }) {
  const [f, setF] = useState(() => {
    // Kalau kolom angka kosong tapi teks lamanya ada (data lama), baca dari
    // teks itu — supaya lama disepakati tidak ikut terhapus saat disimpan.
    const est = trx.estimasiPengerjaanAngka
      ? { angka: trx.estimasiPengerjaanAngka, satuan: trx.estimasiPengerjaanSatuan || 'hari' }
      : trx.estimasiPengerjaan ? pisahEstimasiPengerjaan(trx.estimasiPengerjaan)
      : { angka: '', satuan: trx.estimasiPengerjaanSatuan || 'hari' }
    return {
      hasilPengecekan: trx.hasilPengecekan || '',
      analisaMesin: trx.analisaMesin || '',
      estimasiPengerjaanAngka: est.angka,
      estimasiPengerjaanSatuan: est.satuan,
      estimasiBiayaMin: trx.estimasiBiayaMin || trx.estimasiBiaya || '',
      estimasiBiayaMax: trx.estimasiBiayaMax || '',
    }
  })
  const [menyimpan, jalankan] = useSimpan()
  const ubah = (k, kapital) => (e) => setF((x) => ({ ...x, [k]: kapital ? capitalizeFirst(e.target.value) : e.target.value }))
  const simpan = () => jalankan(async () => {
    const estimasiPengerjaan = f.estimasiPengerjaanAngka ? `${f.estimasiPengerjaanAngka} ${f.estimasiPengerjaanSatuan}` : ''
    const estimasiBiayaMin = Number(f.estimasiBiayaMin) || 0
    const estimasiBiayaMax = Number(f.estimasiBiayaMax) || 0
    await updateDoc(doc(db, 'transaksi', trx.id), {
      hasilPengecekan: f.hasilPengecekan,
      analisaMesin: f.analisaMesin,
      estimasiPengerjaan,
      estimasiPengerjaanAngka: f.estimasiPengerjaanAngka,
      estimasiPengerjaanSatuan: f.estimasiPengerjaanSatuan,
      estimasiBiaya: estimasiBiayaMin,
      estimasiBiayaMin,
      estimasiBiayaMax,
    })
    await segarkanRingkas(trx)
    onTutup()
  })
  return (
    <LembarEdit judul="Ubah Hasil Analisa" onTutup={onTutup} onSimpan={simpan} menyimpan={menyimpan}>
      <Isian label="Analisa fisik">
        <textarea value={f.hasilPengecekan} onChange={ubah('hasilPengecekan', true)} rows={2} placeholder="LCD masih hidup..." className={`${kelasInput} resize-none`} />
      </Isian>
      <Isian label="Analisa mesin">
        <textarea value={f.analisaMesin} onChange={ubah('analisaMesin', true)} rows={2} placeholder="Short di jalur VBAT..." className={`${kelasInput} resize-none`} />
      </Isian>
      <Isian label="Lama disepakati">
        <div className="flex gap-2">
          <input value={f.estimasiPengerjaanAngka} onChange={ubah('estimasiPengerjaanAngka')} placeholder="1-2" className={`${kelasDasar} w-24 shrink-0`} />
          <select value={f.estimasiPengerjaanSatuan} onChange={ubah('estimasiPengerjaanSatuan')} className={kelasInput}>
            {SATUAN_PENGERJAAN_LIST.map((s) => <option key={s} value={s}>{s}</option>)}
          </select>
        </div>
      </Isian>
      <Isian label="Biaya disepakati (Rp)">
        <div className="flex gap-2 items-center">
          <input value={formatAngka(f.estimasiBiayaMin)} inputMode="numeric" placeholder="200.000"
            onChange={(e) => setF((x) => ({ ...x, estimasiBiayaMin: parseAngka(e.target.value) }))} className={kelasInput} />
          <span className="text-gray-400 text-xs shrink-0">-</span>
          <input value={formatAngka(f.estimasiBiayaMax)} inputMode="numeric" placeholder="300.000"
            onChange={(e) => setF((x) => ({ ...x, estimasiBiayaMax: parseAngka(e.target.value) }))} className={kelasInput} />
        </div>
      </Isian>
    </LembarEdit>
  )
}

// ---------- Pekerjaan (tambah / ubah / hapus satu item) ----------
function PopupPekerjaan({ trx, pekerjaanLama, daftarKaryawan, onTutup, onBerubah }) {
  const karyawanAktif = daftarKaryawan.filter((k) => k.statusAktif)
  const [daftarKategori, setDaftarKategori] = useState(null)
  const [pilihSub, setPilihSub] = useState(false)
  const [f, setF] = useState(() => pekerjaanLama ? {
    teknisi: cocokkanTeknisi(pekerjaanLama.teknisi || '', karyawanAktif) || teknisiBawaan(daftarKaryawan),
    kategori: pekerjaanLama.kategori || '',
    subKategori: pekerjaanLama.subKategori || '',
    rincian: pekerjaanLama.rincian || '',
    garansi: pekerjaanLama.garansi || '',
    tanggalSelesai: pekerjaanLama.tanggalSelesai || '',
    modalTF: pekerjaanLama.modalTF?.toString() || '',
    tanggalTF: pekerjaanLama.tanggalTF || '',
    modalCash: pekerjaanLama.modalCash?.toString() || '',
    biayaDeal: pekerjaanLama.biayaDeal?.toString() || '',
    stok: (pekerjaanLama.stokDipakai || []).map((x) => ({ id: x.id, qty: x.qty })), cacat: [],
  } : {
    ...formPekerjaanKosong,
    teknisi: teknisiBawaan(daftarKaryawan),
  })
  // Sparepart hanya dari stok (satu pintu lewat O&S, lihat lib/stok.js). Modal TF /
  // cash tinggal untuk biaya mitra / jasa; di transaksi sebelum 2027 isinya
  // belanja sparepart langsung.
  const transaksiLama = (trx.tanggalMasuk || '') < '2027-01-01' && !!pekerjaanLama && (pekerjaanLama.modalTF > 0 || pekerjaanLama.modalCash > 0)
  const [adaMitra, setAdaMitra] = useState((pekerjaanLama?.modalTF || 0) + (pekerjaanLama?.modalCash || 0) > 0)
  const [daftarStok, setDaftarStok] = useState(null)
  // Klaim garansi: sparepart lama yang dilepas & diretur ke O&S (lib/klaim.js).
  const partLama = pekerjaanLama?.partLama || []
  const bekasLama = pekerjaanLama?.bekas || []
  const [dilepas, setDilepas] = useState(() => bekasLama.map((x) => x.kunci))
  const [menyimpan, jalankan] = useSimpan()

  // Stok toko ini yang masih ada, ditambah barang yang sudah dipakai pekerjaan ini
  // (bisa jadi stoknya sudah habis).
  useEffect(() => {
    let batal = false
    const dipakai = (pekerjaanLama?.stokDipakai || []).map((x) => x.id)
    getDocs(kueriStokAda(trx.kodeToko)).then(async (hasil) => {
      const ada = hasil.docs.map((d) => ({ id: d.id, ...d.data() }))
      const habis = await Promise.all(dipakai.filter((id) => !ada.some((b) => b.id === id)).map((id) => getDoc(doc(db, 'biayaOperasional', id))))
      if (!batal) setDaftarStok([...ada, ...habis.filter((d) => d.exists()).map((d) => ({ id: d.id, ...d.data() }))])
    }).catch(() => { if (!batal) setDaftarStok([]) })
    return () => { batal = true }
  }, [trx.kodeToko, pekerjaanLama])

  // Kategori eksekusi sesuai jenis unit — dibaca sekali saat popup dibuka.
  useEffect(() => {
    let batal = false
    getDocs(query(collection(db, 'kategoriEksekusi'), where('jenisUnit', '==', trx.jenisUnit || ''))).then((snap) => {
      if (batal) return
      const list = snap.docs.map((d) => ({ id: d.id, ...d.data() }))
      setDaftarKategori(list)
      setF((x) => x.kategori ? x : { ...x, kategori: [...new Set(list.map((k) => k.kategori))][0] || '' })
    }).catch(() => { if (!batal) setDaftarKategori([]) })
    return () => { batal = true }
  }, [trx.jenisUnit])

  const kategoriList = [...new Set((daftarKategori || []).map((k) => k.kategori))]
  if (f.kategori && !kategoriList.includes(f.kategori)) kategoriList.unshift(f.kategori)
  const subKategoriList = (daftarKategori || [])
    .filter((k) => k.kategori === f.kategori)
    .sort((a, b) => (a.subKategori || '').localeCompare(b.subKategori || '', 'id'))
  const teknisiList = [...karyawanAktif].sort((a, b) => labelTeknisi(a).localeCompare(labelTeknisi(b), 'id'))
  const modalTF = Number(parseAngka(f.modalTF || '0')) || 0
  const modalCash = Number(parseAngka(f.modalCash || '0')) || 0
  const biayaDeal = Number(parseAngka(f.biayaDeal || '0')) || 0
  const idPekerjaan = pekerjaanLama?.id
  const barisStok = f.stok.map((x) => {
    const b = daftarStok?.find((s) => s.id === x.id)
    const lama = pekerjaanLama?.stokDipakai?.find((s) => s.id === x.id)
    return {
      ...x, nama: b ? namaStok(b) : lama?.nama || 'Memuat…',
      maks: b ? sisaStok(b, idPekerjaan) - (f.cacat.find((c) => c.id === x.id)?.qty || 0) : x.qty, nilai: b ? nilaiAmbil(b, x.qty, idPekerjaan) : lama?.nilai || 0,
    }
  })
  const modalStok = barisStok.reduce((s, x) => s + x.nilai, 0)
  const bisaDipilih = (daftarStok || [])
    .filter((b) => sisaStok(b, idPekerjaan) - (f.cacat.find((c) => c.id === b.id)?.qty || 0) > 0 && !f.stok.some((x) => x.id === b.id))
    .sort((a, b) => namaStok(a).localeCompare(namaStok(b), 'id'))
  // Saran sesuai unit + sub kategori; hilang begitu barang yang cocok sudah dipilih.
  const cariSaran = (daftar) => saranStok({ merk: trx.merk, jenisUnit: trx.jenisUnit, subKategori: f.subKategori, rincian: f.rincian, daftar })
  const { saran, cari } = cariSaran(bisaDipilih)
  const sudahCocok = f.stok.length > 0 && cariSaran((daftarStok || []).filter((b) => f.stok.some((x) => x.id === b.id))).saran.length > 0
  const pakaiBarang = (id) => setF((x) => (x.stok.some((s) => s.id === id) ? x : { ...x, stok: [...x.stok, { id, qty: 1 }] }))
  const ubahStok = (id, qty) => setF((x) => ({ ...x, stok: qty > 0 ? x.stok.map((s) => (s.id === id ? { ...s, qty } : s)) : x.stok.filter((s) => s.id !== id) }))
  // Satu barang cacat: keluar dari pekerjaan, menunggu refund saat disimpan.
  const jadiCacat = (id) => setF((x) => {
    const n = x.cacat.find((c) => c.id === id)?.qty || 0
    return {
      ...x, cacat: [...x.cacat.filter((c) => c.id !== id), { id, qty: n + 1 }],
      stok: x.stok.flatMap((s) => (s.id !== id ? [s] : s.qty > 1 ? [{ ...s, qty: s.qty - 1 }] : [])),
    }
  })
  const margin = biayaDeal - modalTF - modalCash - modalStok + partLama.filter((x) => dilepas.includes(x.kunci)).reduce((s, x) => s + x.nilai, 0)
  const set = (k) => (e) => setF((x) => ({ ...x, [k]: e.target.value }))
  const setAngka = (k) => (e) => setF((x) => ({ ...x, [k]: parseAngka(e.target.value) }))

  const simpan = () => jalankan(async () => {
    const ok = await simpanPekerjaanHot({ trx, pekerjaanLama, form: f })
    if (!ok) { alert('Teknisi dan kategori wajib diisi.'); return }
    for (const x of bekasLama.filter((y) => !dilepas.includes(y.kunci))) await batalBekas({ idTrx: trx.id, pekerjaan: pekerjaanLama, bekas: x })
    for (const x of partLama.filter((y) => dilepas.includes(y.kunci) && !bekasLama.some((z) => z.kunci === y.kunci))) {
      await returBekas({ trx, pekerjaan: { ...pekerjaanLama, teknisi: f.teknisi, kategori: f.kategori }, part: x })
    }
    if (trx.klaimDari) catatRekap({ id: trx.id, trx })
    await segarkanRingkas(trx)
    onBerubah()
    onTutup()
  })
  const hapus = () => jalankan(async () => {
    if (!window.confirm('Hapus item pekerjaan ini?')) return
    await hapusPekerjaanHot({ trx, pekerjaan: pekerjaanLama })
    onBerubah()
    onTutup()
  })

  return (
    <LembarEdit judul={pekerjaanLama ? 'Ubah Pekerjaan' : 'Tambah Pekerjaan'} onTutup={onTutup} onSimpan={simpan}
      labelSimpan={pekerjaanLama ? 'Simpan' : 'Tambah'} menyimpan={menyimpan}
      bawahKiri={pekerjaanLama && (
        <button onClick={hapus} disabled={menyimpan} aria-label="Hapus pekerjaan"
          className="h-10 px-3 rounded-lg bg-red-50 text-red-600 text-sm font-medium">🗑 Hapus</button>
      )}>
      <Isian label="Teknisi">
        <select value={f.teknisi} onChange={set('teknisi')} className={kelasInput}>
          {f.teknisi && !karyawanAktif.some((k) => labelTeknisi(k) === f.teknisi) && (
            <option value={f.teknisi}>{f.teknisi} (tidak cocok data karyawan)</option>
          )}
          {!f.teknisi && <option value="">-- Pilih --</option>}
          {teknisiList.map((k) => <option key={k.id} value={labelTeknisi(k)}>{labelTeknisi(k)}</option>)}
        </select>
      </Isian>
      <Isian label="Kategori">
          <select value={f.kategori} onChange={(e) => setF((x) => ({ ...x, kategori: e.target.value, subKategori: '' }))} className={kelasInput}>
            {daftarKategori === null && <option value={f.kategori}>Memuat…</option>}
            {daftarKategori !== null && kategoriList.length === 0 && <option value="">-- Kosong --</option>}
            {kategoriList.map((k) => <option key={k} value={k}>{k}</option>)}
          </select>
        </Isian>
        <Isian label="Sub kategori" div>
          <button type="button" aria-label="Sub kategori" disabled={daftarKategori === null} onClick={() => setPilihSub(true)} className={`${kelasInput} flex items-center gap-2 text-left`}>
            <span className={`flex-1 min-w-0 break-words ${f.subKategori ? '' : 'text-gray-400'}`}>{f.subKategori || (daftarKategori === null ? 'Memuat…' : 'Pilih')}</span>
            <span aria-hidden="true" className="text-gray-400">›</span>
          </button>
          {pilihSub && <PilihSubKategori kategori={f.kategori} nilai={f.subKategori} onPilih={(v) => setF((x) => ({ ...x, subKategori: v }))} onTutup={() => setPilihSub(false)}
            daftar={[...new Set([...subKategoriList.map((k) => k.subKategori), f.subKategori].filter(Boolean))]} />}
        </Isian>
      <Isian label="Keterangan">
        <input value={f.rincian} onChange={set('rincian')} placeholder="LCD ORI, part baru, dll" className={kelasInput} />
      </Isian>
      <Isian label="Garansi">
          <select value={f.garansi} onChange={set('garansi')} className={kelasInput}>
            <option value="">Tidak ada</option>
            {GARANSI_LIST.map((g) => <option key={g} value={g}>{g}</option>)}
            {f.garansi && !GARANSI_LIST.includes(f.garansi) && <option value={f.garansi}>{f.garansi}</option>}
          </select>
        </Isian>
        <Isian label="Tgl selesai" catatan="(opsional)">
          <input type="date" value={f.tanggalSelesai} onChange={set('tanggalSelesai')} className={kelasInput} />
        </Isian>
        <Isian label="Sparepart" div atas>
          {barisStok.map((x) => (
            <div key={x.id} data-stok={x.id} className="mb-1.5 pl-3 pr-1.5 pt-1.5 pb-1 border border-gray-200 rounded-lg">
              <div className="flex items-center gap-1">
                <span className="flex-1 min-w-0">
                  <span className="line-clamp-2 break-words text-[14px] leading-snug text-gray-900">{x.nama}</span>
                  <span className="block text-[12px] text-gray-500 tabular-nums">{formatRp(x.nilai)}</span>
                </span>
                {(x.qty > 1 || x.maks > 1) && <button type="button" aria-label={`Kurangi ${x.nama}`} disabled={x.qty <= 1} onClick={() => ubahStok(x.id, x.qty - 1)} className="w-9 h-9 rounded-full text-lg text-gray-500 active:bg-gray-100 disabled:opacity-30">−</button>}
                <span aria-label="Jumlah dipakai" className="w-6 text-center text-[15px] font-semibold tabular-nums">{x.qty}</span>
                {(x.qty > 1 || x.maks > 1) && <button type="button" aria-label={`Tambah ${x.nama}`} disabled={x.qty >= x.maks} onClick={() => ubahStok(x.id, x.qty + 1)} className="w-9 h-9 rounded-full text-lg text-blue-600 active:bg-gray-100 disabled:opacity-30">+</button>}
              </div>
              <div className="mt-0.5 -ml-1.5 flex gap-1 text-[13px]">
                <button type="button" onClick={() => ubahStok(x.id, 0)} className="h-8 px-1.5 rounded text-blue-600 active:bg-gray-100">Batal pakai</button>
                <button type="button" onClick={() => jadiCacat(x.id)} className="h-8 px-1.5 rounded text-red-600 active:bg-gray-100">Cacat</button>
              </div>
            </div>
          ))}
          {f.cacat.map((c) => (
            <p key={c.id} data-cacat={c.id} className="mb-1.5 pl-3 pr-1.5 rounded-lg bg-red-50 flex items-center gap-2 text-[13px] text-red-700">
              <span className="flex-1 min-w-0 py-1.5 break-words">{daftarStok?.find((b) => b.id === c.id) ? namaStok(daftarStok.find((b) => b.id === c.id)) : 'Barang'} ×{c.qty} cacat, diretur ke O&S</span>
              <button type="button" onClick={() => setF((x) => ({ ...x, cacat: x.cacat.filter((y) => y.id !== c.id) }))} className="shrink-0 h-8 px-1.5 text-gray-600">Urungkan</button>
            </p>
          ))}
          {daftarStok !== null && !sudahCocok && saran.slice(0, 3).map((b) => (
            <button key={b.id} type="button" data-saran={b.id} aria-label={`Pakai ${namaStok(b)}`} onClick={() => pakaiBarang(b.id)}
              className="mb-1.5 w-full px-3 py-1.5 border border-blue-200 bg-blue-50 rounded-lg flex items-center gap-2 text-left active:bg-blue-100">
              <span className="flex-1 min-w-0">
                <span className="line-clamp-2 break-words text-[14px] leading-snug text-gray-900">{namaStok(b)}</span>
                <span className="block text-[12px] text-gray-500 tabular-nums">sisa {sisaStok(b, idPekerjaan)} · {formatRp(hargaStok(b))}</span>
              </span>
              <span className="shrink-0 text-[13px] font-semibold text-blue-600">Pakai</span>
            </button>
          ))}
          {daftarStok !== null && bisaDipilih.length > 0 && !sudahCocok && cari && saran.length === 0 && (
            <p data-saran-kosong className="mb-1.5 text-[12px] text-amber-700">{cari} belum ada di stok.</p>
          )}
          {daftarStok === null ? <p className="py-2 text-[13px] text-gray-400">Memuat stok…</p> : bisaDipilih.length > 0 ? (
            <select aria-label="Pilih barang stok" value="" onChange={(e) => { if (e.target.value) pakaiBarang(e.target.value) }} className={kelasInput}>
              <option value="">{f.stok.length ? '+ Tambah barang' : 'Pilih dari stok'}</option>
              {bisaDipilih.map((b) => <option key={b.id} value={b.id}>{namaStok(b)} · sisa {sisaStok(b, idPekerjaan)} · {formatRp(hargaStok(b))}</option>)}
            </select>
          ) : <p className="py-2 text-[13px] text-gray-400">{f.stok.length ? 'Tidak ada stok lain.' : `${cari ? `${cari} belum ada di stok` : 'Stok kosong'}. Catat dulu belanjanya di O&S, tab Stok.`}</p>}
        </Isian>
        {partLama.length > 0 && <Isian label="Sparepart lama" div atas>
          {partLama.map((x) => <PilihRetur key={x.kunci} part={x} dipilih={dilepas.includes(x.kunci)}
            onUbah={() => setDilepas((d) => (d.includes(x.kunci) ? d.filter((k) => k !== x.kunci) : [...d, x.kunci]))} />)}
          <p className="text-[12px] text-gray-500">Centang kalau dilepas dan diretur ke O&S. Kalau O&S menolak, harganya jadi biaya pekerjaan ini.</p>
        </Isian>}
        {adaMitra ? (<>
        <Isian label={transaksiLama ? 'Modal TF' : 'Mitra TF'}>
          <input value={formatAngka(f.modalTF)} onChange={setAngka('modalTF')} aria-label={transaksiLama ? 'Modal TF' : 'Biaya mitra TF'} inputMode="numeric" placeholder="0" className={kelasInput} />
        </Isian>
        <Isian label={transaksiLama ? 'Modal cash' : 'Mitra cash'}>
          <input value={formatAngka(f.modalCash)} onChange={setAngka('modalCash')} aria-label={transaksiLama ? 'Modal cash' : 'Biaya mitra cash'} inputMode="numeric" placeholder="0" className={kelasInput} />
        </Isian>
        </>) : (
          <button type="button" onClick={() => setAdaMitra(true)} className="self-start py-1 text-[13px] font-medium text-blue-600">+ Biaya mitra / jasa</button>
        )}
        <Isian label="Biaya deal">
          <input value={formatAngka(f.biayaDeal)} onChange={setAngka('biayaDeal')} inputMode="numeric" placeholder="0" className={kelasInput} />
        </Isian>
      {modalTF > 0 && (
        <div className="bg-blue-50 border border-blue-200 rounded-lg p-2.5">
          <Isian label="Tgl TF dari pusat">
            <input type="date" value={f.tanggalTF} onChange={set('tanggalTF')} className={kelasInput} />
          </Isian>
        </div>
      )}
      {(biayaDeal > 0 || !!trx.klaimDari) && (
        <div className={`rounded-lg px-3 py-2 text-sm flex justify-between items-center ${margin >= 0 ? 'bg-green-50' : 'bg-red-50'}`}>
          <span className="text-gray-500">Margin</span>
          <span className={`font-bold ${margin >= 0 ? 'text-green-600' : 'text-red-600'}`}>{formatRp(margin)}</span>
        </div>
      )}
    </LembarEdit>
  )
}

// ---------- Payment ----------
function PopupPembayaran({ trx, pekerjaan, onTutup }) {
  const [p, setP] = useState(() => migrasiPembayaran(trx))
  // Payment 2 & 3 baru tampil setelah ditekan "+ Tambah payment" (atau kalau sudah berisi).
  const [jumlahSlot, setJumlahSlot] = useState(() => {
    const terisi = p.slot.map((s, i) => ((Number(s.nominal) || 0) > 0 || s.via || s.tanggal ? i + 1 : 0))
    return Math.max(1, ...terisi)
  })
  // Diskon hanya tampil kalau ada (atau setelah ditekan "+ Tambah diskon").
  const [adaDiskon, setAdaDiskon] = useState(() => (Number(p.diskon) || 0) > 0 || !!(p.alasanDiskon || '').trim())
  const [menyimpan, jalankan] = useSimpan()
  const totalBiaya = pekerjaan.reduce((s, x) => s + (x.biayaDeal || 0), 0)
  const { totalBayar, biayaAkhir, sisaBayar, kelebihanBayar } = hitungPembayaran(p, totalBiaya)
  const ubahSlot = (i, k, v) => setP((x) => {
    const slot = [...x.slot]
    slot[i] = { ...slot[i], [k]: v }
    return { ...x, slot }
  })

  // Nominal terisi tapi cara bayar belum dipilih: tidak disimpan, isiannya ditandai.
  const [cekVia, setCekVia] = useState(false)
  const slotTanpaVia = cekVia ? pembayaranTanpaVia(p.slot) : -1
  const simpan = () => {
    if (pembayaranTanpaVia(p.slot) >= 0) { setCekVia(true); return }
    jalankan(async () => {
      await simpanPembayaranHot({ trx, pembayaran: p, totalBiaya })
      onTutup()
    })
  }

  const diskon = Number(p.diskon) || 0
  const lunas = sisaBayar <= 0 && kelebihanBayar <= 0
  // Isian rupiah: awalan "Rp" di dalam kotak.
  const isianRp = (nilai, ubah, label) => (
    <div className="relative min-w-0">
      <span className="absolute left-3 top-1/2 -translate-y-1/2 text-[14px] text-gray-400 pointer-events-none">Rp</span>
      <input value={formatAngka(nilai)} onChange={(e) => ubah(parseAngka(e.target.value))} aria-label={label}
        inputMode="numeric" placeholder="0" className={`${kelasInput} !pl-9`} />
    </div>
  )

  return (
    <LembarEdit judul="Ubah Payment" onTutup={onTutup} onSimpan={simpan} warnaSimpan="bg-green-600" menyimpan={menyimpan}>
      {/* Biaya: baris polos; rincian & kolom diskon hanya kalau ada diskon. */}
      <div className="flex flex-col gap-2">
        {adaDiskon && (
          <>
            <div className="flex justify-between gap-2 text-[13px] text-gray-500">
              <span>Total pekerjaan</span><span>{formatRp(totalBiaya)}</span>
            </div>
            <div className="grid grid-cols-[3.75rem_7rem_minmax(0,1fr)] items-center gap-2">
              <span className="text-[13px] text-gray-500">Diskon</span>
              {isianRp(p.diskon, (v) => setP((x) => ({ ...x, diskon: v })), 'Nominal diskon')}
              <input value={p.alasanDiskon} onChange={(e) => setP((x) => ({ ...x, alasanDiskon: e.target.value }))}
                placeholder="Alasan" aria-label="Alasan diskon" className={kelasInput} />
            </div>
          </>
        )}
        <div className={`flex items-baseline justify-between gap-2 ${adaDiskon ? 'border-t border-gray-100 pt-2' : ''}`}>
          <span className="text-[14px] font-semibold text-gray-900">Biaya akhir</span>
          <span className="text-[18px] font-bold text-gray-900">{formatRp(biayaAkhir)}</span>
        </div>
        {!adaDiskon && (
          <button type="button" onClick={() => setAdaDiskon(true)}
            className="self-start -mt-1.5 text-[13px] font-medium text-blue-600">+ Tambah diskon / voucher</button>
        )}
      </div>
      <div className="border-t border-gray-100 pt-3 flex flex-col gap-3">
        {p.slot.slice(0, jumlahSlot).map((s, i) => (
          <div key={i} className="flex flex-col gap-1.5">
            <span className="text-[11px] font-semibold uppercase tracking-wide text-gray-400">Payment {i + 1}</span>
            <div className="grid grid-cols-[minmax(0,1fr)_7.5rem] gap-2">
              {isianRp(s.nominal, (v) => ubahSlot(i, 'nominal', v), `Nominal payment ${i + 1}`)}
              <select value={s.via} onChange={(e) => ubahSlot(i, 'via', e.target.value)} aria-label={`Via payment ${i + 1}`}
                className={`${kelasInput} ${s.via ? '' : '!text-gray-400'} ${slotTanpaVia === i ? '!border-red-500' : ''}`}>
                <option value="">Via…</option>
                {VIA_BAYAR.map((v) => <option key={v} value={v}>{v}</option>)}
                {s.via && !VIA_BAYAR.includes(s.via) && <option value={s.via}>{s.via}</option>}
              </select>
            </div>
            {slotTanpaVia === i && <p role="alert" className="text-xs text-red-600">Pilih cara bayarnya dulu (Cash, QRIS, atau TF).</p>}
            <div className="relative min-w-0">
              <span className="absolute left-3 top-1/2 -translate-y-1/2 text-[14px] text-gray-400 pointer-events-none">Tgl</span>
              <input type="date" value={s.tanggal} onChange={(e) => ubahSlot(i, 'tanggal', e.target.value)}
                aria-label={`Tgl bayar payment ${i + 1}`} className={`${kelasInput} w-full !pl-10`} />
            </div>
          </div>
        ))}
        {jumlahSlot < p.slot.length && (
          <button type="button" onClick={() => setJumlahSlot((n) => Math.min(p.slot.length, n + 1))}
            className="self-start -mt-1 text-[13px] font-medium text-blue-600">
            + Tambah payment {jumlahSlot + 1}
          </button>
        )}
      </div>
      {/* Status pembayaran: satu baris polos, hanya teks status yang berwarna. */}
      <div className="shrink-0 border-t border-gray-100 pt-3 flex items-center justify-between gap-2 text-[14px]">
        <span className="text-gray-500">Dibayar <span className="font-semibold text-gray-900">{formatRp(totalBayar)}</span></span>
        <span className={`font-bold ${lunas ? 'text-green-600' : kelebihanBayar > 0 ? 'text-yellow-700' : 'text-red-500'}`}>
          {kelebihanBayar > 0 ? `Lebih ${formatRp(kelebihanBayar)}` : lunas ? '✓ LUNAS' : `Sisa ${formatRp(sisaBayar)}`}
        </span>
      </div>
      {kelebihanBayar > 0 && (
        <div className="bg-yellow-50 border border-yellow-300 rounded-lg p-3 flex flex-col gap-2">
          <div className="flex justify-between items-center text-xs">
            <span className="text-yellow-800 font-medium">Kembalian yang didonasikan</span>
            <span className="font-bold text-yellow-800">{formatRp(kelebihanBayar)}</span>
          </div>
          <label className="text-xs text-gray-600 flex items-start gap-1.5">
            <input type="checkbox" className="mt-0.5" checked={!!p.pakaiCatatanDefault}
              onChange={(e) => setP((x) => ({ ...x, pakaiCatatanDefault: e.target.checked, bonusAlasan: e.target.checked ? '' : x.bonusAlasan }))} />
            Pakai catatan default: &quot;{CATATAN_DONASI_DEFAULT}&quot;
          </label>
          {!p.pakaiCatatanDefault && (
            <input value={p.bonusAlasan || ''} onChange={(e) => setP((x) => ({ ...x, bonusAlasan: e.target.value }))}
              placeholder="Uang kembalian diikhlaskan" className={kelasInput} />
          )}
        </div>
      )}
    </LembarEdit>
  )
}

// ---------- Pengambilan ----------
function PopupPengambilan({ trx, pekerjaan, onTutup, onNotaSelesai }) {
  const [menyimpan, jalankan] = useSimpan()
  const bisaDiambil = ['Selesai (Blm Diambil)', 'Batal (Blm Diambil)'].includes(trx.status)
  const totalBiaya = pekerjaan.reduce((s, x) => s + (x.biayaDeal || 0), 0)
  const { totalBayar, biayaAkhir, sisaBayar } = hitungPembayaran(migrasiPembayaran(trx), totalBiaya)
  const klaimGratis = !!trx.klaimDari && totalBiaya === 0 // tidak ada yang dinotakan

  const simpan = () => jalankan(async () => {
    const statusBaru = trx.status === 'Batal (Blm Diambil)' ? 'Batal' : 'Selesai'
    const hasil = await ubahStatusHot({ trx, statusBaru })
    if (!hasil.ok) { alert(hasil.pesan); return }
    onTutup()
    // Selesai & diambil: nota langsung dibuat & siap dikirim ke pelanggan.
    if (statusBaru === 'Selesai' && !klaimGratis) onNotaSelesai?.(trx.id, hasil.lokasi)
  })

  if (!bisaDiambil) {
    return (
      <LembarEdit judul="Pengambilan" onTutup={onTutup}>
        <p className="text-sm text-gray-600 leading-relaxed">
          Unit belum bisa ditandai diambil. Ubah dulu status unit ke <b>Selesai (Blm Diambil)</b> atau{' '}
          <b>Batal (Blm Diambil)</b> lewat pensil di bagian <b>Unit</b>.
        </p>
        <button onClick={onTutup} className="h-11 rounded-lg bg-gray-100 text-gray-700 text-sm font-medium mb-1">Tutup</button>
      </LembarEdit>
    )
  }

  return (
    <LembarEdit judul="Tandai Sudah Diambil" onTutup={onTutup} onSimpan={simpan} labelSimpan="📦 Ya, sudah diambil"
      warnaSimpan="bg-green-600" menyimpan={menyimpan}>
      <div className="bg-gray-50 rounded-lg px-3 py-2 text-sm flex flex-col gap-1">
        <div className="flex justify-between"><span className="text-gray-500">Biaya akhir</span><span className="font-medium">{formatRp(biayaAkhir)}</span></div>
        <div className="flex justify-between"><span className="text-gray-500">Sudah dibayar</span><span className="font-medium">{formatRp(totalBayar)}</span></div>
        <div className="flex justify-between border-t border-gray-200 pt-1 font-bold">
          <span>Sisa</span>
          <span className={sisaBayar <= 0 ? 'text-green-600' : 'text-red-500'}>{sisaBayar <= 0 ? 'LUNAS' : formatRp(sisaBayar)}</span>
        </div>
      </div>
      {sisaBayar > 0 && (
        <p className="text-xs text-red-600 bg-red-50 rounded-lg px-3 py-2">
          Pembayaran belum lunas. Catat dulu pembayarannya lewat pensil di bagian Payment kalau pelanggan sudah membayar.
        </p>
      )}
      <p className="text-sm text-gray-600 leading-relaxed">
        Unit akan ditandai diambil <b>hari ini</b> dengan status akhir <b>{trx.status === 'Batal (Blm Diambil)' ? 'Batal' : 'Selesai'}</b>.
        Transaksi dipindah ke arsip, tercatat di Margin Toko, dan hilang dari daftar Transaksi Service.
        {trx.klaimDari && <> Garansinya tetap ikut transaksi awal.</>}
        {trx.status !== 'Batal (Blm Diambil)' && !klaimGratis && <> Setelah itu <b>nota langsung muncul</b>, siap dikirim ke pelanggan.</>}
      </p>
    </LembarEdit>
  )
}

// ---------- WA Nota Tinggal ----------
function PopupWA({ trx, onTutup }) {
  const { pesan, noHp } = buatPesanNotaTinggal(trx)
  const link = `https://wa.me/${noHp}?text=${encodeURIComponent(pesan)}`
  const [labelSalin, setLabelSalin] = useState('')
  const salin = async () => {
    try {
      await navigator.clipboard.writeText(link)
      setLabelSalin('Tersalin!')
      setTimeout(() => setLabelSalin(''), 1500)
    } catch {
      alert('Gagal menyalin link.')
    }
  }
  return (
    <LembarEdit judul={`Nota Tinggal · ${noHp || '-'}`} onTutup={onTutup}>
      <div className="bg-green-50 border border-green-200 rounded-lg p-3 text-[13px] whitespace-pre-wrap font-mono leading-relaxed break-words">
        {pesan}
      </div>
      <div className="flex gap-2 pb-1">
        <a href={link} target="_blank" rel="noopener noreferrer" onClick={onTutup}
          className="flex-1 h-11 rounded-lg bg-green-500 text-white text-sm font-semibold flex items-center justify-center">📤 Buka WhatsApp</a>
        <button onClick={salin} className="flex-1 h-11 rounded-lg bg-gray-100 text-gray-700 text-sm font-medium">🔗 {labelSalin || 'Salin link'}</button>
      </div>
    </LembarEdit>
  )
}

// ---------- Klaim garansi (lib/klaim.js) ----------
// Satu sparepart dengan centang "diretur".
function PilihRetur({ part, dipilih, onUbah }) {
  return (
    <button type="button" role="checkbox" aria-checked={dipilih} aria-label={`Retur ${part.nama}`} onClick={onUbah}
      className={`mb-1.5 w-full px-3 py-2 border rounded-lg flex items-center gap-2.5 text-left ${dipilih ? 'border-blue-500 bg-blue-50' : 'border-gray-200'}`}>
      <span aria-hidden="true" className={`shrink-0 w-5 h-5 rounded border flex items-center justify-center text-[12px] ${dipilih ? 'bg-blue-600 border-blue-600 text-white' : 'border-gray-300 text-transparent'}`}>✓</span>
      <span className="flex-1 min-w-0">
        <span className="block break-words text-[14px] leading-snug text-gray-900">{part.nama}{part.qty > 1 && ` ×${part.qty}`}</span>
        <span className="block text-[12px] text-gray-500 tabular-nums">{formatRp(part.nilai)}</span>
      </span>
    </button>
  )
}

function PopupKlaim({ trx, pekerjaan, onTutup, onDibuka }) {
  const [keluhan, setKeluhan] = useState('')
  const [pilih, setPilih] = useState(pekerjaan[0]?.id)
  const [menyimpan, jalankan] = useSimpan('Gagal membuka klaim')
  const habis = trx.garansiHinggaTanggal
  const masih = habis && habis >= tanggalWIB()
  const simpan = () => jalankan(async () => {
    if (!keluhan.trim()) { alert('Isi dulu keluhannya.'); return }
    onDibuka(await bukaKlaim({ id: trx.id, keluhan: keluhan.trim(), idPekerjaan: pilih }))
  })
  return (
    <LembarEdit judul="Klaim garansi" onTutup={onTutup} onSimpan={simpan} labelSimpan="Buka klaim" labelProses="Membuka…" menyimpan={menyimpan}>
      <p className={`text-[13px] ${masih ? 'text-gray-500' : 'text-amber-700'}`}>
        {masih ? `Garansi sampai ${habis.split('-').reverse().join('/')}.` : 'Garansinya sudah habis atau tidak ada. Lanjutkan hanya kalau memang mau ditanggung toko.'}
      </p>
      <Isian label="Keluhan" atas>
        <textarea value={keluhan} onChange={(e) => setKeluhan(capitalizeFirst(e.target.value))} rows={3} placeholder="LCD bergaris lagi" className={`${kelasInput} resize-none`} />
      </Isian>
      {pekerjaan.length > 1 && <Isian label="Pekerjaan yang diklaim" atas div>
        <div role="radiogroup" aria-label="Pekerjaan yang diklaim" className="flex flex-col gap-1.5">
          {pekerjaan.map((p) => (
            <button key={p.id} type="button" role="radio" aria-checked={pilih === p.id} onClick={() => setPilih(p.id)}
              className={`px-3 py-2 rounded-lg border text-left text-[14px] ${pilih === p.id ? 'border-blue-500 bg-blue-50 text-blue-700' : 'border-gray-200 text-gray-900'}`}>
              {p.subKategori || p.kategori || 'Pekerjaan'} <span className="text-[12px] text-gray-500">· {p.teknisi || '-'}</span>
            </button>
          ))}
        </div>
      </Isian>}
    </LembarEdit>
  )
}

function PopupRefund({ trx, onTutup }) {
  const [data, setData] = useState(null)
  const [via, setVia] = useState('')
  const [retur, setRetur] = useState([])
  const [menyimpan, jalankan] = useSimpan('Gagal mencatat refund')
  useEffect(() => {
    let batal = false
    siapkanRefund(trx).then((d) => { if (!batal) { setData(d); setRetur(d.part.map((x) => x.kunci)) } }).catch((e) => { if (!batal) setData({ gagal: e.message }) })
    return () => { batal = true }
  // Dibaca sekali saat popup dibuka.
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [trx.id])
  const terpakai = (data?.klaim || []).flatMap((p) => p.stokDipakai || [])
  const simpan = () => jalankan(async () => {
    if (!data || data.gagal) return
    if (!via) { alert('Pilih dulu uangnya dikembalikan lewat apa.'); return }
    if (terpakai.length && !confirm(`Masih ada sparepart pengganti yang tercatat dipakai: ${terpakai.map((x) => x.nama).join(', ')}.\n\nKalau tidak jadi dipasang, batalkan dulu di bagian Pekerjaan.\n\nTetap lanjut?`)) return
    if (!confirm(`Kembalikan ${formatRp(data.nominal)} ${via === 'Cash' ? 'cash dari Kas Susuk' : 'lewat transfer dari Pusat'}?\n\nGaransinya berakhir dan klaim ini selesai.`)) return
    const baru = await catatFullRefund({ trx, via, kunciRetur: retur })
    const hasil = await ubahStatusHot({ trx: baru, statusBaru: 'Selesai' })
    if (!hasil.ok) { alert(hasil.pesan); return }
    onTutup()
  })
  return (
    <LembarEdit judul="Full refund" onTutup={onTutup} onSimpan={simpan} labelSimpan="Kembalikan uang" warnaSimpan="bg-red-600" menyimpan={menyimpan}>
      <div className="min-h-[17rem] flex flex-col gap-3">
        {!data ? <p className="text-sm text-gray-400">Memuat…</p> : data.gagal ? <p className="text-sm text-red-600">{data.gagal}</p> : <>
          <div className="flex items-baseline justify-between"><span className="text-[14px] text-gray-500">Uang kembali</span><span className="text-[20px] font-bold tabular-nums">{formatRp(data.nominal)}</span></div>
          <div role="radiogroup" aria-label="Dikembalikan lewat" className="grid grid-cols-2 gap-2">
            {[['Cash', 'Cash', 'dari Kas Susuk'], ['TF', 'Transfer', 'dari Pusat']].map(([k, label, ket]) => (
              <button key={k} type="button" role="radio" aria-checked={via === k} onClick={() => setVia(k)}
                className={`py-1.5 rounded-lg border text-[14px] font-medium ${via === k ? 'border-blue-500 bg-blue-50 text-blue-700' : 'border-gray-300 text-gray-700'}`}>{label}<span className="block text-[12px] font-normal text-gray-500">{ket}</span></button>
            ))}
          </div>
          {data.part.length > 0 && <Isian label="Sparepart dilepas & diretur ke O&S" atas div>
            {data.part.map((x) => <PilihRetur key={x.kunci} part={x} dipilih={retur.includes(x.kunci)} onUbah={() => setRetur((d) => (d.includes(x.kunci) ? d.filter((k) => k !== x.kunci) : [...d, x.kunci]))} />)}
          </Isian>}
          <p className="text-[13px] text-gray-500">Mengurangi margin dan poin teknisi yang dulu mengerjakan, di bulan ini.</p>
        </>}
      </div>
    </LembarEdit>
  )
}

// ---------- Hapus transaksi (input dobel) ----------
function PopupHapus({ trx, sumber, onTutup, onTerhapus }) {
  const { user } = useAuth()
  const [menghapus, jalankan] = useSimpan('Gagal menghapus')
  const dibayar = (Number(trx.bayarCash) || 0) + (Number(trx.nominalTF) || 0)
  const hapus = () => jalankan(async () => {
    const { angkaBeres } = await hapusTransaksi({ id: trx.id, sumber, oleh: user?.nama || user?.username })
    onTerhapus(trx)
    if (!angkaBeres) alert('Transaksi sudah dihapus, tapi rekap keuangannya belum ikut berubah karena koneksi bermasalah. Beri tahu owner supaya angkanya dibetulkan.')
  })
  const baris = [['Pelanggan', trx.namaPelanggan || '-'], ['Unit', trx.merk || '-'], ['Kode service', trx.kodeService || trx.id], ['Status', trx.status || '-']]
  return (
    <LembarEdit judul="Hapus transaksi?" onTutup={onTutup} onSimpan={hapus} labelSimpan="Ya, hapus"
      labelProses="Menghapus…" warnaSimpan="bg-red-600" menyimpan={menghapus}>
      <div className="bg-gray-50 rounded-lg px-3 py-2.5 text-sm flex flex-col gap-1">
        {baris.map(([label, isi]) => (
          <div key={label} className="flex justify-between gap-3">
            <span className="shrink-0 text-gray-500">{label}</span>
            <span className="min-w-0 text-right font-medium break-words">{isi}</span>
          </div>
        ))}
      </div>
      {dibayar > 0 && (
        <p className="text-[13px] leading-relaxed text-red-700 bg-red-50 rounded-lg px-3 py-2">
          Pembayaran <b>{formatRp(dibayar)}</b> ikut dikeluarkan dari omset.
        </p>
      )}
      <p className="text-sm text-gray-600 leading-relaxed">Hapus hanya kalau transaksi ini tercatat dobel atau salah input.</p>
    </LembarEdit>
  )
}

// ---------- Pemilih popup ----------
// edit = { jenis: 'pemilik' | 'unit' | 'pekerjaan' | 'pembayaran' | 'pengambilan' | 'wa' | 'hapus', pekerjaanId? }
export default function EditBagianHp({ edit, trx, ringkasan, daftarKaryawan, onTutup, onPekerjaanBerubah, onNotaSelesai, sumber, onTerhapus, onKlaimDibuka }) {
  const pekerjaan = ringkasan?.pekerjaan || []
  if (edit.jenis === 'pemilik') return <PopupPemilik trx={trx} onTutup={onTutup} />
  if (edit.jenis === 'unit') return <PopupUnit trx={trx} pekerjaan={pekerjaan} onTutup={onTutup} />
  if (edit.jenis === 'keluhan') return <PopupKeluhan trx={trx} onTutup={onTutup} />
  if (edit.jenis === 'analisa') return <PopupHasilAnalisa trx={trx} onTutup={onTutup} />
  if (edit.jenis === 'pekerjaan') {
    const lama = edit.pekerjaanId ? pekerjaan.find((x) => x.id === edit.pekerjaanId) : null
    if (edit.pekerjaanId && !lama) return null
    return <PopupPekerjaan trx={trx} pekerjaanLama={lama} daftarKaryawan={daftarKaryawan}
      onTutup={onTutup} onBerubah={onPekerjaanBerubah} />
  }
  if (edit.jenis === 'pembayaran') return <PopupPembayaran trx={trx} pekerjaan={pekerjaan} onTutup={onTutup} />
  if (edit.jenis === 'pengambilan') return <PopupPengambilan trx={trx} pekerjaan={pekerjaan} onTutup={onTutup} onNotaSelesai={onNotaSelesai} />
  if (edit.jenis === 'hapus') return <PopupHapus trx={trx} sumber={sumber} onTutup={onTutup} onTerhapus={onTerhapus} />
  if (edit.jenis === 'klaim') return <PopupKlaim trx={trx} pekerjaan={pekerjaan} onTutup={onTutup} onDibuka={onKlaimDibuka} />
  if (edit.jenis === 'refund') return <PopupRefund trx={trx} onTutup={onTutup} />
  if (edit.jenis === 'wa') return <PopupWA trx={trx} onTutup={onTutup} />
  return null
}
