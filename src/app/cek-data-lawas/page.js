'use client'

import { tahunWIB } from '@/lib/tanggal'
import { useState } from 'react'
import { useAuth } from '@/lib/auth'

const formatRp = (n) => 'Rp ' + (Number(n) || 0).toLocaleString('id-ID')

const tahunSekarang = tahunWIB()
const DAFTAR_TAHUN = Array.from({ length: 8 }, (_, i) => tahunSekarang - i)

export default function CekDataLawas() {
  const { user } = useAuth()
  const punyaAkses = user?.role === 'owner' || user?.role === 'manajemen'

  const [kataKunci, setKataKunci] = useState('')
  const [tahun, setTahun] = useState('')
  const [loading, setLoading] = useState(false)
  const [error, setError] = useState('')
  const [hasil, setHasil] = useState(null)
  const [sudahCari, setSudahCari] = useState(false)

  const cari = async () => {
    if (!kataKunci || kataKunci.trim().length < 2) {
      setError('Kata kunci minimal 2 karakter.')
      return
    }
    setLoading(true)
    setError('')
    setSudahCari(true)
    try {
      const params = new URLSearchParams({ kata: kataKunci.trim() })
      if (tahun) params.set('tahun', tahun)
      const resp = await fetch(`/api/arsip/cari?${params.toString()}`)
      const data = await resp.json()
      if (!resp.ok) throw new Error(data.error || 'Gagal mencari.')
      setHasil(data.hasil || [])
    } catch (e) {
      setError(e.message || 'Gagal mencari data arsip.')
      setHasil(null)
    }
    setLoading(false)
  }

  if (!user) return null

  if (!punyaAkses) {
    return (
      <div className="p-6 text-center text-gray-400 text-sm">
        Halaman ini khusus untuk Owner & Manajemen (Finance).
      </div>
    )
  }

  return (
    <div className="p-4 max-w-4xl mx-auto">
      <div className="mb-3">
        <h1 className="text-xl font-bold">Cek Data Lawas</h1>
        <p className="text-xs text-gray-400">
          Untuk garapan/transaksi lama yang sudah diarsipkan keluar dari database (tidak lagi di Firestore) —
          dicari langsung dari arsip Spreadsheet berdasarkan kata kunci, bukan ditampilkan semua sekaligus.
        </p>
      </div>

      <div className="bg-white rounded-lg shadow-sm p-3 flex gap-2 mb-3 flex-wrap">
        <input
          type="text" placeholder="Nama pelanggan / No HP / Kode Service / Merk / Kerusakan..."
          value={kataKunci}
          onChange={(e) => setKataKunci(e.target.value)}
          onKeyDown={(e) => e.key === 'Enter' && cari()}
          className="flex-1 min-w-[240px] border rounded px-3 py-2 text-sm"
        />
        <select value={tahun} onChange={(e) => setTahun(e.target.value)}
          className="border rounded px-2.5 py-2 text-sm bg-white">
          <option value="">5 Tahun Terakhir</option>
          {DAFTAR_TAHUN.map((th) => <option key={th} value={th}>{th}</option>)}
        </select>
        <button onClick={cari} disabled={loading}
          className="bg-blue-600 text-white rounded px-4 py-2 text-sm font-medium hover:bg-blue-700 disabled:bg-gray-300">
          {loading ? 'Mencari...' : '🔍 Cari'}
        </button>
      </div>

      {error && (
        <div className="bg-red-50 border border-red-200 rounded p-2.5 text-xs text-red-600 mb-3">{error}</div>
      )}

      {!sudahCari && !error && (
        <div className="text-center text-gray-400 text-sm py-10">
          Masukkan kata kunci untuk mencari data lama dari arsip.
        </div>
      )}

      {sudahCari && !loading && !error && hasil && hasil.length === 0 && (
        <div className="bg-white shadow-sm rounded-lg p-8 text-center text-gray-400 text-sm">
          Tidak ditemukan data yang cocok dengan &quot;{kataKunci}&quot;.
        </div>
      )}

      {hasil && hasil.length > 0 && (
        <div className="flex flex-col gap-2">
          <p className="text-xs text-gray-400">{hasil.length} hasil ditemukan (data arsip, read-only).</p>
          {hasil.map((r, idx) => (
            <div key={`${r.kodeService}-${idx}`} className="bg-white shadow-sm rounded-lg p-3 border-l-4 border-gray-300">
              <div className="flex justify-between items-start mb-1">
                <div>
                  <span className="font-bold text-sm">{r.namaPelanggan}</span>
                  <span className="text-xs text-gray-400 ml-2">{r.noHp}</span>
                </div>
                <span className="text-xs text-gray-500 font-semibold">{r.kodeService}</span>
              </div>
              <div className="text-xs text-gray-400 mb-1">
                {[r.alamat, r.kecamatan, r.kabupaten].filter(Boolean).join(', ')}
              </div>
              <div className="text-xs mb-1.5">
                <span className="font-medium text-gray-700">{r.merk}</span>
                <span className="text-gray-500"> • {r.kerusakan}</span>
                <span className={`ml-2 px-1.5 py-0.5 rounded-full text-[11px] font-medium ${
                  r.status === 'Selesai' ? 'bg-green-100 text-green-700' : 'bg-red-100 text-red-600'
                }`}>{r.status}</span>
              </div>
              {r.pekerjaanKategori && (
                <div className="bg-gray-50 rounded p-2 text-xs mb-1">
                  <p className="font-semibold">{r.pekerjaanSubKategori || r.pekerjaanKategori}</p>
                  <p className="text-gray-400">{r.pekerjaanKategori} • {r.pekerjaanTeknisi}</p>
                  {r.pekerjaanRincian && <p className="text-gray-400">{r.pekerjaanRincian}</p>}
                  {r.pekerjaanGaransi && <p className="text-gray-500">Garansi: {r.pekerjaanGaransi}</p>}
                  {r.pekerjaanBiayaDeal && <p className="font-medium mt-0.5">{formatRp(r.pekerjaanBiayaDeal)}</p>}
                </div>
              )}
              <div className="flex justify-between text-xs text-gray-400 border-t pt-1.5">
                <span>👤 {r.karyawan || '-'} • Masuk {r.tanggalMasuk}{r.tanggalDiambil && ` • Diambil ${r.tanggalDiambil}`}</span>
                <span>Arsip {r._tahunArsip} • {r.kodeToko}</span>
              </div>
            </div>
          ))}
        </div>
      )}
    </div>
  )
}
