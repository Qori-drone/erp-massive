'use client'

import { tokoUntukIsi } from '@/lib/tokoAktif'
import { tanggalWIB, bulanWIB, jamWIB, formatTanggalID } from '@/lib/tanggal'
import { useState, useEffect } from 'react'
import { db } from '@/lib/firebase'
import {
  collection,
  onSnapshot,
  doc,
  setDoc,
  getDoc,
  updateDoc,
  query,
  orderBy
} from 'firebase/firestore'
import { catatDeltaKeuangan, kolomJenisSetoran } from '@/lib/keuanganHarian'

const formatRp = (n) => 'Rp ' + (n || 0).toLocaleString('id-ID')
const formatAngka = (nilai) => {
  if (!nilai && nilai !== 0) return ''
  return Number(nilai.toString().replace(/\D/g, '')).toLocaleString('id-ID')
}
const parseAngka = (nilai) =>
  nilai.toString().replace(/\./g, '').replace(/\D/g, '')

export default function KontrolSetoran() {
  const [tab, setTab] = useState('setoran')
  const [daftarToko, setDaftarToko] = useState([])
  const [daftarSetoran, setDaftarSetoran] = useState([])
  const [daftarModal, setDaftarModal] = useState([])
  const [filterBulan, setFilterBulan] = useState(
    bulanWIB()
  )
  const [filterToko, setFilterToko] = useState('Semua')
  const [alasanReject, setAlasanReject] = useState({})
  const [showReject, setShowReject] = useState(null)

  // Form tambah modal dari pusat
  const [formModal, setFormModal] = useState({
    kodeToko: '',
    jenis: 'Modal Susuk',
    jumlah: '',
    rekening: '',
    keterangan: '',
    tanggal: tanggalWIB(),
  })

  useEffect(() => {
    const unsubToko = onSnapshot(collection(db, 'toko'), (snap) => {
      const data = snap.docs.map((d) => ({ id: d.id, ...d.data() }))
      setDaftarToko(data)
      if (data.length > 0 && !formModal.kodeToko) {
        setFormModal((f) => ({ ...f, kodeToko: (tokoUntukIsi(data)[0] || data[0]).kode }))
      }
    })

    const unsubSetoran = onSnapshot(
      query(collection(db, 'setoran'), orderBy('tanggal', 'desc')),
      (snap) => {
        // Catatan mandiri toko (mandiri: true — Setoran/Tutup Buku MBS/Modal
        // Susuk/MBS yang dicatat sendiri oleh toko) tidak lagi melalui
        // persetujuan pusat, jadi tidak ditampilkan di sini.
        setDaftarSetoran(snap.docs.map((d) => ({ id: d.id, ...d.data() })).filter((s) => !s.mandiri))
      }
    )

    const unsubModal = onSnapshot(
      query(collection(db, 'modalPusat'), orderBy('tanggal', 'desc')),
      (snap) => {
        setDaftarModal(snap.docs.map((d) => ({ id: d.id, ...d.data() })))
      }
    )

    return () => { unsubToko(); unsubSetoran(); unsubModal() }
  }, [])

  // Filter setoran (hanya jenis Setoran dari toko ke pusat)
  const setoranFiltered = daftarSetoran.filter((s) => {
    const cocokToko = filterToko === 'Semua' || s.kodeToko === filterToko
    const cocokBulan = s.tanggal?.startsWith(filterBulan)
    const cocokJenis = s.jenis === 'Setoran'
    return cocokToko && cocokBulan && cocokJenis
  })

  // Filter modal dari pusat
  const modalFiltered = daftarModal.filter((m) => {
    const cocokToko = filterToko === 'Semua' || m.kodeToko === filterToko
    const cocokBulan = m.tanggal?.startsWith(filterBulan)
    return cocokToko && cocokBulan
  })

  // Statistik
  const totalSetoran = setoranFiltered.reduce((s, x) => s + (x.jumlah || 0), 0)
  const totalApproved = setoranFiltered
    .filter((s) => s.statusApproval === 'Approved')
    .reduce((s, x) => s + (x.jumlah || 0), 0)
  const totalMenunggu = setoranFiltered
    .filter((s) => !s.statusApproval || s.statusApproval === 'Menunggu')
    .length
  const totalModalDikirim = modalFiltered.reduce((s, x) => s + (x.jumlah || 0), 0)
  const totalModalDiterima = modalFiltered
    .filter((m) => m.statusTerima === 'Sudah Diterima')
    .reduce((s, x) => s + (x.jumlah || 0), 0)

  // PENTING soal keuanganHarian: setoran SUDAH dihitung masuk ke rangkuman
  // keuanganHarian sejak dibuat toko (statusApproval 'Menunggu'), BUKAN baru
  // dihitung setelah di-Approve pusat — supaya toko tidak perlu menunggu
  // approval dulu baru laporan keuangannya update. Konsekuensinya: begitu
  // pusat me-Reject sebuah setoran (ternyata salah/tidak valid), delta yang
  // sudah kadung masuk keuanganHarian WAJIB dibalik (dikurangi) di sini —
  // kalau tidak, uang yang "dianggap keluar toko" jadi menggantung permanen
  // padahal sebenarnya tidak jadi disetor. Sebaliknya kalau status Rejected
  // itu di-reset lagi ke Menunggu, deltanya harus dikembalikan (ditambah lagi).
  const approveSetoran = async (id) => {
    const s = daftarSetoran.find((x) => x.id === id)
    await updateDoc(doc(db, 'setoran', id), {
      statusApproval: 'Approved',
      tanggalApproval: tanggalWIB(),
      alasanReject: '',
    })
    // Kalau sebelumnya Rejected (deltanya sudah dibalik saat reject), begitu
    // di-approve langsung dari status Rejected, delta perlu ditambahkan lagi.
    if (s && s.statusApproval === 'Rejected' && s.kodeToko && s.tanggal) {
      catatDeltaKeuangan(s.kodeToko, s.tanggal, { [kolomJenisSetoran(s.jenis)]: s.jumlah || 0 }).catch(() => {})
    }
  }

  const rejectSetoran = async (id) => {
    const alasan = alasanReject[id] || ''
    if (!alasan) return
    const s = daftarSetoran.find((x) => x.id === id)
    await updateDoc(doc(db, 'setoran', id), {
      statusApproval: 'Rejected',
      tanggalApproval: tanggalWIB(),
      alasanReject: alasan,
    })
    // Hanya balik delta kalau sebelumnya BELUM Rejected (supaya klik reject
    // dua kali tidak dobel mengurangi).
    if (s && s.statusApproval !== 'Rejected' && s.kodeToko && s.tanggal) {
      catatDeltaKeuangan(s.kodeToko, s.tanggal, { [kolomJenisSetoran(s.jenis)]: -(s.jumlah || 0) }).catch(() => {})
    }
    setShowReject(null)
    setAlasanReject((prev) => { const n = { ...prev }; delete n[id]; return n })
  }

  const resetSetoran = async (id) => {
    const s = daftarSetoran.find((x) => x.id === id)
    await updateDoc(doc(db, 'setoran', id), {
      statusApproval: 'Menunggu',
      tanggalApproval: '',
      alasanReject: '',
    })
    // Kalau sebelumnya Rejected (deltanya sudah dibalik), reset ke Menunggu
    // berarti setorannya dianggap valid lagi — delta perlu ditambahkan lagi.
    if (s && s.statusApproval === 'Rejected' && s.kodeToko && s.tanggal) {
      catatDeltaKeuangan(s.kodeToko, s.tanggal, { [kolomJenisSetoran(s.jenis)]: s.jumlah || 0 }).catch(() => {})
    }
  }

  // Skema ID dokumen custom (sama dengan skema Setoran di halaman Setoran &
  // Modal): jenisTanpaSpasi-kodeToko-tanggal-nominal, mis.
  // "ModalSusuk-BTM-2026-07-15-75000" — supaya tidak perlu direvisi manual
  // lagi lewat Firestore console tiap kali ada modal baru dari pusat.
  const slugJenis = (s) => (s || '').replace(/\s+/g, '')
  const buatIdModal = (jenis, kodeToko, tanggal, jumlah) =>
    `${slugJenis(jenis)}-${kodeToko}-${tanggal}-${jumlah}`

  const tambahModal = async () => {
    if (!formModal.jumlah || !formModal.kodeToko) return
    const jumlahAngka = Number(parseAngka(formModal.jumlah))

    // Jaga-jaga kalau ID itu ternyata sudah dipakai (mis. dua modal jenis+
    // nominal+tanggal sama persis untuk toko yang sama), tambahkan angka di
    // belakangnya supaya tidak saling menimpa.
    let idDokumen = buatIdModal(formModal.jenis, formModal.kodeToko, formModal.tanggal, jumlahAngka)
    let salt = 1
    while ((await getDoc(doc(db, 'modalPusat', idDokumen))).exists()) {
      salt++
      idDokumen = `${buatIdModal(formModal.jenis, formModal.kodeToko, formModal.tanggal, jumlahAngka)}-${salt}`
    }

    await setDoc(doc(db, 'modalPusat', idDokumen), {
      kodeToko: formModal.kodeToko,
      jenis: formModal.jenis,
      jumlah: jumlahAngka,
      rekening: formModal.rekening,
      keterangan: formModal.keterangan,
      tanggal: formModal.tanggal,
      jam: jamWIB(),
      statusTerima: 'Belum Dikonfirmasi',
      tanggalKonfirmasi: '',
    })
    setFormModal((f) => ({ ...f, jumlah: '', rekening: '', keterangan: '' }))
  }

  const statusApprovalColor = {
    'Approved': 'bg-green-100 text-green-700',
    'Rejected': 'bg-red-100 text-red-700',
    'Menunggu': 'bg-yellow-100 text-yellow-700',
  }

  const statusTerimaColor = {
    'Sudah Diterima': 'bg-green-100 text-green-700',
    'Belum Dikonfirmasi': 'bg-yellow-100 text-yellow-700',
  }

  const formatTanggal = (str) => formatTanggalID(str, {
      weekday: 'short', day: 'numeric', month: 'short', year: 'numeric'
  })

  const tabStyle = (t) => tab === t
    ? 'bg-blue-600 text-white px-4 py-2 rounded text-sm font-medium'
    : 'bg-white border text-gray-600 px-4 py-2 rounded text-sm hover:border-blue-400'

  return (
    <div className="p-8 max-w-5xl mx-auto">
      <h1 className="text-2xl font-bold mb-2">Kontrol Setoran & Modal</h1>
      <p className="text-sm text-gray-500 mb-6">
        Verifikasi setoran dari toko dan pencatatan pemberian modal dari pusat
      </p>

      {/* Statistik */}
      <div className="grid grid-cols-2 gap-4 mb-6">
        <div className="bg-white shadow rounded-lg p-4">
          <p className="text-xs text-gray-400 uppercase font-semibold mb-3">Setoran Toko → Pusat</p>
          <div className="flex flex-col gap-1 text-sm">
            <div className="flex justify-between">
              <span className="text-gray-500">Total Dicatat Toko</span>
              <span className="font-bold">{formatRp(totalSetoran)}</span>
            </div>
            <div className="flex justify-between">
              <span className="text-gray-500">Sudah Diapprove</span>
              <span className="font-bold text-green-600">{formatRp(totalApproved)}</span>
            </div>
            <div className="flex justify-between">
              <span className="text-gray-500">Menunggu Konfirmasi</span>
              <span className={`font-bold ${totalMenunggu > 0 ? 'text-yellow-600' : 'text-gray-400'}`}>
                {totalMenunggu} transaksi
              </span>
            </div>
          </div>
        </div>
        <div className="bg-white shadow rounded-lg p-4">
          <p className="text-xs text-gray-400 uppercase font-semibold mb-3">Modal Pusat → Toko</p>
          <div className="flex flex-col gap-1 text-sm">
            <div className="flex justify-between">
              <span className="text-gray-500">Total Dikirim</span>
              <span className="font-bold text-blue-600">{formatRp(totalModalDikirim)}</span>
            </div>
            <div className="flex justify-between">
              <span className="text-gray-500">Sudah Dikonfirmasi Toko</span>
              <span className="font-bold text-green-600">{formatRp(totalModalDiterima)}</span>
            </div>
            <div className="flex justify-between">
              <span className="text-gray-500">Belum Dikonfirmasi</span>
              <span className={`font-bold ${totalModalDikirim - totalModalDiterima > 0 ? 'text-yellow-600' : 'text-gray-400'}`}>
                {formatRp(totalModalDikirim - totalModalDiterima)}
              </span>
            </div>
          </div>
        </div>
      </div>

      {/* Tab */}
      <div className="flex gap-2 mb-4">
        <button className={tabStyle('setoran')} onClick={() => setTab('setoran')}>
          Setoran dari Toko
          {totalMenunggu > 0 && (
            <span className="ml-2 bg-yellow-500 text-white text-xs px-2 py-0.5 rounded-full">
              {totalMenunggu}
            </span>
          )}
        </button>
        <button className={tabStyle('modal')} onClick={() => setTab('modal')}>
          Modal dari Pusat
        </button>
      </div>

      {/* Filter */}
      <div className="flex gap-3 mb-4 flex-wrap">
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
          <label className="text-sm text-gray-500 mb-1 block">Bulan</label>
          <input type="month" value={filterBulan}
            onChange={(e) => setFilterBulan(e.target.value)}
            className="border rounded px-3 py-2 text-sm" />
        </div>
      </div>

      {/* TAB: Setoran dari Toko */}
      {tab === 'setoran' && (
        <>
          {/* Alur kerja */}
          <div className="bg-blue-50 border border-blue-200 rounded-lg p-3 mb-4 text-sm text-blue-800">
            <p className="font-semibold mb-1">Alur:</p>
            <div className="flex items-center gap-2 flex-wrap text-xs">
              <span className="bg-white border rounded px-2 py-1">1. Toko catat setoran di halaman Setoran</span>
              <span>→</span>
              <span className="bg-white border rounded px-2 py-1">2. Muncul di sini</span>
              <span>→</span>
              <span className="bg-white border rounded px-2 py-1">3. Pusat cocokkan dengan bukti transfer</span>
              <span>→</span>
              <span className="bg-white border rounded px-2 py-1">4. Approve / Reject</span>
            </div>
          </div>

          {setoranFiltered.length === 0 ? (
            <div className="bg-white shadow rounded-lg p-8 text-center text-gray-400">
              Belum ada catatan setoran di periode ini.
            </div>
          ) : (
            <div className="flex flex-col gap-3">
              {setoranFiltered.map((s) => {
                const status = s.statusApproval || 'Menunggu'
                return (
                  <div key={s.id} className={`bg-white shadow rounded-lg p-5 border-l-4 ${
                    status === 'Approved' ? 'border-green-400' :
                    status === 'Rejected' ? 'border-red-400' :
                    'border-yellow-400'
                  }`}>
                    <div className="flex justify-between items-start mb-3">
                      <div>
                        <div className="flex items-center gap-2 mb-1">
                          <span className="font-bold text-sm">{s.kodeToko}</span>
                          <span className={`text-xs px-2 py-0.5 rounded-full font-medium ${statusApprovalColor[status]}`}>
                            {status}
                          </span>
                        </div>
                        <p className="text-xs text-gray-500">
                          {formatTanggal(s.tanggal)} • {s.jam}
                        </p>
                        {s.rekening && (
                          <p className="text-xs text-gray-500">Rekening: {s.rekening}</p>
                        )}
                        {s.keterangan && (
                          <p className="text-xs text-gray-500">Ket: {s.keterangan}</p>
                        )}
                        {status === 'Rejected' && s.alasanReject && (
                          <p className="text-xs text-red-500 mt-1">Alasan: {s.alasanReject}</p>
                        )}
                        {s.tanggalApproval && (
                          <p className="text-xs text-gray-400 mt-1">
                            Dikonfirmasi: {s.tanggalApproval}
                          </p>
                        )}
                      </div>
                      <div className="text-right">
                        <p className="font-bold text-lg text-green-600">{formatRp(s.jumlah)}</p>
                        <p className="text-xs text-gray-400">Setoran</p>
                      </div>
                    </div>

                    {/* Aksi */}
                    {status === 'Menunggu' && (
                      <div className="flex flex-col gap-2 border-t pt-3">
                        <div className="flex gap-2">
                          <button onClick={() => approveSetoran(s.id)}
                            className="flex-1 bg-green-500 text-white rounded px-4 py-2 text-sm hover:bg-green-600 font-medium">
                            Approve — Uang Diterima
                          </button>
                          <button onClick={() => setShowReject(showReject === s.id ? null : s.id)}
                            className="flex-1 bg-red-500 text-white rounded px-4 py-2 text-sm hover:bg-red-600 font-medium">
                            Reject — Ada Masalah
                          </button>
                        </div>
                        {showReject === s.id && (
                          <div className="flex gap-2">
                            <input type="text"
                              placeholder="Alasan reject (wajib diisi)"
                              value={alasanReject[s.id] || ''}
                              onChange={(e) => setAlasanReject((prev) => ({
                                ...prev, [s.id]: e.target.value
                              }))}
                              className="flex-1 border rounded px-3 py-2 text-sm" />
                            <button
                              onClick={() => rejectSetoran(s.id)}
                              disabled={!alasanReject[s.id]}
                              className="bg-red-600 text-white rounded px-4 py-2 text-sm hover:bg-red-700 disabled:opacity-50">
                              Konfirmasi
                            </button>
                          </div>
                        )}
                      </div>
                    )}

                    {status !== 'Menunggu' && (
                      <div className="border-t pt-2 mt-2">
                        <button onClick={() => resetSetoran(s.id)}
                          className="text-xs text-gray-400 hover:text-gray-600">
                          Reset ke Menunggu
                        </button>
                      </div>
                    )}
                  </div>
                )
              })}

              {/* Total */}
              <div className="bg-gray-50 rounded-lg p-4 flex justify-between items-center text-sm">
                <span className="font-semibold text-gray-600">Total Setoran Bulan Ini</span>
                <div className="text-right">
                  <p className="font-bold text-lg">{formatRp(totalSetoran)}</p>
                  <p className="text-xs text-green-600">Approved: {formatRp(totalApproved)}</p>
                </div>
              </div>
            </div>
          )}
        </>
      )}

      {/* TAB: Modal dari Pusat */}
      {tab === 'modal' && (
        <>
          {/* Form tambah modal */}
          <div className="bg-white shadow rounded-lg p-6 mb-6">
            <h2 className="text-lg font-semibold mb-4">Catat Pemberian Modal dari Pusat</h2>
            <div className="grid grid-cols-2 gap-3">
              <div>
                <label className="text-sm text-gray-500 mb-1 block">Toko Tujuan</label>
                <select value={formModal.kodeToko}
                  onChange={(e) => setFormModal((f) => ({ ...f, kodeToko: e.target.value }))}
                  className="border rounded px-3 py-2 w-full">
                  {tokoUntukIsi(daftarToko).map((t) => (
                    <option key={t.id} value={t.kode}>{t.kode} — {t.nama}</option>
                  ))}
                </select>
              </div>
              <div>
                <label className="text-sm text-gray-500 mb-1 block">Jenis Modal</label>
                <select value={formModal.jenis}
                  onChange={(e) => setFormModal((f) => ({ ...f, jenis: e.target.value }))}
                  className="border rounded px-3 py-2 w-full">
                  <option value="Modal Susuk">Modal Susuk</option>
                  <option value="MBS">MBS (Modal Belanja Sparepart)</option>
                </select>
              </div>
              <div>
                <label className="text-sm text-gray-500 mb-1 block">Tanggal</label>
                <input type="date" value={formModal.tanggal}
                  onChange={(e) => setFormModal((f) => ({ ...f, tanggal: e.target.value }))}
                  className="border rounded px-3 py-2 w-full" />
              </div>
              <div>
                <label className="text-sm text-gray-500 mb-1 block">Jumlah (Rp)</label>
                <input type="text" placeholder="contoh: 500.000"
                  value={formatAngka(formModal.jumlah)}
                  onChange={(e) => setFormModal((f) => ({
                    ...f, jumlah: parseAngka(e.target.value)
                  }))}
                  className="border rounded px-3 py-2 w-full" />
              </div>
              <div>
                <label className="text-sm text-gray-500 mb-1 block">Via Rekening</label>
                <input type="text" placeholder="contoh: BRI, Cash, dll"
                  value={formModal.rekening}
                  onChange={(e) => setFormModal((f) => ({ ...f, rekening: e.target.value }))}
                  className="border rounded px-3 py-2 w-full" />
              </div>
              <div>
                <label className="text-sm text-gray-500 mb-1 block">Keterangan (opsional)</label>
                <input type="text" placeholder="keterangan tambahan"
                  value={formModal.keterangan}
                  onChange={(e) => setFormModal((f) => ({ ...f, keterangan: e.target.value }))}
                  className="border rounded px-3 py-2 w-full" />
              </div>
            </div>
            <button onClick={tambahModal}
              className="mt-4 bg-blue-600 text-white rounded px-4 py-2 hover:bg-blue-700 w-full">
              Simpan Pemberian Modal
            </button>
          </div>

          {/* Alur */}
          <div className="bg-blue-50 border border-blue-200 rounded-lg p-3 mb-4 text-sm text-blue-800">
            <p className="font-semibold mb-1">Alur:</p>
            <div className="flex items-center gap-2 flex-wrap text-xs">
              <span className="bg-white border rounded px-2 py-1">1. Pusat catat di sini</span>
              <span>→</span>
              <span className="bg-white border rounded px-2 py-1">2. Toko menerima modal</span>
              <span>→</span>
              <span className="bg-white border rounded px-2 py-1">3. Toko konfirmasi di halaman Setoran</span>
              <span>→</span>
              <span className="bg-white border rounded px-2 py-1">4. Status berubah "Sudah Diterima"</span>
            </div>
          </div>

          {/* Daftar modal */}
          {modalFiltered.length === 0 ? (
            <div className="bg-white shadow rounded-lg p-8 text-center text-gray-400">
              Belum ada catatan pemberian modal di periode ini.
            </div>
          ) : (
            <div className="flex flex-col gap-3">
              {modalFiltered.map((m) => (
                <div key={m.id} className={`bg-white shadow rounded-lg p-5 border-l-4 ${
                  m.statusTerima === 'Sudah Diterima' ? 'border-green-400' : 'border-yellow-400'
                }`}>
                  <div className="flex justify-between items-start">
                    <div>
                      <div className="flex items-center gap-2 mb-1">
                        <span className="font-bold text-sm">{m.kodeToko}</span>
                        <span className={`text-xs px-2 py-0.5 rounded-full font-medium ${
                          statusTerimaColor[m.statusTerima] || 'bg-yellow-100 text-yellow-700'
                        }`}>
                          {m.statusTerima || 'Belum Dikonfirmasi'}
                        </span>
                        <span className="text-xs bg-blue-100 text-blue-700 px-2 py-0.5 rounded-full font-medium">
                          {m.jenis}
                        </span>
                      </div>
                      <p className="text-xs text-gray-500">{formatTanggal(m.tanggal)} • {m.jam}</p>
                      {m.rekening && <p className="text-xs text-gray-500">Via: {m.rekening}</p>}
                      {m.keterangan && <p className="text-xs text-gray-500">Ket: {m.keterangan}</p>}
                      {m.tanggalKonfirmasi && (
                        <p className="text-xs text-green-600 mt-1">
                          Dikonfirmasi toko: {m.tanggalKonfirmasi}
                        </p>
                      )}
                    </div>
                    <div className="text-right">
                      <p className="font-bold text-lg text-blue-600">{formatRp(m.jumlah)}</p>
                    </div>
                  </div>
                </div>
              ))}

              {/* Total */}
              <div className="bg-gray-50 rounded-lg p-4 flex justify-between items-center text-sm">
                <span className="font-semibold text-gray-600">Total Modal Dikirim</span>
                <div className="text-right">
                  <p className="font-bold text-lg text-blue-600">{formatRp(totalModalDikirim)}</p>
                  <p className="text-xs text-green-600">Dikonfirmasi: {formatRp(totalModalDiterima)}</p>
                  <p className="text-xs text-yellow-600">
                    Belum: {formatRp(totalModalDikirim - totalModalDiterima)}
                  </p>
                </div>
              </div>
            </div>
          )}
        </>
      )}
    </div>
  )
}