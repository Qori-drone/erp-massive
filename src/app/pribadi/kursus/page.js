'use client'

// Opsi Kursus Privat: kursus apa saja yang ditawarkan, biaya, kurikulum, benefit.
// Koleksi Hot `pribadiKursus`: { nama, biaya, durasi, slogan, kurikulum: [teks], benefit: [teks] }.
// Baris kurikulum yang diawali "Tahap" jadi judul; nomor materi mulai lagi dari 1.
import { useEffect, useState } from 'react'
import { db } from '@/lib/firebase'
import { addDoc, collection, deleteDoc, doc, onSnapshot, updateDoc } from 'firebase/firestore'
import { PetakIsian, kelasInput } from '../_ui/kas'
import { Lembar, angka, formatRp, useKhususOwner } from '../_ui/umum'

const baris = (t) => t.split('\n').map((x) => x.replace(/^\s*(?:[-•*]|\d+[.)])\s*/, '').trim()).filter(Boolean)

const judulTahap = (x) => /^tahap\s/i.test(x)
const jumlahMateri = (l) => (l || []).filter((x) => !judulTahap(x)).length
// ['Tahap 1', 'a', 'b'] -> [['Tahap 1', null], ['a', 1], ['b', 2]]
const beriNomor = (l) => { let n = 0; return l.map((x) => (judulTahap(x) ? [x, (n = 0) || null] : [x, (n += 1)])) }

function LembarForm({ awal, onTutup }) {
  const [f, setF] = useState(() => ({ nama: awal?.nama || '', biaya: awal?.biaya || 0, durasi: awal?.durasi || '', slogan: awal?.slogan || '', kurikulum: (awal?.kurikulum || []).join('\n'), benefit: (awal?.benefit || []).join('\n') }))
  const [sibuk, setSibuk] = useState(false)
  const ubah = (k) => (e) => setF((p) => ({ ...p, [k]: e.target.value }))
  const simpan = async () => {
    setSibuk(true)
    const isi = { nama: f.nama.trim(), biaya: angka(f.biaya), durasi: f.durasi.trim(), slogan: f.slogan.trim(), kurikulum: baris(f.kurikulum), benefit: baris(f.benefit) }
    try { if (awal) await updateDoc(doc(db, 'pribadiKursus', awal.id), isi); else await addDoc(collection(db, 'pribadiKursus'), { ...isi, dibuatPada: new Date().toISOString() }); onTutup() } catch (e) { alert('Gagal menyimpan: ' + e.message); setSibuk(false) }
  }
  const panjang = (k, label, contoh) => (
    <PetakIsian label={label} terisi={false}>
      <textarea aria-label={label} rows={6} placeholder={contoh} value={f[k]} onChange={ubah(k)} className="block w-full py-1 bg-transparent text-[15px]! leading-6 text-gray-900 outline-none resize-none placeholder:text-gray-300" />
    </PetakIsian>
  )
  return (
    <Lembar judul={awal ? 'Ubah Kursus' : 'Kursus Baru'} onTutup={() => !sibuk && onTutup()} tinggi="h-[39rem]"
      bawah={<button type="button" onClick={simpan} disabled={sibuk || !f.nama.trim()} className="w-full h-12 rounded-xl bg-blue-600 text-sm font-semibold text-white disabled:bg-gray-200 disabled:text-gray-400">{sibuk ? 'Menyimpan…' : 'Simpan'}</button>}>
      <div className="grid grid-cols-2 gap-2">
        <div className="col-span-2"><PetakIsian label="Nama kursus" terisi={false}><input aria-label="Nama kursus" maxLength={100} value={f.nama} onChange={ubah('nama')} className={kelasInput} /></PetakIsian></div>
        <PetakIsian label="Biaya" terisi={false}><input inputMode="numeric" aria-label="Biaya" placeholder="0" value={angka(f.biaya) ? angka(f.biaya).toLocaleString('id-ID') : ''} onChange={(e) => setF((p) => ({ ...p, biaya: angka(e.target.value) }))} className={kelasInput} /></PetakIsian>
        <PetakIsian label="Lama kursus" terisi={false}><input aria-label="Lama kursus" placeholder="mis. 25 hari" maxLength={40} value={f.durasi} onChange={ubah('durasi')} className={kelasInput} /></PetakIsian>
        <div className="col-span-2"><PetakIsian label="Slogan" terisi={false}><input aria-label="Slogan" placeholder="Opsional" maxLength={150} value={f.slogan} onChange={ubah('slogan')} className={kelasInput} /></PetakIsian></div>
        <div className="col-span-2">{panjang('kurikulum', 'Kurikulum (satu baris satu materi)', 'Awali judul dengan "Tahap", mis.\nTahap 1: Intro\nPerkenalan alat')}</div>
        <div className="col-span-2">{panjang('benefit', 'Benefit (satu baris satu benefit)', 'Tulis atau tempel daftarnya')}</div>
      </div>
    </Lembar>
  )
}

function LembarRincian({ k, onTutup, onUbah }) {
  const hapus = async () => {
    if (!confirm(`Hapus kursus ${k.nama}? Data pesertanya tetap ada.`)) return
    try { await deleteDoc(doc(db, 'pribadiKursus', k.id)); onTutup() } catch (e) { alert('Gagal menghapus: ' + e.message) }
  }
  const bagian = (judul, isi) => (
    <section className="mt-4">
      <p className="text-xs text-gray-400">{judul}</p>
      {isi?.length ? <ol className="mt-1 divide-y divide-gray-100">{beriNomor(isi).map(([x, n], i) => (n === null
        ? <li key={i} className="pt-4 pb-2 text-sm font-semibold text-gray-900">{x}</li>
        : <li key={i} className="py-2 flex gap-3 text-sm text-gray-900"><span className="w-5 shrink-0 text-gray-400 tabular-nums">{n}</span><span className="min-w-0">{x}</span></li>))}</ol> : <p className="mt-1 text-sm text-gray-300">Belum diisi</p>}
    </section>
  )
  return (
    <Lembar judul={k.nama} onTutup={onTutup} tinggi="h-[36rem]"
      bawah={(
        <div className="flex gap-2">
          <button type="button" onClick={hapus} className="h-12 px-5 rounded-xl bg-red-50 text-sm font-medium text-red-600">Hapus</button>
          <button type="button" onClick={onUbah} className="flex-1 h-12 rounded-xl bg-blue-600 text-sm font-semibold text-white">Ubah</button>
        </div>
      )}>
      <p className="text-[22px] leading-7 font-semibold tabular-nums text-gray-900">{formatRp(k.biaya)}</p>
      {k.slogan && <p className="text-[13px] text-gray-500">{k.slogan}</p>}
      {k.durasi && <p className="text-[13px] text-gray-500">{k.durasi}</p>}
      {bagian('Kurikulum', k.kurikulum)}
      {bagian('Benefit', k.benefit)}
    </Lembar>
  )
}

export default function KursusPage() {
  const owner = useKhususOwner()
  const [daftar, setDaftar] = useState(null)
  const [gagal, setGagal] = useState(false)
  const [lihat, setLihat] = useState('')
  const [form, setForm] = useState(null) // 'baru' | id
  useEffect(() => {
    if (!owner) return
    return onSnapshot(collection(db, 'pribadiKursus'), (s) => setDaftar(s.docs.map((d) => ({ id: d.id, ...d.data() })).sort((a, b) => a.nama.localeCompare(b.nama))), () => setGagal(true))
  }, [owner])
  useEffect(() => {
    const baru = () => setForm('baru')
    window.addEventListener('erp:kursus-baru', baru)
    return () => window.removeEventListener('erp:kursus-baru', baru)
  }, [])
  if (!owner) return null
  const cari = (id) => (daftar || []).find((k) => k.id === id)
  return (
    <div className="px-3 py-3 md:p-8 md:max-w-2xl md:mx-auto">
      <div className="hidden md:flex items-center gap-3 mb-5">
        <h1 className="flex-1 text-2xl font-bold text-gray-900">Opsi Kursus</h1>
        <button type="button" onClick={() => setForm('baru')} className="h-10 px-4 rounded-lg bg-blue-600 text-white text-sm font-medium">+ Kursus Baru</button>
      </div>
      {gagal ? <p className="py-10 text-center text-sm text-red-600">Gagal dimuat. Periksa koneksi lalu buka lagi.</p>
        : daftar === null ? <p className="py-10 text-center text-sm text-gray-400">Memuat…</p>
          : daftar.length === 0 ? <p className="py-10 text-center text-sm text-gray-400">Belum ada kursus.<br />Ketuk + di kanan atas untuk menambah.</p> : (
            <ul className="bg-white rounded-xl overflow-hidden divide-y divide-gray-100">
              {daftar.map((k) => (
                <li key={k.id}>
                  <button type="button" onClick={() => setLihat(k.id)} className="w-full px-3.5 py-3 flex items-center justify-between gap-3 text-left active:bg-gray-50">
                    <span className="min-w-0">
                      <span className="block text-sm font-medium text-gray-900">{k.nama}</span>
                      <span className="block truncate text-xs text-gray-400">{[k.durasi, `${jumlahMateri(k.kurikulum)} materi`, `${k.benefit?.length || 0} benefit`].filter(Boolean).join(' · ')}</span>
                    </span>
                    <span className="shrink-0 text-sm font-semibold tabular-nums text-gray-900">{formatRp(k.biaya)}</span>
                  </button>
                </li>
              ))}
            </ul>
          )}
      {cari(lihat) && !form && <LembarRincian k={cari(lihat)} onTutup={() => setLihat('')} onUbah={() => setForm(lihat)} />}
      {form && <LembarForm awal={cari(form)} onTutup={() => setForm(null)} />}
    </div>
  )
}
