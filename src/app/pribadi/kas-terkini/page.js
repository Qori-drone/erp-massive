'use client'

// Kas Terkini: uang fisik per pecahan + saldo tiap rekening. Setiap simpan = satu
// catatan baru di Hot (`pribadiKasTerkini`): { tanggal, dicatatPada, pecahan:
// { kertas_100000: 2, koin_500: 3, ... },
// rekening: { 'BRI Qori': 150000, ... }, totalTunai, totalRekening, total }.
// deposito: { bank: { SeaBank: n }, crypto: { BTC: n }, toko: { QT: n } }, totalDeposito,
// kredit: { 'SPayLater Qori': { limit, terpakai, sisaLimit, jatuhTempo } },
// totalTerpakai — utang kartu kredit / paylater, TIDAK dihitung di total uang.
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
  { jenis: 'bank', judul: 'Bank', opsi: ['SeaBank', 'BRI', 'BCA', 'Bank Jago', 'Bank Neo', 'blu BCA', 'BMT DM', 'Lain-lain'] },
  { jenis: 'crypto', judul: 'Crypto', opsi: ['BTC', 'ETH', 'USDT', 'BNB', 'SOL', 'Lain-lain'], catatan: 'Isi modal yang disetor, bukan harga pasar.' },
  { jenis: 'toko', judul: 'Toko' },
]
const KREDIT = DAFTAR_HUTANG
const kunci = (bentuk, n) => `${bentuk.toLowerCase()}_${n}`
const hitung = (isi) => PECAHAN.reduce((s, p) => s + p.nilai.reduce((t, n) => t + n * angka(isi[kunci(p.bentuk, n)]), 0), 0)
const labelWaktu = (iso) => waktuWIB(new Date(iso), { day: 'numeric', month: 'short', year: 'numeric', hour: '2-digit', minute: '2-digit' })

const ribuan = (v) => (v === '' || v === undefined ? '' : angka(v).toLocaleString('id-ID'))
const kelasInput = 'w-full min-w-0 h-10 px-2.5 rounded-lg bg-gray-100 text-[15px]! text-gray-900 tabular-nums outline-none focus:bg-white focus:ring-2 focus:ring-blue-500 placeholder:text-gray-300'

// Bagian yang bisa dilipat; subtotalnya tetap terlihat saat tertutup.
function Bagian({ judul, nilai, buka, onAlih, children }) {
  return (
    <section className="mb-2 bg-white rounded-xl overflow-hidden">
      <button type="button" aria-expanded={buka} onClick={onAlih} className="w-full h-13 px-3.5 flex items-center gap-2 text-left active:bg-gray-50">
        <span className="flex-1 min-w-0 truncate text-[15px] font-semibold text-gray-900">{judul}</span>
        <span className={`shrink-0 text-sm tabular-nums ${nilai ? 'font-medium text-gray-900' : 'text-gray-300'}`}>{formatRp(nilai)}</span>
        <svg viewBox="0 0 20 20" fill="none" stroke="currentColor" strokeWidth="2.2" aria-hidden="true" className={`w-4 h-4 shrink-0 text-gray-300 transition-transform ${buka ? 'rotate-90' : ''}`}><path d="M7.5 5l5 5-5 5" strokeLinecap="round" strokeLinejoin="round" /></svg>
      </button>
      {buka && <div className="px-3.5 pb-3.5">{children}</div>}
    </section>
  )
}

// Rincian satu catatan: cash, rekening, deposito, hutang. Catatan lama tanpa subtotal dihitung dari isinya.
function EmpatJumlah({ r, className = '' }) {
  const isi = [
    ['Cash', r.totalTunai ?? hitung(r.pecahan || {})],
    ['Rekening', r.totalRekening ?? Object.values(r.rekening || {}).reduce((s, n) => s + n, 0)],
    ['Deposito', jumlahDeposito(r.deposito)],
    ['Hutang', r.totalTerpakai ?? 0],
  ]
  return (
    <span className={`grid grid-cols-4 gap-1.5 text-xs ${className}`}>
      {isi.map(([label, n]) => (
        <span key={label} className="min-w-0">
          <span className="block text-gray-400">{label}</span>
          <span className={`block truncate tabular-nums ${label === 'Hutang' && n ? 'text-red-600' : 'text-gray-700'}`}>{n.toLocaleString('id-ID')}</span>
        </span>
      ))}
    </span>
  )
}

// h: hasil hitungSelisih satu catatan; null = catatan pertama; undefined = memuat.
function NilaiSelisih({ h }) {
  if (h === undefined) return <span className="text-gray-300">…</span>
  if (h === null) return <span className="text-gray-400">Catatan awal</span>
  const n = h.selisih
  return (
    <span className="whitespace-nowrap">
      <span className="text-xs text-gray-400">Selisih </span>
      <span className={`font-semibold tabular-nums ${n === 0 ? 'text-green-700' : n < 0 ? 'text-red-600' : 'text-amber-700'}`}>{n < 0 ? '−' : n > 0 ? '+' : ''}{formatRp(Math.abs(n))}</span>
    </span>
  )
}
function Perhitungan({ h }) {
  if (!h) return <p className="mb-2 text-[13px] text-gray-500">{h === null ? 'Catatan awal, jadi patokan untuk selisih berikutnya.' : 'Menghitung…'}</p>
  const baris = [
    ['Uang di catatan sebelumnya', h.sebelum, ''], ['Sumber Uang', h.masuk, '+'], ['Konsumsi (Cash & TF/QRIS)', h.keluar, '−'],
    h.bayarHutang && ['Bayar hutang', h.bayarHutang, '−'], ['Uang seharusnya', h.seharusnya, '', true], ['Uang tercatat', h.tercatat, '', true],
    h.hutangLebih && ['Hutang yang belum dicatat', h.hutangLebih, '−'],
  ].filter(Boolean)
  return (
    <div className="mb-3 px-3 py-2 rounded-lg bg-gray-50 text-[13px]">
      {baris.map(([label, n, tanda, tebal]) => (
        <p key={label} className={`py-0.5 flex justify-between gap-3 ${tebal ? 'font-medium text-gray-900' : 'text-gray-600'}`}><span className="min-w-0">{label}</span><span className="shrink-0 tabular-nums">{tanda && n ? tanda : ''}{formatRp(n)}</span></p>
      ))}
      <p className="mt-1 pt-1.5 border-t border-gray-200 text-right text-sm"><NilaiSelisih h={h} /></p>
    </div>
  )
}

// Isi satu catatan, dikelompokkan: judul + jumlah, lalu barisnya yang rapat.
function Kelompok({ judul, jumlah, merah, children }) {
  return (
    <section aria-label={`Rincian ${judul}`} className="py-2.5 border-t border-gray-100">
      <p className="flex justify-between gap-3 text-sm font-semibold text-gray-900"><span>{judul}</span><span className={`tabular-nums ${merah ? 'text-red-600' : ''}`}>{formatRp(jumlah)}</span></p>
      {children}
    </section>
  )
}
const BarisRincian = ({ label, nilai, kecil }) => (
  <div className="mt-1 text-[13px] leading-5">
    <p className="flex justify-between gap-3 tabular-nums text-gray-600"><span className="min-w-0 truncate">{label}</span><span className="shrink-0">{nilai}</span></p>
    {kecil && <p className="text-[11px] leading-4 text-gray-400 tabular-nums">{kecil}</p>}
  </div>
)
function RincianKas({ r }) {
  const angkaTeks = (n) => n.toLocaleString('id-ID')
  const pecahan = PECAHAN.flatMap((p) => p.nilai.map((n) => ({ koin: p.bentuk === 'Koin', n, q: r.pecahan?.[kunci(p.bentuk, n)] || 0 }))).filter((x) => x.q)
  const rekening = REKENING.filter((n) => r.rekening?.[n] !== undefined)
  const deposito = JENIS_DEPOSITO.flatMap((j) => Object.entries(r.deposito?.[j.jenis] || {}).map(([n, v]) => [j.jenis === 'toko' ? `Toko ${n}` : n, v]))
  const hutang = KREDIT.filter((n) => r.kredit?.[n]).map((n) => [n, r.kredit[n]])
  return (
    <>
      <Kelompok judul="Cash" jumlah={r.totalTunai ?? hitung(r.pecahan || {})}>
        {pecahan.length > 0 && (
          <p className="mt-1 grid grid-cols-3 gap-x-2 gap-y-0.5 text-[13px] leading-5 tabular-nums text-gray-600">
            {pecahan.map((x) => <span key={`${x.koin}${x.n}`} className="whitespace-nowrap">{angkaTeks(x.n)}{x.koin && x.n === 1000 ? ' koin' : ''} <span className="text-gray-400">×</span> {x.q}</span>)}
          </p>
        )}
      </Kelompok>
      {rekening.length > 0 && (
        <Kelompok judul="Rekening" jumlah={rekening.reduce((s, n) => s + r.rekening[n], 0)}>
          {rekening.map((n) => <BarisRincian key={n} label={n} nilai={angkaTeks(r.rekening[n])} />)}
        </Kelompok>
      )}
      {deposito.length > 0 && (
        <Kelompok judul="Deposito" jumlah={jumlahDeposito(r.deposito)}>
          {deposito.map(([n, v], i) => <BarisRincian key={i} label={n} nilai={angkaTeks(v)} />)}
        </Kelompok>
      )}
      {hutang.length > 0 && (
        <Kelompok judul="Hutang" jumlah={r.totalTerpakai ?? 0} merah={r.totalTerpakai > 0}>
          {hutang.map(([n, k]) => (
            <BarisRincian key={n} label={n} nilai={k.terpakai === undefined ? 'tidak diisi' : angkaTeks(k.terpakai)}
              kecil={[k.sisaLimit !== undefined ? `Sisa limit ${angkaTeks(k.sisaLimit)}` : k.limit !== undefined && `Limit ${angkaTeks(k.limit)}`, k.jatuhTempo && `Jatuh tempo ${k.jatuhTempo}`].filter(Boolean).join(' · ')} />
          ))}
        </Kelompok>
      )}
    </>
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
  const [info, setInfo] = useState('')
  const [lihat, setLihat] = useState(null)
  const [bagian, setBagian] = useState('tunai') // yang sedang dibuka; satu per satu
  const [ubah, setUbah] = useState(null) // catatan tersimpan yang sedang diubah
  const kosongkan = () => { setIsi({}); setSaldo({}); setKredit({}); setDepoDiubah(null); setUbah(null); setBagian('tunai') }
  const alih = (b) => setBagian((x) => (x === b ? '' : b))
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
    setInfo('')
  }
  const total = totalTunai + totalRekening + totalDeposito
  const isiKredit = (n, k) => kredit[n]?.[k] ?? (ubah || k === 'terpakai' ? '' : (riwayat || []).find((x) => x.kredit?.[n]?.[k])?.kredit[n][k] ?? '')
  const ubahKredit = (n, k, v) => { setKredit((x) => ({ ...x, [n]: { ...x[n], [k]: v } })); setInfo('') }
  const barisKredit = KREDIT.map((n) => {
    const limit = isiKredit(n, 'limit'), terpakai = isiKredit(n, 'terpakai')
    return { n, limit, terpakai, jatuhTempo: isiKredit(n, 'jatuhTempo'), sisa: limit !== '' && terpakai !== '' ? angka(limit) - angka(terpakai) : null }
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
      setInfo(`Tersimpan ${formatRp(total)}`)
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
    setInfo('')
    setBagian('tunai')
    window.scrollTo({ top: 0 })
  }
  const hapus = async () => {
    if (!confirm(`Hapus catatan kas ${formatRp(lihat.total)} ini?`)) return
    try { await deleteDoc(doc(db, 'pribadiKasTerkini', lihat.id)); if (ubah?.id === lihat.id) kosongkan(); setLihat(null) } catch (e) { alert('Gagal menghapus: ' + e.message) }
  }

  return (
    <div className="px-3 pt-3 md:p-8 md:max-w-2xl md:mx-auto min-h-[calc(100dvh-52px)] md:min-h-0 flex flex-col">
      <h1 className="hidden md:block mb-5 text-2xl font-bold text-gray-900">Kas Terkini</h1>

      {ubah && (
        <div role="note" className="mb-2 pl-3.5 pr-2 py-1.5 rounded-xl bg-amber-50 flex items-center gap-2 text-[13px] text-amber-800">
          <span className="flex-1 min-w-0 truncate">Mengubah catatan {labelWaktu(ubah.dicatatPada)}</span>
          <button type="button" onClick={kosongkan} disabled={sibuk} className="shrink-0 h-9 px-3 rounded-lg font-medium active:bg-amber-100">Batal</button>
        </div>
      )}
      <Bagian judul="Cash" nilai={totalTunai} buka={bagian === 'tunai'} onAlih={() => alih('tunai')}>
        {PECAHAN.map((p) => (
          <div key={p.bentuk} role="group" aria-label={p.bentuk} className="mt-1 first:mt-0">
            <p className="mb-1.5 text-xs text-gray-400">{p.bentuk}</p>
            {/* Urut ke bawah: kolom kiri dulu, baru kolom kanan. */}
            <div className="grid grid-flow-col grid-cols-2 gap-x-5 gap-y-1.5 mb-2" style={{ gridTemplateRows: `repeat(${p.nilai.length / 2}, auto)` }}>
              {p.nilai.map((n) => {
                const k = kunci(p.bentuk, n)
                return (
                  <label key={k} className="min-w-0 flex items-center gap-2">
                    <span className={`flex-1 text-sm tabular-nums ${angka(isi[k]) ? 'text-gray-900' : 'text-gray-500'}`}>{n.toLocaleString('id-ID')}</span>
                    <span className="w-16 shrink-0">
                      <input inputMode="numeric" aria-label={`${p.bentuk} ${n}`} placeholder="0" value={isi[k] ?? ''}
                        onChange={(e) => { const v = e.target.value.replace(/\D/g, '').slice(0, 5); setIsi((x) => ({ ...x, [k]: v })); setInfo('') }}
                        className={`${kelasInput} text-center`} />
                    </span>
                  </label>
                )
              })}
            </div>
          </div>
        ))}
      </Bagian>

      <Bagian judul="Rekening" nilai={totalRekening} buka={bagian === 'rekening'} onAlih={() => alih('rekening')}>
        <div className="grid grid-cols-[4.75rem_minmax(0,1fr)_minmax(0,1fr)] gap-x-2 gap-y-1.5 items-center">
          <span />
          {PEMILIK.map((o) => <span key={o} className="px-2.5 text-right text-xs text-gray-400">{o}</span>)}
          {BANK.map(([b, milik]) => (
            <Fragment key={b}>
              <span className="text-sm text-gray-700">{b}</span>
              {PEMILIK.map((o) => {
                const n = `${b} ${o}`
                return milik.includes(o) ? (
                  <input key={n} inputMode="numeric" aria-label={n} placeholder="0" value={ribuan(saldo[n])}
                    onChange={(e) => { const v = e.target.value.replace(/\D/g, '').slice(0, 12); setSaldo((x) => ({ ...x, [n]: v })); setInfo('') }}
                    className={`${kelasInput} text-right`} />
                ) : <span key={n} />
              })}
            </Fragment>
          ))}
        </div>
      </Bagian>

      <Bagian judul="Deposito" nilai={totalDeposito} buka={bagian === 'deposito'} onAlih={() => alih('deposito')}>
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
                      className="w-full h-10 px-2.5 rounded-lg border border-dashed border-gray-300 bg-white text-sm! text-blue-600 outline-none">
                      <option value="">+ Pilih {j.judul.toLowerCase()}</option>
                      {sisaOpsi.map((o) => <option key={o} value={o}>{j.jenis === 'toko' ? `Toko ${o}` : o}</option>)}
                    </select>
                  )}
                </div>
              </div>
            )
          })}
        </div>
      </Bagian>

      <Bagian judul="Hutang" nilai={totalTerpakai} buka={bagian === 'kredit'} onAlih={() => alih('kredit')}>
        <div className="divide-y divide-gray-100">
          {barisKredit.map((b) => (
            <div key={b.n} role="group" aria-label={b.n} className="py-3 first:pt-0 last:pb-0">
              <p className="mb-1.5 flex items-baseline justify-between gap-2">
                <span className="text-sm font-medium text-gray-800">{b.n}</span>
                <span className="text-xs text-gray-400">Sisa limit <span data-sisa className={`tabular-nums ${b.sisa === null ? '' : b.sisa < 0 ? 'text-sm font-medium text-red-600' : 'text-sm font-medium text-gray-900'}`}>{b.sisa === null ? '-' : b.sisa.toLocaleString('id-ID')}</span></span>
              </p>
              <div className="grid grid-cols-3 gap-2">
                {[['limit', 'Limit'], ['terpakai', 'Terpakai']].map(([k, label]) => (
                  <label key={k} className="min-w-0">
                    <span className="block mb-1 text-xs text-gray-400">{label}</span>
                    <input inputMode="numeric" aria-label={`${label} ${b.n}`} placeholder="0" value={ribuan(b[k])}
                      onChange={(e) => ubahKredit(b.n, k, e.target.value.replace(/\D/g, '').slice(0, 12))} className={`${kelasInput} text-right`} />
                  </label>
                ))}
                <label className="min-w-0">
                  <span className="block mb-1 text-xs text-gray-400">Jatuh tempo</span>
                  <input aria-label={`Jatuh tempo ${b.n}`} placeholder="tiap tgl 5" value={b.jatuhTempo} maxLength={60}
                    onChange={(e) => ubahKredit(b.n, 'jatuhTempo', e.target.value)} className={kelasInput} />
                </label>
              </div>
            </div>
          ))}
        </div>
      </Bagian>

      <p className="mt-3 mb-1.5 px-1 text-xs text-gray-500">Catatan tersimpan</p>
      {gagal ? <p className="py-6 text-center text-sm text-red-600">Catatan gagal dimuat. Periksa koneksi lalu buka lagi.</p>
        : riwayat === null ? <p className="py-4 text-center text-sm text-gray-400">Memuat…</p>
          : riwayat.length === 0 ? <p className="py-4 text-center text-sm text-gray-400">Belum ada catatan.</p> : (
            <ul aria-label="Catatan tersimpan" className="mb-3 bg-white rounded-xl overflow-hidden divide-y divide-gray-100">
              {riwayat.map((r) => (
                <li key={r.id}>
                  <button type="button" onClick={() => setLihat(r)} className="block w-full px-3.5 py-2.5 text-left text-sm active:bg-gray-50">
                    <span className="flex items-center justify-between gap-3">
                      <span className="text-gray-600">{labelWaktu(r.dicatatPada)}</span>
                      <NilaiSelisih h={selisih?.[r.id]} />
                    </span>
                    <EmpatJumlah r={r} className="mt-1.5" />
                  </button>
                </li>
              ))}
            </ul>
          )}

      {/* Bar simpan: selalu di bawah layar. */}
      <div className="sticky bottom-0 mt-auto -mx-3 md:mx-0 md:mt-4 md:rounded-xl px-4 pt-2.5 pb-[calc(0.625rem+env(safe-area-inset-bottom))] flex items-center gap-3 bg-white border-t border-gray-200 md:border">
        <span className="flex-1 min-w-0">
          {info ? <span role="status" className="block truncate text-xs text-green-700">✓ {info}</span> : <span className="block text-xs text-gray-400">Total uang</span>}
          <span data-total className="block truncate text-xl leading-tight font-semibold tabular-nums text-gray-900">{formatRp(total)}</span>
        </span>
        <button type="button" onClick={simpan} disabled={!terisi || sibuk} className="shrink-0 h-11 px-7 rounded-xl bg-blue-600 text-white text-sm font-semibold disabled:bg-gray-200 disabled:text-gray-400">{sibuk ? 'Menyimpan…' : ubah ? 'Simpan perubahan' : 'Simpan'}</button>
      </div>
      {lihat && (
        <Lembar judul={labelWaktu(lihat.dicatatPada)} onTutup={() => setLihat(null)}>
          <Perhitungan h={selisih?.[lihat.id]} />
          <RincianKas r={lihat} />
          <div className="sticky bottom-[calc(-1rem-env(safe-area-inset-bottom))] mb-[calc(-1rem-env(safe-area-inset-bottom))] pt-3 pb-[calc(1rem+env(safe-area-inset-bottom))] flex gap-2 bg-white">
            <button type="button" onClick={hapus} className="h-11 px-5 rounded-xl text-sm font-medium text-red-600 bg-red-50">Hapus</button>
            <button type="button" onClick={mulaiUbah} className="flex-1 h-11 rounded-xl text-sm font-semibold text-white bg-blue-600">Ubah</button>
          </div>
        </Lembar>
      )}
    </div>
  )
}
