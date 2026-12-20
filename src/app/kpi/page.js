'use client'

import { bulanWIB, tahunWIB } from '@/lib/tanggal'
import { useState, useEffect } from 'react'
import { db } from '@/lib/firebase'
import {
  collection,
  onSnapshot,
  getDocs,
  query,
  orderBy
} from 'firebase/firestore'

const STANDAR_KPI = {
  'Teknisi': { bb1: 3.0, bb2: 2.5, bonusTarget: 3.0 },
  'Helper':  { bb1: 3.5, bb2: 3.0, bonusTarget: 3.5 },
}

const getStatus = (poin, jabatan) => {
  const standar = STANDAR_KPI[jabatan]
  if (!standar) return {
    label: 'Tidak ada standar',
    warna: 'text-blue-600', bg: 'bg-blue-50',
    border: 'border-blue-200', bar: 'bg-blue-400',
  }
  if (poin >= standar.bb1) return {
    label: 'Standar',
    warna: 'text-green-600', bg: 'bg-green-50',
    border: 'border-green-200', bar: 'bg-green-500',
  }
  if (poin >= standar.bb2) return {
    label: 'Toleransi',
    warna: 'text-yellow-600', bg: 'bg-yellow-50',
    border: 'border-yellow-200', bar: 'bg-yellow-400',
  }
  return {
    label: 'Evaluasi Besar',
    warna: 'text-red-600', bg: 'bg-red-50',
    border: 'border-red-200', bar: 'bg-red-500',
  }
}

const formatRp = (n) => 'Rp ' + (n || 0).toLocaleString('id-ID')

const BULAN = ['Jan','Feb','Mar','Apr','Mei','Jun','Jul','Agu','Sep','Okt','Nov','Des']

export default function KPI() {
  const [daftarKaryawan, setDaftarKaryawan] = useState([])
  const [daftarPresensi, setDaftarPresensi] = useState([])
  const [dataPekerjaan, setDataPekerjaan] = useState([])
  const [filterBulan, setFilterBulan] = useState(bulanWIB())
  const [filterTahun, setFilterTahun] = useState(String(tahunWIB()))
  const [karyawanDipilih, setKaryawanDipilih] = useState([])
  const [loading, setLoading] = useState(true)
  const [expandKaryawan, setExpandKaryawan] = useState(null)
  const [tab, setTab] = useState('bulan')

  useEffect(() => {
    const unsubKaryawan = onSnapshot(collection(db, 'karyawan'), (snap) => {
      const data = snap.docs
        .map((d) => ({ id: d.id, ...d.data() }))
        .filter((k) => k.statusAktif && k.role !== 'owner')
        .sort((a, b) => (a.jabatan || '').localeCompare(b.jabatan || '') ||
          (a.nama || '').localeCompare(b.nama || ''))
      setDaftarKaryawan(data)
      // Default: semua terpilih
      setKaryawanDipilih(data.map((k) => k.id))
    })
    const unsubPresensi = onSnapshot(
      query(collection(db, 'presensi'), orderBy('tanggal', 'desc')),
      (snap) => {
        setDaftarPresensi(snap.docs.map((d) => ({ id: d.id, ...d.data() })))
      }
    )
    return () => { unsubKaryawan(); unsubPresensi() }
  }, [])

  useEffect(() => {
    const ambilData = async () => {
      setLoading(true)
      const snapTrx = await getDocs(collection(db, 'transaksi'))
      const transaksi = snapTrx.docs.map((d) => ({ id: d.id, ...d.data() }))
      const semuaPekerjaan = []
      await Promise.all(transaksi.map(async (trx) => {
        const snapPek = await getDocs(
          collection(db, 'transaksi', trx.id, 'pekerjaan')
        )
        snapPek.docs.forEach((d) => {
          semuaPekerjaan.push({
            id: d.id, ...d.data(),
            tanggalTransaksi: trx.tanggalMasuk,
            kodeToko: trx.kodeToko,
          })
        })
      }))
      setDataPekerjaan(semuaPekerjaan)
      setLoading(false)
    }
    ambilData()
  }, [])

  const hitungKPI = (karyawan, periode, periodeValue) => {
    const namaNormalized = karyawan.nama?.toLowerCase().trim()
    const pekerjaanK = dataPekerjaan.filter((p) => {
      const cocokTeknisi = p.teknisi?.toLowerCase().trim() === namaNormalized
      if (periode === 'bulan') return cocokTeknisi && p.tanggalTransaksi?.startsWith(periodeValue)
      if (periode === 'tahun') return cocokTeknisi && p.tanggalTransaksi?.startsWith(periodeValue)
      return cocokTeknisi
    })
    const presensiK = daftarPresensi.filter((p) => {
      const cocok = p.idKaryawan === karyawan.id
      if (periode === 'bulan') return cocok && p.tanggal?.startsWith(periodeValue)
      if (periode === 'tahun') return cocok && p.tanggal?.startsWith(periodeValue)
      return cocok
    })
    const totalMargin = pekerjaanK.reduce((s, p) => s + (p.margin || 0), 0)
    const totalOmset = pekerjaanK.reduce((s, p) => s + (p.biayaDeal || 0), 0)
    const totalModal = pekerjaanK.reduce((s, p) => s + (p.modalTF || 0) + (p.modalCash || 0), 0)
    const jumlahItem = pekerjaanK.length
    const hadirPagi = presensiK.filter((p) => p.status === 'Hadir: Shift Pagi').length
    const hadirSiang = presensiK.filter((p) => p.status === 'Hadir: Shift Siang').length
    const liburBonus = presensiK.filter((p) => p.status === 'Libur (Bonus)').length
    const totalHariGaji = hadirPagi + hadirSiang + liburBonus
    const totalHariMakan = hadirPagi + hadirSiang
    const totalGaji = totalHariGaji * (karyawan.gajiHarian || 0)
    const totalMakan = totalHariMakan * (karyawan.uangMakan || 0)
    const totalPendapatan = totalGaji + totalMakan
    const poinPerforma = totalPendapatan > 0
      ? Math.round((totalMargin / totalPendapatan) * 100) / 100 : 0
    return {
      totalMargin, totalOmset, totalModal, jumlahItem,
      totalPendapatan, totalGaji, totalMakan, totalHariGaji,
      poinPerforma, pekerjaanK, hadirPagi, hadirSiang, liburBonus,
    }
  }

  const hitungRataRataTahunan = (karyawan) => {
    const bulanAda = []
    for (let b = 1; b <= 12; b++) {
      const bulanStr = `${filterTahun}-${String(b).padStart(2, '0')}`
      const kpi = hitungKPI(karyawan, 'bulan', bulanStr)
      if (kpi.jumlahItem > 0 || kpi.totalHariGaji > 0) {
        bulanAda.push({ bulan: bulanStr, poin: kpi.poinPerforma })
      }
    }
    if (bulanAda.length === 0) return { rata: 0, bulanAda: [], layakBonus: false }
    const rata = bulanAda.reduce((s, b) => s + b.poin, 0) / bulanAda.length
    const standar = STANDAR_KPI[karyawan.jabatan]
    const layakBonus = standar ? rata >= standar.bonusTarget : false
    return { rata: Math.round(rata * 100) / 100, bulanAda, layakBonus }
  }

  // Group karyawan by jabatan
  const jabatanGroup = daftarKaryawan.reduce((acc, k) => {
    if (!acc[k.jabatan]) acc[k.jabatan] = []
    acc[k.jabatan].push(k)
    return acc
  }, {})

  const toggleKaryawan = (id) => {
    setKaryawanDipilih((prev) =>
      prev.includes(id) ? prev.filter((i) => i !== id) : [...prev, id]
    )
  }

  const toggleJabatan = (jabatan) => {
    const idsJabatan = jabatanGroup[jabatan].map((k) => k.id)
    const semuaTerpilih = idsJabatan.every((id) => karyawanDipilih.includes(id))
    if (semuaTerpilih) {
      setKaryawanDipilih((prev) => prev.filter((id) => !idsJabatan.includes(id)))
    } else {
      setKaryawanDipilih((prev) => [...new Set([...prev, ...idsJabatan])])
    }
  }

  const karyawanTampil = daftarKaryawan.filter((k) => karyawanDipilih.includes(k.id))

  const tabStyle = (t) => tab === t
    ? 'bg-blue-600 text-white px-4 py-2 rounded text-sm font-medium'
    : 'bg-white border text-gray-600 px-4 py-2 rounded text-sm hover:border-blue-400'

  return (
    <div className="p-8 max-w-5xl mx-auto">
      <h1 className="text-2xl font-bold mb-2">KPI Karyawan</h1>

      {/* Standar */}
      <div className="grid grid-cols-2 gap-3 mb-6">
        {Object.entries(STANDAR_KPI).map(([jabatan, s]) => (
          <div key={jabatan} className="bg-white shadow rounded-lg p-4 text-sm">
            <p className="font-bold mb-2">{jabatan}</p>
            <div className="flex flex-col gap-1">
              <div className="flex justify-between">
                <span className="text-green-600 font-medium">≥ {s.bb1}x</span>
                <span className="text-gray-500">Standar (aman)</span>
              </div>
              <div className="flex justify-between">
                <span className="text-yellow-600 font-medium">{s.bb2}x – {s.bb1}x</span>
                <span className="text-gray-500">Toleransi</span>
              </div>
              <div className="flex justify-between">
                <span className="text-red-600 font-medium">{'<'} {s.bb2}x</span>
                <span className="text-gray-500">Evaluasi Besar</span>
              </div>
              <div className="flex justify-between border-t pt-1 mt-1">
                <span className="text-blue-600 font-medium">Rata-rata ≥ {s.bonusTarget}x/tahun</span>
                <span className="text-gray-500">Layak Bonus</span>
              </div>
            </div>
          </div>
        ))}
      </div>

      <div className="flex gap-6">
        {/* Sidebar filter karyawan */}
        <div className="w-52 flex-shrink-0">
          <div className="bg-white shadow rounded-lg p-4 sticky top-4">
            <p className="text-sm font-semibold text-gray-600 mb-3">Pilih Karyawan</p>
            {Object.entries(jabatanGroup).map(([jabatan, karyawanList]) => {
              const idsJabatan = karyawanList.map((k) => k.id)
              const semuaTerpilih = idsJabatan.every((id) => karyawanDipilih.includes(id))
              const sebagian = idsJabatan.some((id) => karyawanDipilih.includes(id)) && !semuaTerpilih
              return (
                <div key={jabatan} className="mb-4">
                  {/* Checkbox jabatan */}
                  <div className="flex items-center gap-2 mb-2">
                    <input
                      type="checkbox"
                      checked={semuaTerpilih}
                      ref={(el) => { if (el) el.indeterminate = sebagian }}
                      onChange={() => toggleJabatan(jabatan)}
                      className="w-4 h-4"
                    />
                    <span className="text-sm font-semibold text-gray-700">{jabatan}</span>
                  </div>
                  {/* Checkbox per karyawan */}
                  <div className="flex flex-col gap-1 ml-6">
                    {karyawanList.map((k) => (
                      <div key={k.id} className="flex items-center gap-2">
                        <input
                          type="checkbox"
                          checked={karyawanDipilih.includes(k.id)}
                          onChange={() => toggleKaryawan(k.id)}
                          className="w-3.5 h-3.5"
                        />
                        <span className="text-sm text-gray-600">
                          {k.namaPanggilan || k.nama}
                          <span className="text-xs text-gray-400 ml-1">({k.kodeToko})</span>
                        </span>
                      </div>
                    ))}
                  </div>
                </div>
              )
            })}
            <div className="border-t pt-2 mt-2 flex gap-2">
              <button
                onClick={() => setKaryawanDipilih(daftarKaryawan.map((k) => k.id))}
                className="text-xs text-blue-500 hover:text-blue-700">
                Semua
              </button>
              <span className="text-gray-300">|</span>
              <button
                onClick={() => setKaryawanDipilih([])}
                className="text-xs text-red-400 hover:text-red-600">
                Kosongkan
              </button>
            </div>
          </div>
        </div>

        {/* Konten utama */}
        <div className="flex-1 min-w-0">
          {/* Tab */}
          <div className="flex gap-2 mb-4">
            <button className={tabStyle('bulan')} onClick={() => setTab('bulan')}>Per Bulan</button>
            <button className={tabStyle('semua')} onClick={() => setTab('semua')}>Akumulasi Total</button>
            <button className={tabStyle('tahunan')} onClick={() => setTab('tahunan')}>Evaluasi Tahunan</button>
          </div>

          {/* Filter periode */}
          <div className="mb-4">
            {tab === 'bulan' && (
              <input type="month" value={filterBulan}
                onChange={(e) => setFilterBulan(e.target.value)}
                className="border rounded px-3 py-2 text-sm" />
            )}
            {tab === 'tahunan' && (
              <select value={filterTahun}
                onChange={(e) => setFilterTahun(e.target.value)}
                className="border rounded px-3 py-2 text-sm">
                {[2024, 2025, 2026, 2027].map((y) => (
                  <option key={y} value={y}>{y}</option>
                ))}
              </select>
            )}
          </div>

          {loading ? (
            <div className="bg-white shadow rounded-lg p-8 text-center text-gray-400">
              Memuat data...
            </div>
          ) : karyawanTampil.length === 0 ? (
            <div className="bg-white shadow rounded-lg p-8 text-center text-gray-400">
              Pilih karyawan di sebelah kiri untuk melihat KPI.
            </div>
          ) : (
            <>
              {/* TAB: Per Bulan */}
              {tab === 'bulan' && (
                <div className="flex flex-col gap-4">
                  {karyawanTampil.map((k) => {
                    const kpi = hitungKPI(k, 'bulan', filterBulan)
                    const info = getStatus(kpi.poinPerforma, k.jabatan)
                    const standar = STANDAR_KPI[k.jabatan]
                    const isExpand = expandKaryawan === k.id + '-bulan'
                    return (
                      <div key={k.id} className={`rounded-lg shadow overflow-hidden border ${info.border}`}>
                        <div className={`flex justify-between items-start p-4 ${info.bg}`}>
                          <div>
                            <p className="font-bold text-lg">{k.namaPanggilan || k.nama}</p>
                            <p className="text-sm text-gray-500">{k.jabatan} • {k.kodeToko}</p>
                          </div>
                          <div className="text-right">
                            <p className={`text-3xl font-bold ${info.warna}`}>
                              {kpi.poinPerforma.toFixed(2)}x
                            </p>
                            <p className={`text-xs font-medium ${info.warna}`}>
                              {info.label}
                              {standar && ` (BB1: ${standar.bb1}x | BB2: ${standar.bb2}x)`}
                            </p>
                          </div>
                        </div>

                        <div className="grid grid-cols-4 gap-0 border-t bg-white">
                          <div className="p-3 border-r text-center">
                            <p className="text-xs text-gray-400">Margin</p>
                            <p className="font-bold text-green-600 text-sm">{formatRp(kpi.totalMargin)}</p>
                          </div>
                          <div className="p-3 border-r text-center">
                            <p className="text-xs text-gray-400">Omset</p>
                            <p className="font-bold text-sm">{formatRp(kpi.totalOmset)}</p>
                          </div>
                          <div className="p-3 border-r text-center">
                            <p className="text-xs text-gray-400">Pendapatan</p>
                            <p className="font-bold text-sm">{formatRp(kpi.totalPendapatan)}</p>
                          </div>
                          <div className="p-3 text-center">
                            <p className="text-xs text-gray-400">Item</p>
                            <p className="font-bold text-sm">{kpi.jumlahItem}</p>
                          </div>
                        </div>

                        {standar && (
                          <div className="px-4 pb-3 bg-white">
                            <div className="relative w-full bg-gray-100 rounded-full h-3 mt-2">
                              <div className="absolute top-0 h-3 w-0.5 bg-orange-400"
                                style={{ left: `${Math.min((standar.bb2 / (standar.bb1 * 1.5)) * 100, 100)}%` }} />
                              <div className="absolute top-0 h-3 w-0.5 bg-green-600"
                                style={{ left: `${Math.min((standar.bb1 / (standar.bb1 * 1.5)) * 100, 100)}%` }} />
                              <div className={`h-3 rounded-full transition-all ${info.bar}`}
                                style={{ width: `${Math.min((kpi.poinPerforma / (standar.bb1 * 1.5)) * 100, 100)}%` }} />
                            </div>
                            <div className="flex justify-between text-xs text-gray-400 mt-1">
                              <span>0x</span>
                              <span className="text-orange-500">BB2: {standar.bb2}x</span>
                              <span className="text-green-600">BB1: {standar.bb1}x</span>
                            </div>
                          </div>
                        )}

                        <div className="border-t bg-white px-4 py-2">
                          <button
                            onClick={() => setExpandKaryawan(isExpand ? null : k.id + '-bulan')}
                            className="text-sm text-blue-500 hover:text-blue-700">
                            {isExpand ? 'Sembunyikan detail' : 'Lihat detail pekerjaan'}
                          </button>
                        </div>

                        {isExpand && (
                          <div className="border-t bg-white p-4">
                            {kpi.pekerjaanK.length === 0 ? (
                              <p className="text-sm text-gray-400">Belum ada pekerjaan bulan ini.</p>
                            ) : (
                              <div className="overflow-x-auto">
                                <table className="w-full text-sm">
                                  <thead>
                                    <tr className="bg-gray-50 text-xs">
                                      <th className="text-left px-3 py-2 border">Tanggal</th>
                                      <th className="text-left px-3 py-2 border">Pekerjaan</th>
                                      <th className="text-left px-3 py-2 border">Kategori</th>
                                      <th className="text-right px-3 py-2 border">Omset</th>
                                      <th className="text-right px-3 py-2 border">Modal</th>
                                      <th className="text-right px-3 py-2 border text-green-600">Margin</th>
                                    </tr>
                                  </thead>
                                  <tbody>
                                    {kpi.pekerjaanK.map((p) => (
                                      <tr key={p.id} className="hover:bg-gray-50">
                                        <td className="px-3 py-2 border text-gray-500 text-xs">{p.tanggalTransaksi}</td>
                                        <td className="px-3 py-2 border">
                                          {p.subKategori || p.kategori}
                                          {p.rincian && <span className="text-xs text-gray-400"> ({p.rincian})</span>}
                                        </td>
                                        <td className="px-3 py-2 border text-gray-500 text-xs">{p.kategori}</td>
                                        <td className="px-3 py-2 border text-right">{formatRp(p.biayaDeal)}</td>
                                        <td className="px-3 py-2 border text-right text-red-500">
                                          {formatRp((p.modalTF || 0) + (p.modalCash || 0))}
                                        </td>
                                        <td className={`px-3 py-2 border text-right font-bold ${p.margin >= 0 ? 'text-green-600' : 'text-red-600'}`}>
                                          {formatRp(p.margin)}
                                        </td>
                                      </tr>
                                    ))}
                                  </tbody>
                                  <tfoot>
                                    <tr className="bg-gray-50 font-semibold">
                                      <td colSpan={3} className="px-3 py-2 border text-sm">Total</td>
                                      <td className="px-3 py-2 border text-right">{formatRp(kpi.totalOmset)}</td>
                                      <td className="px-3 py-2 border text-right text-red-500">{formatRp(kpi.totalModal)}</td>
                                      <td className="px-3 py-2 border text-right text-green-600">{formatRp(kpi.totalMargin)}</td>
                                    </tr>
                                  </tfoot>
                                </table>
                              </div>
                            )}
                            <div className="mt-4 bg-gray-50 rounded p-3 text-sm">
                              <p className="font-semibold text-gray-600 mb-2">Presensi & Pendapatan</p>
                              <div className="grid grid-cols-3 gap-3">
                                <div>
                                  <p className="text-xs text-gray-400">Hadir (Pagi/Siang/Bonus)</p>
                                  <p className="font-medium">{kpi.hadirPagi}/{kpi.hadirSiang}/{kpi.liburBonus} hari</p>
                                </div>
                                <div>
                                  <p className="text-xs text-gray-400">Total Hari Gaji</p>
                                  <p className="font-medium">{kpi.totalHariGaji} hari</p>
                                </div>
                                <div>
                                  <p className="text-xs text-gray-400">Total Pendapatan</p>
                                  <p className="font-medium text-blue-600">{formatRp(kpi.totalPendapatan)}</p>
                                </div>
                              </div>
                            </div>
                          </div>
                        )}
                      </div>
                    )
                  })}
                </div>
              )}

              {/* TAB: Akumulasi Total */}
              {tab === 'semua' && (
                <div className="bg-white shadow rounded-lg overflow-hidden">
                  <div className="overflow-x-auto">
                    <table className="w-full text-sm">
                      <thead>
                        <tr className="bg-gray-50 text-xs">
                          <th className="text-left px-3 py-2 border">Nama</th>
                          <th className="text-left px-3 py-2 border">Jabatan</th>
                          <th className="text-right px-3 py-2 border">Total Margin</th>
                          <th className="text-right px-3 py-2 border">Total Omset</th>
                          <th className="text-right px-3 py-2 border">Total Pendapatan</th>
                          <th className="text-center px-3 py-2 border">Item</th>
                          <th className="text-center px-3 py-2 border">Poin</th>
                          <th className="text-center px-3 py-2 border">Status</th>
                        </tr>
                      </thead>
                      <tbody>
                        {karyawanTampil.map((k) => {
                          const kpi = hitungKPI(k, 'semua', null)
                          const info = getStatus(kpi.poinPerforma, k.jabatan)
                          const standar = STANDAR_KPI[k.jabatan]
                          return (
                            <tr key={k.id} className="hover:bg-gray-50">
                              <td className="px-3 py-2 border">
                                <p className="font-medium">{k.namaPanggilan || k.nama}</p>
                                <p className="text-xs text-gray-400">{k.kodeToko}</p>
                              </td>
                              <td className="px-3 py-2 border text-gray-500">{k.jabatan}</td>
                              <td className="px-3 py-2 border text-right text-green-600 font-medium">{formatRp(kpi.totalMargin)}</td>
                              <td className="px-3 py-2 border text-right">{formatRp(kpi.totalOmset)}</td>
                              <td className="px-3 py-2 border text-right text-blue-600">{formatRp(kpi.totalPendapatan)}</td>
                              <td className="px-3 py-2 border text-center">{kpi.jumlahItem}</td>
                              <td className={`px-3 py-2 border text-center font-bold text-lg ${info.warna}`}>
                                {kpi.poinPerforma.toFixed(2)}x
                              </td>
                              <td className="px-3 py-2 border text-center">
                                <span className={`text-xs px-2 py-1 rounded-full font-medium ${info.bg} ${info.warna}`}>
                                  {standar ? info.label : 'Tidak ada standar'}
                                </span>
                              </td>
                            </tr>
                          )
                        })}
                      </tbody>
                    </table>
                  </div>
                </div>
              )}

              {/* TAB: Evaluasi Tahunan */}
              {tab === 'tahunan' && (
                <div className="flex flex-col gap-4">
                  {karyawanTampil
                    .filter((k) => STANDAR_KPI[k.jabatan])
                    .map((k) => {
                      const { rata, bulanAda, layakBonus } = hitungRataRataTahunan(k)
                      const standar = STANDAR_KPI[k.jabatan]
                      const info = getStatus(rata, k.jabatan)
                      return (
                        <div key={k.id} className={`bg-white shadow rounded-lg overflow-hidden border ${info.border}`}>
                          <div className={`flex justify-between items-start p-4 ${info.bg}`}>
                            <div>
                              <p className="font-bold text-lg">{k.namaPanggilan || k.nama}</p>
                              <p className="text-sm text-gray-500">{k.jabatan} • {k.kodeToko}</p>
                              <p className="text-xs text-gray-500 mt-1">
                                Data dari {bulanAda.length} bulan aktif di tahun {filterTahun}
                              </p>
                            </div>
                            <div className="text-right">
                              <p className={`text-3xl font-bold ${info.warna}`}>{rata.toFixed(2)}x</p>
                              <p className="text-xs text-gray-500">rata-rata/bulan</p>
                              {layakBonus ? (
                                <span className="inline-block mt-1 bg-yellow-100 text-yellow-700 text-xs px-3 py-1 rounded-full font-bold">
                                  Layak Bonus ★
                                </span>
                              ) : (
                                <span className="inline-block mt-1 bg-gray-100 text-gray-500 text-xs px-3 py-1 rounded-full">
                                  Belum layak (min {standar.bonusTarget}x)
                                </span>
                              )}
                            </div>
                          </div>

                          <div className="p-4 bg-white border-t">
                            <p className="text-xs font-semibold text-gray-500 mb-3 uppercase tracking-wide">
                              Poin Per Bulan {filterTahun}
                            </p>
                            <div className="flex gap-1 items-end h-20">
                              {Array.from({ length: 12 }, (_, i) => {
                                const bulanStr = `${filterTahun}-${String(i + 1).padStart(2, '0')}`
                                const data = bulanAda.find((b) => b.bulan === bulanStr)
                                const poin = data?.poin || 0
                                const maxPoin = standar.bb1 * 1.5
                                const tinggi = poin > 0 ? Math.max((poin / maxPoin) * 100, 5) : 0
                                const warna = poin === 0 ? 'bg-gray-100' :
                                  poin >= standar.bb1 ? 'bg-green-400' :
                                  poin >= standar.bb2 ? 'bg-yellow-400' : 'bg-red-400'
                                return (
                                  <div key={bulanStr} className="flex-1 flex flex-col items-center gap-1">
                                    <span style={{ fontSize: '9px' }} className="text-gray-500">
                                      {poin > 0 ? poin.toFixed(1) : ''}
                                    </span>
                                    <div className="w-full flex items-end" style={{ height: '60px' }}>
                                      <div className={`w-full rounded-t ${warna} transition-all`}
                                        style={{ height: `${tinggi}%` }} />
                                    </div>
                                    <span style={{ fontSize: '9px' }} className="text-gray-400">
                                      {BULAN[i]}
                                    </span>
                                  </div>
                                )
                              })}
                            </div>
                            <div className="flex gap-4 mt-2 text-xs text-gray-400">
                              <span className="flex items-center gap-1">
                                <span className="w-3 h-3 bg-green-400 rounded inline-block" />
                                ≥ BB1 ({standar.bb1}x)
                              </span>
                              <span className="flex items-center gap-1">
                                <span className="w-3 h-3 bg-yellow-400 rounded inline-block" />
                                BB2–BB1
                              </span>
                              <span className="flex items-center gap-1">
                                <span className="w-3 h-3 bg-red-400 rounded inline-block" />
                                &lt; BB2 ({standar.bb2}x)
                              </span>
                            </div>
                          </div>
                        </div>
                      )
                    })}

                  {karyawanTampil.filter((k) => !STANDAR_KPI[k.jabatan]).length > 0 && (
                    <div className="bg-white shadow rounded-lg p-4">
                      <p className="text-sm font-semibold text-gray-600 mb-3">
                        Jabatan Tanpa Standar KPI
                      </p>
                      <table className="w-full text-sm">
                        <thead>
                          <tr className="bg-gray-50 text-xs">
                            <th className="text-left px-3 py-2 border">Nama</th>
                            <th className="text-left px-3 py-2 border">Jabatan</th>
                            <th className="text-center px-3 py-2 border">Bulan Aktif</th>
                            <th className="text-center px-3 py-2 border">Rata-rata Poin</th>
                          </tr>
                        </thead>
                        <tbody>
                          {karyawanTampil
                            .filter((k) => !STANDAR_KPI[k.jabatan])
                            .map((k) => {
                              const { rata, bulanAda } = hitungRataRataTahunan(k)
                              return (
                                <tr key={k.id}>
                                  <td className="px-3 py-2 border font-medium">{k.namaPanggilan || k.nama}</td>
                                  <td className="px-3 py-2 border text-gray-500">{k.jabatan}</td>
                                  <td className="px-3 py-2 border text-center">{bulanAda.length} bulan</td>
                                  <td className="px-3 py-2 border text-center font-bold text-blue-600">
                                    {rata.toFixed(2)}x
                                  </td>
                                </tr>
                              )
                            })}
                        </tbody>
                      </table>
                    </div>
                  )}
                </div>
              )}
            </>
          )}
        </div>
      </div>
    </div>
  )
}