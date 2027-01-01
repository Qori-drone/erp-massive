'use client'

import { tokoUntukIsi } from '@/lib/tokoAktif'
import { tanggalWIB, tahunWIB } from '@/lib/tanggal'
import { useState, useEffect } from 'react'
import { db } from '@/lib/firebase'
import {
  collection,
  addDoc,
  onSnapshot,
  doc,
  updateDoc,
  deleteDoc,
  query,
  orderBy,
  writeBatch
} from 'firebase/firestore'

const formatRp = (n) => 'Rp ' + (n || 0).toLocaleString('id-ID')
const formatAngka = (nilai) => {
  if (!nilai) return ''
  return Number(nilai.toString().replace(/\D/g, '')).toLocaleString('id-ID')
}
const parseAngka = (nilai) =>
  nilai.toString().replace(/\./g, '').replace(/\D/g, '')

const KATEGORI_ASET = [
  { grup: 'Alat Kantor', nama: 'Asbak' },
  { grup: 'Alat Kantor', nama: 'ATK: Papan Tulis' },
  { grup: 'Alat Kantor', nama: 'ATK: Spidol & Penghapus' },
  { grup: 'Alat Kantor', nama: 'ATK: Wadah Binder' },
  { grup: 'Alat Kantor', nama: 'Box unit: HP' },
  { grup: 'Alat Kantor', nama: 'Box unit: Laptop' },
  { grup: 'Alat Kantor', nama: 'Cash Drawer' },
  { grup: 'Alat Kantor', nama: 'Hiasan Meja' },
  { grup: 'Alat Kantor', nama: 'HP: Aksesoris' },
  { grup: 'Alat Kantor', nama: 'HP: Charger & Kabelnya' },
  { grup: 'Alat Kantor', nama: 'HP: HP' },
  { grup: 'Alat Kantor', nama: 'HP: OTG' },
  { grup: 'Alat Kantor', nama: 'Komputer: HDD 2,5"' },
  { grup: 'Alat Kantor', nama: 'Komputer: Kabel LAN' },
  { grup: 'Alat Kantor', nama: 'Komputer: Komputer 1 set (tanpa Monitor)' },
  { grup: 'Alat Kantor', nama: 'Komputer: Laptop & Aksesorisnya' },
  { grup: 'Alat Kantor', nama: 'Komputer: Monitor & Kabelnya' },
  { grup: 'Alat Kantor', nama: 'Komputer: Lain-lain' },
  { grup: 'Alat Kantor', nama: 'Payung' },
  { grup: 'Alat Kantor', nama: 'Speaker' },
  { grup: 'Alat Kantor', nama: 'Wadah Solasi' },
  { grup: 'Alat Service', nama: 'Alat Cetak Kaki IC: Alas Cetak Karet' },
  { grup: 'Alat Service', nama: 'Alat Cetak Kaki IC: Plat Spesifik / Fixed' },
  { grup: 'Alat Service', nama: 'Alat Cetak Kaki IC: Plat Universal' },
  { grup: 'Alat Service', nama: 'Alat Flash BIOS' },
  { grup: 'Alat Service', nama: 'Alat Pembersih Lem' },
  { grup: 'Alat Service', nama: 'Alat Pencongkel / Linggis Mini' },
  { grup: 'Alat Service', nama: 'Charger Laptop Universal (1 Set)' },
  { grup: 'Alat Service', nama: 'Coil Tester' },
  { grup: 'Alat Service', nama: 'Drei / Obeng' },
  { grup: 'Alat Service', nama: 'Gerinda Mini' },
  { grup: 'Alat Service', nama: 'Gunting' },
  { grup: 'Alat Service', nama: 'Holder PCB / IC' },
  { grup: 'Alat Service', nama: 'Kamera Thermal' },
  { grup: 'Alat Service', nama: 'Kipas Meja' },
  { grup: 'Alat Service', nama: 'Lampu: Lampu Meja' },
  { grup: 'Alat Service', nama: 'Lampu: Lampu UV' },
  { grup: 'Alat Service', nama: 'Mikroskop' },
  { grup: 'Alat Service', nama: 'Multitester' },
  { grup: 'Alat Service', nama: 'Pemanas: Blower / Heat Gun' },
  { grup: 'Alat Service', nama: 'Pemanas: Pre-Heater' },
  { grup: 'Alat Service', nama: 'Pemanas: Solder' },
  { grup: 'Alat Service', nama: 'Peniup Debu' },
  { grup: 'Alat Service', nama: 'Pinset' },
  { grup: 'Alat Service', nama: 'Pisau Service: Alat Seset LCD' },
  { grup: 'Alat Service', nama: 'Pisau Service: Pisau Kaku' },
  { grup: 'Alat Service', nama: 'Pisau Service: Pisau Lentur' },
  { grup: 'Alat Service', nama: 'Power Supply' },
  { grup: 'Alat Service', nama: 'Sikat: Sikat Kawat' },
  { grup: 'Alat Service', nama: 'Sikat: Sikat Lunak / Sikat Gigi / Kuas' },
  { grup: 'Alat Service', nama: 'Tang Potong' },
  { grup: 'Alat Service', nama: 'USB Doctor' },
  { grup: 'Alat Service', nama: 'Wadah Thinner: Botol Pencet' },
  { grup: 'Alat Service', nama: 'Wadah Thinner: Botol Tuang' },
  { grup: 'Interior/Eksterior', nama: 'Capstok' },
  { grup: 'Interior/Eksterior', nama: 'Kabel Listrik & Stop Kontak' },
  { grup: 'Interior/Eksterior', nama: 'Kipas Dinding / Atap' },
  { grup: 'Interior/Eksterior', nama: 'Kursi' },
  { grup: 'Interior/Eksterior', nama: 'Lampu Penerangan' },
  { grup: 'Interior/Eksterior', nama: 'Hiasan Dinding' },
  { grup: 'Interior/Eksterior', nama: 'MMT (1 set)' },
  { grup: 'Interior/Eksterior', nama: 'Neon Box (1 set)' },
  { grup: 'Interior/Eksterior', nama: 'Running Text (1 set)' },
  { grup: 'Interior/Eksterior', nama: 'Meja' },
  { grup: 'Interior/Eksterior', nama: 'Rak Dinding (1 set)' },
  { grup: 'Interior/Eksterior', nama: 'Rak Service' },
  { grup: 'Interior/Eksterior', nama: 'CCTV' },
  { grup: 'Interior/Eksterior', nama: 'Gembok & Kuncinya' },
  { grup: 'Alat Tukang', nama: 'Bor' },
  { grup: 'Alat Tukang', nama: 'Gergaji Besi' },
  { grup: 'Alat Tukang', nama: 'Gergaji Kayu' },
  { grup: 'Alat Tukang', nama: 'Gunting Baja Ringan' },
  { grup: 'Alat Tukang', nama: 'Gunting Seng' },
  { grup: 'Alat Tukang', nama: 'Kunci Y' },
  { grup: 'Alat Tukang', nama: 'Mata Bor' },
  { grup: 'Alat Tukang', nama: 'Meteran' },
  { grup: 'Alat Tukang', nama: 'Palu' },
  { grup: 'Alat Tukang', nama: 'Penggaris Biasa' },
  { grup: 'Alat Tukang', nama: 'Penggaris Siku' },
  { grup: 'Alat Tukang', nama: 'Sarung Tangan' },
  { grup: 'Alat Tukang', nama: 'Tang Biasa' },
  { grup: 'Alat Kebersihan', nama: 'Ekrak' },
  { grup: 'Alat Kebersihan', nama: 'Ember' },
  { grup: 'Alat Kebersihan', nama: 'Keset' },
  { grup: 'Alat Kebersihan', nama: 'Pel' },
  { grup: 'Alat Kebersihan', nama: 'Rak Sepatu' },
  { grup: 'Alat Kebersihan', nama: 'Sapu' },
  { grup: 'Alat Kebersihan', nama: 'Tempat Sampah' },
  { grup: 'Alat Kebersihan', nama: 'Serbet' },
  { grup: 'Alat Kebersihan', nama: 'Busa cuci piring' },
  { grup: 'Alat Kebersihan', nama: 'Kemoceng' },
  { grup: 'Alat Konsumsi', nama: 'Box Beras' },
  { grup: 'Alat Konsumsi', nama: 'Dispenser' },
  { grup: 'Alat Konsumsi', nama: 'Galon' },
  { grup: 'Alat Konsumsi', nama: 'Gelas' },
  { grup: 'Alat Konsumsi', nama: 'Kompor & Regulator' },
  { grup: 'Alat Konsumsi', nama: 'Kulkas' },
  { grup: 'Alat Konsumsi', nama: 'Piring' },
  { grup: 'Alat Konsumsi', nama: 'Rak Piring' },
  { grup: 'Alat Konsumsi', nama: 'Rice Cooker' },
  { grup: 'Alat Konsumsi', nama: 'Sendok Garpu' },
  { grup: 'Alat Konsumsi', nama: 'Tabung Gas 3kg' },
  { grup: 'Alat Konsumsi', nama: 'Wadah Sendok Garpu' },
  { grup: 'Alat Konsumsi', nama: 'Teko Listrik' },
  { grup: 'Alat Konsumsi', nama: 'Teko Plastik' },
  { grup: 'Kendaraan', nama: 'Helm' },
  { grup: 'Kendaraan', nama: 'Jas Hujan' },
  { grup: 'Kendaraan', nama: 'Motor' },
  { grup: 'Kendaraan', nama: 'Sepeda' },
  { grup: 'Kendaraan', nama: 'Aksesoris Motor' },
  { grup: 'Kendaraan', nama: 'Aksesoris Sepeda' },
]

const KONDISI_LIST = ['Baik', 'Cukup', 'Perlu Perbaikan', 'Rusak']

const kondisiColor = {
  'Baik': 'bg-green-100 text-green-700',
  'Cukup': 'bg-blue-100 text-blue-700',
  'Perlu Perbaikan': 'bg-yellow-100 text-yellow-700',
  'Rusak': 'bg-red-100 text-red-700',
}

const formKosong = {
  grup: 'Alat Kantor',
  nama: 'Asbak',
  namaCustom: '',
  lokasi: '',
  jumlah: '1',
  kondisi: 'Baik',
  nilaiBeli: '',
  tahunBeli: String(tahunWIB()),
  umurPakai: '',
  keterangan: '',
}

export default function Aset() {
  const [daftarAset, setDaftarAset] = useState([])
  const [daftarToko, setDaftarToko] = useState([])
  const [tab, setTab] = useState('daftar')
  const [form, setForm] = useState(formKosong)
  const [filterGrup, setFilterGrup] = useState('Semua')
  const [filterKondisi, setFilterKondisi] = useState('Semua')
  const [editId, setEditId] = useState(null)
  const [editData, setEditData] = useState({})
  const [sudahImport, setSudahImport] = useState(false)
  const [daftarKategoriAset, setDaftarKategoriAset] = useState([])

  useEffect(() => {
    const unsubToko = onSnapshot(collection(db, 'toko'), (snap) => {
      const data = snap.docs.map((d) => ({ id: d.id, ...d.data() }))
      setDaftarToko(data)
      if (data.length > 0 && !form.lokasi) {
        setForm((f) => ({ ...f, lokasi: data[0].kode }))
      }
    })

    const unsubAset = onSnapshot(
      query(collection(db, 'aset'), orderBy('grup')),
      (snap) => {
        setDaftarAset(snap.docs.map((d) => ({ id: d.id, ...d.data() })))
      }
    )

    const unsubKat = onSnapshot(
      query(collection(db, 'kategoriAset'), orderBy('grup')),
      (snap) => {
        const data = snap.docs.map((d) => ({ id: d.id, ...d.data() }))
        setDaftarKategoriAset(data)
        if (data.length > 0) setSudahImport(true)
      }
    )

    return () => { unsubToko(); unsubAset(); unsubKat() }
  }, [])

  const importKategori = async () => {
    const batch = writeBatch(db)
    KATEGORI_ASET.forEach((k) => {
      const ref = doc(collection(db, 'kategoriAset'))
      batch.set(ref, k)
    })
    await batch.commit()
  }

  const grupList = [...new Set(
    (daftarKategoriAset.length > 0 ? daftarKategoriAset : KATEGORI_ASET)
      .map((k) => k.grup)
  )].sort()

const namaPerGrup = (grup) => {
  const semua = (daftarKategoriAset.length > 0 ? daftarKategoriAset : KATEGORI_ASET)
    .filter((k) => k.grup === grup)
  // Deduplikasi berdasarkan nama
  const seen = new Set()
  return semua.filter((k) => {
    if (seen.has(k.nama)) return false
    seen.add(k.nama)
    return true
  })
}

  const hitungNilaiSekarang = (aset) => {
    if (!aset.nilaiBeli || !aset.umurPakai) return aset.nilaiBeli || 0
    const tahunBerjalan = tahunWIB()
    const tahunBeli = parseInt(aset.tahunBeli) || tahunBerjalan
    const usia = tahunBerjalan - tahunBeli
    const umur = parseInt(aset.umurPakai) || 1
    const susut = Math.min(usia / umur, 1)
    return Math.round(aset.nilaiBeli * (1 - susut))
  }

  const tambahAset = async () => {
    const namaFinal = form.namaCustom || form.nama
    if (!namaFinal || !form.grup) return
    await addDoc(collection(db, 'aset'), {
      grup: form.grup,
      nama: namaFinal,
      lokasi: form.lokasi,
      jumlah: parseInt(form.jumlah) || 1,
      kondisi: form.kondisi,
      nilaiBeli: Number(parseAngka(form.nilaiBeli || '')) || 0,
      tahunBeli: parseInt(form.tahunBeli) || tahunWIB(),
      umurPakai: parseInt(form.umurPakai) || 0,
      keterangan: form.keterangan,
      tanggalInput: tanggalWIB(),
    })
    setForm({ ...formKosong, lokasi: form.lokasi })
  }

  const mulaiEdit = (aset) => {
    setEditId(aset.id)
    setEditData({
      grup: aset.grup,
      nama: aset.nama,
      lokasi: aset.lokasi,
      jumlah: aset.jumlah,
      kondisi: aset.kondisi,
      nilaiBeli: aset.nilaiBeli,
      tahunBeli: aset.tahunBeli,
      umurPakai: aset.umurPakai,
      keterangan: aset.keterangan,
    })
    setTab('tambah')
    window.scrollTo({ top: 0, behavior: 'smooth' })
  }

  const simpanEdit = async () => {
    await updateDoc(doc(db, 'aset', editId), {
      ...editData,
      nilaiBeli: Number(parseAngka(editData.nilaiBeli?.toString() || '')) || 0,
      jumlah: parseInt(editData.jumlah) || 1,
      umurPakai: parseInt(editData.umurPakai) || 0,
    })
    setEditId(null)
    setTab('daftar')
  }

  const batalEdit = () => {
    setEditId(null)
    setTab('daftar')
  }

  const hapusAset = async (id) => {
    await deleteDoc(doc(db, 'aset', id))
  }

  const filtered = daftarAset.filter((a) => {
    const cocokGrup = filterGrup === 'Semua' || a.grup === filterGrup
    const cocokKondisi = filterKondisi === 'Semua' || a.kondisi === filterKondisi
    return cocokGrup && cocokKondisi
  })

  const totalNilaiBeli = filtered.reduce((s, a) => s + ((a.nilaiBeli || 0) * (a.jumlah || 1)), 0)
  const totalNilaiSekarang = filtered.reduce((s, a) => s + (hitungNilaiSekarang(a) * (a.jumlah || 1)), 0)
  const totalPenyusutan = totalNilaiBeli - totalNilaiSekarang

  const grupAset = [...new Set(filtered.map((a) => a.grup))].sort()

  const tabStyle = (t) => tab === t
    ? 'bg-blue-600 text-white px-4 py-2 rounded text-sm font-medium'
    : 'bg-white border text-gray-600 px-4 py-2 rounded text-sm hover:border-blue-400'

  return (
    <div className="p-8 max-w-5xl mx-auto">
      <h1 className="text-2xl font-bold mb-6">Manajemen Aset</h1>

      {!sudahImport && (
        <div className="bg-yellow-50 border border-yellow-300 rounded-lg p-4 mb-6">
          <p className="text-sm text-yellow-800 mb-3">
            Import kategori aset default terlebih dahulu?
          </p>
          <button onClick={importKategori}
            className="bg-yellow-500 text-white rounded px-4 py-2 text-sm hover:bg-yellow-600">
            Import Kategori Default
          </button>
        </div>
      )}

      <div className="flex gap-2 mb-6">
        <button className={tabStyle('daftar')} onClick={() => { setTab('daftar'); setEditId(null) }}>
          Daftar Aset
        </button>
        <button className={tabStyle('tambah')} onClick={() => setTab('tambah')}>
          {editId ? 'Edit Aset' : 'Tambah Aset'}
        </button>
        <button className={tabStyle('laporan')} onClick={() => setTab('laporan')}>
          Laporan Nilai
        </button>
      </div>

      {/* TAB: Tambah / Edit Aset */}
      {tab === 'tambah' && (
        <div className={`shadow rounded-lg p-6 mb-6 ${editId ? 'bg-yellow-50 border border-yellow-300' : 'bg-white'}`}>
          <h2 className="text-lg font-semibold mb-4">
            {editId ? '✏️ Edit Aset' : 'Tambah Aset Baru'}
          </h2>
          {editId ? (
            // Form Edit
            <div className="flex flex-col gap-3">
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="text-sm text-gray-500 mb-1 block">Grup</label>
                  <select value={editData.grup}
                    onChange={(e) => setEditData((d) => ({ ...d, grup: e.target.value }))}
                    className="border rounded px-3 py-2 w-full">
                    {grupList.map((g) => <option key={g} value={g}>{g}</option>)}
                  </select>
                </div>
                <div>
                  <label className="text-sm text-gray-500 mb-1 block">Nama Aset</label>
                  <input type="text" value={editData.nama}
                    onChange={(e) => setEditData((d) => ({ ...d, nama: e.target.value }))}
                    className="border rounded px-3 py-2 w-full" />
                </div>
                <div>
                  <label className="text-sm text-gray-500 mb-1 block">Lokasi</label>
                  <select value={editData.lokasi}
                    onChange={(e) => setEditData((d) => ({ ...d, lokasi: e.target.value }))}
                    className="border rounded px-3 py-2 w-full">
                    <option value="PUSAT">PUSAT</option>
                    {tokoUntukIsi(daftarToko, editData.lokasi).map((t) => (
                      <option key={t.id} value={t.kode}>{t.kode} — {t.nama}</option>
                    ))}
                  </select>
                </div>
                <div>
                  <label className="text-sm text-gray-500 mb-1 block">Kondisi</label>
                  <select value={editData.kondisi}
                    onChange={(e) => setEditData((d) => ({ ...d, kondisi: e.target.value }))}
                    className="border rounded px-3 py-2 w-full">
                    {KONDISI_LIST.map((k) => <option key={k} value={k}>{k}</option>)}
                  </select>
                </div>
                <div>
                  <label className="text-sm text-gray-500 mb-1 block">Jumlah</label>
                  <input type="number" min="1" value={editData.jumlah}
                    onChange={(e) => setEditData((d) => ({ ...d, jumlah: e.target.value }))}
                    className="border rounded px-3 py-2 w-full" />
                </div>
                <div>
                  <label className="text-sm text-gray-500 mb-1 block">Nilai Beli (Rp)</label>
                  <input type="text"
                    value={formatAngka(editData.nilaiBeli)}
                    onChange={(e) => setEditData((d) => ({
                      ...d, nilaiBeli: parseAngka(e.target.value)
                    }))}
                    className="border rounded px-3 py-2 w-full" />
                </div>
                <div>
                  <label className="text-sm text-gray-500 mb-1 block">Tahun Beli</label>
                  <input type="number" value={editData.tahunBeli}
                    onChange={(e) => setEditData((d) => ({ ...d, tahunBeli: e.target.value }))}
                    className="border rounded px-3 py-2 w-full" />
                </div>
                <div>
                  <label className="text-sm text-gray-500 mb-1 block">Umur Pakai (tahun)</label>
                  <input type="number" min="0" placeholder="0 = tidak didepresiasi"
                    value={editData.umurPakai}
                    onChange={(e) => setEditData((d) => ({ ...d, umurPakai: e.target.value }))}
                    className="border rounded px-3 py-2 w-full" />
                </div>
                <div className="col-span-2">
                  <label className="text-sm text-gray-500 mb-1 block">Keterangan</label>
                  <input type="text" value={editData.keterangan}
                    onChange={(e) => setEditData((d) => ({ ...d, keterangan: e.target.value }))}
                    className="border rounded px-3 py-2 w-full" />
                </div>
              </div>
              <div className="flex gap-3 mt-2">
                <button onClick={simpanEdit}
                  className="flex-1 bg-yellow-500 text-white rounded px-4 py-2 hover:bg-yellow-600">
                  Simpan Perubahan
                </button>
                <button onClick={batalEdit}
                  className="flex-1 bg-gray-200 text-gray-700 rounded px-4 py-2 hover:bg-gray-300">
                  Batal
                </button>
              </div>
            </div>
          ) : (
            // Form Tambah
            <div className="flex flex-col gap-3">
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="text-sm text-gray-500 mb-1 block">Grup</label>
                  <select value={form.grup}
                    onChange={(e) => setForm((f) => ({
                      ...f, grup: e.target.value,
                      nama: namaPerGrup(e.target.value)[0] || '',
                      namaCustom: '',
                    }))}
                    className="border rounded px-3 py-2 w-full">
                    {grupList.map((g) => <option key={g} value={g}>{g}</option>)}
                  </select>
                </div>
                <div>
                  <label className="text-sm text-gray-500 mb-1 block">Nama Aset</label>
                  <select value={form.nama}
                    onChange={(e) => setForm((f) => ({ ...f, nama: e.target.value, namaCustom: '' }))}
                    className="border rounded px-3 py-2 w-full">
                    {namaPerGrup(form.grup).map((k, idx) => (
  <option key={k.id || idx} value={k.nama}>{k.nama}</option>
))}
<option value="__custom__">+ Nama Lain (ketik manual)</option>
                  </select>
                </div>
                {form.nama === '__custom__' && (
                  <div className="col-span-2">
                    <label className="text-sm text-gray-500 mb-1 block">Nama Aset (manual)</label>
                    <input type="text" placeholder="Ketik nama aset"
                      value={form.namaCustom}
                      onChange={(e) => setForm((f) => ({ ...f, namaCustom: e.target.value }))}
                      className="border rounded px-3 py-2 w-full" />
                  </div>
                )}
                <div>
                  <label className="text-sm text-gray-500 mb-1 block">Lokasi</label>
                  <select value={form.lokasi}
                    onChange={(e) => setForm((f) => ({ ...f, lokasi: e.target.value }))}
                    className="border rounded px-3 py-2 w-full">
                    <option value="PUSAT">PUSAT</option>
                    {tokoUntukIsi(daftarToko).map((t) => (
                      <option key={t.id} value={t.kode}>{t.kode} — {t.nama}</option>
                    ))}
                  </select>
                </div>
                <div>
                  <label className="text-sm text-gray-500 mb-1 block">Kondisi</label>
                  <select value={form.kondisi}
                    onChange={(e) => setForm((f) => ({ ...f, kondisi: e.target.value }))}
                    className="border rounded px-3 py-2 w-full">
                    {KONDISI_LIST.map((k) => <option key={k} value={k}>{k}</option>)}
                  </select>
                </div>
                <div>
                  <label className="text-sm text-gray-500 mb-1 block">Jumlah</label>
                  <input type="number" min="1" value={form.jumlah}
                    onChange={(e) => setForm((f) => ({ ...f, jumlah: e.target.value }))}
                    className="border rounded px-3 py-2 w-full" />
                </div>
                <div>
                  <label className="text-sm text-gray-500 mb-1 block">Nilai Beli (Rp)</label>
                  <input type="text" placeholder="contoh: 1.500.000"
                    value={formatAngka(form.nilaiBeli)}
                    onChange={(e) => setForm((f) => ({
                      ...f, nilaiBeli: parseAngka(e.target.value)
                    }))}
                    className="border rounded px-3 py-2 w-full" />
                </div>
                <div>
                  <label className="text-sm text-gray-500 mb-1 block">Tahun Beli</label>
                  <input type="number" value={form.tahunBeli}
                    onChange={(e) => setForm((f) => ({ ...f, tahunBeli: e.target.value }))}
                    className="border rounded px-3 py-2 w-full" />
                </div>
                <div>
                  <label className="text-sm text-gray-500 mb-1 block">
                    Umur Pakai (tahun)
                    <span className="text-xs text-gray-400 ml-1">0 = tidak didepresiasi</span>
                  </label>
                  <input type="number" min="0" placeholder="contoh: 5"
                    value={form.umurPakai}
                    onChange={(e) => setForm((f) => ({ ...f, umurPakai: e.target.value }))}
                    className="border rounded px-3 py-2 w-full" />
                </div>
                <div className="col-span-2">
                  <label className="text-sm text-gray-500 mb-1 block">Keterangan (opsional)</label>
                  <input type="text" placeholder="contoh: milik toko lama, perlu ganti baterai, dll"
                    value={form.keterangan}
                    onChange={(e) => setForm((f) => ({ ...f, keterangan: e.target.value }))}
                    className="border rounded px-3 py-2 w-full" />
                </div>
              </div>
              <button onClick={tambahAset}
                className="mt-2 bg-blue-600 text-white rounded px-4 py-2 hover:bg-blue-700 w-full">
                Simpan Aset
              </button>
            </div>
          )}
        </div>
      )}

      {/* TAB: Daftar Aset */}
      {tab === 'daftar' && (
        <>
          {/* Filter */}
          <div className="flex gap-3 mb-4 flex-wrap items-end">
            <div>
              <label className="text-sm text-gray-500 mb-1 block">Grup</label>
              <select value={filterGrup} onChange={(e) => setFilterGrup(e.target.value)}
                className="border rounded px-3 py-2 text-sm">
                <option value="Semua">Semua Grup</option>
                {grupList.map((g) => <option key={g} value={g}>{g}</option>)}
              </select>
            </div>
            <div>
              <label className="text-sm text-gray-500 mb-1 block">Kondisi</label>
              <select value={filterKondisi} onChange={(e) => setFilterKondisi(e.target.value)}
                className="border rounded px-3 py-2 text-sm">
                <option value="Semua">Semua Kondisi</option>
                {KONDISI_LIST.map((k) => <option key={k} value={k}>{k}</option>)}
              </select>
            </div>
            <div className="ml-auto text-right">
              <p className="text-xs text-gray-400">Total Aset</p>
              <p className="font-bold text-blue-600">{filtered.length} item</p>
            </div>
          </div>

          {filtered.length === 0 ? (
            <div className="bg-white shadow rounded-lg p-8 text-center text-gray-400">
              Belum ada data aset. Klik "Tambah Aset" untuk mulai.
            </div>
          ) : (
            grupAset.map((g) => {
              const asetGrup = filtered.filter((a) => a.grup === g)
              return (
                <div key={g} className="mb-6">
                  <p className="text-sm font-bold text-gray-600 uppercase tracking-wide mb-2">
                    {g} ({asetGrup.length} item)
                  </p>
                  <div className="bg-white shadow rounded-lg overflow-hidden">
                    <table className="w-full text-sm">
                      <thead>
                        <tr className="bg-gray-50 text-xs">
                          <th className="text-left px-4 py-2 border-b">Nama</th>
                          <th className="text-left px-4 py-2 border-b">Lokasi</th>
                          <th className="text-center px-4 py-2 border-b">Jml</th>
                          <th className="text-center px-4 py-2 border-b">Kondisi</th>
                          <th className="text-right px-4 py-2 border-b">Nilai Beli</th>
                          <th className="text-right px-4 py-2 border-b">Nilai Skrg</th>
                          <th className="text-center px-4 py-2 border-b">Usia</th>
                          <th className="px-4 py-2 border-b"></th>
                        </tr>
                      </thead>
                      <tbody>
                        {asetGrup.map((a) => {
                          const nilaiSekarang = hitungNilaiSekarang(a)
                          const usia = tahunWIB() - (parseInt(a.tahunBeli) || tahunWIB())
                          const susutPersen = a.umurPakai > 0
                            ? Math.min(Math.round((usia / a.umurPakai) * 100), 100)
                            : 0
                          return (
                            <tr key={a.id} className="hover:bg-gray-50 border-b">
                              <td className="px-4 py-2">
                                <p className="font-medium">{a.nama}</p>
                                {a.keterangan && (
                                  <p className="text-xs text-gray-400">{a.keterangan}</p>
                                )}
                              </td>
                              <td className="px-4 py-2 text-gray-500">{a.lokasi}</td>
                              <td className="px-4 py-2 text-center">{a.jumlah}</td>
                              <td className="px-4 py-2 text-center">
                                <span className={`text-xs px-2 py-0.5 rounded-full font-medium ${kondisiColor[a.kondisi]}`}>
                                  {a.kondisi}
                                </span>
                              </td>
                              <td className="px-4 py-2 text-right text-xs">
                                {a.nilaiBeli > 0 ? formatRp(a.nilaiBeli * (a.jumlah || 1)) : '-'}
                              </td>
                              <td className="px-4 py-2 text-right text-xs">
                                {a.umurPakai > 0 ? (
                                  <span className={nilaiSekarang <= 0 ? 'text-red-400' : 'text-green-600'}>
                                    {formatRp(nilaiSekarang * (a.jumlah || 1))}
                                    <span className="text-gray-400 ml-1">(-{susutPersen}%)</span>
                                  </span>
                                ) : '-'}
                              </td>
                              <td className="px-4 py-2 text-center text-xs text-gray-500">
                                {a.tahunBeli ? `${usia} thn` : '-'}
                              </td>
                              <td className="px-4 py-2">
                                <div className="flex gap-2 text-xs">
                                  <button onClick={() => mulaiEdit(a)}
                                    className="text-blue-500 hover:text-blue-700">Edit</button>
                                  <button onClick={() => hapusAset(a.id)}
                                    className="text-red-400 hover:text-red-600">Hapus</button>
                                </div>
                              </td>
                            </tr>
                          )
                        })}
                      </tbody>
                    </table>
                  </div>
                </div>
              )
            })
          )}
        </>
      )}

      {/* TAB: Laporan Nilai */}
      {tab === 'laporan' && (
        <>
          {/* Ringkasan */}
          <div className="grid grid-cols-3 gap-4 mb-6">
            <div className="bg-white shadow rounded-lg p-4 text-center">
              <p className="text-xs text-gray-400 mb-1">Total Nilai Beli</p>
              <p className="font-bold text-lg text-blue-600">{formatRp(totalNilaiBeli)}</p>
            </div>
            <div className="bg-white shadow rounded-lg p-4 text-center">
              <p className="text-xs text-gray-400 mb-1">Total Nilai Sekarang</p>
              <p className="font-bold text-lg text-green-600">{formatRp(totalNilaiSekarang)}</p>
            </div>
            <div className="bg-white shadow rounded-lg p-4 text-center">
              <p className="text-xs text-gray-400 mb-1">Total Penyusutan</p>
              <p className="font-bold text-lg text-red-500">{formatRp(totalPenyusutan)}</p>
            </div>
          </div>

          {/* Filter grup */}
          <div className="flex gap-3 mb-4">
            <select value={filterGrup} onChange={(e) => setFilterGrup(e.target.value)}
              className="border rounded px-3 py-2 text-sm">
              <option value="Semua">Semua Grup</option>
              {grupList.map((g) => <option key={g} value={g}>{g}</option>)}
            </select>
            <select value={filterKondisi} onChange={(e) => setFilterKondisi(e.target.value)}
              className="border rounded px-3 py-2 text-sm">
              <option value="Semua">Semua Kondisi</option>
              {KONDISI_LIST.map((k) => <option key={k} value={k}>{k}</option>)}
            </select>
          </div>

          {/* Ringkasan per grup */}
          <div className="bg-white shadow rounded-lg p-6 mb-6">
            <h2 className="text-lg font-semibold mb-4">Nilai per Grup</h2>
            {grupAset.map((g) => {
              const asetG = filtered.filter((a) => a.grup === g)
              const nilaiBeliG = asetG.reduce((s, a) => s + (a.nilaiBeli || 0) * (a.jumlah || 1), 0)
              const nilaiSkrgG = asetG.reduce((s, a) => s + hitungNilaiSekarang(a) * (a.jumlah || 1), 0)
              const persen = totalNilaiBeli > 0 ? Math.round((nilaiBeliG / totalNilaiBeli) * 100) : 0
              return (
                <div key={g} className="mb-3">
                  <div className="flex justify-between text-sm mb-1">
                    <span className="font-medium">{g} ({asetG.length} item)</span>
                    <div className="text-right">
                      <span className="text-blue-600 font-bold">{formatRp(nilaiBeliG)}</span>
                      {nilaiBeliG > 0 && (
                        <span className="text-green-600 ml-2 text-xs">→ {formatRp(nilaiSkrgG)}</span>
                      )}
                    </div>
                  </div>
                  <div className="w-full bg-gray-100 rounded-full h-2">
                    <div className="h-2 bg-blue-400 rounded-full" style={{ width: `${persen}%` }} />
                  </div>
                </div>
              )
            })}
          </div>

          {/* Aset perlu perhatian */}
          {daftarAset.filter((a) => ['Perlu Perbaikan', 'Rusak'].includes(a.kondisi)).length > 0 && (
            <div className="bg-red-50 border border-red-200 rounded-lg p-4">
              <p className="text-sm font-semibold text-red-700 mb-3">
                Aset Perlu Perhatian
              </p>
              <div className="flex flex-col gap-2">
                {daftarAset
                  .filter((a) => ['Perlu Perbaikan', 'Rusak'].includes(a.kondisi))
                  .map((a) => (
                    <div key={a.id} className="flex justify-between items-center bg-white rounded px-3 py-2 text-sm">
                      <div>
                        <p className="font-medium">{a.nama}</p>
                        <p className="text-xs text-gray-500">{a.grup} • {a.lokasi}</p>
                      </div>
                      <span className={`text-xs px-2 py-0.5 rounded-full font-medium ${kondisiColor[a.kondisi]}`}>
                        {a.kondisi}
                      </span>
                    </div>
                  ))}
              </div>
            </div>
          )}
        </>
      )}
    </div>
  )
}