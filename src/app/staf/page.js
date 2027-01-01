'use client'

// Staf (owner): tambah staf baru, ubah identitas, nonaktifkan. Penyimpanan:
// lib/staf.js. Gaji hanya diisi saat menambah (tarif awal); setelah itu lewat
// Penentuan Gaji, karena tarif yang berlaku dibawa dari bulan ke bulan.
import { tokoUntukIsi } from '@/lib/tokoAktif'
import { useEffect, useState } from 'react'
import { db } from '@/lib/firebase'
import { collection, onSnapshot } from 'firebase/firestore'
import { formatTanggalID, tanggalWIB } from '@/lib/tanggal'
import { namaBentrok, rapikan, tambahStaf, ubahStaf, ubahStatusStaf } from '@/lib/staf'
import { Lembar, angka, useKhususOwner } from '../pribadi/_ui/umum'
import { PetakIsian } from '../pribadi/_ui/kas'
import { TOKO_REKAP } from '../_gaji/umum'
import { PUSAT, namaToko, tempatKerja, timDari } from '@/lib/tim'

const JABATAN = ['Teknisi', 'Helper', 'CS', 'Marketing']
const TINGGAL = ['Rumah Sendiri', 'Mess Toko', 'Kos / Kontrak', 'Ikut Saudara']
const ROLE = { CS: 'manajemen', Marketing: 'marketing' }
const URUTAN = [...JABATAN, 'Owner']
const urut = (a, b) => URUTAN.indexOf(a.jabatan) - URUTAN.indexOf(b.jabatan) || rapikan(a.nama).localeCompare(rapikan(b.nama))
const adalahOwner = (k) => k.role === 'owner'
const statusKerja = (k) => k.statusKerja || (k.bagiHasil ? 'Magang' : 'Tetap')
const tgl = (iso) => (iso ? formatTanggalID(iso, { day: 'numeric', month: 'long', year: 'numeric' }) : '')
const nomorWa = (s) => { const d = String(s || '').replace(/\D/g, ''); return d.startsWith('0') ? `62${d.slice(1)}` : d }
const tampilHp = (s) => { const d = nomorWa(s); return d ? `0${d.replace(/^62/, '')}`.replace(/(\d{4})(\d{4})(\d+)/, '$1-$2-$3') : '' }
const belumLengkap = (k) => !k.noHp || !k.alamatRumah || !k.tanggalLahir

const FIELD = ['nama', 'namaPanggilan', 'noHp', 'tempatLahir', 'tanggalLahir', 'alamatRumah', 'statusTinggal', 'jabatan', 'kodeToko', 'tanggalMulai', 'tanggalKeluar', 'keterangan']
const formDari = (k) => ({ ...Object.fromEntries(FIELD.map((f) => [f, rapikan(k?.[f])])), ...(k ? {} : { jabatan: 'Teknisi', kodeToko: TOKO_REKAP[0], tanggalMulai: tanggalWIB() }), statusKerja: k ? statusKerja(k) : 'Tetap', gajiHarian: '', uangMakan: '10000', bagiHasil: '20' })
const kelas = 'block w-full min-w-0 h-6 bg-transparent text-[15px]! text-gray-900 outline-none placeholder:text-gray-300 appearance-none'

function LembarForm({ staf, semua, onTutup }) {
  const [f, setF] = useState(() => formDari(staf))
  const [sibuk, setSibuk] = useState(false)
  const owner = staf && adalahOwner(staf)
  const ubah = (k) => (e) => setF((p) => ({ ...p, [k]: e.target.value }))
  const teks = (k, label, sisa = {}, lebar = '') => (
    <div className={lebar}><PetakIsian label={label} terisi={false}><input aria-label={label} value={f[k]} onChange={ubah(k)} maxLength={150} className={kelas} {...sisa} /></PetakIsian></div>
  )
  const pilih = (k, label, opsi) => (
    <PetakIsian label={label} terisi={false}>
      <select aria-label={label} value={f[k]} onChange={ubah(k)} className={kelas}>
        {(opsi.includes(f[k]) ? opsi : [f[k], ...opsi]).map((o) => <option key={o} value={o}>{o || '–'}</option>)}
      </select>
    </PetakIsian>
  )
  const uang = (k, label) => (
    <PetakIsian label={label} terisi={false}><input aria-label={label} inputMode="numeric" placeholder="0" value={f[k] && angka(f[k]).toLocaleString('id-ID')} onChange={(e) => setF((p) => ({ ...p, [k]: e.target.value.replace(/\D/g, '').slice(0, 9) }))} className={kelas} /></PetakIsian>
  )
  const simpan = async () => {
    const isi = Object.fromEntries(FIELD.map((k) => [k, rapikan(f[k])]))
    if (!staf || staf.statusAktif) delete isi.tanggalKeluar
    const bentrok = namaBentrok(isi, semua, staf?.id)
    if (bentrok) { alert(bentrok); return }
    if (!owner) { isi.statusKerja = f.statusKerja; if (isi.jabatan !== staf?.jabatan) isi.role = ROLE[isi.jabatan] || 'teknisi' }
    setSibuk(true)
    try {
      if (staf) await ubahStaf(staf, isi)
      else {
        const magang = f.statusKerja === 'Magang'
        await tambahStaf({ ...isi, gajiHarian: magang ? 0 : angka(f.gajiHarian), uangMakan: magang ? 0 : angka(f.uangMakan), bagiHasil: magang ? Math.min(100, angka(f.bagiHasil)) : 0 }, semua)
      }
      onTutup()
    } catch (e) {
      alert('Gagal menyimpan: ' + e.message)
      setSibuk(false)
    }
  }
  return (
    <Lembar judul={staf ? 'Ubah Data Staf' : 'Staf Baru'} onTutup={() => { if (!sibuk) onTutup() }} tinggi="h-[39rem]"
      bawah={<button type="button" onClick={simpan} disabled={sibuk || !f.nama.trim() || !f.namaPanggilan.trim()} className="w-full h-12 rounded-xl bg-blue-600 text-sm font-semibold text-white disabled:bg-gray-200 disabled:text-gray-400">{sibuk ? 'Menyimpan…' : 'Simpan'}</button>}>
      <div className="grid grid-cols-2 gap-2">
        {teks('nama', 'Nama lengkap', {}, 'col-span-2')}
        {teks('namaPanggilan', 'Nama panggilan')}
        {teks('noHp', 'No. WhatsApp', { inputMode: 'tel' })}
        {teks('tempatLahir', 'Tempat lahir')}
        {teks('tanggalLahir', 'Tanggal lahir', { type: 'date', max: tanggalWIB() })}
        {teks('alamatRumah', 'Alamat', {}, 'col-span-2')}
        {pilih('statusTinggal', 'Tempat tinggal', TINGGAL)}
        {teks('tanggalMulai', 'Mulai kerja', { type: 'date' })}
        {!owner && pilih('jabatan', 'Jabatan', JABATAN)}
        {!owner && pilih('statusKerja', 'Status kerja', ['Tetap', 'Magang'])}
        {!owner && pilih('kodeToko', 'Toko', tokoUntukIsi(TOKO_REKAP, staf?.kodeToko))}
        {staf && !staf.statusAktif && teks('tanggalKeluar', 'Tanggal keluar', { type: 'date' })}
        {teks('keterangan', 'Keterangan', { placeholder: 'Opsional' }, !owner && (!staf || staf.statusAktif) ? '' : 'col-span-2')}
        {!staf && (f.statusKerja === 'Magang' ? uang('bagiHasil', 'Bagi hasil (%)') : <>{uang('gajiHarian', 'Gaji per hari')}{uang('uangMakan', 'Uang makan per hari')}</>)}
      </div>
      {staf && !owner && <p className="mt-3 px-1 text-xs text-gray-400">Gaji & bagi hasil diubah di halaman Penentuan Gaji.</p>}
    </Lembar>
  )
}

function LembarRincian({ k, onTutup, onUbah }) {
  const baris = [
    ['WhatsApp', tampilHp(k.noHp)], ['Lahir', [rapikan(k.tempatLahir), tgl(k.tanggalLahir)].filter(Boolean).join(', ')], ['Alamat', rapikan(k.alamatRumah)],
    ['Tempat tinggal', k.statusTinggal], ['Bekerja untuk', tempatKerja(k)], ...(timDari(k) === 'pusat' && !adalahOwner(k) ? [['Ditugaskan di', namaToko(k.kodeToko)]] : []), ['Mulai kerja', tgl(k.tanggalMulai)], ...(k.statusAktif ? [] : [['Keluar', tgl(k.tanggalKeluar)]]), ['Keterangan', rapikan(k.keterangan)],
  ]
  const nama = k.namaPanggilan || rapikan(k.nama)
  const gantiStatus = async () => {
    if (!confirm(k.statusAktif ? `Nonaktifkan ${nama} per hari ini? Namanya hilang dari pilihan teknisi & petugas, riwayatnya tetap ada.` : `Aktifkan ${nama} lagi?`)) return
    try { await ubahStatusStaf(k.id, !k.statusAktif, tanggalWIB()) } catch (e) { alert('Gagal menyimpan: ' + e.message) }
  }
  return (
    <Lembar judul={rapikan(k.nama)} onTutup={onTutup} tinggi="h-[32rem]"
      bawah={(
        <div className="flex gap-2">
          {!adalahOwner(k) && <button type="button" onClick={gantiStatus} className={`flex-1 h-12 rounded-xl text-sm font-medium ${k.statusAktif ? 'bg-red-50 text-red-600' : 'bg-green-50 text-green-700'}`}>{k.statusAktif ? 'Nonaktifkan' : 'Aktifkan'}</button>}
          <button type="button" onClick={onUbah} className="flex-1 h-12 rounded-xl bg-blue-600 text-sm font-semibold text-white">Ubah</button>
        </div>
      )}>
      <p className="mb-2 text-[13px] text-gray-500">{[k.namaPanggilan, k.jabatan, !adalahOwner(k) && statusKerja(k), !k.statusAktif && 'Nonaktif'].filter(Boolean).join(' · ')}</p>
      <dl>
        {baris.map(([l, n]) => (
          <div key={l} className="py-2.5 flex justify-between gap-6 border-t border-gray-100 text-sm">
            <dt className="shrink-0 text-gray-500">{l}</dt>
            <dd className={`min-w-0 text-right break-words ${n ? 'text-gray-900' : 'text-gray-300'}`}>{l === 'WhatsApp' && n ? <a href={`https://wa.me/${nomorWa(k.noHp)}`} target="_blank" rel="noreferrer" className="font-medium text-blue-600">{n}</a> : n || 'Belum diisi'}</dd>
          </div>
        ))}
      </dl>
    </Lembar>
  )
}

export default function StafPage() {
  const owner = useKhususOwner()
  const [semua, setSemua] = useState(null)
  const [gagal, setGagal] = useState(false)
  const [lihat, setLihat] = useState('') // id
  const [form, setForm] = useState(null) // 'baru' | id
  const [lama, setLama] = useState(false)
  useEffect(() => {
    if (!owner) return
    return onSnapshot(collection(db, 'karyawan'), (s) => { setSemua(s.docs.map((d) => ({ ...d.data(), id: d.id })).sort(urut)); setGagal(false) }, () => setGagal(true))
  }, [owner])
  useEffect(() => {
    const buka = () => setForm('baru')
    window.addEventListener('erp:staf-baru', buka)
    return () => window.removeEventListener('erp:staf-baru', buka)
  }, [])
  if (!owner) return null

  const aktif = (semua || []).filter((k) => k.statusAktif)
  const nonaktif = (semua || []).filter((k) => !k.statusAktif)
  const terbuka = semua?.find((k) => k.id === lihat)
  const baris = (k) => (
    <button key={k.id} type="button" data-staf={k.id} onClick={() => setLihat(k.id)} className="w-full px-3.5 py-3 flex items-center gap-3 border-t border-gray-100 text-left active:bg-gray-50">
      <span className="flex-1 min-w-0">
        <span className={`block truncate text-sm font-medium ${k.statusAktif ? 'text-gray-900' : 'text-gray-500'}`}>{rapikan(k.nama)}</span>
        <span className="block truncate text-xs text-gray-400">{[k.namaPanggilan, k.jabatan, statusKerja(k) === 'Magang' && 'Magang'].filter(Boolean).join(' · ')}</span>
      </span>
      {k.statusAktif && belumLengkap(k) && <span className="shrink-0 px-2 py-0.5 rounded-full bg-amber-50 text-xs font-medium text-amber-700">Lengkapi data</span>}
      <svg viewBox="0 0 20 20" fill="none" stroke="currentColor" strokeWidth="2" aria-hidden="true" className="w-4 h-4 shrink-0 text-gray-300"><path d="M7.5 5l5 5-5 5" strokeLinecap="round" strokeLinejoin="round" /></svg>
    </button>
  )
  return (
    <div className="px-3 py-3 md:p-8 md:max-w-2xl md:mx-auto">
      <div className="hidden md:flex items-center justify-between mb-5">
        <h1 className="text-2xl font-bold text-gray-900">Staf</h1>
        <button type="button" onClick={() => setForm('baru')} className="h-10 px-4 rounded-lg bg-blue-600 text-white text-sm font-medium">+ Staf Baru</button>
      </div>
      <section aria-label="Staf aktif" className="bg-white rounded-xl overflow-hidden">
        <p className="px-3.5 py-2.5 text-[15px] font-semibold text-gray-900">Aktif{semua && <span className="font-normal text-gray-400"> · {aktif.length}</span>}</p>
        {semua ? [...new Set([PUSAT, ...aktif.map(tempatKerja)])].map((label) => { const isi = aktif.filter((k) => tempatKerja(k) === label); return isi.length > 0 && <div key={label} role="group" aria-label={label}><p className="px-3.5 py-1.5 border-t border-gray-100 bg-gray-50 text-xs font-medium text-gray-500">{label}</p>{isi.map(baris)}</div> }) : <p className="px-3.5 py-6 text-center text-sm text-gray-400">{gagal ? 'Gagal dimuat. Periksa koneksi.' : 'Memuat…'}</p>}
      </section>
      {nonaktif.length > 0 && (
        <section aria-label="Staf nonaktif" className="mt-3 bg-white rounded-xl overflow-hidden">
          <button type="button" aria-expanded={lama} onClick={() => setLama(!lama)} className="w-full px-3.5 py-2.5 flex items-center justify-between text-left text-[15px] font-semibold text-gray-900">
            <span>Nonaktif<span className="font-normal text-gray-400"> · {nonaktif.length}</span></span>
            <svg viewBox="0 0 20 20" fill="none" stroke="currentColor" strokeWidth="2" aria-hidden="true" className={`w-4 h-4 text-gray-300 transition-transform ${lama ? 'rotate-90' : ''}`}><path d="M7.5 5l5 5-5 5" strokeLinecap="round" strokeLinejoin="round" /></svg>
          </button>
          {lama && nonaktif.map(baris)}
        </section>
      )}
      {terbuka && !form && <LembarRincian k={terbuka} onTutup={() => setLihat('')} onUbah={() => setForm(terbuka.id)} />}
      {form && <LembarForm key={form} staf={form === 'baru' ? null : terbuka} semua={semua || []} onTutup={() => setForm(null)} />}
    </div>
  )
}
