'use client'
import { useState } from 'react'
import { opsiKelengkapan, bacaKelengkapan, tulisKelengkapan, UNIT_SAJA } from '@/lib/kelengkapan'

// Kelengkapan dipilih lewat tombol (tanpa mengetik). "Unit saja" membatalkan
// pilihan lain; "+ Lainnya" membuka kotak kecil untuk barang yang jarang dibawa.
// Nilai disimpan sebagai teks "Charger, Tas" (sama seperti data lama).
export default function PilihKelengkapan({ jenisUnit, value, onChange }) {
  const [awal] = useState(() => bacaKelengkapan(value, jenisUnit))
  const [dipilih, setDipilih] = useState(awal.dipilih)
  const [lain, setLain] = useState(awal.lain)
  const [bukaLain, setBukaLain] = useState(!!awal.lain)
  const opsi = opsiKelengkapan(jenisUnit)
  const aktif = dipilih.filter((d) => opsi.includes(d))

  const kirim = (d, l) => onChange(tulisKelengkapan(opsi.filter((o) => d.includes(o)), l))
  const tekan = (o) => {
    let d
    if (aktif.includes(o)) d = aktif.filter((x) => x !== o)
    else if (o === UNIT_SAJA) { d = [UNIT_SAJA]; setLain(''); setBukaLain(false) }
    else d = [...aktif.filter((x) => x !== UNIT_SAJA), o]
    setDipilih(d)
    kirim(d, o === UNIT_SAJA && !aktif.includes(o) ? '' : lain)
  }
  const ubahLain = (e) => {
    const l = e.target.value
    const d = l.trim() ? aktif.filter((x) => x !== UNIT_SAJA) : aktif
    setLain(l); setDipilih(d); kirim(d, l)
  }

  const kelasChip = (on) => `inline-flex items-center gap-1 h-8 px-3 rounded-full border text-[13px] font-medium transition-colors ${
    on ? 'bg-blue-50 border-blue-500 text-blue-700' : 'bg-white border-gray-300 text-gray-700'
  }`
  return (
    <div className="flex flex-col gap-2">
      <div className="flex flex-wrap gap-1.5">
        {opsi.map((o) => {
          const on = aktif.includes(o)
          return (
            <button key={o} type="button" aria-pressed={on} onClick={() => tekan(o)} className={kelasChip(on)}>
              {on && <span aria-hidden="true">✓</span>}{o}
            </button>
          )
        })}
        <button type="button" aria-pressed={bukaLain} onClick={() => setBukaLain((b) => !b)} className={kelasChip(bukaLain && !!lain.trim())}>
          {bukaLain ? '− Lainnya' : '+ Lainnya'}
        </button>
      </div>
      {bukaLain && (
        <input value={lain} onChange={ubahLain} placeholder="Barang lain, pisahkan dengan koma" aria-label="Kelengkapan lainnya"
          className="border border-gray-300 rounded-lg px-3 py-1.5 leading-5 text-[15px] text-gray-900 placeholder:text-gray-400 bg-white w-full focus:outline-none focus:border-blue-500 focus:ring-2 focus:ring-blue-100" />
      )}
    </div>
  )
}
