'use client'

// Operasional untuk akun toko (permintaan owner, 31 Des 2026): mencatat biaya &
// belanja stok yang dibayar toko dari kas Operasional dan Stok. Yang dibayar
// pusat tidak ditampilkan. Dimulai Jan 2027, sejak dipakai menghitung kas.
import { useEffect, useMemo, useState } from 'react'
import { collection, onSnapshot, query, where } from 'firebase/firestore'
import { db } from '@/lib/firebase'
import { bulanWIB } from '@/lib/tanggal'
import { MULAI_OPERASIONAL, NAMA_KAS_OPS, SUB_STNK, dibayarDari, kategoriToko } from '@/lib/operasional'
import OperasionalHp from './OperasionalHp'

const TANPA_TOKO = []

export default function OperasionalToko({ toko }) {
  const [bulan, setBulan] = useState(bulanWIB)
  const [data, setData] = useState({}) // { bulan, isi }
  const [kategori, setKategori] = useState([])
  const [gagal, setGagal] = useState(false)
  const mulai = bulanWIB() >= MULAI_OPERASIONAL

  useEffect(() => {
    if (!mulai) return
    return onSnapshot(collection(db, 'kategoriOperasional'), (s) => setKategori(s.docs.map((d) => ({ id: d.id, ...d.data() })).filter(kategoriToko).map((k) => ({ ...k, sub: (k.sub || []).filter((n) => n !== SUB_STNK) }))), () => setGagal(true))
  }, [mulai])
  // Hemat read: hanya bulan yang sedang dilihat.
  useEffect(() => {
    if (!mulai) return
    return onSnapshot(query(collection(db, 'biayaOperasional'), where('tanggal', '>=', `${bulan}-01`), where('tanggal', '<=', `${bulan}-31`)),
      (s) => { setData({ bulan, isi: s.docs.map((d) => ({ id: d.id, ...d.data() })) }); setGagal(false) }, () => setGagal(true))
  }, [mulai, bulan])
  const biaya = useMemo(() => (data.bulan === bulan ? data.isi.filter((b) => b.kodeToko === toko && dibayarDari(b) === 'toko') : null), [data, bulan, toko])

  if (!mulai) return <p className="px-6 py-16 text-center text-sm text-gray-500">Pencatatan biaya dari kas {NAMA_KAS_OPS} dimulai 1 Januari 2027.</p>
  return (
    <>
      {gagal && <p className="mx-3 mt-3 px-3 py-2 rounded-lg bg-red-50 text-[13px] text-red-700">Data gagal dimuat. Periksa koneksi, lalu buka ulang halaman ini.</p>}
      <OperasionalHp tokoSendiri={toko} daftarBiaya={biaya} daftarKategori={kategori} daftarToko={TANPA_TOKO}
        toko={toko} setToko={() => {}} bulan={bulan} setBulan={setBulan} />
    </>
  )
}
