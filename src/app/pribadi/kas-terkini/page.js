'use client'

// Kas Terkini: uang fisik per pecahan + saldo tiap rekening. Setiap simpan = satu
// catatan baru di Hot (`pribadiKasTerkini`): { tanggal, dicatatPada, pecahan:
// { kertas_100000: 2, koin_500: 3, ... },
// rekening: { 'BRI Qori': 150000, ... }, totalTunai, totalRekening, total }.
// deposito: { bank: { 'SeaBank Qori': n }, crypto: { BTC: n }, toko: { QT: n } }, totalDeposito,
// kredit: { 'SPayLater Qori': { limit, terpakai, sisaLimit, jatuhTempo } },
// totalTerpakai — utang kartu kredit / paylater, TIDAK dihitung di total uang.
// Terpakai yang dikosongkan disimpan 0 (tidak digunakan), KECUALI catatan sebelumnya
// masih punya hutang di situ: dianggap belum diisi, supaya tidak terbaca lunas.
// Limit & jatuh tempo terisi otomatis dari catatan terakhir (jarang berubah).
// Rekening yang dikosongkan tidak ikut disimpan (beda dengan saldo 0).
// Selisih dihitung dari Sumber Uang & Konsumsi, tidak disimpan (lib/kasPribadi.js).
// Mengubah catatan: isinya dimuat ke formulir yang
// sama; tanggal & dicatatPada tetap, ditambah diubahPada.
import { Fragment, useEffect, useMemo, useState } from 'react'
import { db } from '@/lib/firebase'
import { addDoc, collection, deleteDoc, doc, getDocs, limit, onSnapshot, orderBy, query, updateDoc, where } from 'firebase/firestore'
import { tanggalWIB, waktuWIB } from '@/lib/tanggal'
import { hitungSelisih, jumlahDeposito } from '@/lib/kasPribadi'
import { DAFTAR_HUTANG, Lembar, angka, formatRp, useKhususOwner } from '../_ui/umum'

const PECAHAN = [
  { bentuk: 'Kertas', nilai: [100000, 75000, 50000, 20000, 10000, 5000, 2000, 1000] },
  { bentuk: 'Koin', nilai: [1000, 500, 200, 100] },
]
// Satu baris per bank, kolom Qori & Hanna. Nama field = "<bank> <pemilik>".
const PEMILIK = ['Qori', 'Hanna']
const BANK = [['BRI', PEMILIK], ['BCA', ['Qori']], ['SeaBank', PEMILIK], ['ShopeePay', PEMILIK], ['DANA', PEMILIK]]
const REKENING = BANK.flatMap(([b, milik]) => milik.map((o) => `${b} ${o}`))
// Pilihan deposito; daftar toko diambil dari koleksi `toko`.
const JENIS_DEPOSITO = [
  { jenis: 'bank', judul: 'Bank', opsi: ['SeaBank', 'BRI', 'BCA', 'Bank Jago', 'Bank Neo', 'blu BCA', 'BMT DM', 'Lain-lain'].flatMap((b) => PEMILIK.map((o) => `${b} ${o}`)) },
  { jenis: 'crypto', judul: 'Crypto', opsi: ['BTC', 'ETH', 'USDT', 'BNB', 'SOL', 'Lain-lain'], catatan: 'Isi modal yang disetor, bukan harga pasar.' },
  { jenis: 'toko', judul: 'Toko' },
]
const KREDIT = DAFTAR_HUTANG
const kunci = (bentuk, n) => `${bentuk.toLowerCase()}_${n}`
const hitung = (isi) => PECAHAN.reduce((s, p) => s + p.nilai.reduce((t, n) => t + n * angka(isi[kunci(p.bentuk, n)]), 0), 0)
const labelWaktu = (iso) => waktuWIB(new Date(iso), { day: 'numeric', month: 'short', year: 'numeric', hour: '2-digit', minute: '2-digit' })

const ribuan = (v) => (v === '' || v === undefined ? '' : angka(v).toLocaleString('id-ID'))
const kelasInput = 'w-full min-w-0 h-9 bg-transparent border-b border-gray-200 text-[15px]! text-gray-900 tabular-nums outline-none focus:border-blue-600 placeholder:text-gray-300'

const teksTempo = (t) => (/^\d{1,2}$/.test(t) ? `tgl ${t}` : t)

// Rincian satu catatan: cash, rekening, deposito, hutang. Catatan lama tanpa subtotal dihitung dari isinya.
function EmpatJumlah({ r }) {
  const isi = [
    ['Cash', r.totalTunai ?? hitung(r.pecahan || {})],
    ['Rekening', r.totalRekening ?? Object.values(r.rekening || {}).reduce((s, n) => s + n, 0)],
    ['Deposito', jumlahDeposito(r.deposito)],
    ['Hutang', r.totalTerpakai ?? 0],
  ]
  return (
    <span className="mt-2.5 grid grid-cols-[1fr_1.15fr_1fr_1fr] gap-1.5">
      {isi.map(([label, n]) => (
        <span key={label} className="min-w-0">
          <span className="block text-xs text-gray-400">{label}</span>
          <span className={`block text-[13px] tabular-nums ${!n ? 'text-gray-300' : label === 'Hutang' ? 'text-red-600' : 'text-gray-900'}`}>{n.toLocaleString('id-ID')}</span>
        </span>
      ))}
    </span>
  )
}

// h: hasil hitungSelisih satu catatan; null = catatan pertama; undefined = memuat.
const warnaSelisih = (n) => (n === 0 ? 'text-green-700' : n < 0 ? 'text-red-600' : 'text-amber-700')
const teksSelisih = (n) => `${n < 0 ? '−' : n > 0 ? '+' : ''}${formatRp(Math.abs(n))}`
function NilaiSelisih({ h }) {
  if (h === undefined) return <span className="text-gray-300">…</span>
  const n = h?.selisih
  return (
    <span className={`shrink-0 px-2.5 py-0.5 rounded-full whitespace-nowrap text-xs font-medium tabular-nums ${h === null ? 'bg-gray-100 text-gray-500' : `${warnaSelisih(n)} ${n === 0 ? 'bg-green-50' : n < 0 ? 'bg-red-50' : 'bg-amber-50'}`}`}>
      {h === null ? 'Catatan awal' : `Selisih ${teksSelisih(n)}`}
    </span>
  )
}

// Tab dengan jumlah di bawah namanya. Dipakai formulir & rincian catatan.
// daftar: [kunci, label, nilai, kelasWarna?]; nilai boleh angka atau teks.
function TabKas({ aktif, onPilih, daftar }) {
  return (
    <div role="tablist" aria-label="Bagian kas" className="shrink-0 mx-4 mb-3 flex border-b border-gray-100">
      {daftar.map(([k, label, n, warna]) => (
        <button key={k} type="button" role="tab" aria-selected={aktif === k} onClick={() => onPilih(k)}
          className={`flex-1 min-w-0 -mb-px pb-2 border-b-2 text-center ${aktif === k ? 'border-blue-600' : 'border-transparent'}`}>
          <span className={`block text-[13px] ${aktif === k ? 'font-semibold text-blue-600' : 'text-gray-500'}`}>{label}</span>
          <span className={`block truncate text-[11px] tabular-nums ${warna || (n ? 'text-gray-500' : 'text-gray-300')}`}>{typeof n === 'number' ? n.toLocaleString('id-ID') : n}</span>
        </button>
      ))}
    </div>
  )
}

// Rincian satu catatan tersimpan. Semua tab satu gaya: jumlah besar, lalu petak
// abu berisi label kecil di atas & nilai di bawahnya.
function Petak({ label, nilai, kecil, lebar }) {
  return (
    <li className={`min-w-0 px-3 py-2 rounded-xl bg-gray-50 ${lebar ? 'flex items-center justify-between gap-3' : ''}`}>
      <span className="block min-w-0">
        <span className={`block truncate ${lebar ? 'text-sm text-gray-900' : 'text-xs text-gray-500'}`}>{label}</span>
        {kecil && <span className="block truncate text-xs text-gray-400 tabular-nums">{kecil}</span>}
      </span>
      <span className="block shrink-0 text-sm font-medium tabular-nums text-gray-900">{nilai}</span>
    </li>
  )
}
const TAB_RINCIAN = [['selisih', 'Selisih'], ['tunai', 'Cash'], ['rekening', 'Rekening'], ['deposito', 'Deposito'], ['hutang', 'Hutang']]
function LembarRincian({ r, h, onTutup, bawah }) {
  const [tab, setTab] = useState('selisih')
  const teks = (n) => n.toLocaleString('id-ID')
  const rekening = REKENING.filter((n) => r.rekening?.[n] !== undefined).map((n) => [n, teks(r.rekening[n])])
  const jumlah = {
    tunai: r.totalTunai ?? hitung(r.pecahan || {}), rekening: Object.values(r.rekening || {}).reduce((s, n) => s + n, 0),
    deposito: jumlahDeposito(r.deposito), hutang: r.totalTerpakai ?? 0,
  }
  const uang = jumlah.tunai + jumlah.rekening + jumlah.deposito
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
    h.bayarHutang && ['Bayar hutang', `− ${teks(h.bayarHutang)}`], ['Uang seharusnya', teks(h.seharusnya), true], ['Uang tercatat', teks(h.tercatat), true],
    h.hutangLebih && ['Hutang yang belum dicatat', `− ${teks(h.hutangLebih)}`],
  ].filter(Boolean) : [['Total uang', teks(uang)], ['Hutang', teks(jumlah.hutang)], ['Uang dikurangi hutang', teks(uang - jumlah.hutang), true]]
  return (
    <Lembar judul={labelWaktu(r.dicatatPada)} onTutup={onTutup} tinggi="h-[28.5rem]" bawah={bawah}
      atas={(
        <div className="shrink-0 px-4 pb-3">
          <div role="tablist" aria-label="Bagian catatan" className="flex justify-between border-b border-gray-100">
            {TAB_RINCIAN.map(([k, label]) => (
              <button key={k} type="button" role="tab" aria-selected={tab === k} onClick={() => setTab(k)}
                className={`-mb-px px-1 pb-2 border-b-2 text-[13px] ${tab === k ? 'border-blue-600 font-semibold text-blue-600' : 'border-transparent text-gray-500'}`}>{label}</button>
            ))}
          </div>
          <p className={`mt-3 text-[22px] leading-7 font-semibold tabular-nums ${tab === 'selisih' ? (h ? warnaSelisih(h.selisih) : 'text-gray-400') : tab === 'hutang' && jumlah.hutang ? 'text-red-600' : 'text-gray-900'}`}>
            {tab !== 'selisih' ? formatRp(jumlah[tab]) : h ? teksSelisih(h.selisih) : h === null ? 'Catatan awal' : '…'}
          </p>
        </div>
      )}>
      {tab === 'selisih' ? (
        <div className="px-3 py-2 rounded-xl bg-gray-50 text-sm">
          {hitungan.map(([label, nilai, tebal]) => (
            <p key={label} className={`py-1 flex justify-between gap-3 ${tebal ? 'font-medium text-gray-900' : 'text-gray-500'}`}><span className="min-w-0">{label}</span><span className="shrink-0 tabular-nums">{nilai}</span></p>
          ))}
          {h === null && <p className="pt-1 pb-1 text-xs text-gray-400">Jadi patokan. Selisih muncul mulai catatan berikutnya.</p>}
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
  const [daftarToko, setDaftarToko] = useState([])
  const [riwayat, setRiwayat] = useState(null)
  const [gagal, setGagal] = useState(false)
  const [sibuk, setSibuk] = useState(false)
  const [lihat, setLihat] = useState(null)
  const [bagian, setBagian] = useState('tunai') // tab yang sedang dibuka
  const [formulir, setFormulir] = useState(false)
  const [aturKredit, setAturKredit] = useState('') // hutang yang limit & jatuh temponya sedang diubah
  const [ubah, setUbah] = useState(null) // catatan tersimpan yang sedang diubah
  const kosongkan = () => { setIsi({}); setSaldo({}); setKredit({}); setDepoDiubah(null); setUbah(null); setBagian('tunai'); setAturKredit(''); setFormulir(false) }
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
  const terisi = depoDiubah !== null || [...Object.values(isi), ...Object.values(saldo), ...Object.values(kredit).flatMap((k) => Object.values(k))].some((v) => v !== '')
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
      // Field deposito baru ditulis setelah fiturnya pernah dipakai (lihat lib/kasPribadi.js).
      const pakaiDeposito = Object.keys(dataDeposito).length > 0 || (ubah ? !!ubah.deposito : !!depoTerakhir)
      const data = { ...(pakaiDeposito ? { deposito: dataDeposito, totalDeposito } : {}), pecahan, rekening, totalTunai, totalRekening, total, kredit: dataKredit, totalTerpakai }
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
        <Lembar judul={ubah ? `Ubah ${labelWaktu(ubah.dicatatPada)}` : 'Catat Kas'} onTutup={tutupFormulir} tinggi="h-[31.5rem]"
          atas={(
            <TabKas aktif={bagian} onPilih={setBagian} daftar={[['tunai', 'Cash', totalTunai], ['rekening', 'Rekening', totalRekening], ['deposito', 'Deposito', totalDeposito], ['hutang', 'Hutang', totalTerpakai]]} />
          )}
          bawah={(
            <div className="flex items-center gap-3">
              <span className="flex-1 min-w-0">
                <span className="block text-xs text-gray-400">Total uang</span>
                <span data-total className="block truncate text-lg leading-tight font-semibold tabular-nums text-gray-900">{formatRp(total)}</span>
              </span>
              <button type="button" onClick={simpan} disabled={!terisi || sibuk} className="shrink-0 h-11 px-7 rounded-xl bg-blue-600 text-white text-sm font-semibold disabled:bg-gray-200 disabled:text-gray-400">{sibuk ? 'Menyimpan…' : ubah ? 'Simpan perubahan' : 'Simpan'}</button>
            </div>
          )}>
          {bagian === 'tunai' && (<>
        {PECAHAN.map((p) => (
          <div key={p.bentuk} role="group" aria-label={p.bentuk} className="mt-1 first:mt-0">
            <p className="mb-1.5 text-xs text-gray-400">{p.bentuk}</p>
            {/* Urut ke bawah: kolom kiri dulu, baru kolom kanan. */}
            <div className="grid grid-flow-col grid-cols-2 gap-x-8 gap-y-0.5 mb-3" style={{ gridTemplateRows: `repeat(${p.nilai.length / 2}, auto)` }}>
              {p.nilai.map((n) => {
                const k = kunci(p.bentuk, n)
                return (
                  <label key={k} className="min-w-0 flex items-center gap-2">
                    <span className={`flex-1 text-sm tabular-nums ${angka(isi[k]) ? 'text-gray-900' : 'text-gray-500'}`}>{n.toLocaleString('id-ID')}</span>
                    <span className="w-16 shrink-0">
                      <input inputMode="numeric" aria-label={`${p.bentuk} ${n}`} placeholder="0" value={isi[k] ?? ''}
                        onChange={(e) => { const v = e.target.value.replace(/\D/g, '').slice(0, 5); setIsi((x) => ({ ...x, [k]: v })); }}
                        className={`${kelasInput} text-center`} />
                    </span>
                  </label>
                )
              })}
            </div>
          </div>
        ))}
          </>)}
          {bagian === 'rekening' && (<>
        <div className="grid grid-cols-[4.75rem_minmax(0,1fr)_minmax(0,1fr)] gap-x-4 gap-y-1 items-center">
          <span />
          {PEMILIK.map((o) => <span key={o} className="text-right text-xs text-gray-400">{o}</span>)}
          {BANK.map(([b, milik]) => (
            <Fragment key={b}>
              <span className="text-sm text-gray-700">{b}</span>
              {PEMILIK.map((o) => {
                const n = `${b} ${o}`
                return milik.includes(o) ? (
                  <input key={n} inputMode="numeric" aria-label={n} placeholder="0" value={ribuan(saldo[n])}
                    onChange={(e) => { const v = e.target.value.replace(/\D/g, '').slice(0, 12); setSaldo((x) => ({ ...x, [n]: v })); }}
                    className={`${kelasInput} text-right`} />
                ) : <span key={n} />
              })}
            </Fragment>
          ))}
        </div>
          </>)}
          {bagian === 'deposito' && (<>
        <div className="flex flex-col gap-4">
          {JENIS_DEPOSITO.map((j) => {
            const isiJenis = Object.entries(deposito[j.jenis] || {})
            const sisaOpsi = (j.opsi || daftarToko).filter((o) => !isiJenis.some(([n]) => n === o))
            return (
              <div key={j.jenis} role="group" aria-label={`Deposito ${j.judul}`}>
                <p className="mb-1.5 text-xs text-gray-400">{j.judul}{j.catatan && isiJenis.length > 0 && ` · ${j.catatan}`}</p>
                <div className="flex flex-col gap-1.5">
                  {isiJenis.map(([n, v]) => (
                    <div key={n} className="flex items-center gap-1">
                      <span className="flex-1 min-w-0 truncate text-sm text-gray-700">{j.jenis === 'toko' ? `Toko ${n}` : n}</span>
                      <span className="w-36 shrink-0"><input inputMode="numeric" aria-label={`Deposito ${j.judul} ${n}`} placeholder="0" value={ribuan(v)}
                        onChange={(e) => ubahDeposito(j.jenis, n, e.target.value.replace(/\D/g, '').slice(0, 12))} className={`${kelasInput} text-right`} /></span>
                      <button type="button" aria-label={`Hapus deposito ${j.judul} ${n}`} onClick={() => ubahDeposito(j.jenis, n, null)} className="w-8 h-10 shrink-0 text-gray-400 active:text-red-600">✕</button>
                    </div>
                  ))}
                  {sisaOpsi.length > 0 && (
                    <select aria-label={`Tambah deposito ${j.judul}`} value="" onChange={(e) => { if (e.target.value) ubahDeposito(j.jenis, e.target.value, '') }}
                      className="w-full h-10 px-2.5 rounded-lg bg-transparent -ml-2.5 text-[13px]! text-blue-600 outline-none">
                      <option value="">+ Pilih {j.judul.toLowerCase()}</option>
                      {sisaOpsi.map((o) => <option key={o} value={o}>{j.jenis === 'toko' ? `Toko ${o}` : o}</option>)}
                    </select>
                  )}
                </div>
              </div>
            )
          })}
        </div>
          </>)}
          {bagian === 'hutang' && (<>
        <p className="mb-1 text-right text-xs text-gray-400">Terpakai</p>
        {barisKredit.map((b) => {
          const atur = aturKredit === b.n
          return (
            <div key={b.n} role="group" aria-label={b.n} className="mb-4">
              <div className="flex items-center gap-4">
                <span className="flex-1 min-w-0 truncate text-sm text-gray-900">{b.n}</span>
                <span className="w-32 shrink-0"><input inputMode="numeric" aria-label={`Terpakai ${b.n}`} placeholder="0" value={ribuan(b.diketik)}
                  onChange={(e) => ubahKredit(b.n, 'terpakai', e.target.value.replace(/\D/g, '').slice(0, 12))} className={`${kelasInput} text-right`} /></span>
              </div>
              <div className="mt-1 flex justify-between gap-3 text-xs">
                <button type="button" aria-label={`Atur ${b.n}`} aria-expanded={atur} onClick={() => setAturKredit(atur ? '' : b.n)} className="min-w-0 truncate py-0.5 text-left text-blue-600">
                  {atur ? 'Selesai' : b.limit === '' && !b.jatuhTempo ? 'Isi limit & jatuh tempo' : [b.limit !== '' && `Limit ${ribuan(b.limit)}`, b.jatuhTempo.trim() && teksTempo(b.jatuhTempo.trim())].filter(Boolean).join(' · ')}
                </button>
                {b.sisa !== null ? <span className={`shrink-0 py-0.5 tabular-nums ${b.sisa < 0 ? 'text-red-600' : 'text-gray-400'}`}>Sisa <span data-sisa>{b.sisa.toLocaleString('id-ID')}</span></span>
                  : b.diketik === '' && b.sebelumnya > 0 && <span className="shrink-0 py-0.5 tabular-nums text-gray-400">Sebelumnya {ribuan(b.sebelumnya)}</span>}
              </div>
              {atur && (
                <div className="mt-2 grid grid-cols-2 gap-6">
                  {[['limit', 'Limit', '0'], ['jatuhTempo', 'Jatuh tempo', 'tgl 5']].map(([k, label, contoh]) => (
                    <label key={k} className="min-w-0">
                      <span className="block text-xs text-gray-400">{label}</span>
                      <input inputMode={k === 'limit' ? 'numeric' : undefined} aria-label={`${label} ${b.n}`} placeholder={contoh} maxLength={60} value={k === 'limit' ? ribuan(b.limit) : b.jatuhTempo}
                        onChange={(e) => ubahKredit(b.n, k, k === 'limit' ? e.target.value.replace(/\D/g, '').slice(0, 12) : e.target.value)} className={kelasInput} />
                    </label>
                  ))}
                </div>
              )}
            </div>
          )
        })}
          </>)}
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
