'use client'

import { useState, useEffect } from 'react'
import { db } from '@/lib/firebase'
import {
  collection,
  addDoc,
  onSnapshot,
  doc,
  updateDoc,
  deleteDoc,
  writeBatch
} from 'firebase/firestore'

const jenisUnitList = [
  'HP Android', 'HP iPhone', 'Tablet',
  'Laptop Biasa', 'Laptop Flagship', 'Macbook', 'Komputer', 'Lain-lain'
]

const kategoriList = ['Interface', 'Mesin', 'Software', 'Lain-lain']

const dataDefault = [
  // HP Android
  { jenisUnit: 'HP Android', kategori: 'Interface', subKategori: 'Ganti LCD' },
  { jenisUnit: 'HP Android', kategori: 'Interface', subKategori: 'Ganti Baterai' },
  { jenisUnit: 'HP Android', kategori: 'Interface', subKategori: 'Ganti Konektor Charger' },
  { jenisUnit: 'HP Android', kategori: 'Interface', subKategori: 'Ganti Tombol Power/Volume' },
  { jenisUnit: 'HP Android', kategori: 'Interface', subKategori: 'Ganti Kamera' },
  { jenisUnit: 'HP Android', kategori: 'Mesin', subKategori: 'Ganti IC Power' },
  { jenisUnit: 'HP Android', kategori: 'Mesin', subKategori: 'Jumper' },
  { jenisUnit: 'HP Android', kategori: 'Mesin', subKategori: 'Reball' },
  { jenisUnit: 'HP Android', kategori: 'Mesin', subKategori: 'Ganti Mesin' },
  { jenisUnit: 'HP Android', kategori: 'Software', subKategori: 'Flash / Install Ulang' },
  { jenisUnit: 'HP Android', kategori: 'Software', subKategori: 'Bypass FRP / Akun Google' },
  { jenisUnit: 'HP Android', kategori: 'Software', subKategori: 'Hapus Pola / PIN' },
  { jenisUnit: 'HP Android', kategori: 'Software', subKategori: 'Backup & Restore Data' },
  { jenisUnit: 'HP Android', kategori: 'Lain-lain', subKategori: 'Servis Mic / Speaker' },
  { jenisUnit: 'HP Android', kategori: 'Lain-lain', subKategori: 'Ganti Casing' },
  // HP iPhone
  { jenisUnit: 'HP iPhone', kategori: 'Interface', subKategori: 'Ganti LCD / OLED' },
  { jenisUnit: 'HP iPhone', kategori: 'Interface', subKategori: 'Ganti Baterai' },
  { jenisUnit: 'HP iPhone', kategori: 'Interface', subKategori: 'Ganti Konektor Lightning/USB-C' },
  { jenisUnit: 'HP iPhone', kategori: 'Interface', subKategori: 'Ganti Tombol Power/Volume' },
  { jenisUnit: 'HP iPhone', kategori: 'Interface', subKategori: 'Ganti Kamera' },
  { jenisUnit: 'HP iPhone', kategori: 'Mesin', subKategori: 'Ganti IC Power' },
  { jenisUnit: 'HP iPhone', kategori: 'Mesin', subKategori: 'Jumper' },
  { jenisUnit: 'HP iPhone', kategori: 'Mesin', subKategori: 'Reball' },
  { jenisUnit: 'HP iPhone', kategori: 'Software', subKategori: 'Install Ulang iOS' },
  { jenisUnit: 'HP iPhone', kategori: 'Software', subKategori: 'Bypass iCloud / Apple ID' },
  { jenisUnit: 'HP iPhone', kategori: 'Software', subKategori: 'Hapus Passcode' },
  { jenisUnit: 'HP iPhone', kategori: 'Software', subKategori: 'Backup & Restore Data' },
  { jenisUnit: 'HP iPhone', kategori: 'Lain-lain', subKategori: 'Servis Mic / Speaker' },
  { jenisUnit: 'HP iPhone', kategori: 'Lain-lain', subKategori: 'Ganti Casing' },
  // Tablet
  { jenisUnit: 'Tablet', kategori: 'Interface', subKategori: 'Ganti LCD' },
  { jenisUnit: 'Tablet', kategori: 'Interface', subKategori: 'Ganti Baterai' },
  { jenisUnit: 'Tablet', kategori: 'Interface', subKategori: 'Ganti Konektor Charger' },
  { jenisUnit: 'Tablet', kategori: 'Mesin', subKategori: 'Ganti IC Power' },
  { jenisUnit: 'Tablet', kategori: 'Mesin', subKategori: 'Jumper' },
  { jenisUnit: 'Tablet', kategori: 'Software', subKategori: 'Flash / Install Ulang' },
  { jenisUnit: 'Tablet', kategori: 'Software', subKategori: 'Bypass FRP / Akun' },
  { jenisUnit: 'Tablet', kategori: 'Lain-lain', subKategori: 'Servis Mic / Speaker' },
  // Laptop Biasa
  { jenisUnit: 'Laptop Biasa', kategori: 'Interface', subKategori: 'Ganti LCD' },
  { jenisUnit: 'Laptop Biasa', kategori: 'Interface', subKategori: 'Ganti Keyboard' },
  { jenisUnit: 'Laptop Biasa', kategori: 'Interface', subKategori: 'Ganti Baterai' },
  { jenisUnit: 'Laptop Biasa', kategori: 'Interface', subKategori: 'Ganti Konektor Charger' },
  { jenisUnit: 'Laptop Biasa', kategori: 'Interface', subKategori: 'Ganti Touchpad' },
  { jenisUnit: 'Laptop Biasa', kategori: 'Mesin', subKategori: 'Ganti Thermal Paste' },
  { jenisUnit: 'Laptop Biasa', kategori: 'Mesin', subKategori: 'Ganti RAM' },
  { jenisUnit: 'Laptop Biasa', kategori: 'Mesin', subKategori: 'Ganti SSD / HDD' },
  { jenisUnit: 'Laptop Biasa', kategori: 'Mesin', subKategori: 'Reball VGA / CPU' },
  { jenisUnit: 'Laptop Biasa', kategori: 'Software', subKategori: 'Install Ulang Windows' },
  { jenisUnit: 'Laptop Biasa', kategori: 'Software', subKategori: 'Install Driver' },
  { jenisUnit: 'Laptop Biasa', kategori: 'Software', subKategori: 'Hapus Virus / Malware' },
  { jenisUnit: 'Laptop Biasa', kategori: 'Software', subKategori: 'Backup & Restore Data' },
  { jenisUnit: 'Laptop Biasa', kategori: 'Lain-lain', subKategori: 'Bersih Kipas / Debu' },
  { jenisUnit: 'Laptop Biasa', kategori: 'Lain-lain', subKategori: 'Ganti Casing' },
  // Macbook
  { jenisUnit: 'Macbook', kategori: 'Interface', subKategori: 'Ganti LCD / Retina' },
  { jenisUnit: 'Macbook', kategori: 'Interface', subKategori: 'Ganti Keyboard' },
  { jenisUnit: 'Macbook', kategori: 'Interface', subKategori: 'Ganti Baterai' },
  { jenisUnit: 'Macbook', kategori: 'Interface', subKategori: 'Ganti Konektor MagSafe/USB-C' },
  { jenisUnit: 'Macbook', kategori: 'Mesin', subKategori: 'Ganti Thermal Paste' },
  { jenisUnit: 'Macbook', kategori: 'Mesin', subKategori: 'Ganti SSD' },
  { jenisUnit: 'Macbook', kategori: 'Mesin', subKategori: 'Reball GPU / CPU' },
  { jenisUnit: 'Macbook', kategori: 'Software', subKategori: 'Install Ulang macOS' },
  { jenisUnit: 'Macbook', kategori: 'Software', subKategori: 'Bypass Activation Lock' },
  { jenisUnit: 'Macbook', kategori: 'Software', subKategori: 'Backup & Restore Data' },
  { jenisUnit: 'Macbook', kategori: 'Lain-lain', subKategori: 'Bersih Kipas / Debu' },
  // Komputer
  { jenisUnit: 'Komputer', kategori: 'Interface', subKategori: 'Ganti Monitor' },
  { jenisUnit: 'Komputer', kategori: 'Interface', subKategori: 'Ganti Keyboard / Mouse' },
  { jenisUnit: 'Komputer', kategori: 'Mesin', subKategori: 'Ganti RAM' },
  { jenisUnit: 'Komputer', kategori: 'Mesin', subKategori: 'Ganti SSD / HDD' },
  { jenisUnit: 'Komputer', kategori: 'Mesin', subKategori: 'Ganti PSU' },
  { jenisUnit: 'Komputer', kategori: 'Mesin', subKategori: 'Ganti VGA' },
  { jenisUnit: 'Komputer', kategori: 'Mesin', subKategori: 'Ganti Motherboard' },
  { jenisUnit: 'Komputer', kategori: 'Mesin', subKategori: 'Ganti Thermal Paste' },
  { jenisUnit: 'Komputer', kategori: 'Software', subKategori: 'Install Ulang Windows' },
  { jenisUnit: 'Komputer', kategori: 'Software', subKategori: 'Install Driver' },
  { jenisUnit: 'Komputer', kategori: 'Software', subKategori: 'Hapus Virus / Malware' },
  { jenisUnit: 'Komputer', kategori: 'Lain-lain', subKategori: 'Bersih Debu' },
  // Lain-lain
  { jenisUnit: 'Lain-lain', kategori: 'Lain-lain', subKategori: 'Servis Umum' },
]

export default function MasterKategori() {
  const [daftarKategori, setDaftarKategori] = useState([])
  const [filterJenis, setFilterJenis] = useState('HP Android')
  const [jenisUnit, setJenisUnit] = useState('HP Android')
  const [kategori, setKategori] = useState('Interface')
  const [subKategori, setSubKategori] = useState('')
  const [editId, setEditId] = useState(null)
  const [editData, setEditData] = useState({})
  const [sudahImport, setSudahImport] = useState(false)

  useEffect(() => {
    const unsub = onSnapshot(collection(db, 'kategoriEksekusi'), (snapshot) => {
      const data = snapshot.docs.map((doc) => ({ id: doc.id, ...doc.data() }))
      setDaftarKategori(data)
      if (data.length > 0) setSudahImport(true)
    })
    return () => unsub()
  }, [])

  const importDefault = async () => {
    const batch = writeBatch(db)
    dataDefault.forEach((item) => {
      const ref = doc(collection(db, 'kategoriEksekusi'))
      batch.set(ref, { ...item, aktif: true })
    })
    await batch.commit()
    setSudahImport(true)
  }

  const tambah = async () => {
    if (subKategori === '') return
    await addDoc(collection(db, 'kategoriEksekusi'), {
      jenisUnit, kategori, subKategori, aktif: true
    })
    setSubKategori('')
  }

  const mulaiEdit = (k) => {
    setEditId(k.id)
    setEditData({
      jenisUnit: k.jenisUnit,
      kategori: k.kategori,
      subKategori: k.subKategori
    })
  }

  const simpanEdit = async () => {
    await updateDoc(doc(db, 'kategoriEksekusi', editId), editData)
    setEditId(null)
    setEditData({})
  }

  const hapus = async (id) => {
    await deleteDoc(doc(db, 'kategoriEksekusi', id))
  }

  const filtered = daftarKategori.filter((k) => k.jenisUnit === filterJenis)
  // Sub-kategori diurutkan abjad (A-Z) per kategori, bukan urutan input/Firestore.
  const groupedByKategori = kategoriList.reduce((acc, kat) => {
    acc[kat] = filtered
      .filter((k) => k.kategori === kat)
      .sort((a, b) => (a.subKategori || '').localeCompare(b.subKategori || '', 'id'))
    return acc
  }, {})

  return (
    <div className="p-8 max-w-3xl mx-auto">
      <h1 className="text-2xl font-bold mb-2">Master Kategori Eksekusi</h1>
      <p className="text-sm text-gray-500 mb-6">
        Kategori dan sub-kategori pekerjaan per jenis unit.
      </p>

      {/* Import Default */}
      {!sudahImport && (
        <div className="bg-yellow-50 border border-yellow-300 rounded-lg p-4 mb-6">
          <p className="text-sm text-yellow-800 mb-3">
            Belum ada data kategori. Import data default sekarang?
          </p>
          <button
            onClick={importDefault}
            className="bg-yellow-500 text-white rounded px-4 py-2 hover:bg-yellow-600 text-sm"
          >
            Import Data Default
          </button>
        </div>
      )}

      {/* Form Tambah */}
      <div className="bg-white shadow rounded-lg p-6 mb-6">
        <h2 className="text-lg font-semibold mb-4">Tambah Sub-Kategori Baru</h2>
        <div className="flex flex-col gap-3">
          <select value={jenisUnit} onChange={(e) => setJenisUnit(e.target.value)}
            className="border rounded px-3 py-2">
            {jenisUnitList.map((j) => (
              <option key={j} value={j}>{j}</option>
            ))}
          </select>
          <select value={kategori} onChange={(e) => setKategori(e.target.value)}
            className="border rounded px-3 py-2">
            {kategoriList.map((k) => (
              <option key={k} value={k}>{k}</option>
            ))}
          </select>
          <div className="flex gap-3">
            <input
              type="text"
              placeholder="Nama sub-kategori (contoh: Ganti LCD)"
              value={subKategori}
              onChange={(e) => setSubKategori(e.target.value)}
              className="border rounded px-3 py-2 flex-1"
            />
            <button onClick={tambah}
              className="bg-blue-600 text-white rounded px-4 py-2 hover:bg-blue-700">
              Tambah
            </button>
          </div>
        </div>
      </div>

      {/* Filter & Daftar */}
      <div className="bg-white shadow rounded-lg p-6">
        <div className="flex items-center justify-between mb-4">
          <h2 className="text-lg font-semibold">Daftar Kategori</h2>
          <select value={filterJenis} onChange={(e) => setFilterJenis(e.target.value)}
            className="border rounded px-3 py-2 text-sm">
            {jenisUnitList.map((j) => (
              <option key={j} value={j}>{j}</option>
            ))}
          </select>
        </div>

        {kategoriList.map((kat) => (
          <div key={kat} className="mb-5">
            <p className="text-sm font-bold text-gray-600 uppercase tracking-wide mb-2">
              {kat}
            </p>
            {groupedByKategori[kat].length === 0 ? (
              <p className="text-sm text-gray-400 ml-2">Belum ada sub-kategori.</p>
            ) : (
              <ul className="flex flex-col gap-2">
                {groupedByKategori[kat].map((k) => (
                  <li key={k.id} className="border rounded px-4 py-2">
                    {editId === k.id ? (
                      <div className="flex flex-col gap-2">
                        <select value={editData.jenisUnit}
                          onChange={(e) => setEditData({ ...editData, jenisUnit: e.target.value })}
                          className="border rounded px-2 py-1 text-sm">
                          {jenisUnitList.map((j) => (
                            <option key={j} value={j}>{j}</option>
                          ))}
                        </select>
                        <select value={editData.kategori}
                          onChange={(e) => setEditData({ ...editData, kategori: e.target.value })}
                          className="border rounded px-2 py-1 text-sm">
                          {kategoriList.map((kt) => (
                            <option key={kt} value={kt}>{kt}</option>
                          ))}
                        </select>
                        <div className="flex gap-2">
                          <input type="text" value={editData.subKategori}
                            onChange={(e) => setEditData({ ...editData, subKategori: e.target.value })}
                            className="border rounded px-2 py-1 text-sm flex-1" />
                          <button onClick={simpanEdit}
                            className="bg-yellow-500 text-white rounded px-3 py-1 text-sm hover:bg-yellow-600">
                            Simpan
                          </button>
                          <button onClick={() => setEditId(null)}
                            className="bg-gray-200 text-gray-700 rounded px-3 py-1 text-sm hover:bg-gray-300">
                            Batal
                          </button>
                        </div>
                      </div>
                    ) : (
                      <div className="flex justify-between items-center">
                        <p className="text-sm">{k.subKategori}</p>
                        <div className="flex gap-3 text-sm">
                          <button onClick={() => mulaiEdit(k)}
                            className="text-blue-500 hover:text-blue-700">Edit</button>
                          <button onClick={() => hapus(k.id)}
                            className="text-red-500 hover:text-red-700">Hapus</button>
                        </div>
                      </div>
                    )}
                  </li>
                ))}
              </ul>
            )}
          </div>
        ))}
      </div>
    </div>
  )
}