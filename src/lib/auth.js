'use client'

import { createContext, useContext, useState, useEffect } from 'react'
import { akunTutup } from '@/lib/tokoAktif'

const AuthContext = createContext(null)

export function AuthProvider({ children }) {
  const [user, setUser] = useState(null)
  const [loading, setLoading] = useState(true)

  useEffect(() => {
    const saved = localStorage.getItem('erp_user')
    if (saved) {
      try {
        const isi = JSON.parse(saved)
        // HP yang masih masuk dengan akun toko yang sudah tutup ikut dikeluarkan.
        if (akunTutup(isi)) localStorage.removeItem('erp_user')
        else setUser(isi)
      } catch {
        localStorage.removeItem('erp_user')
      }
    }
    setLoading(false)
  }, [])

  const login = (userData) => {
    setUser(userData)
    localStorage.setItem('erp_user', JSON.stringify(userData))
  }

  const logout = () => {
    setUser(null)
    localStorage.removeItem('erp_user')
  }

  return (
    <AuthContext.Provider value={{ user, login, logout, loading }}>
      {children}
    </AuthContext.Provider>
  )
}

export function useAuth() {
  return useContext(AuthContext)
}