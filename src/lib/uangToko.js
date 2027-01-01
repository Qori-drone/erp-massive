// Uang toko yang dipegang owner (permintaan owner, 31 Des 2026). Toko belum
// punya rekening sendiri, jadi uangnya dianggap titipan "Toko Q-TECH" dan
// dihitung otomatis mulai 1 Jan 2027 dari saldo 0:
//   + setoran, omset non-cash, tutup buku Operasional dan Stok
//   − modal TF, modal susuk, titipan Operasional dan Stok, operasional yang dibayar dari pusat (termasuk
//     stok & angsuran; yang dibayar toko sudah lewat titipannya, lib/operasional.js),
//     gaji tim, gaji owner ("Keluarga Qori")
// Saldo minus = toko sedang memakai uang owner.
//
// Omset non-cash & modal TF tidak punya jam/tanggal uangnya bergerak, jadi
// nilainya disimpan di catatan kas saat disimpan (`tokoRekap`). Sisanya dihitung
// dari tanggalnya (dan jamnya, kalau dicatat di hari yang sama), jadi catatan yang
// disusulkan tetap masuk di harinya.
//
// Hemat read: gaji hanya didengarkan bulan ini + bulan lalu.
// Bulan yang lebih lama diringkas sekali ke `pribadiToko/bulanan`. Nilai rekap
// sebelum 2027 ada di `pribadiToko/awal`, supaya unit lama yang baru diambil /
// diklaim garansi tidak terhitung lagi sebagai uang baru.
import { useEffect, useMemo, useState } from 'react'
import { db } from '@/lib/firebase'
import { collection, doc, getDoc, getDocs, onSnapshot, query, setDoc, where } from 'firebase/firestore'
import { bulanWIB, tanggalWIB } from '@/lib/tanggal'
import { waktuCatatan } from '@/lib/kasPribadi'
import { KATEGORI_KUR, sisaKur } from '@/lib/kur'

export const TOKO = 'QT'
export const NAMA_TOKO = 'Toko Q-TECH'
export const BULAN_MULAI = '2027-01'
export const ID_OWNER = 'keluarga-qori' // penerima gaji owner di Pengambilan Gaji
const BLM = 'BlmDiambil'

const angka = (x) => Number(x) || 0
const total = (l) => l.reduce((s, x) => s + x.n, 0)
export const geser = (b, n) => { const [y, m] = b.split('-').map(Number); const i = y * 12 + m - 1 + n; return `${Math.floor(i / 12)}-${String((i % 12) + 1).padStart(2, '0')}` }
const daftarBulan = (dari, sampai) => { const l = []; for (let b = dari; b <= sampai; b = geser(b, 1)) l.push(b); return l }

// Kelompok baris rincian, urut tampil.
export const BARIS = [
  ['setoran', 'Setoran toko', 1], ['nonCash', 'Omset non-cash', 1], ['tutupBuku', 'Tutup buku Ops & Stok', 1],
  ['modalTF', 'Modal & biaya mitra TF', -1], ['modalSusuk', 'Modal susuk', -1], ['titipOps', 'Titip Operasional dan Stok', -1], ['operasional', 'Operasional dari Massive', -1],
  ['gaji', 'Gaji tim', -1], ['gajiOwner', 'Gaji Anda', -1],
]
const TANDA = Object.fromEntries(BARIS.map(([k, , t]) => [k, t]))
const BERTANGGAL = ['gaji', 'gajiOwner']

// Catatan gaji -> [{ k, tanggal, n, t? }]. t = jamnya
// ikut dihitung (uang pindah ke owner, harus searah dengan catatan masuknya).
export const uraiBertanggal = ({ ambilGaji }) => [
  ...ambilGaji.map((a) => (a.idKaryawan === ID_OWNER ? { k: 'gajiOwner', tanggal: a.tanggal, n: angka(a.nominal), t: waktuCatatan(a) } : { k: 'gaji', tanggal: a.tanggal, n: angka(a.nominal), nama: a.nama })),
]
const isiRekap = (k, dok, awal) => dok.filter((d) => d.kodeToko === TOKO).flatMap((d) => Object.entries(d)
  .filter(([id, v]) => id !== 'total' && v && typeof v === 'object')
  .map(([id, v]) => ({ k, bulan: d.bulan, tanggal: v.tanggalDiambil || '', n: angka(v.nominal) - angka(awal?.[id]), nama: id.split('-').slice(3).join('-') })).filter((x) => x.n))
// Jam uangnya berpindah: dipakai hanya kalau dicatat di hari yang sama. Catatan susulan
// (atau lama, tanpa jam) berlaku sejak awal harinya.
const jamDicatat = (v) => (v.dicatat && tanggalWIB(new Date(v.dicatat)) === v.tanggal ? Date.parse(v.dicatat) : undefined)
const isiSetoran = (k, dok) => dok.filter((d) => d.kodeToko === TOKO).flatMap((d) => Object.values(d)
  .filter((v) => v && typeof v === 'object').map((v) => ({ k, bulan: d.bulan, tanggal: v.tanggal, n: angka(v.nominal), t: jamDicatat(v) })))

const isiOperasional = (dok) => dok.filter((d) => d.kodeToko === TOKO).flatMap((d) => Object.values(d)
  .filter((v) => v?.pusat).map((v) => ({ k: 'operasional', bulan: d.bulan, tanggal: v.tanggal, n: angka(v.pusat), nama: v.kategori, t: jamDicatat(v) })))

// data: { omsetTF, modalTF, setoran, susuk, belanja, tutupBuku, operasional, ambilGaji, awal, bulanan }
export const hitungUangToko = (data, bulanIni) => {
  const jendela = [BULAN_MULAI, geser(bulanIni, -1)].sort()[1] // bulan tertua yang rinciannya dibaca
  const rekap = [...isiRekap('nonCash', data.omsetTF, data.awal?.omsetTF), ...isiRekap('modalTF', data.modalTF, data.awal?.modalTF)]
  const bertanggal = [
    ...isiSetoran('setoran', data.setoran), ...isiSetoran('tutupBuku', data.tutupBuku), ...isiSetoran('modalSusuk', data.susuk), ...isiSetoran('titipOps', data.belanja),
    ...isiOperasional(data.operasional),
    ...uraiBertanggal(data).filter((x) => x.tanggal >= `${jendela}-01`),
    ...daftarBulan(BULAN_MULAI, geser(jendela, -1)).flatMap((b) => BERTANGGAL.map((k) => ({ k, tanggal: `${b}-28`, n: angka(data.bulanan?.[b]?.[k]) }))),
  ].filter((x) => x.n)
  const bersih = (l) => l.reduce((s, x) => s + TANDA[x.k] * x.n, 0)
  const bulanDari = (x) => (x.bulan === BLM ? bulanIni : x.bulan || x.tanggal.slice(0, 7))
  const semua = [...rekap, ...bertanggal]
  const tokoRekap = bersih(rekap)
  const bayarKur = bertanggal.filter((x) => x.k === 'operasional' && x.nama === KATEGORI_KUR)
  return {
    tokoRekap,
    // Sisa hutang KUR pada tanggal itu (angsurannya dibayar dari uang toko).
    kurPada: (tanggal) => sisaKur(bayarKur, tanggal),
    saldo: bersih(semua),
    // Saldo toko saat kas r dicatat.
    pada: (r) => {
      if (r.tanggal < `${BULAN_MULAI}-01`) return 0
      if (r.tanggal < `${jendela}-01` && r.tokoSaldo !== undefined) return r.tokoSaldo
      const t = Date.parse(r.dicatatPada)
      return (r.tokoRekap ?? tokoRekap) + bersih(bertanggal.filter((x) => (x.t ? x.t <= t : x.tanggal <= r.tanggal)))
    },
    sebulan: (b) => {
      const isi = semua.filter((x) => bulanDari(x) === b)
      return {
        awal: bersih(semua.filter((x) => bulanDari(x) < b)),
        akhir: bersih(semua.filter((x) => bulanDari(x) <= b)),
        baris: BARIS.map(([k, label, tanda]) => { const l = isi.filter((x) => x.k === k); return { k, label, nilai: tanda * total(l), rincian: b < jendela && BERTANGGAL.includes(k) ? [] : l.map((x) => ({ ...x, n: tanda * x.n })).sort((a, c) => (c.tanggal || '9').localeCompare(a.tanggal || '9')) } }).filter((x) => x.nilai),
      }
    },
  }
}

const REKAP = { omsetTF: 'rekapOmsetTF', modalTF: 'rekapModalTF', setoran: 'rekapSetoran', susuk: 'rekapModalSusuk', belanja: 'rekapModalBelanja', tutupBuku: 'rekapTutupBuku', operasional: 'rekapOperasional' }
const CATATAN = { ambilGaji: 'ambilGaji' }
const isi = (s) => s.docs.map((d) => ({ id: d.id, ...d.data() }))

// Bulan yang sudah lewat dari jendela diringkas sekali, lalu disimpan.
const ringkasBulanLama = async (jendela) => {
  const snap = await getDoc(doc(db, 'pribadiToko', 'bulanan'))
  const ada = snap.exists() ? snap.data() : {}
  const kurang = daftarBulan(BULAN_MULAI, geser(jendela, -1)).filter((b) => !ada[b])
  if (!kurang.length) return ada
  const baru = {}
  for (const b of kurang) {
    const [ambilGaji] = await Promise.all(Object.values(CATATAN).map(async (k) => isi(await getDocs(query(collection(db, k), where('tanggal', '>=', `${b}-01`), where('tanggal', '<=', `${b}-31`))))))
    const l = uraiBertanggal({ ambilGaji })
    baru[b] = Object.fromEntries(BERTANGGAL.map((k) => [k, total(l.filter((x) => x.k === k))]))
  }
  await setDoc(doc(db, 'pribadiToko', 'bulanan'), baru, { merge: true })
  return { ...ada, ...baru }
}

// null = masih dimuat.
export function useUangToko(aktif, onGagal) {
  const [data, setData] = useState({})
  const bulanIni = bulanWIB()
  useEffect(() => {
    if (!aktif) return
    const jendela = [BULAN_MULAI, geser(bulanIni, -1)].sort()[1]
    const taruh = (k) => (s) => setData((x) => ({ ...x, [k]: isi(s) }))
    // 'BlmDiambil' > '2027-01' menurut abjad, jadi ikut terambil.
    const lepas = [
      ...Object.entries(REKAP).map(([k, kol]) => onSnapshot(query(collection(db, kol), where('bulan', '>=', BULAN_MULAI)), taruh(k), onGagal)),
      ...Object.entries(CATATAN).map(([k, kol]) => onSnapshot(query(collection(db, kol), where('tanggal', '>=', `${jendela}-01`)), taruh(k), onGagal)),
    ]
    getDoc(doc(db, 'pribadiToko', 'awal')).then((s) => setData((x) => ({ ...x, awal: s.exists() ? s.data() : {} }))).catch(onGagal)
    ringkasBulanLama(jendela).then((bulanan) => setData((x) => ({ ...x, bulanan }))).catch(onGagal)
    return () => lepas.forEach((u) => u())
  }, [aktif, bulanIni, onGagal])
  return useMemo(() => {
    if (!['awal', 'bulanan', ...Object.keys(REKAP), ...Object.keys(CATATAN)].every((k) => data[k])) return null
    return hitungUangToko(data, bulanIni)
  }, [data, bulanIni])
}
