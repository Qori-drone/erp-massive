'use client'

import { useEffect } from 'react'
import { useRouter } from 'next/navigation'
import { useAuth } from '@/lib/auth'
import { tanggalWIB, jamWIB, formatTanggalID } from '@/lib/tanggal'

// Halaman utama = Dashboard (menu "Dashboard" di sidebar desktop & bar bawah HP).
// Untuk sementara isinya sambutan saja — TIDAK membaca data apa pun dari
// Firestore. Akun toko tetap langsung diarahkan ke Transaksi, akun manajemen
// ke Operasional (Transaksi itu operasional toko yang dibatasi untuknya).
const sapaanWaktu = () => {
  const jam = Number(jamWIB(new Date(), { hour: '2-digit', hour12: false }).slice(0, 2))
  if (jam < 11) return 'Selamat pagi'
  if (jam < 15) return 'Selamat siang'
  if (jam < 18) return 'Selamat sore'
  return 'Selamat malam'
}

export default function HomePage() {
  const router = useRouter()
  const { user, loading } = useAuth()
  const dialihkan = !user || user.role === 'manajemen' || user.role === 'toko'

  useEffect(() => {
    if (loading) return
    if (!user) router.replace('/login')
    else if (user.role === 'manajemen') router.replace('/operasional')
    else if (user.role === 'toko') router.replace('/transaksi')
  }, [user, loading, router])

  if (loading || dialihkan) return null

  const nama = (user.nama || user.username || '').trim()
  return (
    <div className="px-4 py-6 md:p-10 max-w-xl mx-auto">
      <div className="rounded-2xl bg-white shadow-sm border border-gray-100 overflow-hidden">
        <div className="h-1.5 bg-gradient-to-r from-blue-600 to-sky-400" />
        <div className="p-6 md:p-8">
          <p className="text-sm text-gray-500">{formatTanggalID(tanggalWIB(), { weekday: 'long', day: 'numeric', month: 'long', year: 'numeric' })}</p>
          <h1 className="mt-1 text-2xl font-bold text-gray-900">
            {sapaanWaktu()}{nama ? `, ${nama}` : ''} <span aria-hidden="true">👋</span>
          </h1>
          <p className="mt-3 text-[15px] leading-relaxed text-gray-600">
            Selamat datang di ERP Massive Indonesia. Dashboard sedang disiapkan.
          </p>
          <p className="mt-2 text-sm leading-relaxed text-gray-500">
            Untuk sementara, buka <b className="font-semibold text-gray-700">Transaksi</b>, <b className="font-semibold text-gray-700">Kas Terkini</b>, atau{' '}
            <b className="font-semibold text-gray-700">Setoran &amp; Modal</b> lewat menu.
          </p>
        </div>
      </div>
    </div>
  )
}
