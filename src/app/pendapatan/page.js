'use client'

// Halaman Pendapatan (owner): rekap per transaksi per bulan untuk Omset Cash,
// Omset TF, Modal Cash, Modal TF, dan Margin. Datanya dibaca dari 5 koleksi
// rangkuman bulanan (lihat src/lib/rekapBulanan.js) — 1 dokumen per toko per
// bulan, jadi satu bulan cukup membaca 5 dokumen per toko, BUKAN ribuan
// transaksi. Bulan = bulan unit diambil; "Blm diambil" = belum diambil.
import { useEffect, useMemo, useState, useSyncExternalStore } from 'react'
import { createPortal } from 'react-dom'
import { useRouter } from 'next/navigation'
import { db } from '@/lib/firebase'
import { collection, doc, getDocs, onSnapshot } from 'firebase/firestore'
import { useAuth } from '@/lib/auth'
import { bulanWIB } from '@/lib/tanggal'
import { KOLEKSI_REKAP, BUCKET_BLM_DIAMBIL } from '@/lib/rekapBulanan'

const JENIS = [
  { kunci: 'omsetCash', label: 'Omset Cash', ikon: '💵' },
  { kunci: 'omsetTF', label: 'Omset TF', ikon: '💳' },
  { kunci: 'modalCash', label: 'Modal Cash', ikon: '🧾' },
  { kunci: 'modalTF', label: 'Modal TF', ikon: '🏦' },
  { kunci: 'margin', label: 'Margin', ikon: '📈' },
]
const BULAN_AWAL = '2026-01' // rekap mulai Januari 2026
const NAMA_BULAN = ['Jan', 'Feb', 'Mar', 'Apr', 'Mei', 'Jun', 'Jul', 'Agu', 'Sep', 'Okt', 'Nov', 'Des']
const NAMA_BULAN_PANJANG = ['Januari', 'Februari', 'Maret', 'April', 'Mei', 'Juni', 'Juli', 'Agustus', 'September', 'Oktober', 'November', 'Desember']
const BUKAN_TRANSAKSI = new Set(['kodeToko', 'bulan', 'total'])

const formatRp = (n) => `${n < 0 ? '-' : ''}Rp ${Math.abs(n || 0).toLocaleString('id-ID')}`
const labelBucket = (b, panjang) => {
  if (b === BUCKET_BLM_DIAMBIL) return panjang ? 'Belum diambil' : 'Blm diambil'
  const [y, m] = b.split('-').map(Number)
  return `${(panjang ? NAMA_BULAN_PANJANG : NAMA_BULAN)[m - 1]} ${y}`
}
// Daftar bulan dari bulan ini mundur sampai Januari 2026, lalu "Blm diambil" di depan.
const daftarBucket = () => {
  const out = []
  let [y, m] = bulanWIB().split('-').map(Number)
  while (`${y}-${String(m).padStart(2, '0')}` >= BULAN_AWAL) {
    out.push(`${y}-${String(m).padStart(2, '0')}`)
    m -= 1
    if (m === 0) { m = 12; y -= 1 }
  }
  return [BUCKET_BLM_DIAMBIL, ...out]
}
// Kode transaksi "QT-20261223-001-SonHaji" -> nama "Son Haji", tanggal dibuat "23 Des".
const uraiKode = (kode) => {
  const b = kode.split('-')
  const t = /^\d{8}$/.test(b[1] || '') ? b[1] : ''
  const nama = b.slice(3).join(' ').replace(/([a-z])([A-Z])/g, '$1 $2').trim()
  return {
    nama: nama || kode,
    kodeSingkat: b.length > 3 ? b.slice(0, 3).join('-') : kode,
    urut: t ? `${t}-${(b[2] || '').padStart(4, '0')}` : '',
    tgl: t ? `${Number(t.slice(6, 8))} ${NAMA_BULAN[Number(t.slice(4, 6)) - 1]} ${t.slice(0, 4)}` : '',
  }
}

const ambilSlotSubjudul = () => document.getElementById('slot-subjudul-hp')
const tanpaLangganan = () => () => {}

export default function PendapatanPage() {
  const router = useRouter()
  const { user } = useAuth()
  const [daftarToko, setDaftarToko] = useState(null)
  const [toko, setToko] = useState('Semua')
  const bucketList = useMemo(() => daftarBucket(), [])
  const [bucket, setBucket] = useState(() => bulanWIB())
  const [jenis, setJenis] = useState('omsetCash')
  const [dok, setDok] = useState({}) // `${koleksi}/${idDok}` -> data | null
  const slotSubjudul = useSyncExternalStore(tanpaLangganan, ambilSlotSubjudul, () => null)

  // Halaman ini khusus owner.
  useEffect(() => {
    if (user?.role === 'toko') router.replace('/transaksi')
    else if (user?.role === 'manajemen') router.replace('/laporan')
  }, [user, router])

  useEffect(() => {
    getDocs(collection(db, 'toko'))
      .then((s) => setDaftarToko([...new Set(s.docs.map((d) => d.data().kode).filter(Boolean))].sort()))
      .catch(() => setDaftarToko([]))
  }, [])

  const kodeToko = toko === 'Semua' ? (daftarToko || []) : [toko]
  const kunciDok = kodeToko.flatMap((k) => Object.values(KOLEKSI_REKAP).map((kol) => `${kol}/${k}_${bucket}`))
  const kunciGabung = kunciDok.join('|')

  // Dengarkan 5 dokumen rekap (per toko) untuk bulan terpilih.
  useEffect(() => {
    if (!kunciGabung) return
    const unsub = kunciGabung.split('|').map((k) => {
      const [kol, id] = k.split('/')
      return onSnapshot(doc(db, kol, id),
        (snap) => setDok((prev) => ({ ...prev, [k]: snap.exists() ? snap.data() : null })),
        () => setDok((prev) => ({ ...prev, [k]: null })))
    })
    return () => unsub.forEach((u) => u())
  }, [kunciGabung])

  const memuat = daftarToko === null || kunciDok.some((k) => dok[k] === undefined)
  const rekap = useMemo(() => {
    const hasil = {}
    JENIS.forEach(({ kunci }) => {
      const baris = []
      kodeToko.forEach((k) => {
        const d = dok[`${KOLEKSI_REKAP[kunci]}/${k}_${bucket}`]
        if (!d) return
        Object.entries(d).forEach(([kode, nilai]) => {
          if (BUKAN_TRANSAKSI.has(kode) || typeof nilai !== 'number' || !nilai) return
          baris.push({ kode, nilai, ...uraiKode(kode) })
        })
      })
      baris.sort((a, b) => b.urut.localeCompare(a.urut) || b.kode.localeCompare(a.kode))
      hasil[kunci] = { baris, total: baris.reduce((s, x) => s + x.nilai, 0) }
    })
    return hasil
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [dok, bucket, kunciGabung])

  const pilihan = JENIS.find((j) => j.kunci === jenis)
  const isi = rekap[jenis] || { baris: [], total: 0 }
  const opsiToko = [{ value: 'Semua', label: 'Semua Toko' }, ...(daftarToko || []).map((k) => ({ value: k, label: `Toko ${k}` }))]
  const pilihToko = (kelas) => (
    <span className="relative inline-flex items-center max-w-full">
      <select value={toko} onChange={(e) => setToko(e.target.value)} aria-label="Filter toko"
        className={`appearance-none [field-sizing:content] max-w-full bg-transparent pr-4 font-medium outline-none truncate ${kelas}`}>
        {opsiToko.map((o) => <option key={o.value} value={o.value} className="text-gray-800">{o.label}</option>)}
      </select>
      <svg viewBox="0 0 20 20" fill="none" stroke="currentColor" strokeWidth="2.5" aria-hidden="true"
        className={`pointer-events-none absolute right-0 w-3 h-3 ${kelas}`}>
        <path d="M5 8l5 5 5-5" strokeLinecap="round" strokeLinejoin="round" />
      </svg>
    </span>
  )

  if (!user || user.role === 'toko' || user.role === 'manajemen') return null

  return (
    <div className="px-3 py-3 md:p-6 max-w-3xl mx-auto">
      {slotSubjudul && createPortal(
        <div className="md:hidden flex items-center text-[13px] min-w-0">{pilihToko('text-blue-100')}</div>,
        slotSubjudul,
      )}
      <div className="hidden md:flex items-center justify-between mb-4">
        <h1 className="text-xl font-bold">Pendapatan</h1>
        <div className="text-sm border rounded-lg px-3 py-1.5 bg-white">{pilihToko('text-gray-700')}</div>
      </div>

      {/* Bulan (bulan unit diambil) */}
      <div className="-mx-3 px-3 md:mx-0 md:px-0 flex gap-2 overflow-x-auto pb-1 [scrollbar-width:none]" role="tablist" aria-label="Pilih bulan">
        {bucketList.map((b) => {
          const aktif = b === bucket
          return (
            <button key={b} type="button" role="tab" aria-selected={aktif} onClick={() => setBucket(b)}
              className={`shrink-0 h-9 px-3.5 rounded-full text-[13px] font-medium border transition-colors ${
                aktif ? 'bg-blue-600 border-blue-600 text-white' : 'bg-white border-gray-200 text-gray-600 active:bg-gray-50'}`}>
              {labelBucket(b)}
            </button>
          )
        })}
      </div>

      {/* 5 tombol: total bulan ini per jenis */}
      <div className="mt-3 grid grid-cols-2 md:grid-cols-5 gap-2">
        {JENIS.map((j) => {
          const aktif = j.kunci === jenis
          const total = rekap[j.kunci]?.total || 0
          return (
            <button key={j.kunci} type="button" onClick={() => setJenis(j.kunci)} aria-pressed={aktif}
              className={`text-left rounded-xl border px-3 py-2.5 transition-colors ${j.kunci === 'margin' ? 'col-span-2 md:col-span-1' : ''} ${
                aktif ? 'bg-blue-50 border-blue-500 ring-1 ring-blue-500' : 'bg-white border-gray-200 active:bg-gray-50'}`}>
              <div className={`text-xs font-medium ${aktif ? 'text-blue-700' : 'text-gray-500'}`}>
                <span aria-hidden="true">{j.ikon}</span> {j.label}
              </div>
              <div className={`mt-0.5 text-[15px] font-semibold tabular-nums ${total < 0 ? 'text-red-600' : 'text-gray-900'}`}>
                {memuat ? '…' : formatRp(total)}
              </div>
              <div className="text-[11px] text-gray-400">{memuat ? '' : `${rekap[j.kunci]?.baris.length || 0} transaksi`}</div>
            </button>
          )
        })}
      </div>

      {/* Rincian per transaksi */}
      <div className="mt-4 bg-white rounded-xl shadow-sm overflow-hidden">
        <div className="px-4 py-2.5 border-b border-gray-100 flex items-baseline justify-between gap-2">
          <div className="min-w-0">
            <div className="font-semibold text-sm text-gray-900 truncate">{pilihan.label} · {labelBucket(bucket, true)}</div>
            <div className="text-[11px] text-gray-400">{bucket === BUCKET_BLM_DIAMBIL ? 'Unit yang belum diambil' : 'Menurut tanggal unit diambil'}</div>
          </div>
          <div className={`shrink-0 text-sm font-semibold tabular-nums ${isi.total < 0 ? 'text-red-600' : 'text-gray-900'}`}>{memuat ? '' : formatRp(isi.total)}</div>
        </div>
        {memuat ? (
          <p className="px-4 py-8 text-sm text-gray-400 text-center">Memuat…</p>
        ) : isi.baris.length === 0 ? (
          <p className="px-4 py-8 text-sm text-gray-400 text-center">Belum ada data {pilihan.label.toLowerCase()} di {labelBucket(bucket, true).toLowerCase()}.</p>
        ) : (
          <ul className="divide-y divide-gray-100" aria-label={`Rincian ${pilihan.label}`}>
            {isi.baris.map((x) => (
              <li key={x.kode} className="px-4 py-2.5 flex items-center justify-between gap-3">
                <div className="min-w-0">
                  <div className="text-sm font-medium text-gray-900 truncate">{x.nama}</div>
                  <div className="text-[11px] text-gray-400 truncate">{x.kodeSingkat}{x.tgl ? ` · masuk ${x.tgl}` : ''}</div>
                </div>
                <div className={`shrink-0 text-sm font-semibold tabular-nums ${x.nilai < 0 ? 'text-red-600' : 'text-gray-800'}`}>{formatRp(x.nilai)}</div>
              </li>
            ))}
          </ul>
        )}
      </div>
    </div>
  )
}
