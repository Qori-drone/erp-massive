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
import { KOLEKSI_REKAP, BUCKET_BLM_DIAMBIL, bacaEntriRekap, bukanFieldTransaksi } from '@/lib/rekapBulanan'

const JENIS = [
  { kunci: 'omsetCash', label: 'Omset Cash' },
  { kunci: 'omsetTF', label: 'Omset TF' },
  { kunci: 'modalCash', label: 'Modal Cash' },
  { kunci: 'modalTF', label: 'Modal TF' },
  { kunci: 'margin', label: 'Margin' },
]
const BULAN_AWAL = '2026-01' // rekap mulai Januari 2026
const NAMA_BULAN = ['Jan', 'Feb', 'Mar', 'Apr', 'Mei', 'Jun', 'Jul', 'Agu', 'Sep', 'Okt', 'Nov', 'Des']
const NAMA_BULAN_PANJANG = ['Januari', 'Februari', 'Maret', 'April', 'Mei', 'Juni', 'Juli', 'Agustus', 'September', 'Oktober', 'November', 'Desember']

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
// Kode transaksi "QT-20261223-001-SonHaji" -> nama "Son Haji" (+ kunci urut cadangan).
const uraiKode = (kode) => {
  const b = kode.split('-')
  const t = /^\d{8}$/.test(b[1] || '') ? b[1] : ''
  const nama = b.slice(3).join(' ').replace(/([a-z])([A-Z])/g, '$1 $2').trim()
  return { nama: nama || kode, urut: t ? `${t}-${(b[2] || '').padStart(4, '0')}` : '' }
}
const HARI = ['Minggu', 'Senin', 'Selasa', 'Rabu', 'Kamis', 'Jumat', 'Sabtu']
const labelTanggal = (iso) => {
  const [y, m, d] = iso.split('-').map(Number)
  return `${HARI[new Date(Date.UTC(y, m - 1, d)).getUTCDay()]}, ${d} ${NAMA_BULAN[m - 1]}`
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
  // Tanggal yang sedang dibuka. Bawaan semuanya tertutup; ganti bulan / jenis /
  // toko -> tertutup lagi.
  const [terbuka, setTerbuka] = useState(() => new Set())
  const tutupSemua = () => setTerbuka(new Set())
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
        Object.entries(d).forEach(([kode, isiField]) => {
          if (bukanFieldTransaksi(kode)) return
          const { nominal, tanggalDiambil } = bacaEntriRekap(isiField)
          if (!nominal) return
          baris.push({ kode, nilai: nominal, tgl: tanggalDiambil, ...uraiKode(kode) })
        })
      })
      // Terbaru diambil di atas; yang tanggalnya tidak tercatat paling bawah.
      baris.sort((a, b) => (b.tgl || '0').localeCompare(a.tgl || '0') || b.urut.localeCompare(a.urut) || b.kode.localeCompare(a.kode))
      hasil[kunci] = { baris, total: baris.reduce((s, x) => s + x.nilai, 0) }
    })
    return hasil
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [dok, bucket, kunciGabung])

  const pilihan = JENIS.find((j) => j.kunci === jenis)
  const isi = rekap[jenis] || { baris: [], total: 0 }
  // Kelompok per tanggal unit diambil (baris sudah urut terbaru di atas).
  const kelompok = []
  isi.baris.forEach((x) => {
    const akhir = kelompok[kelompok.length - 1]
    if (akhir && akhir.tgl === x.tgl) { akhir.baris.push(x); akhir.total += x.nilai } else kelompok.push({ tgl: x.tgl, baris: [x], total: x.nilai })
  })
  const adaTanggal = bucket !== BUCKET_BLM_DIAMBIL
  const adaYangTerbuka = kelompok.some((k) => terbuka.has(k.tgl))
  const alihKelompok = (tgl) => setTerbuka((prev) => {
    const baru = new Set(prev)
    if (baru.has(tgl)) baru.delete(tgl); else baru.add(tgl)
    return baru
  })
  const barisTransaksi = (x) => (
    <li key={x.kode} className="px-3.5 py-2.5 flex items-center justify-between gap-3 border-t border-gray-100 first:border-t-0">
      <span className="min-w-0 text-sm text-gray-900 truncate">{x.nama}</span>
      <span className={`shrink-0 text-sm tabular-nums ${x.nilai < 0 ? 'text-red-600' : 'text-gray-700'}`}>{formatRp(x.nilai)}</span>
    </li>
  )
  const opsiToko = [{ value: 'Semua', label: 'Semua Toko' }, ...(daftarToko || []).map((k) => ({ value: k, label: `Toko ${k}` }))]
  const pilihToko = (kelas) => (
    <span className="relative inline-flex items-center max-w-full">
      <select value={toko} onChange={(e) => { setToko(e.target.value); tutupSemua() }} aria-label="Filter toko"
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
            <button key={b} type="button" role="tab" aria-selected={aktif} onClick={() => { setBucket(b); tutupSemua() }}
              className={`shrink-0 h-8 px-3 rounded-full text-[13px] font-medium transition-colors ${
                aktif ? 'bg-blue-600 text-white' : 'text-gray-500 active:bg-gray-200/70'}`}>
              {labelBucket(b)}
            </button>
          )
        })}
      </div>

      {/* 5 tombol: total bulan ini per jenis */}
      <div className="mt-2 grid grid-cols-2 md:grid-cols-5 gap-2">
        {JENIS.map((j) => {
          const aktif = j.kunci === jenis
          const total = rekap[j.kunci]?.total || 0
          return (
            <button key={j.kunci} type="button" onClick={() => { setJenis(j.kunci); tutupSemua() }} aria-pressed={aktif}
              className={`text-left rounded-xl bg-white px-3 py-2 transition-shadow ${j.kunci === 'margin' ? 'col-span-2 md:col-span-1' : ''} ${
                aktif ? 'ring-[1.5px] ring-blue-500' : 'active:bg-gray-50'}`}>
              <div className={`text-xs ${aktif ? 'text-blue-600 font-medium' : 'text-gray-500'}`}>{j.label}</div>
              <div className={`text-[15px] font-semibold tabular-nums ${total < 0 ? 'text-red-600' : 'text-gray-900'}`}>
                {memuat ? '…' : formatRp(total)}
              </div>
            </button>
          )
        })}
      </div>

      {/* Rincian per transaksi (totalnya sudah ada di kartu di atas) */}
      {memuat ? (
        <p className="py-10 text-sm text-gray-400 text-center">Memuat…</p>
      ) : isi.baris.length === 0 ? (
        <p className="py-10 text-sm text-gray-400 text-center">Belum ada data {pilihan.label.toLowerCase()} di {labelBucket(bucket, true).toLowerCase()}.</p>
      ) : (
        <>
          <div className="mt-4 mb-1.5 px-1 flex items-center justify-between">
            <span className="text-xs text-gray-400">{isi.baris.length} transaksi</span>
            {adaTanggal && (
              <button type="button" onClick={() => (adaYangTerbuka ? tutupSemua() : setTerbuka(new Set(kelompok.map((k) => k.tgl))))}
                className="text-xs font-medium text-blue-600 active:opacity-60">
                {adaYangTerbuka ? 'Tutup semua' : 'Buka semua'}
              </button>
            )}
          </div>
          {!adaTanggal ? (
            <ul className="bg-white rounded-xl overflow-hidden" aria-label={`Rincian ${pilihan.label}`}>
              {isi.baris.map(barisTransaksi)}
            </ul>
          ) : (
            // Per tanggal unit diambil: bawaan tertutup (tanggal + jumlah hari itu); ketuk untuk membuka.
            <div className="space-y-2" aria-label={`Rincian ${pilihan.label}`}>
              {kelompok.map((k) => {
                const buka = terbuka.has(k.tgl)
                return (
                  <section key={k.tgl || 'tanpa-tanggal'} className="bg-white rounded-xl overflow-hidden">
                    <button type="button" onClick={() => alihKelompok(k.tgl)} aria-expanded={buka} data-tanggal={k.tgl}
                      className="w-full px-3.5 py-2.5 flex items-center gap-2 text-left active:bg-gray-50">
                      <svg viewBox="0 0 20 20" fill="none" stroke="currentColor" strokeWidth="2" aria-hidden="true"
                        className={`w-3.5 h-3.5 shrink-0 text-gray-400 transition-transform ${buka ? 'rotate-90' : ''}`}>
                        <path d="M7.5 5l5 5-5 5" strokeLinecap="round" strokeLinejoin="round" />
                      </svg>
                      <span className="flex-1 min-w-0 truncate text-sm font-medium text-gray-800">
                        {k.tgl ? labelTanggal(k.tgl) : 'Tanpa tanggal'}
                        <span className="font-normal text-gray-400"> · {k.baris.length}</span>
                      </span>
                      <span className={`shrink-0 text-sm font-medium tabular-nums ${k.total < 0 ? 'text-red-600' : 'text-gray-800'}`}>{formatRp(k.total)}</span>
                    </button>
                    {buka && <ul className="border-t border-gray-100">{k.baris.map(barisTransaksi)}</ul>}
                  </section>
                )
              })}
            </div>
          )}
        </>
      )}
    </div>
  )
}
