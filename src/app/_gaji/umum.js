'use client'

// Bagian bersama halaman Presensi, Penentuan Gaji & Pengambilan Gaji.
import { useEffect, useMemo, useState } from 'react'
import { db } from '@/lib/firebase'
import { collection, doc, onSnapshot, query, where } from 'firebase/firestore'
import { bulanWIB } from '@/lib/tanggal'
import { aturanGaji, hitungGaji, marginPerTeknisi } from '@/lib/gaji'
import { geserBulan, labelBulan } from '../pribadi/_ui/umum'

export const BULAN_AWAL = '2026-01'
export const TOKO_REKAP = ['QT', 'BTM']
export const namaRapi = (k) => String(k?.nama || '').replace(/\s+/g, ' ').trim()

// Dengarkan satu dokumen; undefined = masih dimuat, null = belum ada.
function useDok(jalur) {
  const [isi, setIsi] = useState({ jalur: '', data: undefined })
  useEffect(() => {
    if (!jalur) return
    return onSnapshot(doc(db, ...jalur.split('/')), (s) => setIsi({ jalur, data: s.exists() ? s.data() : null }), () => setIsi({ jalur, data: null }))
  }, [jalur])
  return isi.jalur === jalur ? isi.data : undefined
}

export function useKaryawan(aktif) {
  const [daftar, setDaftar] = useState(null)
  useEffect(() => {
    if (!aktif) return
    return onSnapshot(collection(db, 'karyawan'), (s) => setDaftar(s.docs.map((d) => ({ id: d.id, ...d.data() })).filter((k) => k.role !== 'owner')))
  }, [aktif])
  return daftar
}

export const usePresensiBulan = (aktif, bulan) => useDok(aktif ? `presensiBulan/${bulan}` : '')

// Yang ditampilkan di suatu bulan: karyawan yang punya data di bulan itu, dan
// (khusus bulan berjalan) semua yang masih aktif.
export const karyawanBulan = (daftar, bulan, punyaData) => (daftar || [])
  .filter((k) => punyaData(k.id) || (k.statusAktif && bulan >= bulanWIB()))
  .sort((a, b) => urutJabatan(a) - urutJabatan(b) || namaRapi(a).localeCompare(namaRapi(b)))
const urutJabatan = (k) => { const i = ['Teknisi', 'CS', 'Helper', 'Marketing'].indexOf(k.jabatan); return i < 0 ? 9 : i }

// Gaji tiap orang di suatu bulan. Dipakai Penentuan/Pengambilan Gaji & Profit.
export const susunBarisGaji = ({ karyawan, bulan, presensi, gaji, gajiLalu, rekap, ambil }) => {
  const margin = marginPerTeknisi(rekap)
  const punyaAmbil = new Set(ambil.map((a) => a.idKaryawan))
  return karyawanBulan(karyawan, bulan, (id) => !!presensi?.hari?.[id] || !!gaji?.karyawan?.[id] || punyaAmbil.has(id)).map((k) => {
    const aturan = aturanGaji(k.id, gaji, gajiLalu, k)
    return { ...k, nama: namaRapi(k), aturan, ...hitungGaji({ hari: presensi?.hari?.[k.id], aturan, margin: margin[namaRapi(k)], ambil: ambil.filter((a) => a.idKaryawan === k.id) }) }
  })
}

export function useDataGaji(aktif, bulan) {
  const karyawan = useKaryawan(aktif)
  const presensi = usePresensiBulan(aktif, bulan)
  const gaji = useDok(aktif ? `gajiBulan/${bulan}` : '')
  const gajiLalu = useDok(aktif ? `gajiBulan/${geserBulan(bulan, -1)}` : '')
  const rekap1 = useDok(aktif ? `rekapMargin/${TOKO_REKAP[0]}_${bulan}` : '')
  const rekap2 = useDok(aktif ? `rekapMargin/${TOKO_REKAP[1]}_${bulan}` : '')
  const [ambil, setAmbil] = useState({ bulan: '', baris: [] })
  useEffect(() => {
    if (!aktif) return
    return onSnapshot(query(collection(db, 'ambilGaji'), where('bulan', '==', bulan)),
      (s) => setAmbil({ bulan, baris: s.docs.map((d) => ({ id: d.id, ...d.data() })) }), () => setAmbil({ bulan, baris: [] }))
  }, [aktif, bulan])
  const memuat = !karyawan || ambil.bulan !== bulan || [presensi, gaji, gajiLalu, rekap1, rekap2].some((x) => x === undefined)

  return useMemo(() => {
    if (memuat) return { memuat, baris: [], ambil: [], karyawan: karyawan || [], gaji: null }
    const baris = susunBarisGaji({ karyawan, bulan, presensi, gaji, gajiLalu, rekap: [rekap1, rekap2], ambil: ambil.baris })
    return { memuat, baris, ambil: ambil.baris, karyawan, gaji }
  }, [memuat, karyawan, presensi, gaji, gajiLalu, rekap1, rekap2, ambil, bulan])
}

const kelasPanah = 'w-10 h-10 grid place-items-center rounded-full text-xl leading-none text-gray-500 active:bg-gray-100 disabled:opacity-25'
export function JudulGeser({ label, sebelum, sesudah, namaGeser }) {
  return (
    <div className="pl-3.5 pr-1.5 pt-1 flex items-center justify-between">
      <span className="text-[15px] font-semibold text-gray-900">{label}</span>
      <span className="inline-flex">
        <button type="button" aria-label={`${namaGeser} sebelumnya`} disabled={!sebelum} onClick={sebelum || undefined} className={kelasPanah}>‹</button>
        <button type="button" aria-label={`${namaGeser} berikutnya`} disabled={!sesudah} onClick={sesudah || undefined} className={kelasPanah}>›</button>
      </span>
    </div>
  )
}
export const JudulBulan = ({ bulan, onGanti }) => (
  <JudulGeser label={labelBulan(bulan)} namaGeser="Bulan"
    sebelum={bulan > BULAN_AWAL && (() => onGanti(geserBulan(bulan, -1)))}
    sesudah={bulan < bulanWIB() && (() => onGanti(geserBulan(bulan, 1)))} />
)
