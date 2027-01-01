'use client'

// Kekayaan Massive Indonesia (owner): aset, liabilitas & ekuitas saat ini. Rumus: lib/neraca.js.
// Hemat read: rekap bulanan, stok yang masih ada, dan daftar inventaris.
import { useCallback, useEffect, useState } from 'react'
import Link from 'next/link'
import { db } from '@/lib/firebase'
import { collection, doc, getDoc, getDocs, limit, orderBy, query, where } from 'firebase/firestore'
import { hitungLiquid } from '@/lib/kasPribadi'
import { hitungNeraca } from '@/lib/neraca'
import { saldoPerToko } from '@/lib/operasional'
import { isiBulanan } from '@/lib/operasionalBulanan'
import { useSeharusnya } from '@/lib/posisiKas'
import { kueriStokAda } from '@/lib/stok'
import { bulanWIB, tanggalWIB } from '@/lib/tanggal'
import { TOKO, useUangToko } from '@/lib/uangToko'
import { BarisRinci, rupiah } from '../_gaji/umum'
import { useKhususOwner } from '../pribadi/_ui/umum'

const isi = (s) => s.docs.map((d) => ({ ...d.data(), id: d.id }))

function Bagian({ judul, total, baris, buka, onAlih }) {
  const tampil = baris.filter((b) => b.nilai || b.rincian.length)
  return (
    <section aria-label={judul} className="mt-3 bg-white rounded-xl overflow-hidden">
      <p className="pl-3.5 pr-9 py-3 flex justify-between gap-3 text-sm font-semibold text-gray-900"><span>{judul}</span><span data-total={judul} className="tabular-nums">{rupiah(total)}</span></p>
      {tampil.map((b) => <BarisRinci key={b.label} label={b.label} nilai={rupiah(b.nilai)} rincian={b.rincian} buka={buka === b.label} onBuka={() => onAlih(b.label)} />)}
    </section>
  )
}

export default function KekayaanTokoPage() {
  const owner = useKhususOwner()
  const [data, setData] = useState(null)
  const [gagal, setGagal] = useState(false)
  const [buka, setBuka] = useState('')
  const tandaiGagal = useCallback(() => setGagal(true), [])
  const toko = useUangToko(owner, tandaiGagal)
  const { posisi: kas, gagal: gagalKas } = useSeharusnya(owner ? TOKO : '')
  useEffect(() => {
    if (!owner) return
    const belum = (k) => getDoc(doc(db, k, `${TOKO}_BlmDiambil`)).then((s) => Number(s.data()?.total) || 0)
    Promise.all([
      getDocs(kueriStokAda(TOKO)).then(isi),
      getDoc(doc(db, 'saldoSparepart', TOKO)).then((s) => saldoPerToko(s.data())),
      getDocs(query(collection(db, 'operasionalBulanan'), where('bulan', '>', bulanWIB()))).then((s) => isiBulanan(s).filter((b) => b.kodeToko === TOKO)),
      getDocs(collection(db, 'aset')).then(isi),
      Promise.all([belum('rekapOmsetCash'), belum('rekapOmsetTF')]),
      belum('rekapModalStok'),
      getDocs(query(collection(db, 'pribadiKasTerkini'), orderBy('dicatatPada', 'desc'), limit(1))).then((s) => (s.docs[0] ? hitungLiquid(s.docs[0].data()).ditahanKur : 0)),
    ]).then(([stok, saldoToko, nanti, aset, dp, tempo, ditahan]) => setData({ stok, saldoToko, nanti, aset, dp, tempo, ditahan })).catch(tandaiGagal)
  }, [owner, tandaiGagal])
  if (!owner) return null

  const h = data && toko && kas ? hitungNeraca({ ...data, kas, saldo: toko.saldo, kur: toko.kurPada(tanggalWIB()).sisa }) : null
  const alih = (k) => setBuka(buka === k ? '' : k)
  return (
    <div className="px-3 py-3 md:p-8 md:max-w-2xl md:mx-auto">
      <h1 className="hidden md:block mb-5 text-2xl font-bold text-gray-900">Kekayaan Massive Indonesia</h1>
      <div className="bg-white rounded-xl px-3.5 py-3.5">
        <p className="text-xs text-gray-400">Ekuitas (kekayaan bersih)</p>
        <p data-ekuitas className={`text-[28px] leading-9 font-bold tabular-nums ${h?.ekuitas < 0 ? 'text-red-600' : 'text-gray-900'}`}>{h ? rupiah(h.ekuitas) : gagal || gagalKas ? 'Gagal dimuat' : '…'}</p>
        {h && <p className="mt-1 text-xs text-gray-400 tabular-nums">Aset {rupiah(h.totalAset)} − liabilitas {rupiah(h.totalLiabilitas)}</p>}
      </div>
      {h && (
        <>
          <Bagian judul="Uang Massive" total={h.totalUang} baris={h.uang} buka={buka} onAlih={alih} />
          <Bagian judul="Stok milik Massive" total={h.totalStok} baris={h.stokPusat} buka={buka} onAlih={alih} />
          <Bagian judul="Aset lancar lain" total={h.totalLancar} baris={h.lancar} buka={buka} onAlih={alih} />
          <Bagian judul="Alat milik Massive" total={h.totalTetap} baris={h.tetap} buka={buka} onAlih={alih} />
          <Bagian judul="Liabilitas" total={h.totalLiabilitas} baris={h.liabilitas} buka={buka} onAlih={alih} />
          <Link href="/pribadi/uang-titip" className="mt-3 pl-3.5 pr-9 py-3 bg-white rounded-xl flex items-center justify-between gap-3 text-sm active:bg-gray-50">
            <span className="min-w-0"><span className="block text-gray-900">Dititipkan ke Anda</span><span className="block text-xs text-gray-400">Termasuk saldo ditahan, dikurangi KUR</span></span>
            <span data-titip className={`shrink-0 font-semibold tabular-nums ${h.titip < 0 ? 'text-red-600' : 'text-gray-900'}`}>{rupiah(h.titip)}</span>
          </Link>
        </>
      )}
    </div>
  )
}
