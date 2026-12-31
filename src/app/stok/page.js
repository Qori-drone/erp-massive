'use client'

// Stok sparepart: semua belanja operasional dengan akun 'Persediaan sparepart'
// (lihat lib/stok.js). Sisa berkurang otomatis saat dipilih di pekerjaan
// transaksi. Owner bisa menambah belanja, mendata stok lama & mencocokkan sisa;
// akun toko melihat dan menandai barang cacat. Refund & hangus dicatat owner.
import { useEffect, useState, useSyncExternalStore } from 'react'
import { createPortal } from 'react-dom'
import { db } from '@/lib/firebase'
import { useAuth } from '@/lib/auth'
import PilihUnit from '@/components/PilihUnit'
import { collection, deleteField, doc, getDocs, onSnapshot, updateDoc } from 'firebase/firestore'
import { DIBAYAR, isiDibayar, simpanBiaya } from '@/lib/operasional'
import { tanggalWIB } from '@/lib/tanggal'
import { AKUN_STOK, KATEGORI_STOK, hargaStok, hitungStokAda, kueriStok, kueriStokAda, namaStok, nilaiAmbil, nilaiKeluar, nilaiSisa, returMenunggu, sisaStok, tandaiCacat, totalPakai, totalRetur } from '@/lib/stok'
import { batalRefund, bukaLagiRetur, catatRefund, hangusRefund, hangusStok } from '@/lib/retur'
import { serverHangus } from '@/lib/akunOperasional'
import { jamSampai, kueriServer } from '@/lib/server'

const NAMA_BULAN = ['Jan', 'Feb', 'Mar', 'Apr', 'Mei', 'Jun', 'Jul', 'Agu', 'Sep', 'Okt', 'Nov', 'Des']
const formatRp = (n) => 'Rp ' + (n || 0).toLocaleString('id-ID')
const angka = (s) => Number(String(s ?? '').replace(/\D/g, '')) || 0
const tgl = (iso) => { const [y, m, d] = (iso || '').split('-').map(Number); return d ? `${d} ${NAMA_BULAN[m - 1]} ${y}` : '-' }
const ambilSlotSubjudul = () => document.getElementById('slot-subjudul-hp')
const tanpaLangganan = () => () => {}
const qtyDari = (f) => angka(f.qty)
const kelasInput = 'w-full min-w-0 h-11 px-3 rounded-xl border border-gray-300 bg-white text-[15px] text-gray-900 outline-none focus:border-blue-500 focus:ring-2 focus:ring-blue-100'

function Lembar({ judul, onTutup, children }) {
  return (
    <div className="fixed inset-0 z-[80] bg-black/50 flex items-end md:items-center md:justify-center" onClick={onTutup}>
      <div role="dialog" aria-label={judul} onClick={(e) => e.stopPropagation()}
        className="w-full md:max-w-md max-h-[88dvh] overflow-y-auto bg-white rounded-t-3xl md:rounded-2xl shadow-2xl px-4 pt-4 pb-[calc(1rem+env(safe-area-inset-bottom))]">
        <div className="flex items-center gap-2 mb-3">
          <p className="flex-1 min-w-0 truncate text-[16px] font-semibold text-gray-900">{judul}</p>
          <button type="button" onClick={onTutup} aria-label="Tutup" className="shrink-0 w-8 h-8 rounded-full bg-gray-100 text-gray-500">✕</button>
        </div>
        {children}
      </div>
    </div>
  )
}
const Isian = ({ label, children }) => (
  <label className="block min-w-0"><span className="block mb-1 text-[13px] text-gray-500">{label}</span>{children}</label>
)

// Belanja stok baru (b kosong) atau ubah / cocokkan barang yang ada.
function LembarStok({ b, toko, daftarToko, bisaUbah, onTutup }) {
  const [f, setF] = useState(() => b
    ? { nama: b.stokNama || b.keterangan || '', qty: b.stokQty || '', sisa: b.stokQty ? sisaStok(b) : '' }
    : { nama: '', qty: '', total: '', dibayar: 'pusat', tanggal: tanggalWIB(), toko: toko || (daftarToko.length === 1 ? daftarToko[0] : '') })
  const [sibuk, setSibuk] = useState(false)
  const ubah = (x) => setF((p) => ({ ...p, ...x }))
  const lama = !b && f.dibayar === 'lama' // stok lama didata ulang: tanpa uang keluar
  const [tersimpan, setTersimpan] = useState('')
  const [pilihNama, setPilihNama] = useState(false)
  const terpakai = b ? totalPakai(b).qty + totalRetur(b).qty : 0
  const totalHarga = lama ? angka(f.total) * qtyDari(f) : angka(f.total)
  const qty = angka(f.qty)
  const keluar = b ? qty - terpakai - (f.sisa === '' ? qty - terpakai : angka(f.sisa)) : 0
  const salah = !b || !qty ? '' : qty < terpakai ? `Sudah dipakai / refund ${terpakai}.` : keluar < 0 ? `Sisa paling banyak ${qty - terpakai}.` : ''
  const bisa = f.nama.trim() && qty > 0 && !salah && !sibuk && (b || (angka(f.total) > 0 && f.tanggal && f.toko))

  const simpan = async () => {
    if (!bisa) return
    setSibuk(true)
    try {
      if (b) await updateDoc(doc(db, 'biayaOperasional', b.id), { stokNama: f.nama.trim(), ...f.barang, stokQty: qty, stokKeluar: keluar, stokCek: deleteField(), stokAda: hitungStokAda({ ...b, stokQty: qty, stokKeluar: keluar }) })
      else {
        await simpanBiaya(null, {
          ...KATEGORI_STOK, kodeToko: f.toko, akun: AKUN_STOK, jumlah: totalHarga, keterangan: f.nama.trim(), tanggal: f.tanggal,
          stokNama: f.nama.trim(), ...f.barang, stokQty: qty, ...isiDibayar(f.dibayar, totalHarga), ...(lama ? { stokAwal: true, nonTunai: true } : {}),
        })
      }
      // Mendata stok lama biasanya banyak sekaligus: lanjut ke barang berikutnya.
      if (lama) { setTersimpan(f.nama.trim()); ubah({ nama: '', barang: null, qty: '', total: '' }); setSibuk(false); return }
      onTutup()
    } catch (e) {
      setSibuk(false)
      alert('Gagal menyimpan: ' + e.message)
    }
  }
  const pemakaian = Object.entries(b?.stokPakai || {}).sort((x, y) => (y[1].tanggal || '').localeCompare(x[1].tanggal || ''))
  const isiAngka = (k, label) => (
    <Isian label={label}>
      <input aria-label={label} inputMode="numeric" placeholder="0" value={f[k] === '' ? '' : angka(f[k]).toLocaleString('id-ID')}
        onChange={(e) => ubah({ [k]: e.target.value === '' ? '' : angka(e.target.value) })} className={kelasInput} />
    </Isian>
  )

  return (
    <>
    <Lembar judul={b ? namaStok(b) : 'Belanja Stok'} onTutup={() => !sibuk && onTutup()}>
      {b && <p className="-mt-2 mb-3 text-[13px] text-gray-500">{b.stokAwal ? 'Didata' : 'Dibeli'} {tgl(b.tanggal)} · {formatRp(b.jumlah)} · Toko {b.kodeToko}</p>}
      {bisaUbah && (
        <div className="flex flex-col gap-3">
          {b?.stokCek && <p className="px-3 py-2 rounded-lg bg-amber-50 text-[13px] text-amber-800">Cocokkan dengan barang aslinya, lalu simpan.</p>}
          {!b && daftarToko.length > 1 && (
            <div role="radiogroup" aria-label="Toko" className="flex gap-1.5">
              {daftarToko.map((k) => (
                <button key={k} type="button" role="radio" aria-checked={f.toko === k} onClick={() => ubah({ toko: k })}
                  className={`flex-1 h-10 rounded-xl text-sm ${f.toko === k ? 'bg-blue-600 text-white font-medium' : 'bg-gray-100 text-gray-600'}`}>Toko {k}</button>
              ))}
            </div>
          )}
          <div>
            <span className="block mb-1 text-[13px] text-gray-500">Nama barang</span>
            <button type="button" aria-label="Nama barang" onClick={() => setPilihNama(true)} className={`${kelasInput} h-auto! min-h-11 py-2 flex items-center gap-2 text-left`}>
              <span className={`flex-1 min-w-0 break-words ${f.nama ? '' : 'text-gray-400'}`}>{f.nama || 'Pilih barang'}</span><span aria-hidden="true" className="text-gray-400">›</span>
            </button>
          </div>
          <div className="grid grid-cols-2 gap-3">
            {isiAngka('qty', b ? 'Jumlah dibeli' : 'Jumlah barang')}
            {b ? isiAngka('sisa', 'Sisa sekarang') : isiAngka('total', lama ? 'Harga per barang (Rp)' : 'Total harga (Rp)')}
          </div>
          {!b && (
            <div role="radiogroup" aria-label="Dibayar dari" className="flex flex-wrap gap-1.5">
              <span className="w-full text-[13px] text-gray-500">Dibayar dari</span>
              {[...Object.entries(DIBAYAR), ['lama', 'Stok lama']].map(([k, label]) => (
                <button key={k} type="button" role="radio" aria-checked={f.dibayar === k} onClick={() => ubah({ dibayar: k })}
                  className={`flex-auto h-9 px-3 rounded-full text-[13px] ${f.dibayar === k ? 'bg-blue-600 text-white font-medium' : 'bg-gray-100 text-gray-600'}`}>{label}</button>
              ))}
            </div>
          )}
          {lama && <p className="-mt-1 text-[13px] text-gray-500">Barang yang sudah ada di toko. Kas tidak berkurang.</p>}
          {!b && !lama && <Isian label="Tanggal"><input type="date" aria-label="Tanggal" value={f.tanggal} max={tanggalWIB()} onChange={(e) => ubah({ tanggal: e.target.value })} className={kelasInput} /></Isian>}
          {salah && <p className="text-[13px] text-red-600">{salah}</p>}
          {!salah && keluar > 0 && <p className="text-[13px] text-gray-500">{keluar} keluar di luar transaksi (rusak, hilang, latihan) dihitung sebagai beban {formatRp(nilaiKeluar({ ...b, stokQty: qty, stokKeluar: keluar }))}.</p>}
          {tersimpan && lama && !f.nama && <p role="status" className="text-[13px] text-green-600">{tersimpan} tersimpan. Lanjut barang berikutnya.</p>}
          {!b && !lama && qty > 0 && angka(f.total) > 0 && <p className="text-[13px] text-gray-500">Modal per barang {formatRp(hargaStok({ jumlah: angka(f.total), stokQty: qty }))}. Otomatis tercatat juga di Operasional.</p>}
          <button type="button" disabled={!bisa} onClick={simpan} className="h-12 rounded-xl bg-blue-600 text-white font-semibold disabled:opacity-40">{sibuk ? 'Menyimpan…' : 'Simpan'}</button>
        </div>
      )}
      {b && <BagianCacat b={b} bisaUbah={bisaUbah} />}
      {b && (
        <div className="mt-4">
          <p className="mb-1 text-[13px] text-gray-500">Dipakai di transaksi</p>
          {pemakaian.length === 0 ? <p className="text-sm text-gray-400">Belum pernah dipakai.</p> : (
            <ul className="divide-y divide-gray-100">
              {pemakaian.map(([id, p]) => (
                <li key={id} className="py-2 flex items-center justify-between gap-3 text-sm">
                  <span className="min-w-0"><span className="block truncate text-gray-900">{[p.nama, p.merk].filter(Boolean).join(' · ') || p.trx}</span><span className="block text-xs text-gray-400">{tgl(p.tanggal)}</span></span>
                  <span className="shrink-0 text-right tabular-nums text-gray-700">×{p.qty}<span className="block text-xs text-gray-400">{formatRp(p.nilai)}</span></span>
                </li>
              ))}
            </ul>
          )}
        </div>
      )}
    </Lembar>
    {pilihNama && <PilihUnit untuk="stok" onPilih={(x) => ubah({ nama: x.nama, barang: { sub: x.part, stokJenis: x.jenisUnit, stokUniversal: x.universal } })} onTutup={() => setPilihNama(false)} />}
    </>
  )
}

const NAMA_HASIL = { menunggu: 'Menunggu refund', uang: 'Refund', ganti: 'Batal refund', rugi: 'Hangus rugi' }
const kelasPil = (aktif) => `flex-1 h-9 rounded-full text-[13px] ${aktif ? 'bg-blue-600 text-white font-medium' : 'bg-gray-100 text-gray-600'}`

// Barang di rak yang di-refund atau hangus + riwayatnya. Hangus hanya oleh owner.
function BagianCacat({ b, bisaUbah }) {
  const [qty, setQty] = useState(1)
  const [sibuk, setSibuk] = useState(false)
  const sisa = b.stokQty ? sisaStok(b) : 0
  const n = Math.min(qty, sisa)
  const jalankan = async (aksi) => {
    setSibuk(true)
    try { await aksi() } catch (e) { alert('Gagal menyimpan: ' + e.message) }
    setSibuk(false)
  }
  const riwayat = Object.entries(b.stokRetur || {}).map(([rid, r]) => ({ rid, ...r })).sort((x, y) => (y.tanggal || '').localeCompare(x.tanggal || ''))
  if (!sisa && !riwayat.length) return null
  return (
    <div className="mt-4">
      <div className="h-9 flex items-center gap-1">
        <p className="flex-1 text-[13px] text-gray-500">Tidak jadi dipakai</p>
        {sisa > 1 && <>
          <button type="button" aria-label="Kurangi jumlah" disabled={n <= 1} onClick={() => setQty(n - 1)} className="w-9 h-9 rounded-full text-lg text-gray-500 disabled:opacity-30">−</button>
          <span className="w-5 text-center text-sm font-semibold tabular-nums text-gray-900">{n}</span>
          <button type="button" aria-label="Tambah jumlah" disabled={n >= sisa} onClick={() => setQty(n + 1)} className="w-9 h-9 rounded-full text-lg text-blue-600 disabled:opacity-30">+</button>
        </>}
      </div>
      {sisa > 0 && (
        <div className="mt-1 flex gap-2">
          <button type="button" disabled={sibuk} onClick={() => confirm(`${n} ${namaStok(b)} menunggu refund?`) && jalankan(() => tandaiCacat(b.id, n))}
            className="flex-1 h-10 rounded-xl bg-gray-100 text-sm font-medium text-gray-700 disabled:opacity-40">Refund</button>
          {bisaUbah && <button type="button" disabled={sibuk} onClick={() => confirm(`${n} ${namaStok(b)} hangus? Toko rugi ${formatRp(nilaiAmbil(b, n))}.`) && jalankan(() => hangusStok(b, n))}
            className="flex-1 h-10 rounded-xl bg-red-50 text-sm font-medium text-red-600 disabled:opacity-40">Hangus rugi</button>}
        </div>
      )}
      {riwayat.length > 0 && (
        <ul className="mt-1 divide-y divide-gray-100">
          {riwayat.map((r) => (
            <li key={r.rid} className="py-2 flex items-center justify-between gap-3 text-sm">
              <span className="min-w-0"><span className="block truncate text-gray-900">×{r.qty} {NAMA_HASIL[r.status]}{r.status === 'uang' && ` ${formatRp(r.kembali)}`}</span><span className="block truncate text-xs text-gray-400">{[tgl(r.tanggal), r.nama, r.merk].filter(Boolean).join(' · ')}</span></span>
              {bisaUbah && r.status !== 'menunggu' && <button type="button" disabled={sibuk} onClick={() => confirm('Buka lagi? Hasil yang tercatat dibatalkan.') && jalankan(() => bukaLagiRetur(b, r))} className="shrink-0 text-[13px] text-blue-600 disabled:opacity-40">Buka lagi</button>}
            </li>
          ))}
        </ul>
      )}
    </div>
  )
}

// Barang yang menunggu refund: owner mencatat uangnya, atau menyatakan hangus.
function LembarRefund({ b, r, bisaUbah, onTutup }) {
  const [nominal, setNominal] = useState(r.nilai)
  // Uangnya kembali ke yang membayar; stok lama dulu dibayar pusat.
  const [dari, setDari] = useState(b.stokAwal || b.tfPusat > 0 ? 'pusat' : 'toko')
  const [tanggal, setTanggal] = useState(tanggalWIB)
  const [sibuk, setSibuk] = useState(false)
  const salah = nominal > r.nilai ? `Paling banyak ${formatRp(r.nilai)}.` : ''
  const jalankan = async (aksi) => {
    setSibuk(true)
    try { await aksi(); onTutup() } catch (e) { setSibuk(false); alert('Gagal menyimpan: ' + e.message) }
  }
  return (
    <Lembar judul={`Refund ${namaStok(b)}`} onTutup={() => !sibuk && onTutup()}>
      <p className="-mt-2 mb-3 text-[13px] text-gray-500">×{r.qty} · {formatRp(r.nilai)} · sejak {tgl(r.tanggal)}{r.nama && ` · ${r.nama} ${r.merk || ''}`}</p>
      {!bisaUbah ? <p className="py-4 text-center text-sm text-gray-500">Menunggu refund.</p> : (
        <div className="flex flex-col gap-3">
          <Isian label="Uang kembali (Rp)"><input aria-label="Uang kembali (Rp)" inputMode="numeric" value={nominal ? nominal.toLocaleString('id-ID') : ''} placeholder="0" onChange={(e) => setNominal(angka(e.target.value))} className={kelasInput} /></Isian>
          <div role="radiogroup" aria-label="Masuk ke" className="flex flex-wrap gap-1.5">
            <span className="w-full text-[13px] text-gray-500">Masuk ke</span>
            {Object.entries(DIBAYAR).map(([k, label]) => <button key={k} type="button" role="radio" aria-checked={dari === k} onClick={() => setDari(k)} className={kelasPil(dari === k)}>{label}</button>)}
          </div>
          <Isian label="Tanggal"><input type="date" aria-label="Tanggal" value={tanggal} max={tanggalWIB()} onChange={(e) => setTanggal(e.target.value)} className={kelasInput} /></Isian>
          <p className={`h-5 text-[13px] ${salah ? 'text-red-600' : 'text-gray-500'}`}>{salah || (nominal > 0 && nominal < r.nilai && `Selisih ${formatRp(r.nilai - nominal)} jadi rugi.`)}</p>
          <button type="button" disabled={sibuk || !!salah || !(nominal > 0) || !tanggal} onClick={() => jalankan(() => catatRefund(b, r, { nominal, dari, tanggal }))} className="h-12 rounded-xl bg-blue-600 text-white font-semibold disabled:opacity-40">{sibuk ? 'Menyimpan…' : 'Simpan refund'}</button>
          <div className="flex gap-2">
            <button type="button" disabled={sibuk} onClick={() => confirm('Batal refund? Barangnya kembali ke stok.') && jalankan(() => batalRefund(b, r))} className="flex-1 h-10 rounded-xl bg-gray-100 text-sm font-medium text-gray-700 disabled:opacity-40">Batal refund</button>
            <button type="button" disabled={sibuk} onClick={() => confirm(`Tidak bisa refund? Toko rugi ${formatRp(r.nilai)}.`) && jalankan(() => hangusRefund(b, r))} className="flex-1 h-10 rounded-xl bg-red-50 text-sm font-medium text-red-600 disabled:opacity-40">Hangus rugi</button>
          </div>
        </div>
      )}
    </Lembar>
  )
}

export default function Stok() {
  const { user } = useAuth()
  const owner = user?.role === 'owner'
  const tokoSendiri = user?.role === 'toko' ? user.kodeToko : null
  const [stokAda, setStokAda] = useState(null)
  const [stokHabis, setStokHabis] = useState(null) // dibaca hanya saat bagian Habis dibuka
  const [server, setServer] = useState([]) // sewa server yang masih aktif
  const [gagal, setGagal] = useState(false)
  const [daftarToko, setDaftarToko] = useState([])
  const [pilihToko, setPilihToko] = useState('')
  const [cari, setCari] = useState('')
  const [bukaHabis, setBukaHabis] = useState(false)
  const [lembar, setLembar] = useState(null) // 'baru' | id
  const slotSubjudul = useSyncExternalStore(tanpaLangganan, ambilSlotSubjudul, () => null)
  const toko = tokoSendiri || pilihToko

  useEffect(() => {
    if (!user) return
    return onSnapshot(kueriStokAda(tokoSendiri), (s) => { setStokAda(s.docs.map((d) => ({ id: d.id, ...d.data() }))); setGagal(false) }, () => setGagal(true))
  }, [user, tokoSendiri])
  useEffect(() => {
    if (!user) return
    return onSnapshot(kueriServer(), (s) => setServer(s.docs.map((d) => ({ id: d.id, ...d.data() }))), () => {})
  }, [user])
  useEffect(() => {
    if (!owner) return
    getDocs(collection(db, 'toko')).then((s) => setDaftarToko([...new Set(s.docs.map((d) => d.data().kode).filter(Boolean))].sort((a, b) => b.localeCompare(a)))).catch(() => {})
    const buka = () => setLembar('baru')
    window.addEventListener('erp:stok-baru', buka)
    return () => window.removeEventListener('erp:stok-baru', buka)
  }, [owner])

  const alihHabis = () => {
    setBukaHabis(!bukaHabis)
    if (!bukaHabis) getDocs(kueriStok(tokoSendiri)).then((s) => setStokHabis(s.docs.map((d) => ({ id: d.id, ...d.data() })).filter((b) => !b.stokArsip && !b.returDari && (!b.sewaSampai || serverHangus(b))))).catch(() => setGagal(true))
  }
  // Yang dibaca langsung (stokAda) lebih baru daripada salinan daftar habis.
  const stok = stokAda && [...stokAda, ...(stokHabis || []).filter((b) => !stokAda.some((x) => x.id === b.id))]

  const q = cari.trim().toLowerCase()
  const punya = (stok || []).filter((b) => !b.sewaSampai && (!toko || b.kodeToko === toko))
  const isi = punya.filter((b) => !q || namaStok(b).toLowerCase().includes(q)).sort((a, b) => namaStok(a).localeCompare(namaStok(b), 'id'))
  const habis = isi.filter((b) => b.stokQty && sisaStok(b) === 0 && !returMenunggu(b).length)
  const retur = isi.flatMap((b) => returMenunggu(b).map((r) => ({ b, r })))
  // Hangus: barang yang dinyatakan hangus & sewa server yang habis tanpa dipakai.
  const hangus = !bukaHabis ? [] : [
    ...isi.flatMap((b) => Object.entries(b.stokRetur || {}).filter(([, r]) => r.status === 'rugi').map(([rid, r]) => ({ kunci: rid, b, nilai: r.nilai, tanggal: r.selesai || r.tanggal, qty: r.qty }))),
    ...(stokHabis || []).filter((b) => serverHangus(b) && (!toko || b.kodeToko === toko) && (!q || namaStok(b).toLowerCase().includes(q))).map((b) => ({ kunci: b.id, b, nilai: b.jumlah, tanggal: b.tanggal, server: true })),
  ].sort((x, y) => (y.tanggal || '').localeCompare(x.tanggal || ''))
  const ada = isi.filter((b) => !b.stokQty || sisaStok(b) > 0)
  const pilihRetur = lembar?.rid && retur.find((x) => x.b.id === lembar.id && x.r.rid === lembar.rid)
  const barang = lembar && lembar !== 'baru' && !lembar.rid ? (stok || []).find((b) => b.id === lembar) : null

  const baris = (b) => (
    <li key={b.id}>
      <button type="button" onClick={() => setLembar(b.id)} className="w-full px-3.5 py-2.5 flex items-center justify-between gap-3 text-left active:bg-gray-50 md:hover:bg-gray-50">
        <span className="min-w-0">
          <span className="block truncate text-sm text-gray-900">{namaStok(b)}</span>
          <span className="block truncate text-xs text-gray-400">
            {b.stokQty ? `${formatRp(hargaStok(b))}/barang` : formatRp(b.jumlah)}{!toko && ` · ${b.kodeToko}`}
            {b.stokCek && <span className="text-amber-700"> · {b.stokQty ? 'cek sisanya' : 'isi jumlahnya'}</span>}
          </span>
        </span>
        <span className="shrink-0 text-right tabular-nums">
          <span className="block text-sm font-semibold text-gray-900">{b.stokQty ? `Sisa ${sisaStok(b)}` : '?'}</span>
          {b.stokQty > 0 && <span className="block text-xs text-gray-400">dari {b.stokQty}</span>}
        </span>
      </button>
    </li>
  )
  const opsiToko = (kelas) => <>
    <option value="" className={kelas}>Semua Toko</option>
    {daftarToko.map((k) => <option key={k} value={k} className={kelas}>Toko {k}</option>)}
  </>

  return (
    <div className="px-3 py-3 md:p-8 md:max-w-3xl md:mx-auto">
      {owner && slotSubjudul && createPortal(
        <span className="md:hidden relative inline-flex items-center max-w-full">
          <select value={pilihToko} onChange={(e) => setPilihToko(e.target.value)} aria-label="Filter toko"
            className="subjudul-hp appearance-none [field-sizing:content] max-w-full bg-transparent pr-4 font-normal text-blue-100 outline-none truncate">{opsiToko('text-gray-800')}</select>
          <span aria-hidden="true" className="pointer-events-none absolute right-0 text-[9px] text-blue-100">▼</span>
        </span>, slotSubjudul)}
      <div className="hidden md:flex items-center gap-3 mb-5">
        <h1 className="flex-1 text-2xl font-bold text-gray-900">Stok Sparepart</h1>
        {owner && <select value={pilihToko} onChange={(e) => setPilihToko(e.target.value)} aria-label="Filter toko desktop" className="h-10 px-3 rounded-lg border border-gray-300 bg-white text-sm text-gray-900">{opsiToko()}</select>}
        {owner && <button type="button" onClick={() => setLembar('baru')} className="h-10 px-4 rounded-lg bg-blue-600 text-white text-sm font-medium">+ Belanja Stok</button>}
      </div>

      <div className="px-3.5 py-3 rounded-xl bg-white flex items-center justify-between text-sm">
        <span className="text-gray-500">Nilai stok</span>
        <span className="font-semibold tabular-nums text-gray-900">{stok ? formatRp(punya.reduce((s, b) => s + nilaiSisa(b), 0)) : '…'}</span>
      </div>
      {punya.length > 5 && (
        <input type="search" value={cari} onChange={(e) => setCari(e.target.value)} placeholder="Cari barang" aria-label="Cari barang"
          className="mt-2 w-full h-11 px-3.5 rounded-xl bg-white text-[15px] text-gray-900 outline-none" />
      )}
      {gagal ? <p className="py-10 text-center text-sm text-red-600">Stok gagal dimuat. Periksa koneksi lalu buka lagi.</p>
        : stok === null ? <p className="py-10 text-center text-sm text-gray-400">Memuat…</p>
          : (
            <>
              {server.some((b) => !toko || b.kodeToko === toko) && <>
                <p className="mt-3 mb-1 px-1 text-xs font-medium text-gray-500">Server aktif</p>
                <ul aria-label="Server aktif" className="bg-white rounded-xl overflow-hidden divide-y divide-gray-100">
                  {server.filter((b) => !toko || b.kodeToko === toko).map((b) => (
                    <li key={b.id} className="px-3.5 py-2.5 flex items-center justify-between gap-3">
                      <span className="min-w-0"><span className="block truncate text-sm text-gray-900">{namaStok(b)}</span><span className="block text-xs text-gray-400">sampai {jamSampai(b)}</span></span>
                      <span className="shrink-0 text-right text-sm font-semibold tabular-nums text-gray-900">{formatRp(b.jumlah)}<span className="block text-xs font-normal text-gray-400">{Object.keys(b.stokPakai || {}).length ? `${Object.keys(b.stokPakai).length} pekerjaan` : 'belum dipakai'}</span></span>
                    </li>
                  ))}
                </ul>
              </>}
              {retur.length > 0 && <>
                <p className="mt-3 mb-1 px-1 text-xs font-medium text-red-600">Menunggu refund · {retur.length}</p>
                <ul aria-label="Menunggu refund" className="bg-white rounded-xl overflow-hidden divide-y divide-gray-100">
                  {retur.map(({ b, r }) => (
                    <li key={r.rid}><button type="button" onClick={() => setLembar({ id: b.id, rid: r.rid })} className="w-full px-3.5 py-2.5 flex items-center justify-between gap-3 text-left active:bg-gray-50">
                      <span className="min-w-0"><span className="block truncate text-sm text-gray-900">{namaStok(b)}</span><span className="block truncate text-xs text-gray-400">{[`sejak ${tgl(r.tanggal)}`, r.nama, !toko && b.kodeToko].filter(Boolean).join(' · ')}</span></span>
                      <span className="shrink-0 text-right text-sm font-semibold tabular-nums text-gray-900">×{r.qty}<span className="block text-xs font-normal text-gray-400">{formatRp(r.nilai)}</span></span>
                    </button></li>
                  ))}
                </ul>
              </>}
              {ada.length === 0 && <p className="py-10 text-center text-sm text-gray-400">{q ? 'Barang tidak ditemukan.' : 'Belum ada stok.'}</p>}
              {ada.length > 0 && <ul aria-label="Stok tersedia" className="mt-3 bg-white rounded-xl overflow-hidden divide-y divide-gray-100">{ada.map(baris)}</ul>}
              {(
                <>
                  <button type="button" aria-expanded={bukaHabis} onClick={alihHabis} className="mt-3 mb-1 px-1 py-1 text-xs font-medium text-gray-500">Habis & hangus {bukaHabis ? '▴' : '▾'}</button>
                  {bukaHabis && habis.length + hangus.length === 0 && <p className="px-1 text-xs text-gray-400">{stokHabis ? 'Belum ada.' : 'Memuat…'}</p>}
                  {bukaHabis && habis.length > 0 && <ul aria-label="Stok habis" className="bg-white rounded-xl overflow-hidden divide-y divide-gray-100">{habis.map(baris)}</ul>}
                  {hangus.length > 0 && <>
                    <p className="mt-3 mb-1 px-1 flex justify-between text-xs font-medium text-red-600"><span>Hangus rugi</span><span className="tabular-nums">{formatRp(hangus.reduce((s, x) => s + x.nilai, 0))}</span></p>
                    <ul aria-label="Hangus rugi" className="bg-white rounded-xl overflow-hidden divide-y divide-gray-100">
                      {hangus.map((x) => (
                        <li key={x.kunci}><button type="button" disabled={x.server} onClick={() => setLembar(x.b.id)} className="w-full px-3.5 py-2.5 flex items-center justify-between gap-3 text-left">
                          <span className="min-w-0"><span className="block truncate text-sm text-gray-900">{namaStok(x.b)}{x.qty > 1 && ` ×${x.qty}`}</span><span className="block truncate text-xs text-gray-400">{[tgl(x.tanggal), x.server && 'sewa server tidak terpakai', !toko && x.b.kodeToko].filter(Boolean).join(' · ')}</span></span>
                          <span className="shrink-0 text-sm font-semibold tabular-nums text-gray-900">{formatRp(x.nilai)}</span>
                        </button></li>
                      ))}
                    </ul>
                  </>}
                </>
              )}
            </>
          )}
      {pilihRetur && <LembarRefund key={lembar.rid} b={pilihRetur.b} r={pilihRetur.r} bisaUbah={owner} onTutup={() => setLembar(null)} />}
      {(lembar === 'baru' || barang) && <LembarStok key={lembar} b={barang} toko={toko} daftarToko={daftarToko} bisaUbah={owner} onTutup={() => setLembar(null)} />}
    </div>
  )
}
