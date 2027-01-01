'use client'

// Halaman Prestasi (owner): jumlah margin yang dicapai setiap teknisi, per
// bulan atau setahun. Dibaca dari rekapMargin (1 dokumen per toko per bulan)
// yang sudah memuat teknisi1/marginTeknisi1 dst. — lihat lib/rincianMargin.js.
// Bulan = bulan unit diambil; yang belum diambil tidak dihitung.
import { NAMA_TOKO, namaToko } from '@/lib/tim'
import { tokoBerlaku, tokoDiPeriode } from '@/lib/tokoAktif'
import { useEffect, useMemo, useState, useSyncExternalStore } from 'react'
import { createPortal } from 'react-dom'
import { useRouter } from 'next/navigation'
import { db } from '@/lib/firebase'
import { collection, doc, getDocs, onSnapshot } from 'firebase/firestore'
import { useAuth } from '@/lib/auth'
import { bulanWIB } from '@/lib/tanggal'
import { KOLEKSI_REKAP, bacaEntriRekap, bukanFieldTransaksi } from '@/lib/rekapBulanan'
import { TEKNISI_KOSONG } from '@/lib/rincianMargin'

const BULAN_AWAL = '2026-01' // rekap mulai Januari 2026
const NAMA_BULAN = ['Januari', 'Februari', 'Maret', 'April', 'Mei', 'Juni', 'Juli', 'Agustus', 'September', 'Oktober', 'November', 'Desember']
const formatRp = (n) => `${n < 0 ? '-' : ''}Rp ${Math.abs(n || 0).toLocaleString('id-ID')}`
const setahun = (periode) => periode.length === 4
const labelPeriode = (p) => (setahun(p) ? `Tahun ${p}` : `${NAMA_BULAN[Number(p.slice(5)) - 1]} ${p.slice(0, 4)}`)
// Januari 2026 … bulan ini.
const daftarBulan = () => {
  const out = []
  let [y, m] = BULAN_AWAL.split('-').map(Number)
  const akhir = bulanWIB()
  for (let b = BULAN_AWAL; b <= akhir;) {
    out.push(b)
    m += 1
    if (m === 13) { m = 1; y += 1 }
    b = `${y}-${String(m).padStart(2, '0')}`
  }
  return out
}
// "QT-20261223-001-SonHaji" -> "Son Haji"
const namaDariKode = (kode) => kode.split('-').slice(3).join(' ').replace(/([a-z])([A-Z])/g, '$1 $2').trim() || kode

const ambilSlotSubjudul = () => document.getElementById('slot-subjudul-hp')
const tanpaLangganan = () => () => {}

const Panah = ({ arah, ...sisa }) => (
  <button type="button" {...sisa} className="w-10 h-10 grid place-items-center rounded-full text-gray-500 active:bg-gray-100 disabled:opacity-25">
    <svg viewBox="0 0 20 20" fill="none" stroke="currentColor" strokeWidth="2.2" className="w-4 h-4" aria-hidden="true">
      <path d={arah === 'kiri' ? 'M12.5 5l-5 5 5 5' : 'M7.5 5l5 5-5 5'} strokeLinecap="round" strokeLinejoin="round" />
    </svg>
  </button>
)

export default function PrestasiPage() {
  const router = useRouter()
  const { user } = useAuth()
  const [daftarToko, setDaftarToko] = useState(null)
  const [pilihanToko, setToko] = useState('Semua')
  const semuaBulan = useMemo(() => daftarBulan(), [])
  const semuaTahun = useMemo(() => [...new Set(semuaBulan.map((b) => b.slice(0, 4)))], [semuaBulan])
  const [periode, setPeriode] = useState(() => bulanWIB())
  const [pilihPeriode, setPilihPeriode] = useState(false)
  const [terbuka, setTerbuka] = useState(null) // nama teknisi yang rinciannya dibuka
  const [dok, setDok] = useState({}) // idDok -> data | null
  const slotSubjudul = useSyncExternalStore(tanpaLangganan, ambilSlotSubjudul, () => null)
  const gantiPeriode = (p) => { setPeriode(p); setTerbuka(null); setPilihPeriode(false) }

  // Halaman ini khusus owner.
  useEffect(() => {
    if (user?.role === 'toko') router.replace('/transaksi')
    else if (user?.role === 'manajemen') router.replace('/operasional')
  }, [user, router])

  useEffect(() => {
    getDocs(collection(db, 'toko'))
      .then((s) => setDaftarToko([...new Set(s.docs.map((d) => d.data().kode).filter(Boolean))].sort()))
      .catch(() => setDaftarToko([]))
  }, [])

  const tokoAda = useMemo(() => tokoDiPeriode(daftarToko || [], periode), [daftarToko, periode])
  const toko = tokoBerlaku(pilihanToko, tokoAda, 'Semua')
  const kodeToko = toko === 'Semua' ? tokoAda : [toko]
  const bulanDipakai = setahun(periode) ? semuaBulan.filter((b) => b.startsWith(periode)) : [periode]
  const kunciGabung = kodeToko.flatMap((k) => bulanDipakai.map((b) => `${k}_${b}`)).join('|')

  useEffect(() => {
    if (!kunciGabung) return
    const unsub = kunciGabung.split('|').map((id) => onSnapshot(doc(db, KOLEKSI_REKAP.margin, id),
      (snap) => setDok((prev) => ({ ...prev, [id]: snap.exists() ? snap.data() : null })),
      () => setDok((prev) => ({ ...prev, [id]: null }))))
    return () => unsub.forEach((u) => u())
  }, [kunciGabung])

  const memuat = daftarToko === null || kunciGabung.split('|').some((id) => id && dok[id] === undefined)

  // Per teknisi: total margin, banyak transaksi, rincian per bulan & per transaksi.
  const { teknisi, total } = useMemo(() => {
    const per = new Map()
    let jumlah = 0
    kunciGabung.split('|').filter(Boolean).forEach((id) => {
      const bulan = id.slice(-7)
      Object.entries(dok[id] || {}).forEach(([kode, isi]) => {
        if (bukanFieldTransaksi(kode)) return
        const { nominal, tanggalDiambil } = bacaEntriRekap(isi)
        if (!nominal) return
        jumlah += nominal
        const bagian = []
        for (let n = 1; isi?.[`teknisi${n}`]; n += 1) bagian.push([isi[`teknisi${n}`], Number(isi[`marginTeknisi${n}`]) || 0])
        if (!bagian.length) bagian.push([TEKNISI_KOSONG, nominal])
        bagian.forEach(([nama, margin]) => {
          const t = per.get(nama) || { nama, margin: 0, transaksi: [], bulan: {} }
          t.margin += margin
          t.transaksi.push({ kode, tgl: tanggalDiambil, margin })
          t.bulan[bulan] = (t.bulan[bulan] || 0) + margin
          per.set(nama, t)
        })
      })
    })
    const daftar = [...per.values()].sort((a, b) => b.margin - a.margin)
    daftar.forEach((t) => t.transaksi.sort((a, b) => b.tgl.localeCompare(a.tgl) || b.kode.localeCompare(a.kode)))
    return { teknisi: daftar, total: jumlah }
  }, [dok, kunciGabung])
  const tertinggi = Math.max(teknisi[0]?.margin || 0, 1)

  const urutan = setahun(periode) ? semuaTahun : semuaBulan
  const posisi = urutan.indexOf(periode)

  const opsiToko = [{ value: 'Semua', label: 'Semua Toko' }, ...tokoAda.map((k) => ({ value: k, label: namaToko(k) }))]
  const pilihToko = (kelas) => tokoAda.length === 1 ? <span className={kelas}>{NAMA_TOKO[toko] || toko}</span> : (
    <span className="relative inline-flex items-center max-w-full">
      <select value={toko} onChange={(e) => { setToko(e.target.value); setTerbuka(null) }} aria-label="Filter toko"
        className={`appearance-none [field-sizing:content] max-w-full bg-transparent pr-4 outline-none truncate ${kelas}`}>
        {opsiToko.map((o) => <option key={o.value} value={o.value} className="text-gray-800">{o.label}</option>)}
      </select>
      <svg viewBox="0 0 20 20" fill="none" stroke="currentColor" strokeWidth="2.5" aria-hidden="true"
        className={`pointer-events-none absolute right-0 w-3 h-3 ${kelas}`}>
        <path d="M5 8l5 5 5-5" strokeLinecap="round" strokeLinejoin="round" />
      </svg>
    </span>
  )
  const barisRincian = (kunci, kiri, nilai) => (
    <li key={kunci} className="px-3.5 py-1.5 flex items-center justify-between gap-3 text-[13px] text-gray-600">
      <span className="min-w-0 truncate">{kiri}</span>
      <span className={`shrink-0 tabular-nums ${nilai < 0 ? 'text-red-600' : ''}`}>{formatRp(nilai)}</span>
    </li>
  )

  if (!user || user.role === 'toko' || user.role === 'manajemen') return null

  return (
    <div className="px-3 py-3 md:p-6 max-w-3xl mx-auto">
      {slotSubjudul && tokoAda.length > 1 && createPortal(
        <div className="md:hidden flex items-center min-w-0">{pilihToko('subjudul-hp text-blue-100 font-normal')}</div>,
        slotSubjudul,
      )}
      <div className="hidden md:flex items-center justify-between mb-4">
        <h1 className="text-xl font-bold">Prestasi</h1>
        <div className="text-sm border rounded-lg px-3 py-1.5 bg-white">{pilihToko('text-gray-700 font-medium')}</div>
      </div>

      {pilihPeriode && (
        <div className="fixed inset-0 z-50 bg-black/40 flex items-end md:items-center justify-center" onClick={() => setPilihPeriode(false)}>
          <div role="dialog" aria-label="Pilih periode" onClick={(e) => e.stopPropagation()}
            className="w-full md:max-w-sm bg-white rounded-t-2xl md:rounded-2xl p-4 space-y-4 pb-[max(1rem,env(safe-area-inset-bottom))]">
            {[...semuaTahun].reverse().map((tahun) => (
              <div key={tahun} className="space-y-1.5">
                <button type="button" onClick={() => gantiPeriode(tahun)} aria-pressed={periode === tahun}
                  className={`w-full h-10 rounded-xl text-sm font-medium ${periode === tahun ? 'bg-blue-600 text-white' : 'bg-gray-100 text-gray-700 active:bg-gray-200'}`}>
                  Setahun {tahun}
                </button>
                <div className="grid grid-cols-4 gap-1.5">
                  {NAMA_BULAN.map((nm, i) => {
                    const b = `${tahun}-${String(i + 1).padStart(2, '0')}`
                    const ada = semuaBulan.includes(b)
                    return (
                      <button key={b} type="button" disabled={!ada} onClick={() => gantiPeriode(b)} aria-pressed={b === periode} aria-label={`${nm} ${tahun}`}
                        className={`h-10 rounded-xl text-sm ${b === periode ? 'bg-blue-600 text-white font-medium' : ada ? 'text-gray-700 active:bg-gray-100' : 'text-gray-300'}`}>
                        {nm.slice(0, 3)}
                      </button>
                    )
                  })}
                </div>
              </div>
            ))}
          </div>
        </div>
      )}

      {/* Periode + total margin semua teknisi */}
      <div className="bg-white rounded-xl">
        <div className="pl-3.5 pr-1.5 pt-1 flex items-center justify-between">
          <button type="button" aria-haspopup="dialog" aria-label={`Pilih periode, sekarang ${labelPeriode(periode)}`} onClick={() => setPilihPeriode(true)}
            className="h-10 -ml-2 px-2 rounded-lg inline-flex items-center gap-1 text-[15px] font-semibold text-gray-900 active:bg-gray-100">
            {labelPeriode(periode)}
            <svg viewBox="0 0 20 20" fill="none" stroke="currentColor" strokeWidth="2.2" className="w-3.5 h-3.5 text-gray-400" aria-hidden="true"><path d="M5 8l5 5 5-5" strokeLinecap="round" strokeLinejoin="round" /></svg>
          </button>
          <div className="flex items-center">
            <Panah arah="kiri" aria-label="Periode sebelumnya" disabled={posisi <= 0} onClick={() => gantiPeriode(urutan[posisi - 1])} />
            <Panah arah="kanan" aria-label="Periode berikutnya" disabled={posisi >= urutan.length - 1} onClick={() => gantiPeriode(urutan[posisi + 1])} />
          </div>
        </div>
        <div className="px-3.5 pb-3.5">
          <div className="text-xs text-gray-400">Total margin</div>
          <div data-total className={`text-2xl font-bold tabular-nums ${total < 0 ? 'text-red-600' : 'text-gray-900'}`}>{memuat ? '…' : formatRp(total)}</div>
        </div>
      </div>

      {memuat ? (
        <p className="py-10 text-sm text-gray-400 text-center">Memuat…</p>
      ) : teknisi.length === 0 ? (
        <p className="py-10 text-sm text-gray-400 text-center">Belum ada margin di {labelPeriode(periode).toLowerCase()}.</p>
      ) : (
        // Satu baris per teknisi, margin terbesar di atas; ketuk untuk rinciannya
        // (sebulan: per transaksi, setahun: per bulan).
        <div className="mt-3 bg-white rounded-xl overflow-hidden divide-y divide-gray-100" aria-label="Margin per teknisi">
          {teknisi.map((t) => {
            const buka = terbuka === t.nama
            return (
              <section key={t.nama} data-teknisi={t.nama}>
                <button type="button" onClick={() => setTerbuka(buka ? null : t.nama)} aria-expanded={buka}
                  className="w-full px-3.5 py-3 text-left active:bg-gray-50">
                  <span className="flex items-baseline justify-between gap-3">
                    <span className="min-w-0 truncate text-sm font-medium text-gray-900">{t.nama}</span>
                    <span className={`shrink-0 text-sm font-semibold tabular-nums ${t.margin < 0 ? 'text-red-600' : 'text-gray-900'}`}>{formatRp(t.margin)}</span>
                  </span>
                  <span className="mt-2 flex items-center gap-3">
                    <span className="flex-1 h-1.5 rounded-full bg-gray-100 overflow-hidden">
                      <span className="block h-full rounded-full bg-blue-500" style={{ width: `${Math.max(0, (t.margin / tertinggi) * 100)}%` }} />
                    </span>
                    <span className="shrink-0 text-xs text-gray-400 tabular-nums">{t.transaksi.length} transaksi</span>
                  </span>
                </button>
                {buka && (
                  <ul className="bg-gray-50 py-1.5">
                    {setahun(periode)
                      ? Object.keys(t.bulan).sort().map((b) => barisRincian(b, NAMA_BULAN[Number(b.slice(5)) - 1], t.bulan[b]))
                      : t.transaksi.map((x) => barisRincian(x.kode,
                        <>{namaDariKode(x.kode)}{x.tgl && <span className="text-gray-400"> · {Number(x.tgl.slice(8))} {NAMA_BULAN[Number(x.tgl.slice(5, 7)) - 1].slice(0, 3)}</span>}</>, x.margin))}
                  </ul>
                )}
              </section>
            )
          })}
        </div>
      )}
    </div>
  )
}
