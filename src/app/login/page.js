'use client'

import { useState } from 'react'
import { useRouter } from 'next/navigation'
import { db } from '@/lib/firebase'
import { collection, query, where, getDocs } from 'firebase/firestore'
import { useAuth } from '@/lib/auth'

export default function Login() {
  const [username, setUsername] = useState('')
  const [password, setPassword] = useState('')
  const [error, setError] = useState('')
  const [loading, setLoading] = useState(false)
  const { login } = useAuth()
  const router = useRouter()

  const handleLogin = async (e) => {
    e.preventDefault()
    setError('')
    setLoading(true)

    try {
      const q = query(
        collection(db, 'users'),
        where('username', '==', username.toLowerCase().trim())
      )
      const snap = await getDocs(q)

      if (snap.empty) {
        setError('Username tidak ditemukan.')
        setLoading(false)
        return
      }

      const userData = { id: snap.docs[0].id, ...snap.docs[0].data() }

      if (userData.password !== password) {
        setError('Password salah.')
        setLoading(false)
        return
      }

      login({
        id: userData.id,
        username: userData.username,
        role: userData.role,
        kodeToko: userData.kodeToko || null,
        nama: userData.nama || userData.username,
      })

      if (userData.role === 'toko') {
        router.push('/transaksi')
      } else {
        router.push('/')
      }
    } catch (err) {
      setError('Terjadi kesalahan. Coba lagi.')
      setLoading(false)
    }
  }

  return (
    <div className="min-h-screen bg-gray-900 flex items-center justify-center p-4">
      <div className="bg-white rounded-xl shadow-xl w-full max-w-sm p-8">
        <div className="text-center mb-8">
          <h1 className="text-2xl font-bold text-gray-800">MASSIVE SERVICE</h1>
          <p className="text-sm text-gray-400 mt-1">Enterprise Resource Planning</p>
        </div>

        <form onSubmit={handleLogin} className="flex flex-col gap-4">
          <div>
            <label className="text-sm text-gray-500 mb-1 block">Username</label>
            <input
              type="text"
              value={username}
              onChange={(e) => setUsername(e.target.value)}
              placeholder="contoh: qt"
              className="border rounded px-3 py-2 w-full focus:outline-none focus:border-blue-500"
              autoComplete="username"
            />
          </div>
          <div>
            <label className="text-sm text-gray-500 mb-1 block">Password</label>
            <input
              type="password"
              value={password}
              onChange={(e) => setPassword(e.target.value)}
              placeholder="••••••••"
              className="border rounded px-3 py-2 w-full focus:outline-none focus:border-blue-500"
              autoComplete="current-password"
            />
          </div>

          {error && (
            <div className="bg-red-50 border border-red-200 text-red-600 text-sm rounded px-3 py-2">
              {error}
            </div>
          )}

          <button
            type="submit"
            disabled={loading}
            className="bg-blue-600 text-white rounded px-4 py-2 hover:bg-blue-700 disabled:opacity-50 font-medium mt-2">
            {loading ? 'Masuk...' : 'Masuk'}
          </button>
        </form>
      </div>
    </div>
  )
}