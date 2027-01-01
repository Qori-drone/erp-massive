'use client'

import { tokoUntukIsi } from '@/lib/tokoAktif'
import { useState, useEffect } from 'react'
import { db } from '@/lib/firebase'
import {
  collection, addDoc, onSnapshot,
  doc, updateDoc, deleteDoc
} from 'firebase/firestore'

export default function MasterUsers() {
  const [daftarUsers, setDaftarUsers] = useState([])
  const [daftarToko, setDaftarToko] = useState([])
  const [form, setForm] = useState({
    username: '', password: '', nama: '',
    role: 'toko', kodeToko: '',
  })
  const [editId, setEditId] = useState(null)
  const [editData, setEditData] = useState({})

  useEffect(() => {
    const unsubUsers = onSnapshot(collection(db, 'users'), (snap) => {
      setDaftarUsers(snap.docs.map((d) => ({ id: d.id, ...d.data() })))
    })
    const unsubToko = onSnapshot(collection(db, 'toko'), (snap) => {
      const data = snap.docs.map((d) => ({ id: d.id, ...d.data() }))
      setDaftarToko(data)
      if (data.length > 0 && !form.kodeToko) {
        setForm((f) => ({ ...f, kodeToko: (tokoUntukIsi(data)[0] || data[0]).kode }))
      }
    })
    return () => { unsubUsers(); unsubToko() }
  }, [])

  const tambah = async () => {
    if (!form.username || !form.password) return
    await addDoc(collection(db, 'users'), {
      username: form.username.toLowerCase().trim(),
      password: form.password,
      nama: form.nama || form.username,
      role: form.role,
      kodeToko: form.role === 'toko' ? form.kodeToko : null,
    })
    setForm({ username: '', password: '', nama: '', role: 'toko', kodeToko: tokoUntukIsi(daftarToko)[0]?.kode || '' })
  }

  const simpanEdit = async () => {
    await updateDoc(doc(db, 'users', editId), {
      ...editData,
      username: editData.username?.toLowerCase().trim(),
    })
    setEditId(null)
  }

  const hapus = async (id) => {
    await deleteDoc(doc(db, 'users', id))
  }

  const roleColor = {
    'toko': 'bg-blue-100 text-blue-700',
    'owner': 'bg-purple-100 text-purple-700',
    'manajemen': 'bg-green-100 text-green-700',
  }

  return (
    <div className="p-8 max-w-3xl mx-auto">
      <h1 className="text-2xl font-bold mb-6">Kelola Akun Pengguna</h1>

      <div className="bg-white shadow rounded-lg p-6 mb-6">
        <h2 className="text-lg font-semibold mb-4">Tambah Akun Baru</h2>
        <div className="grid grid-cols-2 gap-3">
          <div>
            <label className="text-sm text-gray-500 mb-1 block">Username</label>
            <input type="text" placeholder="contoh: qt"
              value={form.username}
              onChange={(e) => setForm((f) => ({ ...f, username: e.target.value }))}
              className="border rounded px-3 py-2 w-full" />
          </div>
          <div>
            <label className="text-sm text-gray-500 mb-1 block">Password</label>
            <input type="text" placeholder="password"
              value={form.password}
              onChange={(e) => setForm((f) => ({ ...f, password: e.target.value }))}
              className="border rounded px-3 py-2 w-full" />
          </div>
          <div>
            <label className="text-sm text-gray-500 mb-1 block">Nama Tampilan</label>
            <input type="text" placeholder="contoh: Q-TECH Service"
              value={form.nama}
              onChange={(e) => setForm((f) => ({ ...f, nama: e.target.value }))}
              className="border rounded px-3 py-2 w-full" />
          </div>
          <div>
            <label className="text-sm text-gray-500 mb-1 block">Role</label>
            <select value={form.role}
              onChange={(e) => setForm((f) => ({ ...f, role: e.target.value }))}
              className="border rounded px-3 py-2 w-full">
              <option value="toko">Toko</option>
              <option value="owner">Owner</option>
              <option value="manajemen">Manajemen</option>
            </select>
          </div>
          {form.role === 'toko' && (
            <div>
              <label className="text-sm text-gray-500 mb-1 block">Toko</label>
              <select value={form.kodeToko}
                onChange={(e) => setForm((f) => ({ ...f, kodeToko: e.target.value }))}
                className="border rounded px-3 py-2 w-full">
                {tokoUntukIsi(daftarToko).map((t) => (
                  <option key={t.id} value={t.kode}>{t.kode} — {t.nama}</option>
                ))}
              </select>
            </div>
          )}
        </div>
        <button onClick={tambah}
          className="mt-4 bg-blue-600 text-white rounded px-4 py-2 hover:bg-blue-700 w-full">
          Tambah Akun
        </button>
      </div>

      <div className="bg-white shadow rounded-lg overflow-hidden">
        <table className="w-full text-sm">
          <thead>
            <tr className="bg-gray-50 text-xs">
              <th className="text-left px-4 py-3 border-b">Username</th>
              <th className="text-left px-4 py-3 border-b">Nama</th>
              <th className="text-left px-4 py-3 border-b">Role</th>
              <th className="text-left px-4 py-3 border-b">Toko</th>
              <th className="text-left px-4 py-3 border-b">Password</th>
              <th className="px-4 py-3 border-b"></th>
            </tr>
          </thead>
          <tbody>
            {daftarUsers.map((u) => (
              <tr key={u.id} className="border-b hover:bg-gray-50">
                {editId === u.id ? (
                  <>
                    <td className="px-4 py-2">
                      <input value={editData.username || ''}
                        onChange={(e) => setEditData((d) => ({ ...d, username: e.target.value }))}
                        className="border rounded px-2 py-1 w-full text-xs" />
                    </td>
                    <td className="px-4 py-2">
                      <input value={editData.nama || ''}
                        onChange={(e) => setEditData((d) => ({ ...d, nama: e.target.value }))}
                        className="border rounded px-2 py-1 w-full text-xs" />
                    </td>
                    <td className="px-4 py-2">
                      <select value={editData.role || 'toko'}
                        onChange={(e) => setEditData((d) => ({ ...d, role: e.target.value }))}
                        className="border rounded px-2 py-1 text-xs">
                        <option value="toko">Toko</option>
                        <option value="owner">Owner</option>
                        <option value="manajemen">Manajemen</option>
                      </select>
                    </td>
                    <td className="px-4 py-2">
                      {editData.role === 'toko' && (
                        <select value={editData.kodeToko || ''}
                          onChange={(e) => setEditData((d) => ({ ...d, kodeToko: e.target.value }))}
                          className="border rounded px-2 py-1 text-xs">
                          {tokoUntukIsi(daftarToko, editData.kodeToko).map((t) => (
                            <option key={t.id} value={t.kode}>{t.kode}</option>
                          ))}
                        </select>
                      )}
                    </td>
                    <td className="px-4 py-2">
                      <input value={editData.password || ''}
                        onChange={(e) => setEditData((d) => ({ ...d, password: e.target.value }))}
                        className="border rounded px-2 py-1 w-full text-xs" />
                    </td>
                    <td className="px-4 py-2">
                      <div className="flex gap-2">
                        <button onClick={simpanEdit}
                          className="text-xs bg-yellow-500 text-white px-2 py-1 rounded">
                          Simpan
                        </button>
                        <button onClick={() => setEditId(null)}
                          className="text-xs bg-gray-200 px-2 py-1 rounded">
                          Batal
                        </button>
                      </div>
                    </td>
                  </>
                ) : (
                  <>
                    <td className="px-4 py-2 font-mono font-medium">{u.username}</td>
                    <td className="px-4 py-2">{u.nama}</td>
                    <td className="px-4 py-2">
                      <span className={`text-xs px-2 py-0.5 rounded-full font-medium ${roleColor[u.role] || 'bg-gray-100 text-gray-600'}`}>
                        {u.role}
                      </span>
                    </td>
                    <td className="px-4 py-2 text-gray-500">{u.kodeToko || '-'}</td>
                    <td className="px-4 py-2 font-mono text-gray-400 text-xs">{'•'.repeat(u.password?.length || 6)}</td>
                    <td className="px-4 py-2">
                      <div className="flex gap-2">
                        <button onClick={() => { setEditId(u.id); setEditData({ ...u }) }}
                          className="text-blue-500 hover:text-blue-700 text-xs">Edit</button>
                        <button onClick={() => hapus(u.id)}
                          className="text-red-400 hover:text-red-600 text-xs">Hapus</button>
                      </div>
                    </td>
                  </>
                )}
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </div>
  )
}