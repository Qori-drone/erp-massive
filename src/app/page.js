'use client'

import { useEffect } from 'react'
import { useRouter } from 'next/navigation'
import { useAuth } from '@/lib/auth'

// Halaman utama (localhost:3000) tidak punya tampilan sendiri — begitu dibuka,
// langsung diarahkan ke halaman lain sesuai role. Role "manajemen" tidak boleh
// diarahkan ke Transaksi karena itu operasional toko yang dibatasi untuknya.
export default function HomePage() {
  const router = useRouter()
  const { user, loading } = useAuth()

  useEffect(() => {
    if (loading) return
    if (!user) {
      router.replace('/login')
    } else if (user.role === 'manajemen') {
      router.replace('/laporan')
    } else {
      router.replace('/transaksi')
    }
  }, [user, loading, router])

  return null
}
