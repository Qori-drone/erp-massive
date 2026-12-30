// Pemasukan pribadi owner yang datang dari halaman lain (tidak dicatat dua kali):
//   - gaji owner        : Pengambilan Gaji, penerima "Keluarga Qori" (mulai 2027)
//   - bunga SeaBank     : `pribadiBungaSeabank/{YYYY-MM}` { bulan, hari: { '01': { Qori: n, Hanna: n } } }
//   - kursus privat     : uang yang sudah dibayar peserta, `pribadiPeserta`
//     { nama, noHp, alamat, kursusId, kursusNama, biaya, tanggalMulai, tanggalSelesai,
//       keterangan, bayar: { [id]: { nominal, tanggal, jam } } }
// Anak magang LPK tidak ada di sini: gratis, dibayar lewat bagi hasil margin yang
// lebih rendah, dan disimpan sebagai staf (koleksi `karyawan`).
import { useEffect, useMemo, useState } from 'react'
import { db } from '@/lib/firebase'
import { collection, onSnapshot, query, where } from 'firebase/firestore'
import { BULAN_MULAI, ID_OWNER } from '@/lib/uangToko'

export const PEMILIK_SEABANK = ['Qori', 'Hanna']
export const BUNGA_SEABANK = 'Bunga SeaBank'
export const BUNGA_DEPOSITO = 'Bunga Deposito'
export const KURSUS = 'Kursus Privat'
const angka = (x) => Number(x) || 0

export const totalBayar = (p) => Object.values(p.bayar || {}).reduce((s, b) => s + angka(b.nominal), 0)
export const totalHari = (h) => PEMILIK_SEABANK.reduce((s, o) => s + angka(h?.[o]), 0)
// Bunga deposito sebulan / beberapa bulan dari persen per tahun.
export const hitungBunga = (pokok, persen, bulan) => Math.round((angka(pokok) * angka(persen) * angka(bulan)) / 1200)

export const susunOtomatis = ({ gaji, seabank, peserta }) => [
  ...gaji.filter((a) => a.tanggal >= `${BULAN_MULAI}-01`).map((a) => ({ id: a.id, tanggal: a.tanggal, dicatatPada: a.dicatatPada, nominal: angka(a.nominal), kategori: 'Gaji Toko', keterangan: a.keterangan || '', metode: 'Dari Pengambilan Gaji', halaman: '/pengambilan-gaji' })),
  // Masuk dini hari, jadi selalu sebelum kas hari itu dicatat.
  ...seabank.flatMap((d) => Object.entries(d.hari || {}).map(([h, x]) => ({ id: `sb-${d.id}-${h}`, tanggal: `${d.id}-${h}`, jam: '00:00', nominal: totalHari(x), kategori: BUNGA_SEABANK, keterangan: '', ringkas: true })).filter((x) => x.nominal)),
  ...peserta.flatMap((p) => Object.entries(p.bayar || {}).map(([id, b]) => ({ id: `${p.id}-${id}`, tanggal: b.tanggal, jam: b.jam, nominal: angka(b.nominal), kategori: KURSUS, keterangan: p.nama, metode: p.kursusNama, halaman: '/pribadi/peserta' }))),
]

const isi = (s) => s.docs.map((d) => ({ id: d.id, ...d.data() }))
// null = masih dimuat.
export function usePemasukanOtomatis(aktif, onGagal) {
  const [data, setData] = useState({})
  useEffect(() => {
    if (!aktif) return
    const taruh = (k) => (s) => setData((x) => ({ ...x, [k]: isi(s) }))
    const lepas = [
      onSnapshot(query(collection(db, 'ambilGaji'), where('idKaryawan', '==', ID_OWNER)), taruh('gaji'), onGagal),
      onSnapshot(collection(db, 'pribadiBungaSeabank'), taruh('seabank'), onGagal),
      onSnapshot(collection(db, 'pribadiPeserta'), taruh('peserta'), onGagal),
    ]
    return () => lepas.forEach((u) => u())
  }, [aktif, onGagal])
  return useMemo(() => (data.gaji && data.seabank && data.peserta ? { daftar: susunOtomatis(data), seabank: data.seabank } : null), [data])
}
