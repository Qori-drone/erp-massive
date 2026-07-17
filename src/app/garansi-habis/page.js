'use client'

import { useEffect, useState, useMemo } from 'react'
import Link from 'next/link'
import { dbWarm } from '@/lib/firebase-warm'
import { dbCold } from '@/lib/firebase-cold'
import { collection, onSnapshot, query, where } from 'firebase/firestore'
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

const tahunSekarang = new Date().getFullYear()
// Tahun-tahun sebelumnya yang bisa dipilih dari arsip Cold. Sesuaikan
// batas bawah jika toko sudah beroperasi lebih lama dari ini.
const DAFTAR_TAHUN_COLD = Array.from({ length: 6 }, (_, i) => tahunSekarang - 1 - i)

export default function GaransiHabisPage() {
  const { user } = useAuth()
  const [tahun, setTahun] = useState(tahunSekarang)
  const [daftar, setDaftar] = useState([])
  const [loadingCold, setLoadingCold] = useState(false)
  const [filterToko, setFilterToko] = useState('Semua')
  const [cari, setCari] = useState('')

  useEffect(() => {
    if (user?.role === 'toko') setFilterToko(user.kodeToko)
  }, [user])

  const hariIni = new Date().toISOString().slice(0, 10)

  useEffect(() => {
    if (tahun === tahunSekarang) {
      const unsub = onSnapshot(collection(dbWarm, 'transaksi'), (snapshot) => {
        setDaftar(snapshot.docs.map((d) => ({ id: d.id, ...d.data() })))
      })
      return () => unsub()
    } else {
      setLoadingCold(true)
      const awal = `${tahun}-01-01`
      const akhir = `${tahun}-12-31`
      const q = query(collection(dbCold, 'transaksi'), where('tanggalMasuk', '>=', awal), where('tanggalMasuk', '<=', akhir))
      const unsub = onSnapshot(q, (snapshot) => {
        setDaftar(snapshot.docs.map((d) => ({ id: d.id, ...d.data() })))
        setLoadingCold(false)
      })
      return () => unsub()
    }
  }, [tahun])

  const hasil = useMemo(() => {
    const q = cari.trim().toLowerCase()
    return daftar
      .filter((t) => tahun !== tahunSekarang || !t.garansiHinggaTanggal || t.garansiHinggaTanggal < hariIni)
      .filter((t) => filterToko === 'Semua' || t.kodeToko === filterToko)
      .filter((t) => !q || (t.namaPelanggan || '').toLowerCase().includes(q) || (t.kodeService || '').toLowerCase().includes(q) || (t.noHp || '').includes(q))
      .sort((a, b) => (b.garansiHinggaTanggal || b.tanggalMasuk || '').localeCompare(a.garansiHinggaTanggal || a.tanggalMasuk || ''))
  }, [daftar, filterToko, cari, tahun, hariIni])

  const daftarToko = useMemo(() => {
    const set = new Set(daftar.map((t) => t.kodeToko).filter(Boolean))
    return Array.from(set).sort()
  }, [daftar])

  return (
    <div className="p-4 max-w-screen-2xl mx-auto">
      <h1 className="text-xl font-bold mb-1">⏰ Garansi Habis</h1>
      <p className="text-sm text-gray-500 mb-4">
        Garapan yang garansinya sudah habis. Tahun berjalan dibaca dari arsip Warm, tahun-tahun sebelumnya dari arsip Cold.
      </p>

      <div className="flex flex-wrap gap-2 mb-4">
        <select className="border rounded px-3 py-2 text-sm" value={tahun} onChange={(e) => setTahun(Number(e.target.value))}>
          <option value={tahunSekarang}>{tahunSekarang} (tahun ini)</option>
          {DAFTAR_TAHUN_COLD.map((th) => <option key={th} value={th}>{th}</option>)}
        </select>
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

      {loadingCold && <p className="text-sm text-gray-400 mb-2">Memuat arsip Cold...</p>}
      <p className="text-sm text-gray-500 mb-2">{hasil.length} garapan</p>

      <div className="grid gap-2">
        {hasil.map((t) => (
          <Link key={t.id} href={`/transaksi/${t.id}`} className="block border rounded-lg p-3 hover:bg-gray-50">
            <div className="flex justify-between items-start gap-2">
              <div>
                <div className="font-semibold">{namaDenganSapaan(t.sapaan, t.namaPelanggan)}</div>
                <div className="text-xs text-gray-500">{t.kodeService} · {t.merk} · {t.kodeToko}</div>
              </div>
              <div className="text-right shrink-0">
                <div className="text-sm font-medium text-gray-500">
                  {t.garansiHinggaTanggal ? `Habis ${t.garansiHinggaTanggal}` : 'Tanpa garansi'}
                </div>
              </div>
            </div>
          </Link>
        ))}
        {hasil.length === 0 && !loadingCold && <div className="text-center text-gray-400 py-8">Tidak ada data.</div>}
      </div>
    </div>
  )
}
