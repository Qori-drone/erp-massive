'use client'

// Langganan (tab O&S): yang masih aktif, yang perlu diperpanjang, dan mencatat yang
// baru. Aturannya di lib/langganan.js. Akun toko hanya mencatat hitungan jam.
import { namaToko } from '@/lib/tim'
import SubjudulToko from '@/components/SubjudulToko'
import { tokoUntukIsi } from '@/lib/tokoAktif'
import { TOKO_REKAP } from '../_gaji/umum'
import { useEffect, useState } from 'react'
import { getDocs, collection, onSnapshot } from 'firebase/firestore'
import { db } from '@/lib/firebase'
import { useAuth } from '@/lib/auth'
import { DIBAYAR } from '@/lib/operasional'
import { jamWIB, tanggalWIB } from '@/lib/tanggal'
import { rapikan, samakan } from '@/lib/daftarUnit'
import { LAMA_BULAN, LAMA_JAM, SATUAN, bebanPerBulan, catatLangganan, hapusLangganan, hitungSampai, kueriLangganan, labelLama, muatNamaLangganan, perluDiperpanjang, sisaHari, susunLangganan, tambahNamaLangganan } from '@/lib/langganan'

const NAMA_BULAN = ['Jan', 'Feb', 'Mar', 'Apr', 'Mei', 'Jun', 'Jul', 'Agu', 'Sep', 'Okt', 'Nov', 'Des']
const formatRp = (n) => 'Rp ' + (n || 0).toLocaleString('id-ID')
const angka = (s) => Number(String(s ?? '').replace(/\D/g, '')) || 0
const wib = (t) => new Date(Date.parse(t) + 7 * 3600e3).toISOString()
const tgl = (t) => { const [y, m, d] = wib(t).slice(0, 10).split('-').map(Number); return `${d} ${NAMA_BULAN[m - 1]} ${y}` }
const jamnya = (t) => wib(t).slice(11, 16).replace(':', '.')
const sampai = (b) => (b.langgananLama?.satuan === 'jam' ? `sampai ${jamnya(b.langgananSampai)}` : `sampai ${tgl(b.langgananSampai)}`)
const sisa = (b) => { const n = sisaHari(b); return b.langgananLama?.satuan === 'jam' ? '' : n <= 0 ? 'sudah habis' : `${n} hari lagi` }
const kelasInput = 'w-full min-w-0 h-11 px-3 rounded-xl border border-gray-300 bg-white text-[15px] text-gray-900 outline-none focus:border-blue-500'
const pil = (aktif) => `h-10 px-3 rounded-full text-[13px] ${aktif ? 'bg-blue-600 text-white font-medium' : 'bg-gray-100 text-gray-600'}`

function Lembar({ judul, onTutup, tinggi = '', children }) {
  return (
    <div className="fixed inset-0 z-[80] bg-black/50 flex items-end md:items-center md:justify-center" onClick={onTutup}>
      <div role="dialog" aria-label={judul} onClick={(e) => e.stopPropagation()}
        className={`w-full md:max-w-md max-h-[90dvh] ${tinggi} flex flex-col bg-white rounded-t-3xl md:rounded-2xl shadow-2xl px-4 pt-4 pb-[calc(1rem+env(safe-area-inset-bottom))]`}>
        <div className="shrink-0 flex items-center gap-2 mb-3">
          <p className="flex-1 min-w-0 truncate text-[16px] font-semibold text-gray-900">{judul}</p>
          <button type="button" onClick={onTutup} aria-label="Tutup" className="shrink-0 w-8 h-8 rounded-full bg-gray-100 text-gray-500">✕</button>
        </div>
        <div className="flex-1 min-h-0 overflow-y-auto overscroll-contain">{children}</div>
      </div>
    </div>
  )
}
const Isian = ({ label, children }) => (
  <label className="block min-w-0"><span className="block mb-1 text-[13px] text-gray-500">{label}</span>{children}</label>
)

function PilihNama({ bisaTambah, onPilih, onTutup }) {
  const [data, setData] = useState(null)
  const [cari, setCari] = useState('')
  const [sibuk, setSibuk] = useState(false)
  useEffect(() => { muatNamaLangganan().then(setData).catch(() => setData({ id: '', nama: [] })) }, [])
  const q = samakan(cari)
  const tampil = (data?.nama || []).filter((x) => !q || samakan(x).includes(q))
  const baru = bisaTambah && data?.id && q && !data.nama.some((x) => samakan(x) === q) ? rapikan(cari) : ''
  const pilih = (x) => { onPilih(x); onTutup() }
  const tambah = async () => {
    setSibuk(true)
    try { await tambahNamaLangganan(data.id, baru); pilih(baru) } catch (e) { setSibuk(false); alert('Gagal menyimpan: ' + e.message) }
  }
  return (
    <Lembar judul="Langganan apa?" onTutup={onTutup} tinggi="h-[70dvh]">
      <input type="search" value={cari} maxLength={40} onChange={(e) => setCari(e.target.value)} placeholder={bisaTambah ? 'Cari atau tulis yang baru' : 'Cari'} aria-label="Cari langganan" className="w-full h-11 mb-3 px-3.5 rounded-xl bg-gray-100 outline-none" />
      {!data && <p className="py-8 text-center text-sm text-gray-400">Memuat…</p>}
      <div className="grid grid-cols-2 gap-1.5">{tampil.map((x) => <button key={x} type="button" onClick={() => pilih(x)} className="min-w-0 min-h-11 px-2 py-1.5 rounded-xl bg-gray-100 text-[14px] leading-tight text-gray-800 break-words active:bg-gray-200">{x}</button>)}</div>
      {baru && <button type="button" disabled={sibuk} onClick={tambah} className="mt-3 w-full px-3 py-2.5 rounded-xl border border-dashed border-gray-300 text-left text-sm text-blue-600 disabled:opacity-40">+ Tambah “{baru}”</button>}
    </Lembar>
  )
}

const TOKO_BUKA = tokoUntukIsi(TOKO_REKAP)
function LembarBaru({ awal, tokoSendiri, daftarToko, onTutup }) {
  const [isian, setF] = useState({ nama: '', lama: null, harga: '', tanggal: tanggalWIB(), jam: jamWIB().replace('.', ':'), dibayar: 'pusat', keterangan: '', toko: tokoSendiri || '', ...awal })
  const f = isian.toko ? isian : { ...isian, toko: daftarToko[0] || '' }
  const [pilihNama, setPilihNama] = useState(false)
  const [lain, setLain] = useState(null) // lama yang tidak ada di pilihan: { n, satuan }
  const [sibuk, setSibuk] = useState(false)
  const ubah = (x) => setF((p) => ({ ...p, ...x }))
  const pilihan = tokoSendiri ? LAMA_JAM : [...LAMA_JAM, ...LAMA_BULAN]
  const lama = lain ? (lain.n > 0 ? lain : null) : f.lama
  const harga = angka(f.harga)
  const bisa = !sibuk && f.nama && lama && harga > 0 && f.tanggal && f.toko && (lama.satuan !== 'jam' || f.jam)
  const panjang = lama?.satuan === 'bulan' && lama.n > 1
  const simpan = async () => {
    setSibuk(true)
    try {
      await catatLangganan({ ...f, kodeToko: f.toko, lama, harga, dibayar: tokoSendiri ? 'toko' : f.dibayar, olehToko: !!tokoSendiri })
      onTutup()
    } catch (e) { setSibuk(false); alert('Gagal menyimpan: ' + e.message) }
  }
  return (
    <>
      <Lembar judul="Langganan Baru" onTutup={() => !sibuk && onTutup()}>
        <div className="flex flex-col gap-3">
          {daftarToko.length > 1 && !tokoSendiri && (
            <div role="radiogroup" aria-label="Toko" className="flex gap-1.5">
              {daftarToko.map((k) => <button key={k} type="button" role="radio" aria-checked={f.toko === k} onClick={() => ubah({ toko: k })} className={`flex-1 ${pil(f.toko === k)}`}>{namaToko(k)}</button>)}
            </div>
          )}
          <div>
            <span className="block mb-1 text-[13px] text-gray-500">Langganan</span>
            <button type="button" aria-label="Nama langganan" onClick={() => setPilihNama(true)} className={`${kelasInput} flex items-center gap-2 text-left`}>
              <span className={`flex-1 min-w-0 truncate ${f.nama ? '' : 'text-gray-400'}`}>{f.nama || 'Pilih'}</span><span aria-hidden="true" className="text-gray-400">›</span>
            </button>
          </div>
          <div role="radiogroup" aria-label="Lama" className="grid grid-cols-4 gap-1.5">
            <span className="col-span-4 text-[13px] text-gray-500">Lama</span>
            {pilihan.map(([n, satuan]) => { const kena = !lain && f.lama?.n === n && f.lama?.satuan === satuan; return <button key={n + satuan} type="button" role="radio" aria-checked={kena} onClick={() => { setLain(null); ubah({ lama: { n, satuan } }) }} className={pil(kena)}>{n} {satuan}</button> })}
            <button type="button" role="radio" aria-checked={!!lain} onClick={() => setLain({ n: 0, satuan: tokoSendiri ? 'jam' : 'bulan' })} className={pil(!!lain)}>Lain</button>
          </div>
          {lain && (
            <div className="flex gap-1.5">
              <input aria-label="Lama lainnya" inputMode="numeric" value={lain.n || ''} placeholder="0" onChange={(e) => setLain({ ...lain, n: Math.min(120, angka(e.target.value)) })} className={`${kelasInput} w-20! shrink-0 text-center`} />
              {Object.keys(SATUAN).filter((s) => !tokoSendiri || s === 'jam').map((s) => <button key={s} type="button" aria-pressed={lain.satuan === s} onClick={() => setLain({ ...lain, satuan: s })} className={`flex-1 h-11! ${pil(lain.satuan === s)}`}>{s}</button>)}
            </div>
          )}
          <Isian label="Harga (Rp)"><input aria-label="Harga" inputMode="numeric" value={harga ? harga.toLocaleString('id-ID') : ''} placeholder="0" onChange={(e) => ubah({ harga: angka(e.target.value) })} className={kelasInput} /></Isian>
          <div className="grid grid-cols-2 gap-3">
            <Isian label="Mulai"><input type="date" aria-label="Mulai" value={f.tanggal} min={tokoSendiri ? '2027-01-01' : undefined} onChange={(e) => ubah({ tanggal: e.target.value })} className={kelasInput} /></Isian>
            {lama?.satuan === 'jam' ? <Isian label="Jam"><input type="time" aria-label="Jam mulai" value={f.jam} onChange={(e) => ubah({ jam: e.target.value })} className={kelasInput} /></Isian>
              : <div><span className="block mb-1 text-[13px] text-gray-500">Habis</span><p data-habis className="h-11 flex items-center text-[15px] text-gray-900">{lama && f.tanggal ? tgl(hitungSampai(f.tanggal, '00:00', lama)) : '-'}</p></div>}
          </div>
          {!tokoSendiri && (
            <div role="radiogroup" aria-label="Dibayar dari" className="flex flex-wrap gap-1.5">
              <span className="w-full text-[13px] text-gray-500">Dibayar dari</span>
              {Object.entries(DIBAYAR).map(([k, label]) => <button key={k} type="button" role="radio" aria-checked={f.dibayar === k} onClick={() => ubah({ dibayar: k })} className={`flex-1 ${pil(f.dibayar === k)}`}>{label}</button>)}
            </div>
          )}
          <input aria-label="Keterangan" value={f.keterangan} maxLength={80} placeholder="Keterangan (opsional)" onChange={(e) => ubah({ keterangan: e.target.value })} className={kelasInput} />
          <p className="h-5 text-[13px] text-gray-500">{panjang && harga > 0 && `Bebannya dibagi ${formatRp(Math.round(harga / lama.n))} per bulan.`}</p>
          <button type="button" disabled={!bisa} onClick={simpan} className="h-12 rounded-xl bg-blue-600 text-white font-semibold disabled:opacity-40">{sibuk ? 'Menyimpan…' : 'Simpan'}</button>
        </div>
      </Lembar>
      {pilihNama && <PilihNama bisaTambah={!tokoSendiri} onPilih={(x) => ubah({ nama: x })} onTutup={() => setPilihNama(false)} />}
    </>
  )
}

export default function Langganan() {
  const { user } = useAuth()
  const owner = user?.role === 'owner'
  const tokoSendiri = user?.role === 'toko' ? user.kodeToko : null
  const [data, setData] = useState(null)
  const [gagal, setGagal] = useState(false)
  const [daftarToko, setDaftarToko] = useState([])
  const [baru, setBaru] = useState(null) // isian awal formulir
  const [lihat, setLihat] = useState(null) // id
  const [sibuk, setSibuk] = useState(false)

  useEffect(() => {
    if (!user) return
    return onSnapshot(kueriLangganan(), (s) => { setData(s.docs.map((d) => ({ id: d.id, ...d.data() }))); setGagal(false) }, () => setGagal(true))
  }, [user])
  useEffect(() => {
    if (!owner) return
    getDocs(collection(db, 'toko')).then((s) => setDaftarToko([...new Set(s.docs.map((d) => d.data().kode).filter(Boolean))].sort((a, b) => b.localeCompare(a)))).catch(() => {})
  }, [owner])
  useEffect(() => {
    const buka = () => setBaru({})
    window.addEventListener('erp:langganan-baru', buka)
    return () => window.removeEventListener('erp:langganan-baru', buka)
  }, [])

  const daftar = susunLangganan((data || []).filter((b) => !tokoSendiri || (b.kodeToko === tokoSendiri && b.langgananLama?.satuan === 'jam')))
  const perlu = daftar.filter(perluDiperpanjang)
  const aktif = daftar.filter((b) => !perluDiperpanjang(b))
  const bulanan = daftar.filter((b) => sisaHari(b) > 0).reduce((s, b) => s + bebanPerBulan(b), 0)
  const pilih = daftar.find((b) => b.id === lihat)
  const perpanjang = (b) => {
    const mulai = wib(new Date(Math.max(Date.parse(b.langgananSampai) + 60e3, 0)).toISOString()).slice(0, 10)
    setLihat(null)
    setBaru({ nama: b.sub, lama: b.langgananLama, harga: b.langgananHarga, tanggal: mulai, dibayar: b.cash > 0 ? 'toko' : 'pusat', toko: b.kodeToko })
  }
  const hapus = async (b) => {
    if (!confirm(`Hapus langganan ${b.sub} ${formatRp(b.langgananHarga)}? Pembayaran dan jatah bulanannya ikut terhapus.`)) return
    setSibuk(true)
    try { await hapusLangganan(b); setLihat(null) } catch (e) { alert('Gagal menghapus: ' + e.message) }
    setSibuk(false)
  }
  const baris = (b) => (
    <li key={b.id}><button type="button" onClick={() => setLihat(b.id)} className="w-full px-3.5 py-2.5 flex items-center justify-between gap-3 text-left active:bg-gray-50">
      <span className="min-w-0"><span className="block truncate text-sm text-gray-900">{b.sub}</span><span className={`block truncate text-xs ${perluDiperpanjang(b) ? 'text-amber-700' : 'text-gray-400'}`}>{[sampai(b), sisa(b), daftarToko.length > 1 && b.kodeToko].filter(Boolean).join(' · ')}</span></span>
      <span className="shrink-0 text-right text-sm font-semibold tabular-nums text-gray-900">{formatRp(b.langgananHarga)}<span className="block text-xs font-normal text-gray-400">{labelLama(b.langgananLama)}</span></span>
    </button></li>
  )

  return (
    <div className="px-3 py-3">
      {!tokoSendiri && <SubjudulToko kode={TOKO_BUKA.length === 1 && TOKO_BUKA[0]} />}
      {!tokoSendiri && (
        <div className="px-3.5 py-3 rounded-xl bg-white flex items-center justify-between text-sm">
          <span className="text-gray-500">Beban per bulan</span><span className="font-semibold tabular-nums text-gray-900">{data ? formatRp(bulanan) : '…'}</span>
        </div>
      )}
      {gagal ? <p className="py-10 text-center text-sm text-red-600">Langganan gagal dimuat. Periksa koneksi lalu buka lagi.</p> : !data ? <p className="py-10 text-center text-sm text-gray-400">Memuat…</p> : <>
        {perlu.length > 0 && <>
          <p className="mt-3 mb-1 px-1 text-xs font-medium text-amber-700">Perlu diperpanjang · {perlu.length}</p>
          <ul aria-label="Perlu diperpanjang" className="bg-white rounded-xl overflow-hidden divide-y divide-gray-100">{perlu.map(baris)}</ul>
        </>}
        {aktif.length > 0 && <>
          <p className="mt-3 mb-1 px-1 text-xs font-medium text-gray-500">Aktif</p>
          <ul aria-label="Langganan aktif" className="bg-white rounded-xl overflow-hidden divide-y divide-gray-100">{aktif.map(baris)}</ul>
        </>}
        {daftar.length === 0 && <p className="py-10 text-center text-sm text-gray-400">Belum ada langganan aktif.<br />Ketuk + di kanan atas untuk mencatat.</p>}
      </>}
      {pilih && (
        <Lembar judul={pilih.sub} onTutup={() => !sibuk && setLihat(null)}>
          <dl className="text-sm divide-y divide-gray-100">
            {[['Harga', formatRp(pilih.langgananHarga)], ['Lama', labelLama(pilih.langgananLama)], ['Mulai', pilih.langgananLama?.satuan === 'jam' ? `${tgl(pilih.langgananMulai)}, ${jamnya(pilih.langgananMulai)}` : tgl(pilih.langgananMulai)], ['Habis', [pilih.langgananLama?.satuan === 'jam' ? jamnya(pilih.langgananSampai) : tgl(pilih.langgananSampai), sisa(pilih)].filter(Boolean).join(' · ')],
              ...(pilih.langgananLama?.satuan === 'bulan' && pilih.langgananLama.n > 1 ? [['Per bulan', formatRp(bebanPerBulan(pilih))]] : []), ['Toko', pilih.kodeToko]].map(([k, v]) => <div key={k} className="py-2.5 flex justify-between gap-3"><dt className="text-gray-500">{k}</dt><dd className="text-right text-gray-900 tabular-nums">{v}</dd></div>)}
          </dl>
          {owner && <div className="mt-3 flex gap-2">
            {pilih.langgananKode && <button type="button" disabled={sibuk} onClick={() => hapus(pilih)} className="h-12 px-5 rounded-xl text-sm font-medium text-red-600 bg-red-50 disabled:opacity-40">Hapus</button>}
            <button type="button" disabled={sibuk} onClick={() => perpanjang(pilih)} className="flex-1 h-12 rounded-xl bg-blue-600 text-white text-sm font-semibold disabled:opacity-40">Perpanjang</button>
          </div>}
        </Lembar>
      )}
      {baru && <LembarBaru awal={baru} tokoSendiri={tokoSendiri} daftarToko={tokoUntukIsi(daftarToko)} onTutup={() => setBaru(null)} />}
    </div>
  )
}
