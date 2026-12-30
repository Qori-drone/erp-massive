'use client'

// Bagian bersama Kas Terkini (pribadi owner) & Kas Opname (toko): pecahan uang,
// petak isian, tab, dan pil selisih — supaya kedua halaman selalu seragam.
import { waktuWIB } from '@/lib/tanggal'
import { angka, formatRp } from './umum'

export const PECAHAN = [
  { bentuk: 'Kertas', nilai: [100000, 75000, 50000, 20000, 10000, 5000, 2000, 1000] },
  { bentuk: 'Koin', nilai: [1000, 500, 200, 100] },
]
export const kunci = (bentuk, n) => `${bentuk.toLowerCase()}_${n}`
export const hitung = (isi) => PECAHAN.reduce((s, p) => s + p.nilai.reduce((t, n) => t + n * angka(isi[kunci(p.bentuk, n)]), 0), 0)
export const labelWaktu = (iso) => waktuWIB(new Date(iso), { day: 'numeric', month: 'short', year: 'numeric', hour: '2-digit', minute: '2-digit' })

// Isian di dalam petak abu; seluruh petaknya bisa diketuk.
export const kelasInput = 'block w-full min-w-0 h-6 bg-transparent text-[15px]! font-medium text-gray-900 tabular-nums outline-none placeholder:font-normal placeholder:text-gray-300'
export function PetakIsian({ label, terisi, aksi, children }) {
  return (
    <div className={`relative min-w-0 rounded-xl focus-within:ring-2 focus-within:ring-inset focus-within:ring-blue-500 ${terisi ? 'bg-blue-50' : 'bg-gray-50'}`}>
      <label className="block px-3 py-1.5">
        <span className={`block truncate text-xs text-gray-500 ${aksi ? 'pr-5' : ''}`}>{label}</span>
        {children}
      </label>
      {aksi}
    </div>
  )
}

export const warnaSelisih = (n) => (n === 0 ? 'text-green-700' : n < 0 ? 'text-red-600' : 'text-amber-700')
export const teksSelisih = (n) => `${n < 0 ? '−' : n > 0 ? '+' : ''}${formatRp(Math.abs(n))}`
// Nama-nama tab + jumlah besar bagian yang dibuka. Dipakai formulir & rincian.
export function KepalaKas({ daftar, aktif, onPilih, jumlah, warna = 'text-gray-900' }) {
  return (
    <div className="shrink-0 px-4 pb-3">
      <div role="tablist" aria-label="Bagian kas" className="flex justify-between border-b border-gray-100">
        {daftar.map(([k, label]) => (
          <button key={k} type="button" role="tab" aria-selected={aktif === k} onClick={() => onPilih(k)}
            className={`${daftar.length < 3 ? 'flex-1 ' : ''}-mb-px px-1 pb-2 border-b-2 text-[13px] ${aktif === k ? 'border-blue-600 font-semibold text-blue-600' : 'border-transparent text-gray-500'}`}>{label}</button>
        ))}
      </div>
      {jumlah !== undefined && <p data-jumlah className={`mt-3 text-[22px] leading-7 font-semibold tabular-nums ${warna}`}>{jumlah}</p>}
    </div>
  )
}

export function Petak({ label, nilai, kecil, lebar }) {
  return (
    <li className={`min-w-0 px-3 py-2 rounded-xl bg-gray-50 ${lebar ? 'flex items-center justify-between gap-3' : ''}`}>
      <span className="block min-w-0">
        <span className={`block truncate ${lebar ? 'text-sm text-gray-900' : 'text-xs text-gray-500'}`}>{label}</span>
        {kecil && <span className="block truncate text-xs text-gray-400 tabular-nums">{kecil}</span>}
      </span>
      <span className="block shrink-0 text-sm font-medium tabular-nums text-gray-900">{nilai}</span>
    </li>
  )
}
