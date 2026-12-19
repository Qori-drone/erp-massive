'use client'

import { useEffect, useMemo, useState } from 'react'
import { useAuth } from '@/lib/auth'
import { subscribeGrup, tambahGrup, updateGrup, hapusGrup, rapikanLinkGrup } from '@/lib/medsosGrup'

const emptyForm = { nama: '', url: '', kategori: '', kelompok: '', catatan: '', anggota: '' }

const KELOMPOK_LIST = ['A', 'B', 'C']
// Pilihan jumlah grup per halaman; 0 = tampilkan semua
const OPSI_TAMPIL = [
  { value: 10, label: '10 grup' },
  { value: 20, label: '20 grup' },
  { value: 0, label: 'Semua' },
]
const KELOMPOK_WARNA = {
  A: 'bg-amber-100 text-amber-800',
  B: 'bg-sky-100 text-sky-800',
  C: 'bg-orange-100 text-orange-800',
}

const PEMOSTING_LIST = [
  { id: '100001529513330', nama: 'Qori Haqqun Nafi' },
  { id: '100004044710349', nama: 'Aisya Hanna' },
  { id: '100006030698196', nama: 'Hanna Aisya' },
]

function tanggalHariIni() {
  const d = new Date()
  const pad = (n) => String(n).padStart(2, '0')
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`
}

// Status "sudah posting" dianggap berlaku hanya untuk hari yang sama saat ditandai.
// Kalau sudah lewat hari, otomatis dianggap "Belum Diposting" lagi (tanpa perlu direset manual).
function sudahPostingHariIni(g) {
  return !!(g.sudahPosting && g.tanggalPosting === tanggalHariIni())
}

function formatAnggota(n) {
  const num = Number(n) || 0
  if (num >= 1000) {
    return `${(num / 1000).toLocaleString('id-ID', { maximumFractionDigits: 1 })} rb`
  }
  return num.toLocaleString('id-ID')
}

export default function PostinganFB() {
  const { user } = useAuth()
  const punyaAkses = user?.role === 'owner' || user?.role === 'manajemen'

  const [grup, setGrup] = useState([])
  const [search, setSearch] = useState('')
  const [kelompokFilter, setKelompokFilter] = useState('')
  const [statusFilter, setStatusFilter] = useState('aman')
  const [urutan, setUrutan] = useState('aktivitas_desc')
  const [pemosting, setPemosting] = useState(PEMOSTING_LIST[0].id)
  const [selectedIds, setSelectedIds] = useState(new Set())
  const [halaman, setHalaman] = useState({ kunci: '', nomor: 1 })
  const [perHalaman, setPerHalaman] = useState(0) // default: Semua

  const [showAdd, setShowAdd] = useState(false)
  const [form, setForm] = useState(emptyForm)
  const [saving, setSaving] = useState(false)

  const [editingId, setEditingId] = useState(null)
  const [editForm, setEditForm] = useState(emptyForm)

  const [catatanEdit, setCatatanEdit] = useState(null) // { id, text }
  const [catatanSaving, setCatatanSaving] = useState(false)

  useEffect(() => {
    if (!punyaAkses) return
    const unsub = subscribeGrup(setGrup)
    return () => unsub()
  }, [punyaAkses])

  const rows = useMemo(() => {
    const q = search.toLowerCase()
    const filtered = grup.filter((g) => {
      const matchQ = !q || (g.nama || '').toLowerCase().includes(q) || (g.catatan || '').toLowerCase().includes(q)
      const matchKelompok = !kelompokFilter || g.kelompok === kelompokFilter
      const bermasalah = !!(g.catatan && g.catatan.trim())
      const matchStatus = !statusFilter || (statusFilter === 'bermasalah' ? bermasalah : !bermasalah)
      return matchQ && matchKelompok && matchStatus
    })
    const sorted = [...filtered]
    if (urutan === 'anggota_desc') sorted.sort((a, b) => (b.anggota || 0) - (a.anggota || 0))
    else if (urutan === 'anggota_asc') sorted.sort((a, b) => (a.anggota || 0) - (b.anggota || 0))
    else if (urutan === 'aktivitas_desc') {
      const skor = { sangat_aktif: 3, aktif: 2, jarang: 1 }
      sorted.sort((a, b) => (skor[b.aktivitas] || 0) - (skor[a.aktivitas] || 0))
    }
    return sorted
  }, [grup, search, kelompokFilter, statusFilter, urutan])

  // ---------- Paginasi: jumlah grup per halaman bisa dipilih (10 / 20 / Semua) ----------
  // Kalau filter/pencarian/urutan/jumlah tampil berubah, kunci berubah -> otomatis kembali ke halaman 1
  const kunciFilter = [search, kelompokFilter, statusFilter, urutan, perHalaman].join('|')
  const PER_HALAMAN = perHalaman > 0 ? perHalaman : Math.max(rows.length, 1)
  const jumlahHalaman = Math.max(1, Math.ceil(rows.length / PER_HALAMAN))
  const halamanAktif = Math.min(halaman.kunci === kunciFilter ? halaman.nomor : 1, jumlahHalaman)
  const rowsHalaman = useMemo(
    () => rows.slice((halamanAktif - 1) * PER_HALAMAN, halamanAktif * PER_HALAMAN),
    [rows, halamanAktif, PER_HALAMAN]
  )

  function pindahHalaman(n) {
    const tujuan = Math.min(Math.max(1, n), jumlahHalaman)
    if (tujuan === halamanAktif) return
    setHalaman({ kunci: kunciFilter, nomor: tujuan })
    setSelectedIds(new Set()) // pilihan hanya berlaku untuk halaman yang sedang dibuka
  }

  async function submitAdd() {
    if (!form.nama.trim() || !form.url.trim()) {
      alert('Nama grup dan link wajib diisi')
      return
    }
    setSaving(true)
    try {
      await tambahGrup(form)
      setForm(emptyForm)
      setShowAdd(false)
    } catch (e) {
      alert('Gagal menyimpan: ' + e.message)
    }
    setSaving(false)
  }

  function openEdit(g) {
    setEditingId(g.id)
    setEditForm({
      nama: g.nama,
      url: g.url,
      kategori: g.kategori || '',
      kelompok: g.kelompok || '',
      catatan: g.catatan || '',
      anggota: g.anggota || '',
    })
  }

  async function submitEdit() {
    try {
      await updateGrup(editingId, { ...editForm, anggota: Number(editForm.anggota) || 0 })
      setEditingId(null)
    } catch (e) {
      alert('Gagal menyimpan: ' + e.message)
    }
  }

  async function handleDelete(id) {
    if (!confirm('Hapus link grup ini?')) return
    await hapusGrup(id)
  }

  function openCatatan(g) {
    setCatatanEdit({ id: g.id, text: g.catatan || '' })
  }

  async function submitCatatan() {
    setCatatanSaving(true)
    try {
      await updateGrup(catatanEdit.id, { catatan: catatanEdit.text.trim() })
      setCatatanEdit(null)
    } catch (e) {
      alert('Gagal menyimpan catatan: ' + e.message)
    }
    setCatatanSaving(false)
  }

  function toggleSelect(id) {
    setSelectedIds((s) => {
      const next = new Set(s)
      if (next.has(id)) next.delete(id)
      else next.add(id)
      return next
    })
  }

  function toggleSelectAll() {
    setSelectedIds((s) => {
      const semuaTerpilih = rowsHalaman.length > 0 && rowsHalaman.every((g) => s.has(g.id))
      if (semuaTerpilih) return new Set()
      return new Set(rowsHalaman.map((g) => g.id))
    })
  }

  function bukaSemuaGrup() {
    const dipilih = rows.filter((g) => selectedIds.has(g.id))
    if (!dipilih.length) {
      alert('Pilih dulu grup yang mau dibuka.')
      return
    }
    dipilih.forEach((g) => window.open(g.url, '_blank', 'noopener,noreferrer'))
  }

  function cekSemuaPostingan() {
    const dipilih = rows.filter((g) => selectedIds.has(g.id))
    if (!dipilih.length) {
      alert('Pilih dulu grup yang mau dicek postingannya.')
      return
    }
    dipilih.forEach((g) =>
      window.open(`${rapikanLinkGrup(g.url)}/user/${pemosting}`, '_blank', 'noopener,noreferrer')
    )
  }

  function togglePosting(g) {
    updateGrup(g.id, { sudahPosting: !sudahPostingHariIni(g), tanggalPosting: tanggalHariIni() })
  }

  async function resetStatusPosting() {
    const dipilih = rows.filter((g) => selectedIds.has(g.id) && sudahPostingHariIni(g))
    if (!dipilih.length) {
      alert('Pilih dulu grup yang statusnya mau direset.')
      return
    }
    if (!confirm(`Kembalikan status "Sudah Posting" menjadi "Belum Diposting" untuk ${dipilih.length} grup terpilih?`)) return
    await Promise.all(dipilih.map((g) => updateGrup(g.id, { sudahPosting: false })))
  }

  async function semuaPosted() {
    const dipilih = rows.filter((g) => selectedIds.has(g.id) && !sudahPostingHariIni(g))
    if (!dipilih.length) {
      alert('Pilih dulu grup yang mau ditandai Sudah Posting.')
      return
    }
    await Promise.all(dipilih.map((g) => updateGrup(g.id, { sudahPosting: true, tanggalPosting: tanggalHariIni() })))
  }

  async function hapusSemuaTerpilih() {
    const dipilih = rows.filter((g) => selectedIds.has(g.id))
    if (!dipilih.length) {
      alert('Pilih dulu grup yang mau dihapus.')
      return
    }
    if (!confirm(`Hapus ${dipilih.length} grup terpilih? Tindakan ini tidak bisa dibatalkan.`)) return
    await Promise.all(dipilih.map((g) => hapusGrup(g.id)))
    setSelectedIds((s) => {
      const next = new Set(s)
      dipilih.forEach((g) => next.delete(g.id))
      return next
    })
  }

  if (!user) return null

  if (!punyaAkses) {
    return (
      <div className="p-6 text-center text-gray-400 text-sm">
        Halaman ini khusus untuk Owner & Manajemen.
      </div>
    )
  }

  return (
    <div className="flex flex-col p-6" style={{ height: '100vh' }}>
      <div className="flex items-center justify-between flex-wrap gap-3 mb-4 shrink-0">
        <h2 className="text-base font-bold text-blue-900">Postingan FB</h2>
        <div className="flex items-end gap-2 flex-wrap">
          <div className="flex flex-col gap-1">
            <label className="text-[10px] font-semibold text-gray-400 px-0.5">&nbsp;</label>
            <input
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Cari nama grup..."
              className="border border-gray-300 rounded-lg px-3 py-2 text-sm"
            />
          </div>
          <div className="flex flex-col gap-1">
            <label className="text-[10px] font-semibold text-gray-400 px-0.5">Kategori</label>
            <select value={kelompokFilter} onChange={(e) => setKelompokFilter(e.target.value)} className="border border-gray-300 rounded-lg px-3 py-2 text-sm">
              <option value="">Semua (A/B/C)</option>
              {KELOMPOK_LIST.map((k) => (
                <option key={k} value={k}>Kategori {k}</option>
              ))}
            </select>
          </div>
          <div className="flex flex-col gap-1">
            <label className="text-[10px] font-semibold text-gray-400 px-0.5">Status Grup</label>
            <select value={statusFilter} onChange={(e) => setStatusFilter(e.target.value)} className="border border-gray-300 rounded-lg px-3 py-2 text-sm">
              <option value="">Semua</option>
              <option value="aman">Aman</option>
              <option value="bermasalah">Bermasalah</option>
            </select>
          </div>
          <div className="flex flex-col gap-1">
            <label className="text-[10px] font-semibold text-gray-400 px-0.5">Urutkan dari</label>
            <select value={urutan} onChange={(e) => setUrutan(e.target.value)} className="border border-gray-300 rounded-lg px-3 py-2 text-sm">
              <option value="anggota_desc">Anggota: Terbanyak</option>
              <option value="anggota_asc">Anggota: Tersedikit</option>
              <option value="aktivitas_desc">Paling Aktif</option>
            </select>
          </div>
          <div className="flex flex-col gap-1">
            <label className="text-[10px] font-semibold text-gray-400 px-0.5">Tampilkan</label>
            <select
              value={perHalaman}
              onChange={(e) => { setPerHalaman(Number(e.target.value)); setSelectedIds(new Set()) }}
              className="border border-gray-300 rounded-lg px-3 py-2 text-sm"
            >
              {OPSI_TAMPIL.map((o) => (
                <option key={o.value} value={o.value}>{o.label}</option>
              ))}
            </select>
          </div>
          <div className="flex flex-col gap-1">
            <label className="text-[10px] font-semibold text-gray-400 px-0.5">Akun Pemosting</label>
            <select value={pemosting} onChange={(e) => setPemosting(e.target.value)} className="border border-gray-300 rounded-lg px-3 py-2 text-sm">
              {PEMOSTING_LIST.map((p) => (
                <option key={p.id} value={p.id}>{p.nama}</option>
              ))}
            </select>
          </div>
          <div className="flex flex-col gap-1">
            <label className="text-[10px] font-semibold text-gray-400 px-0.5">&nbsp;</label>
            <button
              onClick={() => { setForm(emptyForm); setShowAdd(true) }}
              className="bg-blue-700 text-white rounded-lg px-4 py-2 text-sm font-semibold hover:bg-blue-800"
            >
              + Tambah Grup FB
            </button>
          </div>
        </div>
      </div>

      {rows.length === 0 ? (
        <div className="bg-white rounded-xl border border-gray-200 shadow-sm py-16 text-center text-gray-400">
          Belum ada link grup yang disematkan.
        </div>
      ) : (
        <div className="flex flex-col flex-1 min-h-0">
          <div className="flex items-center gap-3 flex-wrap mb-3 bg-blue-50 border border-blue-100 rounded-lg px-3 py-2 shrink-0">
            <label className="flex items-center gap-1.5 text-xs font-semibold text-gray-700">
              <input
                type="checkbox"
                checked={rowsHalaman.length > 0 && rowsHalaman.every((g) => selectedIds.has(g.id))}
                onChange={toggleSelectAll}
              />
              {perHalaman > 0 ? 'Pilih Semua (halaman ini)' : 'Pilih Semua'}
            </label>
            <span className="text-xs text-gray-500">{selectedIds.size} dipilih</span>
            <div className="flex-1" />
            <button
              onClick={bukaSemuaGrup}
              className="bg-blue-700 text-white rounded-lg px-3 py-1.5 text-xs font-semibold hover:bg-blue-800"
            >
              Buka Grup ↗
            </button>
            <button
              onClick={cekSemuaPostingan}
              className="border border-blue-300 text-blue-700 bg-white rounded-lg px-3 py-1.5 text-xs font-semibold hover:bg-blue-50"
            >
              Cek Postingan ↗
            </button>
            <button
              onClick={semuaPosted}
              className="bg-green-600 text-white rounded-lg px-3 py-1.5 text-xs font-semibold hover:bg-green-700"
            >
              Sudah Posting
            </button>
            <button
              onClick={resetStatusPosting}
              className="border border-gray-300 text-gray-600 bg-white rounded-lg px-3 py-1.5 text-xs font-semibold hover:bg-gray-50"
            >
              Reset Status Posting
            </button>
            <button
              onClick={hapusSemuaTerpilih}
              className="bg-red-600 text-white rounded-lg px-3 py-1.5 text-xs font-semibold hover:bg-red-700"
            >
              Hapus Grup
            </button>
          </div>
          <div className="bg-white rounded-xl border border-gray-200 shadow-sm divide-y divide-gray-100 flex-1 min-h-0 overflow-y-auto pr-1">
          {rowsHalaman.map((g) => (
            <div
              key={g.id}
              className={`relative pl-4 pr-4 py-3 flex flex-col lg:flex-row lg:items-center gap-3 transition-colors ${
                g.catatan && g.catatan.trim() ? 'bg-red-50 hover:bg-red-100' : 'hover:bg-gray-50'
              }`}
            >
              <span
                className={`absolute top-2 right-3 text-[10px] font-bold whitespace-nowrap ${
                  sudahPostingHariIni(g) ? 'text-green-600' : 'text-gray-400'
                }`}
              >
                {sudahPostingHariIni(g) ? 'Sudah Posting' : 'Belum Diposting'}
              </span>
              <div className="flex items-start gap-3 flex-1 min-w-0">
                <input
                  type="checkbox"
                  checked={selectedIds.has(g.id)}
                  onChange={() => toggleSelect(g.id)}
                  className="mt-1 shrink-0"
                />
                <div
                  className="flex-1 min-w-0 cursor-pointer"
                  onClick={() => openCatatan(g)}
                  title={g.catatan ? g.catatan : 'Belum ada catatan (klik untuk menambah)'}
                >
                  <div className="flex items-center gap-1.5 min-w-0">
                    <h3 className="font-bold text-blue-900 text-sm leading-snug truncate">{g.nama}</h3>
                  </div>
                  <div className="flex items-center gap-1.5 flex-wrap mt-1">
                    {g.kelompok && (
                      <span className={`shrink-0 text-[10px] font-bold px-2 py-0.5 rounded-full ${KELOMPOK_WARNA[g.kelompok] || 'bg-gray-100 text-gray-600'}`}>Kategori {g.kelompok}</span>
                    )}
                    {g.kategori && (
                      <span className="shrink-0 bg-blue-50 text-blue-700 text-[10px] font-bold px-2 py-0.5 rounded-full">{g.kategori}</span>
                    )}
                    <span className="text-xs font-semibold text-gray-600 flex items-center gap-1">
                      👥 {formatAnggota(g.anggota)} anggota
                    </span>
                    {g.aktivitas && (
                      <span
                        className={`text-[10px] font-bold px-2 py-0.5 rounded-full ${
                          g.aktivitas === 'sangat_aktif'
                            ? 'bg-red-50 text-red-600'
                            : g.aktivitas === 'aktif'
                            ? 'bg-blue-50 text-blue-700'
                            : 'bg-gray-100 text-gray-500'
                        }`}
                      >
                        {g.aktivitas === 'sangat_aktif' ? '🔥 Sangat Aktif' : g.aktivitas === 'aktif' ? 'Aktif' : 'Jarang Aktif'}
                      </span>
                    )}
                  </div>
                </div>
              </div>
            </div>
          ))}
          </div>
          {jumlahHalaman > 1 && (
            <div className="flex items-center justify-between gap-3 flex-wrap mt-3 shrink-0">
              <span className="text-xs text-gray-500">
                Menampilkan {(halamanAktif - 1) * PER_HALAMAN + 1}–{Math.min(halamanAktif * PER_HALAMAN, rows.length)} dari {rows.length} grup
              </span>
              <div className="flex items-center gap-1">
                <button
                  onClick={() => pindahHalaman(halamanAktif - 1)}
                  disabled={halamanAktif === 1}
                  className="border border-gray-300 bg-white rounded-lg px-3 py-1.5 text-xs font-semibold text-gray-600 hover:bg-gray-50 disabled:opacity-40 disabled:cursor-not-allowed"
                >
                  ‹ Sebelumnya
                </button>
                {Array.from({ length: jumlahHalaman }, (_, i) => i + 1).map((n) => (
                  <button
                    key={n}
                    onClick={() => pindahHalaman(n)}
                    className={`min-w-[2rem] rounded-lg px-2.5 py-1.5 text-xs font-semibold ${
                      n === halamanAktif
                        ? 'bg-blue-700 text-white'
                        : 'border border-gray-300 bg-white text-gray-600 hover:bg-gray-50'
                    }`}
                  >
                    {n}
                  </button>
                ))}
                <button
                  onClick={() => pindahHalaman(halamanAktif + 1)}
                  disabled={halamanAktif === jumlahHalaman}
                  className="border border-gray-300 bg-white rounded-lg px-3 py-1.5 text-xs font-semibold text-gray-600 hover:bg-gray-50 disabled:opacity-40 disabled:cursor-not-allowed"
                >
                  Berikutnya ›
                </button>
              </div>
            </div>
          )}
        </div>
      )}

      {/* Modal Edit Catatan */}
      {catatanEdit && (
        <div className="fixed inset-0 bg-slate-900/45 flex items-center justify-center z-50">
          <div className="bg-white rounded-xl p-6 w-[380px] max-w-[92vw]">
            <h3 className="font-bold text-blue-900 mb-3">Catatan Grup</h3>
            <textarea
              value={catatanEdit.text}
              onChange={(e) => setCatatanEdit({ ...catatanEdit, text: e.target.value })}
              placeholder="Tulis catatan tentang grup ini..."
              rows={5}
              autoFocus
              className="w-full border border-gray-300 rounded-lg px-3 py-2 text-sm resize-none"
            />
            <div className="flex justify-end gap-2 mt-4">
              <button onClick={() => setCatatanEdit(null)} className="px-4 py-2 rounded-lg border border-gray-300 text-sm font-semibold">Batal</button>
              <button onClick={submitCatatan} disabled={catatanSaving} className="px-4 py-2 rounded-lg bg-blue-700 text-white text-sm font-semibold hover:bg-blue-800 disabled:opacity-50">
                {catatanSaving ? 'Menyimpan...' : 'Simpan'}
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Modal Tambah */}
      {showAdd && (
        <div className="fixed inset-0 bg-slate-900/45 flex items-center justify-center z-50">
          <div className="bg-white rounded-xl p-6 w-[420px] max-w-[92vw] max-h-[88vh] overflow-auto">
            <h3 className="font-bold text-blue-900 mb-3">Tambah Link Grup</h3>

            <label className="block text-xs font-bold text-gray-500 mt-3 mb-1">Nama Grup</label>
            <input value={form.nama} onChange={(e) => setForm({ ...form, nama: e.target.value })} placeholder="mis. INFO PUCANG GADING" className="w-full border border-gray-300 rounded-lg px-3 py-2 text-sm" />

            <label className="block text-xs font-bold text-gray-500 mt-3 mb-1">Link Grup</label>
            <input value={form.url} onChange={(e) => setForm({ ...form, url: e.target.value })} placeholder="https://www.facebook.com/groups/..." className="w-full border border-gray-300 rounded-lg px-3 py-2 text-sm" />

            <label className="block text-xs font-bold text-gray-500 mt-3 mb-1">Kategori (opsional)</label>
            <input value={form.kategori} onChange={(e) => setForm({ ...form, kategori: e.target.value })} placeholder="mis. Pucang Gading" className="w-full border border-gray-300 rounded-lg px-3 py-2 text-sm" />

            <label className="block text-xs font-bold text-gray-500 mt-3 mb-1">Kategori A/B/C (opsional)</label>
            <select value={form.kelompok} onChange={(e) => setForm({ ...form, kelompok: e.target.value })} className="w-full border border-gray-300 rounded-lg px-3 py-2 text-sm">
              <option value="">Belum dikategorikan</option>
              {KELOMPOK_LIST.map((k) => (
                <option key={k} value={k}>Kategori {k}</option>
              ))}
            </select>

            <label className="block text-xs font-bold text-gray-500 mt-3 mb-1">Jumlah Anggota</label>
            <input type="number" value={form.anggota} onChange={(e) => setForm({ ...form, anggota: e.target.value })} placeholder="mis. 4000" className="w-full border border-gray-300 rounded-lg px-3 py-2 text-sm" />

            <label className="block text-xs font-bold text-gray-500 mt-3 mb-1">Catatan (opsional)</label>
            <input value={form.catatan} onChange={(e) => setForm({ ...form, catatan: e.target.value })} placeholder="Catatan tambahan" className="w-full border border-gray-300 rounded-lg px-3 py-2 text-sm" />

            <div className="flex justify-end gap-2 mt-5">
              <button onClick={() => setShowAdd(false)} className="px-4 py-2 rounded-lg border border-gray-300 text-sm font-semibold">Batal</button>
              <button onClick={submitAdd} disabled={saving} className="px-4 py-2 rounded-lg bg-blue-700 text-white text-sm font-semibold hover:bg-blue-800 disabled:opacity-50">
                {saving ? 'Menyimpan...' : 'Simpan'}
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Modal Edit */}
      {editingId && (
        <div className="fixed inset-0 bg-slate-900/45 flex items-center justify-center z-50">
          <div className="bg-white rounded-xl p-6 w-[420px] max-w-[92vw] max-h-[88vh] overflow-auto">
            <h3 className="font-bold text-blue-900 mb-3">Edit Link Grup</h3>

            <label className="block text-xs font-bold text-gray-500 mt-3 mb-1">Nama Grup</label>
            <input value={editForm.nama} onChange={(e) => setEditForm({ ...editForm, nama: e.target.value })} className="w-full border border-gray-300 rounded-lg px-3 py-2 text-sm" />

            <label className="block text-xs font-bold text-gray-500 mt-3 mb-1">Link Grup</label>
            <input value={editForm.url} onChange={(e) => setEditForm({ ...editForm, url: e.target.value })} className="w-full border border-gray-300 rounded-lg px-3 py-2 text-sm" />

            <label className="block text-xs font-bold text-gray-500 mt-3 mb-1">Kategori</label>
            <input value={editForm.kategori} onChange={(e) => setEditForm({ ...editForm, kategori: e.target.value })} className="w-full border border-gray-300 rounded-lg px-3 py-2 text-sm" />

            <label className="block text-xs font-bold text-gray-500 mt-3 mb-1">Kategori A/B/C (opsional)</label>
            <select value={editForm.kelompok} onChange={(e) => setEditForm({ ...editForm, kelompok: e.target.value })} className="w-full border border-gray-300 rounded-lg px-3 py-2 text-sm">
              <option value="">Belum dikategorikan</option>
              {KELOMPOK_LIST.map((k) => (
                <option key={k} value={k}>Kategori {k}</option>
              ))}
            </select>

            <label className="block text-xs font-bold text-gray-500 mt-3 mb-1">Jumlah Anggota</label>
            <input type="number" value={editForm.anggota} onChange={(e) => setEditForm({ ...editForm, anggota: e.target.value })} className="w-full border border-gray-300 rounded-lg px-3 py-2 text-sm" />

            <label className="block text-xs font-bold text-gray-500 mt-3 mb-1">Catatan</label>
            <input value={editForm.catatan} onChange={(e) => setEditForm({ ...editForm, catatan: e.target.value })} className="w-full border border-gray-300 rounded-lg px-3 py-2 text-sm" />

            <div className="flex justify-end gap-2 mt-5">
              <button onClick={() => setEditingId(null)} className="px-4 py-2 rounded-lg border border-gray-300 text-sm font-semibold">Batal</button>
              <button onClick={submitEdit} className="px-4 py-2 rounded-lg bg-blue-700 text-white text-sm font-semibold hover:bg-blue-800">Simpan</button>
            </div>
          </div>
        </div>
      )}
    </div>
  )
}
