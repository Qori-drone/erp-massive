'use client'

import { useAuth } from '@/lib/auth'

export default function BahanIklanFB() {
  const { user } = useAuth()
  const punyaAkses = user?.role === 'owner' || user?.role === 'manajemen'

  if (!user) return null

  if (!punyaAkses) {
    return (
      <div className="p-6 text-center text-gray-400 text-sm">
        Halaman ini khusus untuk Owner & Manajemen.
      </div>
    )
  }

  return (
    <div className="p-6">
      <h2 className="text-base font-bold text-blue-900 mb-4">Bahan Iklan FB</h2>
      <div className="bg-white rounded-xl border border-gray-200 shadow-sm py-16 text-center text-gray-400 text-sm">
        Belum ada bahan iklan.
      </div>
    </div>
  )
}
