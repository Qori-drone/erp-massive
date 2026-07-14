'use client'

import { useState, useEffect, useRef } from 'react'
import { useParams, useRouter } from 'next/navigation'
import { db } from '@/lib/firebase'
import {
  doc, getDoc, updateDoc, addDoc, deleteDoc,
  collection, onSnapshot, query, orderBy, getDocs, where
} from 'firebase/firestore'
import {
  NOTA_CSS, bangunHtmlNota, siapkanPesanNotaWA,
  grayscaleLogoEl, muatHtml2Canvas, cetakGambarViaIframe,
} from '@/lib/notaPDF'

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
const formatAngka = (nilai) => {
  if (!nilai && nilai !== 0) return ''
  return Number(nilai.toString().replace(/\D/g, '')).toLocaleString('id-ID')
}
const parseAngka = (nilai) =>
  nilai.toString().replace(/\./g, '').replace(/\D/g, '')

const statusList = [
  'Diterima', 'Masih Proses', 'Pending (Mitra)', 'Pending (User)', 'Klaim Garansi',
  'Selesai (Blm Diambil)', 'Batal (Blm Diambil)', 'Selesai', 'Batal'
]

// Filter bulan "selesai/batal" hanya relevan untuk status yang BENAR-BENAR
// sudah tuntas (sudah diambil pelanggan) — status "(Blm Diambil)" masih
// menunggu, jadi tidak boleh ikut disaring/dibatasi oleh bulan.
const STATUS_SELESAI = ['Selesai', 'Batal']
const STATUS_DEFAULT_FILTER = [
  'Diterima', 'Masih Proses', 'Pending (Mitra)', 'Pending (User)', 'Klaim Garansi'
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

const formPekerjaanKosong = {
  teknisi: '', kategori: '', subKategori: '',
  rincian: '', garansi: '', tanggalSelesai: '',
  modalTF: '', tanggalTF: '', modalCash: '', biayaDeal: '',
}

function Modal({ judul, onTutup, children }) {
  return (
    <div className="fixed inset-0 bg-black bg-opacity-50 flex items-center justify-center z-50 p-4"
      onClick={onTutup}>
      <div className="bg-white rounded-xl shadow-xl w-full max-w-xl max-h-[90vh] overflow-y-auto"
        onClick={(e) => e.stopPropagation()}>
        <div className="flex justify-between items-center px-5 py-3 border-b sticky top-0 bg-white">
          <h3 className="font-bold text-sm">{judul}</h3>
          <button onClick={onTutup} className="text-gray-400 hover:text-gray-600 text-xl leading-none">×</button>
        </div>
        <div className="px-5 py-4">{children}</div>
      </div>
    </div>
  )
}

function WAModal({ judul, pesan, noHp, onTutup }) {
  const [labelCopyLink, setLabelCopyLink] = useState('')
  const link = `https://wa.me/${noHp}?text=${encodeURIComponent(pesan)}`

  const salinLink = async () => {
    try {
      await navigator.clipboard.writeText(link)
      setLabelCopyLink('Tersalin!')
      setTimeout(() => setLabelCopyLink(''), 1500)
    } catch (e) {
      alert('Gagal menyalin link.')
    }
  }

  return (
    <div className="fixed inset-0 bg-black bg-opacity-60 flex items-center justify-center z-50 p-4"
      onClick={onTutup}>
      <div className="bg-white rounded-lg shadow-xl max-w-lg w-full max-h-[90vh] overflow-y-auto"
        onClick={(e) => e.stopPropagation()}>
        <div className="p-4">
          <div className="flex justify-between items-center mb-1.5">
            <label className="text-xs text-gray-500 block">Pesan WA ({noHp})</label>
            <button onClick={onTutup} className="text-gray-400 hover:text-gray-600 text-xl leading-none">×</button>
          </div>
          <div className="bg-green-50 border border-green-200 rounded-lg p-3 text-sm whitespace-pre-wrap font-mono leading-relaxed">
            {pesan}
          </div>
        </div>
        <div className="p-4 pt-0 flex gap-2">
          <a href={link} target="_blank" rel="noopener noreferrer" onClick={onTutup}
            className="flex-1 text-center bg-green-500 text-white rounded px-4 py-2 text-sm font-medium hover:bg-green-600">
            📤 Menuju Link WA
          </a>
          <button onClick={salinLink}
            className="flex-1 bg-gray-100 text-gray-700 rounded px-4 py-2 text-sm font-medium hover:bg-gray-200">
            🔗 {labelCopyLink || 'Copy Link WA'}
          </button>
        </div>
      </div>
    </div>
  )
}

function TombolStatusSaja({ trx, onUbahStatus, onUlangStatus }) {
  const s = trx.status
  const bisa = (arr) => arr.includes(s)
  const btn = (label, warna, onClick, aktif) => (
    <button key={label} onClick={aktif ? onClick : undefined}
      className={`text-xs px-2 py-1 rounded font-medium ${aktif ? warna : 'bg-gray-100 text-gray-300 cursor-not-allowed'}`}>
      {label}
    </button>
  )
  return (
    <>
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
        () => onUbahStatus('Selesai (Blm Diambil)'),
        bisa(['Masih Proses', 'Pending (Mitra)', 'Pending (User)']))}
      {btn('✗ Cancel', 'bg-red-500 text-white hover:bg-red-600',
        () => onUbahStatus('Batal (Blm Diambil)'),
        bisa(['Masih Proses', 'Pending (Mitra)', 'Pending (User)']))}
      {btn('📦 Diambil', 'bg-green-600 text-white hover:bg-green-700',
        // Kalau sebelumnya dibatalkan, status akhirnya harus "Batal" (bukan "Selesai")
        // supaya jejak "sebelumnya cancel" tidak hilang — dan nota tetap nonaktif untuk itu.
        () => onUbahStatus(s === 'Batal (Blm Diambil)' ? 'Batal' : 'Selesai'),
        bisa(['Selesai (Blm Diambil)', 'Batal (Blm Diambil)']))}
      {btn('↺ Ulang Status', 'bg-gray-500 text-white hover:bg-gray-600',
        onUlangStatus,
        // Berguna kalau customer batal cancel, atau mau revisi/nambah pekerjaan —
        // berlaku baik unit sudah diambil (Selesai/Batal) maupun belum diambil
        // (Selesai (Blm Diambil)/Batal (Blm Diambil)). Semua dibuka lagi jadi "Masih Proses".
        bisa(['Selesai', 'Batal', 'Selesai (Blm Diambil)', 'Batal (Blm Diambil)']))}
    </>
  )
}

function TombolNotaSaja({ trx, onBukaWA, onBukaNota }) {
  const s = trx.status
  const bisa = (arr) => arr.includes(s)
  const masihProses = ['Diterima', 'Masih Proses', 'Pending (Mitra)', 'Pending (User)', 'Klaim Garansi']
  const sudahDiambil = ['Selesai']
  const nota = (label, tipe, aktif) => (
    <button key={tipe} onClick={aktif ? () => onBukaWA(tipe) : undefined}
      className={`text-xs px-2 py-1 rounded font-medium ${aktif
        ? 'bg-blue-100 text-blue-700 hover:bg-blue-200'
        : 'bg-gray-100 text-gray-300 cursor-not-allowed'}`}>
      {label}
    </button>
  )
  return (
    <>
      {nota('📋 Nota Tinggal', 'nota_tinggal', bisa(masihProses))}
      <button
        onClick={bisa(sudahDiambil) ? onBukaNota : undefined}
        className={`text-xs px-2 py-1 rounded font-medium ${
          bisa(sudahDiambil)
            ? 'bg-green-600 text-white hover:bg-green-700'
            : 'bg-gray-100 text-gray-300 cursor-not-allowed'
        }`}>
        🧾 Nota Selesai
      </button>
    </>
  )
}

// Popup nota gabungan: gambar nota (sementara, hilang saat popup ditutup),
// kalimat WA + link WA (nomer customer) yang bisa dicopy masing-masing, dan
// tombol cetak (1 halaman, ukuran kertas thermal 80mm — sama seperti sebelumnya).
function NotaModal({ trx, pekerjaan, toko, onTutup }) {
  const notaRef = useRef(null)
  const canvasRef = useRef(null)
  const [gambarUrl, setGambarUrl] = useState(null)
  const [status, setStatus] = useState('memuat') // memuat | siap | gagal
  const [labelCopyLink, setLabelCopyLink] = useState('')

  const { pesan, link, noHpPelanggan } = siapkanPesanNotaWA(trx, toko)

  useEffect(() => {
    let batal = false
    const proses = async () => {
      try {
        const html2canvas = await muatHtml2Canvas()
        const imgs = notaRef.current.querySelectorAll('img')
        await Promise.all(Array.from(imgs).map((img) => img.complete
          ? Promise.resolve()
          : new Promise((res) => { img.onload = res; img.onerror = res })))
        const logoEl = notaRef.current.querySelector('.logo img')
        await grayscaleLogoEl(logoEl)
        const canvas = await html2canvas(notaRef.current, {
          scale: 4, useCORS: true, backgroundColor: '#ffffff', logging: false,
        })
        if (batal) return
        canvasRef.current = canvas
        setGambarUrl(canvas.toDataURL('image/png'))
        setStatus('siap')
      } catch (e) {
        if (!batal) setStatus('gagal')
      }
    }
    proses()
    // Gambar nota hanya hidup selama popup ini terbuka — begitu di-unmount
    // (popup ditutup), semua state termasuk canvas & data URL ikut hilang.
    return () => { batal = true }
  }, [])

  const salinGambar = () => {
    if (!canvasRef.current) return
    canvasRef.current.toBlob(async (blob) => {
      try {
        await navigator.clipboard.write([new ClipboardItem({ 'image/png': blob })])
        alert('Gambar nota disalin ke clipboard.')
      } catch (e) {
        alert('Gagal menyalin gambar. Browser ini mungkin tidak mendukung copy gambar otomatis.')
      }
    }, 'image/png')
  }

  const salinLink = async () => {
    try {
      await navigator.clipboard.writeText(link)
      setLabelCopyLink('Tersalin!')
      setTimeout(() => setLabelCopyLink(''), 1500)
    } catch (e) {
      alert('Gagal menyalin link.')
    }
  }

  return (
    <div className="fixed inset-0 bg-black bg-opacity-60 flex items-center justify-center z-50 p-4"
      onClick={onTutup}>
      <style>{NOTA_CSS}</style>
      <div className="bg-white rounded-lg shadow-xl w-full max-w-4xl h-[90vh] flex flex-col sm:flex-row overflow-hidden"
        onClick={(e) => e.stopPropagation()}>
        {/* Gambar nota — tidak ada header di atasnya, dimaksimalkan penuh tinggi popup. */}
        <div className="flex-1 min-w-0 h-full overflow-y-auto bg-gray-50 p-3 flex justify-center items-start sm:border-r">
          {status === 'memuat' && (
            <div className="h-40 flex items-center justify-center text-xs text-gray-400">Menyiapkan gambar nota...</div>
          )}
          {status === 'gagal' && (
            <div className="h-24 flex items-center justify-center text-xs text-red-500">Gagal membuat gambar nota.</div>
          )}
          {gambarUrl && <img src={gambarUrl} alt="Nota" style={{ width: '420px', height: 'auto', maxWidth: 'none' }} />}
        </div>

        <div className="w-full sm:w-80 shrink-0 flex flex-col overflow-hidden">
          <div className="p-4 flex flex-col gap-5 overflow-y-auto flex-1">
            <div className="flex flex-col gap-1.5">
              <div className="flex justify-between items-center">
                <label className="text-xs text-gray-500 block">Pesan WA ({noHpPelanggan})</label>
                <button onClick={onTutup} className="text-gray-400 hover:text-gray-600 text-xl leading-none">×</button>
              </div>
              <div className="bg-green-50 border border-green-200 rounded p-2 text-xs text-gray-800 whitespace-pre-wrap leading-relaxed">
                {pesan}
              </div>
              <a href={link} target="_blank" rel="noopener noreferrer"
                className="block w-full text-center bg-green-500 text-white rounded px-3 py-1.5 text-xs font-medium hover:bg-green-600">
                📤 Menuju Link WA
              </a>
              <button onClick={salinLink}
                className="w-full bg-gray-100 text-gray-700 rounded px-3 py-1.5 text-xs font-medium hover:bg-gray-200">
                🔗 {labelCopyLink || 'Copy Link WA'}
              </button>
            </div>

            <div className="flex flex-col gap-1.5 pt-1 border-t">
              <button onClick={salinGambar} disabled={status !== 'siap'}
                className={`w-full rounded px-3 py-2 text-xs font-medium mt-4 ${
                  status === 'siap' ? 'bg-blue-600 text-white hover:bg-blue-700' : 'bg-gray-100 text-gray-300 cursor-not-allowed'
                }`}>
                📋 Copy Gambar Nota
              </button>

              <button onClick={() => gambarUrl && cetakGambarViaIframe(gambarUrl)} disabled={status !== 'siap'}
                className={`w-full rounded px-3 py-2 text-xs font-bold ${
                  status === 'siap' ? 'bg-slate-800 text-white hover:bg-slate-900' : 'bg-gray-100 text-gray-300 cursor-not-allowed'
                }`}>
                🖨 Print Nota
              </button>
            </div>
          </div>
        </div>
      </div>

      {/* Nota asli (bukan hasil capture) — dirender di luar layar, dipakai
          html2canvas untuk membuat gambar & dipakai langsung saat Cetak
          (lewat CSS @media print di NOTA_CSS, otomatis 1 halaman ukuran 80mm). */}
      <div
        id="nota-cetak-area"
        ref={notaRef}
        style={{ position: 'fixed', top: 0, left: '-9999px' }}
        dangerouslySetInnerHTML={{ __html: bangunHtmlNota(trx, pekerjaan, toko) }}
      />
    </div>
  )
}

function DropdownGarapan({
  transaksi, id, showFilterDropdown, setShowFilterDropdown,
  filterDropdown, setFilterDropdown, adaFilterSelesai,
  filterBulanSelesai, setFilterBulanSelesai, trxDropdown, toggleFilter,
}) {
  const [filterExpanded, setFilterExpanded] = useState(false)
  const router = useRouter()

  // Prefetch semua garapan di daftar supaya saat diklik datanya sudah siap
  // (bukan cache-miss) — ini yang bikin kedipnya kadang ada kadang tidak,
  // tergantung garapan itu sudah pernah "dipanaskan" atau belum.
  useEffect(() => {
    trxDropdown.forEach((t) => router.prefetch(`/transaksi/${t.id}`))
  }, [trxDropdown, router])

  return (
    <div className="relative w-[410px] shrink-0">
      <button
        onClick={() => setShowFilterDropdown(!showFilterDropdown)}
        className={`w-full flex items-center gap-2 px-3 py-2 rounded-lg border-2 transition-all ${
          showFilterDropdown
            ? 'border-blue-500 bg-blue-50'
            : 'border-gray-200 hover:border-blue-300 bg-gray-50 hover:bg-white'
        }`}>
        <div className="flex flex-col items-start min-w-0 flex-1 text-left">
          <span className={`font-bold text-sm truncate leading-tight ${showFilterDropdown ? 'text-blue-700' : 'text-gray-800'}`}>
            {transaksi.namaPelanggan}
          </span>
          <span className="text-xs text-gray-400 truncate leading-tight">
            {transaksi.merk} • {transaksi.kodeService}
          </span>
        </div>
        <span className={`px-2 py-0.5 rounded-full text-xs font-semibold shrink-0 ${statusColor[transaksi.status] || ''}`}>
          {transaksi.status}
        </span>
        <span className={`text-xs shrink-0 ${showFilterDropdown ? 'text-blue-500' : 'text-gray-400'}`}>▾</span>
      </button>

      {showFilterDropdown && (
        <div className="absolute top-full left-0 mt-1 bg-white border rounded-lg shadow-xl z-30 w-[410px]"
          onClick={(e) => e.stopPropagation()}>
          <div className="flex items-center justify-between px-4 py-1.5 border-b">
            <span className="text-[11px] text-gray-400 font-medium">
              {trxDropdown.length > 0 ? `${trxDropdown.length} garapan` : ''}
            </span>
            <button onClick={() => setShowFilterDropdown(false)}
              className="text-gray-400 hover:text-gray-600 hover:bg-gray-100 rounded w-5 h-5 flex items-center justify-center text-sm leading-none"
              title="Tutup" aria-label="Tutup">✕</button>
          </div>
          <div className="max-h-96 overflow-y-auto divide-y divide-gray-100">
            {filterDropdown.length === 0 ? (
              <p className="text-xs text-gray-400 text-center py-6">Tidak ada status dipilih.</p>
            ) : trxDropdown.length === 0 ? (
              <p className="text-xs text-gray-400 text-center py-6">Tidak ada garapan.</p>
            ) : (
              trxDropdown.map((t) => {
                const isAktif = t.id === id
                return (
                  <button key={t.id}
                    onClick={() => { router.push(`/transaksi/${t.id}`); setShowFilterDropdown(false) }}
                    className={`w-full text-left px-4 py-2.5 flex justify-between items-center gap-2 transition-colors ${
                      isAktif ? 'bg-blue-50 hover:bg-blue-100' : 'hover:bg-gray-50'
                    }`}>
                    <div className="flex-1 min-w-0">
                      <p className={`text-sm font-semibold truncate ${isAktif ? 'text-blue-700' : 'text-gray-800'}`}>
                        {t.namaPelanggan}
                        {isAktif && <span className="text-blue-400 ml-1.5 text-xs font-normal">← sedang dibuka</span>}
                      </p>
                      <p className="text-xs text-gray-400 truncate mt-0.5">{t.merk} • {t.kodeService}</p>
                    </div>
                    <span className={`text-xs px-2 py-0.5 rounded-full font-medium shrink-0 ${statusColor[t.status] || 'bg-gray-100 text-gray-600'}`}>
                      {t.status}
                    </span>
                  </button>
                )
              })
            )}
          </div>

          <div className="border-t">
            <button type="button" onClick={() => setFilterExpanded((v) => !v)}
              className="w-full flex items-center justify-between px-4 py-2.5 hover:bg-gray-50 transition-colors">
              <span className="text-xs font-semibold text-gray-500">
                Filter Status <span className="font-normal text-gray-400">— {filterDropdown.length} dari {statusList.length} dipilih</span>
              </span>
              <span className={`text-gray-400 text-lg leading-none transition-transform ${filterExpanded ? 'rotate-180' : ''}`}>▾</span>
            </button>

            {filterExpanded && (
              <div className="px-4 pb-4">
                <div className="flex gap-1.5 mb-3">
                  <button onClick={() => setFilterDropdown([])}
                    className="text-xs font-medium text-blue-600 hover:text-blue-700 underline decoration-blue-200 underline-offset-2">Hapus</button>
                  <span className="text-gray-200">|</span>
                  <button onClick={() => setFilterDropdown(STATUS_DEFAULT_FILTER)}
                    className="text-xs font-medium text-blue-600 hover:text-blue-700 underline decoration-blue-200 underline-offset-2">Default</button>
                  <span className="text-gray-200">|</span>
                  <button onClick={() => setFilterDropdown([...statusList])}
                    className="text-xs font-medium text-blue-600 hover:text-blue-700 underline decoration-blue-200 underline-offset-2">Semua</button>
                </div>
                <div className="flex flex-wrap gap-2">
                  {statusList.map((s) => {
                    const aktif = filterDropdown.includes(s)
                    return (
                      <button key={s} type="button" onClick={() => toggleFilter(s)}
                        className={`flex items-center gap-1 py-1 px-2.5 rounded-full text-xs font-medium border transition-colors ${
                          aktif
                            ? 'bg-blue-50 text-blue-700 border-blue-200'
                            : 'bg-white text-gray-500 border-gray-200 hover:border-gray-300 hover:bg-gray-50'
                        }`}>
                        {aktif && <span className="text-[10px] leading-none">✓</span>}
                        {s}
                      </button>
                    )
                  })}
                </div>
                {adaFilterSelesai && (
                  <div className="mt-3 pt-3 border-t">
                    <p className="text-xs text-gray-400 mb-1.5">Bulan status selesai/batal:</p>
                    <input type="month" value={filterBulanSelesai}
                      onChange={(e) => setFilterBulanSelesai(e.target.value)}
                      className="border border-gray-200 rounded-md px-2.5 py-1.5 text-xs w-full focus:outline-none focus:ring-2 focus:ring-blue-200 focus:border-blue-300" />
                  </div>
                )}
              </div>
            )}
          </div>
        </div>
      )}
    </div>
  )
}

export default function TransaksiLayout() {
  const { id } = useParams()
  const router = useRouter()
  const [transaksi, setTransaksi] = useState(null)
  const [daftarPekerjaan, setDaftarPekerjaan] = useState([])
  const [daftarKaryawan, setDaftarKaryawan] = useState([])
  const [daftarKategori, setDaftarKategori] = useState([])
  const [daftarTransaksi, setDaftarTransaksi] = useState([])
  const [showFilterDropdown, setShowFilterDropdown] = useState(false)
  const [filterDropdown, setFilterDropdown] = useState(STATUS_DEFAULT_FILTER)
  const [filterBulanSelesai, setFilterBulanSelesai] = useState(
    new Date().toISOString().slice(0, 7)
  )
  const [waModal, setWaModal] = useState(null)
  const [notaModal, setNotaModal] = useState(null)
  const [showPekerjaan, setShowPekerjaan] = useState(false)
  const [showBayar, setShowBayar] = useState(false)
  const [editPekerjaanId, setEditPekerjaanId] = useState(null)
  const [form, setForm] = useState(formPekerjaanKosong)
  const [pembayaran, setPembayaran] = useState({
    bayarCash: '', nominalTF: '', bayarVia: '',
    tanggalBayar: new Date().toISOString().slice(0, 10),
  })

  // Layout ini persist antar navigasi sesama /transaksi/[id] (tidak remount),
  // jadi semua listener di bawah cukup ganti target-nya saja saat id berubah —
  // tidak ada bagian yang blank/reload, cuma nilainya yang update begitu data baru datang.
  useEffect(() => {
    if (!id) return
    return onSnapshot(doc(db, 'transaksi', id), (snap) => {
      if (snap.exists()) {
        const data = { id: snap.id, ...snap.data() }
        setTransaksi(data)
        setPembayaran({
          bayarCash: data.bayarCash || '',
          nominalTF: data.nominalTF || '',
          bayarVia: data.bayarVia || '',
          tanggalBayar: data.tanggalBayar || new Date().toISOString().slice(0, 10),
        })
      }
    })
  }, [id])

  useEffect(() => {
    if (!id) return
    return onSnapshot(
      collection(db, 'transaksi', id, 'pekerjaan'),
      (snap) => setDaftarPekerjaan(snap.docs.map((d) => ({ id: d.id, ...d.data() })))
    )
  }, [id])

  useEffect(() => {
    return onSnapshot(collection(db, 'karyawan'), (snap) => {
      setDaftarKaryawan(
        snap.docs.map((d) => ({ id: d.id, ...d.data() })).filter((k) => k.statusAktif)
      )
    })
  }, [])

  useEffect(() => {
    return onSnapshot(collection(db, 'kategoriEksekusi'), (snap) => {
      setDaftarKategori(snap.docs.map((d) => ({ id: d.id, ...d.data() })))
    })
  }, [])

  useEffect(() => {
    return onSnapshot(
      query(collection(db, 'transaksi'), orderBy('tanggalMasuk', 'desc')),
      (snap) => setDaftarTransaksi(snap.docs.map((d) => ({ id: d.id, ...d.data() })))
    )
  }, [])

  const kategoriFiltered = transaksi
    ? daftarKategori.filter((k) => k.jenisUnit === transaksi.jenisUnit) : []
  const kategoriList = [...new Set(kategoriFiltered.map((k) => k.kategori))]
  const subKategoriList = kategoriFiltered.filter((k) => k.kategori === form.kategori)

  const bukaFormPekerjaan = (p = null) => {
    if (p) {
      setEditPekerjaanId(p.id)
      setForm({
        teknisi: p.teknisi || '',
        kategori: p.kategori || '',
        subKategori: p.subKategori || '',
        rincian: p.rincian || '',
        garansi: p.garansi || '',
        tanggalSelesai: p.tanggalSelesai || '',
        modalTF: p.modalTF?.toString() || '',
        tanggalTF: p.tanggalTF || '',
        modalCash: p.modalCash?.toString() || '',
        biayaDeal: p.biayaDeal?.toString() || '',
      })
    } else {
      setEditPekerjaanId(null)
      setForm({
        ...formPekerjaanKosong,
        teknisi: daftarKaryawan[0]?.nama || '',
        kategori: kategoriList[0] || '',
      })
    }
    setShowPekerjaan(true)
  }

  const simpanPekerjaan = async () => {
    if (!form.teknisi || !form.kategori || !form.biayaDeal) return
    const modalTF = Number(parseAngka(form.modalTF || '0')) || 0
    const modalCash = Number(parseAngka(form.modalCash || '0')) || 0
    const biayaDeal = Number(parseAngka(form.biayaDeal || '0')) || 0
    const data = {
      teknisi: form.teknisi, kategori: form.kategori,
      subKategori: form.subKategori, rincian: form.rincian,
      garansi: form.garansi, tanggalSelesai: form.tanggalSelesai || '',
      modalTF, tanggalTF: modalTF > 0 ? (form.tanggalTF || '') : '',
      modalCash, biayaDeal, margin: biayaDeal - modalTF - modalCash,
    }
    if (editPekerjaanId) {
      await updateDoc(doc(db, 'transaksi', id, 'pekerjaan', editPekerjaanId), data)
    } else {
      await addDoc(collection(db, 'transaksi', id, 'pekerjaan'), data)
    }
    setShowPekerjaan(false)
    setEditPekerjaanId(null)
    setForm(formPekerjaanKosong)
  }

  const hapusPekerjaan = async (pid) => {
    await deleteDoc(doc(db, 'transaksi', id, 'pekerjaan', pid))
  }

  const simpanPembayaran = async () => {
    await updateDoc(doc(db, 'transaksi', id), {
      bayarCash: Number(parseAngka(pembayaran.bayarCash?.toString() || '0')) || 0,
      nominalTF: Number(parseAngka(pembayaran.nominalTF?.toString() || '0')) || 0,
      bayarVia: pembayaran.bayarVia,
      tanggalBayar: pembayaran.tanggalBayar,
    })
    setShowBayar(false)
  }

  const buatPesan = async (trx, tipe) => {
    let pesan = '', judul = ''
    const noHp = trx.noHp.startsWith('0') ? '62' + trx.noHp.slice(1) : trx.noHp
    if (tipe === 'nota_tinggal') {
      judul = 'Nota Tinggal'
      const baris = [`Halo Kak ${trx.namaPelanggan},`, ``,
        `Terima kasih sudah mempercayakan perangkat Kakak kepada kami.`, ``,
        `Detail service:`, `- No. Service : ${trx.kodeService}`,
        `- Perangkat   : ${trx.merk}`, `- Keluhan     : ${trx.kerusakan}`,]
      if (trx.estimasiPengerjaan) baris.push(`- Est. Waktu  : ${trx.estimasiPengerjaan}`)
      if (formatEstimasiBiaya(trx)) baris.push(`- Est. Biaya  : ${formatEstimasiBiaya(trx)}`)
      baris.push(``, `Pantau status: https://massiveindonesia.com/cek-status-service/?nomor=${trx.kodeService}`)
      baris.push(``, `Kami akan hubungi Kakak jika ada perkembangan. Terima kasih!`)
      pesan = baris.join('\n')
    }
    return { judul, pesan, noHp }
  }

  const handleUbahStatus = async (statusBaru) => {
    const updateData = { status: statusBaru }
    if (statusBaru === 'Selesai (Blm Diambil)') updateData.tanggalDone = new Date().toISOString().slice(0, 10)
    if (statusBaru === 'Selesai' || statusBaru === 'Batal') updateData.tanggalDiambil = new Date().toISOString().slice(0, 10)
    await updateDoc(doc(db, 'transaksi', id), updateData)
  }

  const statusBisaUlang = ['Selesai', 'Batal', 'Selesai (Blm Diambil)', 'Batal (Blm Diambil)']

  const handleUlangStatus = async () => {
    if (!transaksi) return
    // Buka lagi garapan yang sudah dianggap kelar (baik sudah diambil maupun belum)
    // jadi "Masih Proses" — dipakai kalau customer batal cancel, atau minta
    // revisi/tambah pekerjaan setelah unit ditandai selesai/batal.
    if (!statusBisaUlang.includes(transaksi.status)) return
    await updateDoc(doc(db, 'transaksi', id), {
      status: 'Masih Proses',
      tanggalDone: '',
      tanggalDiambil: '',
    })
  }

  const handleBukaWA = async (tipe) => {
    if (!transaksi) return
    const hasil = await buatPesan(transaksi, tipe)
    setWaModal(hasil)
  }

  const ambilDataToko = async () => {
    const q = query(collection(db, 'toko'), where('kode', '==', transaksi.kodeToko))
    const snap = await getDocs(q)
    return snap.empty ? {} : snap.docs[0].data()
  }

  const handleBukaNota = async () => {
    if (!transaksi) return
    const tokoData = await ambilDataToko()
    setNotaModal({ toko: tokoData })
  }

  const toggleFilter = (s) => {
    setFilterDropdown((prev) =>
      prev.includes(s) ? prev.filter((x) => x !== s) : [...prev, s]
    )
  }

  const adaFilterSelesai = filterDropdown.some((s) => STATUS_SELESAI.includes(s))

  const trxDropdown = daftarTransaksi.filter((t) => {
    if (filterDropdown.length === 0) return false
    if (!filterDropdown.includes(t.status)) return false
    if (STATUS_SELESAI.includes(t.status)) {
      const tglRef = t.tanggalDiambil || t.tanggalDone || t.tanggalMasuk
      return tglRef?.startsWith(filterBulanSelesai)
    }
    return true
  })

  const totalBiaya = daftarPekerjaan.reduce((s, p) => s + (p.biayaDeal || 0), 0)
  const totalModal = daftarPekerjaan.reduce((s, p) => s + (p.modalTF || 0) + (p.modalCash || 0), 0)
  const totalMargin = daftarPekerjaan.reduce((s, p) => s + (p.margin || 0), 0)
  const totalBayar =
    (Number(parseAngka(pembayaran.bayarCash?.toString() || '0')) || 0) +
    (Number(parseAngka(pembayaran.nominalTF?.toString() || '0')) || 0)
  const sisaBayar = totalBiaya - totalBayar
  const previewModalTF = Number(parseAngka(form.modalTF || '0')) || 0
  const previewBiayaDeal = Number(parseAngka(form.biayaDeal || '0')) || 0
  const previewModalCash = Number(parseAngka(form.modalCash || '0')) || 0
  const previewMargin = previewBiayaDeal - previewModalTF - previewModalCash

  if (!transaksi) {
    return <div className="h-screen flex items-center justify-center text-sm text-gray-400 bg-gray-100">Memuat...</div>
  }

  return (
    <div className="h-screen flex flex-col overflow-hidden bg-gray-100">
      {waModal && (
        <WAModal judul={waModal.judul} pesan={waModal.pesan} noHp={waModal.noHp}
          onTutup={() => setWaModal(null)} />
      )}

      {notaModal && (
        <NotaModal trx={transaksi} pekerjaan={daftarPekerjaan} toko={notaModal.toko}
          onTutup={() => setNotaModal(null)} />
      )}

      {showPekerjaan && (
        <Modal
          judul={editPekerjaanId ? 'Edit Item Pekerjaan' : '+ Tambah Item Pekerjaan'}
          onTutup={() => { setShowPekerjaan(false); setEditPekerjaanId(null) }}>
          <div className="flex flex-col gap-3">
            <div className="grid grid-cols-2 gap-3">
              <div>
                <label className="text-xs text-gray-500 mb-1 block">Teknisi</label>
                <select value={form.teknisi}
                  onChange={(e) => setForm((f) => ({ ...f, teknisi: e.target.value }))}
                  className="border rounded px-3 py-2 w-full text-sm">
                  {daftarKaryawan.map((k) => (
                    <option key={k.id} value={k.nama}>{k.namaPanggilan || k.nama}</option>
                  ))}
                </select>
              </div>
              <div>
                <label className="text-xs text-gray-500 mb-1 block">Kategori</label>
                <select value={form.kategori}
                  onChange={(e) => setForm((f) => ({ ...f, kategori: e.target.value, subKategori: '' }))}
                  className="border rounded px-3 py-2 w-full text-sm">
                  {kategoriList.map((k) => <option key={k} value={k}>{k}</option>)}
                </select>
              </div>
              <div>
                <label className="text-xs text-gray-500 mb-1 block">Sub Kategori</label>
                <select value={form.subKategori}
                  onChange={(e) => setForm((f) => ({ ...f, subKategori: e.target.value }))}
                  className="border rounded px-3 py-2 w-full text-sm">
                  <option value="">-- Pilih --</option>
                  {subKategoriList.map((k) => (
                    <option key={k.id} value={k.subKategori}>{k.subKategori}</option>
                  ))}
                </select>
              </div>
              <div>
                <label className="text-xs text-gray-500 mb-1 block">Keterangan</label>
                <input type="text" placeholder="LCD ORI, part baru, dll"
                  value={form.rincian}
                  onChange={(e) => setForm((f) => ({ ...f, rincian: e.target.value }))}
                  className="border rounded px-3 py-2 w-full text-sm" />
              </div>
              <div>
                <label className="text-xs text-gray-500 mb-1 block">Garansi</label>
                <input type="text" placeholder="contoh: 1 bulan"
                  value={form.garansi}
                  onChange={(e) => setForm((f) => ({ ...f, garansi: e.target.value }))}
                  className="border rounded px-3 py-2 w-full text-sm" />
              </div>
              <div>
                <label className="text-xs text-gray-500 mb-1 block">
                  Tgl Selesai Eksekusi <span className="text-gray-400">(opsional)</span>
                </label>
                <input type="date" value={form.tanggalSelesai}
                  onChange={(e) => setForm((f) => ({ ...f, tanggalSelesai: e.target.value }))}
                  className="border rounded px-3 py-2 w-full text-sm" />
              </div>
            </div>
            <div className="grid grid-cols-3 gap-3">
              <div>
                <label className="text-xs text-gray-500 mb-1 block">Modal TF (Rp)</label>
                <input type="text" placeholder="0"
                  value={formatAngka(form.modalTF)}
                  onChange={(e) => setForm((f) => ({ ...f, modalTF: parseAngka(e.target.value) }))}
                  className="border rounded px-3 py-2 w-full text-sm" />
              </div>
              <div>
                <label className="text-xs text-gray-500 mb-1 block">Modal Cash (Rp)</label>
                <input type="text" placeholder="0"
                  value={formatAngka(form.modalCash)}
                  onChange={(e) => setForm((f) => ({ ...f, modalCash: parseAngka(e.target.value) }))}
                  className="border rounded px-3 py-2 w-full text-sm" />
              </div>
              <div>
                <label className="text-xs text-gray-500 mb-1 block">Biaya Deal (Rp)</label>
                <input type="text" placeholder="0"
                  value={formatAngka(form.biayaDeal)}
                  onChange={(e) => setForm((f) => ({ ...f, biayaDeal: parseAngka(e.target.value) }))}
                  className="border rounded px-3 py-2 w-full text-sm" />
              </div>
            </div>
            {previewModalTF > 0 && (
              <div className="bg-blue-50 border border-blue-200 rounded p-3">
                <label className="text-xs text-blue-700 font-medium mb-1 block">Tanggal TF dari Pusat</label>
                <input type="date" value={form.tanggalTF}
                  onChange={(e) => setForm((f) => ({ ...f, tanggalTF: e.target.value }))}
                  className="border rounded px-3 py-2 w-full text-sm" />
              </div>
            )}
            {previewBiayaDeal > 0 && (
              <div className={`rounded p-3 text-sm flex justify-between items-center ${previewMargin >= 0 ? 'bg-green-50' : 'bg-red-50'}`}>
                <span className="text-gray-500">Preview Margin</span>
                <span className={`font-bold text-lg ${previewMargin >= 0 ? 'text-green-600' : 'text-red-600'}`}>
                  {formatRp(previewMargin)}
                </span>
              </div>
            )}
            <div className="flex gap-3 pt-2">
              <button onClick={() => { setShowPekerjaan(false); setEditPekerjaanId(null) }}
                className="flex-1 bg-gray-100 text-gray-700 rounded px-4 py-2 text-sm">Batal</button>
              <button onClick={simpanPekerjaan}
                className="flex-1 bg-blue-600 text-white rounded px-4 py-2 text-sm font-medium">
                {editPekerjaanId ? 'Simpan Perubahan' : 'Tambah'}
              </button>
            </div>
          </div>
        </Modal>
      )}

      {showBayar && (
        <Modal judul="Catat Pembayaran" onTutup={() => setShowBayar(false)}>
          <div className="flex flex-col gap-3">
            <div className="grid grid-cols-2 gap-3">
              <div>
                <label className="text-xs text-gray-500 mb-1 block">Bayar Cash (Rp)</label>
                <input type="text" placeholder="0"
                  value={formatAngka(pembayaran.bayarCash)}
                  onChange={(e) => setPembayaran((p) => ({ ...p, bayarCash: parseAngka(e.target.value) }))}
                  className="border rounded px-3 py-2 w-full text-sm" />
              </div>
              <div>
                <label className="text-xs text-gray-500 mb-1 block">Nominal TF (Rp)</label>
                <input type="text" placeholder="0"
                  value={formatAngka(pembayaran.nominalTF)}
                  onChange={(e) => setPembayaran((p) => ({ ...p, nominalTF: parseAngka(e.target.value) }))}
                  className="border rounded px-3 py-2 w-full text-sm" />
              </div>
              <div>
                <label className="text-xs text-gray-500 mb-1 block">Transfer Via</label>
                <select value={pembayaran.bayarVia}
                  onChange={(e) => setPembayaran((p) => ({ ...p, bayarVia: e.target.value }))}
                  className="border rounded px-3 py-2 w-full text-sm">
                  <option value="">-- Pilih --</option>
                  <option value="BRI">BRI</option>
                  <option value="BCA">BCA</option>
                  <option value="Seabank">Seabank</option>
                  <option value="Dana">Dana</option>
                  <option value="ShopeePay">ShopeePay</option>
                </select>
              </div>
              <div>
                <label className="text-xs text-gray-500 mb-1 block">Tanggal Bayar</label>
                <input type="date" value={pembayaran.tanggalBayar}
                  onChange={(e) => setPembayaran((p) => ({ ...p, tanggalBayar: e.target.value }))}
                  className="border rounded px-3 py-2 w-full text-sm" />
              </div>
            </div>
            <div className="bg-gray-50 rounded p-3 text-sm flex flex-col gap-1">
              <div className="flex justify-between">
                <span className="text-gray-500">Total Biaya Deal</span>
                <span className="font-medium">{formatRp(totalBiaya)}</span>
              </div>
              <div className="flex justify-between border-t pt-1 font-bold">
                <span>Sisa</span>
                <span className={sisaBayar <= 0 ? 'text-green-600' : 'text-red-500'}>
                  {sisaBayar <= 0 ? 'LUNAS' : formatRp(sisaBayar)}
                </span>
              </div>
            </div>
            <div className="flex gap-3">
              <button onClick={() => setShowBayar(false)}
                className="flex-1 bg-gray-100 text-gray-700 rounded px-4 py-2 text-sm">Batal</button>
              <button onClick={simpanPembayaran}
                className="flex-1 bg-green-600 text-white rounded px-4 py-2 text-sm font-medium">Simpan</button>
            </div>
          </div>
        </Modal>
      )}

      {/* Top bar */}
      <div className="bg-white border-b shrink-0 px-3 py-2 flex items-center gap-3">
        <button onClick={() => router.push('/transaksi')}
          className="text-gray-400 hover:text-gray-700 text-lg shrink-0 w-8 h-8 flex items-center justify-center rounded-lg hover:bg-gray-100 transition-all"
          title="Kembali">
          ←
        </button>

        <DropdownGarapan
          transaksi={transaksi}
          id={id}
          showFilterDropdown={showFilterDropdown}
          setShowFilterDropdown={setShowFilterDropdown}
          filterDropdown={filterDropdown}
          setFilterDropdown={setFilterDropdown}
          adaFilterSelesai={adaFilterSelesai}
          filterBulanSelesai={filterBulanSelesai}
          setFilterBulanSelesai={setFilterBulanSelesai}
          trxDropdown={trxDropdown}
          toggleFilter={toggleFilter}
        />

        <div className="flex flex-col gap-1 shrink-0 ml-auto items-end">
          <div className="flex items-center gap-1">
            <TombolStatusSaja trx={transaksi} onUbahStatus={handleUbahStatus} onUlangStatus={handleUlangStatus} />
          </div>
          <div className="flex items-center gap-1">
            <TombolNotaSaja
              trx={transaksi}
              onBukaWA={handleBukaWA}
              onBukaNota={handleBukaNota}
            />
          </div>
        </div>
      </div>

      {/* Body — label & tombol statis tidak ikut berkedip, cuma nilainya yang update */}
      <div className="flex flex-1 overflow-hidden gap-3 p-3">

        {/* Kolom kiri */}
        <div className="w-64 shrink-0 flex flex-col gap-3 overflow-y-auto">
          <div className="bg-white rounded-xl p-4 text-sm flex flex-col gap-2">
            <p className="font-semibold text-gray-500 text-xs uppercase tracking-wide">Info Transaksi</p>
            <div>
              <p className="text-xs text-gray-400">Perangkat</p>
              <p className="font-medium">{transaksi.jenisUnit} — {transaksi.merk}</p>
            </div>
            <div>
              <p className="text-xs text-gray-400">Keluhan</p>
              <p className="font-medium">🔧 {transaksi.kerusakan}</p>
            </div>
            <div>
              <p className="text-xs text-gray-400">Kontak</p>
              <p className="font-medium">{transaksi.noHp}</p>
              {transaksi.kecamatan && <p className="text-xs text-gray-400">{transaksi.kecamatan}</p>}
            </div>
            <div>
              <p className="text-xs text-gray-400">Tanggal Masuk</p>
              <p className="font-medium">{transaksi.tanggalMasuk}</p>
            </div>
          </div>

          {(transaksi.riwayatKerusakan || transaksi.riwayatService || transaksi.hasilPengecekan) && (
            <div className="bg-blue-50 rounded-xl p-4 text-xs flex flex-col gap-1">
              <p className="font-semibold text-gray-500 uppercase tracking-wide mb-1">Riwayat</p>
              {transaksi.riwayatKerusakan && <p>⚡ {transaksi.riwayatKerusakan}</p>}
              {transaksi.riwayatService && <p>🔩 {transaksi.riwayatService}</p>}
              {transaksi.hasilPengecekan && <p>🔍 {transaksi.hasilPengecekan}</p>}
              {transaksi.estimasiPengerjaan && <p>⏱ {transaksi.estimasiPengerjaan}</p>}
              {formatEstimasiBiaya(transaksi) && <p>💰 Est: {formatEstimasiBiaya(transaksi)}</p>}
            </div>
          )}

          <div className="bg-white rounded-xl p-4 text-sm">
            <div className="flex justify-between items-center mb-2">
              <p className="font-semibold text-gray-500 text-xs uppercase tracking-wide">Pembayaran</p>
              <button onClick={() => setShowBayar(true)}
                className="text-xs text-green-600 hover:text-green-700 font-medium">
                {totalBayar > 0 ? 'Edit' : '+ Catat'}
              </button>
            </div>
            {totalBayar === 0 ? (
              <p className="text-xs text-gray-400">Belum ada pembayaran.</p>
            ) : (
              <div className="flex flex-col gap-1 text-xs">
                {transaksi.bayarCash > 0 && (
                  <div className="flex justify-between">
                    <span className="text-gray-400">Cash</span>
                    <span>{formatRp(transaksi.bayarCash)}</span>
                  </div>
                )}
                {transaksi.nominalTF > 0 && (
                  <div className="flex justify-between">
                    <span className="text-gray-400">TF {transaksi.bayarVia && `(${transaksi.bayarVia})`}</span>
                    <span>{formatRp(transaksi.nominalTF)}</span>
                  </div>
                )}
                {transaksi.tanggalBayar && (
                  <div className="flex justify-between">
                    <span className="text-gray-400">Tgl Bayar</span>
                    <span>{transaksi.tanggalBayar}</span>
                  </div>
                )}
                <div className="flex justify-between border-t pt-1 font-bold">
                  <span>Status</span>
                  <span className={sisaBayar <= 0 ? 'text-green-600' : 'text-red-500'}>
                    {sisaBayar <= 0 ? 'LUNAS' : `Sisa ${formatRp(sisaBayar)}`}
                  </span>
                </div>
              </div>
            )}
          </div>
        </div>

        {/* Kolom kanan */}
        <div className="flex-1 flex flex-col overflow-hidden">
          <div className="bg-white rounded-xl flex flex-col flex-1 overflow-hidden">
            <div className="flex justify-between items-center px-4 py-3 border-b shrink-0">
              <div className="flex items-center gap-3">
                <p className="font-semibold text-sm">Pekerjaan</p>
                <span className="text-xs text-gray-400">{daftarPekerjaan.length} item</span>
              </div>
              <button onClick={() => bukaFormPekerjaan()}
                className="bg-blue-600 text-white rounded px-3 py-1.5 text-xs hover:bg-blue-700 font-medium">
                + Tambah Item
              </button>
            </div>

            <div className="flex-1 overflow-y-auto p-3 grid grid-cols-[repeat(auto-fill,520px)] gap-2 content-start">
              {daftarPekerjaan.length === 0 ? (
                <div className="col-span-full flex items-center justify-center py-16 text-sm text-gray-400">
                  Belum ada item. Klik "+ Tambah Item" untuk mulai.
                </div>
              ) : (
                daftarPekerjaan.map((p) => {
                  const statusTF = p.modalTF > 0 ? (p.statusApproval || 'Menunggu Approval') : null
                  const belumApprove = statusTF && statusTF !== 'Approved' && statusTF !== 'Rejected'
                  return (
                  <div key={p.id}
                    className={`border rounded-lg p-3 text-sm ${
                      statusTF === 'Rejected' ? 'border-red-300 bg-red-50' :
                      belumApprove ? 'border-yellow-300 bg-yellow-50 ring-1 ring-yellow-200' : ''
                    }`}>
                    <div className="flex justify-between items-start">
                      <div className="flex-1">
                        <p className="font-semibold flex items-center gap-1.5">
                          {p.subKategori || p.kategori}
                          {belumApprove && (
                            <span className="text-[10px] font-semibold text-yellow-700 bg-yellow-200 px-1.5 py-0.5 rounded-full">
                              ⚠ TF Blm Diapprove
                            </span>
                          )}
                        </p>
                        <p className="text-xs text-gray-400">{p.kategori} • {p.teknisi}</p>
                        {p.rincian && <p className="text-xs text-gray-500">{p.rincian}</p>}
                        {p.garansi && <p className="text-xs text-blue-600 font-medium">Garansi: {p.garansi}</p>}
                        {p.tanggalSelesai && (
                          <p className="text-xs text-green-600">✓ Selesai: {p.tanggalSelesai}</p>
                        )}
                        <div className="flex flex-wrap gap-2 mt-1 text-xs">
                          <span className={`${belumApprove ? 'text-yellow-700 font-semibold' : p.modalTF > 0 ? 'text-orange-600' : 'text-gray-400'}`}>
                            {belumApprove && '⚠ '}TF: {formatRp(p.modalTF || 0)}{p.tanggalTF && ` (${p.tanggalTF})`}
                          </span>
                          <span className={p.modalCash > 0 ? 'text-orange-600' : 'text-gray-400'}>
                            Cash: {formatRp(p.modalCash || 0)}
                          </span>
                          {(!p.modalTF || p.modalTF === 0) && (!p.modalCash || p.modalCash === 0) && (
                            <span className="text-gray-400 italic">Tidak ada modal</span>
                          )}
                          {statusTF && (
                            <span className={`px-1.5 py-0.5 rounded-full font-medium ${approvalColor[statusTF] || ''}`}>
                              {statusTF}
                            </span>
                          )}
                          {p.statusApproval === 'Rejected' && p.alasanReject && (
                            <span className="text-red-600">— {p.alasanReject}</span>
                          )}
                        </div>
                      </div>
                      <div className="text-right ml-3 shrink-0">
                        <p className="font-bold">{formatRp(p.biayaDeal)}</p>
                        <p className="text-xs text-green-600">+{formatRp(p.margin)}</p>
                        <div className="flex gap-2 mt-1 justify-end">
                          <button onClick={() => bukaFormPekerjaan(p)}
                            className="text-xs text-blue-500 hover:text-blue-700">Edit</button>
                          <button onClick={() => hapusPekerjaan(p.id)}
                            className="text-xs text-red-400 hover:text-red-600">Hapus</button>
                        </div>
                      </div>
                    </div>
                  </div>
                  )
                })
              )}
            </div>

            {daftarPekerjaan.length > 0 && (
              <div className="border-t px-4 py-3 bg-gray-50 shrink-0 grid grid-cols-3 gap-2 text-xs">
                <div className="text-center">
                  <p className="text-gray-400">Total Biaya</p>
                  <p className="font-bold text-sm">{formatRp(totalBiaya)}</p>
                </div>
                <div className="text-center">
                  <p className="text-gray-400">Total Modal</p>
                  <p className="font-bold text-sm text-red-500">{formatRp(totalModal)}</p>
                </div>
                <div className="text-center">
                  <p className="text-gray-400">Total Margin</p>
                  <p className="font-bold text-sm text-green-600">{formatRp(totalMargin)}</p>
                </div>
              </div>
            )}
          </div>
        </div>
      </div>
    </div>
  )
}
