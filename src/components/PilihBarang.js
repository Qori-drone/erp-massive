'use client'

// Memilih nama sparepart tanpa mengetik: jenis -> merek -> tipe (boleh lebih dari
// satu) -> varian. Daftarnya di lib/daftarUnit.js. Tinggi lembar selalu sama.
import { useEffect, useState } from 'react'
import { LAPTOP_DULU, TANPA_MEREK, TIPE_HP, TIPE_LAPTOP, merekDari, muatDaftarBarang, rapikan, samakan, susunNama, tambahJenis, tambahTipe, tipeDari, umumDari, varianUntuk } from '@/lib/daftarUnit'

const kelasChip = 'min-w-0 min-h-11 px-2 py-1.5 rounded-xl bg-gray-100 text-[14px] leading-tight text-gray-800 break-words active:bg-gray-200'

export default function PilihBarang({ jenisAwal = '', onPilih, onTutup }) {
  const [data, setData] = useState(null)
  const [gagal, setGagal] = useState(false)
  const [jenis, setJenis] = useState(jenisAwal)
  const [merek, setMerek] = useState('')
  const [untuk, setUntuk] = useState([]) // [{ merek, tipe }]
  const [varian, setVarian] = useState([])
  const [cari, setCari] = useState('')
  const [sibuk, setSibuk] = useState(false)
  useEffect(() => { muatDaftarBarang().then(setData).catch(() => setGagal(true)) }, [])

  const langkah = !jenis ? 'jenis' : !merek ? 'merek' : 'tipe'
  const tambahan = data?.tambahan || []
  const pakai = (nama) => { onPilih({ nama, jenis }); onTutup() }
  const kembali = () => {
    setCari('')
    if (langkah === 'tipe') { setMerek(''); return }
    setJenis(''); setUntuk([]); setVarian([])
  }
  const alih = (tipe) => {
    setUntuk((p) => (p.some((u) => u.merek === merek && u.tipe === tipe) ? p.filter((u) => u.merek !== merek || u.tipe !== tipe) : [...p, { merek, tipe }]))
    setCari('')
  }

  const umum = jenis ? umumDari(jenis, tambahan) : []
  const lain = merekDari(tambahan)
  const kelompokMerek = [['HP', Object.keys(TIPE_HP)], ['Laptop', Object.keys(TIPE_LAPTOP)]]
  if (LAPTOP_DULU.includes(jenis)) kelompokMerek.reverse()
  if (lain.length) kelompokMerek.push(['Lainnya', lain])
  const tanpaMerek = TANPA_MEREK.includes(jenis)

  const q = samakan(cari)
  const saring = (daftar) => daftar.filter((x) => !q || samakan(x).includes(q))
  const semua = langkah === 'jenis' ? data?.jenis || [] : langkah === 'tipe' ? tipeDari(merek, tambahan) : tanpaMerek ? umum : [...new Set(kelompokMerek.flatMap(([, m]) => m))]
  const baru = q && data && !semua.some((x) => samakan(x) === q) ? rapikan(cari) : ''
  const tambah = async () => {
    setSibuk(true)
    try {
      if (langkah === 'jenis') { setData(await tambahJenis(baru)); setJenis(baru) }
      else if (langkah === 'tipe') { setData(await tambahTipe(merek, baru)); alih(baru) }
      else if (tanpaMerek) { await tambahTipe(`=${jenis}`, baru); pakai(susunNama(jenis, baru)); return }
      else { setData(await tambahTipe('*', baru)); setMerek(baru) }
      setCari('')
    } catch (e) { alert('Gagal menyimpan: ' + e.message) }
    setSibuk(false)
  }
  const nama = untuk.length ? susunNama(jenis, null, untuk, varian) : ''
  const judul = langkah === 'jenis' ? 'Jenis barang' : langkah === 'merek' ? jenis : `${jenis} ${merek}`
  const petunjuk = { jenis: 'Cari jenis barang', merek: tanpaMerek ? `Cari ${jenis}` : 'Cari merek', tipe: `Cari tipe ${merek}` }[langkah]

  return (
    <div className="fixed inset-0 z-[90] bg-black/50 flex items-end md:items-center md:justify-center" onClick={onTutup}>
      <div role="dialog" aria-label="Pilih barang" onClick={(e) => e.stopPropagation()}
        className="w-full md:max-w-md h-[85dvh] flex flex-col bg-white rounded-t-3xl md:rounded-2xl shadow-2xl px-4 pt-4 pb-[calc(1rem+env(safe-area-inset-bottom))]">
        <div className="shrink-0 flex items-center gap-1 mb-3">
          {langkah !== 'jenis' && <button type="button" onClick={kembali} aria-label="Kembali" className="shrink-0 w-9 h-9 -ml-2 rounded-full text-xl text-gray-500 active:bg-gray-100">‹</button>}
          <p className="flex-1 min-w-0 truncate text-[16px] font-semibold text-gray-900">{judul}</p>
          <button type="button" onClick={onTutup} aria-label="Tutup pilihan" className="shrink-0 w-8 h-8 rounded-full bg-gray-100 text-gray-500">✕</button>
        </div>
        <input type="search" value={cari} maxLength={40} onChange={(e) => setCari(e.target.value)} placeholder={petunjuk} aria-label="Cari pilihan"
          className="shrink-0 h-11 px-3.5 rounded-xl bg-gray-100 outline-none" />

        <div className="mt-3 flex-1 min-h-0 overflow-y-auto overscroll-contain">
          {gagal ? <p className="py-10 text-center text-sm text-red-600">Daftar gagal dimuat. Periksa koneksi lalu buka lagi.</p> : !data ? <p className="py-10 text-center text-sm text-gray-400">Memuat…</p> : <>
            {langkah === 'jenis' && <div className="grid grid-cols-2 gap-1.5">{saring(semua).map((j) => <button key={j} type="button" onClick={() => { setJenis(j); setCari('') }} className={kelasChip}>{j}</button>)}</div>}
            {langkah === 'merek' && tanpaMerek && <div className="grid grid-cols-2 gap-1.5">{saring(umum).map((u) => <button key={u} type="button" onClick={() => pakai(susunNama(jenis, u))} className={kelasChip}>{u}</button>)}</div>}
            {langkah === 'merek' && !tanpaMerek && <>
              {kelompokMerek.map(([g, daftar]) => saring(daftar).length > 0 && (
                <div key={g} role="group" aria-label={`Merek ${g}`} className="mb-3">
                  <p className="mb-1.5 text-xs font-medium text-gray-500">{g}</p>
                  <div className="grid grid-cols-3 gap-1.5">{saring(daftar).map((m) => (
                    <button key={m} type="button" onClick={() => { setMerek(m); setCari('') }} className={`${kelasChip} ${untuk.some((u) => u.merek === m) ? 'ring-2 ring-blue-500' : ''}`}>{m}</button>
                  ))}</div>
                </div>
              ))}
              {untuk.length === 0 && saring([...umum, 'Semua tipe']).length > 0 && <div role="group" aria-label="Umum" className="mb-1">
                <p className="mb-1.5 text-xs font-medium text-gray-500">Tidak terikat tipe</p>
                <div className="grid grid-cols-2 gap-1.5">{saring([...umum, 'Semua tipe']).map((u) => <button key={u} type="button" onClick={() => pakai(susunNama(jenis, u === 'Semua tipe' ? 'Universal' : u))} className={kelasChip}>{u}</button>)}</div>
              </div>}
            </>}
            {langkah === 'tipe' && <div className="grid grid-cols-3 gap-1.5">{saring(semua).map((t) => {
              const kena = untuk.some((u) => u.merek === merek && u.tipe === t)
              return <button key={t} type="button" role="checkbox" aria-checked={kena} onClick={() => alih(t)} className={kena ? `${kelasChip} bg-blue-600! text-white! font-medium` : kelasChip}>{t}</button>
            })}</div>}
            {baru && <button type="button" disabled={sibuk} onClick={tambah} className="mt-3 w-full px-3 py-2.5 rounded-xl border border-dashed border-gray-300 text-left text-sm text-blue-600 disabled:opacity-40">+ Tambah “{baru}”<span className="block text-xs text-gray-400">Belum ada di daftar. Periksa ejaannya dulu.</span></button>}
          </>}
        </div>

        {langkah !== 'jenis' && !tanpaMerek && (
          <div className="shrink-0 pt-3">
            <div role="group" aria-label="Varian" className={`mb-2 flex gap-1.5 overflow-x-auto ${untuk.length ? '' : 'invisible'}`}>
              {varianUntuk(jenis).map((v) => (
                <button key={v} type="button" aria-pressed={varian.includes(v)} onClick={() => setVarian((p) => (p.includes(v) ? p.filter((x) => x !== v) : [...p, v]))}
                  className={`shrink-0 h-9 px-3 rounded-full text-[13px] ${varian.includes(v) ? 'bg-blue-600 text-white font-medium' : 'bg-gray-100 text-gray-600'}`}>{v}</button>
              ))}
            </div>
            <p data-nama-barang className={`h-10 flex items-center text-[14px] leading-tight ${nama ? 'font-medium text-gray-900' : 'text-gray-400'}`}><span className="line-clamp-2">{nama || 'Boleh pilih lebih dari satu tipe.'}</span></p>
            <button type="button" disabled={!nama} onClick={() => pakai(nama)} className="mt-1 w-full h-12 rounded-xl bg-blue-600 text-white font-semibold disabled:opacity-40">Pilih</button>
          </div>
        )}
      </div>
    </div>
  )
}
