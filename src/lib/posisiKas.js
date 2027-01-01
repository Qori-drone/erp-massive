// Uang cash yang seharusnya ada di laci toko sekarang, dari rekap bulanan
// (lib/arusKas.js). Dipakai Kas Terkini toko & Kekayaan Toko.
import { useEffect, useMemo, useState } from 'react'
import { db } from '@/lib/firebase'
import { collection, onSnapshot, query, where } from 'firebase/firestore'
import { BULAN_AWAL } from '@/app/_gaji/umum'
import { geserBulan } from '@/app/pribadi/_ui/umum'
import { hitungArusKas } from '@/lib/arusKas'
import { dengarSetoran } from '@/lib/setoran'
import { bulanWIB } from '@/lib/tanggal'

const KOLEKSI = ['rekapOmsetCash', 'rekapModalCash', 'rekapOperasional']

// Uang yang seharusnya ada sekarang: { susuk, belanja } | null (memuat).
export function useSeharusnya(toko) {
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
  return { posisi, gagal, omsetCash }
}
