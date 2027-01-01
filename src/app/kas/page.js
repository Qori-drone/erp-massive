'use client'

// Kas Opname: hitung uang fisik di laci toko, dibandingkan dengan yang
// SEHARUSNYA menurut Arus Kas (lib/arusKas.js — rekap bulanan, bukan membaca
// seluruh transaksi). Tampilannya sama dengan Kas Terkini owner.
//
// Satu simpan = satu dokumen `kasOpname`: { kodeToko, tanggal, dicatatPada,
// karyawan, keterangan, susuk: { pecahan: { kertas_100000: 2 }, fisik,
// seharusnya, selisih }, belanja: { ...sama } }. `seharusnya` adalah posisi saat
// disimpan, jadi catatan lama tidak ikut berubah. Boleh disimpan walau ada
// selisih, supaya selisihnya tercatat. Menghapus catatan: khusus owner.
import { masihBuka } from '@/lib/tokoAktif'
import { useEffect, useMemo, useState, useSyncExternalStore } from 'react'
import { createPortal } from 'react-dom'
import { useRouter } from 'next/navigation'
import { db } from '@/lib/firebase'
import { addDoc, collection, deleteDoc, doc, getDocs, limit, onSnapshot, orderBy, query, where } from 'firebase/firestore'
import { useAuth } from '@/lib/auth'
import { bulanWIB, tanggalWIB } from '@/lib/tanggal'
import { hitungArusKas } from '@/lib/arusKas'
import { NAMA_KAS_OPS } from '@/lib/operasional'
import { dengarSetoran } from '@/lib/setoran'
import { Lembar, angka, geserBulan } from '../pribadi/_ui/umum'
import { KepalaKas, PECAHAN, Petak, PetakIsian, hitung, kelasInput, kunci, labelWaktu, teksSelisih, warnaSelisih } from '../pribadi/_ui/kas'
import { BULAN_AWAL, TOKO_REKAP, rupiah } from '../_gaji/umum'

const KAS = [['susuk', 'Kas Susuk'], ['belanja', NAMA_KAS_OPS]]
const KOLEKSI = ['rekapOmsetCash', 'rekapModalCash', 'rekapOperasional']
const KOSONG = { susuk: {}, belanja: {} }
const ambilSlotSubjudul = () => document.getElementById('slot-subjudul-hp')
const tanpaLangganan = () => () => {}
const adaIsi = (x) => Object.values(x).some((v) => v !== '')

// Hitungan yang belum disimpan diingat di perangkat ini (per toko).
const kunciDraf = (toko) => `kasOpname_draf_${toko}`
const bacaDraf = (toko) => { try { return { ...KOSONG, ...JSON.parse(localStorage.getItem(kunciDraf(toko)) || '{}') } } catch { return KOSONG } }
const tulisDraf = (toko, isi) => { try { if (isi) localStorage.setItem(kunciDraf(toko), JSON.stringify(isi)); else localStorage.removeItem(kunciDraf(toko)) } catch { /* penyimpanan penuh / diblokir */ } }

// Uang yang seharusnya ada sekarang: { susuk, belanja } | null (memuat).
function useSeharusnya(toko) {
  const [data, setData] = useState({})
  const [gagal, setGagal] = useState(false)
  useEffect(() => {
    if (!toko) return
    const lepas = KOLEKSI.map((k) => onSnapshot(query(collection(db, k), where('kodeToko', '==', toko)),
      (s) => setData((p) => ({ ...p, [`${toko}/${k}`]: s.docs.map((d) => d.data()) })), () => setGagal(true)))
    lepas.push(dengarSetoran(toko, (l) => setData((p) => ({ ...p, [`${toko}/setoran`]: l })), () => setGagal(true)))
    return () => lepas.forEach((u) => u())
  }, [toko])
  const [omsetCash, modalCash, operasional, setoran] = [...KOLEKSI, 'setoran'].map((k) => data[`${toko}/${k}`])
  const bulan = bulanWIB()
  const posisi = useMemo(() => {
    if (!omsetCash || !modalCash || !operasional || !setoran) return null
    const h = hitungArusKas({ kodeToko: toko, bulan, bulanAwal: BULAN_AWAL, bulanIni: bulan, omsetCash, modalCash, operasional, setoran, geserBulan })
    return { susuk: h.susuk.akhir, belanja: h.belanja.akhir }
  }, [toko, bulan, omsetCash, modalCash, operasional, setoran])
  return { posisi, gagal }
}

const teksPas = (n) => (n === 0 ? 'Pas' : teksSelisih(n))
const latarSelisih = (n) => (n === 0 ? 'bg-green-50' : n < 0 ? 'bg-red-50' : 'bg-amber-50')

function LembarRincian({ r, onTutup, onHapus }) {
  const [tab, setTab] = useState('susuk')
  const k = r[tab]
  const lembar = PECAHAN.flatMap((p) => p.nilai.map((n) => [n, k.pecahan?.[kunci(p.bentuk, n)] || 0, p.bentuk === 'Koin' ? 'koin' : 'lembar'])).filter((x) => x[1])
  const baris = [['Seharusnya', rupiah(k.seharusnya)], ['Uang fisik', rupiah(k.fisik)], ['Selisih', teksPas(k.selisih), warnaSelisih(k.selisih)]]
  return (
    <Lembar judul={labelWaktu(r.dicatatPada)} onTutup={onTutup} tinggi="h-[32.25rem]"
      atas={<KepalaKas daftar={KAS} aktif={tab} onPilih={setTab} jumlah={rupiah(k.fisik)} />}
      bawah={onHapus && <button type="button" onClick={onHapus} className="w-full h-11 rounded-xl text-sm font-medium text-red-600 bg-red-50">Hapus</button>}>
      <div className="px-3 py-2 rounded-xl bg-gray-50 text-sm">
        {baris.map(([l, n, warna]) => <p key={l} className={`py-1 flex justify-between gap-3 ${warna ? `font-medium ${warna}` : 'text-gray-500'}`}><span>{l}</span><span className="tabular-nums">{n}</span></p>)}
      </div>
      {lembar.length > 0 && <ul className="mt-2 grid grid-cols-3 gap-2">{lembar.map(([n, q, s]) => <Petak key={s + n} label={n.toLocaleString('id-ID')} nilai={`${q} ${s}`} />)}</ul>}
      <p className="mt-3 px-1 text-xs text-gray-400">{[r.karyawan && `Dihitung ${r.karyawan}`, r.keterangan].filter(Boolean).join(' · ')}</p>
    </Lembar>
  )
}

export default function KasOpnamePage() {
  const { user } = useAuth()
  const router = useRouter()
  const owner = user?.role === 'owner'
  const boleh = owner || user?.role === 'toko'
  const [pilihan, setPilihan] = useState(TOKO_REKAP[0])
  const toko = !boleh ? '' : owner ? pilihan : user.kodeToko
  const { posisi, gagal } = useSeharusnya(toko)
  const [riwayat, setRiwayat] = useState(null)
  const [gagalRiwayat, setGagalRiwayat] = useState(false)
  const [karyawan, setKaryawan] = useState([])
  const [formulir, setFormulir] = useState(false)
  const [tab, setTab] = useState('susuk')
  const [isi, setIsi] = useState(KOSONG)
  const [petugas, setPetugas] = useState('')
  const [keterangan, setKeterangan] = useState('')
  const [sibuk, setSibuk] = useState(false)
  const [lihat, setLihat] = useState(null)
  const slotSubjudul = useSyncExternalStore(tanpaLangganan, ambilSlotSubjudul, () => null)

  useEffect(() => { if (user && !boleh) router.replace('/operasional') }, [user, boleh, router])
  useEffect(() => {
    if (!boleh) return
    getDocs(collection(db, 'karyawan')).then((s) => setKaryawan(s.docs.map((d) => d.data()).filter((k) => k.statusAktif))).catch(() => {})
    return onSnapshot(query(collection(db, 'kasOpname'), orderBy('dicatatPada', 'desc'), limit(30)),
      (s) => { setRiwayat(s.docs.map((d) => ({ id: d.id, ...d.data() }))); setGagalRiwayat(false) }, () => setGagalRiwayat(true))
  }, [boleh])
  useEffect(() => {
    if (!toko) return
    const buka = () => { setIsi(bacaDraf(toko)); setTab('susuk'); setFormulir(true) }
    window.addEventListener('erp:kas-opname-baru', buka)
    return () => window.removeEventListener('erp:kas-opname-baru', buka)
  }, [toko])
  if (!boleh) return null

  const nama = (k) => k.namaPanggilan || k.nama
  const daftarPetugas = [...karyawan].sort((a, b) => (b.jabatan === 'CS') - (a.jabatan === 'CS') || nama(a).localeCompare(nama(b))).map(nama)
  const oleh = petugas || daftarPetugas[0] || ''
  const catatan = (riwayat || []).filter((r) => r.kodeToko === toko)
  const fisik = { susuk: hitung(isi.susuk), belanja: hitung(isi.belanja) }
  const selisih = posisi && { susuk: fisik.susuk - posisi.susuk, belanja: fisik.belanja - posisi.belanja }
  const lain = tab === 'susuk' ? 'belanja' : 'susuk'
  const lanjut = adaIsi(isi[tab]) && !adaIsi(isi[lain]) && posisi?.[lain] !== 0
  const ketik = (k, v) => {
    const baru = { ...isi, [tab]: { ...isi[tab], [k]: v } }
    setIsi(baru)
    tulisDraf(toko, baru)
  }
  const simpan = async () => {
    if (!posisi || sibuk) return
    const belum = KAS.find(([k]) => !adaIsi(isi[k]) && posisi[k] !== 0)
    if (belum && !confirm(`${belum[1]} belum dihitung. Simpan sebagai Rp 0?`)) return
    setSibuk(true)
    try {
      const bagian = (k) => ({
        pecahan: Object.fromEntries(PECAHAN.flatMap((p) => p.nilai.map((n) => [kunci(p.bentuk, n), angka(isi[k][kunci(p.bentuk, n)])]))),
        fisik: fisik[k], seharusnya: posisi[k], selisih: selisih[k],
      })
      await addDoc(collection(db, 'kasOpname'), {
        kodeToko: toko, tanggal: tanggalWIB(), dicatatPada: new Date().toISOString(), karyawan: oleh, keterangan: keterangan.trim(),
        susuk: bagian('susuk'), belanja: bagian('belanja'),
      })
      setIsi(KOSONG); tulisDraf(toko, null); setKeterangan(''); setFormulir(false)
    } catch (e) {
      alert('Gagal menyimpan: ' + e.message)
    } finally {
      setSibuk(false)
    }
  }
  const hapus = async () => {
    if (!confirm(`Hapus catatan kas ${labelWaktu(lihat.dicatatPada)}?`)) return
    try { await deleteDoc(doc(db, 'kasOpname', lihat.id)); setLihat(null) } catch (e) { alert('Gagal menghapus: ' + e.message) }
  }
  const pilihToko = (kelas) => TOKO_REKAP.filter(masihBuka).length === 1 ? <span className={kelas}>Toko {toko}</span> : (
    <span className="relative inline-flex items-center">
      <select value={toko} onChange={(e) => setPilihan(e.target.value)} aria-label="Pilih toko" className={`appearance-none [field-sizing:content] bg-transparent pr-4 outline-none ${kelas}`}>
        {TOKO_REKAP.filter(masihBuka).map((t) => <option key={t} value={t} className="text-gray-800">Toko {t}</option>)}
      </select>
      <svg viewBox="0 0 20 20" fill="none" stroke="currentColor" strokeWidth="2.5" aria-hidden="true" className={`pointer-events-none absolute right-0 w-3 h-3 ${kelas}`}><path d="M5 8l5 5 5-5" strokeLinecap="round" strokeLinejoin="round" /></svg>
    </span>
  )
  const isian = 'block w-full h-6 bg-transparent text-[15px]! text-gray-900 outline-none placeholder:text-gray-300'

  return (
    <div className="px-3 pt-3 pb-4 md:p-8 md:max-w-2xl md:mx-auto">
      {owner && slotSubjudul && createPortal(<div className="md:hidden flex items-center">{pilihToko('subjudul-hp text-blue-100')}</div>, slotSubjudul)}
      <div className="hidden md:flex items-center gap-3 mb-5">
        <h1 className="flex-1 text-2xl font-bold text-gray-900">Kas Terkini</h1>
        {owner && <div className="text-sm border rounded-lg px-3 py-2 bg-white">{pilihToko('text-gray-700')}</div>}
        <button type="button" onClick={() => window.dispatchEvent(new Event('erp:kas-opname-baru'))} className="h-10 px-4 rounded-lg bg-blue-600 text-white text-sm font-medium">+ Catat Kas</button>
      </div>

      <p className="mb-1.5 px-1 text-xs text-gray-500">Seharusnya sekarang</p>
      <div className="mb-4 px-3.5 py-3 grid grid-cols-2 gap-3 rounded-xl bg-white">
        {KAS.map(([k, label]) => (
          <div key={k} className="min-w-0">
            <p className="text-xs text-gray-400">{label}</p>
            <p data-seharusnya={k} className={`text-lg leading-7 font-semibold tabular-nums ${posisi?.[k] < 0 ? 'text-red-600' : 'text-gray-900'}`}>{posisi ? rupiah(posisi[k]) : gagal ? 'Gagal' : '…'}</p>
          </div>
        ))}
      </div>

      <p className="mb-1.5 px-1 text-xs text-gray-500">Catatan tersimpan</p>
      {gagalRiwayat ? <p className="py-6 text-center text-sm text-red-600">Catatan gagal dimuat. Periksa koneksi lalu buka lagi.</p>
        : riwayat === null ? <p className="py-4 text-center text-sm text-gray-400">Memuat…</p>
          : catatan.length === 0 ? <p className="py-10 text-center text-sm text-gray-400">Belum ada catatan.<br />Ketuk + di kanan atas untuk mencatat.</p> : (
            <ul aria-label="Catatan tersimpan" className="flex flex-col gap-2">
              {catatan.map((r) => (
                <li key={r.id}>
                  <button type="button" onClick={() => setLihat(r)} className="block w-full px-3.5 py-3 rounded-xl bg-white text-left active:bg-gray-50">
                    <span className="flex items-center justify-between gap-3">
                      <span className="text-sm font-medium text-gray-900">{labelWaktu(r.dicatatPada)}</span>
                      <span className="shrink-0 text-xs text-gray-400">{r.karyawan}</span>
                    </span>
                    <span className="mt-2.5 grid grid-cols-2 gap-3">
                      {KAS.map(([k, label]) => (
                        <span key={k} className="min-w-0">
                          <span className="block text-xs text-gray-400">{label}</span>
                          <span className="mt-0.5 flex flex-wrap items-center gap-x-2 gap-y-1">
                            <span className="text-[13px] tabular-nums text-gray-900">{r[k].fisik.toLocaleString('id-ID')}</span>
                            <span className={`px-2 py-0.5 rounded-full whitespace-nowrap text-xs font-medium tabular-nums ${warnaSelisih(r[k].selisih)} ${latarSelisih(r[k].selisih)}`}>{teksPas(r[k].selisih)}</span>
                          </span>
                        </span>
                      ))}
                    </span>
                  </button>
                </li>
              ))}
            </ul>
          )}

      {formulir && (
        <Lembar judul="Catat Kas" onTutup={() => { if (!sibuk) setFormulir(false) }} tinggi="h-[32.25rem]"
          atas={<KepalaKas daftar={KAS} aktif={tab} onPilih={setTab} jumlah={rupiah(fisik[tab])} warna={fisik[tab] ? 'text-gray-900' : 'text-gray-300'} />}
          bawah={(
            <div className="flex items-center gap-3">
              <span className="flex-1 min-w-0">
                <span className="block truncate text-xs text-gray-400">Seharusnya {posisi ? rupiah(posisi[tab]) : '…'}</span>
                <span data-selisih className={`block truncate text-base leading-6 font-semibold tabular-nums ${selisih && adaIsi(isi[tab]) ? warnaSelisih(selisih[tab]) : 'text-gray-300'}`}>{!selisih || !adaIsi(isi[tab]) ? 'Belum dihitung' : selisih[tab] === 0 ? 'Pas' : `Selisih ${teksSelisih(selisih[tab])}`}</span>
              </span>
              <button type="button" onClick={lanjut ? () => setTab(lain) : simpan} disabled={!posisi || sibuk || !(adaIsi(isi.susuk) || adaIsi(isi.belanja))} className="shrink-0 h-11 px-7 rounded-xl bg-blue-600 text-white text-sm font-semibold disabled:bg-gray-200 disabled:text-gray-400">{sibuk ? 'Menyimpan…' : lanjut ? 'Lanjut' : 'Simpan'}</button>
            </div>
          )}>
          <div className="grid grid-cols-3 gap-2">
            {PECAHAN.flatMap((p) => p.nilai.map((n) => {
              const k = kunci(p.bentuk, n)
              return (
                <PetakIsian key={k} label={`${n.toLocaleString('id-ID')}${p.bentuk === 'Koin' ? ' koin' : ''}`} terisi={angka(isi[tab][k]) > 0}>
                  <input inputMode="numeric" aria-label={`${p.bentuk} ${n}`} placeholder="0" value={isi[tab][k] ?? ''}
                    onChange={(e) => ketik(k, e.target.value.replace(/\D/g, '').slice(0, 5))} className={kelasInput} />
                </PetakIsian>
              )
            }))}
          </div>
          <div className="mt-2 grid grid-cols-[1fr_2fr] gap-2">
            <PetakIsian label="Petugas" terisi={false}>
              <select aria-label="Petugas" value={oleh} onChange={(e) => setPetugas(e.target.value)} className={`${isian} appearance-none`}>{daftarPetugas.map((n) => <option key={n} value={n}>{n}</option>)}</select>
            </PetakIsian>
            <PetakIsian label="Keterangan" terisi={keterangan !== ''}>
              <input aria-label="Keterangan" placeholder="Opsional" maxLength={120} value={keterangan} onChange={(e) => setKeterangan(e.target.value)} className={isian} />
            </PetakIsian>
          </div>
        </Lembar>
      )}
      {lihat && <LembarRincian key={lihat.id} r={lihat} onTutup={() => setLihat(null)} onHapus={owner ? hapus : null} />}
    </div>
  )
}
