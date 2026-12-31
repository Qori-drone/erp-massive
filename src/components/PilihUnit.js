'use client'

// Memilih unit atau sparepart langkah demi langkah, tanpa mengetik.
//   untuk="unit" : kategori -> merk -> seri                        -> { jenisUnit, merk }
//   untuk="stok" : kategori -> tipe pekerjaan -> sparepart -> universal / spesifik
//                  -> (merk -> seri, boleh lebih dari satu) -> keterangan
// Daftarnya di lib/daftarUnit.js. Tinggi lembar selalu sama.
import { useEffect, useState } from 'react'
import { createPortal } from 'react-dom'
import { JENIS_UNIT, TIPE_PEKERJAAN, kunciMerk, kunciSeri, kunciSparepart, kunciUkuran, merkDari, muatTambahan, rapikan, samakan, seriDari, sparepartDari, susunNama, tambahPilihan, ukuranDari } from '@/lib/daftarUnit'

const kelasChip = 'min-w-0 min-h-11 px-2 py-1.5 rounded-xl bg-gray-100 text-[14px] leading-tight text-gray-800 break-words active:bg-gray-200'
const kelasPilih = `${kelasChip} bg-blue-600! text-white! font-medium`
const diam = (e) => e.stopPropagation()

export default function PilihUnit({ untuk, onPilih, onTutup }) {
  const stok = untuk === 'stok'
  const [tambahan, setTambahan] = useState(null)
  const [gagal, setGagal] = useState(false)
  const [jenis, setJenis] = useState('')
  const [pekerjaan, setPekerjaan] = useState('')
  const [daftarPart, setDaftarPart] = useState(null)
  const [part, setPart] = useState('')
  const [cara, setCara] = useState('') // universal | spesifik
  const [ukuran, setUkuran] = useState('')
  const [merk, setMerk] = useState('')
  const [dipilih, setDipilih] = useState([]) // [{ merk, seri }]
  const [keterangan, setKeterangan] = useState('')
  const [cari, setCari] = useState('')
  const [sibuk, setSibuk] = useState(false)
  useEffect(() => { muatTambahan().then(setTambahan).catch(() => setGagal(true)) }, [])

  const langkah = !jenis ? 'jenis' : stok && !pekerjaan ? 'pekerjaan' : stok && !part ? 'part' : stok && !cara ? 'cara' : cara === 'universal' ? 'ukuran' : !merk ? 'merk' : 'seri'
  const daftarMerk = jenis && tambahan ? merkDari(jenis, tambahan) : []
  const satuMerk = daftarMerk.length === 1 // iPhone, MacBook: langsung ke seri
  const maju = (aksi) => { aksi(); setCari('') }

  const pilihJenis = (j) => maju(() => {
    setJenis(j)
    const m = merkDari(j, tambahan)
    if (!stok && m.length === 1) setMerk(m[0])
  })
  const pilihPekerjaan = (p) => maju(() => {
    setPekerjaan(p); setDaftarPart(null)
    sparepartDari(jenis, p, tambahan).then(setDaftarPart).catch(() => setGagal(true))
  })
  const pilihCara = (c) => maju(() => { setCara(c); if (c === 'spesifik' && satuMerk) setMerk(daftarMerk[0]) })
  const pilihSeri = (seri) => {
    if (!stok) { onPilih({ jenisUnit: jenis, merk: [merk, seri].filter(Boolean).join(' ') }); onTutup(); return }
    setDipilih((p) => (p.some((u) => u.merk === merk && u.seri === seri) ? p.filter((u) => u.merk !== merk || u.seri !== seri) : [...p, { merk, seri }]))
    setCari('')
  }
  const kembali = () => maju(() => {
    if (langkah === 'pekerjaan') setJenis('')
    else if (langkah === 'part') setPekerjaan('')
    else if (langkah === 'cara') setPart('')
    else if (langkah === 'ukuran') { setCara(''); setUkuran('') }
    else if (langkah === 'seri' && !satuMerk) setMerk('')
    else { setMerk(''); setDipilih([]); if (stok) setCara(''); else setJenis('') }
  })

  const daftar = !tambahan ? [] : {
    jenis: JENIS_UNIT, pekerjaan: TIPE_PEKERJAAN, part: daftarPart || [], cara: [], merk: daftarMerk,
    ukuran: ukuranDari(jenis, part, tambahan), seri: seriDari(jenis, merk, tambahan),
  }[langkah]
  const bisaCari = ['part', 'merk', 'seri', 'ukuran'].includes(langkah)
  const q = samakan(cari)
  const tampil = q ? daftar.filter((x) => samakan(x).includes(q)) : daftar
  const siap = tambahan && (langkah !== 'part' || daftarPart)
  const baru = bisaCari && siap && q && !daftar.some((x) => samakan(x) === q) ? rapikan(cari) : ''
  const tambah = async () => {
    setSibuk(true)
    try {
      const kunci = { part: () => kunciSparepart(jenis, pekerjaan), merk: () => kunciMerk(jenis), seri: () => kunciSeri(jenis, merk), ukuran: () => kunciUkuran(part) }[langkah]()
      setTambahan(await tambahPilihan(kunci, baru))
      ketuk(baru)
    } catch (e) { alert('Gagal menyimpan: ' + e.message) }
    setSibuk(false)
  }
  const ketuk = (x) => ({
    jenis: pilihJenis, pekerjaan: pilihPekerjaan, seri: pilihSeri,
    part: (p) => maju(() => setPart(p)), merk: (m) => maju(() => setMerk(m)), ukuran: (u) => maju(() => setUkuran(u === ukuran ? '' : u)),
  })[langkah](x)

  const universal = cara === 'universal'
  const nama = stok && (universal || dipilih.length) ? susunNama({ part, universal, ukuran, untuk: dipilih, keterangan }) : ''
  const selesai = () => { onPilih({ nama, part, jenisUnit: jenis, universal }); onTutup() }
  const judul = { jenis: 'Pilih kategori', pekerjaan: 'Tipe pekerjaan', part: 'Pilih sparepart', cara: 'Untuk unit apa?', ukuran: 'Universal', merk: 'Pilih merk', seri: 'Pilih seri' }[langkah]
  const jejak = [jenis, pekerjaan, part, langkah === 'seri' && merk].filter(Boolean).join(' › ')
  const petunjuk = { part: 'Cari sparepart', merk: 'Cari merk', seri: `Cari seri ${merk}`, ukuran: 'Cari ukuran / jenis' }[langkah]
  const terpilih = (x) => (langkah === 'seri' ? dipilih.some((u) => u.merk === merk && u.seri === x) : langkah === 'ukuran' ? ukuran === x : langkah === 'merk' && dipilih.some((u) => u.merk === x))
  const kosong = { part: 'Belum ada sparepart untuk pekerjaan ini. Tulis di kolom cari untuk menambah.', seri: 'Belum ada daftar serinya. Tulis di kolom cari untuk menambah.', ukuran: 'Tidak ada pilihan ukuran.' }[langkah]

  return createPortal(
    <div className="fixed inset-0 z-[120] bg-black/50 flex items-end md:items-center md:justify-center"
      onClick={(e) => { diam(e); onTutup() }} onTouchStart={diam} onTouchMove={diam} onTouchEnd={diam} onPointerDown={diam} onPointerMove={diam} onPointerUp={diam}>
      <div role="dialog" aria-label={stok ? 'Pilih barang' : 'Pilih unit'} onClick={diam}
        className="w-full md:max-w-md h-[85dvh] flex flex-col bg-white rounded-t-3xl md:rounded-2xl shadow-2xl px-4 pt-4 pb-[calc(1rem+env(safe-area-inset-bottom))]">
        <div className="shrink-0 h-11 mb-3 flex items-center gap-1">
          {langkah !== 'jenis' && <button type="button" onClick={kembali} aria-label="Kembali" className="shrink-0 w-9 h-9 -ml-2 rounded-full text-xl text-gray-500 active:bg-gray-100">‹</button>}
          <div className="flex-1 min-w-0">
            <p className="truncate text-[16px] font-semibold text-gray-900">{judul}</p>
            {jejak && <p className="truncate text-xs text-gray-500">{jejak}</p>}
          </div>
          <button type="button" onClick={onTutup} aria-label="Tutup pilihan" className="shrink-0 w-8 h-8 rounded-full bg-gray-100 text-gray-500">✕</button>
        </div>
        {bisaCari && (
          <input type="search" value={cari} maxLength={40} onChange={(e) => setCari(e.target.value)} placeholder={petunjuk} aria-label="Cari pilihan"
            className="shrink-0 h-11 mb-3 px-3.5 rounded-xl bg-gray-100 outline-none" />
        )}

        <div className="flex-1 min-h-0 overflow-y-auto overscroll-contain">
          {gagal ? <p className="py-10 text-center text-sm text-red-600">Daftar gagal dimuat. Periksa koneksi lalu buka lagi.</p> : !siap ? <p className="py-10 text-center text-sm text-gray-400">Memuat…</p> : langkah === 'cara' ? (
            <div className="flex flex-col gap-2">
              {[['universal', 'Universal', 'Bisa dipakai banyak unit'], ['spesifik', 'Spesifik', 'Hanya untuk merk dan seri tertentu']].map(([k, label, ket]) => (
                <button key={k} type="button" onClick={() => pilihCara(k)} aria-label={label} className={`${kelasChip} px-4! py-3! text-left`}><span className="block text-[15px] font-medium">{label}</span><span className="block mt-0.5 text-[13px] text-gray-500">{ket}</span></button>
              ))}
            </div>
          ) : <>
            <div className={`grid gap-1.5 ${['merk', 'seri'].includes(langkah) ? 'grid-cols-3' : 'grid-cols-2'}`}>
              {tampil.map((x) => <button key={x} type="button" aria-pressed={terpilih(x)} onClick={() => ketuk(x)} className={terpilih(x) ? kelasPilih : kelasChip}>{x}</button>)}
            </div>
            {!daftar.length && !baru && kosong && <p className="py-4 text-center text-sm text-gray-400">{kosong}</p>}
            {baru && <button type="button" disabled={sibuk} onClick={tambah} className="mt-3 w-full px-3 py-2.5 rounded-xl border border-dashed border-gray-300 text-left text-sm text-blue-600 disabled:opacity-40">+ Tambah “{baru}”<span className="block text-xs text-gray-400">Belum ada di daftar. Periksa ejaannya dulu.</span></button>}
            {!stok && langkah === 'seri' && !q && <button type="button" onClick={() => pilihSeri('')} className="mt-3 w-full py-2.5 text-sm text-gray-500">Seri tidak diketahui</button>}
          </>}
        </div>

        {stok && ['merk', 'seri', 'ukuran'].includes(langkah) && (
          <div className="shrink-0 pt-3">
            <input value={keterangan} maxLength={60} onChange={(e) => setKeterangan(e.target.value)} placeholder="Keterangan tambahan (opsional)" aria-label="Keterangan tambahan"
              className="w-full h-11 px-3.5 rounded-xl border border-gray-300 text-gray-900 outline-none focus:border-blue-500" />
            <p data-nama-barang className={`mt-1 h-10 flex items-center text-[14px] leading-tight ${nama ? 'font-medium text-gray-900' : 'text-gray-400'}`}><span className="line-clamp-2">{nama || 'Boleh pilih lebih dari satu seri.'}</span></p>
            <button type="button" disabled={!nama} onClick={selesai} className="mt-1 w-full h-12 rounded-xl bg-blue-600 text-white font-semibold disabled:opacity-40">Pilih</button>
          </div>
        )}
      </div>
    </div>, document.body)
}
