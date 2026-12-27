'use client'

// Kas Terkini: uang fisik per pecahan + saldo tiap rekening. Setiap simpan = satu
// catatan baru di Hot (`pribadiKasTerkini`): { tanggal, dicatatPada, pecahan:
// { kertas_100000: 2, koin_500: 3, ... },
// rekening: { 'BRI Qori': 150000, ... }, totalTunai, totalRekening, total }.
// kredit: { 'SPayLater Qori': { limit, terpakai, sisaLimit, jatuhTempo } },
// totalTerpakai — utang kartu kredit / paylater, TIDAK dihitung di total uang.
// Limit & jatuh tempo terisi otomatis dari catatan terakhir (jarang berubah).
// Rekening yang dikosongkan tidak ikut disimpan (beda dengan saldo 0).
// Belum ada rumus / selisih.
import { useEffect, useState } from 'react'
import { db } from '@/lib/firebase'
import { addDoc, collection, deleteDoc, doc, limit, onSnapshot, orderBy, query } from 'firebase/firestore'
import { tanggalWIB, waktuWIB } from '@/lib/tanggal'
import { Lembar, angka, formatRp, useKhususOwner } from '../_ui/umum'

const PECAHAN = [
  { bentuk: 'Kertas', nilai: [100000, 75000, 50000, 20000, 10000, 5000, 2000, 1000] },
  { bentuk: 'Koin', nilai: [1000, 500, 200, 100] },
]
const REKENING = [
  'BRI Qori', 'BRI Hanna', 'BCA Qori', 'SeaBank Qori', 'SeaBank Hanna',
  'ShopeePay Qori', 'ShopeePay Hanna', 'DANA Qori', 'DANA Hanna',
]
const KREDIT = ['Kartu Kredit Honest', 'SPayLater Qori', 'SPayLater Hanna']
const kunci = (bentuk, n) => `${bentuk.toLowerCase()}_${n}`
const hitung = (isi) => PECAHAN.reduce((s, p) => s + p.nilai.reduce((t, n) => t + n * angka(isi[kunci(p.bentuk, n)]), 0), 0)
const labelWaktu = (iso) => waktuWIB(new Date(iso), { day: 'numeric', month: 'short', year: 'numeric', hour: '2-digit', minute: '2-digit' })

export default function KasTerkiniPage() {
  const owner = useKhususOwner()
  const [isi, setIsi] = useState({})
  const [saldo, setSaldo] = useState({})
  const [kredit, setKredit] = useState({}) // { nama: { limit, terpakai, jatuhTempo } } — hanya yang diketik
  const [riwayat, setRiwayat] = useState(null)
  const [gagal, setGagal] = useState(false)
  const [sibuk, setSibuk] = useState(false)
  const [info, setInfo] = useState('')
  const [lihat, setLihat] = useState(null)
  useEffect(() => {
    if (!owner) return
    return onSnapshot(query(collection(db, 'pribadiKasTerkini'), orderBy('dicatatPada', 'desc'), limit(30)),
      (s) => { setRiwayat(s.docs.map((d) => ({ id: d.id, ...d.data() }))); setGagal(false) }, () => setGagal(true))
  }, [owner])
  if (!owner) return null

  const totalTunai = hitung(isi)
  const totalRekening = REKENING.reduce((s, n) => s + angka(saldo[n]), 0)
  const total = totalTunai + totalRekening
  const isiKredit = (n, k) => kredit[n]?.[k] ?? (k === 'terpakai' ? '' : (riwayat || []).find((x) => x.kredit?.[n]?.[k])?.kredit[n][k] ?? '')
  const ubahKredit = (n, k, v) => { setKredit((x) => ({ ...x, [n]: { ...x[n], [k]: v } })); setInfo('') }
  const barisKredit = KREDIT.map((n) => {
    const limit = isiKredit(n, 'limit'), terpakai = isiKredit(n, 'terpakai')
    return { n, limit, terpakai, jatuhTempo: isiKredit(n, 'jatuhTempo'), sisa: limit !== '' && terpakai !== '' ? angka(limit) - angka(terpakai) : null }
  })
  const totalTerpakai = barisKredit.reduce((s, b) => s + angka(b.terpakai), 0)
  const terisi = [...Object.values(isi), ...Object.values(saldo), ...Object.values(kredit).flatMap((k) => Object.values(k))].some((v) => v !== '')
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
      await addDoc(collection(db, 'pribadiKasTerkini'), { tanggal: tanggalWIB(), dicatatPada: new Date().toISOString(), pecahan, rekening, totalTunai, totalRekening, total, kredit: dataKredit, totalTerpakai })
      setIsi({})
      setKredit({})
      setSaldo({})
      setInfo(`Tersimpan ${formatRp(total)}`)
    } catch (e) {
      alert('Gagal menyimpan: ' + e.message)
    } finally {
      setSibuk(false)
    }
  }
  const hapus = async () => {
    if (!confirm(`Hapus catatan kas ${formatRp(lihat.total)} ini?`)) return
    try { await deleteDoc(doc(db, 'pribadiKasTerkini', lihat.id)); setLihat(null) } catch (e) { alert('Gagal menghapus: ' + e.message) }
  }

  return (
    <div className="px-3 py-3 md:p-8 md:max-w-2xl md:mx-auto">
      <h1 className="hidden md:block mb-5 text-2xl font-bold text-gray-900">Kas Terkini</h1>
      <div className="bg-white rounded-xl">
        {PECAHAN.map((p) => (
          <div key={p.bentuk} role="group" aria-label={p.bentuk} className="px-3.5 pt-2.5 pb-1">
            <p className="text-xs font-medium text-gray-400">{p.bentuk}</p>
            {p.nilai.map((n) => {
              const k = kunci(p.bentuk, n)
              return (
                <label key={k} className="py-1 flex items-center gap-3 text-sm">
                  <span className="w-20 shrink-0 tabular-nums text-gray-700">{n.toLocaleString('id-ID')}</span>
                  <span aria-hidden="true" className="text-gray-300">×</span>
                  <input inputMode="numeric" aria-label={`${p.bentuk} ${n}`} placeholder="0" value={isi[k] ?? ''}
                    onChange={(e) => { const v = e.target.value.replace(/\D/g, '').slice(0, 5); setIsi((x) => ({ ...x, [k]: v })); setInfo('') }}
                    className="w-20 h-9 rounded-lg border border-gray-200 bg-gray-50 text-center text-[15px]! tabular-nums text-gray-900 outline-none focus:border-blue-500 focus:bg-white" />
                  <span className={`flex-1 text-right tabular-nums ${angka(isi[k]) ? 'text-gray-900' : 'text-gray-300'}`}>{formatRp(n * angka(isi[k]))}</span>
                </label>
              )
            })}
          </div>
        ))}
        <div role="group" aria-label="Rekening" className="px-3.5 pt-2.5 pb-1 border-t border-gray-100">
          <p className="text-xs font-medium text-gray-400">Rekening</p>
          {REKENING.map((n) => (
            <label key={n} className="py-1 flex items-center gap-2 text-sm">
              <span className="flex-1 min-w-0 truncate text-gray-700">{n}</span>
              <span className="text-gray-400">Rp</span>
              <input inputMode="numeric" aria-label={n} placeholder="0" value={(saldo[n] ?? '') === '' ? '' : angka(saldo[n]).toLocaleString('id-ID')}
                onChange={(e) => { const v = e.target.value.replace(/\D/g, '').slice(0, 12); setSaldo((x) => ({ ...x, [n]: v })); setInfo('') }}
                className="w-36 h-9 px-2.5 rounded-lg border border-gray-200 bg-gray-50 text-right text-[15px]! tabular-nums text-gray-900 outline-none focus:border-blue-500 focus:bg-white" />
            </label>
          ))}
        </div>
        <div role="group" aria-label="Kartu kredit dan paylater" className="mt-1.5 px-3.5 pt-2.5 pb-2 border-t border-gray-100">
          <p className="flex justify-between text-xs text-gray-400">
            <span className="font-medium">Kartu kredit & paylater</span>
            {totalTerpakai > 0 && <span className="tabular-nums">Terpakai {formatRp(totalTerpakai)}</span>}
          </p>
          {barisKredit.map((b) => (
            <div key={b.n} role="group" aria-label={b.n} className="py-2">
              <p className="mb-1.5 text-sm text-gray-700">{b.n}</p>
              <div className="grid grid-cols-2 gap-2">
                {[['limit', 'Limit'], ['terpakai', 'Terpakai']].map(([k, label]) => (
                  <label key={k} className="min-w-0">
                    <span className="block mb-0.5 text-xs text-gray-400">{label}</span>
                    <input inputMode="numeric" aria-label={`${label} ${b.n}`} placeholder="0" value={b[k] === '' ? '' : angka(b[k]).toLocaleString('id-ID')}
                      onChange={(e) => ubahKredit(b.n, k, e.target.value.replace(/\D/g, '').slice(0, 12))}
                      className="w-full h-9 px-2.5 rounded-lg border border-gray-200 bg-gray-50 text-right text-[15px]! tabular-nums text-gray-900 outline-none focus:border-blue-500 focus:bg-white" />
                  </label>
                ))}
                <div className="min-w-0">
                  <span className="block mb-0.5 text-xs text-gray-400">Sisa limit</span>
                  <p data-sisa className={`h-9 px-2.5 flex items-center justify-end text-[15px] tabular-nums ${b.sisa === null ? 'text-gray-300' : b.sisa < 0 ? 'text-red-600' : 'font-medium text-gray-900'}`}>{b.sisa === null ? '-' : b.sisa.toLocaleString('id-ID')}</p>
                </div>
                <label className="min-w-0">
                  <span className="block mb-0.5 text-xs text-gray-400">Jatuh tempo</span>
                  <input aria-label={`Jatuh tempo ${b.n}`} placeholder="Misal: tiap tgl 5" value={b.jatuhTempo} maxLength={60} onChange={(e) => ubahKredit(b.n, 'jatuhTempo', e.target.value)}
                    className="w-full h-9 px-2.5 rounded-lg border border-gray-200 bg-gray-50 text-sm! text-gray-900 outline-none focus:border-blue-500 focus:bg-white" />
                </label>
              </div>
            </div>
          ))}
        </div>
        <div className="sticky bottom-0 mt-1 px-3.5 py-2.5 flex items-center gap-3 bg-white border-t border-gray-100 rounded-b-xl">
          <span className="flex-1 min-w-0">
            {totalRekening > 0 ? (<>
              <span className="block text-xs text-gray-400 tabular-nums">Tunai {formatRp(totalTunai)}</span>
              <span className="block text-xs text-gray-400 tabular-nums">Rekening {formatRp(totalRekening)}</span>
            </>) : <span className="block text-xs text-gray-400">Total</span>}
            <span data-total className="block text-lg font-semibold tabular-nums text-gray-900">{formatRp(total)}</span>
          </span>
          <button type="button" onClick={simpan} disabled={!terisi || sibuk} className="h-11 shrink-0 px-6 rounded-xl bg-blue-600 text-white text-sm font-semibold disabled:opacity-40">{sibuk ? 'Menyimpan…' : 'Simpan'}</button>
        </div>
      </div>
      {info && <p role="status" className="mt-2 px-1 text-[13px] text-green-700">✓ {info}</p>}

      <p className="mt-5 mb-1.5 px-1 text-xs text-gray-500">Catatan tersimpan</p>
      {gagal ? <p className="py-6 text-center text-sm text-red-600">Catatan gagal dimuat. Periksa koneksi lalu buka lagi.</p>
        : riwayat === null ? <p className="py-6 text-center text-sm text-gray-400">Memuat…</p>
          : riwayat.length === 0 ? <p className="py-6 text-center text-sm text-gray-400">Belum ada catatan.</p> : (
            <ul aria-label="Catatan tersimpan" className="bg-white rounded-xl overflow-hidden divide-y divide-gray-100">
              {riwayat.map((r) => (
                <li key={r.id}>
                  <button type="button" onClick={() => setLihat(r)} className="w-full px-3.5 py-2.5 flex items-center justify-between gap-3 text-left text-sm active:bg-gray-50">
                    <span className="text-gray-600">{labelWaktu(r.dicatatPada)}</span>
                    <span className="font-medium tabular-nums text-gray-900">{formatRp(r.total)}</span>
                  </button>
                </li>
              ))}
            </ul>
          )}
      {lihat && (
        <Lembar judul={formatRp(lihat.total)} onTutup={() => setLihat(null)}>
          <p className="-mt-2 mb-2 text-[13px] text-gray-500">{labelWaktu(lihat.dicatatPada)}</p>
          {PECAHAN.flatMap((p) => p.nilai.map((n) => [p.bentuk, n, lihat.pecahan?.[kunci(p.bentuk, n)] || 0])).filter((x) => x[2]).map(([b, n, q]) => (
            <p key={b + n} className="py-1.5 flex justify-between text-sm tabular-nums">
              <span className="text-gray-600">{b} {n.toLocaleString('id-ID')} × {q}</span><span className="text-gray-900">{formatRp(n * q)}</span>
            </p>
          ))}
          {REKENING.filter((n) => lihat.rekening?.[n] !== undefined).map((n) => (
            <p key={n} className="py-1.5 flex justify-between text-sm tabular-nums"><span className="text-gray-600">{n}</span><span className="text-gray-900">{formatRp(lihat.rekening[n])}</span></p>
          ))}
          {KREDIT.filter((n) => lihat.kredit?.[n]).map((n) => {
            const k = lihat.kredit[n]
            return (
              <div key={n} className="py-1.5 border-t border-gray-100 text-sm tabular-nums">
                <p className="flex justify-between"><span className="text-gray-600">{n}</span><span className="text-gray-900">{k.terpakai === undefined ? '-' : `Terpakai ${formatRp(k.terpakai)}`}</span></p>
                <p className="text-xs text-gray-400">{[k.limit !== undefined && `Limit ${formatRp(k.limit)}`, k.sisaLimit !== undefined && `Sisa ${formatRp(k.sisaLimit)}`, k.jatuhTempo && `Jatuh tempo ${k.jatuhTempo}`].filter(Boolean).join(' · ')}</p>
              </div>
            )
          })}
          <button type="button" onClick={hapus} className="mt-3 w-full h-11 rounded-xl text-sm font-medium text-red-600 bg-red-50">Hapus catatan</button>
        </Lembar>
      )}
    </div>
  )
}
