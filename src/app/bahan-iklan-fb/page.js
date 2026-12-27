'use client'

import { waktuWIB } from '@/lib/tanggal'
import { useEffect, useState } from 'react'
import { useAuth } from '@/lib/auth'
import {
  subscribeBahanIklan,
  bacaGambarAsli,
  ambilBlobGambar,
  tambahBahanIklan,
  updateCaptionBahanIklan,
  hapusBahanIklan,
  srcGambar,
  jadikanPng,
} from '@/lib/bahanIklan'

// Tanggal upload dari createdAt Firestore, mis. "20 Des 2026, 00.38".
// Sesaat setelah disimpan, createdAt masih null sampai server mengisinya.
function formatTanggalUpload(createdAt) {
  if (!createdAt?.toDate) return 'Baru saja'
  return waktuWIB(createdAt.toDate(), {
    day: 'numeric',
    month: 'short',
    year: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
  })
}

// Tampilan gambar di kartu. Gambar diambil lewat API route; kalau gagal
// (misalnya file asli lebih dari ~4,5 MB, batas Vercel), diambil langsung dari
// Drive lewat Apps Script.
function GambarBahan({ item }) {
  const [src, setSrc] = useState(srcGambar(item))
  const [cadangan, setCadangan] = useState(false)

  useEffect(() => {
    return () => {
      if (src?.startsWith('blob:')) URL.revokeObjectURL(src)
    }
  }, [src])

  async function pakaiCadangan() {
    if (cadangan || !item.driveFileId) return
    setCadangan(true)
    try {
      setSrc(URL.createObjectURL(await ambilBlobGambar(item)))
    } catch {
      // biarkan kotak abu-abu kosong kalau tetap gagal
    }
  }

  return <img src={src} alt="Bahan iklan" onError={pakaiCadangan} className="absolute inset-0 w-full h-full object-contain" />
}

export default function BahanIklanFB() {
  const { user } = useAuth()
  const punyaAkses = user?.role === 'owner' || user?.role === 'manajemen'

  const [items, setItems] = useState([])
  const [showAdd, setShowAdd] = useState(false)
  const [gambarBaru, setGambarBaru] = useState(null)
  const [captionBaru, setCaptionBaru] = useState('')
  const [memproses, setMemproses] = useState(false)
  const [editing, setEditing] = useState(null) // { id, text }
  const [menyalin, setMenyalin] = useState(null)
  const [menyalinGambar, setMenyalinGambar] = useState(null)

  useEffect(() => {
    if (!punyaAkses) return
    const unsub = subscribeBahanIklan(setItems)
    return () => unsub()
  }, [punyaAkses])

  if (!user) return null

  if (!punyaAkses) {
    return (
      <div className="p-6 text-center text-gray-400 text-sm">
        Halaman ini khusus untuk Owner & Manajemen.
      </div>
    )
  }

  function bukaTambah() {
    setGambarBaru(null)
    setCaptionBaru('')
    setShowAdd(true)
  }

  async function pilihFile(e) {
    const file = e.target.files?.[0]
    if (!file) return
    setMemproses(true)
    try {
      setGambarBaru(await bacaGambarAsli(file))
    } catch (err) {
      alert(err.message)
      setGambarBaru(null)
    }
    setMemproses(false)
  }

  async function simpanBaru() {
    if (!gambarBaru) {
      alert('Pilih gambar dulu')
      return
    }
    setMemproses(true)
    try {
      await tambahBahanIklan({ gambar: gambarBaru, caption: captionBaru })
      setShowAdd(false)
    } catch (e) {
      alert('Gagal menyimpan: ' + e.message)
    }
    setMemproses(false)
  }

  async function simpanCaption() {
    try {
      await updateCaptionBahanIklan(editing.id, editing.text)
      setEditing(null)
    } catch (e) {
      alert('Gagal menyimpan caption: ' + e.message)
    }
  }

  async function salinCaption(item) {
    try {
      await navigator.clipboard.writeText(item.caption || '')
      setMenyalin(item.id)
      setTimeout(() => setMenyalin(null), 1500)
    } catch {
      alert('Gagal menyalin caption')
    }
  }

  // clipboard.write harus dipanggil langsung saat tombol diklik, selagi halaman
  // masih fokus. Gambar yang masih diambil diberikan sebagai Promise, jadi
  // browser menunggu gambarnya siap tanpa kehilangan izin salin.
  async function salinGambar(item) {
    const pngPromise = ambilBlobGambar(item).then(jadikanPng)
    try {
      await navigator.clipboard.write([new ClipboardItem({ 'image/png': pngPromise })])
    } catch {
      // Cadangan untuk browser yang belum mendukung Promise di ClipboardItem:
      // tunggu gambarnya siap, kembalikan fokus ke halaman, lalu coba lagi.
      try {
        const png = await pngPromise
        window.focus()
        await navigator.clipboard.write([new ClipboardItem({ 'image/png': png })])
      } catch (e) {
        const pesan = /focus/i.test(e?.message || '')
          ? 'klik di halaman ini dulu, lalu tekan Salin Gambar lagi'
          : e?.message || 'browser menolak menyalin gambar'
        alert('Gagal menyalin gambar: ' + pesan)
        return
      }
    }
    setMenyalinGambar(item.id)
    setTimeout(() => setMenyalinGambar(null), 1500)
  }

  async function handleHapus(item) {
    if (!confirm('Hapus bahan iklan ini?')) return
    try {
      await hapusBahanIklan(item)
    } catch (e) {
      alert('Gagal menghapus: ' + e.message)
    }
  }

  return (
    <div className="p-6">
      <div className="flex items-center justify-between flex-wrap gap-3 mb-4">
        <h2 className="text-base font-bold text-blue-900">Bahan Iklan FB</h2>
        <button
          onClick={bukaTambah}
          className="bg-blue-700 text-white rounded-lg px-4 py-2 text-sm font-semibold hover:bg-blue-800"
        >
          + Tambah Bahan
        </button>
      </div>

      {items.length === 0 ? (
        <div className="bg-white rounded-xl border border-gray-200 shadow-sm py-16 text-center text-gray-400 text-sm">
          Belum ada bahan iklan.
        </div>
      ) : (
        <div className="grid grid-cols-1 xl:grid-cols-2 gap-4">
          {items.map((item) => (
            <div key={item.id} className="bg-white rounded-xl border border-gray-200 shadow-sm overflow-hidden flex flex-col sm:flex-row">
              <div className="relative w-full aspect-square sm:w-72 sm:shrink-0 bg-gray-50"><GambarBahan item={item} /></div>
              <div className="flex-1 min-w-0 relative"><div className="p-3 flex flex-col gap-3 sm:absolute sm:inset-0 min-h-0">
                <p className="text-[11px] text-gray-400 shrink-0">Diunggah {formatTanggalUpload(item.createdAt)}</p>
                {editing?.id === item.id ? (
                  <>
                    <textarea
                      value={editing.text}
                      onChange={(e) => setEditing({ ...editing, text: e.target.value })}
                      rows={5}
                      className="w-full border border-gray-300 rounded-lg px-3 py-2 text-sm resize-none"
                    />
                    <div className="flex justify-end gap-2">
                      <button onClick={() => setEditing(null)} className="px-3 py-1.5 rounded-lg border border-gray-300 text-xs font-semibold">Batal</button>
                      <button onClick={simpanCaption} className="px-3 py-1.5 rounded-lg bg-blue-700 text-white text-xs font-semibold hover:bg-blue-800">Simpan</button>
                    </div>
                  </>
                ) : (
                  <div className="text-sm text-gray-700 whitespace-pre-wrap flex-1 min-h-0 overflow-y-auto pr-1">{item.caption || <span className="text-gray-400">Belum ada caption</span>}</div>
                )}
                {editing?.id !== item.id && (
                  <div className="flex flex-wrap gap-2">
                    <button
                      onClick={() => salinCaption(item)}
                      className="bg-blue-700 text-white rounded-lg px-3 py-1.5 text-xs font-semibold hover:bg-blue-800"
                    >
                      {menyalin === item.id ? 'Tersalin ✓' : 'Salin Caption'}
                    </button>
                    <button
                      onClick={() => salinGambar(item)}
                      className="border border-blue-300 text-blue-700 bg-white rounded-lg px-3 py-1.5 text-xs font-semibold hover:bg-blue-50"
                    >
                      {menyalinGambar === item.id ? 'Tersalin ✓' : 'Salin Gambar'}
                    </button>
                    <button
                      onClick={() => setEditing({ id: item.id, text: item.caption || '' })}
                      className="border border-gray-300 text-gray-600 bg-white rounded-lg px-3 py-1.5 text-xs font-semibold hover:bg-gray-50"
                    >
                      Edit Caption
                    </button>
                    <button
                      onClick={() => handleHapus(item)}
                      className="bg-red-600 text-white rounded-lg px-3 py-1.5 text-xs font-semibold hover:bg-red-700"
                    >
                      Hapus
                    </button>
                  </div>
                )}
              </div>
              </div>
            </div>
          ))}
        </div>
      )}

      {showAdd && (
        <div className="fixed inset-0 bg-slate-900/45 flex items-center justify-center z-50">
          <div className="bg-white rounded-xl p-6 w-[420px] max-w-[92vw] max-h-[calc(var(--layar)*0.88)] overflow-auto">
            <h3 className="font-bold text-blue-900 mb-3">Tambah Bahan Iklan</h3>

            <label className="block text-xs font-bold text-gray-500 mt-3 mb-1">Gambar</label>
            <input type="file" accept="image/*" onChange={pilihFile} className="w-full text-sm" />
            {memproses && <p className="text-xs text-gray-400 mt-2">Memproses gambar...</p>}
            {gambarBaru && (
              <img src={gambarBaru.dataUrl} alt="Pratinjau" className="w-full mt-3 rounded-lg border border-gray-200 object-contain" />
            )}

            <label className="block text-xs font-bold text-gray-500 mt-3 mb-1">Caption</label>
            <textarea
              value={captionBaru}
              onChange={(e) => setCaptionBaru(e.target.value)}
              rows={5}
              placeholder="Tulis caption iklan..."
              className="w-full border border-gray-300 rounded-lg px-3 py-2 text-sm resize-none"
            />

            <div className="flex justify-end gap-2 mt-5">
              <button onClick={() => setShowAdd(false)} className="px-4 py-2 rounded-lg border border-gray-300 text-sm font-semibold">Batal</button>
              <button
                onClick={simpanBaru}
                disabled={memproses}
                className="px-4 py-2 rounded-lg bg-blue-700 text-white text-sm font-semibold hover:bg-blue-800 disabled:opacity-50"
              >
                {memproses ? 'Menyimpan...' : 'Simpan'}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  )
}
