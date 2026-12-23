'use client'

import { tambahHariTanggal } from '@/lib/tanggal'
import { useEffect, useState, useMemo } from 'react'
import Link from 'next/link'
import { db } from '@/lib/firebase'
import { dbWarm } from '@/lib/firebase-warm'
import {
  collection, onSnapshot, query, where,
  doc, getDoc, getDocs, setDoc, deleteDoc,
} from 'firebase/firestore'
import { useAuth } from '@/lib/auth'
import { harusDiWarm } from '@/lib/simpanArsip'

const ALIAS_SAPAAN = {
  bapak: 'Pak', pak: 'Pak', ibu: 'Bu', bu: 'Bu',
  mas: 'Mas', mbak: 'Mbak', kak: 'Kak',
  tuan: 'Tuan', nyonya: 'Nyonya', tn: 'Tuan', ny: 'Nyonya',
}
const namaDenganSapaan = (sapaanTersimpan, nama) => {
  if (sapaanTersimpan) return `${sapaanTersimpan} ${nama || ''}`.trim()
  const kataPertama = (nama || '').trim().split(/\s+/)[0]?.toLowerCase().replace(/\.$/, '')
  const sapaanTerdeteksi = kataPertama && ALIAS_SAPAAN[kataPertama]
  return `${sapaanTerdeteksi || 'Kak'} ${nama || ''}`.trim()
}

const formatRp = (n) => 'Rp ' + (n || 0).toLocaleString('id-ID')

const parseGaransiHari = (garansi) => {
  const m = (garansi || '').trim().toLowerCase().match(/^(\d+)\s*(hari|minggu|bulan|tahun)/)
  if (!m) return null
  const n = Number(m[1])
  const satuan = m[2]
  if (satuan === 'hari') return n
  if (satuan === 'minggu') return n * 7
  if (satuan === 'bulan') return n * 30
  if (satuan === 'tahun') return n * 365
  return null
}
const hitungGaransiHinggaTanggal = (pekerjaan, tanggalSelesaiDefault) => {
  let terjauh = ''
  for (const p of pekerjaan || []) {
    const hari = parseGaransiHari(p.garansi)
    if (hari === null) continue
    const basis = p.tanggalSelesai || tanggalSelesaiDefault
    if (!basis) continue
    const habis = tambahHariTanggal(basis, hari)
    if (!habis) continue
    if (!terjauh || habis > terjauh) terjauh = habis
  }
  return terjauh
}

// Salin 1 transaksi (status sudah final: Selesai/Batal) dari Hot ke Warm.
// Pola aman: tulis ke Warm dulu (+ subcollection pekerjaan) -> verifikasi ->
// baru hapus dari Hot, supaya tidak ada window kehilangan data kalau
// prosesnya terputus di tengah jalan.
const pindahKeWarm = async (trxId, dataTrx) => {
  const snapPekerjaan = await getDocs(collection(db, 'transaksi', trxId, 'pekerjaan'))
  const daftarPekerjaan = snapPekerjaan.docs.map((p) => p.data())
  const dataFinal = { ...dataTrx }
  delete dataFinal.id
  dataFinal.garansiHinggaTanggal = hitungGaransiHinggaTanggal(daftarPekerjaan, dataTrx.tanggalDiambil)

  await setDoc(doc(dbWarm, 'transaksi', trxId), dataFinal)
  const cekWarm = await getDoc(doc(dbWarm, 'transaksi', trxId))
  if (!cekWarm.exists()) {
    throw new Error('Gagal memverifikasi transaksi tersalin ke Warm, transaksi TIDAK dihapus dari Hot.')
  }
  for (const p of snapPekerjaan.docs) {
    await setDoc(doc(dbWarm, 'transaksi', trxId, 'pekerjaan', p.id), p.data())
  }
  for (const p of snapPekerjaan.docs) {
    await deleteDoc(doc(db, 'transaksi', trxId, 'pekerjaan', p.id))
  }
  await deleteDoc(doc(db, 'transaksi', trxId))
}

export default function RuangTungguWarmPage() {
  const { user } = useAuth()
  const [daftar, setDaftar] = useState([])
  const [filterToko, setFilterToko] = useState('Semua')
  const [mengirim, setMengirim] = useState({}) // { [id]: true } saat proses kirim berlangsung
  const [pilihan, setPilihan] = useState({}) // { [id]: true } dicentang untuk kirim massal

  useEffect(() => {
    if (user?.role === 'toko') setFilterToko(user.kodeToko)
  }, [user])

  useEffect(() => {
    const q = query(collection(db, 'transaksi'), where('status', 'in', ['Selesai', 'Batal']))
    const unsub = onSnapshot(q, (snap) => {
      setDaftar(snap.docs.map((d) => ({ id: d.id, ...d.data() })))
    })
    return () => unsub()
  }, [])

  // Selesai yang garansinya masih berjalan memang disimpan di Hot (lihat
  // simpanArsip.js) — bukan antrean kirim ke Warm, jadi tidak ditampilkan.
  const hasil = useMemo(() => {
    return daftar
      .filter((t) => harusDiWarm(t))
      .filter((t) => filterToko === 'Semua' || t.kodeToko === filterToko)
      .sort((a, b) => (b.tanggalDiambil || '').localeCompare(a.tanggalDiambil || ''))
  }, [daftar, filterToko])

  const daftarToko = useMemo(() => {
    const set = new Set(daftar.map((t) => t.kodeToko).filter(Boolean))
    return Array.from(set).sort()
  }, [daftar])

  const kirimSatu = async (trx) => {
    setMengirim((m) => ({ ...m, [trx.id]: true }))
    try {
      await pindahKeWarm(trx.id, trx)
    } catch (e) {
      alert(`Gagal kirim ${trx.kodeService} ke Warm: ${e.message}`)
    } finally {
      setMengirim((m) => ({ ...m, [trx.id]: false }))
      setPilihan((p) => { const n = { ...p }; delete n[trx.id]; return n })
    }
  }

  const jumlahDipilih = Object.values(pilihan).filter(Boolean).length

  const kirimTerpilih = async () => {
    const idTerpilih = hasil.filter((t) => pilihan[t.id]).map((t) => t.id)
    if (idTerpilih.length === 0) return
    if (!confirm(`Kirim ${idTerpilih.length} garapan terpilih ke Warm sekarang?`)) return
    for (const tid of idTerpilih) {
      const trx = hasil.find((t) => t.id === tid)
      if (trx) await kirimSatu(trx)
    }
  }

  const toggleSemua = (checked) => {
    if (checked) {
      const semua = {}
      hasil.forEach((t) => { semua[t.id] = true })
      setPilihan(semua)
    } else {
      setPilihan({})
    }
  }

  return (
    <div className="p-4 max-w-screen-2xl mx-auto">
      <h1 className="text-xl font-bold mb-1">📦 Ruang Tunggu Kirim ke Warm</h1>
      <p className="text-sm text-gray-500 mb-4">
        Garapan berstatus Selesai/Batal berhenti dulu di sini (masih di Hot) — cek dulu notanya sudah terkirim
        sebelum benar-benar dikirim ke arsip Warm.
      </p>

      <div className="flex flex-wrap items-center gap-2 mb-4">
        {user?.role !== 'toko' && (
          <select className="border rounded px-3 py-2 text-sm" value={filterToko} onChange={(e) => setFilterToko(e.target.value)}>
            <option value="Semua">Semua Toko</option>
            {daftarToko.map((kt) => <option key={kt} value={kt}>{kt}</option>)}
          </select>
        )}
        <span className="text-sm text-gray-500">{hasil.length} garapan menunggu</span>
        <div className="ml-auto flex items-center gap-2">
          {jumlahDipilih > 0 && (
            <button onClick={kirimTerpilih}
              className="bg-blue-600 text-white rounded px-3 py-2 text-xs font-medium hover:bg-blue-700">
              📤 Kirim {jumlahDipilih} Terpilih ke Warm
            </button>
          )}
        </div>
      </div>

      {hasil.length > 0 && (
        <label className="flex items-center gap-2 text-xs text-gray-500 mb-2">
          <input type="checkbox"
            checked={jumlahDipilih === hasil.length}
            onChange={(e) => toggleSemua(e.target.checked)} />
          Pilih semua
        </label>
      )}

      <div className="grid gap-2">
        {hasil.map((t) => (
          <div key={t.id} className="border rounded-lg p-3 flex items-center gap-3">
            <input type="checkbox" checked={!!pilihan[t.id]}
              onChange={(e) => setPilihan((p) => ({ ...p, [t.id]: e.target.checked }))} />
            <Link href={`/transaksi/${t.id}`} className="flex-1 min-w-0 hover:underline">
              <div className="font-semibold">{namaDenganSapaan(t.sapaan, t.namaPelanggan)}</div>
              <div className="text-xs text-gray-500">{t.kodeService} · {t.merk} · {t.kodeToko}</div>
            </Link>
            <span className={`text-xs px-2 py-0.5 rounded-full font-medium shrink-0 ${
              t.status === 'Selesai' ? 'bg-green-200 text-green-800' : 'bg-red-200 text-red-800'
            }`}>
              {t.status}
            </span>
            <span className="text-xs text-gray-400 shrink-0 hidden sm:inline">{t.tanggalDiambil}</span>
            <button onClick={() => kirimSatu(t)} disabled={!!mengirim[t.id]}
              className={`shrink-0 rounded px-3 py-1.5 text-xs font-medium ${
                mengirim[t.id]
                  ? 'bg-gray-100 text-gray-400 cursor-wait'
                  : 'bg-blue-600 text-white hover:bg-blue-700'
              }`}>
              {mengirim[t.id] ? 'Mengirim...' : '📤 Kirim ke Warm'}
            </button>
          </div>
        ))}
        {hasil.length === 0 && (
          <div className="text-center text-gray-400 py-8">Tidak ada garapan yang menunggu dikirim ke Warm.</div>
        )}
      </div>
    </div>
  )
}
