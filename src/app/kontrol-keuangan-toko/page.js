'use client'

import { useState, useEffect, useMemo, Fragment } from 'react'
import { db } from '@/lib/firebase'
import { useAuth } from '@/lib/auth'
import {
  collection,
  getDocs,
} from 'firebase/firestore'

// Ambil tanggal LOKAL (bukan UTC) — konvensi sama seperti halaman Kas Opname/Setoran.
const tanggalLokal = (date = new Date()) => {
  const tahun = date.getFullYear()
  const bulan = String(date.getMonth() + 1).padStart(2, '0')
  const tgl = String(date.getDate()).padStart(2, '0')
  return `${tahun}-${bulan}-${tgl}`
}

const formatRp = (n) => 'Rp ' + (n || 0).toLocaleString('id-ID')
const formatRpTanda = (n) => {
  if (!n) return formatRp(0)
  return n > 0 ? `+${formatRp(n)}` : `-${formatRp(Math.abs(n))}`
}

const formatTanggal = (str) => {
  if (!str) return ''
  const d = new Date(str + 'T00:00:00')
  if (isNaN(d)) return str
  return d.toLocaleDateString('id-ID', { day: 'numeric', month: 'short', year: 'numeric' })
}

const formatBulan = (ym) => {
  const [y, m] = (ym || '').split('-')
  if (!y || !m) return ym
  const d = new Date(Number(y), Number(m) - 1, 1)
  return d.toLocaleDateString('id-ID', { month: 'long', year: 'numeric' })
}

const kolomKosong = () => ({
  masukCash: 0,
  masukTF: 0,
  modalTF: 0,
  modalCash: 0,
  setoranKeluar: 0,
  modalMasukPusat: 0,
})

const tahunSekarang = new Date().getFullYear()
const mundurHari = (n) => {
  const d = new Date()
  d.setDate(d.getDate() - n)
  return tanggalLokal(d)
}
const DAFTAR_TAHUN = Array.from({ length: 6 }, (_, i) => tahunSekarang - i)

const RENTANG_LIST = [
  { value: '7hari', label: '7 Hari Terakhir' },
  { value: '30hari', label: '30 Hari Terakhir' },
  { value: '90hari', label: '90 Hari Terakhir' },
  { value: 'tahun_ini', label: 'Tahun Ini' },
  { value: 'semua', label: 'Semua (Lifetime)' },
]

const TAB_LIST = [
  { value: 'harian', label: 'Harian' },
  { value: 'bulanan', label: 'Bulanan' },
  { value: 'tahunan', label: 'Tahunan' },
]

export default function KontrolKeuanganToko() {
  const { user } = useAuth()
  const punyaAkses = user?.role === 'owner' || user?.role === 'manajemen'

  const [loading, setLoading] = useState(true)
  const [errorMuat, setErrorMuat] = useState('')
  const [terakhirDimuat, setTerakhirDimuat] = useState(null)
  const [daftarToko, setDaftarToko] = useState([])
  // catatanHarian: { "KODE|YYYY-MM-DD": { masukCash, masukTF, modalTF, modalCash, setoranKeluar, modalMasukPusat } }
  const [catatanHarian, setCatatanHarian] = useState({})

  const [tab, setTab] = useState('harian')
  const [filterToko, setFilterToko] = useState('Semua')
  const [rentang, setRentang] = useState('30hari')
  const [filterTahun, setFilterTahun] = useState(tahunSekarang)
  const [expandKey, setExpandKey] = useState(null)

  const namaToko = (kode) => daftarToko.find((t) => t.kode === kode)?.nama || kode

  // PENTING: halaman ini TIDAK lagi menghitung ulang dari seluruh data mentah
  // (transaksi/pekerjaan/setoran/modalPusat) setiap kali dibuka — angkanya
  // sudah dirangkum sendiri per tanggal di koleksi 'keuanganHarian' (Hot),
  // yang di-update sedikit demi sedikit tiap ada transaksi baru (lihat
  // src/lib/keuanganHarian.js beserta titik pemanggilannya di halaman
  // detail transaksi & Setoran/Modal). Di sini cukup baca koleksi itu saja —
  // jauh lebih ringan & tidak perlu dihitung ulang tiap hari.
  const muatData = async () => {
    setLoading(true)
    setErrorMuat('')
    try {
      const [snapToko, snapKeuangan] = await Promise.all([
        getDocs(collection(db, 'toko')),
        getDocs(collection(db, 'keuanganHarian')),
      ])

      setDaftarToko(snapToko.docs.map((d) => ({ id: d.id, ...d.data() })))

      const catatan = {}
      snapKeuangan.docs.forEach((d) => {
        const r = d.data()
        if (!r.kodeToko || !r.tanggal) return
        const key = `${r.kodeToko}|${r.tanggal}`
        catatan[key] = {
          masukCash: r.masukCash || 0,
          masukTF: r.masukTF || 0,
          modalTF: r.modalTF || 0,
          modalCash: r.modalCash || 0,
          setoranKeluar: r.setoranKeluar || 0,
          modalMasukPusat: r.modalMasukPusat || 0,
        }
      })

      setCatatanHarian(catatan)
      setTerakhirDimuat(new Date())
    } catch (e) {
      setErrorMuat('Gagal memuat data. Coba klik Muat Ulang lagi. (' + (e?.message || '') + ')')
    }
    setLoading(false)
  }

  useEffect(() => {
    if (punyaAkses) muatData()
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [punyaAkses])

  // Pecah key "KODE|YYYY-MM-DD" jadi baris-baris harian per toko — INI SATU-
  // SATUNYA tempat data dihitung dari sumber mentah. Rangkuman Bulanan &
  // Tahunan di bawah TIDAK menghitung ulang dari transaksi/setoran/dsb —
  // keduanya murni menjumlahkan baris-baris harian ini, sesuai ketentuan:
  // data toko hanya dihitung per tanggal, bulanan & tahunan dirangkum dari situ.
  const barisHarian = useMemo(() => {
    return Object.entries(catatanHarian).map(([key, kolom]) => {
      const [kodeToko, tanggal] = key.split('|')
      const net = kolom.masukCash + kolom.masukTF + kolom.modalMasukPusat
        - kolom.modalTF - kolom.modalCash - kolom.setoranKeluar
      return { kodeToko, tanggal, ...kolom, net }
    }).filter((b) => b.tanggal && b.tanggal !== 'undefined')
  }, [catatanHarian])

  const cocokRentang = (tgl) => {
    if (rentang === 'semua') return true
    if (rentang === 'tahun_ini') return tgl.startsWith(String(tahunSekarang))
    const batas = rentang === '7hari' ? mundurHari(6) : rentang === '30hari' ? mundurHari(29) : mundurHari(89)
    return tgl >= batas
  }

  const cocokToko = (b) => filterToko === 'Semua' || b.kodeToko === filterToko

  const harianFiltered = useMemo(() => {
    return barisHarian
      .filter((b) => cocokToko(b) && cocokRentang(b.tanggal))
      .sort((a, b) => b.tanggal.localeCompare(a.tanggal) || a.kodeToko.localeCompare(b.kodeToko))
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [barisHarian, filterToko, rentang])

  // Bulanan: rangkum ULANG dari barisHarian (bukan dari sumber mentah lagi) —
  // key "KODE|YYYY-MM", tanpa filter rentang (rentang cuma relevan untuk tab
  // Harian), tapi tetap ikut filter toko.
  const bulananSemua = useMemo(() => {
    const map = {}
    barisHarian.filter(cocokToko).forEach((b) => {
      const ym = b.tanggal.slice(0, 7)
      const key = `${b.kodeToko}|${ym}`
      if (!map[key]) map[key] = { kodeToko: b.kodeToko, bulan: ym, ...kolomKosong(), net: 0 }
      map[key].masukCash += b.masukCash
      map[key].masukTF += b.masukTF
      map[key].modalTF += b.modalTF
      map[key].modalCash += b.modalCash
      map[key].setoranKeluar += b.setoranKeluar
      map[key].modalMasukPusat += b.modalMasukPusat
      map[key].net += b.net
    })
    return Object.values(map).sort((a, b) => b.bulan.localeCompare(a.bulan) || a.kodeToko.localeCompare(b.kodeToko))
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [barisHarian, filterToko])

  const bulananFiltered = bulananSemua.filter((b) => b.bulan.startsWith(String(filterTahun)))

  // Tahunan: rangkum lagi dari barisHarian (sesuai ketentuan — bulanan &
  // tahunan sama-sama murni dijumlahkan dari catatan harian, bukan saling
  // menurunkan satu sama lain).
  const tahunanSemua = useMemo(() => {
    const map = {}
    barisHarian.filter(cocokToko).forEach((b) => {
      const th = b.tanggal.slice(0, 4)
      const key = `${b.kodeToko}|${th}`
      if (!map[key]) map[key] = { kodeToko: b.kodeToko, tahun: th, ...kolomKosong(), net: 0 }
      map[key].masukCash += b.masukCash
      map[key].masukTF += b.masukTF
      map[key].modalTF += b.modalTF
      map[key].modalCash += b.modalCash
      map[key].setoranKeluar += b.setoranKeluar
      map[key].modalMasukPusat += b.modalMasukPusat
      map[key].net += b.net
    })
    return Object.values(map).sort((a, b) => b.tahun.localeCompare(a.tahun) || a.kodeToko.localeCompare(b.kodeToko))
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [barisHarian, filterToko])

  const totalKolom = (list) => list.reduce((acc, b) => {
    acc.masukCash += b.masukCash
    acc.masukTF += b.masukTF
    acc.modalTF += b.modalTF
    acc.modalCash += b.modalCash
    acc.setoranKeluar += b.setoranKeluar
    acc.modalMasukPusat += b.modalMasukPusat
    acc.net += b.net
    return acc
  }, { ...kolomKosong(), net: 0 })

  const dataAktif = tab === 'harian' ? harianFiltered : tab === 'bulanan' ? bulananFiltered : tahunanSemua
  const totalAktif = totalKolom(dataAktif)

  // Rincian harian untuk 1 bulan/tahun yang di-expand (klik baris Bulanan/Tahunan)
  const rincianUntuk = (row) => {
    if (tab === 'bulanan') {
      return barisHarian.filter((b) => b.kodeToko === row.kodeToko && b.tanggal.slice(0, 7) === row.bulan)
        .sort((a, b) => b.tanggal.localeCompare(a.tanggal))
    }
    if (tab === 'tahunan') {
      return barisHarian.filter((b) => b.kodeToko === row.kodeToko && b.tanggal.slice(0, 4) === row.tahun)
        .sort((a, b) => b.tanggal.localeCompare(a.tanggal))
    }
    return []
  }

  if (!user) return null

  if (!punyaAkses) {
    return (
      <div className="p-6 text-center text-gray-400 text-sm">
        Halaman ini khusus untuk Owner & Manajemen (Finance).
      </div>
    )
  }

  const Th = ({ children, className = '' }) => (
    <th className={`border border-gray-200 px-2 py-1.5 text-xs font-semibold text-gray-500 bg-gray-50 ${className}`}>{children}</th>
  )
  const Td = ({ children, className = '', ...rest }) => (
    <td className={`border border-gray-200 px-2 py-1 text-xs ${className}`} {...rest}>{children}</td>
  )
  const TdRp = ({ n, className = '' }) => (
    <Td className={`text-right ${n === 0 ? 'text-gray-300' : ''} ${className}`}>{formatRp(n)}</Td>
  )

  return (
    <div className="p-4 max-w-screen-2xl mx-auto">
      <div className="flex items-center justify-between mb-3 flex-wrap gap-2">
        <div>
          <h1 className="text-xl font-bold">Kontrol Keuangan Toko</h1>
          <p className="text-xs text-gray-400">
            Rangkuman uang keluar-masuk toko untuk Finance — dihitung per tanggal, Bulanan & Tahunan dirangkum dari catatan harian.
            {terakhirDimuat && ` Terakhir dimuat: ${terakhirDimuat.toLocaleTimeString('id-ID')}.`}
          </p>
        </div>
        <button onClick={muatData} disabled={loading}
          className="bg-blue-600 text-white rounded px-3 py-1.5 text-xs font-medium hover:bg-blue-700 disabled:bg-gray-300">
          {loading ? 'Memuat...' : '🔄 Muat Ulang'}
        </button>
      </div>

      {errorMuat && (
        <div className="bg-red-50 border border-red-200 rounded p-2 text-xs text-red-600 mb-3">{errorMuat}</div>
      )}

      {/* Tabs & Filter */}
      <div className="flex items-center justify-between flex-wrap gap-2 mb-3">
        <div className="flex gap-1">
          {TAB_LIST.map((t) => (
            <button key={t.value} onClick={() => { setTab(t.value); setExpandKey(null) }}
              className={`text-xs px-3 py-1.5 rounded font-medium ${
                tab === t.value ? 'bg-blue-600 text-white' : 'bg-white text-gray-600 border hover:bg-gray-50'
              }`}>
              {t.label}
            </button>
          ))}
        </div>
        <div className="flex items-center gap-1.5">
          <select value={filterToko} onChange={(e) => setFilterToko(e.target.value)}
            className="border rounded px-2 py-1.5 text-xs bg-white">
            <option value="Semua">Semua Toko</option>
            {daftarToko.map((t) => (
              <option key={t.id} value={t.kode}>{t.nama}</option>
            ))}
          </select>
          {tab === 'harian' && (
            <select value={rentang} onChange={(e) => setRentang(e.target.value)}
              className="border rounded px-2 py-1.5 text-xs bg-white">
              {RENTANG_LIST.map((r) => <option key={r.value} value={r.value}>{r.label}</option>)}
            </select>
          )}
          {tab === 'bulanan' && (
            <select value={filterTahun} onChange={(e) => setFilterTahun(Number(e.target.value))}
              className="border rounded px-2 py-1.5 text-xs bg-white">
              {DAFTAR_TAHUN.map((th) => <option key={th} value={th}>{th}</option>)}
            </select>
          )}
        </div>
      </div>

      {/* Ringkasan total */}
      <div className="grid grid-cols-3 md:grid-cols-7 gap-2 mb-3">
        {[
          ['Masuk Cash', totalAktif.masukCash, 'text-green-600'],
          ['Masuk TF', totalAktif.masukTF, 'text-green-600'],
          ['Modal Masuk Pusat', totalAktif.modalMasukPusat, 'text-blue-600'],
          ['Modal TF', -totalAktif.modalTF, 'text-red-500'],
          ['Modal Cash', -totalAktif.modalCash, 'text-red-500'],
          ['Setoran Keluar', -totalAktif.setoranKeluar, 'text-red-500'],
          ['Net', totalAktif.net, totalAktif.net >= 0 ? 'text-green-700 font-bold' : 'text-red-700 font-bold'],
        ].map(([label, n, warna]) => (
          <div key={label} className="bg-white rounded-lg shadow-sm p-2.5">
            <p className="text-[11px] text-gray-400">{label}</p>
            <p className={`text-sm ${warna}`}>{formatRpTanda(n)}</p>
          </div>
        ))}
      </div>

      {/* Tabel */}
      <div className="bg-white rounded-lg shadow-sm overflow-x-auto">
        <table className="w-full text-xs">
          <thead>
            <tr>
              <Th className="text-left">{tab === 'harian' ? 'Tanggal' : tab === 'bulanan' ? 'Bulan' : 'Tahun'}</Th>
              <Th className="text-left">Toko</Th>
              <Th>Masuk Cash</Th>
              <Th>Masuk TF</Th>
              <Th>Modal Masuk Pusat</Th>
              <Th>Modal TF</Th>
              <Th>Modal Cash</Th>
              <Th>Setoran Keluar</Th>
              <Th>Net</Th>
            </tr>
          </thead>
          <tbody>
            {loading ? (
              <tr><td colSpan={9} className="text-center text-gray-400 py-8 text-xs">Memuat data...</td></tr>
            ) : dataAktif.length === 0 ? (
              <tr><td colSpan={9} className="text-center text-gray-400 py-8 text-xs">Belum ada data untuk filter ini.</td></tr>
            ) : (
              dataAktif.map((row) => {
                const rowKey = tab === 'harian' ? `${row.kodeToko}|${row.tanggal}` : tab === 'bulanan' ? `${row.kodeToko}|${row.bulan}` : `${row.kodeToko}|${row.tahun}`
                const bisaExpand = tab !== 'harian'
                const isExpand = expandKey === rowKey
                return (
                  <Fragment key={rowKey}>
                    <tr
                      className={bisaExpand ? 'cursor-pointer hover:bg-gray-50' : ''}
                      onClick={() => bisaExpand && setExpandKey(isExpand ? null : rowKey)}>
                      <Td className="text-left font-medium">
                        {bisaExpand && (isExpand ? '▲ ' : '▼ ')}
                        {tab === 'harian' ? formatTanggal(row.tanggal) : tab === 'bulanan' ? formatBulan(row.bulan) : row.tahun}
                      </Td>
                      <Td className="text-left">{namaToko(row.kodeToko)}</Td>
                      <TdRp n={row.masukCash} />
                      <TdRp n={row.masukTF} />
                      <TdRp n={row.modalMasukPusat} />
                      <TdRp n={row.modalTF} />
                      <TdRp n={row.modalCash} />
                      <TdRp n={row.setoranKeluar} />
                      <Td className={`text-right font-semibold ${row.net >= 0 ? 'text-green-600' : 'text-red-600'}`}>
                        {formatRpTanda(row.net)}
                      </Td>
                    </tr>
                    {isExpand && rincianUntuk(row).map((r) => (
                      <tr key={`${rowKey}-${r.tanggal}`} className="bg-gray-50">
                        <Td className="text-left pl-6 text-gray-500">{formatTanggal(r.tanggal)}</Td>
                        <Td className="text-left text-gray-400">—</Td>
                        <TdRp n={r.masukCash} />
                        <TdRp n={r.masukTF} />
                        <TdRp n={r.modalMasukPusat} />
                        <TdRp n={r.modalTF} />
                        <TdRp n={r.modalCash} />
                        <TdRp n={r.setoranKeluar} />
                        <Td className={`text-right ${r.net >= 0 ? 'text-green-600' : 'text-red-600'}`}>
                          {formatRpTanda(r.net)}
                        </Td>
                      </tr>
                    ))}
                  </Fragment>
                )
              })
            )}
          </tbody>
          {dataAktif.length > 0 && (
            <tfoot>
              <tr className="bg-gray-100 font-semibold">
                <Td className="text-left" colSpan={2}>Total</Td>
                <TdRp n={totalAktif.masukCash} />
                <TdRp n={totalAktif.masukTF} />
                <TdRp n={totalAktif.modalMasukPusat} />
                <TdRp n={totalAktif.modalTF} />
                <TdRp n={totalAktif.modalCash} />
                <TdRp n={totalAktif.setoranKeluar} />
                <Td className={`text-right ${totalAktif.net >= 0 ? 'text-green-700' : 'text-red-700'}`}>
                  {formatRpTanda(totalAktif.net)}
                </Td>
              </tr>
            </tfoot>
          )}
        </table>
      </div>
    </div>
  )
}
