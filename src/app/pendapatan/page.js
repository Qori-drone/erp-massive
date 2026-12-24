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
  { kunci: 'margin', label: 'Margin' },
  { kunci: 'omsetCash', label: 'Omset Cash' },
  { kunci: 'omsetTF', label: 'Omset TF' },
  { kunci: 'modalCash', label: 'Modal Cash' },
  { kunci: 'modalTF', label: 'Modal TF' },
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

const ambilSlotKanan = () => document.getElementById('slot-kanan-hp')
const tanpaLangganan = () => () => {}

export default function PendapatanPage() {
  const router = useRouter()
  const { user } = useAuth()
  const [daftarToko, setDaftarToko] = useState(null)
  const [toko, setToko] = useState('Semua')
  const bucketList = useMemo(() => daftarBucket(), [])
  // Urutan panah ‹ ›: Jan 2026 … bulan ini, lalu "Belum diambil".
  const urutanPanah = useMemo(() => [...bucketList.slice(1).reverse(), BUCKET_BLM_DIAMBIL], [bucketList])
  const [pilihBulan, setPilihBulan] = useState(false)
  const gantiBucket = (b) => { setBucket(b); tutupSemua(); setPilihBulan(false) }
  const [bucket, setBucket] = useState(() => bulanWIB())
  const [jenis, setJenis] = useState('margin')
  const [dok, setDok] = useState({}) // `${koleksi}/${idDok}` -> data | null
  // Tanggal yang sedang dibuka. Bawaan semuanya tertutup; ganti bulan / jenis /
  // toko -> tertutup lagi.
  const [terbuka, setTerbuka] = useState(() => new Set())
  const tutupSemua = () => setTerbuka(new Set())
  const slotKanan = useSyncExternalStore(tanpaLangganan, ambilSlotKanan, () => null)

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
    <li key={x.kode} className="px-3.5 py-2.5 flex items-center justify-between gap-3">
      <span className="min-w-0 text-sm text-gray-900 truncate">{x.nama}</span>
      <span className={`shrink-0 text-sm tabular-nums ${x.nilai < 0 ? 'text-red-600' : 'text-gray-700'}`}>{formatRp(x.nilai)}</span>
    </li>
  )
  // Transaksi di dalam tanggal yang dibuka: menjorok & lebih ringan, tanpa garis.
  const barisDalamTanggal = (x) => (
    <li key={x.kode} className="pl-9 pr-9 py-1.5 flex items-center justify-between gap-3">
      <span className="min-w-0 text-[13px] text-gray-600 truncate">{x.nama}</span>
      <span className={`shrink-0 text-[13px] tabular-nums ${x.nilai < 0 ? 'text-red-600' : 'text-gray-600'}`}>{formatRp(x.nilai)}</span>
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
      {/* HP: pilihan toko jadi tombol pil di kanan bar atas; judul cukup satu baris. */}
      {slotKanan && createPortal(
        <span className="md:hidden relative inline-flex items-center max-w-[150px] rounded-full bg-white/15 text-white active:bg-white/25">
          <select value={toko} onChange={(e) => { setToko(e.target.value); tutupSemua() }} aria-label="Filter toko"
            className="subjudul-hp h-8 pl-3 pr-7 rounded-full appearance-none [field-sizing:content] max-w-full bg-transparent font-medium outline-none truncate">
            {opsiToko.map((o) => <option key={o.value} value={o.value} className="text-gray-800">{o.label}</option>)}
          </select>
          <svg viewBox="0 0 20 20" fill="none" stroke="currentColor" strokeWidth="2.2" aria-hidden="true"
            className="pointer-events-none absolute right-2.5 w-3 h-3">
            <path d="M5 8l5 5 5-5" strokeLinecap="round" strokeLinejoin="round" />
          </svg>
        </span>,
        slotKanan,
      )}
      <div className="hidden md:flex items-center justify-between mb-4">
        <h1 className="text-xl font-bold">Pendapatan</h1>
        <div className="text-sm border rounded-lg px-3 py-1.5 bg-white">{pilihToko('text-gray-700')}</div>
      </div>

      {pilihBulan && (
        <div className="fixed inset-0 z-50 bg-black/40 flex items-end md:items-center justify-center" onClick={() => setPilihBulan(false)}>
          <div role="dialog" aria-label="Pilih bulan" onClick={(e) => e.stopPropagation()}
            className="w-full md:max-w-sm bg-white rounded-t-2xl md:rounded-2xl p-4 pb-[max(1rem,env(safe-area-inset-bottom))]">
            <button type="button" onClick={() => gantiBucket(BUCKET_BLM_DIAMBIL)} aria-pressed={bucket === BUCKET_BLM_DIAMBIL}
              className={`w-full h-10 rounded-xl text-sm font-medium ${bucket === BUCKET_BLM_DIAMBIL ? 'bg-blue-600 text-white' : 'bg-gray-100 text-gray-700 active:bg-gray-200'}`}>
              Belum diambil
            </button>
            {[...new Set(bucketList.slice(1).map((b) => b.slice(0, 4)))].map((tahun) => (
              <div key={tahun} className="mt-3">
                <div className="px-1 mb-1.5 text-xs font-medium text-gray-400">{tahun}</div>
                <div className="grid grid-cols-4 gap-1.5">
                  {NAMA_BULAN.map((nm, idx) => {
                    const b = `${tahun}-${String(idx + 1).padStart(2, '0')}`
                    const ada = bucketList.includes(b)
                    const aktif = b === bucket
                    return (
                      <button key={b} type="button" disabled={!ada} onClick={() => gantiBucket(b)} aria-pressed={aktif} aria-label={`${NAMA_BULAN_PANJANG[idx]} ${tahun}`}
                        className={`h-10 rounded-xl text-sm ${aktif ? 'bg-blue-600 text-white font-medium' : ada ? 'text-gray-700 active:bg-gray-100' : 'text-gray-300'}`}>
                        {nm}
                      </button>
                    )
                  })}
                </div>
              </div>
            ))}
          </div>
        </div>
      )}

      {/* Ringkasan bulan ini: satu kartu, satu baris per jenis — ketuk untuk melihat rinciannya */}
      <div className="bg-white rounded-xl overflow-hidden">
      {/* Judul kartu = bulan unit diambil; ketuk namanya untuk memilih bulan lain, ‹ › untuk geser */}
      {(() => {
        const i = urutanPanah.indexOf(bucket)
        const panah = 'w-10 h-10 grid place-items-center rounded-full text-gray-500 active:bg-gray-100 disabled:opacity-25'
        return (
          <div className="pl-3.5 pr-1.5 pt-1 flex items-center justify-between">
            <button type="button" aria-haspopup="dialog" aria-label={`Pilih bulan, sekarang ${labelBucket(bucket, true)}`} onClick={() => setPilihBulan(true)}
              className="h-10 -ml-2 px-2 rounded-lg inline-flex items-center gap-1 text-[15px] font-semibold text-gray-900 active:bg-gray-100">
              {labelBucket(bucket, true)}
              <svg viewBox="0 0 20 20" fill="none" stroke="currentColor" strokeWidth="2.2" className="w-3.5 h-3.5 text-gray-400" aria-hidden="true"><path d="M5 8l5 5 5-5" strokeLinecap="round" strokeLinejoin="round" /></svg>
            </button>
            <div className="flex items-center">
            <button type="button" aria-label="Bulan sebelumnya" disabled={i <= 0} onClick={() => gantiBucket(urutanPanah[i - 1])} className={panah}>
              <svg viewBox="0 0 20 20" fill="none" stroke="currentColor" strokeWidth="2.2" className="w-4 h-4" aria-hidden="true"><path d="M12.5 5l-5 5 5 5" strokeLinecap="round" strokeLinejoin="round" /></svg>
            </button>
            <button type="button" aria-label="Bulan berikutnya" disabled={i >= urutanPanah.length - 1} onClick={() => gantiBucket(urutanPanah[i + 1])} className={panah}>
              <svg viewBox="0 0 20 20" fill="none" stroke="currentColor" strokeWidth="2.2" className="w-4 h-4" aria-hidden="true"><path d="M7.5 5l5 5-5 5" strokeLinecap="round" strokeLinejoin="round" /></svg>
            </button>
            </div>
          </div>
        )
      })()}
        {JENIS.map((j) => {
          const aktif = j.kunci === jenis
          const total = rekap[j.kunci]?.total || 0
          return (
            <button key={j.kunci} type="button" onClick={() => { setJenis(j.kunci); tutupSemua() }} aria-pressed={aktif}
              className={`w-full px-3.5 py-2 flex items-center justify-between gap-3 text-left text-sm ${j.kunci === 'margin' ? 'border-b border-gray-100' : ''} ${aktif ? 'bg-blue-50/70' : 'active:bg-gray-50'}`}>
              <span className={aktif ? 'text-blue-600 font-medium' : 'text-gray-500'}>{j.label}</span>
              <span className={`tabular-nums ${j.kunci === 'margin' ? 'font-semibold' : 'font-medium'} ${total < 0 ? 'text-red-600' : aktif ? 'text-blue-600' : 'text-gray-900'}`}>
                {memuat ? '…' : formatRp(total)}
              </span>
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
            <span className="text-xs text-gray-400">{pilihan.label} · {isi.baris.length} transaksi</span>
            {adaTanggal && (
              <button type="button" onClick={() => (adaYangTerbuka ? tutupSemua() : setTerbuka(new Set(kelompok.map((k) => k.tgl))))}
                className="text-xs font-medium text-blue-600 active:opacity-60">
                {adaYangTerbuka ? 'Tutup semua' : 'Buka semua'}
              </button>
            )}
          </div>
          {!adaTanggal ? (
            <ul className="bg-white rounded-xl overflow-hidden divide-y divide-gray-100" aria-label={`Rincian ${pilihan.label}`}>
              {isi.baris.map(barisTransaksi)}
            </ul>
          ) : (
            // Per tanggal unit diambil, semua dalam satu kartu: bawaan tertutup
            // (tanggal · banyak transaksi + jumlah hari itu); ketuk untuk membuka.
            <div className="bg-white rounded-xl overflow-hidden divide-y divide-gray-100" aria-label={`Rincian ${pilihan.label}`}>
              {kelompok.map((k) => {
                const buka = terbuka.has(k.tgl)
                return (
                  <section key={k.tgl || 'tanpa-tanggal'}>
                    <button type="button" onClick={() => alihKelompok(k.tgl)} aria-expanded={buka} data-tanggal={k.tgl}
                      className="w-full pl-3.5 pr-3 py-2.5 flex items-center gap-2 text-left active:bg-gray-50">
                      <span className="flex-1 min-w-0 truncate text-sm text-gray-800">
                        {k.tgl ? labelTanggal(k.tgl) : 'Tanpa tanggal'}
                        <span className="text-gray-400"> · {k.baris.length}</span>
                      </span>
                      <span className={`shrink-0 text-sm font-medium tabular-nums ${k.total < 0 ? 'text-red-600' : 'text-gray-900'}`}>{formatRp(k.total)}</span>
                      <svg viewBox="0 0 20 20" fill="none" stroke="currentColor" strokeWidth="2" aria-hidden="true"
                        className={`w-4 h-4 shrink-0 text-gray-300 transition-transform ${buka ? 'rotate-90' : ''}`}>
                        <path d="M7.5 5l5 5-5 5" strokeLinecap="round" strokeLinejoin="round" />
                      </svg>
                    </button>
                    {buka && <ul className="bg-gray-50 py-1">{k.baris.map(barisDalamTanggal)}</ul>}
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
