'use client'

// Uang Titip: siapa menitip berapa, kapan, dan sudah diambil berapa. Halaman
// utama = saldo per orang; ketuk orangnya untuk riwayat. Data: lib/titipan.js.
// Uang toko dihitung otomatis dari catatan toko (lib/uangToko.js). Yang tampil di
// daftar = posisi toko: uang di tangan owner − sisa KUR + saldo KUR yang ditahan BRI
// (permintaan owner, 1 Jan 2027). Total di atas tetap hanya uang yang di tangan.
import { useCallback, useEffect, useState } from 'react'
import { bulanWIB, tanggalWIB } from '@/lib/tanggal'
import { dengarTitipan, riwayatTitipan, samaNama, simpanTitipan } from '@/lib/titipan'
import { BULAN_MULAI, NAMA_TOKO, geser, useUangToko } from '@/lib/uangToko'
import { db } from '@/lib/firebase'
import { collection, getDocs, limit, orderBy, query } from 'firebase/firestore'
import { hitungLiquid } from '@/lib/kasPribadi'
import { posisiTitipan } from '@/lib/neraca'
import { BarisRinci, JudulGeser, rupiah } from '../../_gaji/umum'
import { Pilihan, jamSekarang, kelasInput } from '../_ui/CatatanBulanan'
import { Lembar, angka, formatRp, labelBulan, labelTanggal, useKhususOwner } from '../_ui/umum'

const JENIS = { Titip: 'titip', Ambil: 'ambil' }
const teksJenis = (j) => (j === 'ambil' ? 'Ambil' : 'Titip')
const teksNilai = (c) => `${c.jenis === 'ambil' ? '−' : '+'} ${c.nominal.toLocaleString('id-ID')}`
const warnaNilai = (c) => (c.jenis === 'ambil' ? 'text-red-600' : 'text-green-700')

// awal: { orang?, catatan?, jenis }. Tanpa orang = pilih / ketik namanya.
function LembarIsi({ awal, daftar, onTutup, onSelesai }) {
  const c = awal.catatan
  const [f, setF] = useState(() => ({ nama: awal.orang?.nama || '', jenis: c?.jenis || awal.jenis || 'titip', nominal: c?.nominal || 0, keterangan: c?.keterangan || '', tanggal: c?.tanggal || tanggalWIB(), jam: c?.jam || jamSekarang() }))
  const [sibuk, setSibuk] = useState(false)
  const ubah = (x) => setF((p) => ({ ...p, ...x }))
  const orang = awal.orang || daftar.find((o) => samaNama(o.nama, f.nama))
  const lama = c ? (c.jenis === 'ambil' ? -c.nominal : c.nominal) : 0
  const sisa = (orang?.saldo || 0) - lama + (f.jenis === 'ambil' ? -1 : 1) * angka(f.nominal)
  const bisa = angka(f.nominal) > 0 && f.nama.trim() && f.tanggal && sisa >= 0 && !sibuk
  const jalankan = async (baru) => {
    setSibuk(true)
    try { onSelesai(await simpanTitipan({ idOrang: orang?.id, nama: f.nama, idCatatan: c?.id, baru })) } catch (e) { alert('Gagal menyimpan: ' + e.message); setSibuk(false) }
  }
  const simpan = () => bisa && jalankan({ jenis: f.jenis, nominal: angka(f.nominal), tanggal: f.tanggal, jam: f.jam || '12:00', keterangan: f.keterangan.trim() })
  return (
    <Lembar judul={awal.orang ? `${c ? 'Ubah catatan' : teksJenis(f.jenis)} · ${awal.orang.nama}` : 'Catat Titipan'} onTutup={() => !sibuk && onTutup()}
      bawah={(
        <div className="flex gap-2">
          {c && <button type="button" disabled={sibuk} onClick={() => confirm(`Hapus catatan ${teksJenis(c.jenis).toLowerCase()} ${formatRp(c.nominal)} ini?`) && jalankan(null)} className="h-12 px-5 rounded-xl text-sm font-medium text-red-600 bg-red-50">Hapus</button>}
          <button type="button" onClick={simpan} disabled={!bisa} className="flex-1 h-12 rounded-xl bg-blue-600 text-white text-sm font-semibold disabled:opacity-40">{sibuk ? 'Menyimpan…' : 'Simpan'}</button>
        </div>
      )}>
      <div className="flex flex-col gap-3.5">
        <Pilihan label="Jenis" daftar={Object.keys(JENIS)} nilai={teksJenis(f.jenis)} onPilih={(k) => ubah({ jenis: JENIS[k] })} />
        <label className="flex items-baseline gap-2 border-b border-gray-200 pb-1.5 focus-within:border-blue-500">
          <span className="text-gray-400">Rp</span>
          <input inputMode="numeric" aria-label="Nominal" placeholder="0" value={angka(f.nominal) ? angka(f.nominal).toLocaleString('id-ID') : ''}
            onChange={(e) => ubah({ nominal: angka(e.target.value) })} className="flex-1 min-w-0 bg-transparent outline-none text-[22px]! font-semibold tabular-nums text-gray-900" />
        </label>
        {!awal.orang && (
          <div>
            <input aria-label="Punya siapa" placeholder="Punya siapa" maxLength={40} value={f.nama} onChange={(e) => ubah({ nama: e.target.value })} className={kelasInput} />
            {daftar.length > 0 && (
              <div className="mt-2 flex gap-1.5 overflow-x-auto">
                {daftar.map((o) => (
                  <button key={o.id} type="button" aria-pressed={orang?.id === o.id} onClick={() => ubah({ nama: o.nama })}
                    className={`shrink-0 h-9 px-3.5 rounded-full text-[13px] ${orang?.id === o.id ? 'bg-blue-600 text-white font-medium' : 'bg-gray-100 text-gray-600'}`}>{o.nama}</button>
                ))}
              </div>
            )}
          </div>
        )}
        <input aria-label="Keterangan" placeholder="Keterangan (opsional)" value={f.keterangan} onChange={(e) => ubah({ keterangan: e.target.value })} className={kelasInput} />
        <div className="flex items-center gap-2">
          <span className="shrink-0 mr-1 text-[13px] text-gray-500">Waktu</span>
          <input type="date" aria-label="Tanggal" value={f.tanggal} max={tanggalWIB()} onChange={(e) => ubah({ tanggal: e.target.value, jam: e.target.value === tanggalWIB() ? jamSekarang() : '12:00' })} className={kelasInput} />
          <span className="w-28 shrink-0"><input type="time" aria-label="Jam" value={f.jam} onChange={(e) => ubah({ jam: e.target.value })} className={kelasInput} /></span>
        </div>
        <p data-sisa className="flex justify-between gap-3 text-sm text-gray-500"><span>Sisa titipan setelah ini</span>
          <span className={`tabular-nums font-medium ${sisa < 0 ? 'text-red-600' : 'text-gray-900'}`}>{sisa < 0 ? `kurang ${formatRp(-sisa)}` : formatRp(sisa)}</span></p>
      </div>
    </Lembar>
  )
}

function LembarOrang({ orang, onTutup, onIsi }) {
  const riwayat = riwayatTitipan(orang)
  return (
    <Lembar judul={orang.nama} onTutup={onTutup} tinggi="h-[32.25rem]"
      atas={(
        <div className="shrink-0 px-4 pb-3 border-b border-gray-100">
          <p className="text-xs text-gray-400">Masih dititipkan</p>
          <p data-saldo className="text-[22px] leading-7 font-semibold tabular-nums text-gray-900">{formatRp(orang.saldo)}</p>
        </div>
      )}
      bawah={(
        <div className="flex gap-2">
          <button type="button" disabled={!orang.saldo} onClick={() => onIsi({ orang, jenis: 'ambil' })} className="flex-1 h-12 rounded-xl bg-red-50 text-sm font-semibold text-red-600 disabled:opacity-40">Ambil</button>
          <button type="button" onClick={() => onIsi({ orang, jenis: 'titip' })} className="flex-1 h-12 rounded-xl bg-blue-600 text-sm font-semibold text-white">Titip lagi</button>
        </div>
      )}>
      <ul aria-label="Riwayat titipan" className="divide-y divide-gray-100">
        {riwayat.map((c) => (
          <li key={c.id}>
            <button type="button" onClick={() => onIsi({ orang, catatan: c })} className="w-full py-2.5 flex items-center justify-between gap-3 text-left active:bg-gray-50">
              <span className="min-w-0">
                <span className="block truncate text-sm text-gray-900">{labelTanggal(c.tanggal)}{c.jam && `, ${c.jam.replace(':', '.')}`}</span>
                <span className="block truncate text-xs text-gray-400">{[teksJenis(c.jenis), c.keterangan].filter(Boolean).join(' · ')}</span>
              </span>
              <span className="shrink-0 text-right tabular-nums">
                <span className={`block text-sm font-medium ${warnaNilai(c)}`}>{teksNilai(c)}</span>
                <span className="block text-xs text-gray-400">sisa {c.sisa.toLocaleString('id-ID')}</span>
              </span>
            </button>
          </li>
        ))}
      </ul>
    </Lembar>
  )
}

// Uang toko per bulan: dari mana masuknya, dipakai apa saja.
function LembarToko({ toko, posisi, onTutup }) {
  const bulanIni = [bulanWIB(), BULAN_MULAI].sort()[1]
  const [bulan, setBulan] = useState(bulanIni)
  const [buka, setBuka] = useState('')
  const h = toko.sebulan(bulan)
  return (
    <Lembar judul={NAMA_TOKO} onTutup={onTutup} tinggi="h-[36rem]"
      atas={(
        <div className="shrink-0 px-4 pb-2 border-b border-gray-100">
          <p className="text-xs text-gray-400">Posisi toko</p>
          <p data-saldo className={`text-[22px] leading-7 font-semibold tabular-nums ${posisi.total < 0 ? 'text-red-600' : 'text-gray-900'}`}>{rupiah(posisi.total)}</p>
          {[[toko.saldo < 0 ? 'Memakai uang Anda' : 'Uang di tangan Anda', toko.saldo], posisi.kur > 0 && ['Sisa hutang KUR', -posisi.kur], posisi.ditahan > 0 && ['Saldo KUR ditahan BRI', posisi.ditahan]].filter(Boolean).map(([l, n]) => (
            <p key={l} className="mt-1 flex justify-between gap-3 text-[13px] text-gray-500"><span>{l}</span><span className="tabular-nums">{rupiah(n)}</span></p>
          ))}
        </div>
      )}>
      <div className="-mx-4">
        <JudulGeser label={labelBulan(bulan)} namaGeser="Bulan" sebelum={bulan > BULAN_MULAI && (() => { setBulan(geser(bulan, -1)); setBuka('') })} sesudah={bulan < bulanIni && (() => { setBulan(geser(bulan, 1)); setBuka('') })} />
        <p className="px-3.5 py-3 flex justify-between gap-3 text-sm text-gray-600"><span>Sisa bulan lalu</span><span className="pr-6 tabular-nums font-medium text-gray-900">{rupiah(h.awal)}</span></p>
        {h.baris.map((b) => (
          <BarisRinci key={b.k} label={b.label} nilai={rupiah(b.nilai)} buka={buka === b.k} onBuka={() => setBuka(buka === b.k ? '' : b.k)}
            rincian={b.rincian.map((x) => [[x.tanggal ? labelTanggal(x.tanggal) : 'Belum diambil', x.nama].filter(Boolean).join(' · '), x.n])} />
        ))}
        <p className="border-t border-gray-100 px-3.5 py-3 flex justify-between gap-3 text-sm font-semibold text-gray-900"><span>Uang di tangan Anda</span><span data-akhir className="pr-6 tabular-nums">{rupiah(h.akhir)}</span></p>
        <p className="px-3.5 pb-2 text-xs text-gray-400">Dihitung otomatis dari catatan toko, mulai 1 Januari 2027.</p>
      </div>
    </Lembar>
  )
}

export default function UangTitipPage() {
  const owner = useKhususOwner()
  const [daftar, setDaftar] = useState(null)
  const [gagal, setGagal] = useState(false)
  const [buka, setBuka] = useState('') // id orang yang riwayatnya dibuka
  const [isian, setIsian] = useState(null)
  const [bukaToko, setBukaToko] = useState(false)
  const tandaiGagal = useCallback(() => setGagal(true), [])
  const toko = useUangToko(owner, tandaiGagal)
  const [ditahan, setDitahan] = useState(null) // saldo KUR yang ditahan BRI, dari kas terakhir
  useEffect(() => {
    if (!owner) return
    getDocs(query(collection(db, 'pribadiKasTerkini'), orderBy('dicatatPada', 'desc'), limit(1)))
      .then((s) => setDitahan(s.docs[0] ? hitungLiquid(s.docs[0].data()).ditahanKur : 0)).catch(tandaiGagal)
  }, [owner, tandaiGagal])
  useEffect(() => {
    if (!owner) return
    return dengarTitipan((d) => { setDaftar(d); setGagal(false) }, () => setGagal(true))
  }, [owner])
  useEffect(() => {
    const baru = () => setIsian({ jenis: 'titip' })
    window.addEventListener('erp:uang-titip-baru', baru)
    return () => window.removeEventListener('erp:uang-titip-baru', baru)
  }, [])
  if (!owner) return null
  // Yang masih ada titipannya di atas.
  const urut = [...(daftar || [])].sort((a, b) => !!b.saldo - !!a.saldo || a.nama.localeCompare(b.nama))
  const total = urut.reduce((s, o) => s + (o.saldo || 0), 0) + Math.max(0, toko?.saldo || 0)
  const kur = toko && bulanWIB() >= BULAN_MULAI ? toko.kurPada(tanggalWIB()).sisa : 0
  const posisi = posisiTitipan({ saldo: toko?.saldo || 0, kur, ditahan: ditahan || 0 })
  const terbuka = urut.find((o) => o.id === buka)
  return (
    <div className="px-3 py-3 md:p-8 md:max-w-2xl md:mx-auto">
      <div className="hidden md:flex items-center gap-3 mb-5">
        <h1 className="flex-1 text-2xl font-bold text-gray-900">Uang Titip</h1>
        <button type="button" onClick={() => setIsian({ jenis: 'titip' })} className="h-10 px-4 rounded-lg bg-blue-600 text-white text-sm font-medium">+ Catat Titipan</button>
      </div>
      {gagal ? <p className="py-10 text-center text-sm text-red-600">Catatan gagal dimuat. Periksa koneksi lalu buka lagi.</p>
        : daftar === null || !toko || ditahan === null ? <p className="py-10 text-center text-sm text-gray-400">Memuat…</p>
          : (
            <>
              <div className="px-3.5 py-3 bg-white rounded-xl">
                <p className="text-xs text-gray-400">Uang titip di tangan Anda</p>
                <p data-total className="text-2xl font-bold tabular-nums text-gray-900">{formatRp(total)}</p>
              </div>
              <button type="button" onClick={() => setBukaToko(true)} className="mt-3 w-full px-3.5 py-3 bg-white rounded-xl flex items-center justify-between gap-3 text-left active:bg-gray-50">
                <span className="min-w-0">
                  <span className="block text-sm font-medium text-gray-900">{NAMA_TOKO}</span>
                  <span className={`block text-xs ${toko.saldo < 0 ? 'text-red-600' : 'text-gray-400'}`}>{bulanWIB() < BULAN_MULAI ? 'Mulai dihitung 1 Januari 2027' : toko.saldo < 0 ? `Memakai uang Anda ${formatRp(-toko.saldo)}` : kur > 0 ? `Di tangan Anda ${formatRp(toko.saldo)} · sisanya KUR` : 'Dihitung otomatis'}</span>
                </span>
                <span data-toko className={`shrink-0 text-sm font-semibold tabular-nums ${posisi.total < 0 ? 'text-red-600' : 'text-gray-900'}`}>{rupiah(posisi.total)}</span>
              </button>
              {urut.length === 0 ? <p className="py-10 text-center text-sm text-gray-400">Belum ada titipan orang.<br />Ketuk + di kanan atas untuk mencatat.</p> : (
                <ul aria-label="Daftar titipan" className="mt-3 bg-white rounded-xl overflow-hidden divide-y divide-gray-100">
                  {urut.map((o) => {
                    const akhir = riwayatTitipan(o)[0]
                    return (
                      <li key={o.id}>
                        <button type="button" onClick={() => setBuka(o.id)} className="w-full px-3.5 py-3 flex items-center justify-between gap-3 text-left active:bg-gray-50">
                          <span className="min-w-0">
                            <span className="block truncate text-sm font-medium text-gray-900">{o.nama}</span>
                            {akhir && <span className="block truncate text-xs text-gray-400">{labelTanggal(akhir.tanggal)} · {teksJenis(akhir.jenis)} {akhir.nominal.toLocaleString('id-ID')}</span>}
                          </span>
                          <span className={`shrink-0 text-sm tabular-nums ${o.saldo ? 'font-semibold text-gray-900' : 'text-gray-400'}`}>{o.saldo ? formatRp(o.saldo) : 'Habis'}</span>
                        </button>
                      </li>
                    )
                  })}
                </ul>
              )}
            </>
          )}
      {bukaToko && toko && <LembarToko toko={toko} posisi={posisi} onTutup={() => setBukaToko(false)} />}
      {terbuka && !isian && <LembarOrang orang={terbuka} onTutup={() => setBuka('')} onIsi={setIsian} />}
      {isian && <LembarIsi awal={isian} daftar={urut} onTutup={() => setIsian(null)} onSelesai={(id) => { setIsian(null); setBuka(id) }} />}
    </div>
  )
}
