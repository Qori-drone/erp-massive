'use client'

// Kas Terkini: uang fisik per pecahan + saldo tiap rekening. Setiap simpan = satu
// catatan baru di Hot (`pribadiKasTerkini`): { tanggal, dicatatPada, pecahan:
// { kertas_100000: 2, koin_500: 3, ... },
// rekening: { 'BRI Qori': 150000, ... }, totalTunai, totalRekening, total }.
// deposito: { bank: { 'SeaBank Qori': n }, crypto: { BTC: n }, toko: { QT: n } }, totalDeposito,
// kredit: { 'SPayLater Qori': { limit, terpakai, sisaLimit, jatuhTempo } },
// totalTerpakai — utang kartu kredit / paylater, TIDAK dihitung di total uang.
// titipan: [{ nama, nominal }], totalTitipan — uang orang lain di cash / rekening;
// terisi otomatis dari catatan terakhir sampai dihapus (sudah diambil).
// Terpakai yang dikosongkan disimpan 0 (tidak digunakan), KECUALI catatan sebelumnya
// masih punya hutang di situ: dianggap belum diisi, supaya tidak terbaca lunas.
// Limit & jatuh tempo terisi otomatis dari catatan terakhir (jarang berubah).
// Rekening yang dikosongkan tidak ikut disimpan (beda dengan saldo 0).
// Selisih dihitung dari Sumber Uang & Konsumsi, tidak disimpan (lib/kasPribadi.js).
// Mengubah catatan: isinya dimuat ke formulir yang
// sama; tanggal & dicatatPada tetap, ditambah diubahPada.
import { useEffect, useMemo, useState } from 'react'
import { db } from '@/lib/firebase'
import { addDoc, collection, deleteDoc, doc, getDocs, limit, onSnapshot, orderBy, query, updateDoc, where } from 'firebase/firestore'
import { tanggalWIB } from '@/lib/tanggal'
import { hitungLiquid, hitungSelisih, jumlahDeposito } from '@/lib/kasPribadi'
import { DAFTAR_HUTANG, Lembar, angka, formatRp, useKhususOwner } from '../_ui/umum'
import { KepalaKas, PECAHAN, Petak, PetakIsian, hitung, kelasInput, kunci, labelWaktu, teksSelisih, warnaSelisih } from '../_ui/kas'

// Dua petak sebaris: Qori lalu Hanna (BCA terakhir karena hanya satu). Nama field = "<bank> <pemilik>".
const PEMILIK = ['Qori', 'Hanna']
const BANK = [['BRI', PEMILIK], ['SeaBank', PEMILIK], ['ShopeePay', PEMILIK], ['DANA', PEMILIK], ['BCA', ['Qori']]]
const REKENING = BANK.flatMap(([b, milik]) => milik.map((o) => `${b} ${o}`))
// Pilihan deposito; daftar toko diambil dari koleksi `toko`.
const JENIS_DEPOSITO = [
  { jenis: 'bank', judul: 'Bank', opsi: ['SeaBank', 'BRI', 'BCA', 'Bank Jago', 'Bank Neo', 'blu BCA', 'BMT DM', 'Lain-lain'].flatMap((b) => PEMILIK.map((o) => `${b} ${o}`)) },
  { jenis: 'crypto', judul: 'Crypto', opsi: ['BTC', 'ETH', 'USDT', 'BNB', 'SOL', 'Lain-lain'] },
  { jenis: 'toko', judul: 'Toko' },
]
const KREDIT = DAFTAR_HUTANG
const ribuan = (v) => (v === '' || v === undefined ? '' : angka(v).toLocaleString('id-ID'))
// Hutang yang belum diisi di catatan ini: belum ikut dikurangkan dari uang liquid.
const hutangKosong = (r) => KREDIT.filter((n) => r.kredit?.[n]?.terpakai === undefined)
const rekeningKosong = (r) => !r.totalRekening && Object.keys(r.rekening || {}).length === 0
const teksMinus = (n) => `${n < 0 ? '−' : ''}${Math.abs(n).toLocaleString('id-ID')}`
const teksTempo = (t) => (/^\d{1,2}$/.test(t) ? `tgl ${t}` : t)

// Rincian satu catatan: cash, rekening, deposito, hutang. Catatan lama tanpa subtotal dihitung dari isinya.
function EmpatJumlah({ r }) {
  const l = hitungLiquid(r)
  const isi = [['Cash', l.cash], ['Rekening', l.rekening], ['Deposito', jumlahDeposito(r.deposito)], ['Hutang', l.hutang]]
  return (
    <span className="mt-2.5 grid grid-cols-[1fr_1.15fr_1fr_1fr] gap-1.5">
      {isi.map(([label, n]) => (
        <span key={label} className="min-w-0">
          <span className="block text-xs text-gray-400">{label}</span>
          {(label === 'Hutang' && !n && hutangKosong(r).length > 0) || (label === 'Rekening' && rekeningKosong(r)) ? <span className="block whitespace-nowrap text-[13px] text-red-600">belum diisi</span>
            : <span className={`block text-[13px] tabular-nums ${!n ? 'text-gray-300' : label === 'Hutang' ? 'text-red-600' : 'text-gray-900'}`}>{n.toLocaleString('id-ID')}</span>}
        </span>
      ))}
      {l.titipan > 0 && <span className="col-span-4 text-xs text-amber-700">Termasuk uang titip {l.titipan.toLocaleString('id-ID')}</span>}
    </span>
  )
}

// h: hasil hitungSelisih satu catatan; null = catatan pertama; undefined = memuat.
function NilaiSelisih({ h }) {
  if (h === undefined) return <span className="text-gray-300">…</span>
  const n = h?.selisih
  return (
    <span className={`shrink-0 px-2.5 py-0.5 rounded-full whitespace-nowrap text-xs font-medium tabular-nums ${h === null ? 'bg-gray-100 text-gray-500' : `${warnaSelisih(n)} ${n === 0 ? 'bg-green-50' : n < 0 ? 'bg-red-50' : 'bg-amber-50'}`}`}>
      {h === null ? 'Catatan awal' : `Selisih ${teksSelisih(n)}`}
    </span>
  )
}

// Baris Ringkasan. Punya isi = bisa dibuka-tutup; rinciannya menjorok di bawahnya.
function BarisBuka({ label, ket, nilai, warna = 'text-gray-900', ringan, isi = [], buka, onKetuk }) {
  const bisa = isi.length > 0
  // Rincian yang baru dibuka digeser masuk layar (baris paling bawah tertutup tombol).
  const tekan = (e) => {
    const kotak = e.currentTarget.parentElement
    onKetuk()
    if (!buka) setTimeout(() => kotak.scrollIntoView({ block: 'nearest', behavior: 'smooth' }), 50)
  }
  return (
    <div>
      <button type="button" disabled={!bisa} aria-expanded={bisa ? !!buka : undefined} onClick={tekan} className="w-full py-2 flex items-center gap-3 text-left">
        <span className="flex-1 min-w-0">
          <span className={ringan ? 'text-gray-500' : 'font-medium text-gray-900'}>{label}</span>
          {bisa && <svg viewBox="0 0 20 20" fill="none" stroke="currentColor" strokeWidth="2" aria-hidden="true" className={`ml-1.5 inline-block w-3.5 h-3.5 text-gray-400 transition-transform ${buka ? 'rotate-90' : ''}`}><path d="M7.5 5l5 5-5 5" strokeLinecap="round" strokeLinejoin="round" /></svg>}
          {ket && <span className="block text-xs text-gray-400">{ket}</span>}
        </span>
        <span className={`shrink-0 tabular-nums ${ringan ? 'font-medium' : 'text-[15px] font-semibold'} ${warna}`}>{nilai}</span>
      </button>
      {bisa && buka && (
        <div className="pb-2 pl-4">
          {isi.map(([n, v], i) => <p key={i} className="py-1 flex justify-between gap-3 text-gray-500"><span className="min-w-0 truncate">{n}</span><span className="shrink-0 tabular-nums">{v}</span></p>)}
        </div>
      )}
    </div>
  )
}

// Rincian satu catatan tersimpan. Semua tab satu gaya: jumlah besar, lalu petak
// abu berisi label kecil di atas & nilai di bawahnya.
const TAB_RINCIAN = [['ringkasan', 'Ringkasan'], ['tunai', 'Cash'], ['rekening', 'Rekening'], ['deposito', 'Deposito'], ['hutang', 'Hutang']]
const TAB_FORMULIR = [...TAB_RINCIAN.slice(1), ['titipan', 'Titipan']]
function LembarRincian({ r, h, onTutup, bawah }) {
  const [tab, setTab] = useState('ringkasan')
  const [buka, setBuka] = useState({ uang: false, hutang: false, titipan: false, selisih: false })
  const ketuk = (k) => setBuka((x) => ({ ...x, [k]: !x[k] }))
  const teks = (n) => n.toLocaleString('id-ID')
  const rekening = REKENING.filter((n) => r.rekening?.[n] !== undefined).map((n) => [n, teks(r.rekening[n])])
  const liquid = hitungLiquid(r)
  const jumlah = {
    tunai: r.totalTunai ?? hitung(r.pecahan || {}), rekening: Object.values(r.rekening || {}).reduce((s, n) => s + n, 0),
    deposito: jumlahDeposito(r.deposito), hutang: r.totalTerpakai ?? 0,
  }
  const isi = {
    tunai: PECAHAN.flatMap((p) => p.nilai.map((x) => [teks(x), r.pecahan?.[kunci(p.bentuk, x)] || 0, p.bentuk === 'Koin' ? 'koin' : 'lembar'])).filter((x) => x[1]).map(([x, q, satuan]) => [x, `${q} ${satuan}`]),
    rekening,
    deposito: JENIS_DEPOSITO.flatMap((j) => Object.entries(r.deposito?.[j.jenis] || {}).map(([n, v]) => [j.jenis === 'toko' ? `Toko ${n}` : n, teks(v)])),
    hutang: KREDIT.filter((n) => r.kredit?.[n]).map((n) => {
      const k = r.kredit[n]
      return [n, k.terpakai === undefined ? 'belum diisi' : k.terpakai === 0 ? <span className="font-normal text-gray-400">tidak digunakan</span> : teks(k.terpakai),
        [k.sisaLimit !== undefined ? `Sisa limit ${teks(k.sisaLimit)}` : k.limit !== undefined && `Limit ${teks(k.limit)}`, k.jatuhTempo && `tempo ${teksTempo(k.jatuhTempo)}`].filter(Boolean).join(' · ')]
    }),
  }[tab] || []
  const hitungan = h ? [
    ['Uang sebelumnya', teks(h.sebelum)], ['Sumber Uang', h.masuk ? `+ ${teks(h.masuk)}` : '0'], ['Konsumsi (Cash & TF/QRIS)', h.keluar ? `− ${teks(h.keluar)}` : '0'],
    h.bayarHutang && ['Bayar hutang', `− ${teks(h.bayarHutang)}`], h.ubahTitipan && [h.ubahTitipan > 0 ? 'Titipan masuk' : 'Titipan diambil', `${h.ubahTitipan > 0 ? '+' : '−'} ${teks(Math.abs(h.ubahTitipan))}`], ['Uang seharusnya', teks(h.seharusnya), true], ['Uang tercatat', teks(h.tercatat), true],
    h.hutangLebih && ['Hutang yang belum dicatat', `− ${teks(h.hutangLebih)}`],
  ].filter(Boolean) : []
  return (
    <Lembar judul={labelWaktu(r.dicatatPada)} onTutup={onTutup} tinggi="h-[32.25rem]" bawah={bawah}
      atas={<KepalaKas daftar={TAB_RINCIAN} aktif={tab} onPilih={setTab}
        warna={tab === 'hutang' && jumlah.hutang ? 'text-red-600' : 'text-gray-900'} jumlah={tab === 'ringkasan' ? undefined : formatRp(jumlah[tab])} />}>
      {tab === 'ringkasan' ? (
        <div className="text-sm divide-y divide-gray-100">
          <BarisBuka label="Total uang" ket={rekeningKosong(r) ? <span className="text-red-600">Rekening belum diisi</span> : undefined} nilai={teks(liquid.liquid + jumlah.deposito)} buka={buka.uang} onKetuk={() => ketuk('uang')}
            isi={[['Cash', teks(liquid.cash)], ['Rekening', rekeningKosong(r) ? <span className="text-red-600">belum diisi</span> : teks(liquid.rekening)], ['Deposito', teks(jumlah.deposito)]]} />
          <BarisBuka label="Total hutang" ket={hutangKosong(r).length > 0 ? <span className="text-red-600">Ada yang belum diisi</span> : undefined} nilai={teks(liquid.hutang)} warna={liquid.hutang ? 'text-red-600' : undefined} buka={buka.hutang} onKetuk={() => ketuk('hutang')}
            isi={[...KREDIT.filter((n) => r.kredit?.[n]?.terpakai).map((n) => [n, teks(r.kredit[n].terpakai)]), ...hutangKosong(r).map((n) => [n, <span key={n} className="text-red-600">belum diisi</span>])]} />
          <BarisBuka label="Uang titip" nilai={teks(liquid.titipan)} warna={liquid.titipan ? 'text-amber-700' : undefined} buka={buka.titipan} onKetuk={() => ketuk('titipan')}
            isi={(r.titipan || []).map((x) => [x.nama, teks(x.nominal)])} />
          <BarisBuka label="Sisa kekayaan" nilai={teksMinus(liquid.aman + jumlah.deposito)} />
          <BarisBuka label="Uang liquid" ket={`Cash + rekening − hutang${liquid.titipan ? ' − titipan' : ''}`} nilai={teksMinus(liquid.aman)} warna={liquid.aman < 0 ? 'text-red-600' : 'text-blue-600'} />
          <BarisBuka label="Selisih" ket={h === null ? 'Ada mulai catatan berikutnya' : undefined} ringan warna={h ? warnaSelisih(h.selisih) : 'text-gray-400'} buka={buka.selisih} onKetuk={() => ketuk('selisih')}
            nilai={h ? (h.selisih === 0 ? 'Cocok' : teksSelisih(h.selisih)) : h === null ? '–' : '…'} isi={h ? hitungan : []} />
        </div>
      ) : isi.length === 0 ? <p className="py-8 text-center text-sm text-gray-400">Tidak ada isinya.</p> : (
        <ul className={`grid gap-2 ${tab === 'tunai' ? 'grid-cols-3' : tab === 'hutang' ? 'grid-cols-1' : 'grid-cols-2'}`}>
          {isi.map(([label, nilai, kecil], i) => <Petak key={i} label={label} nilai={nilai} kecil={kecil} lebar={tab === 'hutang'} />)}
        </ul>
      )}
    </Lembar>
  )
}

export default function KasTerkiniPage() {
  const owner = useKhususOwner()
  const [isi, setIsi] = useState({})
  const [saldo, setSaldo] = useState({})
  const [kredit, setKredit] = useState({}) // { nama: { limit, terpakai, jatuhTempo } } — hanya yang diketik
  const [depoDiubah, setDepoDiubah] = useState(null) // null = belum disentuh, ikut catatan terakhir
  const [titipDiubah, setTitipDiubah] = useState(null) // sama seperti deposito
  const [daftarToko, setDaftarToko] = useState([])
  const [riwayat, setRiwayat] = useState(null)
  const [gagal, setGagal] = useState(false)
  const [sibuk, setSibuk] = useState(false)
  const [lihat, setLihat] = useState(null)
  const [bagian, setBagian] = useState('tunai') // tab yang sedang dibuka
  const [formulir, setFormulir] = useState(false)
  const [aturKredit, setAturKredit] = useState('') // hutang yang limit & jatuh temponya sedang diubah
  const [ubah, setUbah] = useState(null) // catatan tersimpan yang sedang diubah
  const kosongkan = () => { setIsi({}); setSaldo({}); setKredit({}); setDepoDiubah(null); setTitipDiubah(null); setUbah(null); setBagian('tunai'); setAturKredit(''); setFormulir(false) }
  // Menutup formulir baru: isian disimpan sementara. Menutup saat mengubah = batal.
  const tutupFormulir = () => { if (sibuk) return; if (ubah) kosongkan(); else setFormulir(false) }
  useEffect(() => {
    const buka = () => setFormulir(true)
    window.addEventListener('erp:kas-terkini-baru', buka)
    return () => window.removeEventListener('erp:kas-terkini-baru', buka)
  }, [])
  useEffect(() => {
    if (!owner) return
    return onSnapshot(query(collection(db, 'pribadiKasTerkini'), orderBy('dicatatPada', 'desc'), limit(60)),
      (s) => { setRiwayat(s.docs.map((d) => ({ id: d.id, ...d.data() }))); setGagal(false) }, () => setGagal(true))
  }, [owner])
  useEffect(() => {
    if (!owner) return
    getDocs(collection(db, 'toko')).then((s) => setDaftarToko([...new Set(s.docs.map((d) => d.data().kode).filter(Boolean))].sort((a, b) => b.localeCompare(a)))).catch(() => {})
  }, [owner])
  // Uang masuk & keluar sejak catatan kas terlama yang tampil.
  const sejak = riwayat?.length ? riwayat[riwayat.length - 1].tanggal : ''
  const [mutasi, setMutasi] = useState({})
  useEffect(() => {
    if (!owner || !sejak) return
    const unsub = ['pribadiKonsumsi', 'pribadiSumberUang'].map((k) => onSnapshot(query(collection(db, k), where('tanggal', '>=', sejak)),
      (s) => setMutasi((x) => ({ ...x, [k]: s.docs.map((d) => d.data()) })), () => setGagal(true)))
    return () => unsub.forEach((u) => u())
  }, [owner, sejak])
  const selisih = useMemo(() => (riwayat && mutasi.pribadiKonsumsi && mutasi.pribadiSumberUang
    ? hitungSelisih(riwayat, mutasi.pribadiKonsumsi, mutasi.pribadiSumberUang) : null), [riwayat, mutasi])
  if (!owner) return null

  const totalTunai = hitung(isi)
  const totalRekening = REKENING.reduce((s, n) => s + angka(saldo[n]), 0)
  const depoTerakhir = (riwayat || []).find((r) => r.deposito)?.deposito
  const deposito = depoDiubah ?? (ubah ? {} : depoTerakhir) ?? {}
  const totalDeposito = Object.values(deposito).reduce((s, x) => s + Object.values(x).reduce((t, n) => t + angka(n), 0), 0)
  const titipan = titipDiubah ?? (ubah ? [] : (riwayat || []).find((r) => r.titipan)?.titipan) ?? []
  const totalTitipan = titipan.reduce((s, x) => s + angka(x.nominal), 0)
  const ubahTitipan = (i, x) => setTitipDiubah(x ? titipan.map((t, j) => (j === i ? { ...t, ...x } : t)) : titipan.filter((_, j) => j !== i))
  const ubahDeposito = (jenis, nama, v) => {
    const x = { ...deposito[jenis] }
    if (v === null) delete x[nama]
    else x[nama] = v
    setDepoDiubah({ ...deposito, [jenis]: x })
  }
  const total = totalTunai + totalRekening + totalDeposito
  const isiKredit = (n, k) => kredit[n]?.[k] ?? (ubah || k === 'terpakai' ? '' : (riwayat || []).find((x) => x.kredit?.[n]?.[k])?.kredit[n][k] ?? '')
  const ubahKredit = (n, k, v) => { setKredit((x) => ({ ...x, [n]: { ...x[n], [k]: v } })); }
  const barisKredit = KREDIT.map((n) => {
    const limit = isiKredit(n, 'limit')
    const sebelumnya = (riwayat || []).find((x) => (!ubah || x.dicatatPada < ubah.dicatatPada) && x.kredit?.[n]?.terpakai !== undefined)?.kredit[n].terpakai
    const diketik = isiKredit(n, 'terpakai')
    const terpakai = diketik === '' && !sebelumnya ? '0' : diketik // nilai yang dipakai & disimpan
    return { n, limit, terpakai, diketik, sebelumnya, jatuhTempo: isiKredit(n, 'jatuhTempo'), sisa: limit !== '' && terpakai !== '' ? angka(limit) - angka(terpakai) : null }
  })
  const totalTerpakai = barisKredit.reduce((s, b) => s + angka(b.terpakai), 0)
  const subtotal = { tunai: totalTunai, rekening: totalRekening, deposito: totalDeposito, hutang: totalTerpakai, titipan: totalTitipan }[bagian]
  const terisi = depoDiubah !== null || titipDiubah !== null || [...Object.values(isi), ...Object.values(saldo), ...Object.values(kredit).flatMap((k) => Object.values(k))].some((v) => v !== '')
  const simpan = async () => {
    if (!terisi || sibuk) return
    setSibuk(true)
    try {
      const pecahan = Object.fromEntries(PECAHAN.flatMap((p) => p.nilai.map((n) => [kunci(p.bentuk, n), angka(isi[kunci(p.bentuk, n)])])))
      const rekening = Object.fromEntries(REKENING.filter((n) => (saldo[n] ?? '') !== '').map((n) => [n, angka(saldo[n])]))
      const dataKredit = Object.fromEntries(barisKredit.map((b) => [b.n, {
        ...(b.limit !== '' ? { limit: angka(b.limit) } : {}),
        ...(b.terpakai !== '' ? { terpakai: angka(b.terpakai) } : {}),
        ...(b.sisa !== null ? { sisaLimit: b.sisa } : {}),
        ...(b.jatuhTempo.trim() ? { jatuhTempo: b.jatuhTempo.trim() } : {}),
      }]).filter(([, v]) => Object.keys(v).length))
      const dataDeposito = Object.fromEntries(Object.entries(deposito).map(([j, x]) => [j, Object.fromEntries(Object.entries(x).filter(([, v]) => angka(v)).map(([n, v]) => [n, angka(v)]))]).filter(([, x]) => Object.keys(x).length))
      const dataTitipan = titipan.filter((x) => angka(x.nominal)).map((x) => ({ nama: x.nama.trim() || 'Tanpa nama', nominal: angka(x.nominal) }))
      // Field deposito baru ditulis setelah fiturnya pernah dipakai (lihat lib/kasPribadi.js).
      const pakaiDeposito = Object.keys(dataDeposito).length > 0 || (ubah ? !!ubah.deposito : !!depoTerakhir)
      const data = { ...(pakaiDeposito ? { deposito: dataDeposito, totalDeposito } : {}), pecahan, rekening, totalTunai, totalRekening, total, kredit: dataKredit, totalTerpakai, titipan: dataTitipan, totalTitipan }
      if (ubah) await updateDoc(doc(db, 'pribadiKasTerkini', ubah.id), { ...data, diubahPada: new Date().toISOString() })
      else await addDoc(collection(db, 'pribadiKasTerkini'), { tanggal: tanggalWIB(), dicatatPada: new Date().toISOString(), ...data })
      kosongkan()
    } catch (e) {
      alert('Gagal menyimpan: ' + e.message)
    } finally {
      setSibuk(false)
    }
  }
  const mulaiUbah = () => {
    if (terisi && !ubah && !confirm('Isian yang belum disimpan akan diganti dengan catatan ini. Lanjutkan?')) return
    const teks = (o) => Object.fromEntries(Object.entries(o || {}).map(([k, v]) => [k, String(v)]))
    setIsi(Object.fromEntries(Object.entries(lihat.pecahan || {}).filter(([, v]) => v).map(([k, v]) => [k, String(v)])))
    setSaldo(teks(lihat.rekening))
    setKredit(Object.fromEntries(Object.entries(lihat.kredit || {}).map(([n, v]) => [n, teks(v)])))
    setDepoDiubah(lihat.deposito || null)
    setTitipDiubah(lihat.titipan || null)
    setUbah(lihat)
    setLihat(null)
    setBagian('tunai')
    setFormulir(true)
  }
  const hapus = async () => {
    if (!confirm(`Hapus catatan kas ${formatRp(lihat.total)} ini?`)) return
    try { await deleteDoc(doc(db, 'pribadiKasTerkini', lihat.id)); if (ubah?.id === lihat.id) kosongkan(); setLihat(null) } catch (e) { alert('Gagal menghapus: ' + e.message) }
  }

  return (
    <div className="px-3 pt-3 md:p-8 md:max-w-2xl md:mx-auto">
      <div className="hidden md:flex items-center mb-5">
        <h1 className="flex-1 text-2xl font-bold text-gray-900">Kas Terkini</h1>
        <button type="button" onClick={() => setFormulir(true)} className="h-10 px-4 rounded-lg bg-blue-600 text-white text-sm font-medium">+ Catat Kas</button>
      </div>

      <p className="mb-1.5 px-1 text-xs text-gray-500">Catatan tersimpan</p>
      {gagal ? <p className="py-6 text-center text-sm text-red-600">Catatan gagal dimuat. Periksa koneksi lalu buka lagi.</p>
        : riwayat === null ? <p className="py-4 text-center text-sm text-gray-400">Memuat…</p>
          : riwayat.length === 0 ? <p className="py-10 text-center text-sm text-gray-400">Belum ada catatan.<br />Ketuk + di kanan atas untuk mencatat.</p> : (
            <ul aria-label="Catatan tersimpan" className="flex flex-col gap-2">
              {riwayat.map((r) => (
                <li key={r.id}>
                  <button type="button" onClick={() => setLihat(r)} className="block w-full px-3.5 py-3 rounded-xl bg-white text-left active:bg-gray-50">
                    <span className="flex items-center justify-between gap-3">
                      <span className="text-sm font-medium text-gray-900">{labelWaktu(r.dicatatPada)}</span>
                      <NilaiSelisih h={selisih?.[r.id]} />
                    </span>
                    <EmpatJumlah r={r} />
                  </button>
                </li>
              ))}
            </ul>
          )}

      {formulir && (
        <Lembar judul={ubah ? `Ubah ${labelWaktu(ubah.dicatatPada)}` : 'Catat Kas'} onTutup={tutupFormulir} tinggi="h-[32.25rem]"
          atas={<KepalaKas daftar={TAB_FORMULIR} aktif={bagian} onPilih={setBagian} jumlah={formatRp(subtotal)}
            warna={!subtotal ? 'text-gray-300' : bagian === 'hutang' ? 'text-red-600' : bagian === 'titipan' ? 'text-amber-700' : 'text-gray-900'} />}
          bawah={(
            <div className="flex items-center gap-3">
              <span className="flex-1 min-w-0">
                <span className="block text-xs text-gray-400">Total uang</span>
                <span data-total className="block truncate text-base leading-6 font-semibold tabular-nums text-gray-900">{formatRp(total)}</span>
              </span>
              <button type="button" onClick={simpan} disabled={!terisi || sibuk} className="shrink-0 h-11 px-7 rounded-xl bg-blue-600 text-white text-sm font-semibold disabled:bg-gray-200 disabled:text-gray-400">{sibuk ? 'Menyimpan…' : ubah ? 'Simpan perubahan' : 'Simpan'}</button>
            </div>
          )}>
          {bagian === 'tunai' && (
            <div className="grid grid-cols-3 gap-2">
              {PECAHAN.flatMap((p) => p.nilai.map((n) => {
                const k = kunci(p.bentuk, n)
                return (
                  <PetakIsian key={k} label={`${n.toLocaleString('id-ID')}${p.bentuk === 'Koin' ? ' koin' : ''}`} terisi={angka(isi[k]) > 0}>
                    <input inputMode="numeric" aria-label={`${p.bentuk} ${n}`} placeholder="0" value={isi[k] ?? ''}
                      onChange={(e) => { const v = e.target.value.replace(/\D/g, '').slice(0, 5); setIsi((x) => ({ ...x, [k]: v })) }} className={kelasInput} />
                  </PetakIsian>
                )
              }))}
            </div>
          )}
          {bagian === 'rekening' && (
            <div className="grid grid-cols-2 gap-2">
              {REKENING.map((n) => (
                <PetakIsian key={n} label={n} terisi={(saldo[n] ?? '') !== ''}>
                  <input inputMode="numeric" aria-label={n} placeholder="0" value={ribuan(saldo[n])}
                    onChange={(e) => { const v = e.target.value.replace(/\D/g, '').slice(0, 12); setSaldo((x) => ({ ...x, [n]: v })) }} className={kelasInput} />
                </PetakIsian>
              ))}
            </div>
          )}
          {bagian === 'deposito' && (
            <div>
              <div className="grid grid-cols-2 gap-2">
                {JENIS_DEPOSITO.flatMap((j) => Object.entries(deposito[j.jenis] || {}).map(([n, v]) => (
                  <PetakIsian key={j.jenis + n} label={j.jenis === 'toko' ? `Toko ${n}` : n} terisi={angka(v) > 0}
                    aksi={<button type="button" aria-label={`Hapus deposito ${j.judul} ${n}`} onClick={() => ubahDeposito(j.jenis, n, null)} className="absolute top-0 right-0 w-9 h-8 text-xs text-gray-400 active:text-red-600">✕</button>}>
                    <input inputMode="numeric" aria-label={`Deposito ${j.judul} ${n}`} placeholder="0" value={ribuan(v)}
                      onChange={(e) => ubahDeposito(j.jenis, n, e.target.value.replace(/\D/g, '').slice(0, 12))} className={kelasInput} />
                  </PetakIsian>
                )))}
              </div>
              <div className="mt-2 grid grid-cols-3 gap-2">
                {JENIS_DEPOSITO.map((j) => (
                  <select key={j.jenis} aria-label={`Tambah deposito ${j.judul}`} value="" onChange={(e) => { if (e.target.value) ubahDeposito(j.jenis, e.target.value, '') }}
                    className="w-full h-10 px-2 appearance-none rounded-xl border border-gray-200 bg-white text-center [text-align-last:center] text-[13px]! text-blue-600 outline-none active:bg-gray-50">
                    <option value="">+ {j.judul}</option>
                    {(j.opsi || daftarToko).filter((o) => deposito[j.jenis]?.[o] === undefined).map((o) => <option key={o} value={o}>{j.jenis === 'toko' ? `Toko ${o}` : o}</option>)}
                  </select>
                ))}
              </div>
              {Object.keys(deposito.crypto || {}).length > 0 && <p className="mt-2 px-1 text-xs text-gray-400">Crypto: isi modal yang disetor, bukan harga pasar.</p>}
            </div>
          )}
          {bagian === 'titipan' && (
            <div className="flex flex-col gap-2">
              {titipan.map((x, i) => (
                <div key={i} className={`pl-3 flex items-center gap-3 rounded-xl ${angka(x.nominal) ? 'bg-blue-50' : 'bg-gray-50'} has-[input:focus]:ring-2 has-[input:focus]:ring-inset has-[input:focus]:ring-blue-500`}>
                  <span className="flex-1 min-w-0 py-2.5"><input aria-label={`Nama titipan ${i + 1}`} placeholder="Punya siapa" maxLength={40} value={x.nama} onChange={(e) => ubahTitipan(i, { nama: e.target.value })} className={kelasInput} /></span>
                  <span className="w-28 shrink-0"><input inputMode="numeric" aria-label={`Nominal titipan ${i + 1}`} placeholder="0" value={ribuan(x.nominal)}
                    onChange={(e) => ubahTitipan(i, { nominal: e.target.value.replace(/\D/g, '').slice(0, 12) })} className={`${kelasInput} text-right`} /></span>
                  <button type="button" aria-label={`Hapus titipan ${i + 1}`} onClick={() => ubahTitipan(i, null)} className="shrink-0 -ml-2 w-10 h-11 text-xs text-gray-400 active:text-red-600">✕</button>
                </div>
              ))}
              <button type="button" onClick={() => setTitipDiubah([...titipan, { nama: '', nominal: '' }])} className="w-full h-10 rounded-xl border border-gray-200 text-[13px] text-blue-600 active:bg-gray-50">+ Uang titip</button>
              <p className="px-1 text-xs text-gray-400">Uang orang lain yang ikut tersimpan di cash atau rekening Anda. Hapus kalau sudah diambil.</p>
            </div>
          )}
          {bagian === 'hutang' && (
            <div className="flex flex-col gap-2">
              {barisKredit.map((b) => {
                const atur = aturKredit === b.n
                return (
                  <div key={b.n} role="group" aria-label={b.n} className={`px-3 py-2 rounded-xl ${angka(b.diketik) ? 'bg-blue-50' : 'bg-gray-50'} has-[input:focus]:ring-2 has-[input:focus]:ring-inset has-[input:focus]:ring-blue-500`}>
                    <label className="flex items-center gap-3">
                      <span className="flex-1 min-w-0 truncate text-sm text-gray-900">{b.n}</span>
                      <span className="w-28 shrink-0"><input inputMode="numeric" aria-label={`Terpakai ${b.n}`} placeholder="0" value={ribuan(b.diketik)}
                        onChange={(e) => ubahKredit(b.n, 'terpakai', e.target.value.replace(/\D/g, '').slice(0, 12))} className={`${kelasInput} text-right`} /></span>
                    </label>
                    <div className="mt-0.5 flex justify-between gap-3 text-xs">
                      <button type="button" aria-label={`Atur ${b.n}`} aria-expanded={atur} onClick={() => setAturKredit(atur ? '' : b.n)} className="min-w-0 truncate py-0.5 text-left text-blue-600">
                        {atur ? 'Selesai' : b.limit === '' && !b.jatuhTempo ? 'Isi limit & jatuh tempo' : [b.limit !== '' && `Limit ${ribuan(b.limit)}`, b.jatuhTempo.trim() && teksTempo(b.jatuhTempo.trim())].filter(Boolean).join(' · ')}
                      </button>
                      {b.sisa !== null ? <span className={`shrink-0 py-0.5 tabular-nums ${b.sisa < 0 ? 'text-red-600' : 'text-gray-400'}`}>Sisa <span data-sisa>{b.sisa.toLocaleString('id-ID')}</span></span>
                        : b.diketik === '' && b.sebelumnya > 0 && <span className="shrink-0 py-0.5 tabular-nums text-gray-400">Sebelumnya {ribuan(b.sebelumnya)}</span>}
                    </div>
                    {atur && (
                      <div className="mt-1.5 pt-2 grid grid-cols-2 gap-4 border-t border-gray-200/70">
                        {[['limit', 'Limit', '0'], ['jatuhTempo', 'Jatuh tempo', 'tgl 5']].map(([k, label, contoh]) => (
                          <label key={k} className="min-w-0">
                            <span className="block text-xs text-gray-500">{label}</span>
                            <input inputMode={k === 'limit' ? 'numeric' : undefined} aria-label={`${label} ${b.n}`} placeholder={contoh} maxLength={60} value={k === 'limit' ? ribuan(b.limit) : b.jatuhTempo}
                              onChange={(e) => ubahKredit(b.n, k, k === 'limit' ? e.target.value.replace(/\D/g, '').slice(0, 12) : e.target.value)} className={kelasInput} />
                          </label>
                        ))}
                      </div>
                    )}
                  </div>
                )
              })}
            </div>
          )}
        </Lembar>
      )}
      {lihat && (
        <LembarRincian key={lihat.id} r={lihat} h={selisih?.[lihat.id]} onTutup={() => setLihat(null)}
          bawah={(
          <div className="flex gap-2">
            <button type="button" onClick={hapus} className="h-11 px-5 rounded-xl text-sm font-medium text-red-600 bg-red-50">Hapus</button>
            <button type="button" onClick={mulaiUbah} className="flex-1 h-11 rounded-xl text-sm font-semibold text-white bg-blue-600">Ubah</button>
          </div>
          )} />
      )}
    </div>
  )
}
