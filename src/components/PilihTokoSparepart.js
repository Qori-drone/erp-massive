'use client'

// Memilih tempat belanja sparepart (toko langganan, marketplace, orang umum, dll); yang belum ada cukup ditulis sekali.
import { useEffect, useState } from 'react'
import { createPortal } from 'react-dom'
import { KUNCI_TOKO_SPAREPART, muatTambahan, rapikan, samakan, tambahPilihan, tokoSparepartDari } from '@/lib/daftarUnit'

export default function PilihTokoSparepart({ judul = 'Toko sparepart', onPilih, onTutup }) {
  const [daftar, setDaftar] = useState(null)
  const [cari, setCari] = useState('')
  const [sibuk, setSibuk] = useState(false)
  useEffect(() => { muatTambahan().then((t) => setDaftar(tokoSparepartDari(t))).catch(() => setDaftar([])) }, [])
  const q = samakan(cari)
  const tampil = (daftar || []).filter((x) => !q || samakan(x).includes(q))
  const baru = q && daftar && !daftar.some((x) => samakan(x) === q) ? rapikan(cari) : ''
  const pilih = (x) => { onPilih(x); onTutup() }
  const tambah = async () => {
    setSibuk(true)
    try { await tambahPilihan(KUNCI_TOKO_SPAREPART, baru); pilih(baru) } catch (e) { setSibuk(false); alert('Gagal menyimpan: ' + e.message) }
  }
  return createPortal(
    <div className="fixed inset-0 z-[120] bg-black/50 flex items-end md:items-center md:justify-center" onClick={(e) => { e.stopPropagation(); onTutup() }}>
      <div role="dialog" aria-label="Pilih toko sparepart" onClick={(e) => e.stopPropagation()}
        className="w-full md:max-w-md h-[70dvh] flex flex-col bg-white rounded-t-3xl md:rounded-2xl shadow-2xl px-4 pt-4 pb-[calc(1rem+env(safe-area-inset-bottom))]">
        <div className="shrink-0 mb-3 flex items-center">
          <p className="flex-1 text-[16px] font-semibold text-gray-900">{judul}</p>
          <button type="button" onClick={onTutup} aria-label="Tutup pilihan" className="w-8 h-8 rounded-full bg-gray-100 text-gray-500">✕</button>
        </div>
        <input type="search" value={cari} maxLength={40} onChange={(e) => setCari(e.target.value)} placeholder="Cari atau tulis yang baru" aria-label="Cari toko sparepart" className="shrink-0 h-11 mb-3 px-3.5 rounded-xl bg-gray-100 outline-none" />
        <div className="flex-1 min-h-0 overflow-y-auto overscroll-contain">
          {!daftar && <p className="py-8 text-center text-sm text-gray-400">Memuat…</p>}
          <div className="grid grid-cols-2 gap-1.5">{tampil.map((x) => <button key={x} type="button" onClick={() => pilih(x)} className="min-w-0 min-h-11 px-2 py-1.5 rounded-xl bg-gray-100 text-[14px] leading-tight text-gray-800 break-words active:bg-gray-200">{x}</button>)}</div>
          {daftar?.length === 0 && !baru && <p className="py-6 text-center text-sm text-gray-400">Belum ada toko. Tulis namanya di kolom cari.</p>}
          {baru && <button type="button" disabled={sibuk} onClick={tambah} className="mt-3 w-full px-3 py-2.5 rounded-xl border border-dashed border-gray-300 text-left text-sm text-blue-600 disabled:opacity-40">+ Tambah “{baru}”</button>}
        </div>
      </div>
    </div>, document.body)
}
