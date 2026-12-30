'use client'

// Daftar catatan uang per bulan + popup input. Dipakai Konsumsi Rumah Tangga
// dan Pemasukan Pribadi; bedanya hanya koleksi, daftar kategori, dan metode bayar.
// atur.otomatis: catatan dari halaman lain yang ikut tampil & terjumlah, hanya
// bisa diubah di halaman asalnya.
import { useEffect, useState } from 'react'
import { useRouter } from 'next/navigation'
import { db } from '@/lib/firebase'
import { addDoc, collection, deleteDoc, deleteField, doc, onSnapshot, query, updateDoc, where } from 'firebase/firestore'
import { bulanWIB, tanggalWIB } from '@/lib/tanggal'
import { jamCatatan } from '@/lib/kasPribadi'
import { Lembar, angka, formatRp, geserBulan, labelBulan, labelTanggal, useKhususOwner } from './umum'

export function Pilihan({ label, daftar, nilai, onPilih }) {
  return (
    <div role="radiogroup" aria-label={label}>
      <p className="mb-1.5 text-[13px] text-gray-500">{label}</p>
      <div className="flex flex-wrap gap-1.5">
        {daftar.map((k) => (
          <button key={k} type="button" role="radio" aria-checked={nilai === k} onClick={() => onPilih(k)}
            className={`h-9 px-3.5 rounded-full text-[13px] ${nilai === k ? 'bg-blue-600 text-white font-medium' : 'bg-gray-100 text-gray-600'}`}>{k}</button>
        ))}
      </div>
    </div>
  )
}
// Jam ikut dicatat karena selisih Kas Terkini perlu tahu mana yang terjadi
// sebelum / sesudah uang dihitung (lib/kasPribadi.js).
export const jamSekarang = () => jamCatatan({ tanggal: tanggalWIB(), dicatatPada: new Date().toISOString() })
export const kelasInput = 'w-full min-w-0 h-11 px-3 rounded-xl border border-gray-300 bg-white text-[15px] text-gray-900 outline-none focus:border-blue-500'

function LembarCatatan({ awal, atur, onTutup, onTersimpan }) {
  const [f, setF] = useState(() => ({ ...awal, jam: awal.id ? jamCatatan(awal) : jamSekarang() }))
  const [sibuk, setSibuk] = useState(false)
  const [info, setInfo] = useState('')
  const ubah = (x) => { setF((p) => ({ ...p, ...x })); setInfo('') }
  const pakaiHutang = !!atur.hutang && f.metode === 'Hutang'
  const bisa = angka(f.nominal) > 0 && f.kategori && f.tanggal && !sibuk && (!pakaiHutang || f.hutang)

  const jalankan = async (fn) => {
    setSibuk(true)
    try { await fn() } catch (e) { alert('Gagal menyimpan: ' + e.message) } finally { setSibuk(false) }
  }
  const simpan = (lagi) => bisa && jalankan(async () => {
    const data = {
      tanggal: f.tanggal, jam: f.jam || '12:00', kategori: f.kategori, keterangan: (f.keterangan || '').trim(), nominal: angka(f.nominal),
      ...(atur.metode ? { metode: f.metode } : {}),
      ...(pakaiHutang ? { hutang: f.hutang } : {}),
    }
    if (awal.id) await updateDoc(doc(db, atur.koleksi, awal.id), awal.hutang && !pakaiHutang ? { ...data, hutang: deleteField() } : data)
    else await addDoc(collection(db, atur.koleksi), { ...data, dicatatPada: new Date().toISOString() })
    onTersimpan(data)
    if (!lagi) { onTutup(); return }
    // Tanggal, kategori & metode dipertahankan untuk catatan berikutnya.
    setF((p) => ({ ...p, nominal: '', keterangan: '' }))
    setInfo(`Tersimpan: ${data.keterangan || data.kategori} ${formatRp(data.nominal)}`)
  })
  const hapus = () => {
    if (!confirm(`Hapus catatan ${formatRp(awal.nominal)} ini?`)) return
    jalankan(async () => { await deleteDoc(doc(db, atur.koleksi, awal.id)); onTutup() })
  }

  return (
    <Lembar judul={info ? `✓ ${info}` : awal.id ? 'Ubah Catatan' : atur.judulBaru} onTutup={() => !sibuk && onTutup()}>
      <div className="flex flex-col gap-3.5">
        <label className="flex items-baseline gap-2 border-b border-gray-200 pb-1.5 focus-within:border-blue-500">
          <span className="text-gray-400">Rp</span>
          <input inputMode="numeric" aria-label="Nominal" placeholder="0" value={angka(f.nominal) ? angka(f.nominal).toLocaleString('id-ID') : ''}
            onChange={(e) => ubah({ nominal: angka(e.target.value) })} className="flex-1 min-w-0 bg-transparent outline-none text-[22px]! font-semibold tabular-nums text-gray-900" />
        </label>
        <input aria-label="Keterangan" placeholder={atur.contoh} value={f.keterangan || ''} onChange={(e) => ubah({ keterangan: e.target.value })} className={kelasInput} />
        <Pilihan label={atur.labelKategori} daftar={atur.kategori} nilai={f.kategori} onPilih={(kategori) => ubah({ kategori })} />
        {atur.metode && <Pilihan label="Dibayar pakai" daftar={atur.metode} nilai={f.metode} onPilih={(metode) => ubah({ metode, ...(metode === 'Hutang' ? { hutang: f.hutang || atur.hutang?.[0] } : {}) })} />}
        {/* Selalu tampil (abu-abu kalau bukan Hutang) supaya tinggi popup tidak naik turun. */}
        {atur.hutang && (
          <select aria-label="Hutang apa" value={pakaiHutang ? f.hutang || '' : ''} disabled={!pakaiHutang} onChange={(e) => ubah({ hutang: e.target.value })}
            className={`${kelasInput} -mt-1.5 disabled:bg-gray-50 disabled:border-gray-100 disabled:text-gray-300 disabled:opacity-100`}>
            <option value="" disabled>Hutang apa?</option>
            {atur.hutang.map((h) => <option key={h} value={h}>{h}</option>)}
          </select>
        )}
        <div className="flex items-center gap-2">
          <span className="shrink-0 mr-1 text-[13px] text-gray-500">Waktu</span>
          <input type="date" aria-label="Tanggal" value={f.tanggal} max={tanggalWIB()} onChange={(e) => ubah({ tanggal: e.target.value, jam: e.target.value === tanggalWIB() ? jamSekarang() : '12:00' })} className={kelasInput} />
          <span className="w-28 shrink-0"><input type="time" aria-label="Jam" value={f.jam} onChange={(e) => ubah({ jam: e.target.value })} className={kelasInput} /></span>
        </div>
        <p role="status" className="sr-only">{info}</p>
        <div className="flex gap-2">
          {awal.id
            ? <button type="button" onClick={hapus} disabled={sibuk} className="h-12 px-5 rounded-xl text-sm font-medium text-red-600 bg-red-50">Hapus</button>
            : <button type="button" onClick={() => simpan(true)} disabled={!bisa} className="h-12 px-4 rounded-xl text-sm font-medium text-blue-600 bg-blue-50 disabled:opacity-40">Simpan & tambah lagi</button>}
          <button type="button" onClick={() => simpan(false)} disabled={!bisa} className="flex-1 h-12 rounded-xl bg-blue-600 text-white text-sm font-semibold disabled:opacity-40">{sibuk ? 'Menyimpan…' : 'Simpan'}</button>
        </div>
      </div>
    </Lembar>
  )
}

export default function CatatanBulanan({ atur }) {
  const owner = useKhususOwner()
  const bulanIni = bulanWIB()
  const [bulan, setBulan] = useState(bulanIni)
  const [data, setData] = useState({ bulan: '', baris: null, gagal: false })
  const [pilih, setPilih] = useState('')
  const [lembar, setLembar] = useState(null)
  const { koleksi, event, otomatis } = atur
  const router = useRouter()
  const [luar, setLuar] = useState(otomatis ? null : [])

  useEffect(() => {
    if (!owner) return
    const q = query(collection(db, koleksi), where('tanggal', '>=', `${bulan}-01`), where('tanggal', '<=', `${bulan}-31`))
    return onSnapshot(q, (s) => setData({ bulan, baris: s.docs.map((d) => ({ id: d.id, ...d.data() })) }), () => setData({ bulan, baris: [], gagal: true }))
  }, [owner, bulan, koleksi])
  useEffect(() => {
    if (!owner || !otomatis) return
    return onSnapshot(query(collection(db, otomatis.koleksi), where(otomatis.kolom, '==', otomatis.nilai)),
      (s) => setLuar(s.docs.map((d) => ({ id: d.id, ...d.data() })).filter((d) => d.tanggal >= otomatis.sejak).map((d) => ({ id: d.id, tanggal: d.tanggal, nominal: d.nominal, dicatatPada: d.dicatatPada, halaman: otomatis.halaman, ...otomatis.jadi(d) }))),
      () => setData((x) => ({ ...x, gagal: true })))
  }, [owner, otomatis])
  const baru = () => setLembar({ nominal: '', keterangan: '', kategori: atur.kategori[0], metode: atur.metode?.[0], tanggal: tanggalWIB() })
  useEffect(() => {
    const buka = () => setLembar({ nominal: '', keterangan: '', kategori: atur.kategori[0], metode: atur.metode?.[0], tanggal: tanggalWIB() })
    window.addEventListener(event, buka)
    return () => window.removeEventListener(event, buka)
  }, [event, atur])
  if (!owner) return null

  const memuat = data.bulan !== bulan || (!luar && !data.gagal)
  const baris = memuat ? [] : [...data.baris, ...(luar || []).filter((b) => b.tanggal.slice(0, 7) === bulan)]
  const jumlah = (l) => l.reduce((s, b) => s + (b.nominal || 0), 0)
  const kelompokkan = (kunci) => Object.entries(baris.reduce((m, b) => { (m[b[kunci]] ||= []).push(b); return m }, {}))
  const perKategori = kelompokkan('kategori').map(([k, l]) => [k, jumlah(l)]).sort((a, b) => b[1] - a[1])
  const perMetode = atur.metode && baris.length ? kelompokkan('metode').map(([k, l]) => `${k} ${formatRp(jumlah(l))}`).join(' · ') : ''
  const aktif = perKategori.some(([k]) => k === pilih) ? pilih : ''
  const isi = aktif ? baris.filter((b) => b.kategori === aktif) : baris
  const perTanggal = Object.entries(isi.reduce((m, b) => { (m[b.tanggal] ||= []).push(b); return m }, {})).sort((a, b) => b[0].localeCompare(a[0]))
    .map(([t, l]) => [t, l.sort((x, y) => (y.dicatatPada || '').localeCompare(x.dicatatPada || ''))])
  const barisRingkas = (k, label, n) => (
    <button key={k || 'total'} type="button" aria-pressed={aktif === k} onClick={() => setPilih(k)}
      className={`w-full px-3.5 py-2 flex items-center justify-between gap-3 text-left text-sm ${!k && perKategori.length ? 'border-b border-gray-100' : ''} ${aktif === k ? 'bg-blue-50/70 text-blue-600 font-medium' : 'text-gray-500 active:bg-gray-50'}`}>
      <span className="min-w-0 truncate">{label}</span>
      <span className={`shrink-0 tabular-nums ${k ? 'font-medium' : 'font-semibold'} ${aktif === k ? '' : 'text-gray-900'}`}>{memuat ? '…' : formatRp(n)}</span>
    </button>
  )
  const panah = 'w-10 h-10 grid place-items-center rounded-full text-xl leading-none text-gray-500 active:bg-gray-100 disabled:opacity-25'

  return (
    <div className="px-3 py-3 md:p-8 md:max-w-2xl md:mx-auto">
      <div className="hidden md:flex items-center gap-3 mb-5">
        <h1 className="flex-1 text-2xl font-bold text-gray-900">{atur.judul}</h1>
        <button type="button" onClick={baru} className="h-10 px-4 rounded-lg bg-blue-600 text-white text-sm font-medium">+ {atur.judulBaru}</button>
      </div>
      <div className="bg-white rounded-xl overflow-hidden">
        <div className="pl-3.5 pr-1.5 pt-1 flex items-center justify-between">
          <span className="text-[15px] font-semibold text-gray-900">{labelBulan(bulan)}</span>
          <span>
            <span className="inline-flex">
              <button type="button" aria-label="Bulan sebelumnya" onClick={() => setBulan(geserBulan(bulan, -1))} className={panah}>‹</button>
              <button type="button" aria-label="Bulan berikutnya" disabled={bulan >= bulanIni} onClick={() => setBulan(geserBulan(bulan, 1))} className={panah}>›</button>
            </span>
          </span>
        </div>
        {barisRingkas('', atur.labelTotal, jumlah(baris))}
        {perKategori.map(([k, n]) => barisRingkas(k, k, n))}
        {perMetode && <p className="px-3.5 py-2 border-t border-gray-100 text-xs text-gray-400 tabular-nums">{perMetode}</p>}
      </div>
      {memuat ? <p className="py-10 text-center text-sm text-gray-400">Memuat…</p>
        : data.gagal ? <p className="py-10 text-center text-sm text-red-600">Catatan gagal dimuat. Periksa koneksi lalu buka lagi.</p>
          : isi.length === 0 ? <p className="py-10 text-center text-sm text-gray-400">Belum ada catatan di {labelBulan(bulan)}.<br />Ketuk + di kanan atas untuk mencatat.</p>
            : perTanggal.map(([t, l]) => (
              <section key={t} className="mt-4">
                <p className="mb-1.5 px-1 flex justify-between text-xs text-gray-500"><span>{labelTanggal(t)}</span><span className="tabular-nums">{formatRp(jumlah(l))}</span></p>
                <ul className="bg-white rounded-xl overflow-hidden divide-y divide-gray-100">
                  {l.map((b) => (
                    <li key={b.id}>
                      <button type="button" onClick={() => (b.halaman ? router.push(b.halaman) : setLembar(b))} className="w-full px-3.5 py-2.5 flex items-center justify-between gap-3 text-left active:bg-gray-50">
                        <span className="min-w-0">
                          <span className="block truncate text-sm text-gray-900">{b.keterangan || b.kategori}</span>
                          <span className="block truncate text-xs text-gray-400">{[b.keterangan && b.kategori, b.hutang ? `Hutang: ${b.hutang}` : b.metode].filter(Boolean).join(' · ')}</span>
                        </span>
                        <span className="shrink-0 text-sm font-medium tabular-nums text-gray-900">{formatRp(b.nominal)}</span>
                      </button>
                    </li>
                  ))}
                </ul>
              </section>
            ))}
      {lembar && <LembarCatatan key={lembar.id || 'baru'} awal={lembar} atur={atur} onTutup={() => setLembar(null)}
        onTersimpan={(d) => { setBulan(d.tanggal.slice(0, 7)); setPilih('') }} />}
    </div>
  )
}
