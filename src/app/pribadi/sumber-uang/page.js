'use client'

// Pemasukan Pribadi (dulu "Sumber Uang"; nama koleksi dan alamat halaman tidak
// diganti). Bunga SeaBank (tiap hari) & bunga deposito punya isian sendiri; gaji
// dan kursus privat masuk otomatis dari halamannya (lib/pemasukan.js).
import { useCallback, useEffect, useState } from 'react'
import { db } from '@/lib/firebase'
import { addDoc, collection, deleteDoc, deleteField, doc, getDocs, limit, orderBy, query, setDoc, updateDoc } from 'firebase/firestore'
import { bulanWIB, tanggalWIB } from '@/lib/tanggal'
import { BUNGA_DEPOSITO, BUNGA_SEABANK, PEMILIK_SEABANK, hitungBunga, totalHari, usePemasukanOtomatis } from '@/lib/pemasukan'
import CatatanBulanan, { Pilihan, jamSekarang, kelasInput } from '../_ui/CatatanBulanan'
import { Lembar, angka, formatRp, geserBulan, labelBulan, labelTanggal, useKhususOwner } from '../_ui/umum'

const ATUR = {
  koleksi: 'pribadiSumberUang', event: 'erp:sumber-uang-baru', judul: 'Pemasukan Pribadi', judulBaru: 'Uang Masuk Baru',
  labelTotal: 'Total Uang Masuk', labelKategori: 'Dari mana', contoh: 'Keterangan (opsional)',
  kategori: ['Diberi Orang Tua', 'Lain-lain'],
}
const ribuan = (v) => (angka(v) ? angka(v).toLocaleString('id-ID') : '')

// Bunga SeaBank sebulan: satu baris per hari, Qori & Hanna.
function LembarSeabank({ seabank, bulanAwal, onTutup }) {
  const [bulan, setBulan] = useState(bulanAwal)
  const [diubah, setDiubah] = useState({}) // { [bulan]: hari }
  const [sibuk, setSibuk] = useState(false)
  const hari = diubah[bulan] ?? seabank.find((d) => d.id === bulan)?.hari ?? {}
  const akhir = bulan === bulanWIB() ? Number(tanggalWIB().slice(8)) : new Date(Date.UTC(Number(bulan.slice(0, 4)), Number(bulan.slice(5)), 0)).getUTCDate()
  const daftar = Array.from({ length: akhir }, (_, i) => String(akhir - i).padStart(2, '0'))
  const ubah = (h, o, v) => setDiubah({ ...diubah, [bulan]: { ...hari, [h]: { ...hari[h], [o]: v.replace(/\D/g, '').slice(0, 9) } } })
  const berubah = Object.keys(diubah).length > 0
  const simpan = async () => {
    setSibuk(true)
    try {
      for (const [b, x] of Object.entries(diubah)) {
        const rapi = Object.fromEntries(Object.entries(x).map(([h, v]) => [h, Object.fromEntries(PEMILIK_SEABANK.filter((o) => (v[o] ?? '') !== '').map((o) => [o, angka(v[o])]))]).filter(([, v]) => Object.keys(v).length))
        await setDoc(doc(db, 'pribadiBungaSeabank', b), { bulan: b, hari: rapi })
      }
      onTutup()
    } catch (e) { alert('Gagal menyimpan: ' + e.message); setSibuk(false) }
  }
  const panah = 'w-9 h-9 grid place-items-center rounded-full text-xl leading-none text-gray-500 active:bg-gray-100 disabled:opacity-25'
  return (
    <Lembar judul={BUNGA_SEABANK} onTutup={() => !sibuk && (!berubah || confirm('Isian belum disimpan. Tutup saja?')) && onTutup()} tinggi="h-[36rem]"
      atas={(
        <div className="shrink-0 px-4 pb-2 border-b border-gray-100">
          <div className="flex items-center justify-between">
            <span className="text-sm text-gray-500">{labelBulan(bulan)}</span>
            <span className="inline-flex -mr-2">
              <button type="button" aria-label="Bulan bunga sebelumnya" onClick={() => setBulan(geserBulan(bulan, -1))} className={panah}>‹</button>
              <button type="button" aria-label="Bulan bunga berikutnya" disabled={bulan >= bulanWIB()} onClick={() => setBulan(geserBulan(bulan, 1))} className={panah}>›</button>
            </span>
          </div>
          <p data-total-bunga className="text-[22px] leading-7 font-semibold tabular-nums text-gray-900">{formatRp(Object.values(hari).reduce((s, x) => s + totalHari(x), 0))}</p>
          <div className="mt-2 grid grid-cols-[1fr_1fr_1fr] gap-2 text-xs text-gray-400"><span>Tanggal</span>{PEMILIK_SEABANK.map((o) => <span key={o} className="px-3">{o}</span>)}</div>
        </div>
      )}
      bawah={<button type="button" onClick={simpan} disabled={!berubah || sibuk} className="w-full h-12 rounded-xl bg-blue-600 text-sm font-semibold text-white disabled:bg-gray-200 disabled:text-gray-400">{sibuk ? 'Menyimpan…' : 'Simpan'}</button>}>
      <ul className="pt-2 flex flex-col gap-2">
        {daftar.map((h) => (
          <li key={h} className="grid grid-cols-[1fr_1fr_1fr] gap-2 items-center">
            <span className={`text-sm ${totalHari(hari[h]) ? 'text-gray-900' : 'text-gray-400'}`}>{labelTanggal(`${bulan}-${h}`)}</span>
            {PEMILIK_SEABANK.map((o) => (
              <input key={o} inputMode="numeric" aria-label={`Bunga ${o} ${h}`} placeholder="0" value={ribuan(hari[h]?.[o]) || (hari[h]?.[o] ?? '')} onFocus={(e) => e.target.select()}
                onChange={(e) => ubah(h, o, e.target.value)} className={`w-full min-w-0 h-10 px-3 rounded-xl text-[15px]! tabular-nums text-gray-900 outline-none placeholder:text-gray-300 focus:ring-2 focus:ring-inset focus:ring-blue-500 ${angka(hari[h]?.[o]) ? 'bg-blue-50' : 'bg-gray-50'}`} />
            ))}
          </li>
        ))}
      </ul>
    </Lembar>
  )
}

// Bunga satu deposito: nominal langsung, atau dihitung dari persen per tahun.
function LembarDeposito({ awal, onTutup }) {
  const [daftar, setDaftar] = useState(null) // [[nama, pokok]] dari Kas Terkini terakhir
  const [f, setF] = useState(() => ({ deposito: awal?.deposito || '', cara: awal?.persen ? 'Persen' : 'Nominal', nominal: awal?.nominal || 0, persen: awal?.persen ? String(awal.persen).replace('.', ',') : '', lama: String(awal?.lama || 1), tanggal: awal?.tanggal || tanggalWIB(), jam: awal?.jam || jamSekarang() }))
  const [sibuk, setSibuk] = useState(false)
  const ubah = (x) => setF((p) => ({ ...p, ...x }))
  useEffect(() => {
    getDocs(query(collection(db, 'pribadiKasTerkini'), orderBy('dicatatPada', 'desc'), limit(1)))
      .then((s) => setDaftar(Object.entries(s.docs[0]?.data().deposito || {}).flatMap(([j, x]) => Object.entries(x).map(([n, v]) => [j === 'toko' ? `Toko ${n}` : n, v]))))
      .catch(() => setDaftar([]))
  }, [])
  const pilihan = [...(daftar || []), ...(awal?.deposito && !(daftar || []).some(([n]) => n === awal.deposito) ? [[awal.deposito, awal.pokok || 0]] : [])]
  const dipilih = f.deposito || pilihan[0]?.[0] || ''
  // Saat mengubah catatan lama, pokoknya tetap yang dulu dipakai menghitung.
  const pokok = awal?.pokok && dipilih === awal.deposito ? awal.pokok : pilihan.find(([n]) => n === dipilih)?.[1] || 0
  const persen = Number(f.persen.replace(',', '.')) || 0
  const pakaiPersen = f.cara === 'Persen'
  const nominal = pakaiPersen ? hitungBunga(pokok, persen, f.lama) : angka(f.nominal)
  const bisa = nominal > 0 && dipilih && f.tanggal && !sibuk
  const jalankan = async (fn) => { setSibuk(true); try { await fn(); onTutup() } catch (e) { alert('Gagal menyimpan: ' + e.message); setSibuk(false) } }
  const simpan = () => bisa && jalankan(async () => {
    const data = { tanggal: f.tanggal, jam: f.jam || '12:00', kategori: BUNGA_DEPOSITO, keterangan: dipilih, deposito: dipilih, pokok, nominal }
    const rinci = pakaiPersen ? { persen, lama: angka(f.lama), metode: `${String(persen).replace('.', ',')}% per tahun × ${angka(f.lama)} bulan` } : {}
    if (awal) await updateDoc(doc(db, ATUR.koleksi, awal.id), { ...data, ...(pakaiPersen ? rinci : { persen: deleteField(), lama: deleteField(), metode: deleteField() }) })
    else await addDoc(collection(db, ATUR.koleksi), { ...data, ...rinci, dicatatPada: new Date().toISOString() })
  })
  const kotak = (label, anak) => <label className="block min-w-0"><span className="mb-1 block text-[13px] text-gray-500">{label}</span>{anak}</label>
  return (
    <Lembar judul={BUNGA_DEPOSITO} onTutup={() => !sibuk && onTutup()}
      bawah={(
        <div className="flex gap-2">
          {awal && <button type="button" disabled={sibuk} onClick={() => confirm(`Hapus bunga ${formatRp(awal.nominal)} ini?`) && jalankan(() => deleteDoc(doc(db, ATUR.koleksi, awal.id)))} className="h-12 px-5 rounded-xl bg-red-50 text-sm font-medium text-red-600">Hapus</button>}
          <button type="button" onClick={simpan} disabled={!bisa} className="flex-1 h-12 rounded-xl bg-blue-600 text-sm font-semibold text-white disabled:opacity-40">{sibuk ? 'Menyimpan…' : 'Simpan'}</button>
        </div>
      )}>
      {daftar && pilihan.length === 0 ? <p className="py-10 text-center text-sm text-gray-400">Belum ada deposito.<br />Isi dulu di Kas Terkini, tab Deposito.</p> : (
        <div className="flex flex-col gap-3.5">
          {kotak('Dari deposito', (
            <select aria-label="Dari deposito" value={dipilih} onChange={(e) => ubah({ deposito: e.target.value })} className={kelasInput}>
              {pilihan.map(([n, v]) => <option key={n} value={n}>{n} ({formatRp(v)})</option>)}
            </select>
          ))}
          <Pilihan label="Isi pakai" daftar={['Nominal', 'Persen']} nilai={f.cara} onPilih={(cara) => ubah({ cara })} />
          {pakaiPersen ? (
            <div className="grid grid-cols-2 gap-2">
              {kotak('Persen per tahun', <input inputMode="decimal" aria-label="Persen per tahun" placeholder="4,5" value={f.persen} onChange={(e) => ubah({ persen: e.target.value.replace(/[^\d.,]/g, '').slice(0, 6) })} className={kelasInput} />)}
              {kotak('Untuk berapa bulan', <input inputMode="numeric" aria-label="Untuk berapa bulan" value={f.lama} onChange={(e) => ubah({ lama: e.target.value.replace(/\D/g, '').slice(0, 2) })} className={kelasInput} />)}
            </div>
          ) : kotak('Bunga yang diterima', <input inputMode="numeric" aria-label="Bunga yang diterima" placeholder="0" value={ribuan(f.nominal)} onChange={(e) => ubah({ nominal: angka(e.target.value) })} className={`${kelasInput} tabular-nums`} />)}
          <div className="flex items-center gap-2">
            <span className="shrink-0 mr-1 text-[13px] text-gray-500">Waktu</span>
            <input type="date" aria-label="Tanggal" value={f.tanggal} max={tanggalWIB()} onChange={(e) => ubah({ tanggal: e.target.value, jam: e.target.value === tanggalWIB() ? jamSekarang() : '12:00' })} className={kelasInput} />
            <span className="w-28 shrink-0"><input type="time" aria-label="Jam" value={f.jam} onChange={(e) => ubah({ jam: e.target.value })} className={kelasInput} /></span>
          </div>
          <p className="flex justify-between text-sm text-gray-500"><span>Uang masuk</span><span data-bunga className="font-semibold tabular-nums text-gray-900">{formatRp(nominal)}</span></p>
        </div>
      )}
    </Lembar>
  )
}

export default function SumberUangPage() {
  const owner = useKhususOwner()
  const [gagal, setGagal] = useState(false)
  const tandaiGagal = useCallback(() => setGagal(true), [])
  const otomatis = usePemasukanOtomatis(owner, tandaiGagal)
  const [seabank, setSeabank] = useState('') // bulan yang dibuka
  const [deposito, setDeposito] = useState(null) // 'baru' | catatan
  // Keterangan tombol Bunga SeaBank mengikuti bulan yang sedang dilihat.
  const statusBunga = (bulan) => {
    if (!otomatis) return ['…', true]
    const hari = otomatis.daftar.filter((x) => x.kategori === BUNGA_SEABANK && x.tanggal.slice(0, 7) === bulan)
    if (bulan !== bulanWIB()) return hari.length ? [`${hari.length} hari terisi`, true] : ['Belum diisi', true]
    const ini = hari.find((x) => x.tanggal === tanggalWIB())
    return ini ? [`Hari ini ${formatRp(ini.nominal)}`, true] : ['Hari ini belum diisi', false]
  }
  const kelas = 'min-w-0 px-3.5 py-2.5 rounded-xl bg-white text-left active:bg-gray-50 disabled:opacity-50'
  const ketuk = (b) => {
    if (b.kategori === BUNGA_DEPOSITO) { setDeposito(b); return true }
    if (b.ringkas) { setSeabank(b.tanggal.slice(0, 7)); return true }
    return false
  }
  return (
    <>
      <CatatanBulanan atur={ATUR} tambahan={otomatis?.daftar || (gagal ? [] : null)} onKetuk={ketuk}>
        {(bulan) => <div className="mt-3 grid grid-cols-2 gap-2">
          <button type="button" disabled={!otomatis} onClick={() => setSeabank(bulan)} className={kelas}>
            <span className="block text-sm font-medium text-blue-600">{BUNGA_SEABANK}</span>
            <span className={`block truncate text-xs ${statusBunga(bulan)[1] ? 'text-gray-400' : 'text-amber-700'}`}>{statusBunga(bulan)[0]}</span>
          </button>
          <button type="button" onClick={() => setDeposito('baru')} className={kelas}>
            <span className="block text-sm font-medium text-blue-600">{BUNGA_DEPOSITO}</span>
            <span className="block truncate text-xs text-gray-400">Nominal atau persen</span>
          </button>
        </div>}
      </CatatanBulanan>
      {seabank && otomatis && <LembarSeabank seabank={otomatis.seabank} bulanAwal={seabank} onTutup={() => setSeabank('')} />}
      {deposito && <LembarDeposito awal={deposito === 'baru' ? null : deposito} onTutup={() => setDeposito(null)} />}
    </>
  )
}
