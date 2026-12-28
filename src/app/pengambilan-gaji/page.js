'use client'

// Pengambilan Gaji (owner): kasbon & gaji yang sudah diserahkan ke karyawan,
// beserta sisa haknya (total gaji dari Penentuan Gaji). Rumus: lib/gaji.js.
import { useEffect, useState } from 'react'
import { db } from '@/lib/firebase'
import { addDoc, collection, deleteDoc, deleteField, doc, updateDoc } from 'firebase/firestore'
import { bulanWIB, tanggalWIB } from '@/lib/tanggal'
import { KATEGORI_AMBIL } from '@/lib/gaji'
import { Lembar, angka, formatRp, geserBulan, labelBulan, labelTanggal, useKhususOwner } from '../pribadi/_ui/umum'
import { BULAN_AWAL, JudulBulan, namaRapi, useDataGaji } from '../_gaji/umum'

const kelasInput = 'w-full min-w-0 h-11 px-3 rounded-xl border border-gray-300 bg-white text-[15px] text-gray-900 outline-none focus:border-blue-500'

function LembarAmbil({ awal, penerima, onTutup, onTersimpan }) {
  const [f, setF] = useState(awal)
  const [sibuk, setSibuk] = useState(false)
  const ubah = (x) => setF((p) => ({ ...p, ...x }))
  const bisa = angka(f.nominal) > 0 && f.idKaryawan && f.tanggal && !sibuk
  const bulanTanggal = (f.tanggal || tanggalWIB()).slice(0, 7)
  const pilihanBulan = [...new Set([bulanTanggal, geserBulan(bulanTanggal, -1), f.bulan])].filter((b) => b >= BULAN_AWAL).sort().reverse()
  const jalankan = async (fn) => {
    setSibuk(true)
    try { await fn(); onTutup() } catch (e) { alert('Gagal menyimpan: ' + e.message); setSibuk(false) }
  }
  const simpan = () => bisa && jalankan(async () => {
    const data = {
      tanggal: f.tanggal, bulan: f.bulan, idKaryawan: f.idKaryawan, nama: penerima.find((p) => p.id === f.idKaryawan)?.nama || f.nama || '',
      kategori: f.kategori, nominal: angka(f.nominal), keterangan: (f.keterangan || '').trim(),
    }
    if (awal.id) await updateDoc(doc(db, 'ambilGaji', awal.id), { ...data, ...(awal.perluCek ? { perluCek: deleteField() } : {}) })
    else await addDoc(collection(db, 'ambilGaji'), { ...data, dicatatPada: new Date().toISOString() })
    onTersimpan(data.bulan)
  })
  const hapus = () => confirm(`Hapus ${awal.kategori.toLowerCase()} ${formatRp(awal.nominal)} ini?`) && jalankan(() => deleteDoc(doc(db, 'ambilGaji', awal.id)))
  return (
    <Lembar judul={awal.id ? 'Ubah Catatan' : 'Ambil Gaji'} onTutup={() => !sibuk && onTutup()}>
      <div className="flex flex-col gap-3.5">
        {awal.perluCek && <p className="px-3 py-2 rounded-xl bg-amber-50 text-[13px] text-amber-700">{awal.perluCek} Simpan kalau sudah benar, hapus kalau dobel.</p>}
        <label className="flex items-baseline gap-2 border-b border-gray-200 pb-1.5 focus-within:border-blue-500">
          <span className="text-gray-400">Rp</span>
          <input inputMode="numeric" aria-label="Nominal" placeholder="0" value={angka(f.nominal) ? angka(f.nominal).toLocaleString('id-ID') : ''}
            onChange={(e) => ubah({ nominal: angka(e.target.value) })} className="flex-1 min-w-0 bg-transparent outline-none text-[22px]! font-semibold tabular-nums text-gray-900" />
        </label>
        <div role="radiogroup" aria-label="Kategori" className="grid grid-cols-2 gap-1.5">
          {KATEGORI_AMBIL.map((k) => (
            <button key={k} type="button" role="radio" aria-checked={f.kategori === k} onClick={() => ubah({ kategori: k })}
              className={`h-10 rounded-xl text-sm ${f.kategori === k ? 'bg-blue-600 text-white font-medium' : 'bg-gray-100 text-gray-600'}`}>{k}</button>
          ))}
        </div>
        <select aria-label="Penerima" value={f.idKaryawan} onChange={(e) => ubah({ idKaryawan: e.target.value })} className={kelasInput}>
          <option value="" disabled>Siapa yang mengambil?</option>
          {penerima.map((p) => <option key={p.id} value={p.id}>{p.nama}</option>)}
        </select>
        <div className="grid grid-cols-2 gap-2">
          <label><span className="mb-1 block text-[13px] text-gray-500">Tanggal</span>
            <input type="date" aria-label="Tanggal" value={f.tanggal} max={tanggalWIB()} onChange={(e) => ubah({ tanggal: e.target.value, bulan: (e.target.value || f.tanggal).slice(0, 7) })} className={kelasInput} /></label>
          <label><span className="mb-1 block text-[13px] text-gray-500">Untuk gaji bulan</span>
            <select aria-label="Untuk gaji bulan" value={f.bulan} onChange={(e) => ubah({ bulan: e.target.value })} className={kelasInput}>
              {pilihanBulan.map((b) => <option key={b} value={b}>{labelBulan(b)}</option>)}
            </select></label>
        </div>
        <input aria-label="Keterangan" placeholder="Keterangan (boleh kosong)" value={f.keterangan || ''} onChange={(e) => ubah({ keterangan: e.target.value })} className={kelasInput} />
        <div className="flex gap-2">
          {awal.id && <button type="button" onClick={hapus} disabled={sibuk} className="h-12 px-5 rounded-xl bg-red-50 text-sm font-medium text-red-600">Hapus</button>}
          <button type="button" onClick={simpan} disabled={!bisa} className="flex-1 h-12 rounded-xl bg-blue-600 text-sm font-semibold text-white disabled:opacity-40">{sibuk ? 'Menyimpan…' : 'Simpan'}</button>
        </div>
      </div>
    </Lembar>
  )
}

export default function PengambilanGajiPage() {
  const owner = useKhususOwner()
  const [bulan, setBulan] = useState(() => bulanWIB())
  const [pilih, setPilih] = useState('') // saring per karyawan
  const [lembar, setLembar] = useState(null)
  const { memuat, baris, ambil, karyawan } = useDataGaji(owner, bulan)
  const baru = () => setLembar({ nominal: '', kategori: 'Kasbon', idKaryawan: '', keterangan: '', tanggal: tanggalWIB(), bulan: bulanWIB() })
  useEffect(() => {
    const buka = () => setLembar({ nominal: '', kategori: 'Kasbon', idKaryawan: '', keterangan: '', tanggal: tanggalWIB(), bulan: bulanWIB() })
    window.addEventListener('erp:ambil-gaji-baru', buka)
    return () => window.removeEventListener('erp:ambil-gaji-baru', buka)
  }, [])
  if (!owner) return null

  // Penerima di luar karyawan (mis. Keluarga Qori) hanya tampil jumlahnya.
  const lain = Object.values(ambil.filter((a) => !baris.some((k) => k.id === a.idKaryawan))
    .reduce((m, a) => { (m[a.idKaryawan] ||= { id: a.idKaryawan, nama: a.nama, diambil: 0 }).diambil += a.nominal; return m }, {}))
  const penerima = [
    ...karyawan.filter((k) => k.statusAktif || k.id === lembar?.idKaryawan || baris.some((b) => b.id === k.id)).map((k) => ({ id: k.id, nama: namaRapi(k) })),
    { id: 'keluarga-qori', nama: 'Keluarga Qori' },
  ]
  const aktif = [...baris, ...lain].some((k) => k.id === pilih) ? pilih : ''
  const isi = aktif ? ambil.filter((a) => a.idKaryawan === aktif) : ambil
  const perTanggal = Object.entries(isi.reduce((m, a) => { (m[a.tanggal] ||= []).push(a); return m }, {})).sort((a, b) => b[0].localeCompare(a[0]))
  const barisOrang = (k, sub, kanan, ketKanan, merah) => (
    <button key={k.id} type="button" data-ambil={k.id} aria-pressed={aktif === k.id} onClick={() => setPilih(aktif === k.id ? '' : k.id)}
      className={`w-full px-3.5 py-2.5 flex items-center justify-between gap-3 border-t border-gray-100 text-left ${aktif === k.id ? 'bg-blue-50/70' : 'active:bg-gray-50'}`}>
      <span className="min-w-0"><span className={`block truncate text-sm ${aktif === k.id ? 'text-blue-600 font-medium' : 'text-gray-900'}`}>{k.nama}</span><span className="block text-xs text-gray-400 tabular-nums">{sub}</span></span>
      <span className="shrink-0 text-right"><span className={`block text-sm font-semibold tabular-nums ${merah ? 'text-red-600' : 'text-gray-900'}`}>{kanan}</span><span className="block text-xs text-gray-400">{ketKanan}</span></span>
    </button>
  )
  return (
    <div className="px-3 py-3 md:p-8 md:max-w-2xl md:mx-auto">
      <div className="hidden md:flex items-center gap-3 mb-5">
        <h1 className="flex-1 text-2xl font-bold text-gray-900">Pengambilan Gaji</h1>
        <button type="button" onClick={baru} className="h-10 px-4 rounded-lg bg-blue-600 text-white text-sm font-medium">+ Ambil Gaji</button>
      </div>
      <div className="bg-white rounded-xl overflow-hidden">
        <JudulBulan bulan={bulan} onGanti={(b) => { setBulan(b); setPilih('') }} />
        <div className="px-3.5 pb-3.5">
          <p className="text-xs text-gray-400">Sudah diambil</p>
          <p data-total-ambil className="text-2xl font-bold tabular-nums text-gray-900">{memuat ? '…' : formatRp(ambil.reduce((s, a) => s + a.nominal, 0))}</p>
        </div>
        {baris.map((k) => {
          const diambil = k.kasbon + k.gajiDiambil
          if (!k.total && !diambil) return barisOrang(k, 'Gaji belum ditentukan', '–', '')
          return barisOrang(k, `Gaji ${k.total.toLocaleString('id-ID')} · diambil ${diambil.toLocaleString('id-ID')}`,
            k.sisa === 0 ? 'Lunas' : k.sisa < 0 ? `- ${formatRp(-k.sisa)}` : formatRp(k.sisa), k.sisa === 0 ? '' : k.sisa < 0 ? 'lebih ambil' : 'sisa', k.sisa < 0)
        })}
        {lain.map((k) => barisOrang(k, 'Di luar gaji karyawan', formatRp(k.diambil), 'diambil'))}
      </div>
      {memuat ? <p className="py-10 text-center text-sm text-gray-400">Memuat…</p>
        : isi.length === 0 ? <p className="py-10 text-center text-sm text-gray-400">Belum ada pengambilan di {labelBulan(bulan)}.</p>
          : perTanggal.map(([t, l]) => (
            <section key={t} className="mt-4">
              <p className="mb-1.5 px-1 text-xs text-gray-500">{labelTanggal(t)}</p>
              <ul className="bg-white rounded-xl overflow-hidden divide-y divide-gray-100">
                {l.map((a) => (
                  <li key={a.id}>
                    <button type="button" onClick={() => setLembar(a)} className="w-full px-3.5 py-2.5 flex items-center justify-between gap-3 text-left active:bg-gray-50">
                      <span className="min-w-0">
                        <span className="block truncate text-sm text-gray-900">{a.nama}</span>
                        <span className="block truncate text-xs text-gray-400">{a.perluCek ? <span className="font-medium text-amber-600">Perlu dicek · </span> : null}{[a.kategori, a.keterangan].filter(Boolean).join(' · ')}</span>
                      </span>
                      <span className="shrink-0 text-sm font-medium tabular-nums text-gray-900">{formatRp(a.nominal)}</span>
                    </button>
                  </li>
                ))}
              </ul>
            </section>
          ))}
      {lembar && <LembarAmbil key={lembar.id || 'baru'} awal={lembar} penerima={penerima} onTutup={() => setLembar(null)} onTersimpan={(b) => { setBulan(b); setPilih('') }} />}
    </div>
  )
}
