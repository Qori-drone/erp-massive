'use client'

import { useState, useEffect, useLayoutEffect, useRef, useCallback, Fragment, useSyncExternalStore } from 'react'
import { createPortal, flushSync } from 'react-dom'
import EditBagianHp from './_hp/EditBagianHp'
import { gabungCeritaRusak } from '@/lib/ceritaRusak'
import { nomorWA, adaNomorHp, rapikanNoHp } from '@/lib/nomorWA'
import PilihKelengkapan from '@/components/PilihKelengkapan'
import { tanggalWIB, tambahHariTanggal } from '@/lib/tanggal'
import { STATUS_NOTA_TINGGAL, bukaLagiDariWarmHot, ulangStatusHot } from '@/lib/aksiTransaksiHot'
import { hitungGaransiHinggaTanggal, sapuGaransiHabisKeWarm } from '@/lib/simpanArsip'
import { catatRekap, bucketRekap } from '@/lib/rekapBulanan'
import { db } from '@/lib/firebase'
import { dbWarm } from '@/lib/firebase-warm'
import NotaModal from '@/components/NotaModal'
import {
  collection,
  onSnapshot,
  doc,
  updateDoc,
  query,
  where,
  getDocs,
  setDoc,
  getDoc,
  getCountFromServer,
  limit,
} from 'firebase/firestore'
import { useAuth } from '@/lib/auth'
import { catatDeltaMargin } from '@/lib/keuanganHarian'

const SAPAAN_LIST = ['Kak', 'Mas', 'Mbak', 'Pak', 'Bu', 'Tuan', 'Nyonya']

// Data lama belum punya field `sapaan` terpisah — kata sapaannya kadang masih
// nempel di depan nama pelanggan (mis. "Pak Budi"). Kalau field sapaan kosong,
// deteksi dari kata pertama nama & pakai itu sebagai sapaan yang ditampilkan
// (walau jadinya sementara dobel "Pak Pak Budi" — nama pelanggan itu sendiri
// belum dibersihkan, itu migrasi data terpisah yang belum dilakukan di sini).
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

const jenisUnitList = [
  'HP Android', 'HP iPhone', 'Tablet',
  'Laptop Biasa', 'Laptop Flagship', 'Macbook', 'Komputer', 'Lain-lain'
]

// 'Selesai' & 'Batal' sengaja tidak dimasukkan di sini lagi — begitu garapan
// berstatus itu, datanya otomatis pindah ke Warm (lihat pindahKeWarm di
// halaman detail transaksi), jadi opsi filter itu di halaman Transaksi (Hot)
// ini sudah tidak relevan; riwayatnya dicek lewat Garansi Berjalan/Habis.
const statusList = [
  'Diterima', 'Masih Proses', 'Pending (Mitra)', 'Pending (User)',
  'Selesai (Blm Diambil)', 'Batal (Blm Diambil)', 'Klaim Garansi'
]

// Tampilan default halaman Transaksi: hanya garapan yang masih "hidup"
// (belum tuntas/diambil), dikelompokkan & dipisah garis sesuai urutan ini.
const KELOMPOK_AKTIF = [
  ['Diterima'],
  ['Masih Proses', 'Klaim Garansi'],
  ['Pending (Mitra)', 'Pending (User)'],
]
const STATUS_AKTIF_DEFAULT = KELOMPOK_AKTIF.flat()
// Judul tiap kelompok — ditampilkan di garis pemisah (tampilan HP).
const LABEL_KELOMPOK_AKTIF = ['Diterima', 'Masih Proses / Klaim Garansi', 'Pending (Mitra / User)']
const WARNA_KELOMPOK_AKTIF = ['#3b82f6', '#f59e0b', '#f97316']
// Label filter status versi HP, mis. 'Selesai (Blm Diambil)' -> 'Selesai blm diambil'.
const labelFilterHp = (s) => s.replace(' (Blm Diambil)', ' blm diambil')
// Pencarian arsip Garansi Habis: kueri "awalan" per kolom (Firestore tidak
// bisa mencari teks di tengah). Data lama ditulis dengan huruf besar/kecil
// beragam, jadi dicoba beberapa variasi: apa adanya, kecil semua, besar semua,
// huruf awal besar, dan Tiap Kata Besar.
const variasiHurufCari = (kata) => {
  const kecil = kata.toLowerCase()
  return [...new Set([
    kata, kecil, kata.toUpperCase(),
    kecil.charAt(0).toUpperCase() + kecil.slice(1),
    kecil.replace(/(^|\s)\S/g, (h) => h.toUpperCase()),
  ])]
}
const BATAS_PER_KUERI_ARSIP = 30
const kueriAwalan = (kolom, awal) => query(collection(dbWarm, 'transaksi'),
  where(kolom, '>=', awal), where(kolom, '<', `${awal}\uf8ff`), limit(BATAS_PER_KUERI_ARSIP))
// Urutan kartu HP: yang paling baru DIBUAT di atas. Data tidak menyimpan jam,
// jadi urutannya diambil dari kode service (TOKO-YYYYMMDD-NNN-…: tanggal dibuat
// + nomor urut hari itu); tanpa kode yang sesuai, pakai tanggal masuk.
const kunciDibuat = (t) => {
  const m = /-(\d{8})-(\d{3,})/.exec(t.kodeService || t.id || '')
  return m ? `${m[1]}-${m[2].padStart(4, '0')}` : `${(t.tanggalMasuk || '').replace(/-/g, '')}-0000`
}
const urutTerbaruDibuat = (list) => [...list].sort((a, b) => kunciDibuat(b).localeCompare(kunciDibuat(a)))
// Sisa hari garansi dari hari ini (WIB) sampai tanggal 'YYYY-MM-DD' (0 = habis hari ini).
const sisaHariGaransi = (tgl) =>
  Math.round((Date.parse(`${tgl}T00:00:00Z`) - Date.parse(`${tanggalWIB()}T00:00:00Z`)) / 86400000)
// HP: Selesai/Batal blm diambil ikut tampil di mode Aktif sebagai tombol kelompok.
const STATUS_BLM_DIAMBIL = ['Selesai (Blm Diambil)', 'Batal (Blm Diambil)']
const STATUS_AKTIF_HP = [...STATUS_AKTIF_DEFAULT, ...STATUS_BLM_DIAMBIL]
// Judul kelompok HP untuk sebuah status (dipakai di pemberitahuan "pindah ke …").
const judulKelompokHp = (s) =>
  ['Diterima', 'Masih Proses', 'Klaim Garansi'].includes(s) ? 'Masih Proses'
    : s === 'Pending (User)' ? 'Pending User'
    : s === 'Pending (Mitra)' ? 'Pending Mitra'
    : labelFilterHp(s || '')
// Lebar layar HP (sama dengan breakpoint md Tailwind), dibaca reaktif.
const MQ_HP = '(max-width: 767px)'
const langgananLebarHp = (cb) => {
  const m = window.matchMedia(MQ_HP)
  m.addEventListener('change', cb)
  return () => m.removeEventListener('change', cb)
}
const cekLebarHp = () => window.matchMedia(MQ_HP).matches

// Status arsip ini datanya bisa banyak sekali menumpuk dari bulan ke bulan,
// jadi wajib pilih bulan & tahun dulu supaya tidak berat/kebanjiran data.
const STATUS_BUTUH_BULAN_TAHUN = ['Selesai', 'Batal']
const BULAN_LIST = [
  'Januari', 'Februari', 'Maret', 'April', 'Mei', 'Juni',
  'Juli', 'Agustus', 'September', 'Oktober', 'November', 'Desember',
]

const statusColor = {
  'Diterima': 'bg-blue-100 text-blue-700',
  'Masih Proses': 'bg-yellow-100 text-yellow-700',
  'Pending (Mitra)': 'bg-orange-100 text-orange-700',
  'Pending (User)': 'bg-purple-100 text-purple-700',
  'Selesai (Blm Diambil)': 'bg-green-100 text-green-700',
  'Batal (Blm Diambil)': 'bg-red-100 text-red-600',
  'Selesai': 'bg-green-200 text-green-800',
  'Batal': 'bg-red-200 text-red-800',
  'Klaim Garansi': 'bg-purple-200 text-purple-800',
}

const approvalColor = {
  'Approved': 'bg-green-100 text-green-700',
  'Rejected': 'bg-red-100 text-red-700',
  'Menunggu Approval': 'bg-yellow-100 text-yellow-700',
}

const formatRp = (n) => 'Rp ' + (n || 0).toLocaleString('id-ID')
// Tampilkan estimasi biaya sebagai rentang kalau min & max beda, kalau tidak
// (atau data lama yang cuma punya 1 nilai) tampilkan sebagai angka tunggal.
const formatEstimasiBiaya = (trx) => {
  const min = trx.estimasiBiayaMin || trx.estimasiBiaya || 0
  const max = trx.estimasiBiayaMax || 0
  if (!min && !max) return null
  if (max && max !== min) return `${formatRp(min)} - ${formatRp(max)}`
  return formatRp(min || max)
}
// ===== Helper kartu transaksi versi HP =====
const NAMA_BULAN_SINGKAT = ['Jan', 'Feb', 'Mar', 'Apr', 'Mei', 'Jun', 'Jul', 'Agu', 'Sep', 'Okt', 'Nov', 'Des']
// '2026-12-04' -> '4 Des 2026'
const tglIndo = (s) => {
  const m = (s || '').match(/^(\d{4})-(\d{2})-(\d{2})/)
  if (!m) return s || '-'
  return `${Number(m[3])} ${NAMA_BULAN_SINGKAT[Number(m[2]) - 1] || m[2]} ${m[1]}`
}
// Teks garansi ("1 Minggu", "3 Bulan", ...) -> jumlah hari (sama dengan halaman detail).
const parseGaransiHariHp = (garansi) => {
  const m = (garansi || '').trim().toLowerCase().match(/^(\d+)\s*(hari|minggu|bulan|tahun)/)
  if (!m) return null
  const n = Number(m[1])
  return { hari: n, minggu: n * 7, bulan: n * 30, tahun: n * 365 }[m[2]] ?? null
}
// Garansi terlama di antara semua pekerjaan: { hari, label } atau null.
const garansiTerlama = (pekerjaan) => {
  let terbaik = null
  for (const p of pekerjaan || []) {
    const hari = parseGaransiHariHp(p.garansi)
    if (hari !== null && (!terbaik || hari > terbaik.hari)) terbaik = { hari, label: p.garansi }
  }
  return terbaik
}
// 'YYYY-MM-DD' + n hari -> 'YYYY-MM-DD' (hitungan kalender, lihat src/lib/tanggal.js)
const tambahHari = (s, n) => tambahHariTanggal(s, n)
// Daftar pembayaran sebuah transaksi (skema baru pembayaranSlot, atau data lama).
const daftarPembayaran = (trx) => {
  if (Array.isArray(trx.pembayaranSlot) && trx.pembayaranSlot.length > 0) {
    return trx.pembayaranSlot.filter((s) => Number(s.nominal) > 0)
      .map((s) => ({ nominal: Number(s.nominal), via: s.via || '-', tanggal: s.tanggal || '' }))
  }
  const hasil = []
  if (trx.bayarCash > 0) hasil.push({ nominal: trx.bayarCash, via: 'Cash', tanggal: trx.tanggalBayar || '' })
  if (trx.nominalTF > 0) hasil.push({ nominal: trx.nominalTF, via: trx.bayarVia || 'Transfer', tanggal: trx.tanggalBayar || '' })
  return hasil
}
const warnaLamaHari = (hari) => hari >= 7 ? 'bg-red-100 text-red-700' : hari >= 3 ? 'bg-yellow-100 text-yellow-700' : 'bg-gray-100 text-gray-500'

// Baris "label : isi" di rincian kartu HP.
function BarisHp({ label, children }) {
  if (children === null || children === undefined || children === '' || children === false) return null
  return (
    <div className="grid grid-cols-[104px_1fr] gap-x-2 text-xs leading-snug">
      <span className="text-gray-400">{label}</span>
      <span className="text-gray-700 break-words">{children}</span>
    </div>
  )
}
// Satu bagian di rincian kartu HP (judul kecil + isinya). `aksi` = tombol
// kecil di kanan judul (pensil / tambah) — hanya tampil di pop up rincian.
function BagianHp({ judul, aksi, children }) {
  return (
    <div className="border-t border-gray-200 pt-2 first:border-t-0 first:pt-0 flex flex-col gap-1">
      <div className="flex items-center justify-between gap-2 min-h-[20px]">
        <div className="text-[11px] font-bold uppercase tracking-wide text-blue-600">{judul}</div>
        {aksi}
      </div>
      {children}
    </div>
  )
}

function TombolIkonHp({ jenis, label, onClick, kecil }) {
  return (
    <button type="button" onClick={onClick} aria-label={label} title={label}
      className={`${kecil ? 'w-7 h-7 -my-1' : 'w-9 h-9 -my-2'} -mr-1.5 shrink-0 flex items-center justify-center rounded-full text-blue-600 active:bg-blue-50`}>
      <svg viewBox="0 0 20 20" fill="none" stroke="currentColor" strokeWidth="1.8" className={kecil ? 'w-3.5 h-3.5' : 'w-4 h-4'} aria-hidden="true">
        {jenis === 'tambah'
          ? <path d="M10 4v12M4 10h12" strokeLinecap="round" />
          : <path d="M13.5 3.5l3 3L7 16H4v-3l9.5-9.5zM11.5 5.5l3 3" strokeLinecap="round" strokeLinejoin="round" />}
      </svg>
    </button>
  )
}

// Isi kartu transaksi khusus HP — ringkasan (tertutup) atau rincian (setelah
// kartu diketuk). Susunan bagian: Transaksi, Pemilik, Unit, Pekerjaan,
// Payment, Pengambilan.
function IsiKartuHp({ trx, ringkasan, isExpand, onEditBagian, ringkas = false }) {
  const pensil = (jenis, label) => onEditBagian && (
    <TombolIkonHp jenis="pensil" label={label} onClick={() => onEditBagian(jenis)} />
  )
  const hari = hariSejakMasuk(trx.tanggalMasuk)
  const nama = namaDenganSapaan(trx.sapaan, trx.namaPelanggan)
  const alamat = [trx.alamat, trx.kecamatan, trx.kabupaten].filter(Boolean).join(', ')
  const pekerjaan = ringkasan?.pekerjaan || []
  const pembayaran = daftarPembayaran(trx)
  const totalBayar = pembayaran.reduce((s, p) => s + p.nominal, 0)
  const sudahDiambil = !!trx.tanggalDiambil
  const garansi = garansiTerlama(pekerjaan)
  // Sudah diambil & masih garansi (mode "Sudah Diambil" di HP): pojok kanan
  // kartu menampilkan sisa garansi, bukan lama di toko.
  const sisaGaransi = ['Selesai', 'Batal'].includes(trx.status) && trx.garansiHinggaTanggal
    ? sisaHariGaransi(trx.garansiHinggaTanggal) : null
  const pillStatus = (
    <span className={`shrink-0 text-xs px-1.5 py-0.5 rounded-full font-medium ${statusColor[trx.status] || 'bg-gray-100 text-gray-600'}`}>
      {trx.status}
    </span>
  )
  const badgeHari = hari !== null && (
    <span className={`text-xs px-1.5 py-0.5 rounded-full font-medium ${warnaLamaHari(hari)}`}>⏳ {formatLamaHari(hari)}</span>
  )

  // ---------- RINGKASAN (kartu tertutup) ----------
  if (!isExpand) {
    return (
      <div className="md:hidden px-4 py-3 flex flex-col gap-2">
        {/* Pemilik (nama) + Transaksi (lama sejak masuk, di pojok kanan) */}
        <div>
          <div className="flex items-center justify-between gap-2">
            <div className="min-w-0 text-[15px] font-semibold text-gray-800">{nama}</div>
            {sisaGaransi !== null ? (
              <span className={`shrink-0 whitespace-nowrap text-xs px-1.5 py-0.5 rounded-full font-medium ${
                sisaGaransi <= 3 ? 'bg-amber-100 text-amber-700' : 'bg-green-100 text-green-700'}`}>
                🛡️ {sisaGaransi <= 0 ? 'Habis hari ini' : `${sisaGaransi} hari lagi`}
              </span>
            ) : hari !== null && (
              <span title={formatLamaHari(hari)}
                className={`shrink-0 whitespace-nowrap text-xs px-1.5 py-0.5 rounded-full font-medium ${warnaLamaHari(hari)}`}>
                ⏳ {formatLamaHariSingkat(hari)}
              </span>
            )}
          </div>
          {alamat && <div className="text-xs text-gray-500 mt-0.5">📍 {alamat}</div>}
        </div>
        {/* Unit */}
        <div className="border-t border-gray-200 pt-2">
          <div className="flex items-start justify-between gap-2">
            <span className="text-sm font-semibold text-gray-800">{trx.merk || '-'}</span>
            {pillStatus}
          </div>
          {trx.kerusakan && <div className={`text-xs text-gray-600 mt-0.5 ${ringkas ? 'line-clamp-1' : 'line-clamp-2'}`}>{trx.kerusakan}</div>}
        </div>
        {/* Pekerjaan & payment: dilipat (tinggi 0) di kartu slot
            yang tidak sedang fokus. Animasi buka/tutupnya diatur SlotHp lewat
            style.height. -mt-2 menetralkan gap flex saat terlipat. */}
        <div data-lipat="" aria-hidden={ringkas || undefined}
          className={`-mt-2 overflow-hidden ${ringkas ? 'h-0' : ''}`}>
        <div>
        {/* Pekerjaan (kelengkapan tidak ditampilkan di kartu — ada di rincian) */}
        <div className="mt-2 border-t border-gray-200 pt-2 text-xs flex flex-col gap-0.5">
          {!ringkasan ? (
            <span className="text-gray-400">Memuat pekerjaan…</span>
          ) : pekerjaan.length === 0 ? (
            <span className="text-gray-400">Belum ada pekerjaan</span>
          ) : (
            <>
              {pekerjaan.map((p) => (
                <div key={p.id} className="flex justify-between gap-2">
                  <span className="text-gray-700 truncate">• {p.subKategori || p.kategori || 'Pekerjaan'}</span>
                  {Number(p.biayaDeal) > 0
                    ? <span className="text-gray-700 shrink-0">{formatRp(p.biayaDeal)}</span>
                    : <span className="text-gray-400 shrink-0">–</span>}
                </div>
              ))}
              {pekerjaan.length > 1 && (
                <div className="flex justify-between gap-2 font-semibold text-gray-900 border-t border-dashed border-gray-300 pt-1 mt-0.5">
                  <span>Total biaya</span>
                  {Number(ringkasan.totalBiaya) > 0
                    ? <span>{formatRp(ringkasan.totalBiaya)}</span>
                    : <span className="text-gray-400 font-normal">–</span>}
                </div>
              )}
            </>
          )}
        </div>
        {/* Payment + Pengambilan */}
        <div className="mt-2 border-t border-gray-200 pt-2 flex justify-between items-center gap-2 text-xs">
          <span className="text-gray-600">💰 Dibayar {totalBayar > 0
            ? <b className="text-gray-900">{formatRp(totalBayar)}</b>
            : <span className="text-gray-400">–</span>}</span>
          <span className={sudahDiambil ? 'text-green-700 font-medium' : 'text-gray-500'}>
            {sudahDiambil ? `✅ Diambil ${tglIndo(trx.tanggalDiambil)}` : '📦 Belum diambil'}
          </span>
        </div>
        </div>
        </div>
      </div>
    )
  }

  // ---------- RINCIAN (kartu diketuk) ----------
  return (
    <div className="md:hidden px-4 py-3 flex flex-col gap-2">
      <BagianHp judul="Transaksi">
        <BarisHp label="Lama">{badgeHari || '-'}</BarisHp>
        <BarisHp label="Tgl masuk">{tglIndo(trx.tanggalMasuk)}</BarisHp>
        <BarisHp label="Kode service">{trx.kodeService || '-'}</BarisHp>
        <BarisHp label="PIC">{trx.karyawan || '-'}</BarisHp>
      </BagianHp>
      <BagianHp judul="Pemilik" aksi={pensil('pemilik', 'Ubah pemilik')}>
        <BarisHp label="Nama"><b className="text-gray-900">{nama}</b></BarisHp>
        <BarisHp label="Alamat">{alamat || '-'}</BarisHp>
        <BarisHp label="No HP">{adaNomorHp(trx.noHp) ? <a href={`tel:${trx.noHp}`} className="text-blue-600">{trx.noHp}</a> : (trx.noHp || '-')}</BarisHp>
      </BagianHp>
      <BagianHp judul="Unit" aksi={pensil('unit', 'Ubah unit & status')}>
        <BarisHp label="Merk / tipe"><b className="text-gray-900">{trx.merk || '-'}</b></BarisHp>
        <BarisHp label="Jenis unit">{trx.jenisUnit || '-'}</BarisHp>
        <BarisHp label="Kelengkapan">{trx.kelengkapan || '-'}</BarisHp>
        <BarisHp label="Status unit">{pillStatus}</BarisHp>
      </BagianHp>
      <BagianHp judul="Keluhan" aksi={pensil('keluhan', 'Ubah keluhan')}>
        <BarisHp label="Cerita sebelum rusak">{gabungCeritaRusak(trx) || '-'}</BarisHp>
        <BarisHp label="Riwayat service">{trx.riwayatService || '-'}</BarisHp>
      </BagianHp>
      <BagianHp judul="Hasil Analisa" aksi={pensil('analisa', 'Ubah hasil analisa')}>
        <BarisHp label="Analisa fisik">{trx.hasilPengecekan || '-'}</BarisHp>
        <BarisHp label="Analisa mesin">{trx.analisaMesin || '-'}</BarisHp>
        <BarisHp label="Lama disepakati">{trx.estimasiPengerjaan || '-'}</BarisHp>
        <BarisHp label="Biaya disepakati">{formatEstimasiBiaya(trx) || '-'}</BarisHp>
      </BagianHp>
      <BagianHp judul={`Pekerjaan${pekerjaan.length ? ` (${pekerjaan.length})` : ''}`}
        aksi={onEditBagian && ringkasan && (
          <TombolIkonHp jenis="tambah" label="Tambah pekerjaan" onClick={() => onEditBagian('pekerjaan')} />
        )}>
        {!ringkasan ? (
          <span className="text-xs text-gray-400">Memuat pekerjaan…</span>
        ) : pekerjaan.length === 0 ? (
          <span className="text-xs text-gray-400">Belum ada pekerjaan</span>
        ) : (
          <>
            {pekerjaan.map((p, i) => (
              <div key={p.id} className="bg-gray-50 rounded-md px-2.5 py-2 flex flex-col gap-0.5">
                <div className="flex justify-between items-center gap-2 text-xs font-semibold text-gray-900">
                  <span>{i + 1}. {p.subKategori || p.kategori || 'Pekerjaan'}</span>
                  <span className="shrink-0 flex items-center gap-1">
                    {formatRp(p.biayaDeal)}
                    {onEditBagian && (
                      <TombolIkonHp kecil jenis="pensil" label={`Ubah pekerjaan ${i + 1}`} onClick={() => onEditBagian('pekerjaan', p)} />
                    )}
                  </span>
                </div>
                <BarisHp label="Tgl selesai">{p.tanggalSelesai ? tglIndo(p.tanggalSelesai) : 'Belum selesai'}</BarisHp>
                <BarisHp label="Garansi">{p.garansi || '-'}</BarisHp>
                <BarisHp label="Teknisi">{p.teknisi || '-'}</BarisHp>
                <BarisHp label="Modal cash">{formatRp(p.modalCash)}</BarisHp>
                <BarisHp label="Modal TF">{formatRp(p.modalTF)}</BarisHp>
              </div>
            ))}
            <div className="flex justify-between text-xs font-semibold text-gray-900 pt-0.5">
              <span>Total biaya</span><span>{formatRp(ringkasan.totalBiaya)}</span>
            </div>
          </>
        )}
      </BagianHp>
      <BagianHp judul="Payment" aksi={pensil('pembayaran', 'Ubah payment')}>
        <div className="flex justify-between text-xs font-semibold text-gray-900">
          <span>Total payment</span><span>{formatRp(totalBayar)}</span>
        </div>
        {pembayaran.length === 0 ? (
          <span className="text-xs text-gray-400">Belum ada pembayaran</span>
        ) : pembayaran.map((p, i) => (
          <BarisHp key={i} label={`Payment ${i + 1}`}>
            {formatRp(p.nominal)} · {p.via}{p.tanggal ? ` · ${tglIndo(p.tanggal)}` : ''}
          </BarisHp>
        ))}
      </BagianHp>
      <BagianHp judul="Pengambilan" aksi={pensil('pengambilan', 'Tandai diambil')}>
        <BarisHp label="Status">
          {sudahDiambil
            ? <span className="text-green-700 font-medium">✅ Sudah diambil · {tglIndo(trx.tanggalDiambil)}</span>
            : '📦 Belum diambil'}
        </BarisHp>
        <BarisHp label="Garansi habis">
          {!garansi ? 'Tidak ada garansi'
            : sudahDiambil ? `${tglIndo(tambahHari(trx.tanggalDiambil, garansi.hari))} (garansi ${garansi.label})`
            : `Belum berjalan — garansi terlama ${garansi.label}, dihitung sejak diambil`}
        </BarisHp>
      </BagianHp>
      {onEditBagian && STATUS_NOTA_TINGGAL.includes(trx.status) && (
        <button type="button" onClick={() => onEditBagian('wa')}
          className="border-t border-gray-200 pt-2 text-left">
          <span className="flex items-center justify-center gap-1.5 h-10 rounded-lg bg-green-50 text-green-700 text-sm font-medium">
            📋 Kirim Nota Tinggal via WA
          </span>
        </button>
      )}
    </div>
  )
}

const formatAngka = (nilai) => {
  if (!nilai && nilai !== 0) return ''
  return Number(nilai.toString().replace(/\D/g, '')).toLocaleString('id-ID')
}
const parseAngka = (nilai) => nilai.toString().replace(/\./g, '').replace(/\D/g, '')

// Tanggal "hari ini" menurut WIB (YYYY-MM-DD), apa pun zona waktu perangkat —
// lihat src/lib/tanggal.js.
const tanggalLokal = (date = new Date()) => tanggalWIB(date)

// Status yang dianggap "sudah tuntas" — di luar ini garapan masih dianggap
// aktif/menggantung dan perlu diingatkan lama sejak masuknya.
const STATUS_SELESAI = ['Selesai', 'Batal']

const hariSejakMasuk = (tanggalMasuk) => {
  if (!tanggalMasuk) return null
  const msMasuk = new Date(tanggalMasuk + 'T00:00:00').getTime()
  const msIni = new Date(tanggalLokal() + 'T00:00:00').getTime()
  if (isNaN(msMasuk)) return null
  return Math.round((msIni - msMasuk) / (1000 * 60 * 60 * 24))
}

// Ubah total hari jadi "X tahun Y bulan Z hari" (bagian yang 0 tidak ditampilkan)
// supaya tidak sekadar angka mentah untuk garapan yang sudah lama menggantung.
const formatLamaHari = (totalHari) => {
  if (totalHari <= 0) return 'Baru masuk hari ini'
  const tahun = Math.floor(totalHari / 365)
  const sisaSetelahTahun = totalHari % 365
  const bulan = Math.floor(sisaSetelahTahun / 30)
  const hari = sisaSetelahTahun % 30
  const bagian = []
  if (tahun > 0) bagian.push(`${tahun} tahun`)
  if (bulan > 0) bagian.push(`${bulan} bulan`)
  if (hari > 0 || bagian.length === 0) bagian.push(`${hari} hari`)
  return `Sudah ${bagian.join(' ')} sejak masuk`
}
// Versi singkat untuk ringkasan kartu HP: "16 hari", "1 bulan 3 hari", "Hari ini".
// ---------- HP: tampilan kartu model "mesin slot" ----------
// Satu kartu fokus di tengah; satu kartu sebelum & sesudahnya tampil digelapkan,
// sisanya disembunyikan. Gulir pakai scroll-snap: swipe pelan berpindah satu
// kartu, swipe cepat bisa meluncur jauh. Ada tombol kategori berjejer di atas — tombol yang aktif menyaring kartu, jadi hanya
// kartu dari kategori itu yang tampil.

const GAYA_AWAL_KARTU_SLOT = { opacity: 0 }
// Jarak minimum (px) kartu fokus dari atas area gulir — dipakai kalau kartunya
// terlalu tinggi sehingga kartu sebelumnya tidak muat ditampilkan utuh.
const PEEK_SLOT = 40
// Sisa jarak (px) di atas kartu sebelumnya, supaya bayangan kartu yang lebih
// atas lagi tidak ikut mengintip.
const JARAK_ATAS_SLOT = 4
// Lama animasi kartu membuka/menutup (ms).
const DURASI_LIPAT_SLOT = 240
// Jarak kartu fokus dari atas area gulir: kartu fokus dinaikkan sampai tepat
// di bawah kartu sebelumnya, jadi kartu sebelumnya tampil UTUH di paling atas
// dan kartu yang lebih atas lagi tidak terlihat sama sekali (tidak ada kartu
// terpotong yang tidak jelas punya siapa). Kalau kartu fokus terlalu tinggi
// untuk itu, kartu fokus tetap diutamakan tampil utuh (minimal PEEK_SLOT).
const jarakFokusSlot = (el, k) => {
  let sebelum = k.previousElementSibling
  while (sebelum && !sebelum.hasAttribute('data-slot-id')) sebelum = sebelum.previousElementSibling
  if (!sebelum) return Math.min(k.offsetTop, 8)
  const ruang = el.clientHeight - k.offsetHeight
  return Math.max(0, Math.min(sebelum.offsetHeight + JARAK_ATAS_SLOT, Math.max(PEEK_SLOT, ruang)))
}
const GAYA_AWAL_REDUP_SLOT = { opacity: 0.55 }


// Berapa kali daftar kartu disusun berulang supaya terasa berputar tanpa ujung.
// Daftar pendek diulang lebih banyak supaya swipe cepat pun tidak mentok.
const jumlahSalinanSlot = (n) => (n < 2 ? 1 : n >= 10 ? 3 : 2 * Math.ceil(10 / n) + 1)

// HP: baris tombol kategori di atas kartu — Proses, Pending, Blm diambil, lalu
// (setelah garis pemisah) Garansi Berjalan & Garansi Habis. Baris bisa digeser
// ke samping: tombol utama memenuhi lebar layar, sisanya di kanan (ada tanda ›).
// jumlah null = tanpa angka.
function BarisTombolGeserHp({ tombol, pilih, onPilih, jumlahUtama }) {
  const ref = useRef(null)
  const [bisaKanan, setBisaKanan] = useState(false)
  const cekUjung = () => {
    const el = ref.current
    if (el) setBisaKanan(el.scrollLeft + el.clientWidth < el.scrollWidth - 2)
  }
  // Tombol terpilih selalu digeser supaya terlihat.
  useLayoutEffect(() => {
    const el = ref.current
    const b = el?.querySelector(`[data-idx="${pilih}"]`)
    if (b) {
      const kiri = b.offsetLeft - 12
      const kanan = b.offsetLeft + b.offsetWidth + 12 - el.clientWidth
      if (el.scrollLeft > kiri) el.scrollLeft = Math.max(0, kiri)
      else if (el.scrollLeft < kanan) el.scrollLeft = kanan
    }
    cekUjung()
  }, [pilih, tombol.length])
  return (
    <div className="relative shrink-0">
      <div ref={ref} onScroll={cekUjung} className="flex gap-1 px-3 pt-2.5 pb-1 overflow-x-auto overscroll-x-contain no-scrollbar">
        {tombol.map((t, gi) => {
          const aktif = pilih === gi
          return (
            <Fragment key={gi}>
              {gi === jumlahUtama && <div aria-hidden="true" className="shrink-0 w-px self-stretch my-1.5 mx-1 bg-gray-300" />}
              <button data-idx={gi} disabled={t.jumlah === 0} onClick={() => onPilih(gi)} aria-pressed={aktif}
                title={t.judul} aria-label={t.jumlah == null ? t.judul : `${t.judul} (${t.jumlah})`}
                className={`shrink-0 h-12 rounded-lg flex flex-col items-center justify-center gap-0.5 whitespace-nowrap border transition-colors disabled:opacity-40 ${
                  gi < jumlahUtama ? 'w-[calc((100vw-2.5rem)/5)] px-0' : 'px-3'} ${
                  aktif ? 'bg-white border-white shadow-sm text-gray-900' : 'bg-transparent border-gray-300 text-gray-500'
                }`}>
                <span className="flex items-center gap-1 text-[13px] leading-none">
                  <span aria-hidden="true">{t.ikon}</span>
                  {t.jumlah != null && <span className={aktif ? 'font-semibold' : ''}>{t.jumlah}</span>}
                </span>
                <span className={`text-[11px] leading-none tracking-tight ${aktif ? 'font-medium' : ''}`}>{t.label}</span>
              </button>
            </Fragment>
          )
        })}
      </div>
      {bisaKanan && (
        <div aria-hidden="true"
          className="pointer-events-none absolute right-0 top-0 bottom-0 w-5 flex items-center justify-end pr-0.5 text-lg leading-none text-gray-400 bg-gradient-to-l from-[#f1f5f9] via-[#f1f5f9]/90 to-transparent">
          ›
        </div>
      )}
    </div>
  )
}

function SlotHp({ daftar: daftarSemua, grupPilih = null, atas = null, ringkasanPekerjaan, onBukaRincian, onFokusTrx }) {
  const [fokusMentah, setFokus] = useState(0)
  // Kartu yang sedang terbuka penuh (yang lain ringkas). Beda dengan `fokus`:
  // ini baru berpindah setelah guliran berhenti, supaya tinggi kartu tidak
  // berubah selagi jari menggeser.
  // { kunci, g }: kunci = isi daftar saat ditetapkan, supaya kalau daftar
  // berganti (ganti kategori dsb.) tidak ada kartu lain yang ikut terbuka.
  const [buka, setBuka] = useState({ kunci: '', g: -1 })
  const refAnimasi = useRef(false)
  const refBuka = useRef(null) // { el, kunci } kartu yang terakhir dibuka
  const refKunci = useRef('')
  // Dikabari id kartu fokus + tetangganya (mis. untuk memuat pekerjaan arsip
  // hanya saat dibutuhkan).
  const refOnFokus = useRef(onFokusTrx)
  useEffect(() => { refOnFokus.current = onFokusTrx })
  const kabariFokus = (ids, i) => {
    if (!refOnFokus.current || !ids.length) return
    const m = ids.length
    refOnFokus.current([...new Set([ids[i % m], ids[(i + 1) % m], ids[(i - 1 + m) % m]])])
  }
  // Kategori terpilih ditentukan induk (null = semua kartu).
  const daftar = grupPilih === null ? daftarSemua : daftarSemua.filter((d) => d.grup === grupPilih)
  const refGulir = useRef(null)
  const refKartu = useRef([])
  const refFokusId = useRef(null)
  const refRaf = useRef(0)
  const refDiam = useRef(0)
  const refDisentuh = useRef(false)

  // Kartu berputar: daftar disusun berulang beberapa kali ([A B C][A B C][A B C]).
  // Begitu guliran berhenti di salinan pinggir, posisi dipindah diam-diam ke
  // kartu yang sama di salinan tengah — isinya identik, jadi tidak terlihat
  // melompat. Hasilnya: di bawah kartu terakhir langsung ada kartu pertama.
  const n = daftar.length
  const salinan = jumlahSalinanSlot(n)
  const salinanTengah = Math.floor(salinan / 2)
  const tampilan = Array.from({ length: n * salinan }, (_, g) => ({ trx: daftar[g % n].trx, g, salin: Math.floor(g / n) }))
  const fokus = Math.max(0, Math.min(fokusMentah, tampilan.length - 1))

  // Posisi gulir saat kartu i sedang fokus (lihat jarakFokusSlot). Sama dengan
  // titik snap CSS: scroll-margin-top per kartu (diatur aturSnap) + snap-start.
  const posisiIstirahat = (el) => {
    const maks = el.scrollHeight - el.clientHeight
    return refKartu.current.map((k) => (k ? Math.max(0, Math.min(maks, k.offsetTop - jarakFokusSlot(el, k))) : 0))
  }
  // Titik snap CSS tiap kartu disamakan dengan posisiIstirahat (tinggi kartu
  // bisa berbeda-beda, jadi jaraknya dihitung per kartu).
  const aturSnap = useCallback(() => {
    const el = refGulir.current
    if (!el) return
    refKartu.current.forEach((k) => {
      if (!k) return
      const m = `${jarakFokusSlot(el, k)}px`
      if (k.style.scrollMarginTop !== m) k.style.scrollMarginTop = m
    })
  }, [])

  // Posisi gulir sekarang dinyatakan sebagai "urutan kartu pecahan": 0 = kartu
  // pertama fokus, 1.5 = di tengah perjalanan dari kartu ke-2 ke ke-3, dst.
  const indeksPecahan = (el, posisi) => {
    const t = el.scrollTop
    if (posisi.length === 0 || t <= posisi[0]) return 0
    for (let j = 0; j < posisi.length - 1; j++) {
      const a = posisi[j], b = posisi[j + 1]
      if (t <= b) return b > a ? j + (t - a) / (b - a) : j + 1
    }
    return posisi.length - 1
  }

  const ukurFokus = useCallback(() => {
    const el = refGulir.current
    if (!el) return
    setFokus(Math.round(indeksPecahan(el, posisiIstirahat(el))))
  }, [])

  const keKartu = useCallback((g, halus = true) => {
    const el = refGulir.current
    if (!el || !refKartu.current[g]) return
    el.scrollTo({ top: posisiIstirahat(el)[g], behavior: halus ? 'smooth' : 'auto' })
  }, [])

  // Gelap-terang & ukuran kartu dihitung terus-menerus dari seberapa jauh
  // posisi gulir dari posisi fokus kartu itu (bukan dari indeks fokus), jadi
  // berubah halus mengikuti jari. 0 = sedang fokus, 1 = kartu tetangga
  // (gelap), 2 = kartu ketiga (lebih gelap & lebih kecil), 3 = tidak tampil.
  const terapkanGaya = useCallback(() => {
    const el = refGulir.current
    if (!el) return
    const kartu = refKartu.current
    const f = indeksPecahan(el, posisiIstirahat(el))
    kartu.forEach((k, i) => {
      if (!k) return
      const jarak = Math.abs(i - f)
      const langkah1 = Math.min(jarak, 1)                      // fokus -> tetangga
      const langkah2 = Math.max(0, Math.min(jarak - 1, 1))     // tetangga -> kartu ketiga
      const tampil = Math.max(0, Math.min(1, 3 - jarak))
      k.style.opacity = String(tampil)
      // Skala dipasang di isi kartu, bukan di pembungkusnya: pembungkus adalah
      // titik snap, dan snap browser ikut membaca transform — kalau pembungkus
      // ikut mengecil, titik berhentinya meleset beberapa px.
      const isi = k.querySelector('[data-skala]')
      if (isi) isi.style.transform = `scale(${1 - 0.06 * langkah1 - 0.04 * langkah2})`
      k.style.pointerEvents = tampil < 0.05 ? 'none' : ''
      const redup = k.querySelector('[data-redup]')
      if (redup) redup.style.opacity = String(0.55 * langkah1 + 0.22 * langkah2)
    })
  }, [])

  // Setelah guliran benar-benar berhenti (dan jari sudah lepas), pindahkan
  // diam-diam ke salinan tengah kalau sedang berada di salinan pinggir.
  const pusatkanUlang = () => {
    const el = refGulir.current
    if (!el || salinan === 1 || refDisentuh.current) return
    const posisi = posisiIstirahat(el)
    const g = Math.round(indeksPecahan(el, posisi))
    if (Math.floor(g / n) === salinanTengah) return
    const tujuan = salinanTengah * n + (g % n)
    if (posisi[tujuan] === undefined) return
    el.scrollTop += posisi[tujuan] - posisi[g]
    // Perbarui gaya kartu saat itu juga (sebelum layar digambar ulang) supaya
    // kartu di salinan tengah tidak sempat tampil kosong satu frame.
    terapkanGaya()
    ukurFokus()
  }
  // Guliran berhenti: kartu yang ada di tengah dibuka penuh.
  const tetapkanFokusBuka = () => {
    const el = refGulir.current
    if (!el || refDisentuh.current || refAnimasi.current) return
    const g = Math.round(indeksPecahan(el, posisiIstirahat(el)))
    const kunci = refKunci.current
    setBuka((b) => (b.kunci === kunci && b.g === g ? b : { kunci, g }))
    kabariFokus(daftar.map((d) => d.trx.id), g)
  }
  const jadwalkanPusatkan = () => {
    clearTimeout(refDiam.current)
    refDiam.current = setTimeout(() => { pusatkanUlang(); tetapkanFokusBuka() }, 180)
  }

  const saatGulir = () => {
    cancelAnimationFrame(refRaf.current)
    refRaf.current = requestAnimationFrame(() => { terapkanGaya(); ukurFokus() })
    jadwalkanPusatkan()
  }
  useEffect(() => () => clearTimeout(refDiam.current), [])

  // Saat isi daftar berubah (ganti kategori, data baru masuk), tetap fokus ke
  // kartu yang sama kalau masih ada; kalau tidak, kembali ke kartu pertama.
  // Selalu mulai di salinan tengah.
  const kunciDaftar = daftar.map((d) => d.trx.id).join('|')
  useEffect(() => { refKunci.current = kunciDaftar }, [kunciDaftar])
  useEffect(() => {
    const ids = kunciDaftar ? kunciDaftar.split('|') : []
    const s = jumlahSalinanSlot(ids.length)
    refKartu.current.length = ids.length * s
    const i = Math.max(0, ids.indexOf(refFokusId.current))
    const raf = requestAnimationFrame(() => {
      const g = Math.floor(s / 2) * ids.length + i
      aturSnap(); keKartu(g, false); terapkanGaya(); ukurFokus(); setBuka({ kunci: kunciDaftar, g })
      kabariFokus(ids, i)
    })
    return () => cancelAnimationFrame(raf)
  }, [kunciDaftar, keKartu, ukurFokus, terapkanGaya, aturSnap])

  // Ukuran layar / tinggi kartu berubah (mis. data pekerjaan baru termuat).
  useEffect(() => {
    const el = refGulir.current
    if (!el || typeof ResizeObserver === 'undefined') return
    // Tinggi kartu berubah -> titik tengahnya ikut bergeser: perbarui titik
    // snap, lalu (kalau jari tidak sedang menyentuh) rapatkan lagi ke kartu fokus.
    const ro = new ResizeObserver(() => {
      if (refAnimasi.current) return
      aturSnap()
      if (!refDisentuh.current) {
        const posisi = posisiIstirahat(el)
        const g = Math.round(indeksPecahan(el, posisi))
        if (posisi[g] !== undefined && Math.abs(el.scrollTop - posisi[g]) > 1) el.scrollTop = posisi[g]
      }
      terapkanGaya()
    })
    ro.observe(el)
    refKartu.current.forEach((k) => k && ro.observe(k))
    return () => ro.disconnect()
  }, [kunciDaftar, terapkanGaya, aturSnap])

  useEffect(() => { refFokusId.current = tampilan[fokus]?.trx.id ?? null })

  // Kartu terbuka berganti: kartu lama menutup, kartu baru membuka. Tinggi
  // lipatan dianimasikan langsung di sini (bukan transisi CSS) supaya di tiap
  // frame tinggi kartu dan posisi gulir diubah bersamaan — kartu yang terbuka
  // tetap persis di tengah tanpa loncat. Snap CSS dimatikan selama animasi.
  useLayoutEffect(() => {
    const el = refGulir.current
    const k = buka.kunci === kunciDaftar ? refKartu.current[buka.g] : null
    if (!el || !k) return
    const lama = refBuka.current
    const kLama = lama && lama.kunci === buka.kunci && lama.el !== k && lama.el.isConnected ? lama.el : null
    refBuka.current = { el: k, kunci: buka.kunci }
    const lBaru = k.querySelector('[data-lipat]')
    const lLama = kLama?.querySelector('[data-lipat]')
    const hBaru = lBaru ? lBaru.scrollHeight : 0
    const hLama = lLama ? lLama.scrollHeight : 0
    let raf = 0
    const mulai = performance.now()
    const tengahkan = () => { el.scrollTop = k.offsetTop - jarakFokusSlot(el, k) }
    const pasang = (t) => {
      const e = (1 - Math.cos(Math.PI * t)) / 2 // pelan–cepat–pelan
      if (lBaru) lBaru.style.height = `${hBaru * e}px`
      if (lLama) lLama.style.height = `${hLama * (1 - e)}px`
    }
    const selesai = () => {
      cancelAnimationFrame(raf)
      if (!refAnimasi.current) return
      refAnimasi.current = false
      if (lBaru) lBaru.style.height = ''
      if (lLama) lLama.style.height = ''
      aturSnap()
      if (!refDisentuh.current) tengahkan()
      el.style.scrollSnapType = ''
      terapkanGaya()
    }
    const langkah = () => {
      const t = Math.min(1, (performance.now() - mulai) / DURASI_LIPAT_SLOT)
      if (refDisentuh.current || t >= 1) { selesai(); return }
      pasang(t); tengahkan(); terapkanGaya()
      raf = requestAnimationFrame(langkah)
    }
    refAnimasi.current = true
    el.style.scrollSnapType = 'none'
    pasang(0); tengahkan(); terapkanGaya()
    raf = requestAnimationFrame(langkah)
    return selesai
  }, [buka, kunciDaftar, aturSnap, terapkanGaya])

  const ketuk = (e, g, trx) => {
    if (g !== fokus) { keKartu(g); return }
    if (e.target.closest?.('button, a, input, select, textarea, label')) return
    onBukaRincian(trx)
  }

  // Geser area kartu ke kiri -> tampilan ringkas berisi tombol merk (ketuk
  // langsung buka rincian); geser ke kanan / "‹ Kartu" -> kembali ke kartu.
  // Lapisan mengikuti jari selama digeser; gerakan naik-turun tetap menggulir.
  const [modeMerk, setModeMerk] = useState(false)
  const refLapis = useRef(null)
  const refSamping = useRef(null)
  const mulaiGeserSamping = (e) => {
    const t = e.touches[0]
    refSamping.current = { x0: t.clientX, y0: t.clientY, arah: null, dx: 0, t0: performance.now() }
  }
  const geserSamping = (e) => {
    const gs = refSamping.current
    const el = refLapis.current
    if (!gs || !el) return
    const t = e.touches[0]
    const dx = t.clientX - gs.x0
    const dy = t.clientY - gs.y0
    if (!gs.arah) {
      if (Math.abs(dx) < 10 && Math.abs(dy) < 10) return
      gs.arah = Math.abs(dx) > Math.abs(dy) * 1.3 ? 'h' : 'v'
    }
    if (gs.arah !== 'h') return
    // Arah yang tidak berlaku (kanan saat di kartu, kiri saat di merk) diredam.
    const d = (!modeMerk && dx > 0) || (modeMerk && dx < 0) ? dx * 0.25 : dx
    gs.dx = d
    el.style.transition = 'none'
    el.style.transform = `translateX(calc(${modeMerk ? '-50%' : '0px'} + ${d}px))`
  }
  const lepasGeserSamping = () => {
    const gs = refSamping.current
    refSamping.current = null
    const el = refLapis.current
    if (!gs || gs.arah !== 'h' || !el) return
    const lebar = el.parentElement?.clientWidth || 360
    const laju = gs.dx / Math.max(1, performance.now() - gs.t0) // px per ms
    const ganti = modeMerk ? (gs.dx > lebar * 0.25 || laju > 0.45) : (gs.dx < -lebar * 0.25 || laju < -0.45)
    const tujuan = ganti ? !modeMerk : modeMerk
    el.style.transition = ''
    el.style.transform = `translateX(${tujuan ? '-50%' : '0px'})`
    if (ganti) setModeMerk(tujuan)
  }

  return (
    <div className="md:hidden fixed inset-x-0 z-10 flex flex-col bg-[#f1f5f9]"
      style={{ top: 'var(--tinggi-atas, 52px)', bottom: 'var(--tinggi-bawah, 0px)' }}>
      {atas}
      <div className="relative flex-1 min-h-0 overflow-hidden"
        onTouchStart={mulaiGeserSamping} onTouchMove={geserSamping}
        onTouchEnd={lepasGeserSamping} onTouchCancel={lepasGeserSamping}>
      <div ref={refLapis} data-lapis-slot=""
        className="flex h-full w-[200%] transition-transform duration-[280ms] ease-[cubic-bezier(0.22,1,0.36,1)]"
        style={{ transform: modeMerk ? 'translateX(-50%)' : 'translateX(0px)' }}>
      <div className="relative w-1/2 h-full" inert={modeMerk}>
        {n === 0 ? (
          <div className="h-full flex items-center justify-center text-sm text-gray-400">Belum ada transaksi.</div>
        ) : (
          <div ref={refGulir} onScroll={saatGulir}
            onTouchStart={() => { refDisentuh.current = true }}
            onTouchEnd={() => { refDisentuh.current = false; jadwalkanPusatkan() }}
            onTouchCancel={() => { refDisentuh.current = false; jadwalkanPusatkan() }}
            className="relative h-full overflow-y-auto overscroll-contain no-scrollbar snap-y snap-mandatory touch-pan-y px-3">
            <div className="h-2" aria-hidden="true" />
            {tampilan.map(({ trx, g, salin }) => {
              // Gaya opacity/transform diatur langsung oleh terapkanGaya() saat
              // digulir; nilai awal di sini tidak berubah antar-render.
              return (
                <div key={`${salin}-${trx.id}`} ref={(el) => { refKartu.current[g] = el }}
                  data-slot-id={trx.id} data-slot-tengah={salin === salinanTengah ? '1' : undefined}
                  onClick={(e) => ketuk(e, g, trx)}
                  className="relative snap-start py-1.5" style={GAYA_AWAL_KARTU_SLOT}>
                  {/* Garis tipis penanda sambungan: kartu terakhir -> kartu pertama.
                      Diletakkan di celah yang sudah ada, jaraknya tidak berubah. */}
                  {salin > 0 && g % n === 0 && (
                    <div aria-hidden="true" data-sambungan=""
                      className="absolute inset-x-1 top-0 -translate-y-1/2 h-px bg-gray-400 pointer-events-none" />
                  )}
                  <div data-skala="" className="relative bg-white rounded-xl shadow-md overflow-hidden will-change-transform">
                    <div className={g === fokus ? '' : 'pointer-events-none'}>
                      <IsiKartuHp trx={trx} ringkasan={ringkasanPekerjaan[trx.id]} isExpand={false} ringkas={!(buka.kunci === kunciDaftar && g === buka.g)} />
                    </div>
                    <div data-redup="" className="absolute inset-0 bg-slate-700 pointer-events-none" style={GAYA_AWAL_REDUP_SLOT} />
                  </div>
                </div>
              )
            })}
            <div className="h-[100dvh]" aria-hidden="true" />
          </div>
        )}
      </div>
      {/* Tampilan ringkas: tombol merk unit (+ nama kecil), urut sama dengan
          kartu. Ketuk -> rincian langsung terbuka. */}
      <div data-daftar-merk="" inert={!modeMerk}
        className="w-1/2 h-full overflow-y-auto overscroll-contain no-scrollbar touch-pan-y px-3 pt-2.5 pb-6">
        <div className="flex items-center justify-between gap-2 pb-2">
          <span className="text-[12px] text-gray-500">Ketuk merk untuk buka rincian</span>
          <button type="button" onClick={() => setModeMerk(false)}
            className="shrink-0 h-8 px-2 -mr-1 rounded-lg text-[13px] font-medium text-blue-600 active:bg-blue-50">‹ Kartu</button>
        </div>
        {n === 0 ? (
          <p className="py-8 text-sm text-gray-400 text-center">Belum ada transaksi.</p>
        ) : (
          <div className="flex flex-wrap gap-2">
            {daftar.map(({ trx }) => (
              <button key={trx.id} type="button" onClick={() => onBukaRincian(trx)}
                aria-label={`Buka rincian ${trx.merk || '-'} — ${namaDenganSapaan(trx.sapaan, trx.namaPelanggan)}`}
                className="max-w-full min-w-0 text-left rounded-xl border border-gray-200 bg-white shadow-sm px-3 py-2 active:bg-gray-50">
                <div className="text-[14px] font-semibold leading-snug text-gray-900 truncate">{trx.merk || '-'}</div>
                <div className="text-[11px] leading-snug text-gray-500 truncate">{namaDenganSapaan(trx.sapaan, trx.namaPelanggan)}</div>
              </button>
            ))}
          </div>
        )}
      </div>
      </div>
      </div>
    </div>
  )
}

// HP: pop up rincian satu kartu (dibuka dengan mengetuk kartu yang sedang fokus).
function PopupRincianHp({ trx, ringkasan, onTutup, onEditBagian, onKlaimGaransi, onHapus }) {
  const [klaimProses, setKlaimProses] = useState(false)
  const klaim = async () => {
    setKlaimProses(true)
    try { await onKlaimGaransi() } finally { setKlaimProses(false) }
  }
  return (
    <div className="md:hidden fixed inset-0 z-50 bg-black/60 flex items-center justify-center px-3 py-6"
      onClick={onTutup}>
      <div className="relative w-full max-h-full bg-white rounded-xl shadow-2xl overflow-y-auto overscroll-contain"
        onClick={(e) => e.stopPropagation()}>
        <div className="sticky top-0 z-10 h-0">
          <button onClick={onTutup} aria-label="Tutup rincian"
            className="absolute right-0 top-0 w-10 h-10 flex items-center justify-center text-gray-400 text-lg bg-white/90 rounded-bl-xl">
            ✕
          </button>
        </div>
        <IsiKartuHp trx={trx} ringkasan={ringkasan} isExpand onEditBagian={onEditBagian} />
        {onKlaimGaransi && (
          <div className="px-4 pb-4">
            <button onClick={klaim} disabled={klaimProses}
              className="w-full flex h-10 items-center justify-center rounded-lg border border-gray-300 text-sm font-medium text-gray-700 active:bg-gray-50 disabled:text-gray-400">
              {klaimProses ? 'Memproses…' : '🛠️ Klaim Garansi / Ulangi Proses'}
            </button>
          </div>
        )}
        <div className="px-4 pb-3 -mt-1">
          <button type="button" onClick={onHapus} disabled={klaimProses}
            className="w-full h-10 rounded-lg text-[13px] text-red-600 active:bg-red-50 disabled:text-gray-300">
            Hapus transaksi
          </button>
        </div>
      </div>
    </div>
  )
}

// Versi singkat: dua satuan terbesar, disingkat — "16 hari", "7 bln 26 hr", "1 thn 5 bln".
const formatLamaHariSingkat = (totalHari) => {
  if (totalHari <= 0) return 'Hari ini'
  const tahun = Math.floor(totalHari / 365)
  const bulan = Math.floor((totalHari % 365) / 30)
  const hari = (totalHari % 365) % 30
  if (tahun === 0 && bulan === 0) return `${hari} hari`
  return [tahun && `${tahun} thn`, bulan && `${bulan} bln`, hari && `${hari} hr`].filter(Boolean).slice(0, 2).join(' ')
}

const URUTAN_JABATAN = ['CS', 'Helper', 'Teknisi', 'Owner']
const urutkanKaryawan = (list) => [...list].sort((a, b) => {
  const ia = URUTAN_JABATAN.indexOf(a.jabatan)
  const ib = URUTAN_JABATAN.indexOf(b.jabatan)
  return (ia === -1 ? URUTAN_JABATAN.length : ia) - (ib === -1 ? URUTAN_JABATAN.length : ib)
})

const SATUAN_PENGERJAAN_LIST = ['jam', 'hari', 'minggu', 'bulan']

const formKosong = {
  kodeToko: '', karyawan: '', sapaan: 'Kak', namaPelanggan: '', noHp: '',
  alamat: '', kecamatan: '', kabupaten: '', jenisUnit: 'HP Android',
  merk: '', kerusakan: '', kelengkapan: '', riwayatKerusakan: '',
  riwayatService: '', hasilPengecekan: '', analisaMesin: '',
  estimasiPengerjaanAngka: '', estimasiPengerjaanSatuan: 'hari',
  estimasiBiayaMin: '', estimasiBiayaMax: '', status: 'Diterima',
  tanggalMasuk: '',
}

// Pisahkan string estimasi waktu lama (mis. "1-2 hari") jadi angka + satuan,
// supaya bisa ditampilkan lagi di 2 input terpisah saat mengedit transaksi lama.
const pisahEstimasiPengerjaan = (str) => {
  if (!str) return { angka: '', satuan: 'hari' }
  const trimmed = str.trim()
  const cocok = SATUAN_PENGERJAAN_LIST.find((s) =>
    trimmed.toLowerCase().endsWith(s))
  if (!cocok) return { angka: trimmed, satuan: 'hari' }
  return { angka: trimmed.slice(0, trimmed.length - cocok.length).trim(), satuan: cocok }
}

function WAModal({ judul, pesan, onKirim, onTutup }) {
  return (
    <div className="fixed inset-0 bg-black bg-opacity-50 flex items-center justify-center z-50 p-4">
      <div className="bg-white rounded-lg shadow-xl max-w-lg w-full max-h-screen overflow-y-auto">
        <div className="p-4 border-b flex justify-between items-center">
          <h3 className="font-bold">{judul}</h3>
          <button onClick={onTutup} className="text-gray-400 hover:text-gray-600 text-xl">×</button>
        </div>
        <div className="p-4">
          <div className="bg-green-50 border border-green-200 rounded-lg p-3 text-sm whitespace-pre-wrap font-mono leading-relaxed">
            {pesan}
          </div>
        </div>
        <div className="p-4 border-t flex gap-3">
          <button onClick={onTutup} className="flex-1 bg-gray-100 text-gray-700 rounded px-4 py-2 hover:bg-gray-200">Batal</button>
          <button onClick={onKirim} className="flex-1 bg-green-500 text-white rounded px-4 py-2 hover:bg-green-600 font-medium">Kirim WA</button>
        </div>
      </div>
    </div>
  )
}

function TombolStatus({ trx, onUbahStatus, onBukaWA }) {
  const s = trx.status
  const bisa = (arr) => arr.includes(s)

  const btn = (label, warna, onClick, aktif) => (
    <button key={label} onClick={aktif ? onClick : undefined}
      className={`text-xs px-2 py-1 rounded font-medium ${aktif ? warna : 'bg-gray-100 text-gray-300 cursor-not-allowed'}`}>
      {label}
    </button>
  )

  const nota = (label, tipe, aktif) => (
    <button key={tipe} onClick={aktif ? () => onBukaWA(tipe) : undefined}
      className={`text-xs px-2 py-1 rounded font-medium ${aktif ? 'bg-blue-100 text-blue-700 hover:bg-blue-200' : 'bg-gray-100 text-gray-300 cursor-not-allowed'}`}>
      {label}
    </button>
  )

  const masihProses = ['Diterima', 'Masih Proses', 'Pending (Mitra)', 'Pending (User)', 'Klaim Garansi']
  const sudahDone = ['Selesai (Blm Diambil)', 'Selesai']
  const sudahCancel = ['Batal (Blm Diambil)', 'Batal']
  const sudahDiambil = ['Selesai', 'Batal']

  return (
    <div className="flex flex-col gap-1.5">
      <div className="flex flex-wrap gap-1">
        {btn('▶ Mulai', 'bg-yellow-500 text-white hover:bg-yellow-600',
          () => onUbahStatus('Masih Proses'),
          bisa(['Diterima', 'Klaim Garansi', 'Pending (Mitra)', 'Pending (User)']))}
        {btn('⏸ Mitra', 'bg-orange-100 text-orange-700 hover:bg-orange-200',
          () => onUbahStatus('Pending (Mitra)'),
          bisa(['Masih Proses', 'Pending (User)']))}
        {btn('⏸ User', 'bg-purple-100 text-purple-700 hover:bg-purple-200',
          () => onUbahStatus('Pending (User)'),
          bisa(['Masih Proses', 'Pending (Mitra)']))}
        {btn('✓ Done', 'bg-green-500 text-white hover:bg-green-600',
          () => onUbahStatus('Selesai (Blm Diambil)', 'nota_done'),
          bisa(['Masih Proses', 'Pending (Mitra)', 'Pending (User)']))}
        {btn('✗ Cancel', 'bg-red-500 text-white hover:bg-red-600',
          () => onUbahStatus('Batal (Blm Diambil)', 'nota_cancel'),
          bisa(['Masih Proses', 'Pending (Mitra)', 'Pending (User)']))}
        {btn('📦 Diambil', 'bg-green-600 text-white hover:bg-green-700',
          () => onUbahStatus('Selesai', 'nota_selesai'),
          bisa(['Selesai (Blm Diambil)', 'Batal (Blm Diambil)']))}
        {btn('🔧 Garansi', 'bg-purple-500 text-white hover:bg-purple-600',
          () => onUbahStatus('Klaim Garansi'),
          bisa(['Selesai (Blm Diambil)', 'Selesai']))}
      </div>
      <div className="flex flex-wrap gap-1">
        {nota('📋 Nota Tinggal', 'nota_tinggal', bisa(masihProses))}
        {nota('✓ Nota Done', 'nota_done', bisa(sudahDone))}
        {nota('✗ Nota Cancel', 'nota_cancel', bisa(sudahCancel))}
        {nota('🏁 Nota Selesai', 'nota_selesai', bisa(sudahDiambil))}
      </div>
    </div>
  )
}

// Dropdown teks kecil versi HP yang tampil di bawah judul bar atas
// (mis. "Aktif · 11 ⌄"). Lebarnya mengikuti teks yang dipilih.
function PilihanHp({ value, onChange, opsi, ariaLabel }) {
  return (
    <span className="relative inline-flex items-center max-w-full">
      <select value={value} onChange={(e) => onChange(e.target.value)} aria-label={ariaLabel}
        className="subjudul-hp appearance-none [field-sizing:content] max-w-full bg-transparent pr-4 font-normal text-blue-100 outline-none truncate">
        {opsi.map((o) => <option key={o.value} value={o.value} className="text-gray-800">{o.label}</option>)}
      </select>
      <svg viewBox="0 0 20 20" fill="none" stroke="currentColor" strokeWidth="2.5" aria-hidden="true"
        className="pointer-events-none absolute right-0 w-3 h-3 text-blue-100">
        <path d="M5 8l5 5 5-5" strokeLinecap="round" strokeLinejoin="round" />
      </svg>
    </span>
  )
}

// Elemen tempat dropdown kecil di bawah judul bar atas HP (dibuat di layout).
const ambilSlotSubjudul = () => document.getElementById('slot-subjudul-hp')
const tanpaLangganan = () => () => {}

export default function Transaksi() {
  const { user } = useAuth()
  const [daftarTransaksi, setDaftarTransaksi] = useState([])
  const [ringkasanPekerjaan, setRingkasanPekerjaan] = useState({})
  const [daftarToko, setDaftarToko] = useState([])
  const [daftarKaryawan, setDaftarKaryawan] = useState([])
  const [form, setForm] = useState(() => ({ ...formKosong, tanggalMasuk: tanggalLokal() }))
  const [tokoDefault, setTokoDefault] = useState('')
  const [showForm, setShowForm] = useState(false)
  // Di HP tombol "+" ada di bar atas (layout) — mengirim event 'erp:transaksi-baru'.
  // Pop up rincian HP: { id, filter } — diikat ke filter saat dibuka, supaya
  // kalau kartunya keluar dari daftar (mis. ditandai Selesai) lalu muncul lagi
  // di filter lain, pop up-nya tidak ikut terbuka sendiri.
  const [rincianHp, setRincianHp] = useState(null)
  // Popup edit per bagian di rincian HP: { jenis, trxId, pekerjaanId? }
  const [editBagianHp, setEditBagianHp] = useState(null)
  // Selama rincian HP terbuka, dokumennya dipantau langsung — supaya kalau
  // statusnya berubah (mis. jadi Selesai blm diambil) dan kartunya keluar dari
  // daftar tab ini, pop up rincian tetap terbuka dengan status terbaru.
  const [rincianLangsung, setRincianLangsung] = useState(null) // { id, trx }
  const idRincianHp = rincianHp?.id
  // sumber = lokasi dokumennya ('hot' / 'warm'). Selesai dengan garansi
  // berjalan sekarang disimpan di Hot (lihat simpanArsip.js), jadi tampilan
  // "arsip" (hanya dibaca + tombol Klaim Garansi) ditandai terpisah: arsip.
  const rincianWarm = rincianHp?.sumber === 'warm'
  const rincianArsip = rincianWarm || !!rincianHp?.arsip
  const refKlaimHp = useRef(null)
  useEffect(() => {
    if (!idRincianHp) return
    const unsub = onSnapshot(doc(rincianWarm ? dbWarm : db, 'transaksi', idRincianHp), (snap) => {
      const ada = snap.exists()
      const data = ada ? snap.data() : null
      // Unit baru saja diambil dari daftar Aktif: pindah ke arsip (Warm) atau
      // tetap di Hot sebagai Garansi Berjalan — dua-duanya rincian ditutup.
      // Kecuali sedang Klaim Garansi / Ulangi Proses: rincian tetap terbuka.
      const keluarDariAktif = !ada || (!rincianArsip && ['Selesai', 'Batal'].includes(data.status))
      if (keluarDariAktif && refKlaimHp.current !== idRincianHp) { setRincianLangsung(null); setRincianHp(null); return }
      if (ada) setRincianLangsung({ id: idRincianHp, trx: { id: snap.id, ...data } })
    })
    return () => unsub()
  }, [idRincianHp, rincianWarm, rincianArsip])
  // HP: pemberitahuan singkat di bawah layar (mis. "… pindah ke Selesai blm diambil").
  const [toastHp, setToastHp] = useState(null) // { pesan, kunci }
  useEffect(() => {
    if (!toastHp) return
    const t = setTimeout(() => setToastHp(null), 3500)
    return () => clearTimeout(t)
  }, [toastHp])
  // HP: Nota Selesai yang langsung muncul setelah unit ditandai diambil.
  const [notaHp, setNotaHp] = useState(null)
  const bukaNotaSelesaiHp = async (trxId, lokasi = 'warm') => {
    try {
      // Data dibaca dari tempat transaksinya sekarang disimpan: Warm, atau Hot
      // kalau garansinya masih berjalan (lihat simpanArsip.js).
      const dbNota = lokasi === 'hot' ? db : dbWarm
      const snap = await getDoc(doc(dbNota, 'transaksi', trxId))
      if (!snap.exists()) return
      const trxFinal = { id: snap.id, ...snap.data() }
      const [snapPek, snapToko] = await Promise.all([
        getDocs(collection(dbNota, 'transaksi', trxId, 'pekerjaan')),
        getDocs(query(collection(db, 'toko'), where('kode', '==', trxFinal.kodeToko || ''))),
      ])
      setNotaHp({
        trx: trxFinal,
        pekerjaan: snapPek.docs.map((d) => ({ id: d.id, ...d.data() })),
        toko: snapToko.empty ? {} : snapToko.docs[0].data(),
      })
    } catch (e) {
      alert('Unit sudah ditandai diambil, tapi nota gagal dibuat otomatis. Buka dari Warm/arsip untuk mengirim nota.')
    }
  }
  useEffect(() => {
    const buka = () => setShowForm(true)
    window.addEventListener('erp:transaksi-baru', buka)
    return () => {
      window.removeEventListener('erp:transaksi-baru', buka)
    }
  }, [])
  const [isLokal, setIsLokal] = useState(false)
  const [filterStatus, setFilterStatus] = useState('Aktif')
  // HP: mode Aktif ikut memuat Selesai/Batal blm diambil (tombol kelompok sendiri).
  const isHp = useSyncExternalStore(langgananLebarHp, cekLebarHp, () => false)
  // HP: tombol kelompok terpilih. 0–4 = Proses, Pending User, Pending Mitra,
  // Selesai & Batal blm diambil (data Hot); 5 = Garansi Berjalan (arsip Warm
  // yang garansinya masih berjalan, kartu); 6 = Garansi Habis (pencarian saja).
  const [kelompokHpMentah, setKelompokHp] = useState(null)
  const kelompokGaransiHp = isHp && filterStatus === 'Aktif' && (kelompokHpMentah === 5 || kelompokHpMentah === 6)
    ? kelompokHpMentah : null
  const modeDiambil = kelompokGaransiHp === 5
  // Garansi Berjalan: Selesai yang garansinya belum habis. Sekarang disimpan
  // di Hot; Warm tetap ikut dibaca (hanya yang cocok) untuk data lama.
  const [diambilHot, setDiambilHot] = useState(null) // null = belum pernah dimuat
  const [diambilWarm, setDiambilWarm] = useState(null)
  const daftarDiambil = diambilHot === null && diambilWarm === null ? null : (() => {
    const peta = new Map()
    ;(diambilWarm || []).forEach((t) => peta.set(t.id, t))
    ;(diambilHot || []).forEach((t) => peta.set(t.id, t))
    return [...peta.values()]
  })()
  const [ringkasanWarm, setRingkasanWarm] = useState({})
  const refMuatWarm = useRef(new Set())
  const [cariArsip, setCariArsip] = useState('')
  // Pencarian Garansi Habis baru dijalankan saat Enter (bukan tiap ketikan),
  // dan hanya membaca dokumen yang cocok — bukan seluruh arsip.
  const [hasilCariArsip, setHasilCariArsip] = useState(null) // null = belum mencari
  const [statusCariArsip, setStatusCariArsip] = useState('') // '' | 'memuat' | 'gagal'
  const [kataCariArsip, setKataCariArsip] = useState('')
  const refNoCariArsip = useRef(0)
  const refInputArsip = useRef(null)
  const cariArsipSekarang = async () => {
    const kata = cariArsip.trim()
    if (kata.length < 2) return
    refInputArsip.current?.blur()
    const no = ++refNoCariArsip.current
    setStatusCariArsip('memuat')
    setKataCariArsip(kata)
    try {
      const kueri = []
      variasiHurufCari(kata).forEach((v) => {
        kueri.push(kueriAwalan('namaPelanggan', v), kueriAwalan('merk', v))
      })
      // No HP: hanya kalau yang diketik angka (boleh spasi/strip), coba 08… dan 628….
      const angka = kata.replace(/[\s-]/g, '')
      if (/^\+?\d{4,}$/.test(angka)) {
        const d = angka.replace(/^\+/, '')
        kueri.push(kueriAwalan('noHp', d))
        if (d.startsWith('62')) kueri.push(kueriAwalan('noHp', `0${d.slice(2)}`))
        else if (d.startsWith('0')) kueri.push(kueriAwalan('noHp', `62${d.slice(1)}`))
      }
      if (/^qt-/i.test(kata)) kueri.push(kueriAwalan('kodeService', kata.toUpperCase()))
      const hasil = await Promise.all(kueri.map((q) => getDocs(q)))
      if (no !== refNoCariArsip.current) return
      const peta = new Map()
      hasil.forEach((snap) => snap.docs.forEach((d) => peta.set(d.id, { id: d.id, ...d.data() })))
      setHasilCariArsip([...peta.values()])
      setStatusCariArsip('')
    } catch {
      if (no === refNoCariArsip.current) setStatusCariArsip('gagal')
    }
  }
  // Hanya transaksi yang garansinya belum habis yang dibaca (bukan seluruh
  // arsip) — filter rentang satu kolom, tidak butuh index tambahan.
  useEffect(() => {
    if (!modeDiambil) return
    const hariIni = tanggalWIB()
    const qHot = query(collection(db, 'transaksi'), where('garansiHinggaTanggal', '>=', hariIni))
    const qWarm = query(collection(dbWarm, 'transaksi'), where('garansiHinggaTanggal', '>=', hariIni))
    const ambil = (snap, sumber) => snap.docs.map((d) => ({ id: d.id, ...d.data(), _sumber: sumber }))
      .filter((t) => t.status === 'Selesai')
    const unsubHot = onSnapshot(qHot, (snap) => setDiambilHot(ambil(snap, 'hot')), () => setDiambilHot([]))
    const unsubWarm = onSnapshot(qWarm, (snap) => setDiambilWarm(ambil(snap, 'warm')), () => setDiambilWarm([]))
    return () => { unsubHot(); unsubWarm() }
  }, [modeDiambil])
  // Selesai di Hot yang garansinya sudah lewat -> pindah ke Warm (sekali sehari).
  useEffect(() => { sapuGaransiHabisKeWarm() }, [])
  const [filterToko, setFilterToko] = useState('Semua')
  // filterBulan bisa dikosongkan (string kosong '') untuk menampilkan
  // data satu tahun penuh, bukan cuma satu bulan.
  const [filterBulan, setFilterBulan] = useState(Number(tanggalLokal().slice(5, 7)))
  const [filterTahun, setFilterTahun] = useState(Number(tanggalLokal().slice(0, 4)))
  const [searchQuery, setSearchQuery] = useState('')
  const [expandId, setExpandId] = useState(null)
  // HP: rincian kartu dibuka/ditutup dengan mengetuk kartunya (tanpa tombol);
  // mengetuk di luar kartu menutupnya. Desktop tetap memakai tombol "Lihat Rincian".
  const isLayarHp = () => window.matchMedia('(max-width: 767px)').matches
  const ketukKartuHp = (e, id) => {
    if (!isLayarHp()) return
    if (e.target.closest('button, a, input, select, textarea, label')) return
    setExpandId((lama) => (lama === id ? null : id))
  }
  useEffect(() => {
    if (!expandId) return
    const tutupJikaDiLuar = (e) => {
      if (!isLayarHp()) return
      if (e.target.closest?.('[data-kartu-id]')) return // ketuk kartu ditangani ketukKartuHp
      setExpandId(null)
    }
    document.addEventListener('click', tutupJikaDiLuar)
    return () => document.removeEventListener('click', tutupJikaDiLuar)
  }, [expandId])
  const [waModal, setWaModal] = useState(null)
  const [editingTrxId, setEditingTrxId] = useState(null)
  const [grupTersembunyi, setGrupTersembunyi] = useState(() => new Set())
  const [jumlahPerTombol, setJumlahPerTombol] = useState({
    Aktif: null, 'Selesai (Blm Diambil)': null, 'Batal (Blm Diambil)': null,
  })
  const karyawanDipilihManual = useRef(false)

  const toggleGrupTersembunyi = (idx) => {
    setGrupTersembunyi((prev) => {
      const next = new Set(prev)
      if (next.has(idx)) next.delete(idx)
      else next.add(idx)
      return next
    })
  }

  useEffect(() => {
    const unsubToko = onSnapshot(collection(db, 'toko'), (snapshot) => {
      const data = snapshot.docs.map((d) => ({ id: d.id, ...d.data() }))
      setDaftarToko(data)
      if (data.length > 0) {
        setTokoDefault(data[0].kode)
        const kodeAwal = user?.role === 'toko' ? user.kodeToko : data[0].kode
        setForm((f) => ({ ...f, kodeToko: f.kodeToko === '' ? kodeAwal : f.kodeToko }))
        if (user?.role === 'toko') setFilterToko(user.kodeToko)
      }
    })

    const unsubKaryawan = onSnapshot(collection(db, 'karyawan'), (snapshot) => {
      setDaftarKaryawan(snapshot.docs.map((d) => ({ id: d.id, ...d.data() })))
    })

    return () => { unsubToko(); unsubKaryawan() }
  }, [user])

  // PENTING soal kuota Firestore: koleksi transaksi sekarang sudah 2500+ dokumen
  // (arsip histori Selesai/Batal dari migrasi). Query di bawah ini SENGAJA
  // difilter di server (where status), bukan ambil semua lalu difilter di
  // klien seperti dulu — supaya buka halaman ini tidak selalu membaca ribuan
  // dokumen. Urutan (orderBy) SENGAJA tidak dititipkan ke Firestore (supaya
  // tidak butuh composite index) — pengurutan tetap dilakukan di klien seperti
  // sebelumnya (urutTanggalMasuk / .sort() di bawah).
  useEffect(() => {
    const queryTransaksi = filterStatus === 'Aktif'
      ? query(collection(db, 'transaksi'), where('status', 'in', isHp ? STATUS_AKTIF_HP : STATUS_AKTIF_DEFAULT))
      : query(collection(db, 'transaksi'), where('status', '==', filterStatus))

    const unsubTransaksi = onSnapshot(queryTransaksi, (snapshot) => {
      setDaftarTransaksi(snapshot.docs.map((d) => ({ id: d.id, ...d.data() })))
    })

    return () => unsubTransaksi()
  }, [filterStatus, isHp])

  // Jumlah unit per tombol (Aktif / Selesai (Blm Diambil) / Batal (Blm
  // Diambil)) — pakai count aggregation query (getCountFromServer), BUKAN
  // ambil semua dokumennya, supaya hemat kuota baca (aggregation query cuma
  // dihitung 1 kali baca di Firestore, terlepas dari berapa banyak dokumen
  // yang cocok). Dihitung ulang tiap kali daftar transaksi berubah (ganti
  // tombol aktif, ada data baru/status berubah lewat listener utama di atas).
  useEffect(() => {
    // HP tidak menampilkan angka ini (jumlah per kelompok dihitung dari data
    // yang sudah dimuat), jadi tidak perlu membaca hitungan dari server.
    if (isHp) return
    const muatJumlah = async () => {
      try {
        // PENTING: hitungan tombol wajib ikut filter toko yang sama dengan
        // kartu yang ditampilkan (cocokDasar) — sebelumnya query ini menghitung
        // SEMUA toko tanpa filter, jadi angka di tombol (mis. "Aktif 11") tidak
        // nyambung dengan jumlah kartu yang benar-benar tampil untuk toko yang
        // sedang login/dipilih (mis. cuma 1 kartu BTM tapi tombol bilang 11,
        // karena 11 itu jumlah aktif dari SEMUA toko).
        // Catatan: filter pencarian (searchQuery) sengaja TIDAK diikutkan di
        // sini (count aggregation tidak mendukung filter teks bebas seperti
        // itu) — jadi angka tombol tetap murni jumlah per status+toko saja.
        const filterKodeToko = filterToko === 'Semua' ? null : filterToko
        const withToko = (q) => filterKodeToko
          ? query(q, where('kodeToko', '==', filterKodeToko))
          : q

        const [aktif, selesaiBlm, batalBlm] = await Promise.all([
          getCountFromServer(withToko(query(collection(db, 'transaksi'), where('status', 'in', STATUS_AKTIF_DEFAULT)))),
          getCountFromServer(withToko(query(collection(db, 'transaksi'), where('status', '==', 'Selesai (Blm Diambil)')))),
          getCountFromServer(withToko(query(collection(db, 'transaksi'), where('status', '==', 'Batal (Blm Diambil)')))),
        ])
        setJumlahPerTombol({
          Aktif: aktif.data().count,
          'Selesai (Blm Diambil)': selesaiBlm.data().count,
          'Batal (Blm Diambil)': batalBlm.data().count,
        })
      } catch {
        // Diamkan saja kalau gagal (mis. index belum siap) — tombol tetap
        // berfungsi, cuma angkanya belum tampil.
      }
    }
    muatJumlah()
  }, [daftarTransaksi, filterToko, isHp])

  const hitungRingkasan = (pekerjaan) => ({
    jumlah: pekerjaan.length,
    totalBiaya: pekerjaan.reduce((s, p) => s + (p.biayaDeal || 0), 0),
    totalMargin: pekerjaan.reduce((s, p) => s + (p.margin || 0), 0),
    adaRejected: pekerjaan.some((p) => p.statusApproval === 'Rejected'),
    adaMenunggu: pekerjaan.some((p) => p.modalTF > 0 && (p.statusApproval || 'Menunggu Approval') === 'Menunggu Approval'),
    pekerjaan,
  })

  // Pekerjaan transaksi arsip dimuat saat kartunya (atau tetangganya) fokus saja.
  const muatRingkasanWarm = (ids) => {
    ids.forEach((id) => {
      if (refMuatWarm.current.has(id)) return
      refMuatWarm.current.add(id)
      const dariHot = (diambilHot || []).some((t) => t.id === id)
      getDocs(collection(dariHot ? db : dbWarm, 'transaksi', id, 'pekerjaan'))
        .then((snap) => {
          const r = hitungRingkasan(snap.docs.map((d) => ({ id: d.id, ...d.data() })))
          setRingkasanWarm((prev) => ({ ...prev, [id]: r }))
        })
        .catch(() => refMuatWarm.current.delete(id))
    })
  }

  // Ambil data pekerjaan per-transaksi HANYA untuk yang benar-benar sedang
  // ditampilkan — bukan collectionGroup atas semua pekerjaan lagi (itu yang
  // bikin kuota Firestore jebol: 2500+ pembacaan setiap halaman dibuka).
  // Mode "Aktif" (default) sudah difilter server-side jadi jumlahnya kecil,
  // aman diambil sekaligus. Mode arsip (Selesai/Batal, dst) bisa ratusan
  // dokumen, jadi TIDAK diambil sekaligus — hanya kartu yang di-expand saja.
  useEffect(() => {
    // Di HP, kartu menampilkan ringkasan pekerjaan & biaya di semua mode yang
    // ada di dropdown (Aktif, Selesai/Batal blm diambil — jumlahnya terbatas
    // karena unitnya masih di toko), jadi pekerjaannya ikut dimuat.
    const modeHpTerbatas = window.matchMedia('(max-width: 767px)').matches
      && ['Selesai (Blm Diambil)', 'Batal (Blm Diambil)'].includes(filterStatus)
    if (filterStatus !== 'Aktif' && !modeHpTerbatas) return
    const belumDimuat = daftarTransaksi.filter((t) => !ringkasanPekerjaan[t.id])
    if (belumDimuat.length === 0) return
    let batal = false
    Promise.all(belumDimuat.map(async (trx) => {
      const snap = await getDocs(collection(db, 'transaksi', trx.id, 'pekerjaan'))
      return [trx.id, hitungRingkasan(snap.docs.map((d) => ({ id: d.id, ...d.data() })))]
    })).then((pairs) => {
      if (batal) return
      setRingkasanPekerjaan((prev) => {
        const next = { ...prev }
        pairs.forEach(([id, r]) => { next[id] = r })
        return next
      })
    })
    return () => { batal = true }
  }, [daftarTransaksi, filterStatus])

  // HP: setelah pekerjaan ditambah/diubah/dihapus lewat popup edit, baca ulang
  // pekerjaan transaksi itu saja supaya kartu & rincian ikut terbarui.
  const muatUlangPekerjaanHp = async (trxId) => {
    const snap = await getDocs(collection(db, 'transaksi', trxId, 'pekerjaan'))
    const r = hitungRingkasan(snap.docs.map((d) => ({ id: d.id, ...d.data() })))
    setRingkasanPekerjaan((prev) => ({ ...prev, [trxId]: r }))
  }

  // Untuk mode arsip: ambil pekerjaan HANYA saat kartunya di-expand ("Lihat
  // Rincian" diklik), bukan untuk semua kartu di daftar sekaligus.
  useEffect(() => {
    if (filterStatus === 'Aktif' || !expandId || ringkasanPekerjaan[expandId]) return
    let batal = false
    getDocs(collection(db, 'transaksi', expandId, 'pekerjaan')).then((snap) => {
      if (batal) return
      const r = hitungRingkasan(snap.docs.map((d) => ({ id: d.id, ...d.data() })))
      setRingkasanPekerjaan((prev) => ({ ...prev, [expandId]: r }))
    })
    return () => { batal = true }
  }, [expandId, filterStatus])

  // Default karyawan yang menginput: CS toko yang sedang aktif kalau ada, kalau
  // tidak ada CS di toko itu, pakai karyawan seadanya (yang pertama di daftar).
  const hitungKaryawanDefault = (kodeToko) => {
    const karyawanToko = daftarKaryawan.filter((k) => k.kodeToko === kodeToko)
    if (karyawanToko.length === 0) return ''
    const namaKaryawan = (k) => k.namaPanggilan || k.nama
    const cs = karyawanToko.find((k) => k.jabatan === 'CS')
    return namaKaryawan(cs || karyawanToko[0])
  }

  // Berhenti menimpa pilihan begitu user memilih karyawan lain secara manual.
  useEffect(() => {
    if (karyawanDipilihManual.current) return
    const target = hitungKaryawanDefault(form.kodeToko)
    if (!target) return
    if (form.karyawan !== target) setForm((f) => ({ ...f, karyawan: target }))
  }, [daftarKaryawan, form.kodeToko])

  // Kapital otomatis: field nama dikapitalkan di setiap awal kata (Title
  // Case), field teks bebas lain cukup huruf pertamanya saja.
  const capitalizeFirst = (str) => str.charAt(0).toUpperCase() + str.slice(1)
  const capitalizeWords = (str) => str.replace(/(^|\s)\S/g, (c) => c.toUpperCase())
  const FIELD_NAMA = ['namaPelanggan']
  const FIELD_TEKS_BEBAS = [
    'alamat', 'kecamatan', 'kabupaten', 'merk', 'kerusakan', 'kelengkapan',
    'riwayatKerusakan', 'riwayatService', 'hasilPengecekan', 'analisaMesin',
  ]

  const handleChange = (e) => {
    const { name } = e.target
    let value = e.target.value
    if (name === 'karyawan') karyawanDipilihManual.current = true
    if (FIELD_NAMA.includes(name)) value = capitalizeWords(value)
    else if (FIELD_TEKS_BEBAS.includes(name)) value = capitalizeFirst(value)
    setForm((f) => ({ ...f, [name]: value }))
  }

  const handleLokal = (checked) => {
    setIsLokal(checked)
    setForm((f) => checked
      ? { ...f, kecamatan: 'Mranggen', kabupaten: 'Demak' }
      : { ...f, kecamatan: '', kabupaten: '' })
  }

  // Bersihkan nama pelanggan supaya aman dipakai sebagai document ID Firestore
  // (ID tidak boleh mengandung "/" dan sebaiknya tidak ada spasi ganda, dsb).
  const sanitizeUntukId = (str) => (str || '')
    .trim()
    .replace(/[\/#\[\]]/g, '')
    .replace(/\s+/g, '')

  const generateKodeService = async (kodeToko, tanggalMasuk, namaPelanggan) => {
    const tglAcuan = tanggalMasuk || tanggalLokal()
    const tgl = tglAcuan.replace(/-/g, '')
    // Nomor urut diambil dari kodeService yang sudah pernah dipakai untuk
    // kodeToko+tanggal ini (bukan dihitung ulang dari tanggalMasuk transaksi
    // yang masih ada) — supaya kalau tanggalMasuk sebuah transaksi lama
    // diedit/dimundurkan, nomor yang sudah terpakai tidak diberikan lagi ke
    // transaksi lain (jadi tidak ada kodeService kembar).
    const prefix = `${kodeToko}-${tgl}-`
    // PENTING: dulu ini `getDocs(collection(db, 'transaksi'))` — membaca SEMUA
    // 2500+ dokumen transaksi setiap kali membuat 1 transaksi baru. Sekarang
    // pakai range query "starts with" (trik unicode ) di field
    // kodeService, jadi hanya membaca dokumen yang prefix-nya cocok saja.
    const snapshot = await getDocs(query(
      collection(db, 'transaksi'),
      where('kodeService', '>=', prefix),
      where('kodeService', '<', prefix + '')
    ))
    let nomorTerbesar = 0
    snapshot.docs.forEach((d) => {
      const kode = d.data().kodeService || ''
      const angka = parseInt(kode.slice(prefix.length), 10)
      if (!isNaN(angka) && angka > nomorTerbesar) nomorTerbesar = angka
    })
    const nomor = String(nomorTerbesar + 1).padStart(3, '0')
    return `${kodeToko}-${tgl}-${nomor}-${sanitizeUntukId(namaPelanggan)}`
  }

  const tambahTransaksi = async () => {
    // No WA boleh kosong (pelanggan tanpa nomor) -> disimpan sebagai "-".
    if (!form.namaPelanggan?.trim() || !form.merk?.trim()) { alert('Nama pelanggan dan Merk / Tipe wajib diisi.'); return }
    const noHpSimpan = rapikanNoHp(form.noHp)

    // Jaga-jaga: kalau karyawan belum sempat terisi otomatis (misalnya form
    // langsung disimpan sebelum efek auto-pilih selesai jalan), hitung ulang
    // defaultnya secara langsung di sini supaya "PIC" tidak kosong.
    const karyawanTerpilih = form.karyawan || hitungKaryawanDefault(form.kodeToko)

    // Gabungkan lagi jadi 1 string (mis. "1-2 hari") supaya kompatibel dengan
    // bagian lain (WA, detail garapan) yang menampilkan estimasiPengerjaan
    // sebagai teks tunggal.
    const estimasiPengerjaan = form.estimasiPengerjaanAngka
      ? `${form.estimasiPengerjaanAngka} ${form.estimasiPengerjaanSatuan}`
      : ''
    const estimasiBiayaMin = Number(form.estimasiBiayaMin) || 0
    const estimasiBiayaMax = Number(form.estimasiBiayaMax) || 0

    if (editingTrxId) {
      // Tanggal Masuk & Nama Pelanggan dikunci begitu transaksi sudah dibuat
      // (tidak boleh diedit lagi) — inputnya sudah di-disable di form, tapi
      // dijaga juga di sini supaya nilai asli tetap dipakai apa pun isi form.
      const trxAsli = daftarTransaksi.find((t) => t.id === editingTrxId)
      const tanggalMasukBaru = trxAsli?.tanggalMasuk || form.tanggalMasuk || tanggalLokal()
      const namaPelangganAsli = trxAsli?.namaPelanggan || form.namaPelanggan
      const dataUpdate = {
        kodeToko: form.kodeToko,
        karyawan: karyawanTerpilih,
        sapaan: form.sapaan,
        namaPelanggan: namaPelangganAsli,
        noHp: noHpSimpan,
        alamat: form.alamat,
        kecamatan: form.kecamatan,
        kabupaten: form.kabupaten,
        jenisUnit: form.jenisUnit,
        merk: form.merk,
        kerusakan: form.kerusakan,
        kelengkapan: form.kelengkapan || '',
        riwayatKerusakan: form.riwayatKerusakan,
        riwayatService: form.riwayatService,
        hasilPengecekan: form.hasilPengecekan,
        analisaMesin: form.analisaMesin || '',
        estimasiPengerjaan,
        estimasiPengerjaanAngka: form.estimasiPengerjaanAngka,
        estimasiPengerjaanSatuan: form.estimasiPengerjaanSatuan,
        estimasiBiaya: estimasiBiayaMin,
        estimasiBiayaMin,
        estimasiBiayaMax,
        tanggalMasuk: tanggalMasukBaru,
      }

      // Tanggal Masuk sudah dikunci (tidak bisa diedit), jadi kodeService
      // tidak akan pernah perlu dibuatkan ulang lagi di sini — cukup update
      // data dasar garapan seperti biasa, tidak menyentuh kodeService/status/
      // pembayaran/dsb yang sudah berjalan.
      await updateDoc(doc(db, 'transaksi', editingTrxId), dataUpdate)
    } else {
      const tanggalMasuk = form.tanggalMasuk || tanggalLokal()
      const kodeService = await generateKodeService(form.kodeToko, tanggalMasuk, form.namaPelanggan)

      // Pakai kodeService sebagai document ID di Firestore (bukan ID acak
      // otomatis) supaya gampang dicari langsung di Firestore console. Jaga-
      // jaga kalau ID itu ternyata sudah dipakai (race condition dsb), jangan
      // sampai menimpa data transaksi lain — tambahkan angka di belakangnya.
      let idDokumen = kodeService
      let salt = 1
      while ((await getDoc(doc(db, 'transaksi', idDokumen))).exists()) {
        salt++
        idDokumen = `${kodeService}-${salt}`
      }

      await setDoc(doc(db, 'transaksi', idDokumen), {
        ...form,
        noHp: noHpSimpan,
        karyawan: karyawanTerpilih,
        kodeService,
        tanggalMasuk,
        tanggalDone: '', tanggalDiambil: '',
        bayarCash: 0, nominalTF: 0, bayarVia: '',
        estimasiPengerjaan,
        estimasiBiaya: estimasiBiayaMin,
        estimasiBiayaMin,
        estimasiBiayaMax,
      })
    }

    karyawanDipilihManual.current = false
    const kodeAwal = user?.role === 'toko' ? user.kodeToko : tokoDefault
    setForm({ ...formKosong, kodeToko: kodeAwal, tanggalMasuk: tanggalLokal() })
    setIsLokal(false)
    setShowForm(false)
    setEditingTrxId(null)
  }

  const mulaiEditTrx = (trx) => {
    karyawanDipilihManual.current = true
    // Data lama cuma punya estimasiPengerjaan sebagai 1 string gabungan
    // (mis. "1-2 hari") — kalau field angka/satuan yang baru belum ada,
    // pisahkan dulu dari string lama itu.
    const { angka: estAngka, satuan: estSatuan } = (trx.estimasiPengerjaanAngka || trx.estimasiPengerjaanSatuan)
      ? { angka: trx.estimasiPengerjaanAngka || '', satuan: trx.estimasiPengerjaanSatuan || 'hari' }
      : pisahEstimasiPengerjaan(trx.estimasiPengerjaan)
    setForm({
      kodeToko: trx.kodeToko || '',
      karyawan: trx.karyawan || '',
      sapaan: trx.sapaan || 'Kak',
      namaPelanggan: trx.namaPelanggan || '',
      noHp: trx.noHp || '',
      alamat: trx.alamat || '',
      kecamatan: trx.kecamatan || '',
      kabupaten: trx.kabupaten || '',
      jenisUnit: trx.jenisUnit || 'HP Android',
      merk: trx.merk || '',
      // Cerita sebelum rusak = keluhan + riwayat sebelum rusak (data lama digabung).
      kerusakan: gabungCeritaRusak(trx),
      kelengkapan: trx.kelengkapan || '',
      riwayatKerusakan: '',
      riwayatService: trx.riwayatService || '',
      hasilPengecekan: trx.hasilPengecekan || '',
      analisaMesin: trx.analisaMesin || '',
      estimasiPengerjaanAngka: estAngka,
      estimasiPengerjaanSatuan: estSatuan,
      estimasiBiayaMin: trx.estimasiBiayaMin || trx.estimasiBiaya || '',
      estimasiBiayaMax: trx.estimasiBiayaMax || '',
      status: trx.status,
      tanggalMasuk: trx.tanggalMasuk || tanggalLokal(),
    })
    setIsLokal(trx.kecamatan === 'Mranggen' && trx.kabupaten === 'Demak')
    setEditingTrxId(trx.id)
    setShowForm(true)
  }

  const batalForm = () => {
    karyawanDipilihManual.current = false
    const kodeAwal = user?.role === 'toko' ? user.kodeToko : tokoDefault
    setForm({ ...formKosong, kodeToko: kodeAwal, tanggalMasuk: tanggalLokal() })
    setIsLokal(false)
    setShowForm(false)
    setEditingTrxId(null)
  }

  const buatPesan = async (trx, tipe) => {
    const noHp = nomorWA(trx.noHp)
    const snap = await getDocs(collection(db, 'transaksi', trx.id, 'pekerjaan'))
    const pekerjaan = snap.docs.map((d) => d.data())
    const totalBiaya = pekerjaan.reduce((s, p) => s + (p.biayaDeal || 0), 0)
    const totalBayar = (trx.bayarCash || 0) + (trx.nominalTF || 0)
    const sisa = totalBiaya - totalBayar
    const statusBayar = sisa <= 0 ? 'LUNAS' : totalBayar === 0
      ? 'Belum Bayar' : `DP - Sisa ${formatRp(sisa)}`

    let pesan = '', judul = ''

    if (tipe === 'nota_tinggal') {
      judul = 'Nota Tinggal'
      const baris = [
        `Halo ${namaDenganSapaan(trx.sapaan, trx.namaPelanggan)},`, ``,
        `Terima kasih sudah mempercayakan perangkat Kakak kepada kami.`, ``,
        `Detail service:`,
        `- No. Service : ${trx.kodeService}`,
        `- Perangkat   : ${trx.merk}`,
        `- Keluhan     : ${trx.kerusakan}`,
      ]
      if (trx.estimasiPengerjaan) baris.push(`- Est. Waktu  : ${trx.estimasiPengerjaan}`)
      if (trx.estimasiBiaya > 0) baris.push(`- Est. Biaya  : ${formatRp(trx.estimasiBiaya)}`)
      baris.push(``, `Pantau status: https://massiveindonesia.com/cek-status-service/?nomor=${trx.kodeService}`)
      baris.push(``, `Kami akan hubungi Kakak jika ada perkembangan. Terima kasih!`)
      pesan = baris.join('\n')
    } else if (tipe === 'nota_done') {
      judul = 'Nota Done'
      const baris = [
        `Halo ${namaDenganSapaan(trx.sapaan, trx.namaPelanggan)},`, ``,
        `Perangkat ${trx.merk} Kakak sudah selesai dan siap diambil!`, ``,
        `No. Service: ${trx.kodeService}`,
      ]
      if (pekerjaan.length > 0) {
        baris.push(``, `Ringkasan Pengerjaan:`)
        pekerjaan.forEach((p, i) => {
          baris.push(`${i + 1}. ${p.subKategori || p.kategori}${p.rincian ? ` (${p.rincian})` : ''}`)
        })
      }
      baris.push(``, `Silakan datang ke toko untuk mengambil perangkat Kakak ya!`)
      pesan = baris.join('\n')
    } else if (tipe === 'nota_cancel') {
      judul = 'Nota Cancel'
      const baris = [
        `Halo ${namaDenganSapaan(trx.sapaan, trx.namaPelanggan)},`, ``,
        `Kami informasikan bahwa proses service ${trx.merk} Kakak tidak dapat dilanjutkan.`, ``,
        `No. Service: ${trx.kodeService}`, ``,
        `Silakan datang ke toko untuk mengambil kembali perangkat Kakak.`,
        `Mohon maaf atas ketidaknyamanannya. Terima kasih!`,
      ]
      pesan = baris.join('\n')
    } else if (tipe === 'nota_selesai') {
      judul = 'Nota Transaksi Selesai'
      const baris = [
        `Halo ${namaDenganSapaan(trx.sapaan, trx.namaPelanggan)},`, ``,
        `Terima kasih sudah mengambil perangkat Kakak!`, ``,
        `Ringkasan lengkap service Kakak:`, ``,
        `No. Service : ${trx.kodeService}`,
        `Perangkat   : ${trx.merk}`,
        `Keluhan Awal: ${trx.kerusakan}`,
      ]
      if (pekerjaan.length > 0) {
        baris.push(``, `Rincian Pengerjaan:`)
        pekerjaan.forEach((p, i) => {
          baris.push(`${i + 1}. ${p.subKategori || p.kategori}${p.rincian ? ` (${p.rincian})` : ''}`)
          if (p.garansi) baris.push(`   Garansi: ${p.garansi}`)
        })
        const adaGaransi = pekerjaan.filter((p) => p.garansi)
        if (adaGaransi.length > 0) {
          baris.push(``, `Catatan Garansi:`)
          adaGaransi.forEach((p) => {
            baris.push(`- ${p.subKategori || p.kategori}: ${p.garansi}`)
          })
          baris.push(`  *Berlaku untuk kerusakan yang sama, tidak berlaku jika ada kerusakan fisik baru`)
        }
      }
      baris.push(``, `Pembayaran:`)
      if (trx.bayarCash > 0) baris.push(`- Cash : ${formatRp(trx.bayarCash)}`)
      if (trx.nominalTF > 0) baris.push(`- TF   : ${formatRp(trx.nominalTF)} (${trx.bayarVia || '-'})`)
      baris.push(`- Status: ${statusBayar}`)
      baris.push(``, `Satu hal Kak, boleh kami minta pendapatnya?`, ``,
        `"Apakah pelayanan kami sudah sesuai atau masih ada yang kurang? Masukan Kakak sangat berarti untuk kami."`,
        ``, `Terima kasih sudah mempercayakan perangkat Kakak kepada kami!`,
        `— Tim Massive Service Indonesia`)
      pesan = baris.join('\n')
    }

    return { judul, pesan, noHp }
  }

  const handleUbahStatus = async (trx, statusBaru, tipNota) => {
    const updateData = { status: statusBaru }
    if (statusBaru === 'Selesai (Blm Diambil)') updateData.tanggalDone = tanggalLokal()
    if (statusBaru === 'Selesai') updateData.tanggalDiambil = tanggalLokal()
    // Selesai: hitung juga sampai kapan garansinya — yang garansinya masih
    // berjalan memang disimpan di Hot (Garansi Berjalan), yang tanpa garansi
    // menunggu dikirim ke Warm lewat Ruang Tunggu (lihat simpanArsip.js).
    const snapPekerjaan = statusBaru === 'Selesai'
      ? await getDocs(collection(db, 'transaksi', trx.id, 'pekerjaan')) : null
    if (snapPekerjaan) {
      updateData.garansiHinggaTanggal = hitungGaransiHinggaTanggal(snapPekerjaan.docs.map((p) => p.data()), updateData.tanggalDiambil)
    }
    await updateDoc(doc(db, 'transaksi', trx.id), updateData)
    // Catat Margin Toko: hanya di sini (status baru saja jadi 'Selesai'),
    // dikunci ke tanggalDiambil (bukan tanggal transaksi berjalan). Ambil
    // rincian pekerjaan untuk menjumlahkan modalTF/modalCash.
    if (snapPekerjaan) {
      let modalTF = 0, modalCash = 0
      snapPekerjaan.docs.forEach((p) => {
        const d = p.data()
        modalTF += Number(d.modalTF) || 0
        modalCash += Number(d.modalCash) || 0
      })
      await catatDeltaMargin(trx.kodeToko, updateData.tanggalDiambil, {
        masukCash: Number(trx.bayarCash) || 0,
        masukTF: Number(trx.nominalTF) || 0,
        modalTF,
        modalCash,
      })
      catatRekap({ id: trx.id, trx: { ...trx, ...updateData }, pekerjaan: snapPekerjaan.docs.map((p) => p.data()), bucketLama: bucketRekap(trx) })
    }
    if (tipNota) {
      const hasil = await buatPesan({ ...trx, ...updateData }, tipNota)
      setWaModal(hasil)
    }
  }

  const handleBukaWA = async (trx, tipe) => {
    const hasil = await buatPesan(trx, tipe)
    setWaModal(hasil)
  }

  const kirimWA = () => {
    if (!waModal) return
    window.open(`https://wa.me/${waModal.noHp}?text=${encodeURIComponent(waModal.pesan)}`, '_blank')
    setWaModal(null)
  }

  const statusBayarLabel = (trx, ringkasan) => {
    if (!ringkasan || ringkasan.jumlah === 0) return null
    const totalBayar = (trx.bayarCash || 0) + (trx.nominalTF || 0)
    const sisa = ringkasan.totalBiaya - totalBayar
    if (sisa <= 0) {
      // Belum ada pembayaran/biaya sama sekali (0 vs 0) belum tentu berarti
      // "LUNAS" — kecuali garapannya memang sudah berstatus Selesai.
      if (totalBayar === 0 && ringkasan.totalBiaya === 0 && trx.status !== 'Selesai') return null
      return { label: 'LUNAS', color: 'text-green-600 font-bold' }
    }
    if (totalBayar === 0) return { label: 'Belum Bayar', color: 'text-red-500' }
    return { label: `DP Sisa ${formatRp(sisa)}`, color: 'text-orange-500' }
  }

  // Kelompok urutan kartu untuk status "lainnya" (bukan default Aktif, bukan
  // Selesai/Batal arsip): status lain menyusul di belakang dengan urutan
  // aslinya (dari query, tanggalMasuk terbaru dulu). Diurutkan berdasarkan
  // tanggal masuk (paling lama dulu) untuk status yang lagi berjalan.
  const cocokDasar = (t) => {
    const cocokToko = filterToko === 'Semua' || t.kodeToko === filterToko
    const q = searchQuery.toLowerCase()
    const cocokSearch = !q || [t.namaPelanggan, t.noHp, t.kodeService, t.merk, t.kerusakan]
      .some((v) => v?.toLowerCase().includes(q))
    return cocokToko && cocokSearch
  }

  const urutTanggalMasuk = (list) => [...list].sort((a, b) =>
    (a.tanggalMasuk || '').localeCompare(b.tanggalMasuk || ''))

  const cocokBulanTahun = (t) => {
    const tgl = t.tanggalDiambil || t.tanggalDone || t.tanggalMasuk
    if (!tgl) return false
    const [y, m] = tgl.split('-')
    if (Number(y) !== filterTahun) return false
    // Bulan kosong ('') artinya tampilkan satu tahun penuh, tidak perlu cek bulan.
    if (filterBulan === '') return true
    return Number(m) === filterBulan
  }

  // Mode default "Aktif": dikelompokkan per KELOMPOK_AKTIF, dipisah garis.
  const kelompokAktif = filterStatus === 'Aktif'
    ? KELOMPOK_AKTIF.map((grup) =>
        urutTanggalMasuk(daftarTransaksi.filter((t) =>
          grup.includes(t.status) && cocokDasar(t))))
    : null

  // Mode status lain (termasuk Selesai/Batal arsip yang wajib pilih bulan &
  // tahun dulu, dan status individual lainnya seperti Diterima/Diambil).
  const filtered = filterStatus === 'Aktif' ? [] : daftarTransaksi
    .filter((t) => {
      if (t.status !== filterStatus) return false
      if (!cocokDasar(t)) return false
      if (STATUS_BUTUH_BULAN_TAHUN.includes(filterStatus) && !cocokBulanTahun(t)) return false
      return true
    })
    .sort((a, b) => (b.tanggalMasuk || '').localeCompare(a.tanggalMasuk || ''))

  const isRoleToko = user?.role === 'toko'
  const slotSubjudul = useSyncExternalStore(tanpaLangganan, ambilSlotSubjudul, () => null)

  // Tinggi bagian atas yang sticky (cari + filter) disimpan di variabel CSS
  // --tinggi-filter pada pembungkus halaman, supaya garis judul kelompok di HP
  // bisa menempel persis di bawahnya.
  const pengamatBagianAtas = useRef(null)
  const refBagianAtas = useCallback((el) => {
    pengamatBagianAtas.current?.disconnect()
    pengamatBagianAtas.current = null
    if (!el || typeof ResizeObserver === 'undefined') return
    const ukur = () => el.parentElement?.style.setProperty('--tinggi-filter', `${el.offsetHeight}px`)
    const ro = new ResizeObserver(ukur)
    ro.observe(el)
    ukur()
    pengamatBagianAtas.current = ro
  }, [])

  // HP: kartu untuk tampilan slot. Mode Aktif di HP punya 3 tombol kategori —
  // Masih Proses (kartu Diterima ikut di sini, tampil paling depan seperti
  // urutan desktop), Pending User, dan Pending Mitra.
  const kelompokAktifHp = filterStatus === 'Aktif'
    ? [
        { ikon: '🔧', label: 'Proses', judul: 'Masih Proses', isi: urutTerbaruDibuat([...kelompokAktif[0], ...kelompokAktif[1]]) },
        { ikon: '👤', label: 'Pending', judul: 'Pending User', isi: urutTerbaruDibuat(kelompokAktif[2].filter((t) => t.status === 'Pending (User)')) },
        { ikon: '🤝', label: 'Pending', judul: 'Pending Mitra', isi: urutTerbaruDibuat(kelompokAktif[2].filter((t) => t.status === 'Pending (Mitra)')) },
        ...STATUS_BLM_DIAMBIL.map((st) => ({
          ikon: st === 'Selesai (Blm Diambil)' ? '✅' : '❌',
          label: 'Blm diambil',
          judul: labelFilterHp(st),
          isi: urutTerbaruDibuat(daftarTransaksi.filter((t) => t.status === st && cocokDasar(t))),
        })),
      ]
    : null
  // Mode "Sudah Diambil": urut garansi yang paling cepat habis di atas
  // (sama dengan halaman Garansi Berjalan), tanpa tombol kelompok.
  const daftarDiambilHp = (daftarDiambil || [])
    .filter((t) => t.garansiHinggaTanggal >= tanggalWIB() && cocokDasar(t))
    .sort((a, b) => (a.garansiHinggaTanggal || '').localeCompare(b.garansiHinggaTanggal || ''))
  const tombolDiambilHp = [
    { ikon: '🛡️', label: 'Garansi Berjalan', judul: 'Garansi berjalan', jumlah: daftarDiambil ? daftarDiambilHp.length : null },
    { ikon: '⌛', label: 'Garansi Habis', judul: 'Garansi habis', jumlah: null },
  ]
  const modeArsipHabis = kelompokGaransiHp === 6
  const hasilArsip = (hasilCariArsip || [])
    .filter((t) => (!t.garansiHinggaTanggal || t.garansiHinggaTanggal < tanggalWIB())
      && (filterToko === 'Semua' || t.kodeToko === filterToko))
    .sort((a, b) => (b.tanggalDiambil || b.tanggalMasuk || '').localeCompare(a.tanggalDiambil || a.tanggalMasuk || ''))
  const BATAS_HASIL_ARSIP = 50
  const daftarSlotHp = modeDiambil
    ? daftarDiambilHp.map((trx) => ({ trx, grup: null }))
    : kelompokAktifHp
      ? kelompokAktifHp.flatMap((k, gi) => k.isi.map((trx) => ({ trx, grup: gi })))
      : filtered.map((trx) => ({ trx, grup: null }))
  const tombolAktifHp = kelompokAktifHp
    ? kelompokAktifHp.map(({ isi, ...k }) => ({ ...k, jumlah: isi.length }))
    : null
  // Kelompok aktif terpilih; kalau belum dipilih atau kosong, pakai kelompok
  // pertama yang ada isinya.
  const pilihAktifHp = !tombolAktifHp ? null
    : tombolAktifHp[kelompokHpMentah]?.jumlah > 0 ? kelompokHpMentah
    : Math.max(0, tombolAktifHp.findIndex((t) => t.jumlah > 0))
  const barisKelompokHp = tombolAktifHp && (
    <BarisTombolGeserHp tombol={[...tombolAktifHp, ...tombolDiambilHp]} pilih={kelompokGaransiHp ?? pilihAktifHp}
      onPilih={setKelompokHp} jumlahUtama={tombolAktifHp.length} />
  )
  const trxRincianDiDaftar = rincianHp
    ? (rincianArsip ? [...(daftarDiambil || []), ...(hasilCariArsip || [])] : daftarTransaksi).find((t) => t.id === rincianHp.id) : null
  const trxRincianHp = rincianHp && rincianHp.filter === filterStatus
    ? (rincianLangsung?.id === rincianHp.id ? rincianLangsung.trx : trxRincianDiDaftar) || null
    : null
  // Tutup rincian; kalau transaksinya sudah keluar dari tab ini (statusnya
  // berubah), beri tahu ke mana pindahnya.
  const tutupRincianHp = () => {
    const t = trxRincianHp
    const statusAwal = rincianHp?.statusAwal
    setRincianHp(null)
    setRincianLangsung(null)
    // Keluar dari daftar tab ini, atau pindah ke kelompok lain (mis. Proses -> Selesai).
    // (Arsip "Sudah Diambil" hanya dibaca, jadi tidak ada pemberitahuan.)
    if (t && !rincianArsip && (!trxRincianDiDaftar || judulKelompokHp(t.status) !== judulKelompokHp(statusAwal))) {
      const nama = (t.namaPelanggan || '').trim()
      setToastHp({
        pesan: `${nama ? `${nama}: t` : 'T'}ransaksi pindah ke ${judulKelompokHp(t.status)}`,
        kunci: Date.now(),
      })
    }
  }
  const trxEditBagianHp = editBagianHp && trxRincianHp?.id === editBagianHp.trxId ? trxRincianHp : null
  // HP: Klaim Garansi / Ulangi Proses dari arsip (Garansi berjalan / habis):
  // transaksi kembali ke Hot berstatus "Masih Proses", rincian tetap terbuka
  // dan langsung bisa diedit (pensil per bagian muncul).
  const klaimGaransiHp = async () => {
    const t = trxRincianHp
    if (!t) return
    if (!confirm('Klaim garansi / ulangi proses?\n\nTransaksi kembali ke Transaksi Aktif dengan status "Masih Proses" dan rinciannya bisa diedit lagi.')) return
    refKlaimHp.current = t.id
    try {
      let dataHot
      if (rincianWarm) dataHot = await bukaLagiDariWarmHot({ id: t.id })
      else {
        // Garansi berjalan di Hot: balik Margin Toko + status "Masih Proses".
        const dataTrx = { ...t }
        delete dataTrx.id
        await ulangStatusHot({ trx: t })
        dataHot = { ...dataTrx, status: 'Masih Proses', tanggalDone: '', tanggalDiambil: '', garansiHinggaTanggal: '' }
      }
      const r = ringkasanWarm[t.id]
      if (r) setRingkasanPekerjaan((prev) => ({ ...prev, [t.id]: r }))
      setRincianLangsung({ id: t.id, trx: { id: t.id, ...dataHot } })
      setRincianHp((prev) => (prev && prev.id === t.id ? { ...prev, sumber: 'hot', arsip: false, dari: undefined } : prev))
      setHasilCariArsip((prev) => (prev ? prev.filter((x) => x.id !== t.id) : prev))
      muatUlangPekerjaanHp(t.id)
    } catch (e) {
      alert('Gagal klaim garansi / ulangi proses: ' + e.message + '\n\nSilakan coba lagi.')
    } finally {
      refKlaimHp.current = null
    }
  }

  // HP: setelah transaksi dihapus dari rincian — tutup popup & beri tahu.
  const selesaiHapusHp = (t) => {
    setEditBagianHp(null)
    setRincianHp(null)
    setRincianLangsung(null)
    setHasilCariArsip((prev) => (prev ? prev.filter((x) => x.id !== t.id) : prev))
    const nama = (t.namaPelanggan || '').trim()
    setToastHp({ pesan: `Transaksi${nama ? ` ${nama}` : ''} dihapus`, kunci: Date.now() })
  }

  const renderKartu = (trx) => {
          const ringkasan = ringkasanPekerjaan[trx.id]
          const bayar = statusBayarLabel(trx, ringkasan)
          const isExpand = expandId === trx.id
          const belumTuntas = !STATUS_SELESAI.includes(trx.status)
          const lamaHari = belumTuntas ? hariSejakMasuk(trx.tanggalMasuk) : null

          return (
            <div key={trx.id} data-kartu-id={trx.id} onClick={(e) => ketukKartuHp(e, trx.id)}
              className={`bg-white shadow-sm rounded-lg overflow-hidden border-l-4 max-md:border-l-0 flex flex-col ${
              ringkasan?.adaRejected ? 'border-red-400' :
              ringkasan?.adaMenunggu ? 'border-yellow-400' :
              trx.status === 'Klaim Garansi' ? 'border-purple-400' :
              'border-transparent'
            }`}>
              {ringkasan?.adaRejected && (
                <div className="bg-red-500 text-white text-xs font-bold px-3 py-1 hidden md:flex items-center gap-1">
                  ⚠ Ada TF yang DITOLAK — cek Edit Eksekusi
                </div>
              )}
              {/* HP: isi kartu versi baru (ringkasan / rincian) */}
              <IsiKartuHp trx={trx} ringkasan={ringkasan} isExpand={isExpand} />
              {/* Desktop: isi kartu seperti biasa */}
              <div className="hidden md:flex px-4 py-3 flex-col flex-1">

                {/* Nama + Status — di HP kode service boleh turun ke baris bawah kalau tidak muat */}
                <div className="flex flex-wrap md:flex-nowrap justify-between items-start gap-x-1 md:gap-x-0 mb-1">
                  <div className="flex items-center gap-1.5 flex-wrap">
                    <span className="font-bold text-sm">{namaDenganSapaan(trx.sapaan, trx.namaPelanggan)}</span>
                    <span className={`text-xs px-1.5 py-0.5 rounded-full font-medium ${statusColor[trx.status] || 'bg-gray-100 text-gray-600'}`}>
                      {trx.status}
                    </span>
                    {/* Pensil di samping nama: desktop saja. Di HP pindah ke baris bawah. */}
                    <button onClick={() => mulaiEditTrx(trx)}
                      className="hidden md:inline-block md:text-[10px] text-blue-500 hover:text-blue-700" title="Edit info dasar">
                      ✏️
                    </button>
                  </div>
                  {/* Kode service: di HP pindah ke dalam "Rincian" */}
                  <div className="hidden md:flex items-center gap-1 shrink-0 md:ml-1">
                    <span className="text-xs text-gray-500 font-semibold">{trx.kodeService}</span>
                  </div>
                </div>

                {/* Alamat — di HP dipindah ke dalam "Rincian" supaya kartu lebih ringkas */}
                {(trx.alamat || trx.kecamatan || trx.kabupaten) && (
                  <div className="hidden md:block text-xs text-gray-400 mb-1">
                    {[trx.alamat, trx.kecamatan, trx.kabupaten].filter(Boolean).join(', ')}
                  </div>
                )}


                {/* Badge alert */}
                {ringkasan?.adaRejected && (
                  <div className="flex gap-1 mb-1 flex-wrap">
                    <span className="text-xs px-1.5 py-0.5 rounded-full bg-red-100 text-red-700 font-medium">⚠ TF Rejected</span>
                  </div>
                )}

                {/* Merk + Kendala */}
                <div className="text-xs mb-1.5 md:mb-2">
                  <span className="font-medium text-gray-700">{trx.merk}</span>
                  <span className="text-gray-500"> • {trx.kerusakan}</span>
                </div>

                {/* Expand — di HP tombolnya ada di baris bawah (sebelah nama karyawan) */}
                <button onClick={() => setExpandId(isExpand ? null : trx.id)}
                  className="hidden md:block text-xs text-blue-500 hover:text-blue-700 mb-2 text-left">
                  {isExpand ? '▲ Tutup Rincian' : '▼ Lihat Rincian'}
                </button>

                {isExpand && (
                  <div className="border-t pt-2 mb-2 flex flex-col gap-2">
                    <div className="md:hidden text-xs text-gray-500 font-semibold -mb-1.5">{trx.kodeService}</div>
                    <div className="text-xs text-gray-400">
                      {trx.noHp} • {trx.tanggalMasuk}
                    </div>
                    {(trx.alamat || trx.kecamatan || trx.kabupaten) && (
                      <div className="md:hidden text-xs text-gray-400 -mt-1.5">
                        {[trx.alamat, trx.kecamatan, trx.kabupaten].filter(Boolean).join(', ')}
                      </div>
                    )}
                    <div className="md:hidden text-xs text-gray-400 -mt-1.5">👤 PIC {trx.karyawan || '-'}</div>
                    {(trx.riwayatKerusakan || trx.riwayatService || trx.hasilPengecekan || trx.analisaMesin ||
                      trx.estimasiPengerjaan || formatEstimasiBiaya(trx)) && (
                      <div className="bg-blue-50 rounded p-2 text-xs flex flex-col gap-0.5">
                        {trx.riwayatKerusakan && <p>⚡ {trx.riwayatKerusakan}</p>}
                        {trx.riwayatService && <p>🔩 {trx.riwayatService}</p>}
                        {trx.hasilPengecekan && <p>🔍 Analisa fisik: {trx.hasilPengecekan}</p>}
                        {trx.analisaMesin && <p>⚙️ Analisa mesin: {trx.analisaMesin}</p>}
                        {trx.estimasiPengerjaan && <p>⏱ Lama disepakati: {trx.estimasiPengerjaan}</p>}
                        {formatEstimasiBiaya(trx) && <p>💰 Biaya disepakati: {formatEstimasiBiaya(trx)}</p>}
                      </div>
                    )}
                    {ringkasan?.pekerjaan?.length > 0 && (
                      <div className="flex flex-col gap-1">
                        {ringkasan.pekerjaan.map((p) => (
                          <div key={p.id} className={`bg-gray-50 rounded p-2 text-xs border-l-2 ${
                            p.statusApproval === 'Rejected' ? 'border-l-red-400' :
                            (p.modalTF > 0 && (p.statusApproval || 'Menunggu Approval') === 'Menunggu Approval') ? 'border-l-yellow-400' : 'border-l-transparent'
                          }`}>
                            <div className="flex justify-between items-start mb-1">
                              <div>
                                <p className="font-semibold">{p.subKategori || p.kategori}</p>
                                <p className="text-gray-400">{p.kategori} • {p.teknisi}</p>
                                {p.rincian && <p className="text-gray-400">{p.rincian}</p>}
                                {p.garansi && <p className="text-gray-500">Garansi: {p.garansi}</p>}
                              </div>
                              <div className="text-right shrink-0 ml-2">
                                <p className="font-bold">{formatRp(p.biayaDeal)}</p>
                                <p className="text-green-600">{formatRp(p.margin)}</p>
                              </div>
                            </div>
                            <div className="flex flex-wrap gap-1.5 items-center border-t border-gray-200 pt-1">
                              <span className={p.modalTF > 0 ? 'text-orange-600' : 'text-gray-400'}>
                                TF: {formatRp(p.modalTF || 0)}{p.tanggalTF && ` (${p.tanggalTF})`}
                              </span>
                              <span className={p.modalCash > 0 ? 'text-orange-600' : 'text-gray-400'}>
                                Cash: {formatRp(p.modalCash || 0)}
                              </span>
                              {(!p.modalTF || p.modalTF === 0) && (!p.modalCash || p.modalCash === 0) && (
                                <span className="text-gray-400 italic">Tidak ada modal</span>
                              )}
                              {p.modalTF > 0 && (
                                <span className={`px-1.5 py-0.5 rounded-full font-medium ${approvalColor[p.statusApproval] || approvalColor['Menunggu Approval']}`}>
                                  {p.statusApproval || 'Menunggu Approval'}
                                </span>
                              )}
                              {p.statusApproval === 'Rejected' && p.alasanReject && (
                                <span className="text-red-600">— {p.alasanReject}</span>
                              )}
                            </div>
                          </div>
                        ))}
                      </div>
                    )}
                  </div>
                )}

                {/* Tombol aksi — selalu di bawah */}
                <div className="border-t pt-2 mt-auto flex flex-col gap-1.5">
                  {(belumTuntas && lamaHari !== null) || (!ringkasan?.adaRejected && ringkasan?.adaMenunggu) || bayar ? (
                    <div className="flex flex-wrap items-center gap-1.5">
                      {belumTuntas && lamaHari !== null && (
                        <span className={`text-xs px-1.5 py-0.5 rounded-full font-medium ${
                          lamaHari >= 7 ? 'bg-red-100 text-red-700' :
                          lamaHari >= 3 ? 'bg-yellow-100 text-yellow-700' :
                          'bg-gray-100 text-gray-500'
                        }`}>
                          ⏳ {formatLamaHari(lamaHari)}
                        </span>
                      )}
                      {!ringkasan?.adaRejected && ringkasan?.adaMenunggu && (
                        <span className="text-xs px-1.5 py-0.5 rounded-full bg-yellow-100 text-yellow-700 font-medium">⏳ TF Menunggu</span>
                      )}
                      {bayar && (
                        <span className={`text-xs px-1.5 py-0.5 rounded-full font-medium ${
                          bayar.label === 'LUNAS' ? 'bg-gray-100 text-gray-500' :
                          bayar.label === 'Belum Bayar' ? 'bg-red-100 text-red-700' :
                          'bg-orange-100 text-orange-700'
                        }`}>
                          💰 {bayar.label}
                        </span>
                      )}
                    </div>
                  ) : null}
                  <div className="border-t pt-1.5 flex justify-between items-center">
                    {/* PIC (penanggung jawab): di HP pindah ke dalam "Rincian" */}
                    <span className="hidden md:inline text-xs text-gray-500">👤 {trx.karyawan || '-'}</span>
                    {/* HP: tombol edit info dasar (pensil) di kiri Edit Eksekusi */}
                    <button onClick={() => mulaiEditTrx(trx)} title="Edit info dasar"
                      className="md:hidden ml-auto text-xs px-3 py-2 rounded bg-gray-100 text-gray-600">
                      ✏️ Edit Info
                    </button>
                    <button onClick={() => window.location.href = `/transaksi/${trx.id}`}
                      className="max-md:ml-2 md:ml-auto text-xs px-3 py-2 md:px-2 md:py-1 rounded bg-gray-100 text-gray-600 hover:bg-gray-200">
                      🛠️ Edit Eksekusi
                    </button>
                  </div>
                </div>
              </div>
            </div>
          )
  }

  return (
    <div className="p-3 md:p-4 max-w-screen-2xl mx-auto">
      {waModal && (
        <WAModal judul={waModal.judul} pesan={waModal.pesan}
          onKirim={kirimWA} onTutup={() => setWaModal(null)} />
      )}

      {/* Form — ditampilkan sebagai popup, baik untuk transaksi baru maupun edit */}
      {showForm && (
        <div className="fixed inset-0 bg-black bg-opacity-50 max-sm:bg-black/50 flex items-end sm:items-center justify-center z-50 p-0 sm:p-4"
          onClick={batalForm}>
        <div className="bg-white max-md:text-gray-900 shadow-xl rounded-t-xl sm:rounded-lg p-4 sm:mb-4 w-full max-w-3xl max-h-[92vh] sm:max-h-[90vh] overflow-y-auto"
          onClick={(e) => e.stopPropagation()}>
          <div className="flex flex-col gap-3">
            <div className="flex justify-between items-center -mb-1">
              <p className="font-bold text-sm">
                {editingTrxId ? '✏️ Edit Info Dasar Garapan' : '+ Transaksi Baru'}
              </p>
              <button onClick={batalForm} className="text-gray-400 hover:text-gray-600 text-xl leading-none">×</button>
            </div>
            <p className="text-[11px] font-bold uppercase tracking-wide text-blue-600 -mb-1">Transaksi</p>
            <div className="grid grid-cols-2 md:grid-cols-3 gap-2">
              <div>
                <label className="text-xs text-gray-500 mb-1 block">PIC</label>
                <select name="karyawan" value={form.karyawan}
                  onChange={handleChange} className="border rounded px-2 py-1.5 w-full text-sm">
                  {/* Semua karyawan ditampilkan, tidak dibatasi hanya milik toko ini —
                      supaya karyawan lintas toko bisa saling bantu/menginput. */}
                  {urutkanKaryawan(daftarKaryawan)
                    .map((k) => (
                      <option key={k.id} value={k.namaPanggilan || k.nama}>
                        {k.namaPanggilan || k.nama}{k.jabatan ? ` (${k.jabatan})` : ''}
                      </option>
                    ))}
                </select>
              </div>
              {!isRoleToko && (
                <div>
                  <label className="text-xs text-gray-500 mb-1 block">Toko</label>
                  <select name="kodeToko" value={form.kodeToko}
                    onChange={handleChange} className="border rounded px-2 py-1.5 w-full text-sm">
                    {daftarToko.map((t) => (
                      <option key={t.id} value={t.kode}>{t.kode}</option>
                    ))}
                  </select>
                </div>
              )}
              <div>
                <label className="text-xs text-gray-500 mb-1 block">Tanggal Masuk</label>
                <input name="tanggalMasuk" type="date"
                  value={form.tanggalMasuk} onChange={handleChange}
                  disabled={!!editingTrxId}
                  title={editingTrxId ? 'Tanggal Masuk tidak bisa diubah setelah transaksi dibuat' : ''}
                  className={`border rounded px-2 py-1.5 w-full text-sm ${editingTrxId ? 'bg-gray-100 text-gray-400 cursor-not-allowed' : ''}`} />
              </div>
            </div>
            <p className="text-[11px] font-bold uppercase tracking-wide text-blue-600 -mb-1 pt-2 border-t border-gray-100">Pemilik</p>
            <div className="grid grid-cols-1 md:grid-cols-3 gap-2">
              <div>
                <label className="text-xs text-gray-500 mb-1 block">Nama Pelanggan</label>
                <div className="flex gap-1">
                  <select name="sapaan" value={form.sapaan}
                    onChange={handleChange}
                    className="border rounded px-1 py-1.5 text-sm w-20 shrink-0">
                    {SAPAAN_LIST.map((s) => <option key={s} value={s}>{s}</option>)}
                  </select>
                  <input name="namaPelanggan" type="text" placeholder="Nama"
                    value={form.namaPelanggan} onChange={handleChange}
                    disabled={!!editingTrxId}
                    title={editingTrxId ? 'Nama Pelanggan tidak bisa diubah setelah transaksi dibuat' : ''}
                    className={`border rounded px-2 py-1.5 w-full text-sm ${editingTrxId ? 'bg-gray-100 text-gray-400 cursor-not-allowed' : ''}`} />
                </div>
              </div>
              <div>
                <label className="text-xs text-gray-500 mb-1 block">No WA</label>
                <input name="noHp" type="text" inputMode="tel" placeholder="08xx (boleh kosong)"
                  value={form.noHp} onChange={handleChange}
                  className="border rounded px-2 py-1.5 w-full text-sm" />
              </div>
              <div>
                <label className="text-xs text-gray-500 mb-1 block">Alamat</label>
                <input name="alamat" type="text" placeholder="Nama jalan, RT/RW, dsb"
                  value={form.alamat} onChange={handleChange}
                  className="border rounded px-2 py-1.5 w-full text-sm" />
              </div>
            </div>
            <div className="grid grid-cols-2 md:grid-cols-4 gap-2">
              <div>
                <label className="text-xs text-gray-500 mb-1 block">Kecamatan</label>
                <input name="kecamatan" type="text" placeholder="Kecamatan"
                  value={form.kecamatan} onChange={handleChange}
                  readOnly={isLokal}
                  className={`border rounded px-2 py-1.5 w-full text-sm ${isLokal ? 'bg-gray-100' : ''}`} />
              </div>
              <div>
                <label className="text-xs text-gray-500 mb-1 block">Kabupaten</label>
                <input name="kabupaten" type="text" placeholder="Kabupaten"
                  value={form.kabupaten} onChange={handleChange}
                  readOnly={isLokal}
                  className={`border rounded px-2 py-1.5 w-full text-sm ${isLokal ? 'bg-gray-100' : ''}`} />
              </div>
            </div>
            <div className="flex items-center gap-2">
              <input type="checkbox" id="lokal" checked={isLokal}
                onChange={(e) => handleLokal(e.target.checked)} className="w-3.5 h-3.5" />
              <label htmlFor="lokal" className="text-xs text-gray-600">Lokal Mranggen, Demak</label>
            </div>
            {/* Unit, Keluhan, Hasil Analisa — susunan sama dengan rincian HP. */}
            <p className="text-[11px] font-bold uppercase tracking-wide text-blue-600 -mb-1 pt-2 border-t border-gray-100">Unit</p>
            <div className="grid grid-cols-1 gap-3 md:gap-2 md:grid-cols-3 items-start">
              <div>
                <label className="text-xs text-gray-500 mb-1 block">Merk / Tipe</label>
                <input name="merk" type="text" placeholder="Samsung A52"
                  value={form.merk} onChange={handleChange} className="border rounded px-2 py-1.5 w-full text-sm" />
              </div>
              <div>
                <label className="text-xs text-gray-500 mb-1 block">Jenis Unit</label>
                <select name="jenisUnit" value={form.jenisUnit} onChange={handleChange} className="border rounded px-2 py-1.5 w-full text-sm">
                  {jenisUnitList.map((j) => <option key={j} value={j}>{j}</option>)}
                </select>
              </div>
              <div>
                <label className="text-xs text-gray-500 mb-1 block">Kelengkapan</label>
                <PilihKelengkapan key={editingTrxId || 'baru'} jenisUnit={form.jenisUnit} value={form.kelengkapan}
                  kelasPemicu="border rounded px-2 py-1.5 text-sm bg-white"
                  onChange={(v) => setForm((f) => ({ ...f, kelengkapan: v }))} />
              </div>
            </div>
            <p className="text-[11px] font-bold uppercase tracking-wide text-blue-600 -mb-1 pt-2 border-t border-gray-100">Keluhan</p>
            <div className="grid grid-cols-1 gap-3 md:gap-2 md:grid-cols-2">
              <div>
                <label className="text-xs text-gray-500 mb-1 block">Cerita Sebelum Rusak</label>
                <textarea name="kerusakan" placeholder="LCD pecah setelah jatuh dari motor..."
                  value={form.kerusakan} onChange={handleChange}
                  rows={3} className="border rounded px-2 py-1.5 w-full text-sm resize-none block" />
              </div>
              <div>
                <label className="text-xs text-gray-500 mb-1 block">Riwayat Service</label>
                <textarea name="riwayatService" placeholder="Pernah service sebelumnya..."
                  value={form.riwayatService} onChange={handleChange}
                  rows={3} className="border rounded px-2 py-1.5 w-full text-sm resize-none block" />
              </div>
            </div>
            <p className="text-[11px] font-bold uppercase tracking-wide text-blue-600 -mb-1 pt-2 border-t border-gray-100">Hasil Analisa</p>
            <div className="grid grid-cols-1 gap-3 md:gap-2 md:grid-cols-2">
              <div>
                <label className="text-xs text-gray-500 mb-1 block">Analisa Fisik</label>
                <textarea name="hasilPengecekan" placeholder="LCD masih hidup..."
                  value={form.hasilPengecekan} onChange={handleChange}
                  rows={2} className="border rounded px-2 py-1.5 w-full text-sm resize-none block" />
              </div>
              <div>
                <label className="text-xs text-gray-500 mb-1 block">Analisa Mesin</label>
                <textarea name="analisaMesin" placeholder="Short di jalur VBAT..."
                  value={form.analisaMesin} onChange={handleChange}
                  rows={2} className="border rounded px-2 py-1.5 w-full text-sm resize-none block" />
              </div>
              <div>
                <label className="text-xs text-gray-500 mb-1 block">Lama Disepakati</label>
                <div className="flex gap-2">
                  <input name="estimasiPengerjaanAngka" type="text" placeholder="1-2"
                    value={form.estimasiPengerjaanAngka} onChange={handleChange}
                    className="border rounded px-2 py-1.5 w-24 shrink-0 text-sm" />
                  <select name="estimasiPengerjaanSatuan" value={form.estimasiPengerjaanSatuan}
                    onChange={handleChange} className="border rounded px-2 py-1.5 w-full text-sm">
                    {SATUAN_PENGERJAAN_LIST.map((s) => <option key={s} value={s}>{s}</option>)}
                  </select>
                </div>
              </div>
              <div>
                <label className="text-xs text-gray-500 mb-1 block">Biaya Disepakati (Rp)</label>
                <div className="flex gap-2 items-center">
                  <input type="text" inputMode="numeric" placeholder="200.000"
                    value={formatAngka(form.estimasiBiayaMin)}
                    onChange={(e) => setForm((f) => ({ ...f, estimasiBiayaMin: parseAngka(e.target.value) }))}
                    className="border rounded px-2 py-1.5 w-full text-sm min-w-0" />
                  <span className="text-gray-400 text-xs shrink-0">-</span>
                  <input type="text" inputMode="numeric" placeholder="300.000"
                    value={formatAngka(form.estimasiBiayaMax)}
                    onChange={(e) => setForm((f) => ({ ...f, estimasiBiayaMax: parseAngka(e.target.value) }))}
                    className="border rounded px-2 py-1.5 w-full text-sm min-w-0" />
                </div>
              </div>
            </div>
            <button onClick={tambahTransaksi}
              className="bg-blue-600 text-white rounded px-4 py-2 text-sm hover:bg-blue-700">
              {editingTrxId ? 'Simpan Perubahan' : 'Simpan Transaksi'}
            </button>
          </div>
        </div>
        </div>
      )}

      {/* HP: dropdown status (dan toko untuk owner) tampil kecil di bawah judul
          bar atas — dikirim lewat portal ke slot di layout. */}
      {slotSubjudul && !isRoleToko && createPortal(
        <div className="md:hidden flex items-center gap-1.5 text-[13px] min-w-0">
          <PilihanHp value={filterToko} onChange={setFilterToko} ariaLabel="Filter toko"
            opsi={[{ value: 'Semua', label: 'Semua Toko' }, ...daftarToko.map((t) => ({ value: t.kode, label: `Toko ${t.kode}` }))]} />
        </div>,
        slotSubjudul,
      )}


      {/* Bagian atas (judul, cari, filter). Di HP dikunci di atas (sticky) supaya
          tetap terlihat saat daftar kartu digulir. Desktop: tetap seperti biasa. */}
      <div ref={refBagianAtas} className="max-md:hidden">
        {/* Header — di HP judul disembunyikan; tombol "+" pindah ke sebelah kolom cari */}
        <div className="hidden md:flex justify-between items-center mb-3">
          <h1 className="text-xl font-bold">Transaksi Service</h1>
          <button onClick={() => setShowForm(true)}
            className="bg-blue-600 text-white rounded px-3 py-1.5 text-sm hover:bg-blue-700">
            + Transaksi Baru
          </button>
        </div>

        {/* Filter + Search */}
        <div className="flex gap-2 md:mb-3 flex-wrap">
          <input type="text"
            placeholder="Cari nama, no HP, kode, merk, kerusakan..."
            value={searchQuery}
            onChange={(e) => setSearchQuery(e.target.value)}
            className="max-md:hidden border rounded px-3 py-1.5 text-sm flex-1 min-w-48" />
          {!isRoleToko && (
            <select value={filterToko} onChange={(e) => setFilterToko(e.target.value)}
              className="border rounded px-3 py-1.5 text-sm">
              <option value="Semua">Semua Toko</option>
              {daftarToko.map((t) => <option key={t.id} value={t.kode}>{t.kode}</option>)}
            </select>
          )}
          <div className="hidden md:flex gap-1.5">
            {['Aktif', 'Selesai (Blm Diambil)', 'Batal (Blm Diambil)'].map((s) => (
              <button key={s} onClick={() => setFilterStatus(s)}
                className={`flex items-center gap-1.5 rounded px-3 py-1.5 text-sm font-medium border shrink-0 whitespace-nowrap ${
                  filterStatus === s
                    ? 'bg-blue-600 text-white border-blue-600'
                    : 'bg-white text-gray-600 border-gray-200 hover:bg-gray-50'
                }`}>
                {s}
                <span className={`text-xs px-1.5 py-0.5 rounded-full font-semibold ${
                  filterStatus === s ? 'bg-white/20 text-white' : 'bg-gray-100 text-gray-500'
                }`}>
                  {jumlahPerTombol[s] ?? '…'}
                </span>
              </button>
            ))}
          </div>
          {STATUS_BUTUH_BULAN_TAHUN.includes(filterStatus) && (
            <>
              <select value={filterBulan} onChange={(e) => setFilterBulan(e.target.value === '' ? '' : Number(e.target.value))}
                className="border rounded px-3 py-1.5 text-sm">
                <option value="">Semua Bulan</option>
                {BULAN_LIST.map((nama, i) => <option key={nama} value={i + 1}>{nama}</option>)}
              </select>
              <select value={filterTahun} onChange={(e) => setFilterTahun(Number(e.target.value))}
                className="border rounded px-3 py-1.5 text-sm">
                {Array.from({ length: 6 }, (_, i) => Number(tanggalLokal().slice(0, 4)) - i)
                  .map((th) => <option key={th} value={th}>{th}</option>)}
              </select>
            </>
          )}
          <span className="hidden md:inline text-xs text-gray-400 self-center">
            {filterStatus === 'Aktif'
              ? kelompokAktif.reduce((total, grup) => total + grup.length, 0)
              : filtered.length} transaksi
          </span>
        </div>
      </div>

      {/* HP: kartu model mesin slot + pop up rincian */}
      {modeArsipHabis ? (
        <div className="md:hidden fixed inset-x-0 z-10 flex flex-col bg-[#f1f5f9]"
          style={{ top: 'var(--tinggi-atas, 52px)', bottom: 'var(--tinggi-bawah, 0px)' }}>
          {barisKelompokHp}
          <form className="shrink-0 px-3 pt-1.5 pb-2" onSubmit={(e) => { e.preventDefault(); cariArsipSekarang() }}>
            <div className="flex items-center gap-2 h-11 pl-3 pr-1 bg-white rounded-xl border border-gray-200 focus-within:border-blue-400">
              <svg viewBox="0 0 20 20" fill="none" stroke="currentColor" strokeWidth="2" className="w-5 h-5 shrink-0 text-gray-400" aria-hidden="true">
                <circle cx="8.5" cy="8.5" r="5.5" /><path d="M13 13l4 4" strokeLinecap="round" />
              </svg>
              <input ref={refInputArsip} type="text" inputMode="search" enterKeyHint="search" value={cariArsip}
                onChange={(e) => setCariArsip(e.target.value)}
                placeholder="Cari nama, no HP, kode, merk..." aria-label="Cari garansi habis"
                className="flex-1 min-w-0 h-10 outline-none text-gray-800 bg-transparent" />
              {cariArsip && (
                <button type="button" onClick={() => { setCariArsip(''); refInputArsip.current?.focus() }} aria-label="Hapus pencarian"
                  className="shrink-0 w-9 h-9 flex items-center justify-center text-gray-400">✕</button>
              )}
              <button type="submit" disabled={cariArsip.trim().length < 2}
                className="shrink-0 h-9 px-3 rounded-lg bg-blue-600 text-white text-[13px] font-medium disabled:bg-gray-200 disabled:text-gray-400">
                Cari
              </button>
            </div>
            <p className="px-1 pt-1 text-[11px] text-gray-400">Cocokkan awal nama, merk, atau no HP. Tekan Enter / Cari.</p>
          </form>
          <div className="flex-1 min-h-0 overflow-y-auto overscroll-contain px-3 pb-4">
            {statusCariArsip === 'memuat' ? (
              <p className="px-2 py-8 text-sm text-gray-400 text-center">Mencari “{kataCariArsip}”…</p>
            ) : statusCariArsip === 'gagal' ? (
              <p className="px-2 py-8 text-sm text-red-500 text-center">Gagal mencari. Coba tekan Cari lagi.</p>
            ) : hasilCariArsip === null ? (
              <p className="px-2 py-8 text-sm text-gray-400 text-center">Ketik nama, merk, atau no HP, lalu tekan Enter untuk mencari transaksi yang garansinya sudah habis.</p>
            ) : hasilArsip.length === 0 ? (
              <p className="px-2 py-8 text-sm text-gray-400 text-center">Tidak ada transaksi yang cocok dengan “{kataCariArsip}”.</p>
            ) : (
              <>
                <div className="bg-white rounded-xl shadow-sm overflow-hidden divide-y">
                  {hasilArsip.slice(0, BATAS_HASIL_ARSIP).map((t) => (
                    <button key={t.id} type="button"
                      onClick={() => {
                        muatRingkasanWarm([t.id])
                        setRincianHp({ id: t.id, filter: filterStatus, statusAwal: t.status, sumber: 'warm', arsip: true, dari: 'garansi-habis' })
                      }}
                      className="w-full text-left px-4 py-2.5 active:bg-gray-50">
                      <div className="flex items-center justify-between gap-2">
                        <span className="font-semibold text-sm text-gray-900 truncate">{namaDenganSapaan(t.sapaan, t.namaPelanggan)}</span>
                        <span className={`shrink-0 text-xs px-1.5 py-0.5 rounded-full font-medium ${statusColor[t.status] || 'bg-gray-100 text-gray-600'}`}>{t.status}</span>
                      </div>
                      <div className="text-xs text-gray-600 truncate">
                        <span className="font-medium text-gray-700">{t.merk || '-'}</span>{t.kerusakan ? ` • ${t.kerusakan}` : ''}
                      </div>
                      <div className="text-[11px] leading-snug text-gray-400">
                        {t.kodeService}
                        {t.tanggalDiambil ? ` · Diambil ${tglIndo(t.tanggalDiambil)}` : ''}
                        {t.garansiHinggaTanggal ? ` · Garansi habis ${tglIndo(t.garansiHinggaTanggal)}` : ' · Tanpa garansi'}
                      </div>
                    </button>
                  ))}
                </div>
                <p className="px-2 pt-2 text-xs text-gray-400 text-center">
                  {hasilArsip.length > BATAS_HASIL_ARSIP
                    ? `Menampilkan ${BATAS_HASIL_ARSIP} dari ${hasilArsip.length} hasil untuk “${kataCariArsip}” — perjelas pencarian.`
                    : `${hasilArsip.length} hasil untuk “${kataCariArsip}”`}
                </p>
              </>
            )}
          </div>
        </div>
      ) : (
      <SlotHp daftar={daftarSlotHp} grupPilih={modeDiambil ? null : pilihAktifHp} atas={barisKelompokHp}
        ringkasanPekerjaan={modeDiambil ? ringkasanWarm : ringkasanPekerjaan}
        onFokusTrx={modeDiambil ? muatRingkasanWarm : undefined}
        onBukaRincian={(trx) => setRincianHp(modeDiambil
          ? { id: trx.id, filter: filterStatus, statusAwal: trx.status, sumber: trx._sumber || 'warm', arsip: true }
          : { id: trx.id, filter: filterStatus, statusAwal: trx.status, sumber: 'hot' })} />
      )}
      {trxRincianHp && (
        <PopupRincianHp trx={trxRincianHp}
          ringkasan={(rincianArsip ? ringkasanWarm : ringkasanPekerjaan)[trxRincianHp.id]}
          onTutup={tutupRincianHp}
          // Arsip (sudah diambil) hanya dibaca; untuk mengubah, tekan
          // "Klaim Garansi / Ulangi Proses" (kembali ke Hot, lalu bisa diedit).
          onEditBagian={rincianArsip ? undefined : (jenis, pekerjaan) => setEditBagianHp({ jenis, trxId: trxRincianHp.id, pekerjaanId: pekerjaan?.id })}
          onKlaimGaransi={rincianArsip ? klaimGaransiHp : undefined}
          onHapus={() => setEditBagianHp({ jenis: 'hapus', trxId: trxRincianHp.id })} />
      )}
      {toastHp && (
        <div key={toastHp.kunci} role="status"
          className="md:hidden fixed left-1/2 -translate-x-1/2 bottom-[calc(var(--tinggi-bawah,0px)+1.5rem)] z-[80] max-w-[calc(100%-2rem)] w-max px-4 py-2.5 rounded-2xl bg-gray-900/90 text-white text-[13px] font-medium shadow-lg text-center leading-snug">
          {toastHp.pesan}
        </div>
      )}
      {notaHp && (
        <NotaModal trx={notaHp.trx} pekerjaan={notaHp.pekerjaan} toko={notaHp.toko}
          judulHp="✅ Unit diambil — nota siap dikirim" onTutup={() => setNotaHp(null)} />
      )}
      {trxEditBagianHp && (
        <EditBagianHp key={`${editBagianHp.jenis}-${editBagianHp.trxId}-${editBagianHp.pekerjaanId || ''}`}
          edit={editBagianHp} trx={trxEditBagianHp} ringkasan={ringkasanPekerjaan[trxEditBagianHp.id]}
          daftarKaryawan={daftarKaryawan}
          sumber={rincianWarm ? 'warm' : 'hot'} onTerhapus={selesaiHapusHp}
          onTutup={() => setEditBagianHp(null)}
          onNotaSelesai={bukaNotaSelesaiHp}
          onPekerjaanBerubah={() => muatUlangPekerjaanHp(trxEditBagianHp.id)} />
      )}

      {/* Daftar Transaksi — lebar kartu pakem 370px, jumlah kolom menyesuaikan lebar layar.
          Di HP diganti tampilan slot di atas. */}
      <div className="max-md:hidden">
      {filterStatus === 'Aktif' ? (
        kelompokAktif.every((grup) => grup.length === 0) ? (
          <div className="bg-white shadow rounded-lg p-8 text-center text-gray-400 text-sm">
            Belum ada transaksi.
          </div>
        ) : (
          kelompokAktif.map((grup, idx) => {
            if (grup.length === 0) return null
            // Urutan garis di antara kelompok yang tampil — di HP garis yang sudah
            // terlewati tetap menempel bertumpuk di atas (masing-masing 36px).
            const urutanGaris = kelompokAktif.slice(0, idx).filter((g) => g.length > 0).length
            return (
            <Fragment key={idx}>
              {/* Garis pemisah + tombol minimize. Di HP: ada judul kelompoknya,
                  muncul juga untuk kelompok pertama, dan tetap menempel (sticky)
                  bertumpuk di bawah bagian atas walaupun kartunya sudah lewat.
                  Desktop: tetap seperti biasa (hanya garis, mulai kelompok ke-2). */}
              <div className={`${idx > 0 ? 'flex mt-1 md:mt-4' : 'flex md:hidden'} items-center gap-2 h-9 md:h-auto mb-2 md:mb-3 sticky z-10 -mx-3 px-3 bg-[#f1f5f9] md:static md:z-auto md:mx-0 md:px-0 md:bg-transparent`}
                style={{ top: `calc(var(--tinggi-atas, 52px) + var(--tinggi-filter, 0px) + ${urutanGaris * 36}px)` }}>
                <span className="md:hidden shrink-0 flex items-center text-sm font-semibold text-gray-700">
                  <span className="w-2.5 h-2.5 rounded-full mr-2" style={{ background: WARNA_KELOMPOK_AKTIF[idx] }} />
                  {LABEL_KELOMPOK_AKTIF[idx]}
                  <span className="ml-1.5 text-xs font-semibold px-1.5 py-0.5 rounded-full bg-gray-200 text-gray-500">{grup.length}</span>
                </span>
                <div className="flex-1 border-t max-md:border-gray-300" />
                <button
                  onClick={() => toggleGrupTersembunyi(idx)}
                  className="text-xs text-gray-400 hover:text-gray-600 shrink-0 px-1 py-1 md:py-0"
                >
                  {grupTersembunyi.has(idx) ? '˅' : '˄'}
                </button>
              </div>
              {!grupTersembunyi.has(idx) && (
                <div className="grid gap-3 items-start grid-cols-1 md:grid-cols-[repeat(auto-fill,480px)]">
                  {grup.map(renderKartu)}
                </div>
              )}
            </Fragment>
            )
          })
        )
      ) : (
        <div className="grid gap-3 items-start grid-cols-1 md:grid-cols-[repeat(auto-fill,480px)]">
          {filtered.length === 0 ? (
            <div className="col-span-full bg-white shadow rounded-lg p-8 text-center text-gray-400 text-sm">
              Belum ada transaksi.
            </div>
          ) : (
            filtered.map(renderKartu)
          )}
        </div>
      )}
      </div>
    </div>
  )
}