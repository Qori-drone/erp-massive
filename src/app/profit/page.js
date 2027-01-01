'use client'

// Profit Massive Indonesia (owner): hasil toko (margin − gaji teknisi) − biaya pusat, per
// bulan atau setahun. Rumus: lib/profit.js.
import { useEffect, useState } from 'react'
import { db } from '@/lib/firebase'
import { collection, doc, getDoc, getDocs, query, where } from 'firebase/firestore'
import { bulanWIB } from '@/lib/tanggal'
import { gabungProfit, hitungProfit } from '@/lib/profit'
import { namaToko } from '@/lib/tim'
import { geserBulan, labelBulan, useKhususOwner } from '../pribadi/_ui/umum'
import { isiBulanan, kueriBulanan } from '@/lib/operasionalBulanan'
import { BULAN_AWAL, BarisRinci, JudulGeser, TOKO_REKAP, rupiah, susunBarisGaji } from '../_gaji/umum'

const bulanSetahun = (tahun) => Array.from({ length: 12 }, (_, i) => `${tahun}-${String(i + 1).padStart(2, '0')}`).filter((b) => b >= BULAN_AWAL && b <= bulanWIB())

const isiDok = async (jalur) => { const s = await getDoc(doc(db, ...jalur.split('/'))); return s.exists() ? s.data() : null }
const isiKueri = async (q) => (await getDocs(q)).docs.map((d) => ({ id: d.id, ...d.data() }))
const muatBulan = async (bulan, karyawan) => {
  const [presensi, gaji, gajiLalu, rekap, rekapModalStok, ambil, biaya] = await Promise.all([
    isiDok(`presensiBulan/${bulan}`), isiDok(`gajiBulan/${bulan}`), isiDok(`gajiBulan/${geserBulan(bulan, -1)}`),
    Promise.all(TOKO_REKAP.map((t) => isiDok(`rekapMargin/${t}_${bulan}`))),
    Promise.all(TOKO_REKAP.map((t) => isiDok(`rekapModalStok/${t}_${bulan}`))),
    isiKueri(query(collection(db, 'ambilGaji'), where('bulan', '==', bulan))),
    getDocs(kueriBulanan(bulan)).then(isiBulanan),
  ])
  return hitungProfit({ rekapMargin: rekap, rekapModalStok, biaya, ambil, barisGaji: susunBarisGaji({ karyawan, bulan, presensi, gaji, gajiLalu, rekap, ambil }) })
}

function Jumlah({ kunci, label, nilai }) {
  return (
    <div className="border-t border-gray-100 pl-3.5 pr-9 py-3 flex justify-between gap-3 text-sm font-semibold text-gray-900">
      <span>{label}</span><span data-jumlah={kunci} className={`tabular-nums ${kunci === 'hasil-toko' && nilai < 0 ? 'text-red-600' : ''}`}>{rupiah(nilai)}</span>
    </div>
  )
}

export default function ProfitPage() {
  const owner = useKhususOwner()
  const [bulan, setBulan] = useState(() => bulanWIB())
  const [setahun, setSetahun] = useState(false)
  const [karyawan, setKaryawan] = useState(null)
  const [hasil, setHasil] = useState({}) // bulan -> hasil hitungProfit
  const [gagal, setGagal] = useState(false)
  const [buka, setBuka] = useState('')
  const tahun = bulan.slice(0, 4)
  const dipakai = setahun ? bulanSetahun(tahun) : [bulan]
  const kunci = dipakai.join('|')

  useEffect(() => {
    if (!owner) return
    isiKueri(collection(db, 'karyawan')).then((l) => setKaryawan(l.filter((k) => k.role !== 'owner'))).catch(() => setGagal(true))
  }, [owner])
  useEffect(() => {
    if (!karyawan) return
    kunci.split('|').forEach((b) => muatBulan(b, karyawan).then((h) => setHasil((p) => ({ ...p, [b]: h }))).catch(() => setGagal(true)))
  }, [karyawan, kunci])
  if (!owner) return null

  const siap = dipakai.every((b) => hasil[b])
  const h = siap ? gabungProfit(dipakai.map((b) => hasil[b])) : null
  const alih = (k) => setBuka(buka === k ? '' : k)
  const geserTahun = (n) => setBulan(`${Number(tahun) + n}-${n < 0 ? '12' : '01'}`)
  const bulanIni = bulanWIB()
  return (
    <div className="px-3 py-3 md:p-8 md:max-w-2xl md:mx-auto">
      <h1 className="hidden md:block mb-5 text-2xl font-bold text-gray-900">Profit Massive Indonesia</h1>
      <div role="radiogroup" aria-label="Periode" className="mb-3 grid grid-cols-2 gap-1 p-1 rounded-xl bg-gray-200/70">
        {[[false, 'Bulanan'], [true, 'Setahun']].map(([v, l]) => (
          <button key={l} type="button" role="radio" aria-checked={setahun === v} onClick={() => setSetahun(v)}
            className={`h-9 rounded-lg text-sm ${setahun === v ? 'bg-white font-semibold text-gray-900 shadow-sm' : 'text-gray-500'}`}>{l}</button>
        ))}
      </div>
      <div className="bg-white rounded-xl overflow-hidden">
        {setahun
          ? <JudulGeser label={`Tahun ${tahun}`} namaGeser="Tahun" sebelum={tahun > BULAN_AWAL.slice(0, 4) && (() => geserTahun(-1))} sesudah={tahun < bulanIni.slice(0, 4) && (() => geserTahun(1))} />
          : <JudulGeser label={labelBulan(bulan)} namaGeser="Bulan" sebelum={bulan > BULAN_AWAL && (() => setBulan(geserBulan(bulan, -1)))} sesudah={bulan < bulanIni && (() => setBulan(geserBulan(bulan, 1)))} />}
        <div className="px-3.5 pb-3.5">
          <p className="text-xs text-gray-400">{dipakai.includes(bulanIni) ? 'Profit sampai hari ini' : 'Profit'}</p>
          <p data-profit className={`text-[28px] leading-9 font-bold tabular-nums ${h && h.profit < 0 ? 'text-red-600' : 'text-gray-900'}`}>{h ? rupiah(h.profit) : gagal ? 'Gagal dimuat' : '…'}</p>
        </div>
        {h && (
          <>
            <div className="border-t border-gray-100 pl-3.5 pr-9 py-3 flex justify-between gap-3 text-sm"><span className="text-gray-600">Margin</span><span data-margin className="font-medium tabular-nums text-gray-900">{rupiah(h.margin)}</span></div>
            <BarisRinci label="Gaji teknisi" nilai={rupiah(-h.totalGajiTeknisi)} rincian={h.gajiTeknisi} buka={buka === 'teknisi'} onBuka={() => alih('teknisi')} />
            {h.perToko.length > 1 && h.perToko.map((t) => <BarisRinci key={t.kode} label={namaToko(t.kode)} nilai={rupiah(t.hasil)} buka={buka === t.kode} onBuka={() => alih(t.kode)}
              rincian={[['Margin', t.margin], ...Object.entries(t.gaji).sort((a, b) => b[1] - a[1]).map(([nama, n]) => [`Gaji ${nama}`, -n])]} />)}
            <Jumlah kunci="hasil-toko" label={h.perToko.length === 1 ? `Hasil ${namaToko(h.perToko[0].kode)}` : 'Hasil semua toko'} nilai={h.hasilToko} />
          </>
        )}
      </div>
      {h && (
        <div className="mt-3 bg-white rounded-xl overflow-hidden">
          <div className="-mt-px"><BarisRinci label="Gaji tim Massive" nilai={rupiah(-h.totalGajiPusat)} rincian={h.gajiPusat} buka={buka === 'pusat'} onBuka={() => alih('pusat')} /></div>
          <BarisRinci label="Operasional" nilai={rupiah(-h.totalOperasional)} rincian={h.operasional} buka={buka === 'operasional'} onBuka={() => alih('operasional')} />
          <Jumlah kunci="biaya-pusat" label="Biaya Massive Indonesia" nilai={-h.biayaPusat} />
        </div>
      )}
      {h && h.totalLain !== 0 && (
        <div className="mt-3 bg-white rounded-xl overflow-hidden">
          <div className="-mt-px"><BarisRinci label="Uang keluar lain" nilai={rupiah(-h.totalLain)} rincian={h.lain} buka={buka === 'lain'} onBuka={() => alih('lain')} /></div>
          <div className="border-t border-gray-100 pl-3.5 pr-9 py-3 flex justify-between gap-3 text-sm"><span className="text-gray-600">Sisa setelah itu</span><span data-sisa className={`font-semibold tabular-nums ${h.sisa < 0 ? 'text-red-600' : 'text-gray-900'}`}>{rupiah(h.sisa)}</span></div>
        </div>
      )}
      {h && setahun && (
        <ul className="mt-3 bg-white rounded-xl overflow-hidden divide-y divide-gray-100" aria-label="Profit per bulan">
          {[...dipakai].reverse().map((b) => (
            <li key={b}>
              <button type="button" data-bulan={b} onClick={() => { setBulan(b); setSetahun(false); setBuka('') }} className="w-full px-3.5 py-2.5 flex justify-between gap-3 text-left text-sm active:bg-gray-50">
                <span className="text-gray-600">{labelBulan(b).split(' ')[0]}</span>
                <span className={`font-medium tabular-nums ${hasil[b].profit < 0 ? 'text-red-600' : 'text-gray-900'}`}>{rupiah(hasil[b].profit)}</span>
              </button>
            </li>
          ))}
        </ul>
      )}
    </div>
  )
}
