'use client'
import { useEffect, useRef, useState } from 'react'
import { opsiKelengkapan, bacaKelengkapan, tulisKelengkapan, UNIT_SAJA, KELOMPOK_TUNGGAL } from '@/lib/kelengkapan'

// Kelengkapan model dropdown (hemat tempat): tertutup = satu kotak berisi
// ringkasan pilihan; diketuk = daftar centang + kotak "Lainnya" opsional.
// "Unit saja" membatalkan pilihan lain; 1 SIM / 2 SIM saling meniadakan.
// Nilai disimpan sebagai teks "Charger, Tas" (sama seperti data lama).
export default function PilihKelengkapan({ jenisUnit, value, onChange, kelasPemicu = '' }) {
  const [awal] = useState(() => bacaKelengkapan(value, jenisUnit))
  const [dipilih, setDipilih] = useState(awal.dipilih)
  const [lain, setLain] = useState(awal.lain)
  const [buka, setBuka] = useState(false)
  const ref = useRef(null)
  const opsi = opsiKelengkapan(jenisUnit)
  const aktif = dipilih.filter((d) => opsi.includes(d))
  const ringkasan = tulisKelengkapan(aktif, lain)

  // Tutup bila mengetuk di luar dropdown. Pakai 'click' (bukan pointerdown):
  // tujuan ketukan sudah ditentukan sebelum daftar menutup, jadi ketukan tidak
  // "jatuh" ke latar popup saat tinggi popup mengecil.
  useEffect(() => {
    if (!buka) return
    const luar = (e) => { if (ref.current && !ref.current.contains(e.target)) setBuka(false) }
    document.addEventListener('click', luar, true)
    return () => document.removeEventListener('click', luar, true)
  }, [buka])

  const kirim = (d, l) => onChange(tulisKelengkapan(opsi.filter((o) => d.includes(o)), l))
  const tekan = (o) => {
    let d
    let l = lain
    if (aktif.includes(o)) d = aktif.filter((x) => x !== o)
    else if (o === UNIT_SAJA) { d = [UNIT_SAJA]; l = '' }
    else {
      const lawan = KELOMPOK_TUNGGAL.find((k) => k.includes(o)) || []
      d = [...aktif.filter((x) => x !== UNIT_SAJA && (x === o || !lawan.includes(x))), o]
    }
    setDipilih(d); setLain(l); kirim(d, l)
  }
  const ubahLain = (e) => {
    const l = e.target.value
    const d = l.trim() ? aktif.filter((x) => x !== UNIT_SAJA) : aktif
    setLain(l); setDipilih(d); kirim(d, l)
  }

  return (
    <div ref={ref} className="min-w-0">
      <button type="button" aria-expanded={buka} aria-haspopup="listbox" onClick={() => setBuka((b) => !b)}
        className={`${kelasPemicu} w-full flex items-center justify-between gap-2 text-left`}>
        <span className={`truncate ${ringkasan ? '' : 'text-gray-400'}`}>{ringkasan || 'Pilih kelengkapan'}</span>
        <svg viewBox="0 0 20 20" aria-hidden="true" className={`w-[1.1rem] h-[1.1rem] shrink-0 text-gray-400 transition-transform ${buka ? 'rotate-180' : ''}`}
          fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round"><path d="M6 8l4 4 4-4" /></svg>
      </button>
      {buka && (
        <div className="mt-1.5 rounded-lg border border-gray-200 bg-white shadow-md p-1.5" role="listbox" aria-multiselectable="true">
          {/* Satu kolom kalau sempit (HP), dua kolom kalau cukup lebar (desktop). */}
          <div className="grid grid-cols-[repeat(auto-fill,minmax(8.5rem,1fr))] gap-0.5">
            {opsi.map((o) => {
              const on = aktif.includes(o)
              return (
                <button key={o} type="button" role="option" aria-selected={on} onClick={() => tekan(o)}
                  className={`flex items-center gap-2 h-8 px-2 rounded-md text-left text-[14px] ${on ? 'bg-blue-50 text-blue-700 font-medium' : 'text-gray-700 active:bg-gray-100 hover:bg-gray-50'}`}>
                  <span aria-hidden="true" className={`w-4 h-4 shrink-0 rounded border flex items-center justify-center text-[11px] leading-none ${on ? 'bg-blue-600 border-blue-600 text-white' : 'border-gray-300 bg-white'}`}>{on ? '✓' : ''}</span>
                  <span className="truncate">{o}</span>
                </button>
              )
            })}
          </div>
          <input value={lain} onChange={ubahLain} placeholder="Lainnya (boleh kosong)" aria-label="Kelengkapan lainnya"
            className="mt-1.5 border border-gray-300 rounded-md px-2.5 py-1.5 leading-5 text-[14px] text-gray-900 placeholder:text-gray-400 bg-white w-full focus:outline-none focus:border-blue-500 focus:ring-2 focus:ring-blue-100" />
          <div className="flex justify-end mt-1">
            <button type="button" onClick={() => setBuka(false)} className="h-8 px-3 text-[14px] font-semibold text-blue-600">Selesai</button>
          </div>
        </div>
      )}
    </div>
  )
}
