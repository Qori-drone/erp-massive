'use client'

import { useState, useEffect } from 'react'
import { db } from '@/lib/firebase'
import { dbWarm } from '@/lib/firebase-warm'
import {
  collection,
  getDocs,
  doc,
  updateDoc,
} from 'firebase/firestore'

const formatRp = (n) => 'Rp ' + (n || 0).toLocaleString('id-ID')

export default function KontrolTF() {
  const [daftarToko, setDaftarToko] = useState([])
  const [dataPekerjaan, setDataPekerjaan] = useState([])
  const [filterBulan, setFilterBulan] = useState(
    new Date().toISOString().slice(0, 7)
  )
  const [filterToko, setFilterToko] = useState('Semua')
  const [filterStatus, setFilterStatus] = useState('Menunggu Approval')
  const [loading, setLoading] = useState(false)
  const [alasanReject, setAlasanReject] = useState({})
  const [showReject, setShowReject] = useState(null)

  useEffect(() => {
    const ambilToko = async () => {
      const snap = await getDocs(collection(db, 'toko'))
      setDaftarToko(snap.docs.map((d) => ({ id: d.id, ...d.data() })))
    }
    ambilToko()
    ambilData()
  }, [])

  // Ambil transaksi dari Hot DAN Warm — begitu garapan Selesai/Batal, datanya
  // pindah dari Hot ke Warm (lihat pindahKeWarm di halaman detail transaksi),
  // tapi TF sparepart yang belum di-approve/reject ikut pindah juga dan tetap
  // perlu muncul di sini. Kalau cuma baca Hot, item yang sudah di Warm
  // "hilang" dari Kontrol TF walau statusnya masih Menunggu Approval.
  const ambilData = async () => {
    setLoading(true)
    const [snapTrxHot, snapTrxWarm] = await Promise.all([
      getDocs(collection(db, 'transaksi')),
      getDocs(collection(dbWarm, 'transaksi')),
    ])
    const trxAll = [
      ...snapTrxHot.docs.map((d) => ({ id: d.id, sumber: 'hot', ...d.data() })),
      ...snapTrxWarm.docs.map((d) => ({ id: d.id, sumber: 'warm', ...d.data() })),
    ]

    const semuaPekerjaan = []
    await Promise.all(trxAll.map(async (trx) => {
      const dbSumber = trx.sumber === 'warm' ? dbWarm : db
      const snapPek = await getDocs(
        collection(dbSumber, 'transaksi', trx.id, 'pekerjaan')
      )
      snapPek.docs.forEach((d) => {
        const p = d.data()
        if (p.modalTF > 0) {
          semuaPekerjaan.push({
            id: d.id,
            idTransaksi: trx.id,
            sumber: trx.sumber,
            kodeService: trx.kodeService,
            kodeToko: trx.kodeToko,
            namaPelanggan: trx.namaPelanggan,
            merk: trx.merk,
            jenisUnit: trx.jenisUnit,
            tanggalMasuk: trx.tanggalMasuk,
            statusApproval: p.statusApproval || 'Menunggu Approval',
            alasanReject: p.alasanReject || '',
            ...p,
          })
        }
      })
    }))

    setDataPekerjaan(semuaPekerjaan)
    setLoading(false)
  }

  const dbUntuk = (item) => (item.sumber === 'warm' ? dbWarm : db)

  const approve = async (item) => {
    await updateDoc(
      doc(dbUntuk(item), 'transaksi', item.idTransaksi, 'pekerjaan', item.id),
      {
        statusApproval: 'Approved',
        tanggalApproval: new Date().toISOString().slice(0, 10),
        alasanReject: '',
      }
    )
    setDataPekerjaan((prev) =>
      prev.map((p) =>
        p.id === item.id && p.idTransaksi === item.idTransaksi
          ? { ...p, statusApproval: 'Approved' }
          : p
      )
    )
  }

  const reject = async (item) => {
    const alasan = alasanReject[item.id] || ''
    await updateDoc(
      doc(dbUntuk(item), 'transaksi', item.idTransaksi, 'pekerjaan', item.id),
      {
        statusApproval: 'Rejected',
        tanggalApproval: new Date().toISOString().slice(0, 10),
        alasanReject: alasan,
      }
    )
    setDataPekerjaan((prev) =>
      prev.map((p) =>
        p.id === item.id && p.idTransaksi === item.idTransaksi
          ? { ...p, statusApproval: 'Rejected', alasanReject: alasan }
          : p
      )
    )
    setShowReject(null)
    setAlasanReject((prev) => { const n = { ...prev }; delete n[item.id]; return n })
  }

  const resetApproval = async (item) => {
    await updateDoc(
      doc(dbUntuk(item), 'transaksi', item.idTransaksi, 'pekerjaan', item.id),
      {
        statusApproval: 'Menunggu Approval',
        tanggalApproval: '',
        alasanReject: '',
      }
    )
    setDataPekerjaan((prev) =>
      prev.map((p) =>
        p.id === item.id && p.idTransaksi === item.idTransaksi
          ? { ...p, statusApproval: 'Menunggu Approval', alasanReject: '' }
          : p
      )
    )
  }

  const filtered = dataPekerjaan.filter((p) => {
    const cocokToko = filterToko === 'Semua' || p.kodeToko === filterToko
    const cocokBulan = p.tanggalMasuk?.startsWith(filterBulan) ||
      p.tanggalTF?.startsWith(filterBulan)
    const cocokStatus = filterStatus === 'Semua' || p.statusApproval === filterStatus
    return cocokToko && cocokBulan && cocokStatus
  })

  const jumlahMenunggu = dataPekerjaan.filter(
    (p) => p.statusApproval === 'Menunggu Approval'
  ).length

  const totalTF = filtered.reduce((s, p) => s + (p.modalTF || 0), 0)

  const statusColor = {
    'Menunggu Approval': 'bg-yellow-100 text-yellow-700',
    'Approved': 'bg-green-100 text-green-700',
    'Rejected': 'bg-red-100 text-red-700',
  }

  return (
    <div className="p-8 max-w-5xl mx-auto">
      <div className="flex justify-between items-start mb-2">
        <h1 className="text-2xl font-bold">Kontrol TF Sparepart</h1>
        {jumlahMenunggu > 0 && (
          <span className="bg-yellow-500 text-white text-sm px-3 py-1 rounded-full font-bold">
            {jumlahMenunggu} menunggu approval
          </span>
        )}
      </div>
      <p className="text-sm text-gray-500 mb-6">
        Toko input modal TF → Pusat verifikasi dengan bukti TF → Approve atau Reject
      </p>

      {/* Cara kerja */}
      <div className="bg-blue-50 border border-blue-200 rounded-lg p-4 mb-6 text-sm text-blue-800">
        <p className="font-semibold mb-2">Alur Kerja:</p>
        <div className="flex items-center gap-2 flex-wrap">
          <span className="bg-white border rounded px-2 py-1">1. Toko input Modal TF + Tanggal TF di Detail Transaksi</span>
          <span>→</span>
          <span className="bg-white border rounded px-2 py-1">2. Muncul di sini dengan status "Menunggu Approval"</span>
          <span>→</span>
          <span className="bg-white border rounded px-2 py-1">3. Pusat cocokkan dengan bukti TF</span>
          <span>→</span>
          <span className="bg-white border rounded px-2 py-1">4. Klik Approve / Reject</span>
        </div>
      </div>

      {/* Filter */}
      <div className="flex gap-3 mb-4 flex-wrap items-end">
        <div>
          <label className="text-sm text-gray-500 mb-1 block">Toko</label>
          <select value={filterToko} onChange={(e) => setFilterToko(e.target.value)}
            className="border rounded px-3 py-2 text-sm">
            <option value="Semua">Semua Toko</option>
            {daftarToko.map((t) => (
              <option key={t.id} value={t.kode}>{t.kode} — {t.nama}</option>
            ))}
          </select>
        </div>
        <div>
          <label className="text-sm text-gray-500 mb-1 block">Status</label>
          <select value={filterStatus} onChange={(e) => setFilterStatus(e.target.value)}
            className="border rounded px-3 py-2 text-sm">
            <option value="Semua">Semua Status</option>
            <option value="Menunggu Approval">Menunggu Approval</option>
            <option value="Approved">Approved</option>
            <option value="Rejected">Rejected</option>
          </select>
        </div>
        <div>
          <label className="text-sm text-gray-500 mb-1 block">Bulan</label>
          <input type="month" value={filterBulan}
            onChange={(e) => setFilterBulan(e.target.value)}
            className="border rounded px-3 py-2 text-sm" />
        </div>
        <button onClick={ambilData}
          className="bg-gray-100 text-gray-700 rounded px-4 py-2 text-sm hover:bg-gray-200">
          Refresh Data
        </button>
        <div className="ml-auto text-right">
          <p className="text-xs text-gray-400">Total TF</p>
          <p className="font-bold text-blue-600">{formatRp(totalTF)}</p>
        </div>
      </div>

      {/* Daftar */}
      {loading ? (
        <div className="bg-white shadow rounded-lg p-8 text-center text-gray-400">
          Memuat data...
        </div>
      ) : filtered.length === 0 ? (
        <div className="bg-white shadow rounded-lg p-8 text-center text-gray-400">
          Tidak ada data TF sparepart di periode ini.
        </div>
      ) : (
        <div className="flex flex-col gap-3">
          {filtered.map((p) => (
            <div key={p.id + p.idTransaksi}
              className={`bg-white shadow rounded-lg p-5 border-l-4 ${
                p.statusApproval === 'Approved' ? 'border-green-400' :
                p.statusApproval === 'Rejected' ? 'border-red-400' :
                'border-yellow-400'
              }`}>
              <div className="flex justify-between items-start mb-3">
                <div>
                  <div className="flex items-center gap-2 mb-1">
                    <p className="font-bold">{p.kodeService}</p>
                    <span className={`text-xs px-2 py-0.5 rounded-full font-medium ${statusColor[p.statusApproval]}`}>
                      {p.statusApproval}
                    </span>
                    <span className="text-xs bg-gray-100 text-gray-500 px-2 py-0.5 rounded">
                      {p.kodeToko}
                    </span>
                  </div>
                  <p className="text-sm text-gray-600">
                    {p.namaPelanggan} — {p.merk}
                  </p>
                  <p className="text-sm text-gray-500">
                    Teknisi: {p.teknisi}
                  </p>
                </div>
                <div className="text-right">
                  <p className="font-bold text-blue-600 text-lg">{formatRp(p.modalTF)}</p>
                  <p className="text-xs text-gray-400">
                    TF: {p.tanggalTF || 'Belum diisi'}
                  </p>
                </div>
              </div>

              <div className="bg-gray-50 rounded p-3 text-sm mb-3">
                <div className="grid grid-cols-2 gap-2">
                  <div>
                    <p className="text-gray-400 text-xs">Pekerjaan</p>
                    <p className="font-medium">{p.subKategori || p.kategori}</p>
                    {p.rincian && <p className="text-xs text-gray-500">{p.rincian}</p>}
                  </div>
                  <div>
                    <p className="text-gray-400 text-xs">Kategori</p>
                    <p className="font-medium">{p.kategori}</p>
                  </div>
                  <div>
                    <p className="text-gray-400 text-xs">Tanggal Masuk Transaksi</p>
                    <p className="font-medium">{p.tanggalMasuk}</p>
                  </div>
                  <div>
                    <p className="text-gray-400 text-xs">Tanggal TF</p>
                    <p className={`font-medium ${!p.tanggalTF ? 'text-yellow-600' : ''}`}>
                      {p.tanggalTF || 'Belum diisi oleh toko'}
                    </p>
                  </div>
                </div>
              </div>

              {p.alasanReject && (
                <div className="bg-red-50 rounded p-2 text-sm text-red-600 mb-3">
                  Alasan Reject: {p.alasanReject}
                </div>
              )}

              {/* Tombol Aksi */}
              {p.statusApproval === 'Menunggu Approval' && (
                <div className="flex flex-col gap-2">
                  <div className="flex gap-2">
                    <button
                      onClick={() => approve(p)}
                      className="flex-1 bg-green-500 text-white rounded px-4 py-2 text-sm hover:bg-green-600 font-medium">
                      Approve
                    </button>
                    <button
                      onClick={() => setShowReject(showReject === p.id ? null : p.id)}
                      className="flex-1 bg-red-500 text-white rounded px-4 py-2 text-sm hover:bg-red-600 font-medium">
                      Reject
                    </button>
                  </div>
                  {showReject === p.id && (
                    <div className="flex gap-2">
                      <input type="text"
                        placeholder="Alasan reject (wajib diisi)"
                        value={alasanReject[p.id] || ''}
                        onChange={(e) => setAlasanReject((prev) => ({
                          ...prev, [p.id]: e.target.value
                        }))}
                        className="flex-1 border rounded px-3 py-2 text-sm" />
                      <button
                        onClick={() => reject(p)}
                        disabled={!alasanReject[p.id]}
                        className="bg-red-600 text-white rounded px-4 py-2 text-sm hover:bg-red-700 disabled:opacity-50">
                        Konfirmasi Reject
                      </button>
                    </div>
                  )}
                </div>
              )}

              {/* Reset jika sudah approve/reject */}
              {p.statusApproval !== 'Menunggu Approval' && (
                <button
                  onClick={() => resetApproval(p)}
                  className="text-xs text-gray-400 hover:text-gray-600 mt-1">
                  Reset ke Menunggu Approval
                </button>
              )}
            </div>
          ))}
        </div>
      )}
    </div>
  )
}