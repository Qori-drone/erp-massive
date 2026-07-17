'use client'

import { useEffect, useState, useMemo } from 'react'
import Link from 'next/link'
import { dbWarm } from '@/lib/firebase-warm'
import { collection, onSnapshot } from 'firebase/firestore'
import { useAuth } from '@/lib/auth'

const ALIAS_SAPAAN = {
  bapak: 'Pak', pak: 'Pak', ibu: 'Bu', bu: 'Bu',
  mas: 'Mas', mbak: 'Mbak', kak: 'Kak',
  tuan: 'Tuan', nyonya: 'Nyonya', tn: 'Tuan', ny: 'Nyonya',
}
const namaDenganSapaan = (sapaanTersimpan, nama) => {
  if (sapaanTersimpan) return `${sapaanTersimpan} ${nama || ''}`.trim()
  const kataPertama = (nama || '').trim().split(/\s+/)[0]?.toLowerCase().replace(/\.$/, '')
  const sapaanTerdeteksi = kataPertama && ALIAS_SAPAAN[kataPertama]
  return `${sapaanTerdeteksi || 'Kak'} ${nama || ''}`.trim()
}

const hariTersisa = (tanggalHabis) => {
  if (!tanggalHabis) return null
  const hariIni = new Date().toISOString().slice(0, 10)
  const a = new Date(hariIni)
  const b = new Date(tanggalHabis)
  return Math.round((b - a) / 86400000)
}

export default function GaransiBerjalanPage() {
  const { user } = useAuth()
  const [daftar, setDaftar] = useState([])
  const [filterToko, setFilterToko] = useState('Semua')
  const [cari, setCari] = useState('')

  useEffect(() => {
    if (user?.role === 'toko') setFilterToko(user.kodeToko)
  }, [user])

  useEffect(() => {
    const unsub = onSnapshot(collection(dbWarm, 'transaksi'), (snapshot) => {
      setDaftar(snapshot.docs.map((d) => ({ id: d.id, ...d.data() })))
    })
    return () => unsub()
  }, [])

  const hariIni = new Date().toISOString().slice(0, 10)

  const hasil = useMemo(() => {
    const q = cari.trim().toLowerCase()
    return daftar
      .filter((t) => t.garansiHinggaTanggal && t.garansiHinggaTanggal >= hariIni)
      .filter((t) => filterToko === 'Semua' || t.kodeToko === filterToko)
      .filter((t) => !q || (t.namaPelanggan || '').toLowerCase().includes(q) || (t.kodeService || '').toLowerCase().includes(q) || (t.noHp || '').includes(q))
      .sort((a, b) => (a.garansiHinggaTanggal || '').localeCompare(b.garansiHinggaTanggal || ''))
  }, [daftar, filterToko, cari, hariIni])

  const daftarToko = useMemo(() => {
    const set = new Set(daftar.map((t) => t.kodeToko).filter(Boolean))
    return Array.from(set).sort()
  }, [daftar])

  return (
    <div className="p-4 max-w-screen-2xl mx-auto">
      <h1 className="text-xl font-bold mb-1">🛡️ Garansi Berjalan</h1>
      <p className="text-sm text-gray-500 mb-4">Garapan tuntas tahun ini yang garansinya masih berlaku (data dari arsip Warm).</p>

      <div className="flex flex-wrap gap-2 mb-4">
        <input
          type="text"
          placeholder="Cari nama, no. service, atau no. HP..."
          className="border rounded px-3 py-2 text-sm flex-1 min-w-[200px]"
          value={cari}
          onChange={(e) => setCari(e.target.value)}
        />
        {user?.role !== 'toko' && (
          <select className="border rounded px-3 py-2 text-sm" value={filterToko} onChange={(e) => setFilterToko(e.target.value)}>
            <option value="Semua">Semua Toko</option>
            {daftarToko.map((kt) => <option key={kt} value={kt}>{kt}</option>)}
          </select>
        )}
      </div>

      <p className="text-sm text-gray-500 mb-2">{hasil.length} garapan dalam masa garansi</p>

      <div className="grid gap-2">
        {hasil.map((t) => {
          const sisa = hariTersisa(t.garansiHinggaTanggal)
          return (
            <Link key={t.id} href={`/transaksi/${t.id}`} className="block border rounded-lg p-3 hover:bg-gray-50">
              <div className="flex justify-between items-start gap-2">
                <div>
                  <div className="font-semibold">{namaDenganSapaan(t.sapaan, t.namaPelanggan)}</div>
                  <div className="text-xs text-gray-500">{t.kodeService} · {t.merk} · {t.kodeToko}</div>
                </div>
                <div className="text-right shrink-0">
                  <div className="text-sm font-medium text-emerald-700">Sampai {t.garansiHinggaTanggal}</div>
                  {sisa !== null && <div className="text-xs text-gray-500">{sisa} hari lagi</div>}
                </div>
              </div>
            </Link>
          )
        })}
        {hasil.length === 0 && <div className="text-center text-gray-400 py-8">Tidak ada garapan dengan garansi berjalan.</div>}
      </div>
    </div>
  )
}
