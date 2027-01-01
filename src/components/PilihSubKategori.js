'use client'

// Memilih sub kategori pekerjaan (permintaan owner, 2 Jan 2027): dikelompokkan
// menurut tindakannya (Ganti, Beli, Jasa pasang, …) dan nama di tombolnya
// dipendekkan ("Ganti Baterai CMOS" -> "Baterai CMOS"). Yang disimpan tetap nama
// lengkapnya, jadi data lama & saran stok tidak terpengaruh.
import { useState } from 'react'
import { createPortal } from 'react-dom'

// [judul, pola, yang dibuang dari nama di tombol]
const KELOMPOK = [
  ['Ganti', /^ganti\b/i, /^ganti\s+/i],
  ['Beli', /^beli\b/i, /^beli\s+/i],
  ['Tambah & upgrade', /^(tambah|upgrade)\b/i, /^(tambah|upgrade)\s+/i],
  ['Jasa pasang', /^jasa\b/i, /^jasa\s+(pasang\s+)?/i],
  ['Perbaikan', /^(repair|perbaikan|jumper)\b/i, /^(repair|perbaikan)\s+/i],
  ['Pembersihan', /^(pembersihan|(full )?cleaning)\b/i, /^pembersihan\s+/i],
  ['Lepas & lem', /^(lepas|lem)\b/i],
  ['Pengecekan', /^pengecekan\b/i, /^pengecekan\s+/i],
  ['Install & aktivasi', /^(install|aktivasi|update|restore|flash)\b/i],
  ['Buka kunci', /^(bypass|lupa|hapus password)\b/i],
]
const LAIN = 'Lainnya'
const rapi = (s) => String(s || '').replace(/\s+/g, ' ').trim()

export const kelompokkanSub = (daftar) => {
  const isi = Object.fromEntries([...KELOMPOK.map(([j]) => j), LAIN].map((j) => [j, []]))
  daftar.forEach((nilai) => {
    const nama = rapi(nilai)
    const [judul, , buang] = KELOMPOK.find(([, pola]) => pola.test(nama)) || [LAIN]
    const pendek = (buang ? nama.replace(buang, '') : nama).replace(/\bram\b/i, 'RAM')
    isi[judul].push({ nilai, nama, pendek: pendek.charAt(0).toUpperCase() + pendek.slice(1) })
  })
  // "Lain-lain" selalu paling akhir.
  const urut = (a, b) => (a.nama === 'Lain-lain') - (b.nama === 'Lain-lain') || a.pendek.localeCompare(b.pendek, 'id', { numeric: true })
  return Object.entries(isi).filter(([, l]) => l.length).map(([judul, l]) => [judul, l.sort(urut)])
}

const diam = (e) => e.stopPropagation()

export default function PilihSubKategori({ kategori, daftar, nilai, onPilih, onTutup }) {
  const [cari, setCari] = useState('')
  const q = cari.trim().toLowerCase()
  const kelompok = kelompokkanSub(daftar).map(([j, l]) => [j, l.filter((x) => !q || x.nama.toLowerCase().includes(q) || j.toLowerCase().includes(q))]).filter(([, l]) => l.length)
  const pilih = (x) => { onPilih(x); onTutup() }
  return createPortal(
    <div className="fixed inset-0 z-[120] bg-black/50 flex items-end md:items-center md:justify-center"
      onClick={(e) => { diam(e); onTutup() }} onTouchStart={diam} onTouchMove={diam} onTouchEnd={diam} onPointerDown={diam} onPointerMove={diam} onPointerUp={diam}>
      <div role="dialog" aria-label="Pilih sub kategori" onClick={diam}
        className="w-full md:max-w-md h-[85dvh] flex flex-col bg-white rounded-t-3xl md:rounded-2xl shadow-2xl px-4 pt-4 pb-[calc(1rem+env(safe-area-inset-bottom))]">
        <div className="shrink-0 h-11 mb-3 flex items-center gap-1">
          <div className="flex-1 min-w-0">
            <p className="truncate text-[16px] font-semibold text-gray-900">Sub kategori</p>
            <p className="truncate text-xs text-gray-500">{kategori}</p>
          </div>
          {nilai && <button type="button" onClick={() => pilih('')} className="shrink-0 h-9 px-3 text-[13px] text-gray-500">Kosongkan</button>}
          <button type="button" onClick={onTutup} aria-label="Tutup pilihan" className="shrink-0 w-8 h-8 rounded-full bg-gray-100 text-gray-500">✕</button>
        </div>
        <input type="search" value={cari} maxLength={40} onChange={(e) => setCari(e.target.value)} placeholder="Cari, misal: baterai" aria-label="Cari sub kategori"
          className="shrink-0 h-11 mb-1 px-3.5 rounded-xl bg-gray-100 text-gray-900 outline-none" />
        <div className="flex-1 min-h-0 overflow-y-auto overscroll-contain">
          {kelompok.map(([judul, isi]) => (
            <section key={judul} aria-label={judul} className="pt-3">
              <p className="mb-1.5 px-0.5 text-[13px] font-semibold text-gray-500">{judul}</p>
              <div className="grid grid-cols-2 gap-1.5">
                {isi.map((x) => (
                  <button key={x.nilai} type="button" aria-label={x.nama} aria-pressed={x.nilai === nilai} onClick={() => pilih(x.nilai)}
                    className={`min-w-0 min-h-11 px-3 py-1.5 rounded-xl text-left text-[14px] leading-tight break-words ${x.nilai === nilai ? 'bg-blue-600 text-white font-medium' : 'bg-gray-100 text-gray-800 active:bg-gray-200'}`}>{x.pendek}</button>
                ))}
              </div>
            </section>
          ))}
          {kelompok.length === 0 && <p className="py-10 text-center text-sm text-gray-400">Tidak ditemukan.</p>}
        </div>
      </div>
    </div>, document.body)
}
