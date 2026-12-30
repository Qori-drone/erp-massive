'use client'

// Presensi (owner): kehadiran harian + rekap sebulan. Data & rumus: lib/gaji.js.
// Tanggal ke depan (sampai akhir bulan depan) hanya bisa diisi status rencana:
// Bonus (libur) & Ijin.
import { useState } from 'react'
import { db } from '@/lib/firebase'
import { deleteField, doc, setDoc } from 'firebase/firestore'
import { bulanWIB, tambahHariTanggal, tanggalWIB } from '@/lib/tanggal'
import { STATUS_PRESENSI, hitungPresensi, statusPresensi } from '@/lib/gaji'
import { Lembar, geserBulan, labelBulan, labelTanggal, useKhususOwner } from '../pribadi/_ui/umum'
import { BULAN_AWAL, JudulBulan, JudulGeser, karyawanBulan, namaRapi, useKaryawan, usePresensiBulan } from '../_gaji/umum'

const Lencana = ({ kunci }) => {
  const s = statusPresensi(kunci)
  return <span className={`shrink-0 px-2.5 h-7 inline-flex items-center rounded-full text-xs font-medium ${s ? s.warna : 'bg-gray-100 text-gray-400'}`}>{s ? s.label : 'Belum diisi'}</span>
}

const akhirBulan = (b) => `${b}-${new Date(Date.UTC(Number(b.slice(0, 4)), Number(b.slice(5)), 0)).getUTCDate()}`
const batasRencana = () => akhirBulan(geserBulan(bulanWIB(), 1))

// Kalender sebulan milik satu karyawan; ketuk tanggal lalu pilih statusnya.
function LembarPresensi({ karyawan, tanggal, onTanggal, hari, onTutup }) {
  const bulan = tanggal.slice(0, 7)
  const [y, m] = bulan.split('-').map(Number)
  const jumlahHari = new Date(Date.UTC(y, m, 0)).getUTCDate()
  const kosongDepan = (new Date(Date.UTC(y, m - 1, 1)).getUTCDay() + 6) % 7 // Senin di kiri
  const nanti = tanggal > tanggalWIB()
  const batas = batasRencana()
  const terpilih = hari?.[tanggal.slice(8)]
  const isi = (kunci) => setDoc(doc(db, 'presensiBulan', bulan), {
    bulan, hari: { [karyawan.id]: { [tanggal.slice(8)]: kunci === terpilih ? deleteField() : kunci } },
  }, { merge: true }).catch((e) => alert('Gagal menyimpan: ' + e.message))
  return (
    <Lembar judul={namaRapi(karyawan)} onTutup={onTutup}>
      <p className="mb-2 text-[13px] text-gray-500">{labelBulan(bulan)} · {hitungPresensi(hari).poin} poin</p>
      <div className="grid grid-cols-7 gap-1 text-center">
        {['Sen', 'Sel', 'Rab', 'Kam', 'Jum', 'Sab', 'Min'].map((h) => <span key={h} className="pb-0.5 text-[11px] text-gray-400">{h}</span>)}
        {Array.from({ length: 42 }, (_, i) => {
          const n = i - kosongDepan + 1
          if (n < 1 || n > jumlahHari) return <span key={i} className="h-9" />
          const t = `${bulan}-${String(n).padStart(2, '0')}`
          const s = statusPresensi(hari?.[t.slice(8)])
          return (
            <button key={i} type="button" disabled={t > batas} onClick={() => onTanggal(t)} aria-pressed={t === tanggal} aria-label={`${labelTanggal(t)}: ${s?.label || 'belum diisi'}`}
              className={`h-9 rounded-lg text-[13px] tabular-nums disabled:text-gray-300 ${s ? `${s.warna} font-medium` : 'bg-gray-50 text-gray-500'} ${t === tanggal ? 'ring-2 ring-inset ring-blue-500' : ''}`}>{n}</button>
          )
        })}
      </div>
      <p className="mt-2 mb-2 text-sm font-medium text-gray-900">{labelTanggal(tanggal)}</p>
      <div className="grid grid-cols-2 gap-1.5">
        {STATUS_PRESENSI.map((s) => (
          <button key={s.kunci} type="button" aria-pressed={terpilih === s.kunci} disabled={nanti && !s.rencana && terpilih !== s.kunci} onClick={() => isi(s.kunci)}
            className={`h-10 rounded-xl text-[13px] disabled:bg-gray-50 disabled:text-gray-300 ${terpilih === s.kunci ? 'bg-blue-600 text-white font-medium' : 'bg-gray-100 text-gray-700 active:bg-gray-200'}`}>{s.label}</button>
        ))}
      </div>
    </Lembar>
  )
}

export default function PresensiPage() {
  const owner = useKhususOwner()
  const [tanggal, setTanggal] = useState(() => tanggalWIB())
  const [buka, setBuka] = useState('') // id karyawan
  const bulan = tanggal.slice(0, 7)
  const semua = useKaryawan(owner)
  const presensi = usePresensiBulan(owner, bulan)
  if (!owner) return null

  const hariIni = tanggalWIB()
  const memuat = !semua || presensi === undefined
  const daftar = memuat ? [] : karyawanBulan(semua, bulan, (id) => !!Object.keys(presensi?.hari?.[id] || {}).length)
  const harian = daftar.filter((k) => k.statusAktif || presensi?.hari?.[k.id]?.[tanggal.slice(8)])
  const batas = batasRencana()
  const gantiBulan = (b) => setTanggal(b === bulanWIB() ? hariIni : b > bulanWIB() ? `${b}-01` : akhirBulan(b))
  const belumDiisi = harian.filter((k) => k.statusAktif && !presensi?.hari?.[k.id]?.[tanggal.slice(8)])
  const liburSemua = () => {
    if (!confirm(`${labelTanggal(tanggal)} libur (Bonus) untuk ${belumDiisi.map((k) => k.namaPanggilan || namaRapi(k)).join(', ')}?`)) return
    setDoc(doc(db, 'presensiBulan', bulan), {
      bulan, hari: Object.fromEntries(belumDiisi.map((k) => [k.id, { [tanggal.slice(8)]: 'bonus' }])),
    }, { merge: true }).catch((e) => alert('Gagal menyimpan: ' + e.message))
  }
  const terbuka = daftar.find((k) => k.id === buka)
  const kosong = <p className="px-3.5 py-6 text-center text-sm text-gray-400">{memuat ? 'Memuat…' : 'Belum ada data.'}</p>

  return (
    <div className="px-3 py-3 md:p-8 md:max-w-2xl md:mx-auto">
      <h1 className="hidden md:block mb-5 text-2xl font-bold text-gray-900">Presensi</h1>
      <section className="bg-white rounded-xl overflow-hidden" aria-label="Kehadiran harian">
        <JudulGeser label={tanggal === hariIni ? `Hari ini, ${labelTanggal(tanggal).split(', ')[1]}` : labelTanggal(tanggal)} namaGeser="Tanggal"
          sebelum={tanggal > `${BULAN_AWAL}-01` && (() => setTanggal(tambahHariTanggal(tanggal, -1)))}
          sesudah={tanggal < batas && (() => setTanggal(tambahHariTanggal(tanggal, 1)))} />
        {harian.length === 0 ? kosong : harian.map((k) => (
          <button key={k.id} type="button" onClick={() => setBuka(k.id)} className="w-full px-3.5 py-2 flex items-center justify-between gap-3 border-t border-gray-100 text-left active:bg-gray-50">
            <span className="min-w-0 truncate text-sm text-gray-900">{namaRapi(k)}</span>
            <Lencana kunci={presensi?.hari?.[k.id]?.[tanggal.slice(8)]} />
          </button>
        ))}
        {belumDiisi.length > 0 && <button type="button" onClick={liburSemua} className="w-full h-11 border-t border-gray-100 text-sm font-medium text-blue-600 active:bg-gray-50">{belumDiisi.length === harian.length ? 'Libur semua' : 'Libur untuk yang belum diisi'}</button>}
      </section>
      <section className="mt-3 bg-white rounded-xl overflow-hidden" aria-label="Rekap sebulan">
        <JudulBulan bulan={bulan} onGanti={gantiBulan} maks={batas.slice(0, 7)} />
        {daftar.length === 0 ? kosong : daftar.map((k) => {
          const h = hitungPresensi(presensi?.hari?.[k.id])
          return (
            <button key={k.id} type="button" data-rekap={k.id} onClick={() => setBuka(k.id)} className="w-full px-3.5 py-2.5 flex items-center justify-between gap-3 border-t border-gray-100 text-left active:bg-gray-50">
              <span className="min-w-0">
                <span className="block truncate text-sm text-gray-900">{namaRapi(k)}</span>
                <span className="block text-xs text-gray-400">{STATUS_PRESENSI.filter((s) => h.jumlah[s.kunci]).map((s) => `${s.label} ${h.jumlah[s.kunci]}`).join(' · ') || 'Belum ada presensi'}</span>
              </span>
              <span className="shrink-0 text-sm font-semibold tabular-nums text-gray-900">{h.poin} <span className="font-normal text-gray-400">poin</span></span>
            </button>
          )
        })}
      </section>
      {terbuka && <LembarPresensi karyawan={terbuka} tanggal={tanggal} onTanggal={setTanggal} hari={presensi?.hari?.[terbuka.id]} onTutup={() => setBuka('')} />}
    </div>
  )
}
