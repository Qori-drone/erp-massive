'use client'

import { bulanWIB, tahunWIB } from '@/lib/tanggal'
import { useState, useEffect } from 'react'
import { db } from '@/lib/firebase'
import { collection, getDocs } from 'firebase/firestore'

const formatRp = (n) => 'Rp ' + (n || 0).toLocaleString('id-ID')

const BULAN_NAMA = [
  'Januari', 'Februari', 'Maret', 'April', 'Mei', 'Juni',
  'Juli', 'Agustus', 'September', 'Oktober', 'November', 'Desember'
]

export default function Laporan() {
  const [filterBulan, setFilterBulan] = useState(bulanWIB())
  const [filterTahun, setFilterTahun] = useState(String(tahunWIB()))
  const [modePeriode, setModePeriode] = useState('bulan')
  const [daftarToko, setDaftarToko] = useState([])
  const [filterToko, setFilterToko] = useState('Semua')
  const [loading, setLoading] = useState(false)
  const [data, setData] = useState(null)

  useEffect(() => {
    const ambilToko = async () => {
      const snap = await getDocs(collection(db, 'toko'))
      setDaftarToko(snap.docs.map((d) => ({ id: d.id, ...d.data() })))
    }
    ambilToko()
  }, [])

  const periodePrefix = modePeriode === 'bulan' ? filterBulan : filterTahun

  const hitungLaporan = async () => {
    setLoading(true)
    const today = new Date()

    // ── Transaksi & Pekerjaan ──────────────────────
    const snapTrx = await getDocs(collection(db, 'transaksi'))
    const semuaTrx = snapTrx.docs.map((d) => ({ id: d.id, ...d.data() }))
    const trxFiltered = semuaTrx.filter((t) => {
      const cocokPeriode = t.tanggalMasuk?.startsWith(periodePrefix)
      const cocokToko = filterToko === 'Semua' || t.kodeToko === filterToko
      return cocokPeriode && cocokToko
    })

    let totalOmset = 0
    let totalModal = 0
    let totalMargin = 0
    let totalBayarCash = 0
    let totalBayarTF = 0
    const omsetPerToko = {}
    const marginPerToko = {}

    await Promise.all(trxFiltered.map(async (trx) => {
      const snapPek = await getDocs(collection(db, 'transaksi', trx.id, 'pekerjaan'))
      snapPek.docs.forEach((d) => {
        const p = d.data()
        totalOmset += p.biayaDeal || 0
        totalModal += (p.modalTF || 0) + (p.modalCash || 0)
        totalMargin += p.margin || 0
        if (!omsetPerToko[trx.kodeToko]) omsetPerToko[trx.kodeToko] = 0
        if (!marginPerToko[trx.kodeToko]) marginPerToko[trx.kodeToko] = 0
        omsetPerToko[trx.kodeToko] += p.biayaDeal || 0
        marginPerToko[trx.kodeToko] += p.margin || 0
      })
      totalBayarCash += trx.bayarCash || 0
      totalBayarTF += trx.nominalTF || 0
    }))

    const jumlahTransaksi = trxFiltered.length
    const trxSelesai = trxFiltered.filter((t) =>
      ['Selesai (Blm Diambil)', 'Selesai'].includes(t.status)
    ).length

    // ── Gaji ──────────────────────────────────────
    const snapGaji = await getDocs(collection(db, 'penggajian'))
    const gajiFiltered = snapGaji.docs
      .map((d) => d.data())
      .filter((g) => g.bulan?.startsWith(periodePrefix))
    const totalGaji = gajiFiltered.reduce((s, g) => s + (g.totalKeseluruhan || 0), 0)
    const totalKasbon = gajiFiltered.reduce((s, g) => s + (g.totalKasbon || 0), 0)

    // ── Biaya Operasional ──────────────────────────
    const snapOps = await getDocs(collection(db, 'biayaOperasional'))
    const opsFiltered = snapOps.docs
      .map((d) => d.data())
      .filter((o) => {
        const cocokPeriode = o.tanggal?.startsWith(periodePrefix)
        const cocokToko = filterToko === 'Semua' || o.kodeToko === filterToko || o.kodeToko === 'PUSAT'
        return cocokPeriode && cocokToko
      })
    const totalOperasional = opsFiltered.reduce((s, o) => s + (o.jumlah || 0), 0)

    // Operasional per frekuensi
    const opsHarian = opsFiltered.filter((o) => o.frekuensi === 'Harian / Dadakan')
      .reduce((s, o) => s + (o.jumlah || 0), 0)
    const opsBulanan = opsFiltered.filter((o) => o.frekuensi === 'Rutin Bulanan')
      .reduce((s, o) => s + (o.jumlah || 0), 0)
    const opsTahunan = opsFiltered.filter((o) => o.frekuensi === 'Rutin Tahunan')
      .reduce((s, o) => s + (o.jumlah || 0), 0)

    // Operasional per grup
    const opsPerGrup = opsFiltered.reduce((acc, o) => {
      if (!acc[o.grup]) acc[o.grup] = 0
      acc[o.grup] += o.jumlah || 0
      return acc
    }, {})

    // ── Setoran ────────────────────────────────────
    const snapSetoran = await getDocs(collection(db, 'setoran'))
    const setoranFiltered = snapSetoran.docs
      .map((d) => d.data())
      .filter((s) => {
        const cocokPeriode = s.tanggal?.startsWith(periodePrefix)
        const cocokToko = filterToko === 'Semua' || s.kodeToko === filterToko
        return cocokPeriode && cocokToko
      })
    const totalSetoran = setoranFiltered
      .filter((s) => s.jenis === 'Setoran')
      .reduce((s, x) => s + (x.jumlah || 0), 0)
    const totalModalSusuk = setoranFiltered
      .filter((s) => s.jenis === 'Modal Susuk')
      .reduce((s, x) => s + (x.jumlah || 0), 0)
    const totalMBS = setoranFiltered
      .filter((s) => s.jenis === 'MBS')
      .reduce((s, x) => s + (x.jumlah || 0), 0)
    const totalTutupBukuMBS = setoranFiltered
      .filter((s) => s.jenis === 'Tutup Buku MBS')
      .reduce((s, x) => s + (x.jumlah || 0), 0)

    // ── Presensi ───────────────────────────────────
    const snapPre = await getDocs(collection(db, 'presensi'))
    const preFiltered = snapPre.docs
      .map((d) => d.data())
      .filter((p) => p.tanggal?.startsWith(periodePrefix))
    const totalHadir = preFiltered.filter((p) =>
      ['Hadir: Shift Pagi', 'Hadir: Shift Siang', 'Libur (Bonus)'].includes(p.status)
    ).length

    // ── Laba Rugi ──────────────────────────────────
    const labaKotor = totalMargin
    const labaOperasional = labaKotor - totalOperasional
    const labaBersih = labaOperasional - totalGaji

    setData({
      // Transaksi
      jumlahTransaksi, trxSelesai, totalOmset, totalModal,
      totalMargin, totalBayarCash, totalBayarTF,
      omsetPerToko, marginPerToko,
      // Gaji
      totalGaji, totalKasbon,
      // Operasional
      totalOperasional, opsHarian, opsBulanan, opsTahunan, opsPerGrup,
      // Setoran
      totalSetoran, totalModalSusuk, totalMBS, totalTutupBukuMBS,
      // Presensi
      totalHadir,
      // Laba Rugi
      labaKotor, labaOperasional, labaBersih,
    })
    setLoading(false)
  }

  const [tahun, bulan] = filterBulan.split('-')
  const namaPeriode = modePeriode === 'bulan'
    ? `${BULAN_NAMA[parseInt(bulan) - 1]} ${tahun}`
    : `Tahun ${filterTahun}`

  return (
    <div className="p-8 max-w-5xl mx-auto">
      <h1 className="text-2xl font-bold mb-6">Laporan Keuangan</h1>

      {/* Filter */}
      <div className="bg-white shadow rounded-lg p-6 mb-6">
        <div className="flex gap-4 flex-wrap items-end">
          <div>
            <label className="text-sm text-gray-500 mb-1 block">Periode</label>
            <div className="flex gap-2">
              <button
                onClick={() => setModePeriode('bulan')}
                className={`px-3 py-2 rounded border text-sm ${
                  modePeriode === 'bulan'
                    ? 'bg-blue-600 text-white border-blue-600'
                    : 'bg-white text-gray-600 border-gray-200'
                }`}>
                Per Bulan
              </button>
              <button
                onClick={() => setModePeriode('tahun')}
                className={`px-3 py-2 rounded border text-sm ${
                  modePeriode === 'tahun'
                    ? 'bg-blue-600 text-white border-blue-600'
                    : 'bg-white text-gray-600 border-gray-200'
                }`}>
                Per Tahun
              </button>
            </div>
          </div>

          {modePeriode === 'bulan' ? (
            <div>
              <label className="text-sm text-gray-500 mb-1 block">Bulan</label>
              <input type="month" value={filterBulan}
                onChange={(e) => setFilterBulan(e.target.value)}
                className="border rounded px-3 py-2" />
            </div>
          ) : (
            <div>
              <label className="text-sm text-gray-500 mb-1 block">Tahun</label>
              <select value={filterTahun}
                onChange={(e) => setFilterTahun(e.target.value)}
                className="border rounded px-3 py-2">
                {[2024, 2025, 2026, 2027].map((y) => (
                  <option key={y} value={y}>{y}</option>
                ))}
              </select>
            </div>
          )}

          <div>
            <label className="text-sm text-gray-500 mb-1 block">Toko</label>
            <select value={filterToko}
              onChange={(e) => setFilterToko(e.target.value)}
              className="border rounded px-3 py-2">
              <option value="Semua">Semua Toko</option>
              {daftarToko.map((t) => (
                <option key={t.id} value={t.kode}>{t.kode} — {t.nama}</option>
              ))}
            </select>
          </div>

          <button onClick={hitungLaporan} disabled={loading}
            className="bg-blue-600 text-white rounded px-6 py-2 hover:bg-blue-700 disabled:opacity-50">
            {loading ? 'Menghitung...' : 'Tampilkan Laporan'}
          </button>
        </div>
      </div>

      {loading && (
        <div className="bg-white shadow rounded-lg p-8 text-center text-gray-400">
          Menghitung data...
        </div>
      )}

      {data && !loading && (
        <>
          <h2 className="text-lg font-semibold text-gray-600 mb-4">
            Laporan {namaPeriode}
            {filterToko !== 'Semua' && ` — ${filterToko}`}
          </h2>

          {/* LABA RUGI */}
          <div className="bg-white shadow rounded-lg p-6 mb-6">
            <h3 className="text-base font-bold mb-4 text-gray-700 border-b pb-2">
              Laporan Laba Rugi
            </h3>
            <div className="flex flex-col gap-2 text-sm">
              <div className="flex justify-between py-1">
                <span className="text-gray-500">Total Omset (Biaya Deal)</span>
                <span className="font-medium">{formatRp(data.totalOmset)}</span>
              </div>
              <div className="flex justify-between py-1">
                <span className="text-gray-500">Total Modal</span>
                <span className="font-medium text-red-500">- {formatRp(data.totalModal)}</span>
              </div>
              <div className="flex justify-between py-2 border-t font-semibold">
                <span>Laba Kotor (Margin)</span>
                <span className="text-green-600">{formatRp(data.labaKotor)}</span>
              </div>
              <div className="flex justify-between py-1">
                <span className="text-gray-500">Biaya Operasional</span>
                <span className="font-medium text-red-500">- {formatRp(data.totalOperasional)}</span>
              </div>
              <div className="flex justify-between py-2 border-t font-semibold">
                <span>Laba Operasional</span>
                <span className={data.labaOperasional >= 0 ? 'text-green-600' : 'text-red-600'}>
                  {formatRp(data.labaOperasional)}
                </span>
              </div>
              <div className="flex justify-between py-1">
                <span className="text-gray-500">Biaya Gaji Karyawan</span>
                <span className="font-medium text-red-500">- {formatRp(data.totalGaji)}</span>
              </div>
              <div className="flex justify-between py-2 border-t-2 border-gray-300 font-bold text-base">
                <span>Laba Bersih</span>
                <span className={data.labaBersih >= 0 ? 'text-green-600' : 'text-red-600'}>
                  {formatRp(data.labaBersih)}
                </span>
              </div>
            </div>
          </div>

          {/* RINGKASAN TRANSAKSI */}
          <div className="grid grid-cols-2 gap-4 mb-6">
            <div className="bg-white shadow rounded-lg p-6">
              <h3 className="text-base font-bold mb-4 text-gray-700 border-b pb-2">
                Ringkasan Transaksi
              </h3>
              <div className="flex flex-col gap-2 text-sm">
                <div className="flex justify-between">
                  <span className="text-gray-500">Total Transaksi</span>
                  <span className="font-medium">{data.jumlahTransaksi} transaksi</span>
                </div>
                <div className="flex justify-between">
                  <span className="text-gray-500">Selesai</span>
                  <span className="font-medium text-green-600">{data.trxSelesai} transaksi</span>
                </div>
                <div className="flex justify-between">
                  <span className="text-gray-500">Total Omset</span>
                  <span className="font-medium">{formatRp(data.totalOmset)}</span>
                </div>
                <div className="flex justify-between">
                  <span className="text-gray-500">Total Modal</span>
                  <span className="font-medium text-red-500">{formatRp(data.totalModal)}</span>
                </div>
                <div className="flex justify-between border-t pt-2 font-semibold">
                  <span>Total Margin</span>
                  <span className="text-green-600">{formatRp(data.totalMargin)}</span>
                </div>
                <div className="flex justify-between pt-2 border-t">
                  <span className="text-gray-500">Bayar Cash</span>
                  <span>{formatRp(data.totalBayarCash)}</span>
                </div>
                <div className="flex justify-between">
                  <span className="text-gray-500">Bayar TF</span>
                  <span>{formatRp(data.totalBayarTF)}</span>
                </div>
              </div>
            </div>

            <div className="bg-white shadow rounded-lg p-6">
              <h3 className="text-base font-bold mb-4 text-gray-700 border-b pb-2">
                Arus Kas
              </h3>
              <div className="flex flex-col gap-2 text-sm">
                <p className="text-xs text-gray-400 font-semibold uppercase">Masuk ke Toko</p>
                <div className="flex justify-between">
                  <span className="text-gray-500">Modal Susuk</span>
                  <span className="text-green-600">+ {formatRp(data.totalModalSusuk)}</span>
                </div>
                <div className="flex justify-between">
                  <span className="text-gray-500">MBS</span>
                  <span className="text-green-600">+ {formatRp(data.totalMBS)}</span>
                </div>
                <div className="flex justify-between">
                  <span className="text-gray-500">Cash dari Pelanggan</span>
                  <span className="text-green-600">+ {formatRp(data.totalBayarCash)}</span>
                </div>
                <p className="text-xs text-gray-400 font-semibold uppercase mt-2">Keluar dari Toko</p>
                <div className="flex justify-between">
                  <span className="text-gray-500">Setoran ke Owner</span>
                  <span className="text-red-500">- {formatRp(data.totalSetoran)}</span>
                </div>
                <div className="flex justify-between">
                  <span className="text-gray-500">Tutup Buku MBS</span>
                  <span className="text-red-500">- {formatRp(data.totalTutupBukuMBS)}</span>
                </div>
              </div>
            </div>
          </div>

          {/* OMSET PER TOKO */}
          {Object.keys(data.omsetPerToko).length > 0 && (
            <div className="bg-white shadow rounded-lg p-6 mb-6">
              <h3 className="text-base font-bold mb-4 text-gray-700 border-b pb-2">
                Perbandingan per Toko
              </h3>
              <div className="overflow-x-auto">
                <table className="w-full text-sm">
                  <thead>
                    <tr className="bg-gray-50 text-xs">
                      <th className="text-left px-4 py-2 border">Toko</th>
                      <th className="text-right px-4 py-2 border">Omset</th>
                      <th className="text-right px-4 py-2 border">Margin</th>
                      <th className="text-right px-4 py-2 border">% Margin</th>
                      <th className="text-right px-4 py-2 border">Kontribusi</th>
                    </tr>
                  </thead>
                  <tbody>
                    {Object.entries(data.omsetPerToko)
                      .sort((a, b) => b[1] - a[1])
                      .map(([toko, omset]) => {
                        const margin = data.marginPerToko[toko] || 0
                        const pctMargin = omset > 0 ? Math.round((margin / omset) * 100) : 0
                        const kontribusi = data.totalOmset > 0
                          ? Math.round((omset / data.totalOmset) * 100) : 0
                        return (
                          <tr key={toko} className="hover:bg-gray-50">
                            <td className="px-4 py-2 border font-medium">{toko}</td>
                            <td className="px-4 py-2 border text-right">{formatRp(omset)}</td>
                            <td className="px-4 py-2 border text-right text-green-600">{formatRp(margin)}</td>
                            <td className="px-4 py-2 border text-right">{pctMargin}%</td>
                            <td className="px-4 py-2 border text-right">
                              <div className="flex items-center gap-2 justify-end">
                                <span>{kontribusi}%</span>
                                <div className="w-16 bg-gray-100 rounded-full h-2">
                                  <div className="h-2 bg-blue-400 rounded-full"
                                    style={{ width: `${kontribusi}%` }} />
                                </div>
                              </div>
                            </td>
                          </tr>
                        )
                      })}
                  </tbody>
                </table>
              </div>
            </div>
          )}

          {/* BIAYA OPERASIONAL */}
          <div className="bg-white shadow rounded-lg p-6 mb-6">
            <h3 className="text-base font-bold mb-4 text-gray-700 border-b pb-2">
              Biaya Operasional
            </h3>
            <div className="grid grid-cols-3 gap-3 mb-4">
              <div className="bg-blue-50 rounded p-3 text-center">
                <p className="text-xs text-gray-500">Harian / Dadakan</p>
                <p className="font-bold text-blue-600">{formatRp(data.opsHarian)}</p>
              </div>
              <div className="bg-green-50 rounded p-3 text-center">
                <p className="text-xs text-gray-500">Rutin Bulanan</p>
                <p className="font-bold text-green-600">{formatRp(data.opsBulanan)}</p>
              </div>
              <div className="bg-purple-50 rounded p-3 text-center">
                <p className="text-xs text-gray-500">Rutin Tahunan</p>
                <p className="font-bold text-purple-600">{formatRp(data.opsTahunan)}</p>
              </div>
            </div>
            <div className="flex flex-col gap-1 text-sm">
              {Object.entries(data.opsPerGrup)
                .sort((a, b) => b[1] - a[1])
                .map(([grup, total]) => {
                  const persen = data.totalOperasional > 0
                    ? Math.round((total / data.totalOperasional) * 100) : 0
                  return (
                    <div key={grup}>
                      <div className="flex justify-between mb-0.5">
                        <span className="text-gray-500">{grup}</span>
                        <span className="font-medium">
                          {formatRp(total)}
                          <span className="text-gray-400 ml-1 text-xs">({persen}%)</span>
                        </span>
                      </div>
                      <div className="w-full bg-gray-100 rounded-full h-1.5 mb-1">
                        <div className="h-1.5 bg-red-400 rounded-full"
                          style={{ width: `${persen}%` }} />
                      </div>
                    </div>
                  )
                })}
              <div className="flex justify-between border-t pt-2 font-bold">
                <span>Total Operasional</span>
                <span className="text-red-600">{formatRp(data.totalOperasional)}</span>
              </div>
            </div>
          </div>

          {/* GAJI */}
          <div className="bg-white shadow rounded-lg p-6 mb-6">
            <h3 className="text-base font-bold mb-4 text-gray-700 border-b pb-2">
              Biaya Gaji
            </h3>
            <div className="flex flex-col gap-2 text-sm">
              <div className="flex justify-between">
                <span className="text-gray-500">Total Gaji Bruto</span>
                <span className="font-medium">{formatRp(data.totalGaji)}</span>
              </div>
              <div className="flex justify-between">
                <span className="text-gray-500">Total Kasbon Dipotong</span>
                <span className="text-green-600">- {formatRp(data.totalKasbon)}</span>
              </div>
              <div className="flex justify-between border-t pt-2 font-semibold">
                <span>Gaji Bersih Dibayarkan</span>
                <span className="text-red-600">{formatRp(data.totalGaji - data.totalKasbon)}</span>
              </div>
              <div className="flex justify-between text-xs text-gray-400 mt-1">
                <span>Total Hari Hadir Semua Karyawan</span>
                <span>{data.totalHadir} hari</span>
              </div>
            </div>
          </div>

          {/* RINGKASAN AKHIR */}
          <div className="bg-gray-900 text-white rounded-lg p-6">
            <h3 className="text-base font-bold mb-4 border-b border-gray-700 pb-2">
              Ringkasan Akhir — {namaPeriode}
            </h3>
            <div className="grid grid-cols-2 gap-4 text-sm">
              <div>
                <p className="text-gray-400 mb-3 text-xs uppercase tracking-wide">Pendapatan</p>
                <div className="flex justify-between mb-1">
                  <span className="text-gray-300">Omset</span>
                  <span>{formatRp(data.totalOmset)}</span>
                </div>
                <div className="flex justify-between mb-1">
                  <span className="text-gray-300">Laba Kotor (Margin)</span>
                  <span className="text-green-400">{formatRp(data.labaKotor)}</span>
                </div>
              </div>
              <div>
                <p className="text-gray-400 mb-3 text-xs uppercase tracking-wide">Pengeluaran</p>
                <div className="flex justify-between mb-1">
                  <span className="text-gray-300">Operasional</span>
                  <span className="text-red-400">{formatRp(data.totalOperasional)}</span>
                </div>
                <div className="flex justify-between mb-1">
                  <span className="text-gray-300">Gaji</span>
                  <span className="text-red-400">{formatRp(data.totalGaji)}</span>
                </div>
              </div>
            </div>
            <div className="border-t border-gray-700 mt-4 pt-4 flex justify-between items-center">
              <span className="text-lg font-bold">Laba Bersih</span>
              <span className={`text-2xl font-bold ${data.labaBersih >= 0 ? 'text-green-400' : 'text-red-400'}`}>
                {formatRp(data.labaBersih)}
              </span>
            </div>
            {data.totalOmset > 0 && (
              <p className="text-xs text-gray-400 text-right mt-1">
                Margin bersih: {Math.round((data.labaBersih / data.totalOmset) * 100)}% dari omset
              </p>
            )}
          </div>
        </>
      )}
    </div>
  )
}