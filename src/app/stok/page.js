'use client'

// Stok sparepart: semua belanja operasional dengan akun 'Persediaan sparepart'
// (lihat lib/stok.js). Sisa berkurang otomatis saat dipilih di pekerjaan
// transaksi. Owner dan akun toko sama-sama bisa mengelola semuanya; akun toko
// hanya melihat tokonya sendiri (permintaan owner, 2 Jan 2027).
import { namaToko } from '@/lib/tim'
import { masihBuka, tokoBerlaku, tokoUntukIsi } from '@/lib/tokoAktif'
import { Fragment, useEffect, useState, useSyncExternalStore } from 'react'
import { createPortal } from 'react-dom'
import { db } from '@/lib/firebase'
import { useAuth } from '@/lib/auth'
import PilihUnit from '@/components/PilihUnit'
import PilihTokoSparepart from '@/components/PilihTokoSparepart'
import { collection, deleteField, doc, getDocs, onSnapshot, writeBatch } from 'firebase/firestore'
import { tulisBulanan } from '@/lib/operasionalBulanan'
import { DIBAYAR, MULAI_OPERASIONAL, isiDibayar, saldoPerToko, simpanBiaya } from '@/lib/operasional'
import { tanggalWIB } from '@/lib/tanggal'
import { BUCKET_BLM_DIAMBIL, KOLEKSI_REKAP, bacaEntriRekap, bukanFieldTransaksi } from '@/lib/rekapBulanan'
import { AKUN_STOK, BELUM_BERES, KATEGORI_STOK, ajukanRetur, hargaStok, hitungStokAda, kueriStok, kueriStokAda, namaStok, nilaiAmbil, nilaiKeluar, nilaiSisa, returMenunggu, sisaStok, totalPakai, totalRetur } from '@/lib/stok'
import { ALASAN_RETUR, VIA, batalRetur, bukaLagiRetur, terimaRetur, tolakRetur, ubahKeputusan, catatRefund, hangusRetur, hangusStok, tukarLain, tukarSama } from '@/lib/retur'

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
function LembarStok({ b, toko, daftarToko, saldo, bisaUbah, olehToko, onTutup }) {
  const [isian, setF] = useState(() => b
    ? { nama: b.stokNama || b.keterangan || '', beliDi: b.beliDi || '', qty: b.stokQty || '', sisa: b.stokQty ? sisaStok(b) : '' }
    : { nama: '', beliDi: '', qty: '', total: '', dibayar: bisaUbah && !olehToko ? 'pusat' : 'toko', tanggal: tanggalWIB(), toko: toko || '' })
  const f = !b && !isian.toko && daftarToko.length === 1 ? { ...isian, toko: daftarToko[0] } : isian
  const [sibuk, setSibuk] = useState(false)
  const ubah = (x) => setF((p) => ({ ...p, ...x }))
  const lama = !b && f.dibayar === 'lama' // stok lama didata ulang: tanpa uang keluar
  const [tersimpan, setTersimpan] = useState('')
  const [pilihNama, setPilihNama] = useState(false)
  const [pilihToko, setPilihToko] = useState(false)
  const terpakai = b ? totalPakai(b).qty + totalRetur(b).qty : 0
  const totalHarga = lama ? angka(f.total) * qtyDari(f) : angka(f.total)
  // Dibayar dari saldo di toko sparepart; kalau saldonya kurang, sisanya cash / pusat.
  const daftarSaldo = b ? [] : Object.entries(saldoPerToko(saldo?.[f.toko])).filter(([, n]) => n > 0)
  const saldoDipilih = f.dibayar?.startsWith('saldo:') ? daftarSaldo.find(([t]) => `saldo:${t}` === f.dibayar) : null
  const dariSaldo = saldoDipilih ? Math.min(saldoDipilih[1], totalHarga) : 0
  const kurangSaldo = saldoDipilih ? totalHarga - dariSaldo : 0
  // Dibayar dari saldo = pasti beli di toko itu. Stok lama boleh dikosongkan.
  const beliDi = saldoDipilih?.[0] || f.beliDi
  const qty = angka(f.qty)
  const keluar = b ? qty - terpakai - (f.sisa === '' ? qty - terpakai : angka(f.sisa)) : 0
  const salah = !b || !qty ? '' : qty < terpakai ? `Sudah dipakai / diretur ${terpakai}.` : keluar < 0 ? `Sisa paling banyak ${qty - terpakai}.` : ''
  const bisa = f.nama.trim() && qty > 0 && !salah && !sibuk && (b || (angka(f.total) > 0 && (lama || beliDi) && f.tanggal && (bisaUbah || f.tanggal >= `${MULAI_OPERASIONAL}-01`) && f.toko && (saldoDipilih || !f.dibayar.startsWith('saldo:'))))

  const simpan = async () => {
    if (!bisa) return
    setSibuk(true)
    try {
      if (b) {
        const isi = { stokNama: f.nama.trim(), beliDi: f.beliDi, ...f.barang, stokQty: qty, stokKeluar: keluar, stokAda: hitungStokAda({ ...b, stokQty: qty, stokKeluar: keluar }) }
        const tulis = writeBatch(db)
        tulis.update(doc(db, 'biayaOperasional', b.id), { ...isi, stokCek: deleteField() })
        tulisBulanan(tulis, [{ id: b.id, lama: b, baru: { ...b, ...isi, stokCek: undefined } }])
        await tulis.commit()
      }
      else {
        await simpanBiaya(null, {
          ...KATEGORI_STOK, kodeToko: f.toko, akun: AKUN_STOK, jumlah: totalHarga, keterangan: f.nama.trim(), tanggal: f.tanggal,
          stokNama: f.nama.trim(), beliDi, ...f.barang, stokQty: qty, ...(saldoDipilih ? { ...isiDibayar(f.kurang || 'pusat', kurangSaldo), saldo: dariSaldo, saldoToko: saldoDipilih[0] } : isiDibayar(f.dibayar, totalHarga)), ...(lama ? { stokAwal: true, nonTunai: true } : {}), ...(olehToko ? { olehToko: true } : {}),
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
      {b && <p className="-mt-2 mb-3 text-[13px] text-gray-500">{b.stokAwal ? 'Didata' : 'Dibeli'} {tgl(b.tanggal)} · {formatRp(b.jumlah)} · {namaToko(b.kodeToko)}{!bisaUbah && b.beliDi && ` · ${b.beliDi}`}</p>}
      {/* Akun toko: hanya mencatat belanja baru dari Cash O&S. */}
      {(bisaUbah || !b) && (
        <div className="flex flex-col gap-3">
          {b?.stokCek && <p className="px-3 py-2 rounded-lg bg-amber-50 text-[13px] text-amber-800">Cocokkan dengan barang aslinya, lalu simpan.</p>}
          {!b && daftarToko.length > 1 && (
            <div role="radiogroup" aria-label="Toko" className="flex gap-1.5">
              {daftarToko.map((k) => (
                <button key={k} type="button" role="radio" aria-checked={f.toko === k} onClick={() => ubah({ toko: k })}
                  className={`flex-1 h-10 rounded-xl text-sm ${f.toko === k ? 'bg-blue-600 text-white font-medium' : 'bg-gray-100 text-gray-600'}`}>{namaToko(k)}</button>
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
          {!b && !bisaUbah && <p className="-mt-1 text-[13px] text-gray-500">Dibayar dari Cash O&S.</p>}
          {!b && bisaUbah && (
            <div role="radiogroup" aria-label="Dibayar dari" className="flex flex-wrap gap-1.5">
              <span className="w-full text-[13px] text-gray-500">Dibayar dari</span>
              {[...Object.entries(DIBAYAR), ['lama', 'Stok lama'], ...daftarSaldo.map(([t, n]) => [`saldo:${t}`, `Saldo ${t} (${n.toLocaleString('id-ID')})`])].map(([k, label]) => (
                <button key={k} type="button" role="radio" aria-checked={f.dibayar === k} onClick={() => ubah({ dibayar: k })}
                  className={`flex-auto h-9 px-3 rounded-full text-[13px] ${f.dibayar === k ? 'bg-blue-600 text-white font-medium' : 'bg-gray-100 text-gray-600'}`}>{label}</button>
              ))}
            </div>
          )}
          {kurangSaldo > 0 && (
            <div role="radiogroup" aria-label="Kurangnya dibayar" className="flex gap-1.5 items-center">
              <span className="flex-1 text-[13px] text-gray-500">Kurang {formatRp(kurangSaldo)}, dibayar</span>
              {Object.entries(DIBAYAR).map(([k, label]) => <button key={k} type="button" role="radio" aria-checked={(f.kurang || 'pusat') === k} onClick={() => ubah({ kurang: k })} className={`h-9 px-3 rounded-full text-[13px] ${(f.kurang || 'pusat') === k ? 'bg-blue-600 text-white font-medium' : 'bg-gray-100 text-gray-600'}`}>{label}</button>)}
            </div>
          )}
          {lama && <p className="-mt-1 text-[13px] text-gray-500">Barang yang sudah ada di toko. Kas tidak berkurang.</p>}
          <div className={!b && !lama ? 'grid grid-cols-2 gap-3' : ''}>
            <div className="min-w-0">
              <span className="block mb-1 text-[13px] text-gray-500">Beli di{(b || lama) && ' (opsional)'}</span>
              <button type="button" aria-label="Beli di" disabled={!!saldoDipilih} onClick={() => setPilihToko(true)} className={`${kelasInput} flex items-center gap-1 text-left`}>
                <span className={`flex-1 min-w-0 truncate ${beliDi ? '' : 'text-gray-400'}`}>{beliDi || 'Pilih'}</span><span aria-hidden="true" className="text-gray-400">›</span>
              </button>
            </div>
            {!b && !lama && <Isian label="Tanggal"><input type="date" aria-label="Tanggal" value={f.tanggal} min={bisaUbah ? undefined : `${MULAI_OPERASIONAL}-01`} max={tanggalWIB()} onChange={(e) => ubah({ tanggal: e.target.value })} className={kelasInput} /></Isian>}
          </div>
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
    {pilihToko && <PilihTokoSparepart judul="Beli di mana?" onPilih={(x) => ubah({ beliDi: x })} onTutup={() => setPilihToko(false)} />}
    </>
  )
}

const NAMA_HASIL = { diajukan: 'Menunggu keputusan O&S', ditolak: 'Ditolak O&S', menunggu: 'Menunggu hasil retur', uang: 'Refund', ganti: 'Ditukar barang sama', tukar: 'Ditukar', rugi: 'Hangus rugi' }
const kelasPil = (aktif) => `flex-1 min-w-0 h-9 rounded-full text-[13px] ${aktif ? 'bg-blue-600 text-white font-medium' : 'bg-gray-100 text-gray-600'}`

// Barang di rak yang diretur atau hangus + riwayatnya. Hangus hanya oleh owner.
function BagianCacat({ b, bisaUbah }) {
  const [qty, setQty] = useState(1)
  const [pilihAlasan, setPilihAlasan] = useState(false)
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
        <p className="flex-1 text-[13px] text-gray-500">{pilihAlasan ? 'Kenapa diretur?' : 'Tidak jadi dipakai'}</p>
        {sisa > 1 && <>
          <button type="button" aria-label="Kurangi jumlah" disabled={n <= 1} onClick={() => setQty(n - 1)} className="w-9 h-9 rounded-full text-lg text-gray-500 disabled:opacity-30">−</button>
          <span className="w-5 text-center text-sm font-semibold tabular-nums text-gray-900">{n}</span>
          <button type="button" aria-label="Tambah jumlah" disabled={n >= sisa} onClick={() => setQty(n + 1)} className="w-9 h-9 rounded-full text-lg text-blue-600 disabled:opacity-30">+</button>
        </>}
      </div>
      {sisa > 0 && (pilihAlasan ? (
        <div role="group" aria-label="Alasan retur" className="mt-1 flex gap-2">
          {Object.entries(ALASAN_RETUR).map(([k, label]) => (
            <button key={k} type="button" disabled={sibuk} onClick={() => jalankan(async () => { await ajukanRetur(b.id, n, k); setPilihAlasan(false) })}
              className="flex-1 h-10 rounded-xl bg-blue-50 text-sm font-medium text-blue-700 disabled:opacity-40">{label}</button>
          ))}
          <button type="button" aria-label="Tidak jadi retur" onClick={() => setPilihAlasan(false)} className="w-10 h-10 rounded-xl bg-gray-100 text-gray-500">✕</button>
        </div>
      ) : (
        <div className="mt-1 flex gap-2">
          <button type="button" disabled={sibuk} onClick={() => setPilihAlasan(true)}
            className="flex-1 h-10 rounded-xl bg-gray-100 text-sm font-medium text-gray-700 disabled:opacity-40">Retur</button>
          {bisaUbah && <button type="button" disabled={sibuk} onClick={() => confirm(`${n} ${namaStok(b)} hangus? Toko rugi ${formatRp(nilaiAmbil(b, n))}.`) && jalankan(() => hangusStok(b, n))}
            className="flex-1 h-10 rounded-xl bg-red-50 text-sm font-medium text-red-600 disabled:opacity-40">Hangus rugi</button>}
        </div>
      ))}
      {riwayat.length > 0 && (
        <ul className="mt-1 divide-y divide-gray-100">
          {riwayat.map((r) => (
            <li key={r.rid} className="py-2 flex items-center justify-between gap-3 text-sm">
              <span className="min-w-0"><span className="block truncate text-gray-900">×{r.qty} {NAMA_HASIL[r.status]}{r.status === 'uang' && ` ${formatRp(r.kembali)} (${r.via === 'saldo' ? `saldo ${r.saldoToko}` : VIA[r.via]})`}{r.status === 'tukar' && ` ${r.namaBaru}`}</span><span className="block truncate text-xs text-gray-400">{[tgl(r.tanggal), ALASAN_RETUR[r.alasan], r.nama, r.merk].filter(Boolean).join(' · ')}</span></span>
              {bisaUbah && !BELUM_BERES.includes(r.status) && <button type="button" disabled={sibuk} onClick={() => confirm('Buka lagi? Hasil yang tercatat dibatalkan.') && jalankan(() => bukaLagiRetur(b, r))} className="shrink-0 text-[13px] text-blue-600 disabled:opacity-40">Buka lagi</button>}
            </li>
          ))}
        </ul>
      )}
    </div>
  )
}

const HASIL = { refund: 'Refund', tukar: 'Tukar barang', hangus: 'Hangus rugi' }
// O&S berlaku seperti toko sparepart: menerima atau menolak barang cacat dari teknisi.
function LembarKeputusan({ b, r, onTutup }) {
  const [sibuk, setSibuk] = useState(false)
  const jalankan = async (aksi) => {
    setSibuk(true)
    try { await aksi(); onTutup() } catch (e) { setSibuk(false); alert('Gagal menyimpan: ' + e.message) }
  }
  const teknisi = r.kerja?.teknisi || 'teknisinya'
  return (
    <Lembar judul="Terima retur ini?" onTutup={() => !sibuk && onTutup()}>
      <p className="-mt-2 text-[15px] font-semibold text-gray-900 break-words">{namaStok(b)} ×{r.qty}</p>
      <p className="mt-0.5 text-[13px] text-gray-500">{[formatRp(r.nilai), [r.nama, r.merk].filter(Boolean).join(' '), teknisi, tgl(r.tanggal)].filter(Boolean).join(' · ')}</p>
      <ul className="mt-4 flex flex-col gap-2 text-[13px] leading-relaxed text-gray-600">
        <li><b className="text-gray-900">Terima:</b> margin {teknisi} aman, barangnya jadi tanggungan O&S untuk diretur ke toko sparepart.</li>
        <li><b className="text-gray-900">Tolak:</b> {formatRp(r.nilai)} jadi biaya pekerjaan, mengurangi margin dan poin {teknisi}.</li>
      </ul>
      <div className="mt-5 flex gap-2">
        <button type="button" disabled={sibuk} onClick={() => jalankan(() => tolakRetur(b, r))} className="flex-1 h-12 rounded-xl bg-red-50 font-semibold text-red-600 disabled:opacity-40">Tolak</button>
        <button type="button" disabled={sibuk} onClick={() => jalankan(() => terimaRetur(b, r))} className="flex-1 h-12 rounded-xl bg-blue-600 font-semibold text-white disabled:opacity-40">Terima</button>
      </div>
      {!r.klaim && <button type="button" disabled={sibuk} onClick={() => confirm('Tidak jadi diretur? Barangnya kembali ke stok.') && jalankan(() => batalRetur(b, r))} className="mt-2 w-full h-9 text-sm text-gray-500 disabled:opacity-40">Batal retur</button>}
    </Lembar>
  )
}

// Mencatat hasil retur. Akun toko hanya refund cash penuh & tukar barang yang sama.
function LembarRetur({ b, r, bisaUbah, olehToko, onTutup }) {
  const [hasil, setHasil] = useState('refund')
  const [nominal, setNominal] = useState(r.nilai)
  const [via, setVia] = useState(!bisaUbah || b.cash > 0 ? 'toko' : 'pusat')
  const [saldoToko, setSaldoToko] = useState(b.beliDi || '')
  const [sama, setSama] = useState(true)
  const [barang, setBarang] = useState(null)
  const [harga, setHarga] = useState(0)
  const [tanggal, setTanggal] = useState(tanggalWIB)
  const [pilih, setPilih] = useState('') // 'barang' | 'saldo'
  const [sibuk, setSibuk] = useState(false)
  const selisih = harga - r.nilai
  const refund = hasil === 'refund'
  const lain = hasil === 'tukar' && !sama
  const perluVia = refund || (lain && harga > 0 && selisih !== 0)
  // Sisa yang tidak kembali hanya untuk barang pengganti yang lebih murah.
  const jalur = lain && selisih > 0 ? { toko: 'Cash O&S', pusat: 'Pusat' } : { ...(lain ? { toko: 'Cash O&S', pusat: 'Pusat', saldo: 'Nyaldo', hilang: 'Rugi' } : bisaUbah ? VIA : { toko: VIA.toko }) }
  const viaIni = jalur[via] ? via : 'pusat'
  const salah = refund && nominal > r.nilai ? `Paling banyak ${formatRp(r.nilai)}.` : ''
  const bisa = !sibuk && !salah && tanggal && (refund ? nominal > 0 : !lain || (barang && harga > 0)) && (!perluVia || viaIni !== 'saldo' || saldoToko)
  const jalankan = async (aksi) => {
    setSibuk(true)
    try { await aksi(); onTutup() } catch (e) { setSibuk(false); alert('Gagal menyimpan: ' + e.message) }
  }
  const simpan = () => {
    if (hasil === 'hangus') { if (confirm(`Toko rugi ${formatRp(r.nilai)}. Lanjut?`)) jalankan(() => hangusRetur(b, r)); return }
    if (refund) jalankan(() => catatRefund(b, r, { nominal, via: viaIni, saldoToko, tanggal, olehToko }))
    else if (sama) jalankan(() => tukarSama(b, r))
    else jalankan(() => tukarLain(b, r, { barang, harga, via: viaIni, saldoToko, tanggal }))
  }
  const isiTanggal = <Isian label="Tanggal"><input type="date" aria-label="Tanggal" value={tanggal} max={tanggalWIB()} onChange={(e) => setTanggal(e.target.value)} className={kelasInput} /></Isian>
  const baris = (label, isi, onClick) => (
    <div>
      <span className="block mb-1 text-[13px] text-gray-500">{label}</span>
      <button type="button" aria-label={label} onClick={onClick} className={`${kelasInput} h-auto! min-h-11 py-2 flex items-center gap-2 text-left`}>
        <span className={`flex-1 min-w-0 break-words ${isi ? '' : 'text-gray-400'}`}>{isi || 'Pilih'}</span><span aria-hidden="true" className="text-gray-400">›</span>
      </button>
    </div>
  )
  const tanggalDanToko = perluVia && viaIni === 'saldo' ? <div className="grid grid-cols-2 gap-3">{baris('Toko sparepart', saldoToko, () => setPilih('saldo'))}{isiTanggal}</div> : isiTanggal
  const pilihVia = (label) => (
    <div role="radiogroup" aria-label={label} className="flex flex-wrap gap-1.5">
      <span className="w-full text-[13px] text-gray-500">{label}</span>
      {Object.entries(jalur).map(([k, nama]) => <button key={k} type="button" role="radio" aria-checked={viaIni === k} onClick={() => setVia(k)} className={`flex-auto px-3 ${kelasPil(viaIni === k)}`}>{nama}</button>)}
    </div>
  )
  return (
    <>
    <Lembar judul={`Retur ${namaStok(b)}`} onTutup={() => !sibuk && onTutup()}>
      <p className="-mt-2 mb-3 text-[13px] text-gray-500">{[b.beliDi, `×${r.qty}`, formatRp(r.nilai), ALASAN_RETUR[r.alasan], `sejak ${tgl(r.tanggal)}`, [r.nama, r.merk].filter(Boolean).join(' ')].filter(Boolean).join(' · ')}</p>
      <div className="flex flex-col gap-3">
        <div role="radiogroup" aria-label="Hasil retur" className="flex gap-1.5">
          {Object.entries(HASIL).filter(([k]) => bisaUbah || k !== 'hangus').map(([k, label]) => <button key={k} type="button" role="radio" aria-checked={hasil === k} onClick={() => setHasil(k)} className={kelasPil(hasil === k)}>{label}</button>)}
        </div>
        <div className="min-h-[24rem] flex flex-col gap-3">
          {refund && <>
            {bisaUbah ? <Isian label="Uang kembali (Rp)"><input aria-label="Uang kembali (Rp)" inputMode="numeric" value={nominal ? nominal.toLocaleString('id-ID') : ''} placeholder="0" onChange={(e) => setNominal(angka(e.target.value))} className={kelasInput} /></Isian>
              : <p className="text-[15px] text-gray-900">Uang cash {formatRp(r.nilai)} masuk ke kas O&S.</p>}
            {bisaUbah && pilihVia('Kembali lewat')}
            {bisaUbah && <p className="-mt-1 text-[13px] text-gray-500">{{ toko: 'Masuk ke Cash O&S.', pusat: 'Masuk ke Pusat.', saldo: 'Uang pusat yang dititipkan di toko sparepart.' }[viaIni]}</p>}
            {tanggalDanToko}
            {salah ? <p className="text-[13px] text-red-600">{salah}</p> : bisaUbah ? nominal > 0 && nominal < r.nilai && <p className="text-[13px] text-gray-500">Selisih {formatRp(r.nilai - nominal)} jadi rugi.</p>
              : <p className="text-[13px] text-gray-500">Kalau lewat TF, nyaldo, atau uangnya tidak penuh, biar owner yang mencatat.</p>}
          </>}
          {hasil === 'tukar' && <>
            {bisaUbah && <div role="radiogroup" aria-label="Barang pengganti" className="flex gap-1.5">
              {[[true, 'Barang & harga sama'], [false, 'Barang / harga beda']].map(([k, label]) => <button key={label} type="button" role="radio" aria-checked={sama === k} onClick={() => setSama(k)} className={kelasPil(sama === k)}>{label}</button>)}
            </div>}
            {sama ? <p className="text-[13px] text-gray-500">Barang kembali ke stok, uang tidak berubah.{!bisaUbah && ' Kalau barang atau harganya beda, biar owner yang mencatat.'}</p> : <>
              {baris('Diganti dengan', barang?.stokNama, () => setPilih('barang'))}
              <Isian label={r.qty > 1 ? `Total harga ${r.qty} barang (Rp)` : 'Harganya (Rp)'}><input aria-label="Harga barang pengganti" inputMode="numeric" value={harga ? harga.toLocaleString('id-ID') : ''} placeholder="0" onChange={(e) => setHarga(angka(e.target.value))} className={kelasInput} /></Isian>
              {harga > 0 && (selisih === 0 ? <p className="text-[13px] text-gray-500">Harganya sama, uang tidak berubah.</p> : pilihVia(selisih > 0 ? `Kurang ${formatRp(selisih)}, dibayar` : `Sisa ${formatRp(-selisih)}, masuk ke`))}
              {tanggalDanToko}
            </>}
          </>}
          {hasil === 'hangus' && <p className="text-[13px] text-gray-500">Returnya ditolak dan barangnya tidak bisa dipakai. {formatRp(r.nilai)} jadi rugi toko, kas tidak berkurang lagi.</p>}
        </div>
        <button type="button" disabled={!bisa} onClick={simpan} className={`h-12 rounded-xl text-white font-semibold disabled:opacity-40 ${hasil === 'hangus' ? 'bg-red-600' : 'bg-blue-600'}`}>{sibuk ? 'Menyimpan…' : 'Simpan'}</button>
        {r.kerja ? <button type="button" disabled={sibuk} onClick={() => jalankan(() => ubahKeputusan(b, r))} className="-mt-1 h-9 text-sm text-gray-500 disabled:opacity-40">Ubah keputusan O&S</button>
          : <button type="button" disabled={sibuk} onClick={() => confirm('Tidak jadi diretur? Barangnya kembali ke stok.') && jalankan(() => batalRetur(b, r))} className="-mt-1 h-9 text-sm text-gray-500 disabled:opacity-40">Batal retur</button>}
      </div>
    </Lembar>
    {pilih === 'barang' && <PilihUnit untuk="stok" onPilih={(x) => setBarang({ stokNama: x.nama, sub: x.part, stokJenis: x.jenisUnit, stokUniversal: x.universal })} onTutup={() => setPilih('')} />}
    {pilih === 'saldo' && <PilihTokoSparepart onPilih={setSaldoToko} onTutup={() => setPilih('')} />}
    </>
  )
}

// Riwayat saldo di satu toko sparepart.
function LembarSaldo({ kode, nama, d, onTutup }) {
  const isi = Object.entries(d?.catatan || {}).filter(([, x]) => x.toko === nama).sort((x, y) => (y[1].tanggal || '').localeCompare(x[1].tanggal || '') || (y[1].dicatat || '').localeCompare(x[1].dicatat || ''))
  return (
    <Lembar judul={`Saldo ${nama}`} onTutup={onTutup}>
      <p className="-mt-2 mb-2 text-[13px] text-gray-500">{namaToko(kode)} · {formatRp(saldoPerToko(d)[nama])}</p>
      <ul className="divide-y divide-gray-100">
        {isi.map(([id, x]) => (
          <li key={id} className="py-2 flex items-center justify-between gap-3 text-sm">
            <span className="min-w-0"><span className="block truncate text-gray-900">{x.ket}</span><span className="block text-xs text-gray-400">{tgl(x.tanggal)}</span></span>
            <span className={`shrink-0 tabular-nums ${x.nominal < 0 ? 'text-gray-700' : 'text-green-700'}`}>{x.nominal < 0 ? '-' : '+'}{formatRp(Math.abs(x.nominal))}</span>
          </li>
        ))}
      </ul>
    </Lembar>
  )
}

export default function Stok() {
  const { user } = useAuth()
  const owner = user?.role === 'owner'
  const tokoSendiri = user?.role === 'toko' ? user.kodeToko : null
  const kelola = owner || !!tokoSendiri
  const [stokAda, setStokAda] = useState(null)
  const [stokHabis, setStokHabis] = useState(null) // dibaca hanya saat bagian Habis dibuka
  const [gagal, setGagal] = useState(false)
  const [daftarToko, setDaftarToko] = useState([])
  const [pilihToko, setPilihToko] = useState('')
  const [cari, setCari] = useState('')
  const [bukaHabis, setBukaHabis] = useState(false)
  const [saldo, setSaldo] = useState({}) // { kodeToko: dokumen saldoSparepart }
  const [lembar, setLembar] = useState(null) // 'baru' | id
  const [tempo, setTempo] = useState({}) // { kodeToko: modal stok unit yang belum diambil }
  const slotSubjudul = useSyncExternalStore(tanpaLangganan, ambilSlotSubjudul, () => null)
  const tokoBuka = tokoUntukIsi(daftarToko) // stok hanya ada di toko yang buka
  const toko = tokoSendiri || tokoBerlaku(pilihToko, tokoBuka, '')

  useEffect(() => {
    if (!user) return
    return onSnapshot(kueriStokAda(tokoSendiri), (s) => { setStokAda(s.docs.map((d) => ({ id: d.id, ...d.data() }))); setGagal(false) }, () => setGagal(true))
  }, [user, tokoSendiri])
  useEffect(() => {
    if (!kelola) return
    if (owner) getDocs(collection(db, 'toko')).then((s) => setDaftarToko([...new Set(s.docs.map((d) => d.data().kode).filter(Boolean))].sort((a, b) => b.localeCompare(a)))).catch(() => {})
    const lepas = onSnapshot(collection(db, 'saldoSparepart'), (s) => setSaldo(Object.fromEntries(s.docs.map((d) => [d.id, d.data()]))), () => {})
    return lepas
  }, [owner, kelola])
  useEffect(() => {
    const buka = () => setLembar('baru')
    window.addEventListener('erp:stok-baru', buka)
    return () => window.removeEventListener('erp:stok-baru', buka)
  }, [])

  // O&S = toko sparepart dengan bayar tempo (permintaan owner, 2 Jan 2027): teknisi
  // ambil barang dulu, dibayar dari uang pelanggan saat unitnya diambil. Uangnya
  // kembali ke pusat lewat setoran, jadi tidak ada pindah kas yang dicatat di sini.
  const kodeTempo = (toko ? [toko] : tokoBuka).join()
  useEffect(() => {
    if (!user || !kodeTempo) return
    const lepas = kodeTempo.split(',').map((k) => onSnapshot(doc(db, KOLEKSI_REKAP.modalStok, `${k}_${BUCKET_BLM_DIAMBIL}`),
      (s) => setTempo((x) => ({ ...x, [k]: s.exists() ? s.data() : {} })), () => {}))
    return () => lepas.forEach((u) => u())
  }, [user, kodeTempo])
  const ditempo = kodeTempo.split(',').flatMap((k) => Object.entries(tempo[k] || {})).filter(([k, v]) => !bukanFieldTransaksi(k) && bacaEntriRekap(v).nominal > 0).map(([, v]) => bacaEntriRekap(v).nominal)

  const alihHabis = () => {
    setBukaHabis(!bukaHabis)
    if (!bukaHabis) getDocs(kueriStok(tokoSendiri)).then((s) => setStokHabis(s.docs.map((d) => ({ id: d.id, ...d.data() })).filter((b) => !b.stokArsip && !b.returDari))).catch(() => setGagal(true))
  }
  // Yang dibaca langsung (stokAda) lebih baru daripada salinan daftar habis.
  const stok = stokAda && [...stokAda, ...(stokHabis || []).filter((b) => !stokAda.some((x) => x.id === b.id))]

  const q = cari.trim().toLowerCase()
  const punya = (stok || []).filter((b) => (!toko || b.kodeToko === toko))
  const isi = punya.filter((b) => !q || namaStok(b).toLowerCase().includes(q)).sort((a, b) => namaStok(a).localeCompare(namaStok(b), 'id'))
  // Habis = terpakai; yang keluarnya hanya karena retur / hangus punya bagian sendiri.
  const habis = isi.filter((b) => b.stokQty && sisaStok(b) === 0 && !returMenunggu(b).length && (totalPakai(b).qty > 0 || b.stokKeluar > 0))
  const diretur = !bukaHabis ? [] : isi.flatMap((b) => Object.entries(b.stokRetur || {}).filter(([, r]) => ['uang', 'tukar', 'ditolak'].includes(r.status)).map(([rid, r]) => ({ b, rid, ...r })))
    .sort((x, y) => (y.selesai || '').localeCompare(x.selesai || ''))
  const retur = isi.flatMap((b) => returMenunggu(b).map((r) => ({ b, r })))
  const hangus = !bukaHabis ? [] : [
    ...isi.flatMap((b) => Object.entries(b.stokRetur || {}).filter(([, r]) => r.status === 'rugi').map(([rid, r]) => ({ kunci: rid, b, nilai: r.nilai, tanggal: r.selesai || r.tanggal, qty: r.qty }))),
  ].sort((x, y) => (y.tanggal || '').localeCompare(x.tanggal || ''))
  const ada = isi.filter((b) => !b.stokQty || sisaStok(b) > 0)
  const daftarSaldo = Object.entries(saldo).filter(([k]) => !toko || k === toko).flatMap(([k, d]) => Object.entries(saldoPerToko(d)).filter(([, n]) => n > 0).map(([nama, n]) => ({ kode: k, nama, n })))
  const pilihRetur = lembar?.rid && retur.find((x) => x.b.id === lembar.id && x.r.rid === lembar.rid)
  const barang = lembar && lembar !== 'baru' && !lembar.rid && !lembar.saldo ? (stok || []).find((b) => b.id === lembar) : null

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
    {tokoBuka.map((k) => <option key={k} value={k} className={kelas}>{namaToko(k)}</option>)}
  </>

  return (
    <div className="px-3 py-3 md:p-8 md:max-w-3xl md:mx-auto">
      {owner && slotSubjudul && tokoBuka.length > 1 && createPortal(
        <span className="md:hidden relative inline-flex items-center max-w-full">
          <select value={pilihToko} onChange={(e) => setPilihToko(e.target.value)} aria-label="Filter toko"
            className="subjudul-hp appearance-none [field-sizing:content] max-w-full bg-transparent pr-4 font-normal text-blue-100 outline-none truncate">{opsiToko('text-gray-800')}</select>
          <span aria-hidden="true" className="pointer-events-none absolute right-0 text-[9px] text-blue-100">▼</span>
        </span>, slotSubjudul)}
      <div className="hidden md:flex items-center gap-3 mb-5">
        <h1 className="flex-1 text-2xl font-bold text-gray-900">Stok Sparepart</h1>
        {owner && <select value={pilihToko} onChange={(e) => setPilihToko(e.target.value)} aria-label="Filter toko desktop" className="h-10 px-3 rounded-lg border border-gray-300 bg-white text-sm text-gray-900">{opsiToko()}</select>}
        {kelola && <button type="button" onClick={() => setLembar('baru')} className="h-10 px-4 rounded-lg bg-blue-600 text-white text-sm font-medium">+ Belanja Stok</button>}
      </div>

      <div className="px-3.5 py-3 rounded-xl bg-white flex items-center justify-between text-sm">
        <span className="text-gray-500">Nilai stok</span>
        <span className="font-semibold tabular-nums text-gray-900">{stok ? formatRp(punya.reduce((s, b) => s + nilaiSisa(b), 0)) : '…'}</span>
      </div>
      {ditempo.length > 0 && (
        <div data-tempo className="mt-2 px-3.5 py-2.5 rounded-xl bg-white flex items-center justify-between gap-3 text-sm">
          <span className="min-w-0 text-gray-500">Belum dibayar<span className="block text-xs text-gray-400">{ditempo.length} unit belum diambil pelanggan</span></span>
          <span className="shrink-0 font-semibold tabular-nums text-gray-900">{formatRp(ditempo.reduce((s, n) => s + n, 0))}</span>
        </div>
      )}
      {punya.length > 5 && (
        <input type="search" value={cari} onChange={(e) => setCari(e.target.value)} placeholder="Cari barang" aria-label="Cari barang"
          className="mt-2 w-full h-11 px-3.5 rounded-xl bg-white text-[15px] text-gray-900 outline-none" />
      )}
      {gagal ? <p className="py-10 text-center text-sm text-red-600">Stok gagal dimuat. Periksa koneksi lalu buka lagi.</p>
        : stok === null ? <p className="py-10 text-center text-sm text-gray-400">Memuat…</p>
          : (
            <>
              {[['Perlu keputusan O&S', retur.filter((x) => x.r.status === 'diajukan')], ['Menunggu retur', retur.filter((x) => x.r.status === 'menunggu')]].map(([judul, daftar]) => daftar.length > 0 && <Fragment key={judul}>
                <p className="mt-3 mb-1 px-1 text-xs font-medium text-red-600">{judul} · {daftar.length}</p>
                <ul aria-label={judul} className="bg-white rounded-xl overflow-hidden divide-y divide-gray-100">
                  {daftar.map(({ b, r }) => (
                    <li key={r.rid}><button type="button" onClick={() => setLembar({ id: b.id, rid: r.rid })} className="w-full px-3.5 py-2.5 flex items-center justify-between gap-3 text-left active:bg-gray-50">
                      <span className="min-w-0"><span className="block truncate text-sm text-gray-900">{namaStok(b)}</span><span className="block truncate text-xs text-gray-400">{[b.beliDi, ALASAN_RETUR[r.alasan], tgl(r.tanggal), r.nama, !toko && b.kodeToko].filter(Boolean).join(' · ')}</span></span>
                      <span className="shrink-0 text-right text-sm font-semibold tabular-nums text-gray-900">×{r.qty}<span className="block text-xs font-normal text-gray-400">{formatRp(r.nilai)}</span></span>
                    </button></li>
                  ))}
                </ul>
              </Fragment>)}
              {daftarSaldo.length > 0 && <>
                <p className="mt-3 mb-1 px-1 text-xs font-medium text-gray-500">Saldo di toko sparepart</p>
                <ul aria-label="Saldo di toko sparepart" className="bg-white rounded-xl overflow-hidden divide-y divide-gray-100">
                  {daftarSaldo.map((x) => (
                    <li key={x.kode + x.nama}><button type="button" onClick={() => setLembar({ saldo: x.nama, kode: x.kode })} className="w-full px-3.5 py-2.5 flex items-center justify-between gap-3 text-left text-sm active:bg-gray-50">
                      <span className="min-w-0 truncate text-gray-900">{x.nama}{!toko && <span className="text-gray-400"> · {x.kode}</span>}</span><span className="shrink-0 font-semibold tabular-nums text-gray-900">{formatRp(x.n)}</span>
                    </button></li>
                  ))}
                </ul>
              </>}
              {ada.length === 0 && <p className="py-10 text-center text-sm text-gray-400">{q ? 'Barang tidak ditemukan.' : 'Belum ada stok.'}</p>}
              {ada.length > 0 && <ul aria-label="Stok tersedia" className="mt-3 bg-white rounded-xl overflow-hidden divide-y divide-gray-100">{ada.map(baris)}</ul>}
              {(
                <>
                  <button type="button" aria-expanded={bukaHabis} onClick={alihHabis} className="mt-3 mb-1 px-1 py-1 text-xs font-medium text-gray-500">Riwayat {bukaHabis ? '▴' : '▾'}</button>
                  {bukaHabis && habis.length + diretur.length + hangus.length === 0 && <p className="px-1 text-xs text-gray-400">{stokHabis ? 'Belum ada.' : 'Memuat…'}</p>}
                  {bukaHabis && habis.length > 0 && <>
                    <p className="mt-1 mb-1 px-1 text-xs font-medium text-gray-500">Habis dipakai</p>
                    <ul aria-label="Stok habis" className="bg-white rounded-xl overflow-hidden divide-y divide-gray-100">{habis.map(baris)}</ul>
                  </>}
                  {diretur.length > 0 && <>
                    <p className="mt-3 mb-1 px-1 text-xs font-medium text-gray-500">Sudah diretur</p>
                    <ul aria-label="Sudah diretur" className="bg-white rounded-xl overflow-hidden divide-y divide-gray-100">
                      {diretur.map((x) => (
                        <li key={x.rid}><button type="button" onClick={() => setLembar(x.b.id)} className="w-full px-3.5 py-2.5 flex items-center justify-between gap-3 text-left active:bg-gray-50">
                          <span className="min-w-0"><span className="block truncate text-sm text-gray-900">{namaStok(x.b)}{x.qty > 1 && ` ×${x.qty}`}</span>
                            <span className={`block truncate text-xs ${x.status === 'ditolak' ? 'text-red-600' : 'text-green-700'}`}>{x.status === 'ditolak' ? `Ditolak O&S · biaya ${x.kerja?.teknisi || 'pekerjaan'}` : x.status === 'tukar' ? `Ditukar ${x.namaBaru}` : `Refund ${formatRp(x.kembali)} · ${VIA[x.via]}`}</span>
                            <span className="block truncate text-xs text-gray-400">{[tgl(x.selesai), ALASAN_RETUR[x.alasan], x.b.beliDi, !toko && x.b.kodeToko].filter(Boolean).join(' · ')}</span></span>
                          <span className="shrink-0 text-sm font-semibold tabular-nums text-gray-900">{formatRp(x.nilai)}</span>
                        </button></li>
                      ))}
                    </ul>
                  </>}
                  {hangus.length > 0 && <>
                    <p className="mt-3 mb-1 px-1 flex justify-between text-xs font-medium text-red-600"><span>Hangus rugi</span><span className="tabular-nums">{formatRp(hangus.reduce((s, x) => s + x.nilai, 0))}</span></p>
                    <ul aria-label="Hangus rugi" className="bg-white rounded-xl overflow-hidden divide-y divide-gray-100">
                      {hangus.map((x) => (
                        <li key={x.kunci}><button type="button" onClick={() => setLembar(x.b.id)} className="w-full px-3.5 py-2.5 flex items-center justify-between gap-3 text-left">
                          <span className="min-w-0"><span className="block truncate text-sm text-gray-900">{namaStok(x.b)}{x.qty > 1 && ` ×${x.qty}`}</span><span className="block truncate text-xs text-gray-400">{[tgl(x.tanggal), !toko && x.b.kodeToko].filter(Boolean).join(' · ')}</span></span>
                          <span className="shrink-0 text-sm font-semibold tabular-nums text-gray-900">{formatRp(x.nilai)}</span>
                        </button></li>
                      ))}
                    </ul>
                  </>}
                </>
              )}
            </>
          )}
      {pilihRetur && (pilihRetur.r.status === 'diajukan' ? <LembarKeputusan key={lembar.rid} b={pilihRetur.b} r={pilihRetur.r} onTutup={() => setLembar(null)} />
        : <LembarRetur key={`${lembar.rid}-hasil`} b={pilihRetur.b} r={pilihRetur.r} bisaUbah={kelola} olehToko={!!tokoSendiri} onTutup={() => setLembar(null)} />)}
      {lembar?.saldo && <LembarSaldo kode={lembar.kode} nama={lembar.saldo} d={saldo[lembar.kode]} onTutup={() => setLembar(null)} />}
      {(lembar === 'baru' || barang) && <LembarStok key={lembar} b={barang} toko={masihBuka(toko) ? toko : ''} daftarToko={tokoSendiri ? [tokoSendiri] : tokoUntukIsi(daftarToko)} saldo={saldo} bisaUbah={kelola} olehToko={!!tokoSendiri} onTutup={() => setLembar(null)} />}
    </div>
  )
}
