'use client'

import { useState, useEffect } from 'react'
import { db } from '@/lib/firebase'
import {
  collection,
  addDoc,
  onSnapshot,
  doc,
  updateDoc,
  query,
  orderBy
} from 'firebase/firestore'

const statusList = [
  'Hadir: Shift Pagi',
  'Hadir: Shift Siang',
  'Libur (Bonus)',
  'Izin',
  'Sakit',
]

const statusColor = {
  'Hadir: Shift Pagi': 'bg-green-100 text-green-700',
  'Hadir: Shift Siang': 'bg-teal-100 text-teal-700',
  'Libur (Bonus)': 'bg-purple-100 text-purple-700',
  'Izin': 'bg-blue-100 text-blue-700',
  'Sakit': 'bg-yellow-100 text-yellow-700',
}

export default function Presensi() {
  const [daftarKaryawan, setDaftarKaryawan] = useState([])
  const [daftarPresensi, setDaftarPresensi] = useState([])
  const [daftarToko, setDaftarToko] = useState([])
  const [filterToko, setFilterToko] = useState('Semua')
  const [filterBulan, setFilterBulan] = useState(
    new Date().toISOString().slice(0, 7)
  )
  const [tanggalDipilih, setTanggalDipilih] = useState(
    new Date().toISOString().slice(0, 10)
  )
  const [loading, setLoading] = useState(false)
  const [editTanggal, setEditTanggal] = useState(null)

  useEffect(() => {
    const unsubToko = onSnapshot(collection(db, 'toko'), (snapshot) => {
      const data = snapshot.docs.map((doc) => ({ id: doc.id, ...doc.data() }))
      setDaftarToko(data)
    })

    const unsubKaryawan = onSnapshot(collection(db, 'karyawan'), (snapshot) => {
      const data = snapshot.docs
        .map((doc) => ({ id: doc.id, ...doc.data() }))
        .filter((k) => k.statusAktif && k.role !== 'owner')
        .sort((a, b) => (a.nama || '').localeCompare(b.nama || ''))
      setDaftarKaryawan(data)
    })

    const unsubPresensi = onSnapshot(
      query(collection(db, 'presensi'), orderBy('tanggal', 'desc')),
      (snapshot) => {
        const data = snapshot.docs.map((doc) => ({ id: doc.id, ...doc.data() }))
        setDaftarPresensi(data)
      }
    )

    return () => { unsubToko(); unsubKaryawan(); unsubPresensi() }
  }, [])

  const presensiHariIni = daftarPresensi.filter(
    (p) => p.tanggal === tanggalDipilih
  )

  const sudahAdaPresensi = presensiHariIni.length > 0

  const buatPresensiHarian = async () => {
    if (sudahAdaPresensi) return
    setLoading(true)
    const karyawanAktif = (filterToko === 'Semua'
      ? daftarKaryawan
      : daftarKaryawan.filter((k) => k.kodeToko === filterToko)
    ).filter((k) => k.role !== 'owner')

    await Promise.all(karyawanAktif.map((k) =>
      addDoc(collection(db, 'presensi'), {
        idKaryawan: k.id,
        nama: k.nama,
        namaPanggilan: k.namaPanggilan || '',
        jabatan: k.jabatan,
        kodeToko: k.kodeToko,
        tanggal: tanggalDipilih,
        status: 'Hadir: Shift Pagi',
        keterangan: '',
      })
    ))
    setLoading(false)
  }

  const ubahStatus = async (presensiId, statusBaru) => {
    await updateDoc(doc(db, 'presensi', presensiId), { status: statusBaru })
  }

  const ubahKeterangan = async (presensiId, ket) => {
    await updateDoc(doc(db, 'presensi', presensiId), { keterangan: ket })
  }

  const presensiFiltered = daftarPresensi.filter((p) => {
    const cocokToko = filterToko === 'Semua' || p.kodeToko === filterToko
    const cocokBulan = p.tanggal?.startsWith(filterBulan)
    return cocokToko && cocokBulan
  })

  const grouped = presensiFiltered.reduce((acc, p) => {
    if (!acc[p.tanggal]) acc[p.tanggal] = []
    acc[p.tanggal].push(p)
    return acc
  }, {})

  const formatTanggal = (str) => {
    if (!str) return ''
    const d = new Date(str)
    return d.toLocaleDateString('id-ID', {
      weekday: 'long', year: 'numeric', month: 'long', day: 'numeric'
    })
  }

  const statsKaryawan = daftarKaryawan
    .filter((k) => filterToko === 'Semua' || k.kodeToko === filterToko)
    .map((k) => {
      const presensiK = presensiFiltered.filter((p) => p.idKaryawan === k.id)
      const hadirPagi = presensiK.filter((p) => p.status === 'Hadir: Shift Pagi').length
      const hadirSiang = presensiK.filter((p) => p.status === 'Hadir: Shift Siang').length
      const liburBonus = presensiK.filter((p) => p.status === 'Libur (Bonus)').length
      const izin = presensiK.filter((p) => p.status === 'Izin').length
      const sakit = presensiK.filter((p) => p.status === 'Sakit').length
      const totalHariGaji = hadirPagi + hadirSiang + liburBonus
      const totalHariMakan = hadirPagi + hadirSiang
      const totalGaji = totalHariGaji * (k.gajiHarian || 0)
      const totalMakan = totalHariMakan * (k.uangMakan || 0)
      const totalPendapatan = totalGaji + totalMakan
      return {
        ...k, hadirPagi, hadirSiang, liburBonus,
        izin, sakit, totalHariGaji, totalHariMakan,
        totalGaji, totalMakan, totalPendapatan,
      }
    })

  // Komponen baris edit presensi — dipakai di input harian & riwayat
  const BarisPresensi = ({ p }) => (
    <div className="flex items-center gap-3 border rounded px-4 py-2 flex-wrap">
      <div className="w-40">
        <p className="font-medium text-sm">{p.namaPanggilan || p.nama}</p>
        <p className="text-xs text-gray-500">{p.jabatan} • {p.kodeToko}</p>
      </div>
      <div className="flex flex-wrap gap-1 flex-1">
        {statusList.map((s) => (
          <button key={s}
            onClick={() => ubahStatus(p.id, s)}
            className={`text-xs px-2 py-1 rounded-full border font-medium transition-all ${
              p.status === s
                ? statusColor[s] + ' border-transparent'
                : 'bg-white text-gray-400 border-gray-200 hover:border-gray-400'
            }`}>
            {s}
          </button>
        ))}
      </div>
      <input
        type="text"
        placeholder="Keterangan"
        defaultValue={p.keterangan}
        key={p.id + p.keterangan}
        onBlur={(e) => ubahKeterangan(p.id, e.target.value)}
        className="border rounded px-2 py-1 text-sm w-32"
      />
    </div>
  )

  return (
    <div className="p-8 max-w-5xl mx-auto">
      <h1 className="text-2xl font-bold mb-6">Presensi Karyawan</h1>

      {/* Keterangan Status */}
      <div className="bg-gray-50 border rounded-lg p-4 mb-6 text-sm flex flex-wrap gap-3">
        {statusList.map((s) => (
          <span key={s} className={`px-3 py-1 rounded-full font-medium ${statusColor[s]}`}>
            {s}
          </span>
        ))}
        <div className="w-full text-xs text-gray-500 mt-1 flex flex-col gap-0.5">
          <p>Hadir Shift Pagi & Siang: dihitung gaji + uang makan</p>
          <p>Libur (Bonus): dihitung gaji saja, tanpa uang makan — input manual oleh manajer</p>
          <p>Izin / Sakit: tidak dihitung. Jika alpha, tulis Izin dengan keterangan "alpha"</p>
        </div>
      </div>

      {/* Input Presensi Harian */}
      <div className="bg-white shadow rounded-lg p-6 mb-6">
        <h2 className="text-lg font-semibold mb-4">Input Presensi Harian</h2>
        <div className="flex gap-3 items-end mb-4 flex-wrap">
          <div>
            <label className="text-sm text-gray-500 mb-1 block">Tanggal</label>
            <input type="date" value={tanggalDipilih}
              onChange={(e) => setTanggalDipilih(e.target.value)}
              className="border rounded px-3 py-2" />
          </div>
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
          {!sudahAdaPresensi ? (
            <button onClick={buatPresensiHarian} disabled={loading}
              className="bg-blue-600 text-white rounded px-4 py-2 hover:bg-blue-700 disabled:opacity-50">
              {loading ? 'Membuat...' : 'Buat Presensi Hari Ini'}
            </button>
          ) : (
            <div className="bg-green-100 text-green-700 rounded px-4 py-2 text-sm font-medium">
              Presensi {tanggalDipilih} sudah dibuat
            </div>
          )}
        </div>

        {sudahAdaPresensi && (
          <div>
            <p className="text-sm font-semibold text-gray-600 mb-3">
              {formatTanggal(tanggalDipilih)}
            </p>
            <div className="flex flex-col gap-2">
              {presensiHariIni
                .filter((p) => filterToko === 'Semua' || p.kodeToko === filterToko)
                .sort((a, b) => a.nama.localeCompare(b.nama))
                .map((p) => <BarisPresensi key={p.id} p={p} />)}
            </div>
          </div>
        )}
      </div>

      {/* Rekap Bulanan */}
      <div className="bg-white shadow rounded-lg p-6 mb-6">
        <div className="flex justify-between items-center mb-4">
          <h2 className="text-lg font-semibold">Rekap Bulan Ini</h2>
          <input type="month" value={filterBulan}
            onChange={(e) => setFilterBulan(e.target.value)}
            className="border rounded px-3 py-2 text-sm" />
        </div>
        {statsKaryawan.length === 0 ? (
          <p className="text-gray-400 text-sm">Belum ada data.</p>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-sm">
              <thead>
                <tr className="bg-gray-50 text-xs">
                  <th className="text-left px-3 py-2 border">Nama</th>
                  <th className="text-center px-2 py-2 border bg-green-50">Pagi</th>
                  <th className="text-center px-2 py-2 border bg-teal-50">Siang</th>
                  <th className="text-center px-2 py-2 border bg-purple-50">Bonus</th>
                  <th className="text-center px-2 py-2 border bg-blue-50">Izin</th>
                  <th className="text-center px-2 py-2 border bg-yellow-50">Sakit</th>
                  <th className="text-center px-2 py-2 border">Total Hari</th>
                  <th className="text-right px-2 py-2 border">Gaji</th>
                  <th className="text-right px-2 py-2 border">Makan</th>
                  <th className="text-right px-2 py-2 border bg-green-50">Total</th>
                </tr>
              </thead>
              <tbody>
                {statsKaryawan.map((k) => (
                  <tr key={k.id} className="hover:bg-gray-50">
                    <td className="px-3 py-2 border">
                      <p className="font-medium">{k.namaPanggilan || k.nama}</p>
                      <p className="text-xs text-gray-400">{k.jabatan} • {k.kodeToko}</p>
                    </td>
                    <td className="px-2 py-2 border text-center text-green-600 font-medium">{k.hadirPagi || '-'}</td>
                    <td className="px-2 py-2 border text-center text-teal-600 font-medium">{k.hadirSiang || '-'}</td>
                    <td className="px-2 py-2 border text-center text-purple-600 font-medium">
                      {k.liburBonus > 0 ? `+${k.liburBonus}` : '-'}
                    </td>
                    <td className="px-2 py-2 border text-center text-blue-500">{k.izin || '-'}</td>
                    <td className="px-2 py-2 border text-center text-yellow-500">{k.sakit || '-'}</td>
                    <td className="px-2 py-2 border text-center font-bold">{k.totalHariGaji}</td>
                    <td className="px-2 py-2 border text-right">Rp {k.totalGaji.toLocaleString('id-ID')}</td>
                    <td className="px-2 py-2 border text-right">Rp {k.totalMakan.toLocaleString('id-ID')}</td>
                    <td className="px-2 py-2 border text-right font-bold text-green-600">
                      Rp {k.totalPendapatan.toLocaleString('id-ID')}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>

      {/* Riwayat Presensi */}
      <div className="bg-white shadow rounded-lg p-6">
        <h2 className="text-lg font-semibold mb-4">Riwayat Presensi</h2>
        {Object.keys(grouped).length === 0 ? (
          <p className="text-gray-400 text-sm">Belum ada data presensi.</p>
        ) : (
          Object.keys(grouped).sort((a, b) => b.localeCompare(a)).map((tgl) => {
            const items = grouped[tgl]
            const hadir = items.filter((p) =>
              ['Hadir: Shift Pagi', 'Hadir: Shift Siang'].includes(p.status)
            ).length
            const total = items.length
            const sedangEdit = editTanggal === tgl
            return (
              <div key={tgl} className="mb-4">
                <div className="flex justify-between items-center mb-2">
                  <p className="text-sm font-semibold text-gray-600">
                    {formatTanggal(tgl)}
                  </p>
                  <div className="flex items-center gap-3">
                    <p className="text-sm text-gray-500">
                      Hadir: <span className="font-bold text-green-600">{hadir}</span>/{total}
                    </p>
                    <button
                      onClick={() => setEditTanggal(sedangEdit ? null : tgl)}
                      className={`text-xs px-3 py-1 rounded border font-medium ${
                        sedangEdit
                          ? 'bg-yellow-100 text-yellow-700 border-yellow-300'
                          : 'bg-white text-blue-500 border-blue-200 hover:border-blue-400'
                      }`}>
                      {sedangEdit ? 'Selesai Edit' : 'Edit'}
                    </button>
                  </div>
                </div>

                {sedangEdit ? (
                  // Mode edit — tampilkan baris dengan tombol status
                  <div className="flex flex-col gap-2 border border-yellow-200 rounded-lg p-3 bg-yellow-50">
                    <p className="text-xs text-yellow-700 font-medium mb-1">
                      Mode edit — klik status atau ubah keterangan, lalu klik "Selesai Edit"
                    </p>
                    {items.sort((a, b) => a.nama.localeCompare(b.nama))
                      .map((p) => <BarisPresensi key={p.id} p={p} />)}
                  </div>
                ) : (
                  // Mode normal — tampilkan badge ringkas
                  <div className="flex flex-wrap gap-2">
                    {items.sort((a, b) => a.nama.localeCompare(b.nama)).map((p) => (
                      <div key={p.id}
                        className={`text-xs px-3 py-1.5 rounded-full font-medium ${statusColor[p.status]}`}>
                        {p.namaPanggilan || p.nama}
                        {p.keterangan && ` — ${p.keterangan}`}
                      </div>
                    ))}
                  </div>
                )}
              </div>
            )
          })
        )}
      </div>
    </div>
  )
}