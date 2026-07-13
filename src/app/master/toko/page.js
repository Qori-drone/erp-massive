'use client'

import { useState, useEffect } from 'react'
import { db } from '@/lib/firebase'
import {
  collection, addDoc, onSnapshot,
  doc, deleteDoc, updateDoc
} from 'firebase/firestore'

export default function MasterToko() {
  const [daftarToko, setDaftarToko] = useState([])
  const [form, setForm] = useState({ kode: '', nama: '', alamat: '', wa: '' })
  const [editId, setEditId] = useState(null)
  const [editData, setEditData] = useState({})

  useEffect(() => {
    return onSnapshot(collection(db, 'toko'), (snapshot) => {
      setDaftarToko(snapshot.docs.map((d) => ({ id: d.id, ...d.data() })))
    })
  }, [])

  const tambahToko = async () => {
    if (!form.kode || !form.nama) return
    await addDoc(collection(db, 'toko'), {
      kode: form.kode.toUpperCase(),
      nama: form.nama,
      alamat: form.alamat,
      wa: form.wa,
    })
    setForm({ kode: '', nama: '', alamat: '', wa: '' })
  }

  const simpanEdit = async () => {
    await updateDoc(doc(db, 'toko', editId), {
      kode: editData.kode?.toUpperCase() || '',
      nama: editData.nama || '',
      alamat: editData.alamat || '',
      wa: editData.wa || '',
    })
    setEditId(null)
  }

  const hapusToko = async (id) => {
    await deleteDoc(doc(db, 'toko', id))
  }

  return (
    <div className="p-8 max-w-2xl mx-auto">
      <h1 className="text-2xl font-bold mb-6">Master Data Toko</h1>

      {/* Form Tambah */}
      <div className="bg-white shadow rounded-lg p-6 mb-6">
        <h2 className="text-lg font-semibold mb-4">Tambah Toko Baru</h2>
        <div className="grid grid-cols-2 gap-3">
          <div>
            <label className="text-sm text-gray-500 mb-1 block">Kode Toko</label>
            <input type="text" placeholder="contoh: QT"
              value={form.kode}
              onChange={(e) => setForm((f) => ({ ...f, kode: e.target.value }))}
              className="border rounded px-3 py-2 w-full" />
          </div>
          <div>
            <label className="text-sm text-gray-500 mb-1 block">Nama Toko</label>
            <input type="text" placeholder="contoh: Q-TECH Service"
              value={form.nama}
              onChange={(e) => setForm((f) => ({ ...f, nama: e.target.value }))}
              className="border rounded px-3 py-2 w-full" />
          </div>
          <div className="col-span-2">
            <label className="text-sm text-gray-500 mb-1 block">Alamat</label>
            <input type="text" placeholder="Alamat lengkap toko"
              value={form.alamat}
              onChange={(e) => setForm((f) => ({ ...f, alamat: e.target.value }))}
              className="border rounded px-3 py-2 w-full" />
          </div>
          <div className="col-span-2">
            <label className="text-sm text-gray-500 mb-1 block">
              No. WA Toko
              <span className="text-xs text-gray-400 ml-1">(format: 6281xxxxxxxx)</span>
            </label>
            <input type="text" placeholder="contoh: 6281234567890"
              value={form.wa}
              onChange={(e) => setForm((f) => ({ ...f, wa: e.target.value }))}
              className="border rounded px-3 py-2 w-full" />
          </div>
        </div>
        <button onClick={tambahToko}
          className="mt-4 bg-blue-600 text-white rounded px-4 py-2 hover:bg-blue-700 w-full">
          Tambah Toko
        </button>
      </div>

      {/* Daftar Toko */}
      <div className="bg-white shadow rounded-lg p-6">
        <h2 className="text-lg font-semibold mb-4">Daftar Toko</h2>
        {daftarToko.length === 0 ? (
          <p className="text-gray-400 text-sm">Belum ada toko.</p>
        ) : (
          <div className="flex flex-col gap-3">
            {daftarToko.map((toko) => (
              <div key={toko.id} className="border rounded-lg px-4 py-3">
                {editId === toko.id ? (
                  <div className="flex flex-col gap-2">
                    <div className="grid grid-cols-2 gap-2">
                      <div>
                        <label className="text-xs text-gray-500 mb-0.5 block">Kode</label>
                        <input value={editData.kode || ''}
                          onChange={(e) => setEditData((d) => ({ ...d, kode: e.target.value }))}
                          className="border rounded px-2 py-1 w-full text-sm" />
                      </div>
                      <div>
                        <label className="text-xs text-gray-500 mb-0.5 block">Nama</label>
                        <input value={editData.nama || ''}
                          onChange={(e) => setEditData((d) => ({ ...d, nama: e.target.value }))}
                          className="border rounded px-2 py-1 w-full text-sm" />
                      </div>
                      <div className="col-span-2">
                        <label className="text-xs text-gray-500 mb-0.5 block">Alamat</label>
                        <input value={editData.alamat || ''}
                          onChange={(e) => setEditData((d) => ({ ...d, alamat: e.target.value }))}
                          className="border rounded px-2 py-1 w-full text-sm" />
                      </div>
                      <div className="col-span-2">
                        <label className="text-xs text-gray-500 mb-0.5 block">No. WA</label>
                        <input value={editData.wa || ''}
                          onChange={(e) => setEditData((d) => ({ ...d, wa: e.target.value }))}
                          className="border rounded px-2 py-1 w-full text-sm"
                          placeholder="6281xxxxxxxx" />
                      </div>
                    </div>
                    <div className="flex gap-2">
                      <button onClick={simpanEdit}
                        className="flex-1 bg-blue-600 text-white rounded px-3 py-1.5 text-sm hover:bg-blue-700">
                        Simpan
                      </button>
                      <button onClick={() => setEditId(null)}
                        className="flex-1 bg-gray-100 text-gray-600 rounded px-3 py-1.5 text-sm">
                        Batal
                      </button>
                    </div>
                  </div>
                ) : (
                  <div className="flex justify-between items-start">
                    <div>
                      <p className="font-bold">{toko.kode} — {toko.nama}</p>
                      {toko.alamat && <p className="text-sm text-gray-500 mt-0.5">📍 {toko.alamat}</p>}
                      {toko.wa && <p className="text-sm text-gray-500">📱 {toko.wa}</p>}
                    </div>
                    <div className="flex gap-3 text-sm shrink-0 ml-4">
                      <button
                        onClick={() => { setEditId(toko.id); setEditData({ ...toko }) }}
                        className="text-blue-500 hover:text-blue-700">Edit</button>
                      <button onClick={() => hapusToko(toko.id)}
                        className="text-red-400 hover:text-red-600">Hapus</button>
                    </div>
                  </div>
                )}
              </div>
            ))}
          </div>
        )}
      </div>
    </div>
  )
}