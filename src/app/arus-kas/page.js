'use client'

// Arus Kas (owner): kas susuk & Operasional dan Stok yang SEHARUSNYA ada di laci toko,
// per bulan. Rumus: lib/arusKas.js.
import { namaToko } from '@/lib/tim'
import { useEffect, useState, useSyncExternalStore } from 'react'
import { createPortal } from 'react-dom'
import { db } from '@/lib/firebase'
import { collection, onSnapshot } from 'firebase/firestore'
import { bulanWIB } from '@/lib/tanggal'
import { hitungArusKas } from '@/lib/arusKas'
import { NAMA_KAS_OPS } from '@/lib/operasional'
import { dengarSetoran } from '@/lib/setoran'
import { tokoBerlaku, tokoDiPeriode } from '@/lib/tokoAktif'
import { geserBulan, labelBulan, labelTanggal, useKhususOwner } from '../pribadi/_ui/umum'
import { BULAN_AWAL, BarisRinci, JudulBulan, TOKO_REKAP, rupiah } from '../_gaji/umum'

const KOLEKSI = ['rekapOmsetCash', 'rekapModalCash', 'rekapOperasional']
const ambilSlotSubjudul = () => document.getElementById('slot-subjudul-hp')
const tanpaLangganan = () => () => {}

function KartuKas({ kunci, judul, waktu, isi, gagal, buka, onAlih }) {
  return (
    <section data-kas={kunci} aria-label={judul} className="mt-3 bg-white rounded-xl overflow-hidden">
      <div className="px-3.5 pt-3 pb-3.5">
        <h2 className="text-[15px] font-semibold text-gray-900">{judul}</h2>
        <p className="mt-1.5 text-xs text-gray-400">Seharusnya {waktu}</p>
        <p data-akhir className={`text-[28px] leading-9 font-bold tabular-nums ${isi?.akhir < 0 ? 'text-red-600' : 'text-gray-900'}`}>{isi ? rupiah(isi.akhir) : gagal ? 'Gagal dimuat' : '…'}</p>
      </div>
      {isi && (
        <>
          <div className="border-t border-gray-100 pl-3.5 pr-9 py-3 flex justify-between gap-3 text-sm"><span className="text-gray-600">Sisa bulan lalu</span><span data-awal className="font-medium tabular-nums text-gray-900">{rupiah(isi.awal)}</span></div>
          {isi.baris.map((b) => (
            <BarisRinci key={b.label} label={b.label} nilai={rupiah(b.nilai)} buka={buka === `${kunci}|${b.label}`} onBuka={() => onAlih(`${kunci}|${b.label}`)}
              rincian={b.rincian.map(([t, n, nama]) => [[t ? labelTanggal(t) : 'Unit belum diambil', nama].filter(Boolean).join(' · '), n])} />
          ))}
        </>
      )}
    </section>
  )
}

export default function ArusKasPage() {
  const owner = useKhususOwner()
  const [pilihan, setToko] = useState(TOKO_REKAP[0])
  const [bulan, setBulan] = useState(() => bulanWIB())
  const [data, setData] = useState({})
  const [setoran, setSetoran] = useState(null)
  const [gagal, setGagal] = useState(false)
  const [buka, setBuka] = useState('')
  const slotSubjudul = useSyncExternalStore(tanpaLangganan, ambilSlotSubjudul, () => null)

  useEffect(() => {
    if (!owner) return
    const lepas = KOLEKSI.map((k) => onSnapshot(collection(db, k),
      (s) => setData((p) => ({ ...p, [k]: s.docs.map((d) => ({ ...d.data(), id: d.id })) })), () => setGagal(true)))
    lepas.push(dengarSetoran('', setSetoran, () => setGagal(true)))
    return () => lepas.forEach((u) => u())
  }, [owner])
  if (!owner) return null

  const bulanIni = bulanWIB()
  const tokoAda = tokoDiPeriode(TOKO_REKAP, bulan)
  const toko = tokoBerlaku(pilihan, tokoAda, TOKO_REKAP[0])
  const h = setoran && KOLEKSI.every((k) => data[k]) ? hitungArusKas({
    kodeToko: toko, bulan, bulanAwal: BULAN_AWAL, bulanIni, geserBulan,
    omsetCash: data.rekapOmsetCash, modalCash: data.rekapModalCash, setoran, operasional: data.rekapOperasional,
  }) : null
  const waktu = bulan === bulanIni ? 'sekarang' : `akhir ${labelBulan(bulan)}`
  const alih = (k) => setBuka(buka === k ? '' : k)
  const pilihToko = (kelas) => tokoAda.length === 1 ? <span className={kelas}>{namaToko(toko)}</span> : (
    <span className="relative inline-flex items-center">
      <select value={toko} onChange={(e) => { setToko(e.target.value); setBuka('') }} aria-label="Pilih toko" className={`appearance-none [field-sizing:content] bg-transparent pr-4 outline-none ${kelas}`}>
        {tokoAda.map((t) => <option key={t} value={t} className="text-gray-800">{namaToko(t)}</option>)}
      </select>
      <svg viewBox="0 0 20 20" fill="none" stroke="currentColor" strokeWidth="2.5" aria-hidden="true" className={`pointer-events-none absolute right-0 w-3 h-3 ${kelas}`}><path d="M5 8l5 5 5-5" strokeLinecap="round" strokeLinejoin="round" /></svg>
    </span>
  )
  return (
    <div className="px-3 py-3 md:p-8 md:max-w-2xl md:mx-auto">
      {slotSubjudul && tokoAda.length > 1 && createPortal(<div className="md:hidden flex items-center">{pilihToko('subjudul-hp text-blue-100')}</div>, slotSubjudul)}
      <div className="hidden md:flex items-center justify-between mb-5">
        <h1 className="text-2xl font-bold text-gray-900">Arus Kas</h1>
        <div className="text-sm border rounded-lg px-3 py-1.5 bg-white">{pilihToko('text-gray-700')}</div>
      </div>
      <div className="bg-white rounded-xl pb-1"><JudulBulan bulan={bulan} onGanti={(b) => { setBulan(b); setBuka('') }} /></div>
      <KartuKas kunci="susuk" judul="Kas Susuk" waktu={waktu} isi={h?.susuk} gagal={gagal} buka={buka} onAlih={alih} />
      <KartuKas kunci="belanja" judul={NAMA_KAS_OPS} waktu={waktu} isi={h?.belanja} gagal={gagal} buka={buka} onAlih={alih} />
    </div>
  )
}
