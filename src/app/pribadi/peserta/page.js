'use client'

// Peserta Kursus. Dua jenis:
//  - Kursus (berbayar): koleksi `pribadiPeserta`; uang yang sudah dibayar otomatis
//    masuk Pemasukan Pribadi (lib/pemasukan.js).
//  - Magang LPK: gratis, tapi bagi hasilnya hanya 20% margin (1/5) sehingga
//    lebih menguntungkan toko. Disimpan sebagai staf magang (koleksi `karyawan`),
//    jadi sekali input langsung muncul di Staf, Presensi & Penentuan Gaji.
import { useEffect, useState } from 'react'
import { useRouter } from 'next/navigation'
import { db } from '@/lib/firebase'
import { addDoc, collection, deleteDoc, deleteField, doc, onSnapshot, updateDoc } from 'firebase/firestore'
import { formatTanggalID, tanggalWIB } from '@/lib/tanggal'
import { totalBayar } from '@/lib/pemasukan'
import { namaBentrok, rapikan, tambahStaf } from '@/lib/staf'
import { TOKO } from '@/lib/uangToko'
import { Pilihan, jamSekarang, kelasInput as kelasKotak } from '../_ui/CatatanBulanan'
import { PetakIsian, kelasInput } from '../_ui/kas'
import { Lembar, angka, formatRp, useKhususOwner } from '../_ui/umum'

const BAGI_HASIL_MAGANG = 20
const JENIS = ['Kursus', 'Magang LPK']
const tgl = (iso) => (iso ? formatTanggalID(iso, { day: 'numeric', month: 'short', year: 'numeric' }) : '')
const ribuan = (v) => (angka(v) ? angka(v).toLocaleString('id-ID') : '')
const nomorWa = (s) => { const d = String(s || '').replace(/\D/g, ''); return d.startsWith('0') ? `62${d.slice(1)}` : d }
const adalahMagang = (k) => k.role !== 'owner' && (k.statusKerja === 'Magang' || (!k.statusKerja && !!k.bagiHasil))
const FIELD = ['nama', 'noHp', 'alamat', 'tanggalMulai', 'tanggalSelesai', 'keterangan']
const idBayar = () => `b${Date.now().toString(36)}${Math.random().toString(36).slice(2, 6)}`

function LembarForm({ awal, jenisAwal, kursus, staf, onTutup, onSelesai }) {
  const [f, setF] = useState(() => ({ ...Object.fromEntries(FIELD.map((k) => [k, awal?.[k] || ''])), jenis: jenisAwal, kursusId: awal?.kursusId ?? kursus[0]?.id ?? '', biaya: awal?.biaya ?? kursus[0]?.biaya ?? 0, dibayar: null, panggilan: '', lpk: '', ...(awal ? {} : { tanggalMulai: tanggalWIB() }) }))
  const [sibuk, setSibuk] = useState(false)
  const magang = f.jenis === 'Magang LPK'
  const dibayar = f.dibayar ?? f.biaya // belum diketik = dianggap lunas
  const isian = (k, label, sisa = {}, lebar = '') => (
    <div className={lebar}><PetakIsian label={label} terisi={false}><input aria-label={label} maxLength={150} value={f[k]} onChange={(e) => setF((p) => ({ ...p, [k]: e.target.value }))} className={kelasInput} {...sisa} /></PetakIsian></div>
  )
  const uang = (k, label, nilai) => (
    <PetakIsian label={label} terisi={false}><input inputMode="numeric" aria-label={label} placeholder="0" value={ribuan(nilai)} onFocus={(e) => e.target.select()} onChange={(e) => setF((p) => ({ ...p, [k]: angka(e.target.value) }))} className={kelasInput} /></PetakIsian>
  )
  const simpan = async () => {
    const isi = Object.fromEntries(FIELD.map((k) => [k, rapikan(f[k])]))
    if (magang) {
      const data = { nama: isi.nama, namaPanggilan: rapikan(f.panggilan) || isi.nama.split(' ')[0], noHp: isi.noHp, alamatRumah: isi.alamat, tanggalMulai: isi.tanggalMulai, keterangan: isi.keterangan, lpk: rapikan(f.lpk), jabatan: 'Teknisi', role: 'teknisi', kodeToko: TOKO, statusKerja: 'Magang', gajiHarian: 0, uangMakan: 0, bagiHasil: BAGI_HASIL_MAGANG }
      const bentrok = namaBentrok(data, staf)
      if (bentrok) { alert(bentrok); return }
      setSibuk(true)
      try { await tambahStaf(data, staf); onSelesai('Magang LPK') } catch (e) { alert('Gagal menyimpan: ' + e.message); setSibuk(false) }
      return
    }
    setSibuk(true)
    const data = { ...isi, kursusId: f.kursusId, kursusNama: kursus.find((k) => k.id === f.kursusId)?.nama || awal?.kursusNama || 'Kursus', biaya: angka(f.biaya) }
    try {
      if (awal) await updateDoc(doc(db, 'pribadiPeserta', awal.id), data)
      else await addDoc(collection(db, 'pribadiPeserta'), { ...data, bayar: angka(dibayar) ? { [idBayar()]: { nominal: angka(dibayar), tanggal: tanggalWIB(), jam: jamSekarang() } } : {}, dicatatPada: new Date().toISOString() })
      onSelesai('Kursus')
    } catch (e) { alert('Gagal menyimpan: ' + e.message); setSibuk(false) }
  }
  return (
    <Lembar judul={awal ? 'Ubah Peserta' : 'Peserta Baru'} onTutup={() => !sibuk && onTutup()} tinggi="h-[39rem]"
      bawah={<button type="button" onClick={simpan} disabled={sibuk || !f.nama.trim()} className="w-full h-12 rounded-xl bg-blue-600 text-sm font-semibold text-white disabled:bg-gray-200 disabled:text-gray-400">{sibuk ? 'Menyimpan…' : 'Simpan'}</button>}>
      {!awal && <div className="mb-3"><Pilihan label="Jenis peserta" daftar={JENIS} nilai={f.jenis} onPilih={(jenis) => setF((p) => ({ ...p, jenis }))} /></div>}
      <div className="grid grid-cols-2 gap-2">
        {isian('nama', 'Nama lengkap', {}, 'col-span-2')}
        {magang ? isian('panggilan', 'Nama panggilan') : null}
        {isian('noHp', 'No. WhatsApp', { inputMode: 'tel' }, magang ? '' : 'col-span-2')}
        {isian('alamat', 'Alamat', {}, 'col-span-2')}
        {magang ? isian('lpk', 'Asal LPK', {}, 'col-span-2') : (
          <div className="col-span-2">
            <PetakIsian label="Kursus" terisi={false}>
              <select aria-label="Kursus" value={f.kursusId} onChange={(e) => setF((p) => ({ ...p, kursusId: e.target.value, biaya: kursus.find((k) => k.id === e.target.value)?.biaya ?? p.biaya }))} className={`${kelasInput} appearance-none`}>
                {!kursus.some((k) => k.id === f.kursusId) && <option value={f.kursusId}>{awal?.kursusNama || 'Belum ada di Opsi Kursus'}</option>}
                {kursus.map((k) => <option key={k.id} value={k.id}>{k.nama}</option>)}
              </select>
            </PetakIsian>
          </div>
        )}
        {isian('tanggalMulai', 'Mulai', { type: 'date' }, magang ? 'col-span-2' : '')}
        {!magang && isian('tanggalSelesai', 'Selesai', { type: 'date' })}
        {!magang && <div className={awal ? 'col-span-2' : ''}>{uang('biaya', 'Biaya', f.biaya)}</div>}
        {!magang && !awal && uang('dibayar', 'Dibayar hari ini', dibayar)}
        {isian('keterangan', 'Keterangan', { placeholder: 'Opsional' }, 'col-span-2')}
      </div>
      <p className="mt-3 px-1 text-xs text-gray-400">{magang ? `Gratis. Otomatis menjadi staf magang dengan bagi hasil ${BAGI_HASIL_MAGANG}% margin.` : awal ? 'Pembayaran diubah dari rincian peserta.' : 'Yang dibayar otomatis masuk Pemasukan Pribadi.'}</p>
    </Lembar>
  )
}

function LembarBayar({ p, awal, onTutup }) {
  const sisa = Math.max(0, p.biaya - totalBayar(p))
  const [f, setF] = useState(() => ({ nominal: awal?.nominal ?? sisa, tanggal: awal?.tanggal || tanggalWIB(), jam: awal?.jam || jamSekarang() }))
  const [sibuk, setSibuk] = useState(false)
  const tulis = async (nilai) => {
    setSibuk(true)
    try { await updateDoc(doc(db, 'pribadiPeserta', p.id), { [`bayar.${awal?.id || idBayar()}`]: nilai }); onTutup() } catch (e) { alert('Gagal menyimpan: ' + e.message); setSibuk(false) }
  }
  return (
    <Lembar judul={`${awal ? 'Ubah pembayaran' : 'Pembayaran'} · ${p.nama}`} onTutup={() => !sibuk && onTutup()}
      bawah={(
        <div className="flex gap-2">
          {awal && <button type="button" disabled={sibuk} onClick={() => confirm(`Hapus pembayaran ${formatRp(awal.nominal)} ini?`) && tulis(deleteField())} className="h-12 px-5 rounded-xl bg-red-50 text-sm font-medium text-red-600">Hapus</button>}
          <button type="button" disabled={sibuk || !angka(f.nominal) || !f.tanggal} onClick={() => tulis({ nominal: angka(f.nominal), tanggal: f.tanggal, jam: f.jam || '12:00' })} className="flex-1 h-12 rounded-xl bg-blue-600 text-sm font-semibold text-white disabled:opacity-40">{sibuk ? 'Menyimpan…' : 'Simpan'}</button>
        </div>
      )}>
      <div className="flex flex-col gap-3.5">
        <label className="flex items-baseline gap-2 border-b border-gray-200 pb-1.5 focus-within:border-blue-500">
          <span className="text-gray-400">Rp</span>
          <input inputMode="numeric" aria-label="Nominal bayar" placeholder="0" value={ribuan(f.nominal)} onFocus={(e) => e.target.select()} onChange={(e) => setF((x) => ({ ...x, nominal: angka(e.target.value) }))} className="flex-1 min-w-0 bg-transparent outline-none text-[22px]! font-semibold tabular-nums text-gray-900" />
        </label>
        <div className="flex items-center gap-2">
          <span className="shrink-0 mr-1 text-[13px] text-gray-500">Waktu</span>
          <input type="date" aria-label="Tanggal bayar" value={f.tanggal} max={tanggalWIB()} onChange={(e) => setF((x) => ({ ...x, tanggal: e.target.value, jam: e.target.value === tanggalWIB() ? jamSekarang() : '12:00' }))} className={kelasKotak} />
          <span className="w-28 shrink-0"><input type="time" aria-label="Jam bayar" value={f.jam} onChange={(e) => setF((x) => ({ ...x, jam: e.target.value }))} className={kelasKotak} /></span>
        </div>
      </div>
    </Lembar>
  )
}

function LembarPeserta({ p, onTutup, onUbah, onBayar }) {
  const dibayar = totalBayar(p)
  const sisa = p.biaya - dibayar
  const riwayat = Object.entries(p.bayar || {}).map(([id, b]) => ({ id, ...b })).sort((a, b) => `${b.tanggal}${b.jam}`.localeCompare(`${a.tanggal}${a.jam}`))
  const hapus = async () => {
    if (!confirm(`Hapus ${p.nama}?${dibayar ? ` Pembayarannya ${formatRp(dibayar)} ikut hilang dari Pemasukan Pribadi.` : ''}`)) return
    try { await deleteDoc(doc(db, 'pribadiPeserta', p.id)); onTutup() } catch (e) { alert('Gagal menghapus: ' + e.message) }
  }
  const data = [['Kursus', p.kursusNama], ['WhatsApp', p.noHp], ['Alamat', p.alamat], ['Mulai', tgl(p.tanggalMulai)], ['Selesai', tgl(p.tanggalSelesai)], ['Keterangan', p.keterangan]].filter(([, v]) => v)
  return (
    <Lembar judul={p.nama} onTutup={onTutup} tinggi="h-[36rem]"
      atas={(
        <div className="shrink-0 px-4 pb-3 border-b border-gray-100">
          <p className="text-xs text-gray-400">{sisa > 0 ? 'Belum dibayar' : 'Lunas'}</p>
          <p data-sisa className={`text-[22px] leading-7 font-semibold tabular-nums ${sisa > 0 ? 'text-red-600' : 'text-green-700'}`}>{formatRp(sisa > 0 ? sisa : dibayar)}</p>
          <p className="text-xs text-gray-400 tabular-nums">Dibayar {formatRp(dibayar)} dari {formatRp(p.biaya)}</p>
        </div>
      )}
      bawah={(
        <div className="flex gap-2">
          <button type="button" onClick={hapus} className="h-12 px-4 rounded-xl bg-red-50 text-sm font-medium text-red-600">Hapus</button>
          <button type="button" onClick={onUbah} className="flex-1 h-12 rounded-xl bg-gray-100 text-sm font-semibold text-gray-700">Ubah data</button>
          <button type="button" onClick={() => onBayar(null)} className="flex-1 h-12 rounded-xl bg-blue-600 text-sm font-semibold text-white">Tambah bayar</button>
        </div>
      )}>
      <p className="mt-3 text-xs text-gray-400">Pembayaran</p>
      {riwayat.length === 0 ? <p className="py-2 text-sm text-gray-300">Belum ada</p> : (
        <ul className="divide-y divide-gray-100">
          {riwayat.map((b) => <li key={b.id}><button type="button" onClick={() => onBayar(b)} className="w-full py-2.5 flex justify-between gap-3 text-left text-sm active:bg-gray-50"><span className="text-gray-500">{tgl(b.tanggal)}</span><span className="font-medium tabular-nums text-gray-900">{formatRp(b.nominal)}</span></button></li>)}
        </ul>
      )}
      <dl className="mt-2">
        {data.map(([l, v]) => <div key={l} className="py-2.5 flex justify-between gap-6 border-t border-gray-100 text-sm"><dt className="shrink-0 text-gray-500">{l}</dt><dd className="min-w-0 text-right break-words text-gray-900">{l === 'WhatsApp' ? <a href={`https://wa.me/${nomorWa(v)}`} target="_blank" rel="noreferrer" className="font-medium text-blue-600">{v}</a> : v}</dd></div>)}
      </dl>
    </Lembar>
  )
}

export default function PesertaPage() {
  const owner = useKhususOwner()
  const router = useRouter()
  const [data, setData] = useState({})
  const [gagal, setGagal] = useState(false)
  const [jenis, setJenis] = useState('Kursus')
  const [lihat, setLihat] = useState('')
  const [form, setForm] = useState(null) // 'baru' | id
  const [bayar, setBayar] = useState(undefined) // undefined = tertutup, null = baru
  useEffect(() => {
    if (!owner) return
    const lepas = Object.entries({ peserta: 'pribadiPeserta', kursus: 'pribadiKursus', staf: 'karyawan' }).map(([k, kol]) => onSnapshot(collection(db, kol),
      (s) => setData((x) => ({ ...x, [k]: s.docs.map((d) => ({ id: d.id, ...d.data() })).sort((a, b) => (b.tanggalMulai || '').localeCompare(a.tanggalMulai || '') || a.nama.localeCompare(b.nama)) })), () => setGagal(true)))
    return () => lepas.forEach((u) => u())
  }, [owner])
  useEffect(() => {
    const baru = () => setForm('baru')
    window.addEventListener('erp:peserta-baru', baru)
    return () => window.removeEventListener('erp:peserta-baru', baru)
  }, [])
  if (!owner) return null
  const siap = data.peserta && data.kursus && data.staf
  const peserta = data.peserta || []
  const magang = (data.staf || []).filter(adalahMagang).sort((a, b) => !!b.statusAktif - !!a.statusAktif)
  const terbuka = peserta.find((p) => p.id === lihat)
  const sisa = (p) => Math.max(0, p.biaya - totalBayar(p))
  const kosong = <p className="py-10 text-center text-sm text-gray-400">Belum ada peserta.<br />Ketuk + di kanan atas untuk menambah.</p>
  const baris = (kunci, onKlik, nama, ket, kanan, warna) => (
    <li key={kunci}>
      <button type="button" onClick={onKlik} className="w-full px-3.5 py-3 flex items-center justify-between gap-3 text-left active:bg-gray-50">
        <span className="min-w-0"><span className="block truncate text-sm font-medium text-gray-900">{nama}</span><span className="block truncate text-xs text-gray-400">{ket}</span></span>
        <span className={`shrink-0 text-sm tabular-nums ${warna}`}>{kanan}</span>
      </button>
    </li>
  )
  return (
    <div className="px-3 py-3 md:p-8 md:max-w-2xl md:mx-auto">
      <div className="hidden md:flex items-center gap-3 mb-5">
        <h1 className="flex-1 text-2xl font-bold text-gray-900">Peserta Kursus</h1>
        <button type="button" onClick={() => setForm('baru')} className="h-10 px-4 rounded-lg bg-blue-600 text-white text-sm font-medium">+ Peserta Baru</button>
      </div>
      <div role="radiogroup" aria-label="Jenis" className="mb-3 grid grid-cols-2 gap-1 p-1 rounded-xl bg-gray-200/70">
        {JENIS.map((j) => <button key={j} type="button" role="radio" aria-checked={jenis === j} onClick={() => setJenis(j)} className={`h-9 rounded-lg text-sm ${jenis === j ? 'bg-white font-semibold text-gray-900 shadow-sm' : 'text-gray-500'}`}>{j}</button>)}
      </div>
      {gagal ? <p className="py-10 text-center text-sm text-red-600">Gagal dimuat. Periksa koneksi lalu buka lagi.</p>
        : !siap ? <p className="py-10 text-center text-sm text-gray-400">Memuat…</p>
          : jenis === 'Kursus' ? (peserta.length === 0 ? kosong : (
            <>
              <div className="mb-3 px-3.5 py-3 grid grid-cols-2 gap-3 bg-white rounded-xl">
                {[['Sudah dibayar', totalSemua(peserta, totalBayar), 'text-gray-900'], ['Belum dibayar', totalSemua(peserta, sisa), 'text-red-600']].map(([l, n, w]) => <p key={l}><span className="block text-xs text-gray-400">{l}</span><span className={`block text-lg font-semibold tabular-nums ${n ? w : 'text-gray-300'}`}>{formatRp(n)}</span></p>)}
              </div>
              <ul aria-label="Daftar peserta" className="bg-white rounded-xl overflow-hidden divide-y divide-gray-100">
                {peserta.map((p) => baris(p.id, () => setLihat(p.id), p.nama, [p.kursusNama, tgl(p.tanggalMulai)].filter(Boolean).join(' · '), sisa(p) ? `Kurang ${formatRp(sisa(p))}` : 'Lunas', sisa(p) ? 'text-red-600' : 'text-green-700'))}
              </ul>
            </>
          )) : (magang.length === 0 ? kosong : (
            <>
              <ul aria-label="Daftar magang" className="bg-white rounded-xl overflow-hidden divide-y divide-gray-100">
                {magang.map((k) => baris(k.id, () => router.push('/staf'), rapikan(k.nama), [k.lpk, [tgl(k.tanggalMulai), !k.statusAktif && tgl(k.tanggalKeluar)].filter(Boolean).join(' – ')].filter(Boolean).join(' · '), k.statusAktif ? 'Aktif' : 'Selesai', k.statusAktif ? 'text-green-700' : 'text-gray-400'))}
              </ul>
              <p className="mt-3 px-1 text-xs text-gray-400">Belajar gratis, bagi hasil {BAGI_HASIL_MAGANG}% margin. Datanya sama dengan halaman Staf.</p>
            </>
          ))}
      {terbuka && !form && bayar === undefined && <LembarPeserta p={terbuka} onTutup={() => setLihat('')} onUbah={() => setForm(terbuka.id)} onBayar={setBayar} />}
      {terbuka && bayar !== undefined && <LembarBayar p={terbuka} awal={bayar} onTutup={() => setBayar(undefined)} />}
      {form && siap && <LembarForm awal={form === 'baru' ? null : peserta.find((p) => p.id === form)} jenisAwal={form === 'baru' ? jenis : 'Kursus'} kursus={data.kursus} staf={data.staf} onTutup={() => setForm(null)} onSelesai={(j) => { setForm(null); setJenis(j) }} />}
    </div>
  )
}
const totalSemua = (l, fn) => l.reduce((s, x) => s + fn(x), 0)
