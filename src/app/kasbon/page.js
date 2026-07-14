'use client'

import { useState, useEffect } from 'react'
import { db } from '@/lib/firebase'
import { useAuth } from '@/lib/auth'
import {
  collection,
  addDoc,
  onSnapshot,
  doc,
  updateDoc,
  deleteDoc,
  query,
  orderBy
} from 'firebase/firestore'

const formatRp = (n) => 'Rp ' + (n || 0).toLocaleString('id-ID')

const formatAngka = (nilai) => {
  if (!nilai) return ''
  return Number(nilai.toString().replace(/\D/g, '')).toLocaleString('id-ID')
}

const parseAngka = (nilai) =>
  nilai.toString().replace(/\./g, '').replace(/\D/g, '')

export default function Kasbon() {
  const { user } = useAuth()
  const isFinance = user?.role === 'owner'
  const [daftarKaryawan, setDaftarKaryawan] = useState([])
  const [daftarKasbon, setDaftarKasbon] = useState([])
  const [daftarGajiMenunggu, setDaftarGajiMenunggu] = useState([])
  const [daftarRekening, setDaftarRekening] = useState([])
  const [rekeningApprove, setRekeningApprove] = useState({})
  const [form, setForm] = useState({
    idKaryawan: '',
    nama: '',
    jumlah: '',
    keterangan: '',
    tanggal: new Date().toISOString().slice(0, 10),
  })
  const [filterKaryawan, setFilterKaryawan] = useState('Semua')
  const [filterStatus, setFilterStatus] = useState('Belum Dipotong')
  const [filterBulan, setFilterBulan] = useState(
    new Date().toISOString().slice(0, 7)
  )

  useEffect(() => {
    const unsubKaryawan = onSnapshot(collection(db, 'karyawan'), (snap) => {
      const data = snap.docs
        .map((d) => ({ id: d.id, ...d.data() }))
        .filter((k) => k.statusAktif && k.role !== 'owner')
        .sort((a, b) => (a.nama || '').localeCompare(b.nama || ''))
      setDaftarKaryawan(data)
      if (data.length > 0 && !form.idKaryawan) {
        setForm((f) => ({
          ...f,
          idKaryawan: data[0].id,
          nama: data[0].nama,
        }))
      }
    })

    const unsubKasbon = onSnapshot(
      query(collection(db, 'kasbon'), orderBy('tanggal', 'desc')),
      (snap) => {
        setDaftarKasbon(snap.docs.map((d) => ({ id: d.id, ...d.data() })))
      }
    )

    // Pengajuan gaji dari halaman Penentuan Gaji yang masih menunggu approval
    // Finance — begitu di-approve di sini, baru dicatat sebagai mutasi keluar
    // di Kas Pusat (uang pusat tidak berubah sebelum ini).
    const unsubGaji = onSnapshot(
      query(collection(db, 'penggajian'), orderBy('bulan', 'desc')),
      (snap) => {
        setDaftarGajiMenunggu(
          snap.docs
            .map((d) => ({ id: d.id, ...d.data() }))
            .filter((g) => g.status === 'Menunggu Approval')
        )
      }
    )

    const unsubRekening = onSnapshot(collection(db, 'rekeningKasPusat'), (snap) => {
      setDaftarRekening(
        snap.docs
          .map((d) => ({ id: d.id, ...d.data() }))
          .filter((r) => r.pemegang === 'finance')
      )
    })

    return () => { unsubKaryawan(); unsubKasbon(); unsubGaji(); unsubRekening() }
  }, [])

  // HANYA Finance (role owner) yang bisa approve — begitu di-approve, baru
  // dicatat sebagai mutasi keluar di Kas Pusat (rekening dipilih Finance).
  const approveGaji = async (g) => {
    const rekeningId = rekeningApprove[g.id]
    if (!rekeningId) { alert('Pilih rekening pembayaran dulu.'); return }
    const rek = daftarRekening.find((r) => r.id === rekeningId)
    if (!rek) return
    if (!window.confirm(`Approve gaji ${g.nama} (${formatRp(g.gajiBersih)}) dibayar dari ${rek.nama}?`)) return

    await addDoc(collection(db, 'mutasiKasPusat'), {
      rekeningId: rek.id,
      rekeningNama: rek.nama,
      pemegang: rek.pemegang,
      arah: 'keluar',
      kategori: 'Penggajian',
      jumlah: g.gajiBersih,
      keterangan: `Gaji ${g.nama} — ${g.bulan}`,
      tanggal: new Date().toISOString().slice(0, 10),
      jam: new Date().toLocaleTimeString('id-ID', { hour: '2-digit', minute: '2-digit' }),
    })
    await updateDoc(doc(db, 'penggajian', g.id), {
      status: 'Sudah Dibayar',
      rekeningPembayaran: rek.nama,
      tanggalApproval: new Date().toISOString().slice(0, 10),
    })
  }

  const handleKaryawanChange = (id) => {
    const k = daftarKaryawan.find((k) => k.id === id)
    setForm((f) => ({ ...f, idKaryawan: id, nama: k?.nama || '' }))
  }

  const tambahKasbon = async () => {
    if (!form.jumlah || !form.idKaryawan) return
    await addDoc(collection(db, 'kasbon'), {
      idKaryawan: form.idKaryawan,
      nama: form.nama,
      jumlah: Number(parseAngka(form.jumlah)),
      keterangan: form.keterangan,
      tanggal: form.tanggal,
      status: 'Belum Dipotong',
    })
    setForm((f) => ({ ...f, jumlah: '', keterangan: '' }))
  }

  const hapusKasbon = async (id) => {
    await deleteDoc(doc(db, 'kasbon', id))
  }

  const filtered = daftarKasbon.filter((k) => {
    const cocokKaryawan = filterKaryawan === 'Semua' || k.idKaryawan === filterKaryawan
    const cocokStatus = filterStatus === 'Semua' || k.status === filterStatus
    const cocokBulan = filterBulan === 'Semua' || k.tanggal?.startsWith(filterBulan)
    return cocokKaryawan && cocokStatus && cocokBulan
  })

  const totalFiltered = filtered.reduce((s, k) => s + (k.jumlah || 0), 0)

  // Ringkasan per karyawan (belum dipotong)
  const ringkasanKaryawan = daftarKaryawan.map((k) => {
    const kasbonK = daftarKasbon.filter(
      (kb) => kb.idKaryawan === k.id && kb.status === 'Belum Dipotong'
    )
    return {
      ...k,
      totalKasbon: kasbonK.reduce((s, kb) => s + (kb.jumlah || 0), 0),
      jumlahTransaksi: kasbonK.length,
    }
  }).filter((k) => k.totalKasbon > 0)

  const formatTanggal = (str) => {
    if (!str) return ''
    const d = new Date(str)
    return d.toLocaleDateString('id-ID', {
      day: 'numeric', month: 'long', year: 'numeric'
    })
  }

  return (
    <div className="p-8 max-w-4xl mx-auto">
      <h1 className="text-2xl font-bold mb-6">Kasbon & Gaji</h1>

      {/* Approval Penentuan Gaji dari SDM */}
      {daftarGajiMenunggu.length > 0 && (
        <div className="bg-yellow-50 border border-yellow-200 rounded-lg p-4 mb-6">
          <p className="text-sm font-semibold text-yellow-700 mb-3">
            Pengajuan Gaji Menunggu Approval
          </p>
          <div className="flex flex-col gap-2">
            {daftarGajiMenunggu.map((g) => (
              <div key={g.id} className="bg-white rounded px-3 py-2 text-sm border border-yellow-100 flex items-center justify-between flex-wrap gap-2">
                <div>
                  <p className="font-medium">{g.nama} <span className="text-gray-400 font-normal">— {g.bulan}</span></p>
                  <p className="text-green-600 font-bold">{formatRp(g.gajiBersih)}</p>
                </div>
                {isFinance ? (
                  <div className="flex items-center gap-2">
                    <select value={rekeningApprove[g.id] || ''}
                      onChange={(e) => setRekeningApprove((r) => ({ ...r, [g.id]: e.target.value }))}
                      className="border rounded px-2 py-1.5 text-xs">
                      <option value="">Rekening</option>
                      {daftarRekening.map((r) => (
                        <option key={r.id} value={r.id}>{r.nama}</option>
                      ))}
                    </select>
                    <button onClick={() => approveGaji(g)}
                      className="bg-blue-600 text-white px-3 py-1.5 rounded text-xs font-medium hover:bg-blue-700">
                      Approve
                    </button>
                  </div>
                ) : (
                  <span className="text-yellow-600 text-xs font-medium">Menunggu Finance</span>
                )}
              </div>
            ))}
          </div>
        </div>
      )}

      {/* Ringkasan kasbon outstanding */}
      {ringkasanKaryawan.length > 0 && (
        <div className="bg-red-50 border border-red-200 rounded-lg p-4 mb-6">
          <p className="text-sm font-semibold text-red-700 mb-3">
            Kasbon Belum Dipotong
          </p>
          <div className="flex flex-wrap gap-3">
            {ringkasanKaryawan.map((k) => (
              <div key={k.id} className="bg-white rounded px-3 py-2 text-sm border border-red-100">
                <p className="font-medium">{k.namaPanggilan || k.nama}</p>
                <p className="text-red-600 font-bold">{formatRp(k.totalKasbon)}</p>
                <p className="text-xs text-gray-400">{k.jumlahTransaksi}x transaksi</p>
              </div>
            ))}
          </div>
        </div>
      )}

      {/* Form Tambah */}
      <div className="bg-white shadow rounded-lg p-6 mb-6">
        <h2 className="text-lg font-semibold mb-4">Catat Kasbon Baru</h2>
        <div className="grid grid-cols-2 gap-3">
          <div>
            <label className="text-sm text-gray-500 mb-1 block">Karyawan</label>
            <select
              value={form.idKaryawan}
              onChange={(e) => handleKaryawanChange(e.target.value)}
              className="border rounded px-3 py-2 w-full">
              {daftarKaryawan.map((k) => (
                <option key={k.id} value={k.id}>
                  {k.namaPanggilan || k.nama} ({k.jabatan})
                </option>
              ))}
            </select>
          </div>
          <div>
            <label className="text-sm text-gray-500 mb-1 block">Tanggal</label>
            <input type="date" value={form.tanggal}
              onChange={(e) => setForm((f) => ({ ...f, tanggal: e.target.value }))}
              className="border rounded px-3 py-2 w-full" />
          </div>
          <div>
            <label className="text-sm text-gray-500 mb-1 block">Jumlah (Rp)</label>
            <input type="text" placeholder="contoh: 500.000"
              value={formatAngka(form.jumlah)}
              onChange={(e) => setForm((f) => ({
                ...f, jumlah: parseAngka(e.target.value)
              }))}
              className="border rounded px-3 py-2 w-full" />
          </div>
          <div>
            <label className="text-sm text-gray-500 mb-1 block">Keterangan (opsional)</label>
            <input type="text" placeholder="contoh: keperluan mendesak"
              value={form.keterangan}
              onChange={(e) => setForm((f) => ({ ...f, keterangan: e.target.value }))}
              className="border rounded px-3 py-2 w-full" />
          </div>
        </div>
        <button onClick={tambahKasbon}
          className="mt-4 bg-blue-600 text-white rounded px-4 py-2 hover:bg-blue-700 w-full">
          Simpan Kasbon
        </button>
      </div>

      {/* Filter */}
      <div className="flex gap-3 mb-4 flex-wrap items-end">
        <div>
          <label className="text-sm text-gray-500 mb-1 block">Karyawan</label>
          <select value={filterKaryawan}
            onChange={(e) => setFilterKaryawan(e.target.value)}
            className="border rounded px-3 py-2 text-sm">
            <option value="Semua">Semua Karyawan</option>
            {daftarKaryawan.map((k) => (
              <option key={k.id} value={k.id}>{k.namaPanggilan || k.nama}</option>
            ))}
          </select>
        </div>
        <div>
          <label className="text-sm text-gray-500 mb-1 block">Status</label>
          <select value={filterStatus}
            onChange={(e) => setFilterStatus(e.target.value)}
            className="border rounded px-3 py-2 text-sm">
            <option value="Semua">Semua</option>
            <option value="Belum Dipotong">Belum Dipotong</option>
            <option value="Sudah Dipotong">Sudah Dipotong</option>
          </select>
        </div>
        <div>
          <label className="text-sm text-gray-500 mb-1 block">Bulan</label>
          <select value={filterBulan}
            onChange={(e) => setFilterBulan(e.target.value)}
            className="border rounded px-3 py-2 text-sm">
            <option value="Semua">Semua Bulan</option>
            {Array.from({ length: 12 }, (_, i) => {
              const d = new Date()
              d.setMonth(d.getMonth() - i)
              const val = d.toISOString().slice(0, 7)
              return <option key={val} value={val}>{val}</option>
            })}
          </select>
        </div>
        <div className="ml-auto text-right">
          <p className="text-xs text-gray-400">Total</p>
          <p className="font-bold text-red-600">{formatRp(totalFiltered)}</p>
        </div>
      </div>

      {/* Daftar Kasbon */}
      <div className="bg-white shadow rounded-lg overflow-hidden">
        {filtered.length === 0 ? (
          <div className="p-8 text-center text-gray-400">Belum ada data kasbon.</div>
        ) : (
          <table className="w-full text-sm">
            <thead>
              <tr className="bg-gray-50 text-xs">
                <th className="text-left px-4 py-3 border-b">Tanggal</th>
                <th className="text-left px-4 py-3 border-b">Karyawan</th>
                <th className="text-right px-4 py-3 border-b">Jumlah</th>
                <th className="text-left px-4 py-3 border-b">Keterangan</th>
                <th className="text-center px-4 py-3 border-b">Status</th>
                <th className="px-4 py-3 border-b"></th>
              </tr>
            </thead>
            <tbody>
              {filtered.map((kb) => (
                <tr key={kb.id} className="hover:bg-gray-50 border-b">
                  <td className="px-4 py-3 text-gray-500">
                    {formatTanggal(kb.tanggal)}
                  </td>
                  <td className="px-4 py-3 font-medium">{kb.nama}</td>
                  <td className="px-4 py-3 text-right text-red-600 font-bold">
                    {formatRp(kb.jumlah)}
                  </td>
                  <td className="px-4 py-3 text-gray-500">{kb.keterangan || '-'}</td>
                  <td className="px-4 py-3 text-center">
                    <span className={`text-xs px-2 py-1 rounded-full font-medium ${
                      kb.status === 'Sudah Dipotong'
                        ? 'bg-green-100 text-green-700'
                        : 'bg-red-100 text-red-700'
                    }`}>
                      {kb.status}
                    </span>
                  </td>
                  <td className="px-4 py-3">
                    {kb.status === 'Belum Dipotong' && (
                      <button onClick={() => hapusKasbon(kb.id)}
                        className="text-red-400 hover:text-red-600 text-xs">
                        Hapus
                      </button>
                    )}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        )}
      </div>
    </div>
  )
}