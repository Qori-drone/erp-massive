'use client'

// Penentuan Gaji (owner): gaji tiap karyawan sebulan. Kehadiran diambil dari
// Presensi, prestasi dari rekap margin. Rumus: lib/gaji.js.
import { useState } from 'react'
import { db } from '@/lib/firebase'
import { doc, setDoc } from 'firebase/firestore'
import { bulanWIB } from '@/lib/tanggal'
import { formatPerforma } from '@/lib/gaji'
import { Lembar, angka, formatRp, labelBulan, useKhususOwner } from '../pribadi/_ui/umum'
import { JudulBulan, useDataGaji } from '../_gaji/umum'

const Baris = ({ label, ket, nilai, tebal }) => (
  <div className="py-2 flex items-baseline justify-between gap-3">
    <span className={`min-w-0 text-sm ${tebal ? 'font-semibold text-gray-900' : 'text-gray-500'}`}>{label}{ket && <span className="block text-xs font-normal text-gray-400">{ket}</span>}</span>
    <span className={`shrink-0 text-sm tabular-nums text-gray-900 ${tebal ? 'font-semibold' : ''}`}>{nilai}</span>
  </div>
)
const kelasInput = 'w-full min-w-0 h-11 px-3 rounded-xl border border-gray-300 bg-white text-[15px] text-gray-900 outline-none focus:border-blue-500'
const Uang = ({ label, nilai, onUbah, mati }) => (
  <label className={`block ${mati ? 'opacity-40' : ''}`}>
    <span className="mb-1 block text-[13px] text-gray-500">{label}</span>
    <input inputMode="numeric" disabled={mati} aria-label={label} placeholder="0" value={angka(nilai) ? angka(nilai).toLocaleString('id-ID') : ''} onChange={(e) => onUbah(angka(e.target.value))} className={`${kelasInput} tabular-nums`} />
  </label>
)

function LembarGaji({ k, bulan, onTutup }) {
  const [f, setF] = useState(null) // null = melihat, isi = mengubah
  const [sibuk, setSibuk] = useState(false)
  const mulaiUbah = () => setF({ gajiHarian: k.aturan.gajiHarian, uangMakan: k.aturan.uangMakan, borongan: k.aturan.borongan || 0, bagiHasil: k.aturan.bagiHasil || 0, bonus: [0, 1, 2].map((i) => ({ nominal: 0, ket: '', ...(k.aturan.bonus?.[i] || {}) })) })
  const simpan = async () => {
    setSibuk(true)
    const isi = { gajiHarian: angka(f.gajiHarian), uangMakan: angka(f.uangMakan), borongan: angka(f.borongan), bagiHasil: Math.min(100, angka(f.bagiHasil)), bonus: f.bonus.map((b) => ({ nominal: angka(b.nominal), ket: b.ket.trim() })).filter((b) => b.nominal || b.ket) }
    try { await setDoc(doc(db, 'gajiBulan', bulan), { bulan, karyawan: { [k.id]: isi } }, { merge: true }); setF(null) } catch (e) { alert('Gagal menyimpan: ' + e.message) } finally { setSibuk(false) }
  }
  const ubahBonus = (i, x) => setF((p) => ({ ...p, bonus: p.bonus.map((b, j) => (j === i ? { ...b, ...x } : b)) }))
  return (
    <Lembar judul={k.nama} onTutup={() => !sibuk && onTutup()} tinggi="h-[36rem]" bawah={f ? (
      <div className="flex gap-2">
        <button type="button" onClick={() => setF(null)} disabled={sibuk} className="h-12 px-5 rounded-xl bg-gray-100 text-sm font-medium text-gray-600">Batal</button>
        <button type="button" onClick={simpan} disabled={sibuk} className="flex-1 h-12 rounded-xl bg-blue-600 text-sm font-semibold text-white disabled:opacity-40">{sibuk ? 'Menyimpan…' : 'Simpan'}</button>
      </div>
    ) : <button type="button" onClick={mulaiUbah} className="w-full h-12 rounded-xl bg-blue-600 text-sm font-semibold text-white">{k.aturan.bagiHasil ? 'Tambah bonus / ubah' : 'Ubah gaji & bonus'}</button>}>
      {f ? (
        <div className="flex flex-col gap-3.5">
          <div className="grid grid-cols-2 gap-2">
            <Uang label="Gaji per hari" mati={!!f.borongan} nilai={f.gajiHarian} onUbah={(v) => setF((p) => ({ ...p, gajiHarian: v }))} />
            <Uang label="Uang makan per hari" mati={!!f.borongan} nilai={f.uangMakan} onUbah={(v) => setF((p) => ({ ...p, uangMakan: v }))} />
          </div>
          <div className="grid grid-cols-2 gap-2">
            <Uang label="Borongan per bulan" nilai={f.borongan} onUbah={(v) => setF((p) => ({ ...p, borongan: v }))} />
            <Uang label="Bagi hasil margin (%)" nilai={f.bagiHasil} onUbah={(v) => setF((p) => ({ ...p, bagiHasil: v }))} />
          </div>
          {f.bonus.map((b, i) => (
            <div key={i} className="grid grid-cols-2 gap-2 items-end">
              <Uang label={`Bonus ${i + 1}`} nilai={b.nominal} onUbah={(v) => ubahBonus(i, { nominal: v })} />
              <input aria-label={`Keterangan bonus ${i + 1}`} placeholder="Keterangan" value={b.ket} onChange={(e) => ubahBonus(i, { ket: e.target.value })} className={kelasInput} />
            </div>
          ))}
        </div>
      ) : (
        <>
          <p className="text-xs text-gray-400">Total gaji {labelBulan(bulan)}</p>
          <p data-total className="text-2xl font-bold tabular-nums text-gray-900">{formatRp(k.total)}</p>
          <div className="mt-2 divide-y divide-gray-100">
            {/* Anak magang (bagi hasil) tidak punya gaji pokok & uang makan. */}
            {!!k.borongan && <Baris label="Gaji borongan" ket="Sebulan penuh" nilai={formatRp(k.gajiPokok)} />}
            {!!k.borongan && <Baris label="Bonus margin" ket={k.bonusMargin ? `Kelebihan ${formatRp(k.margin - k.batasBonus)} ÷ 3,5` : `Mulai dari margin ${formatRp(k.batasBonus)}`} nilai={formatRp(k.bonusMargin)} />}
            {!k.borongan && (!!k.aturan.gajiHarian || !k.aturan.bagiHasil) && <Baris label="Gaji pokok" ket={`${k.poin} hari × ${formatRp(k.aturan.gajiHarian)}`} nilai={formatRp(k.gajiPokok)} />}
            {!k.borongan && (!!k.aturan.uangMakan || !k.aturan.bagiHasil) && <Baris label="Uang makan" ket={`${k.makan} hari × ${formatRp(k.aturan.uangMakan)}`} nilai={formatRp(k.uangMakan)} />}
            {!!k.aturan.bagiHasil && <Baris label="Bagi hasil" ket={`${k.aturan.bagiHasil}% × ${formatRp(k.margin)}`} nilai={formatRp(k.bagiHasil)} />}
            {(k.aturan.bonus || []).map((b, i) => <Baris key={i} label="Bonus" ket={b.ket} nilai={formatRp(b.nominal)} />)}
            <Baris label="Kasbon" nilai={k.kasbon ? `- ${formatRp(k.kasbon)}` : formatRp(0)} />
            <Baris label="Dibawa saat gajian" nilai={formatRp(k.saatGajian)} tebal />
            <Baris label="Prestasi" ket="Margin yang dicapai" nilai={formatRp(k.margin)} />
            <Baris label="Performa" ket="Prestasi dibagi total gaji" nilai={formatPerforma(k.performa)} tebal />
          </div>
        </>
      )}
    </Lembar>
  )
}

export default function PenentuanGajiPage() {
  const owner = useKhususOwner()
  const [bulan, setBulan] = useState(() => bulanWIB())
  const [buka, setBuka] = useState('')
  const { memuat, baris } = useDataGaji(owner, bulan)
  if (!owner) return null
  const total = baris.reduce((s, k) => s + k.total, 0)
  const terbuka = baris.find((k) => k.id === buka)
  return (
    <div className="px-3 py-3 md:p-8 md:max-w-2xl md:mx-auto">
      <h1 className="hidden md:block mb-5 text-2xl font-bold text-gray-900">Penentuan Gaji</h1>
      <div className="bg-white rounded-xl">
        <JudulBulan bulan={bulan} onGanti={setBulan} />
        <div className="px-3.5 pb-3.5">
          <p className="text-xs text-gray-400">{bulan === bulanWIB() ? 'Total gaji sampai hari ini' : 'Total gaji'}</p>
          <p data-total-bulan className="text-2xl font-bold tabular-nums text-gray-900">{memuat ? '…' : formatRp(total)}</p>
        </div>
      </div>
      {memuat ? <p className="py-10 text-center text-sm text-gray-400">Memuat…</p>
        : baris.length === 0 ? <p className="py-10 text-center text-sm text-gray-400">Belum ada data di {labelBulan(bulan)}.</p>
          : (
            <ul className="mt-3 bg-white rounded-xl overflow-hidden divide-y divide-gray-100">
              {baris.map((k) => (
                <li key={k.id} data-gaji={k.id}>
                  <button type="button" onClick={() => setBuka(k.id)} className="w-full px-3.5 py-3 flex items-center justify-between gap-3 text-left active:bg-gray-50">
                    <span className="min-w-0">
                      <span className="block truncate text-sm font-medium text-gray-900">{k.nama}</span>
                      <span className="block text-xs text-gray-400">{k.borongan ? 'Borongan' : `${k.poin} hari`} · Performa {formatPerforma(k.performa)}</span>
                    </span>
                    <span className="shrink-0 text-sm font-semibold tabular-nums text-gray-900">{formatRp(k.total)}</span>
                  </button>
                </li>
              ))}
            </ul>
          )}
      {terbuka && <LembarGaji key={`${terbuka.id}-${bulan}`} k={terbuka} bulan={bulan} onTutup={() => setBuka('')} />}
    </div>
  )
}
