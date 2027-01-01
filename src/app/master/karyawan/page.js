'use client'

import { tokoUntukIsi } from '@/lib/tokoAktif'
import { useState, useEffect } from 'react'
import { db } from '@/lib/firebase'
import {
  collection,
  addDoc,
  onSnapshot,
  doc,
  updateDoc,
  deleteDoc
} from 'firebase/firestore'

const formKosong = {
  nama: '', namaPanggilan: '', tempatLahir: '', tanggalLahir: '',
  alamatRumah: '', statusTinggal: 'Kos / Kontrak', jabatan: 'Teknisi',
  role: 'teknisi', kodeToko: '', gajiHarian: '', uangMakan: '', noHp: ''
}

export default function MasterKaryawan() {
  const [daftarKaryawan, setDaftarKaryawan] = useState([])
  const [daftarToko, setDaftarToko] = useState([])
  const [editId, setEditId] = useState(null)
  const [form, setForm] = useState(formKosong)
  const [tokoDefault, setTokoDefault] = useState('')

  useEffect(() => {
    const unsubKaryawan = onSnapshot(collection(db, 'karyawan'), (snapshot) => {
      const data = snapshot.docs.map((doc) => ({ id: doc.id, ...doc.data() }))
      setDaftarKaryawan(data)
    })
    const unsubToko = onSnapshot(collection(db, 'toko'), (snapshot) => {
      const data = snapshot.docs.map((doc) => ({ id: doc.id, ...doc.data() }))
      setDaftarToko(data)
      if (data.length > 0) {
        setTokoDefault(data[0].kode)
        setForm((f) => ({
          ...f,
          kodeToko: f.kodeToko === '' ? data[0].kode : f.kodeToko
        }))
      }
    })
    return () => { unsubKaryawan(); unsubToko() }
  }, [])

  const jabatanOptions = [
    'Teknisi', 'Helper', 'CS',
    'Manajer Operasional', 'Manajer SDM', 'Manajer Aset', 'Owner'
  ]
  const roleOptions = [
    { value: 'teknisi', label: 'Teknisi (akses toko)' },
    { value: 'manajemen', label: 'Manajemen' },
    { value: 'owner', label: 'Owner (akses penuh)' }
  ]
  const statusTinggalOptions = [
    'Mess Toko', 'Kos / Kontrak', 'Rumah Sendiri', 'Ikut Saudara'
  ]

  const handleChange = (e) => {
    setForm((f) => ({ ...f, [e.target.name]: e.target.value }))
  }

  const mulaiEdit = (k) => {
    setEditId(k.id)
    setForm({
      nama: k.nama || '',
      namaPanggilan: k.namaPanggilan || '',
      tempatLahir: k.tempatLahir || '',
      tanggalLahir: k.tanggalLahir || '',
      alamatRumah: k.alamatRumah || '',
      statusTinggal: k.statusTinggal || 'Kos / Kontrak',
      jabatan: k.jabatan || 'Teknisi',
      role: k.role || 'teknisi',
      kodeToko: k.kodeToko || tokoDefault,
      gajiHarian: k.gajiHarian || '',
      uangMakan: k.uangMakan || '',
      noHp: k.noHp || ''
    })
    window.scrollTo({ top: 0, behavior: 'smooth' })
  }

  const batalEdit = () => {
    setEditId(null)
    setForm({ ...formKosong, kodeToko: tokoDefault })
  }

  const simpan = async () => {
    if (form.nama === '' || form.gajiHarian === '') return
    const data = {
      ...form,
      gajiHarian: parseInt(form.gajiHarian),
      uangMakan: parseInt(form.uangMakan) || 0,
    }
    if (editId) {
      await updateDoc(doc(db, 'karyawan', editId), data)
      setEditId(null)
    } else {
      await addDoc(collection(db, 'karyawan'), { ...data, statusAktif: true })
    }
    setForm({ ...formKosong, kodeToko: tokoDefault })
  }

  const toggleStatus = async (id, statusSekarang) => {
    await updateDoc(doc(db, 'karyawan', id), { statusAktif: !statusSekarang })
  }

  const hapusKaryawan = async (id) => {
    await deleteDoc(doc(db, 'karyawan', id))
  }

  const aktif = daftarKaryawan.filter((k) => k.statusAktif)
  const nonaktif = daftarKaryawan.filter((k) => !k.statusAktif)
  const formatRupiah = (angka) => 'Rp ' + (angka || 0).toLocaleString('id-ID')

  return (
    <div className="p-8 max-w-3xl mx-auto">
      <h1 className="text-2xl font-bold mb-6">Master Data Karyawan</h1>

      <div className="bg-blue-50 border border-blue-200 rounded-lg p-4 mb-6 text-sm text-blue-800">
        <p className="font-semibold mb-1">Sistem Gaji Harian:</p>
        <ul className="list-disc list-inside flex flex-col gap-1">
          <li>Gaji = jumlah hari masuk × gaji harian</li>
          <li>Uang makan = jumlah hari masuk × uang makan/hari</li>
          <li>Bonus hari ke-7: 6 hari berturut-turut tanpa alpha/sakit → hari ke-7 dihitung masuk tanpa uang makan</li>
        </ul>
      </div>

      {/* Form Tambah / Edit */}
      <div className={`shadow rounded-lg p-6 mb-6 ${editId ? 'bg-yellow-50 border border-yellow-300' : 'bg-white'}`}>
        <h2 className="text-lg font-semibold mb-1">
          {editId ? '✏️ Edit Karyawan' : 'Tambah Karyawan'}
        </h2>
        {editId && (
          <p className="text-sm text-yellow-700 mb-4">
            Sedang mengedit data. Klik "Batal" untuk membatalkan.
          </p>
        )}

        <div className="flex flex-col gap-3 mt-3">
          <p className="text-sm font-semibold text-gray-500 uppercase tracking-wide">
            Data Pribadi
          </p>
          <div className="flex gap-3">
            <input name="nama" type="text" placeholder="Nama Lengkap"
              value={form.nama} onChange={handleChange}
              className="border rounded px-3 py-2 flex-1" />
            <input name="namaPanggilan" type="text" placeholder="Nama Panggilan"
              value={form.namaPanggilan} onChange={handleChange}
              className="border rounded px-3 py-2 w-36" />
          </div>
          <div className="flex gap-3">
            <input name="tempatLahir" type="text" placeholder="Tempat Lahir"
              value={form.tempatLahir} onChange={handleChange}
              className="border rounded px-3 py-2 flex-1" />
            <input name="tanggalLahir" type="date"
              value={form.tanggalLahir} onChange={handleChange}
              className="border rounded px-3 py-2 flex-1" />
          </div>
          <input name="noHp" type="text" placeholder="No HP"
            value={form.noHp} onChange={handleChange}
            className="border rounded px-3 py-2" />
          <input name="alamatRumah" type="text" placeholder="Alamat Rumah"
            value={form.alamatRumah} onChange={handleChange}
            className="border rounded px-3 py-2" />
          <select name="statusTinggal" value={form.statusTinggal}
            onChange={handleChange} className="border rounded px-3 py-2">
            {statusTinggalOptions.map((s) => (
              <option key={s} value={s}>{s}</option>
            ))}
          </select>

          <p className="text-sm font-semibold text-gray-500 uppercase tracking-wide mt-2">
            Data Pekerjaan
          </p>
          <select name="jabatan" value={form.jabatan}
            onChange={handleChange} className="border rounded px-3 py-2">
            {jabatanOptions.map((j) => (
              <option key={j} value={j}>{j}</option>
            ))}
          </select>
          <select name="role" value={form.role}
            onChange={handleChange} className="border rounded px-3 py-2">
            {roleOptions.map((r) => (
              <option key={r.value} value={r.value}>{r.label}</option>
            ))}
          </select>
          <select name="kodeToko" value={form.kodeToko}
            onChange={handleChange} className="border rounded px-3 py-2">
            {tokoUntukIsi(daftarToko, form.kodeToko).map((t) => (
              <option key={t.id} value={t.kode}>{t.kode} — {t.nama}</option>
            ))}
          </select>
          <div className="flex gap-3">
            <div className="flex-1">
              <label className="text-sm text-gray-500 mb-1 block">Gaji Harian (Rp)</label>
              <input name="gajiHarian" type="number" placeholder="contoh: 125000"
                value={form.gajiHarian} onChange={handleChange}
                className="border rounded px-3 py-2 w-full" />
            </div>
            <div className="flex-1">
              <label className="text-sm text-gray-500 mb-1 block">Uang Makan/Hari (Rp)</label>
              <input name="uangMakan" type="number" placeholder="contoh: 10000"
                value={form.uangMakan} onChange={handleChange}
                className="border rounded px-3 py-2 w-full" />
            </div>
          </div>

          <div className="flex gap-3 mt-2">
            <button onClick={simpan}
              className={`flex-1 text-white rounded px-4 py-2 ${editId ? 'bg-yellow-500 hover:bg-yellow-600' : 'bg-blue-600 hover:bg-blue-700'}`}>
              {editId ? 'Simpan Perubahan' : 'Tambah Karyawan'}
            </button>
            {editId && (
              <button onClick={batalEdit}
                className="flex-1 bg-gray-200 text-gray-700 rounded px-4 py-2 hover:bg-gray-300">
                Batal
              </button>
            )}
          </div>
        </div>
      </div>

      {/* Daftar Aktif */}
      <div className="bg-white shadow rounded-lg p-6 mb-6">
        <h2 className="text-lg font-semibold mb-4">Karyawan Aktif ({aktif.length})</h2>
        {aktif.length === 0 ? (
          <p className="text-gray-400">Belum ada karyawan aktif.</p>
        ) : (
          <ul className="flex flex-col gap-3">
            {aktif.map((k) => (
              <li key={k.id} className="border rounded px-4 py-3">
                <div className="flex justify-between items-start">
                  <div>
                    <p className="font-bold">
                      {k.nama}
                      {k.namaPanggilan && (
                        <span className="font-normal text-gray-400"> ({k.namaPanggilan})</span>
                      )}
                    </p>
                    <p className="text-sm text-gray-500">
                      {k.tempatLahir && k.tanggalLahir ? `${k.tempatLahir}, ${k.tanggalLahir} • ` : ''}
                      {k.jabatan} • {k.kodeToko}
                    </p>
                    <p className="text-sm text-gray-500">
                      {k.noHp} • {k.statusTinggal}
                    </p>
                    <p className="text-sm text-gray-500">{k.alamatRumah}</p>
                    <p className="text-sm text-gray-500 mt-1">
                      Gaji: {formatRupiah(k.gajiHarian)}/hari &nbsp;+&nbsp;
                      Makan: {formatRupiah(k.uangMakan)}/hari
                    </p>
                  </div>
                  <div className="flex flex-col gap-1 text-sm items-end">
                    <button onClick={() => mulaiEdit(k)}
                      className="text-blue-500 hover:text-blue-700">Edit</button>
                    <button onClick={() => toggleStatus(k.id, k.statusAktif)}
                      className="text-yellow-500 hover:text-yellow-700">Nonaktifkan</button>
                    <button onClick={() => hapusKaryawan(k.id)}
                      className="text-red-500 hover:text-red-700">Hapus</button>
                  </div>
                </div>
              </li>
            ))}
          </ul>
        )}
      </div>

      {/* Daftar Nonaktif */}
      {nonaktif.length > 0 && (
        <div className="bg-white shadow rounded-lg p-6">
          <h2 className="text-lg font-semibold mb-4 text-gray-400">
            Karyawan Nonaktif ({nonaktif.length})
          </h2>
          <ul className="flex flex-col gap-3">
            {nonaktif.map((k) => (
              <li key={k.id} className="border rounded px-4 py-3 opacity-50">
                <div className="flex justify-between items-start">
                  <div>
                    <p className="font-bold">
                      {k.nama}
                      {k.namaPanggilan && (
                        <span className="font-normal text-gray-400"> ({k.namaPanggilan})</span>
                      )}
                    </p>
                    <p className="text-sm text-gray-500">
                      {k.jabatan} • {k.kodeToko} • {k.statusTinggal}
                    </p>
                    <p className="text-sm text-gray-500">
                      Gaji: {formatRupiah(k.gajiHarian)}/hari
                    </p>
                  </div>
                  <div className="flex flex-col gap-1 text-sm items-end">
                    <button onClick={() => mulaiEdit(k)}
                      className="text-blue-500 hover:text-blue-700">Edit</button>
                    <button onClick={() => toggleStatus(k.id, k.statusAktif)}
                      className="text-green-500 hover:text-green-700">Aktifkan</button>
                  </div>
                </div>
              </li>
            ))}
          </ul>
        </div>
      )}
    </div>
  )
}