'use client'

import { useState, useEffect } from 'react'
import { db } from '@/lib/firebase'
import { useAuth } from '@/lib/auth'
import {
  collection,
  addDoc,
  onSnapshot,
  query,
  orderBy,
  doc,
  deleteDoc,
  updateDoc,
  writeBatch,
} from 'firebase/firestore'

// Ambil tanggal LOKAL (bukan UTC) — supaya tidak mundur satu hari di malam/dini
// hari WIB/WITA/WIT (konvensi sama seperti halaman Kas Opname/Setoran).
const tanggalLokal = (date = new Date()) => {
  const tahun = date.getFullYear()
  const bulan = String(date.getMonth() + 1).padStart(2, '0')
  const tgl = String(date.getDate()).padStart(2, '0')
  return `${tahun}-${bulan}-${tgl}`
}

const formatRp = (n) => 'Rp ' + (n || 0).toLocaleString('id-ID')
const formatAngka = (nilai) => {
  if (!nilai && nilai !== 0) return ''
  return Number(nilai.toString().replace(/\D/g, '')).toLocaleString('id-ID')
}
const parseAngka = (nilai) => nilai.toString().replace(/\./g, '').replace(/\D/g, '')

const formatTanggal = (str) => {
  if (!str) return ''
  const d = new Date(str)
  return d.toLocaleDateString('id-ID', {
    weekday: 'long', year: 'numeric', month: 'long', day: 'numeric'
  })
}

// Struktur rekening/kas pusat di tempat kamu: Seabank (+ kas titipan yang
// sesekali dipegang Manajer Operasional untuk jaga-jaga pembayaran cash)
// dipegang bagian OPERASIONAL, sisanya (rekening bank lain + e-wallet + cash
// pusat) dipegang FINANCE. "Operasional" di sini dipetakan ke role login
// 'manajemen', "Finance" dipetakan ke role login 'owner' (disamakan dulu).
//
// PENTING soal "Kas Titipan Operasional": begitu uang ini dititipkan Finance
// ke Operasional untuk dibelanjakan, uangnya dianggap SUDAH DI LUAR KEWENANGAN
// FINANCE — jadi TIDAK ikut dihitung ke "Total Kas Pusat Keseluruhan" milik
// Finance (masukTotalFinance: false). Operasional yang bertanggung jawab
// mencocokkannya sendiri lewat "Kas Opname Titipan" di bawah: Seharusnya
// (uang diberi pusat − biaya yang sudah diinput) harus sama dengan uang fisik
// yang benar-benar dibawa sekarang.
const REKENING_DEFAULT = [
  { nama: 'Seabank', pemegang: 'operasional', tipe: 'Bank', masukTotalFinance: true },
  { nama: 'Kas Titipan Operasional', pemegang: 'operasional', tipe: 'Cash', masukTotalFinance: false },
  { nama: 'BRI', pemegang: 'finance', tipe: 'Bank', masukTotalFinance: true },
  { nama: 'BCA', pemegang: 'finance', tipe: 'Bank', masukTotalFinance: true },
  { nama: 'Bank Jago', pemegang: 'finance', tipe: 'Bank', masukTotalFinance: true },
  { nama: 'Dana', pemegang: 'finance', tipe: 'E-Wallet', masukTotalFinance: true },
  { nama: 'ShopeePay', pemegang: 'finance', tipe: 'E-Wallet', masukTotalFinance: true },
  { nama: 'Cash Pusat', pemegang: 'finance', tipe: 'Cash', masukTotalFinance: true },
]

const KATEGORI = {
  operasional: {
    masuk: ['Titipan dari Finance', 'Setoran/Transfer Masuk', 'Lain-lain'],
    keluar: ['Biaya Operasional', 'Modal TF', 'Lain-lain'],
  },
  finance: {
    masuk: ['Modal dari Owner', 'Modal dari Investor', 'Pinjaman', 'Setoran Toko', 'Lain-lain'],
    keluar: ['Penggajian', 'Kasbon', 'Titip ke Operasional', 'Modal ke Toko', 'Lain-lain'],
  },
}

const formKosong = {
  rekeningId: '',
  arah: 'masuk',
  kategori: '',
  jumlah: '',
  keterangan: '',
  tanggal: tanggalLokal(),
}

export default function KasPusat() {
  const { user } = useAuth()
  // Finance disamakan dengan role 'owner', Operasional masuk ke role 'manajemen'.
  const grupAkses = user?.role === 'manajemen' ? 'operasional' : user?.role === 'owner' ? 'finance' : null

  const [daftarRekening, setDaftarRekening] = useState([])
  const [daftarMutasi, setDaftarMutasi] = useState([])
  const [form, setForm] = useState(formKosong)
  const [editingId, setEditingId] = useState(null)
  const [filterBulan, setFilterBulan] = useState('')
  const [filterRekening, setFilterRekening] = useState('Semua')
  const [daftarOpnameTitipan, setDaftarOpnameTitipan] = useState([])
  const [fisikTitipan, setFisikTitipan] = useState('')

  useEffect(() => {
    const unsubRekening = onSnapshot(collection(db, 'rekeningKasPusat'), (snap) => {
      setDaftarRekening(snap.docs.map((d) => ({ id: d.id, ...d.data() })))
    })
    const unsubMutasi = onSnapshot(
      query(collection(db, 'mutasiKasPusat'), orderBy('tanggal', 'desc')),
      (snap) => setDaftarMutasi(snap.docs.map((d) => ({ id: d.id, ...d.data() })))
    )
    const unsubOpnameTitipan = onSnapshot(
      query(collection(db, 'kasOpnameTitipan'), orderBy('tanggal', 'desc')),
      (snap) => setDaftarOpnameTitipan(snap.docs.map((d) => ({ id: d.id, ...d.data() })))
    )
    return () => { unsubRekening(); unsubMutasi(); unsubOpnameTitipan() }
  }, [])

  // Rekening yang boleh dilihat/diinput oleh grup akses yang sedang login.
  // Operasional HANYA lihat rekening miliknya sendiri (Seabank + Kas Titipan),
  // tidak pernah melihat rekening/total milik Finance.
  const rekeningTerlihat = grupAkses === 'finance'
    ? daftarRekening
    : daftarRekening.filter((r) => r.pemegang === 'operasional')

  const saldoRekening = (rekeningId) => {
    const rek = daftarRekening.find((r) => r.id === rekeningId)
    const saldoAwal = rek?.saldoAwal || 0
    return daftarMutasi
      .filter((m) => m.rekeningId === rekeningId)
      .reduce((s, m) => s + (m.arah === 'masuk' ? m.jumlah : -m.jumlah), 0) + saldoAwal
  }

  // Total keseluruhan Kas Pusat — HANYA dihitung & ditampilkan untuk grup
  // Finance (Operasional tidak pernah menerima angka ini sama sekali, bukan
  // cuma disembunyikan di UI). Rekening dengan masukTotalFinance: false (Kas
  // Titipan Operasional) sengaja TIDAK ikut dijumlah karena uang itu sudah
  // dianggap di luar kewenangan/tanggung jawab Finance begitu dititipkan.
  const totalKasPusatKeseluruhan = grupAkses === 'finance'
    ? daftarRekening
        .filter((r) => r.masukTotalFinance !== false)
        .reduce((s, r) => s + saldoRekening(r.id), 0)
    : null

  const rekeningTitipan = daftarRekening.find((r) => r.nama === 'Kas Titipan Operasional')

  const importRekeningDefault = async () => {
    const batch = writeBatch(db)
    let jumlahBaru = 0
    REKENING_DEFAULT.forEach((r) => {
      const sudahAda = daftarRekening.some(
        (existing) => existing.nama.toLowerCase().trim() === r.nama.toLowerCase().trim()
      )
      if (!sudahAda) {
        const ref = doc(collection(db, 'rekeningKasPusat'))
        batch.set(ref, { ...r, saldoAwal: 0 })
        jumlahBaru++
      }
    })
    await batch.commit()
    alert(`Import selesai. ${jumlahBaru} rekening baru ditambahkan, duplikat dilewati.`)
  }

  const kategoriUntuk = (rekeningId, arah) => {
    const rek = daftarRekening.find((r) => r.id === rekeningId)
    if (!rek) return []
    return KATEGORI[rek.pemegang]?.[arah] || []
  }

  const simpanMutasi = async () => {
    if (!form.rekeningId || !form.jumlah) return
    const rek = daftarRekening.find((r) => r.id === form.rekeningId)
    if (!rek) return
    const payload = {
      rekeningId: form.rekeningId,
      rekeningNama: rek.nama,
      pemegang: rek.pemegang,
      arah: form.arah,
      kategori: form.kategori,
      jumlah: Number(parseAngka(form.jumlah)),
      keterangan: form.keterangan,
      tanggal: form.tanggal,
    }
    if (editingId) {
      await updateDoc(doc(db, 'mutasiKasPusat', editingId), payload)
      setEditingId(null)
    } else {
      await addDoc(collection(db, 'mutasiKasPusat'), {
        ...payload,
        jam: new Date().toLocaleTimeString('id-ID', { hour: '2-digit', minute: '2-digit' }),
      })
    }
    setForm(formKosong)
  }

  const mulaiEdit = (m) => {
    setEditingId(m.id)
    setForm({
      rekeningId: m.rekeningId,
      arah: m.arah,
      kategori: m.kategori || '',
      jumlah: String(m.jumlah || ''),
      keterangan: m.keterangan || '',
      tanggal: m.tanggal || tanggalLokal(),
    })
  }

  const batalEdit = () => {
    setEditingId(null)
    setForm(formKosong)
  }

  const hapusMutasi = async (id) => {
    if (!window.confirm('Yakin hapus mutasi ini? Tindakan ini tidak bisa dibatalkan.')) return
    await deleteDoc(doc(db, 'mutasiKasPusat', id))
  }

  // Kas Opname Titipan: mencocokkan uang cash yang benar-benar dibawa
  // Operasional sekarang dengan "Seharusnya" (= total titipan yang diberi
  // pusat − total biaya yang sudah diinput, dari saldoRekening Kas Titipan).
  const seharusnyaTitipan = rekeningTitipan ? saldoRekening(rekeningTitipan.id) : 0
  const selisihTitipan = Number(parseAngka(fisikTitipan || '0')) - seharusnyaTitipan

  const catatOpnameTitipan = async () => {
    if (!rekeningTitipan || fisikTitipan === '') return
    const fisik = Number(parseAngka(fisikTitipan))
    await addDoc(collection(db, 'kasOpnameTitipan'), {
      rekeningId: rekeningTitipan.id,
      seharusnya: seharusnyaTitipan,
      fisik,
      selisih: fisik - seharusnyaTitipan,
      tanggal: tanggalLokal(),
      jam: new Date().toLocaleTimeString('id-ID', { hour: '2-digit', minute: '2-digit' }),
    })
    setFisikTitipan('')
  }

  const idRekeningTerlihat = new Set(rekeningTerlihat.map((r) => r.id))
  const riwayat = daftarMutasi
    .filter((m) => idRekeningTerlihat.has(m.rekeningId))
    .filter((m) => !filterBulan || (m.tanggal || '').startsWith(filterBulan))
    .filter((m) => filterRekening === 'Semua' || m.rekeningId === filterRekening)

  if (!grupAkses) {
    return (
      <div className="p-8 max-w-2xl mx-auto">
        <div className="bg-white shadow rounded-lg p-6 text-center text-gray-400 text-sm">
          Halaman ini tidak tersedia untuk akun ini.
        </div>
      </div>
    )
  }

  return (
    <div className="p-8 max-w-5xl mx-auto">
      <h1 className="text-2xl font-bold mb-2">
        {grupAkses === 'finance' ? 'Kas Pusat (Finance)' : 'Kas Operasional'}
      </h1>
      <p className="text-sm text-gray-500 mb-6">
        {grupAkses === 'finance'
          ? 'Saldo semua rekening & cash pusat, sumber modal, penggajian/kasbon, dan titipan ke Operasional'
          : 'Saldo & mutasi Seabank dan Kas Titipan Operasional yang kamu pegang'}
      </p>

      {/* Total keseluruhan — hanya untuk Finance */}
      {grupAkses === 'finance' && (
        <div className="bg-white shadow rounded-lg p-5 mb-6">
          <p className="text-xs text-gray-400 uppercase font-semibold mb-1">Total Kas Pusat Keseluruhan</p>
          <p className={`text-3xl font-bold ${totalKasPusatKeseluruhan < 0 ? 'text-red-600' : 'text-gray-800'}`}>
            {formatRp(totalKasPusatKeseluruhan)}
          </p>
          <p className="text-xs text-gray-400 mt-1">Gabungan semua rekening bank, e-wallet, cash pusat, dan kas titipan operasional</p>
        </div>
      )}

      {/* Saldo per rekening */}
      {rekeningTerlihat.length === 0 ? (
        <div className="bg-white shadow rounded-lg p-6 text-center text-gray-400 text-sm mb-6">
          Belum ada rekening tercatat.
          {grupAkses === 'finance' && (
            <button onClick={importRekeningDefault}
              className="block mx-auto mt-3 bg-blue-600 text-white px-4 py-2 rounded text-sm font-medium hover:bg-blue-700">
              Import Rekening Default
            </button>
          )}
        </div>
      ) : (
        <div className="grid grid-cols-2 md:grid-cols-4 gap-3 mb-6">
          {rekeningTerlihat.map((r) => (
            <div key={r.id} className="bg-white shadow rounded-lg p-4">
              <p className="text-xs text-gray-400">{r.tipe} · {r.pemegang === 'finance' ? 'Finance' : 'Operasional'}</p>
              <p className="font-semibold text-gray-700 mb-1">{r.nama}</p>
              <p className={`text-lg font-bold ${saldoRekening(r.id) < 0 ? 'text-red-600' : 'text-gray-800'}`}>
                {formatRp(saldoRekening(r.id))}
              </p>
            </div>
          ))}
        </div>
      )}

      {/* Kas Opname Titipan — hanya untuk Operasional, mencocokkan uang fisik
          yang dibawa sekarang dengan Seharusnya (titipan − biaya diinput) */}
      {grupAkses === 'operasional' && rekeningTitipan && (
        <div className="bg-white shadow rounded-lg p-5 mb-6">
          <p className="font-semibold mb-1">Kas Opname Titipan</p>
          <p className="text-xs text-gray-400 mb-3">
            Cocokkan: uang yang diberi pusat = biaya yang sudah diinput + uang yang dibawa sekarang
          </p>
          <div className="flex gap-3 flex-wrap items-end">
            <div>
              <p className="text-sm text-gray-500 mb-1">Seharusnya</p>
              <p className="font-bold text-gray-700 py-2">{formatRp(seharusnyaTitipan)}</p>
            </div>
            <div>
              <label className="text-sm text-gray-500 mb-1 block">Uang Fisik Dibawa Sekarang</label>
              <input type="text" inputMode="numeric" placeholder="Rp"
                value={formatAngka(fisikTitipan)}
                onChange={(e) => setFisikTitipan(parseAngka(e.target.value))}
                className="border rounded px-3 py-2 text-sm w-40" />
            </div>
            {fisikTitipan !== '' && (
              <div>
                <p className="text-sm text-gray-500 mb-1">Selisih</p>
                <p className={`font-bold py-2 ${selisihTitipan === 0 ? 'text-green-600' : selisihTitipan > 0 ? 'text-blue-600' : 'text-red-600'}`}>
                  {selisihTitipan === 0 ? 'Pas' : selisihTitipan > 0 ? `Lebih ${formatRp(selisihTitipan)}` : `Kurang ${formatRp(Math.abs(selisihTitipan))}`}
                </p>
              </div>
            )}
            <button onClick={catatOpnameTitipan} disabled={fisikTitipan === ''}
              className="bg-blue-600 text-white px-4 py-2 rounded text-sm font-medium hover:bg-blue-700 disabled:opacity-40">
              Catat Opname
            </button>
          </div>
          {daftarOpnameTitipan.length > 0 && (
            <div className="border-t mt-4 pt-3 flex flex-col gap-1.5 text-xs">
              {daftarOpnameTitipan.slice(0, 5).map((o) => (
                <div key={o.id} className="flex justify-between text-gray-500">
                  <span>{formatTanggal(o.tanggal)} {o.jam}</span>
                  <span className={o.selisih === 0 ? 'text-green-600' : o.selisih > 0 ? 'text-blue-600' : 'text-red-600'}>
                    {o.selisih === 0 ? 'Pas' : o.selisih > 0 ? `Lebih ${formatRp(o.selisih)}` : `Kurang ${formatRp(Math.abs(o.selisih))}`}
                  </span>
                </div>
              ))}
            </div>
          )}
        </div>
      )}

      {/* Kas Opname Titipan — riwayat read-only untuk Finance memantau */}
      {grupAkses === 'finance' && daftarOpnameTitipan.length > 0 && (
        <div className="bg-white shadow rounded-lg p-5 mb-6">
          <p className="font-semibold mb-3">Riwayat Kas Opname Titipan (Operasional)</p>
          <div className="flex flex-col gap-1.5 text-xs">
            {daftarOpnameTitipan.slice(0, 10).map((o) => (
              <div key={o.id} className="flex justify-between text-gray-500">
                <span>{formatTanggal(o.tanggal)} {o.jam} · Seharusnya {formatRp(o.seharusnya)} · Fisik {formatRp(o.fisik)}</span>
                <span className={o.selisih === 0 ? 'text-green-600' : o.selisih > 0 ? 'text-blue-600' : 'text-red-600'}>
                  {o.selisih === 0 ? 'Pas' : o.selisih > 0 ? `Lebih ${formatRp(o.selisih)}` : `Kurang ${formatRp(Math.abs(o.selisih))}`}
                </span>
              </div>
            ))}
          </div>
        </div>
      )}

      {/* Form tambah/edit mutasi */}
      {rekeningTerlihat.length > 0 && (
        <div className="bg-white shadow rounded-lg p-5 mb-6">
          <p className="font-semibold mb-3">{editingId ? 'Edit Mutasi' : 'Tambah Mutasi'}</p>
          <div className="flex gap-3 flex-wrap items-end">
            <div>
              <label className="text-sm text-gray-500 mb-1 block">Rekening</label>
              <select value={form.rekeningId}
                onChange={(e) => setForm((f) => ({ ...f, rekeningId: e.target.value, kategori: '' }))}
                className="border rounded px-3 py-2 text-sm">
                <option value="">Pilih rekening</option>
                {rekeningTerlihat.map((r) => (
                  <option key={r.id} value={r.id}>{r.nama}</option>
                ))}
              </select>
            </div>
            <div>
              <label className="text-sm text-gray-500 mb-1 block">Arah</label>
              <select value={form.arah}
                onChange={(e) => setForm((f) => ({ ...f, arah: e.target.value, kategori: '' }))}
                className="border rounded px-3 py-2 text-sm">
                <option value="masuk">Masuk</option>
                <option value="keluar">Keluar</option>
              </select>
            </div>
            <div>
              <label className="text-sm text-gray-500 mb-1 block">Kategori</label>
              <select value={form.kategori}
                onChange={(e) => setForm((f) => ({ ...f, kategori: e.target.value }))}
                className="border rounded px-3 py-2 text-sm" disabled={!form.rekeningId}>
                <option value="">Pilih kategori</option>
                {kategoriUntuk(form.rekeningId, form.arah).map((k) => (
                  <option key={k} value={k}>{k}</option>
                ))}
              </select>
            </div>
            <div>
              <label className="text-sm text-gray-500 mb-1 block">Jumlah</label>
              <input type="text" inputMode="numeric" placeholder="Rp"
                value={formatAngka(form.jumlah)}
                onChange={(e) => setForm((f) => ({ ...f, jumlah: parseAngka(e.target.value) }))}
                className="border rounded px-3 py-2 text-sm w-36" />
            </div>
            <div>
              <label className="text-sm text-gray-500 mb-1 block">Tanggal</label>
              <input type="date" value={form.tanggal}
                onChange={(e) => setForm((f) => ({ ...f, tanggal: e.target.value }))}
                className="border rounded px-3 py-2 text-sm" />
            </div>
            <div className="flex-1 min-w-[160px]">
              <label className="text-sm text-gray-500 mb-1 block">Keterangan</label>
              <input type="text" placeholder="opsional"
                value={form.keterangan}
                onChange={(e) => setForm((f) => ({ ...f, keterangan: e.target.value }))}
                className="border rounded px-3 py-2 text-sm w-full" />
            </div>
            <button onClick={simpanMutasi}
              className="bg-blue-600 text-white px-4 py-2 rounded text-sm font-medium hover:bg-blue-700">
              {editingId ? 'Simpan' : 'Tambah'}
            </button>
            {editingId && (
              <button onClick={batalEdit}
                className="border text-gray-500 px-4 py-2 rounded text-sm hover:border-gray-400">
                Batal
              </button>
            )}
          </div>
        </div>
      )}

      {/* Filter & riwayat */}
      <div className="flex justify-between items-center mb-3 flex-wrap gap-2">
        <p className="font-semibold">Riwayat Mutasi</p>
        <div className="flex gap-2">
          <select value={filterRekening} onChange={(e) => setFilterRekening(e.target.value)}
            className="border rounded px-3 py-1.5 text-sm">
            <option value="Semua">Semua Rekening</option>
            {rekeningTerlihat.map((r) => (
              <option key={r.id} value={r.id}>{r.nama}</option>
            ))}
          </select>
          <input type="month" value={filterBulan}
            onChange={(e) => setFilterBulan(e.target.value)}
            className="border rounded px-3 py-1.5 text-sm" />
        </div>
      </div>

      <div className="bg-white shadow rounded-lg divide-y">
        {riwayat.length === 0 ? (
          <p className="p-6 text-center text-gray-400 text-sm">Belum ada riwayat.</p>
        ) : (
          riwayat.map((m) => (
            <div key={m.id} className="p-3 flex items-center justify-between text-sm">
              <div>
                <p className="font-medium">{m.kategori} — {m.rekeningNama}</p>
                <p className="text-gray-400 text-xs">
                  {formatTanggal(m.tanggal)}{m.keterangan ? ` · ${m.keterangan}` : ''}
                </p>
              </div>
              <div className="flex items-center gap-3">
                <span className={`font-semibold ${m.arah === 'masuk' ? 'text-green-600' : 'text-red-500'}`}>
                  {m.arah === 'masuk' ? '+ ' : '- '}{formatRp(m.jumlah)}
                </span>
                <div className="flex gap-1">
                  <button onClick={() => mulaiEdit(m)}
                    className="text-blue-500 hover:text-blue-700 text-xs">✏️</button>
                  <button onClick={() => hapusMutasi(m.id)}
                    className="text-gray-300 hover:text-red-500 text-xs">✕</button>
                </div>
              </div>
            </div>
          ))
        )}
      </div>
    </div>
  )
}
