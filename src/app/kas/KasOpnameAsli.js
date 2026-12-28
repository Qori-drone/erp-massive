'use client'

import { tanggalWIB, tanggalWIBMundur, jamWIB, formatTanggalID } from '@/lib/tanggal'
import { useState, useEffect } from 'react'
import { db } from '@/lib/firebase'
import { dbWarm } from '@/lib/firebase-warm'
import { useAuth } from '@/lib/auth'
import {
  collection,
  addDoc,
  onSnapshot,
  query,
  orderBy,
  where,
  getDocs,
  doc,
  deleteDoc,
} from 'firebase/firestore'

// "key" wajib unik per baris — dulu dipakai "nilai" langsung sebagai key state,
// tapi Kertas 1000 & Koin 1000 sama-sama nilai 1000 jadi berbagi satu field
// (isi salah satu ikut mengisi yang lain). "nilai" tetap dipakai untuk hitung total Rp.
const DENOMINASI = [
  { key: 'kertas100000', label: 'Kertas', nilai: 100000 },
  { key: 'kertas75000', label: 'Kertas', nilai: 75000 },
  { key: 'kertas50000', label: 'Kertas', nilai: 50000 },
  { key: 'kertas20000', label: 'Kertas', nilai: 20000 },
  { key: 'kertas10000', label: 'Kertas', nilai: 10000 },
  { key: 'kertas5000', label: 'Kertas', nilai: 5000 },
  { key: 'kertas2000', label: 'Kertas', nilai: 2000 },
  { key: 'kertas1000', label: 'Kertas', nilai: 1000 },
  { key: 'koin1000', label: 'Koin', nilai: 1000 },
  { key: 'koin500', label: 'Koin', nilai: 500 },
  { key: 'koin200', label: 'Koin', nilai: 200 },
  { key: 'koin100', label: 'Koin', nilai: 100 },
]

const defaultDenominasi = () =>
  DENOMINASI.reduce((acc, d) => { acc[d.key] = ''; return acc }, {})

// Patokan tanggal = WIB, apa pun zona waktu perangkat — lihat src/lib/tanggal.js.
const tanggalLokal = (date = new Date()) => tanggalWIB(date)

// Qty yang sudah diisi disimpan ke localStorage supaya TIDAK hilang saat
// halaman di-reload/pindah tab — hanya hilang kalau dihapus manual oleh user.
// PENTING: key-nya wajib disisipi kodeToko, karena satu komputer/browser bisa
// dipakai gantian oleh toko yang berbeda — kalau key-nya sama-rata (global),
// Qty yang diisi untuk toko A masih tersisa & ikut muncul saat pindah ke toko B.
const LS_KEY_UMUM = (kodeToko) => `kasOpname_denomUmum_${kodeToko || 'default'}`
const LS_KEY_MBS = (kodeToko) => `kasOpname_denomSparepart_${kodeToko || 'default'}`

const muatDenomTersimpan = (key) => {
  if (typeof window === 'undefined') return defaultDenominasi()
  try {
    const saved = window.localStorage.getItem(key)
    if (!saved) return defaultDenominasi()
    return { ...defaultDenominasi(), ...JSON.parse(saved) }
  } catch {
    return defaultDenominasi()
  }
}

const hitungTotal = (denom) =>
  DENOMINASI.reduce((sum, d) => sum + (Number(denom[d.key]) || 0) * d.nilai, 0)

const formatRp = (n) => 'Rp ' + (n || 0).toLocaleString('id-ID')

const selisihLabel = (n) => {
  if (n === 0) return { label: 'Pas', color: 'text-green-600' }
  if (n > 0) return { label: `Lebih ${formatRp(Math.abs(n))}`, color: 'text-blue-600' }
  return { label: `Kurang ${formatRp(Math.abs(n))}`, color: 'text-red-600' }
}

// Komponen kecil untuk menampilkan uang di dalam kolom tabel: "Rp" mepet kiri,
// angkanya mepet kanan, supaya rapi & sejajar antar baris.
const Uang = ({ n, prefix = '', className = '' }) => (
  <span className={`flex justify-between w-full ${className}`}>
    <span>{prefix}Rp</span>
    <span>{(n || 0).toLocaleString('id-ID')}</span>
  </span>
)

// PENTING: TabelDenominasi & RincianDenom sengaja didefinisikan di LUAR komponen
// KasOpname (top-level), bukan di dalamnya. Kalau didefinisikan di dalam, setiap
// kali KasOpname re-render (misal tiap kali Qty diketik → setDenom → re-render),
// fungsi ini dibuat ulang jadi komponen dengan identitas baru — React lalu
// meng-unmount lalu mount ulang <input> di dalamnya, sehingga fokus hilang dan
// user harus klik lagi setiap habis mengetik 1 digit. Ditaruh di top-level supaya
// identitas komponennya stabil antar render dan <input> tidak pernah di-remount.
const TabelDenominasi = ({ title, denom, setDenom, seharusnya, readOnly = false }) => {
  const total = hitungTotal(denom)
  const selisih = total - seharusnya
  let jenisLama = null

  return (
    <div className="w-[336px] max-md:w-full shrink-0">
      <div className="flex justify-between items-baseline mb-1.5 max-md:flex-wrap max-md:gap-x-2">
        <p className="font-semibold text-gray-700 text-sm">{title}</p>
        <p className="text-xs text-gray-400">Seharusnya <span className="text-gray-600 font-medium">{formatRp(seharusnya)}</span></p>
      </div>

      <table className="w-[336px] max-md:w-full text-xs max-md:text-[13px] border border-gray-200">
        <colgroup>
          <col className="w-[100px] max-md:w-[34%]" />
          <col className="w-14 max-md:w-[22%]" />
          <col className="w-[130px] max-md:w-[44%]" />
        </colgroup>
        <thead>
          <tr className="bg-gray-50 text-gray-500">
            <th className="border border-gray-200 py-1">Nominal</th>
            <th className="border border-gray-200 py-1">Qty</th>
            <th className="border border-gray-200 py-1">Jumlah</th>
          </tr>
        </thead>
        <tbody>
          {DENOMINASI.map((d) => {
            const qty = Number(denom[d.key]) || 0
            const jumlah = qty * d.nilai
            const kosong = qty === 0
            const gantiJenis = d.label !== jenisLama
            jenisLama = d.label
            return (
              <tr key={d.key} className={gantiJenis ? 'border-t-2 border-t-gray-300' : ''}>
                <td className={`border border-gray-200 px-1.5 py-1 ${kosong ? 'text-gray-300' : ''}`}>
                  <Uang n={d.nilai} />
                </td>
                <td className="border border-gray-200 px-1">
                  <input
                    type="number" min="0" inputMode="numeric"
                    value={denom[d.key] == null || Number(denom[d.key]) === 0 ? '' : denom[d.key]}
                    onChange={(e) => setDenom((prev) => ({
                      ...prev, [d.key]: e.target.value
                    }))}
                    readOnly={readOnly}
                    disabled={readOnly}
                    className={`w-full text-center border border-gray-200 rounded py-0.5 max-md:py-1 text-xs focus:border-blue-400 focus:outline-none ${readOnly ? 'bg-gray-100 text-gray-400 cursor-not-allowed' : ''}`}
                  />
                </td>
                <td className={`border border-gray-200 px-1.5 py-1 text-right ${kosong ? 'text-gray-300' : ''}`}>
                  {kosong ? '-' : <Uang n={jumlah} />}
                </td>
              </tr>
            )
          })}
          <tr className="font-semibold bg-gray-50">
            <td colSpan={2} className="border border-gray-200 px-1.5 py-1.5">Total</td>
            <td className="border border-gray-200 px-1.5 py-1.5 text-right">
              <Uang n={total} />
            </td>
          </tr>
          <tr className={selisih === 0 ? 'bg-green-50' : selisih > 0 ? 'bg-blue-50' : 'bg-red-50'}>
            <td colSpan={2} className="border border-gray-200 px-1.5 py-1.5 font-semibold">Selisih</td>
            <td className={`border border-gray-200 px-1.5 py-1.5 text-right font-bold ${selisihLabel(selisih).color}`}>
              {selisihLabel(selisih).label}
            </td>
          </tr>
        </tbody>
      </table>
    </div>
  )
}

// Rincian lembaran uang untuk 1 record laporan (riwayat) — hanya ditampilkan
// saat kartu di-expand, supaya kartu laporan sehari-hari ringkas & fokus ke
// status Pas/Tidak Pas saja.
const RincianDenom = ({ title, denom, total }) => {
  const d = denom || {}
  const adaIsi = DENOMINASI.some((x) => Number(d[x.key]) > 0)
  return (
    <div className="bg-gray-50 rounded p-2.5">
      <p className="font-semibold text-gray-600 mb-1.5">{title}</p>
      {!adaIsi ? (
        <p className="text-gray-400 italic">Tidak ada data lembaran.</p>
      ) : (
        <div className="flex flex-col gap-0.5">
          {DENOMINASI.filter((x) => Number(d[x.key]) > 0).map((x) => (
            <div key={x.key} className="flex justify-between">
              <span className="text-gray-400">{x.label} {formatRp(x.nilai)}</span>
              <span>{Number(d[x.key])}x = {formatRp(Number(d[x.key]) * x.nilai)}</span>
            </div>
          ))}
        </div>
      )}
      <div className="flex justify-between border-t pt-1 mt-1 font-medium">
        <span className="text-gray-500">Total Fisik</span>
        <span>{formatRp(total)}</span>
      </div>
    </div>
  )
}

const URUTAN_JABATAN = ['CS', 'Helper', 'Teknisi', 'Owner']
const urutkanKaryawan = (list) => [...list].sort((a, b) => {
  const ia = URUTAN_JABATAN.indexOf(a.jabatan)
  const ib = URUTAN_JABATAN.indexOf(b.jabatan)
  return (ia === -1 ? URUTAN_JABATAN.length : ia) - (ib === -1 ? URUTAN_JABATAN.length : ib)
})

const formKosong = {
  kodeToko: '',
  karyawan: '',
  keterangan: '',
}

export default function KasOpnameAsli() {
  const { user } = useAuth()
  const tokoLogin = user?.role === 'toko' ? user.kodeToko : null
  // Selain login toko (owner/manajemen), tidak boleh mengisi Qty — mereka cuma
  // boleh melihat (misal untuk mengecek toko lain / rekap Semua Toko).
  const bisaEditQty = !!tokoLogin

  const [daftarKas, setDaftarKas] = useState([])
  const [daftarToko, setDaftarToko] = useState([])
  const [daftarKaryawan, setDaftarKaryawan] = useState([])
  const [form, setForm] = useState(formKosong)
  const [tokoDefault, setTokoDefault] = useState('')
  const [denomUmum, setDenomUmum] = useState(() => muatDenomTersimpan(LS_KEY_UMUM(tokoLogin)))
  const [denomSparepart, setDenomSparepart] = useState(() => muatDenomTersimpan(LS_KEY_MBS(tokoLogin)))
  const [filterToko, setFilterToko] = useState('Semua')
  const [totalCashHariIni, setTotalCashHariIni] = useState(0)
  const [totalModalCashHariIni, setTotalModalCashHariIni] = useState(0)
  const [expandedId, setExpandedId] = useState(null)
  const [daftarSetoran, setDaftarSetoran] = useState([])
  const [daftarModalPusat, setDaftarModalPusat] = useState([])

  useEffect(() => {
    const unsubToko = onSnapshot(collection(db, 'toko'), (snapshot) => {
      const data = snapshot.docs.map((doc) => ({ id: doc.id, ...doc.data() }))
      setDaftarToko(data)
      if (data.length > 0) {
        setTokoDefault(data[0].kode)
        setForm((f) => ({
          ...f,
          // Posisi login toko: toko-nya sudah pasti, jangan biarkan dropdown
          // manual menimpanya. Selain itu (owner/manajemen) baru dipilih bebas.
          kodeToko: tokoLogin || (f.kodeToko === '' ? data[0].kode : f.kodeToko)
        }))
      }
    })

    const unsubKaryawan = onSnapshot(collection(db, 'karyawan'), (snapshot) => {
      setDaftarKaryawan(snapshot.docs.map((d) => ({ id: d.id, ...d.data() })))
    })

    const unsubKas = onSnapshot(
      query(collection(db, 'kasOpname'), orderBy('tanggal', 'desc')),
      (snapshot) => {
        setDaftarKas(snapshot.docs.map((doc) => ({ id: doc.id, ...doc.data() })))
      }
    )

    // Setoran & Modal dari Pusat dipakai untuk hitung Ringkasan Otomatis
    // (Seharusnya) — datanya sendiri sekarang diinput/dilihat di halaman
    // Setoran & Modal yang terpisah, tapi tetap dipakai di sini untuk hitungan.
    const unsubSetoran = onSnapshot(
      query(collection(db, 'setoran'), orderBy('tanggal', 'desc')),
      (snapshot) => {
        setDaftarSetoran(snapshot.docs.map((doc) => ({ id: doc.id, ...doc.data() })))
      }
    )

    const unsubModal = onSnapshot(
      query(collection(db, 'modalPusat'), orderBy('tanggal', 'desc')),
      (snap) => {
        setDaftarModalPusat(snap.docs.map((d) => ({ id: d.id, ...d.data() })))
      }
    )

    return () => { unsubToko(); unsubKaryawan(); unsubKas(); unsubSetoran(); unsubModal() }
  }, [])

  // Posisi login toko: begitu data user selesai dimuat (bisa telat sedikit dari
  // render pertama), paksa toko form ikut toko login-nya, tidak bisa diganti.
  // Filter Laporan juga ikut dikunci ke toko sendiri — antar toko tidak boleh
  // saling lihat data kas opname toko lain.
  useEffect(() => {
    if (tokoLogin) {
      setForm((f) => ({ ...f, kodeToko: tokoLogin }))
      setFilterToko(tokoLogin)
    }
  }, [tokoLogin])

  // Default karyawan: kalau isian karyawan saat ini bukan bagian dari toko yang
  // sedang aktif (ganti toko, atau belum diisi sama sekali), pilihkan otomatis
  // CS-nya toko itu. Kalau tokonya tidak punya CS, karyawan seadanya saja (yang
  // pertama di daftar) — dan kalau memang tidak ada karyawan sama sekali, dikosongkan.
  useEffect(() => {
    const karyawanToko = daftarKaryawan.filter((k) => k.kodeToko === form.kodeToko)
    if (karyawanToko.length === 0) return
    const namaKaryawan = (k) => k.namaPanggilan || k.nama
    const masihValid = karyawanToko.some((k) => namaKaryawan(k) === form.karyawan)
    if (form.karyawan && masihValid) return
    const cs = karyawanToko.find((k) => k.jabatan === 'CS')
    setForm((f) => ({ ...f, karyawan: namaKaryawan(cs || karyawanToko[0]) }))
  }, [daftarKaryawan, form.kodeToko])

  useEffect(() => {
    if (!form.kodeToko) return
    const hitung = async () => {
      // Ringkasan Otomatis sekarang lifetime (akumulasi sejak awal, bukan per
      // bulan/hari) — jadi TIDAK ada filter tanggal sama sekali di sini.
      // PENTING soal kuota Firestore: JANGAN ambil seluruh koleksi transaksi
      // (sudah 2500+ dokumen) lalu difilter di klien — difilter di server
      // pakai where kodeToko, sama seperti perbaikan di halaman Transaksi.
      //
      // PENTING #2: garapan yang sudah Selesai/Batal otomatis PINDAH dari Hot
      // ke Warm (lihat pindahKeWarm) — kalau cuma baca Hot, bayarCash/modalCash
      // dari hampir semua garapan yang sudah tuntas jadi hilang total dari
      // hitungan "Seharusnya" (Hot cuma menyisakan garapan yang masih aktif).
      // Makanya di sini SENGAJA baca Hot & Warm sekaligus lalu digabung. Cold
      // (arsip tahun sebelumnya) sengaja TIDAK diikutkan — selain kuota
      // bacanya rawan habis, data Cold itu dari sebelum alur kas-opname ini
      // ada, jadi asumsinya sudah direkonsiliasi lewat opname manual dulu.
      // Mode "Semua Toko": jangan filter kodeToko sama sekali, ambil seluruh
      // koleksi transaksi (Hot & Warm) lalu jumlahkan lintas toko.
      const semuaToko = form.kodeToko === 'Semua'
      const [snapTrxHot, snapTrxWarm] = await Promise.all([
        getDocs(semuaToko
          ? collection(db, 'transaksi')
          : query(collection(db, 'transaksi'), where('kodeToko', '==', form.kodeToko))),
        getDocs(semuaToko
          ? collection(dbWarm, 'transaksi')
          : query(collection(dbWarm, 'transaksi'), where('kodeToko', '==', form.kodeToko))),
      ])
      const trxSemua = [
        ...snapTrxHot.docs.map((d) => ({ id: d.id, sumber: 'hot', ...d.data() })),
        ...snapTrxWarm.docs.map((d) => ({ id: d.id, sumber: 'warm', ...d.data() })),
      ]

      const totalCash = trxSemua.reduce((s, t) => s + (t.bayarCash || 0), 0)
      setTotalCashHariIni(totalCash)

      let totalModalCash = 0
      await Promise.all(trxSemua.map(async (trx) => {
        const dbSumber = trx.sumber === 'warm' ? dbWarm : db
        const snapPek = await getDocs(
          collection(dbSumber, 'transaksi', trx.id, 'pekerjaan')
        )
        snapPek.docs.forEach((d) => {
          totalModalCash += (d.data().modalCash || 0)
        })
      }))
      setTotalModalCashHariIni(totalModalCash)
    }
    hitung()
  }, [form.kodeToko])

  const handleChange = (e) => {
    setForm((f) => ({ ...f, [e.target.name]: e.target.value }))
  }

  // Jumlahkan Qty semua toko per denominasi — dipakai saat "Semua Toko" dipilih.
  const jumlahkanDenomSemuaToko = (lsKeyFn) => {
    const hasil = defaultDenominasi()
    daftarToko.forEach((t) => {
      const denomToko = muatDenomTersimpan(lsKeyFn(t.kode))
      DENOMINASI.forEach((d) => {
        hasil[d.key] = (Number(hasil[d.key]) || 0) + (Number(denomToko[d.key]) || 0)
      })
    })
    return hasil
  }

  // Ganti toko (khusus owner/manajemen yang bisa pilih toko manual): muat ulang
  // Qty tersimpan milik toko yang baru dipilih, supaya tidak ketukar dengan toko lain.
  // Kalau "Semua Toko" dipilih, Qty adalah HASIL JUMLAH dari Qty semua toko
  // (bukan disimpan sendiri) — dan hanya login toko yang boleh mengisi Qty,
  // jadi mode ini otomatis read-only, lihat prop `readOnly` di TabelDenominasi.
  useEffect(() => {
    if (!form.kodeToko) return
    if (form.kodeToko === 'Semua') {
      setDenomUmum(jumlahkanDenomSemuaToko(LS_KEY_UMUM))
      setDenomSparepart(jumlahkanDenomSemuaToko(LS_KEY_MBS))
      return
    }
    setDenomUmum(muatDenomTersimpan(LS_KEY_UMUM(form.kodeToko)))
    setDenomSparepart(muatDenomTersimpan(LS_KEY_MBS(form.kodeToko)))
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [form.kodeToko, daftarToko])

  // Simpan isian Qty ke localStorage setiap berubah, supaya tetap ada
  // meskipun halaman di-reload — hilang hanya kalau dihapus manual.
  // Mode "Semua Toko" TIDAK disimpan (bukan Qty milik satu toko tertentu,
  // dan mode ini memang read-only, jadi tidak pernah berubah dari input user).
  useEffect(() => {
    if (!form.kodeToko || form.kodeToko === 'Semua') return
    window.localStorage.setItem(LS_KEY_UMUM(form.kodeToko), JSON.stringify(denomUmum))
  }, [denomUmum, form.kodeToko])

  useEffect(() => {
    if (!form.kodeToko || form.kodeToko === 'Semua') return
    window.localStorage.setItem(LS_KEY_MBS(form.kodeToko), JSON.stringify(denomSparepart))
  }, [denomSparepart, form.kodeToko])

  const today = tanggalLokal()

  // Ringkasan Otomatis sekarang LIFETIME: akumulasi semua transaksi/setoran/
  // modal pusat sejak awal (tanpa filter tanggal, tanpa cutoff "sejak opname
  // terakhir"). Ini sengaja dibuat berdiri sendiri (tidak menyambung dari fisik
  // opname sebelumnya) supaya tidak ada risiko dobel hitung — total ini murni
  // dihitung ulang dari nol setiap kali dari seluruh riwayat data mentah.
  const setoranHariIni = (kodeToko, jenis) =>
    daftarSetoran
      .filter((s) => (kodeToko === 'Semua' || s.kodeToko === kodeToko) && s.jenis === jenis)
      .reduce((sum, s) => sum + (s.jumlah || 0), 0)

  // PENTING: modal dari pusat baru boleh dihitung masuk kas toko kalau memang
  // SUDAH dikonfirmasi diterima toko (statusTerima) — kalau baru dikirim pusat
  // tapi belum dikonfirmasi, uangnya belum benar-benar ada di toko secara fisik,
  // jadi kalau ikut dihitung di sini "Seharusnya" akan meleset dari fisik asli.
  const modalPusatHariIni = (kodeToko, jenis) =>
    daftarModalPusat
      // dicatatToko: modal ini sudah disalin jadi catatan toko (koleksi
      // 'setoran', ikut dihitung di setoranHariIni) — jangan dihitung lagi.
      .filter((m) => (kodeToko === 'Semua' || m.kodeToko === kodeToko) && m.jenis === jenis && m.statusTerima === 'Sudah Diterima' && !m.dicatatToko)
      .reduce((sum, m) => sum + (m.jumlah || 0), 0)

  // Modal Susuk: dari setoran toko + dari pusat
  const modalSusukDariSetoran = setoranHariIni(form.kodeToko, 'Modal Susuk')
  const modalSusukDariPusat = modalPusatHariIni(form.kodeToko, 'Modal Susuk')
  const modalSusukHariIni = modalSusukDariSetoran + modalSusukDariPusat

  // MBS: dari setoran toko + dari pusat
  const mbsDariSetoran = setoranHariIni(form.kodeToko, 'MBS')
  const mbsDariPusat = modalPusatHariIni(form.kodeToko, 'MBS')
  const mbsHariIni = mbsDariSetoran + mbsDariPusat

  const setoranKeluar = setoranHariIni(form.kodeToko, 'Setoran')
  const tutupBukuMBS = setoranHariIni(form.kodeToko, 'Tutup Buku MBS')

  const fisikUmumNum = hitungTotal(denomUmum)
  const fisikSparepartNum = hitungTotal(denomSparepart)

  // Kas Susuk & Pemasukan (lifetime) = Modal Susuk + Cash transaksi - Setoran keluar
  const seharusnyaUmum = modalSusukHariIni + totalCashHariIni - setoranKeluar
  const selisihUmum = fisikUmumNum - seharusnyaUmum

  // Kas Modal Belanja Sp (lifetime) = Modal Belanja Sp masuk - Modal cash terpakai - Tutup Buku
  const seharusnyaSparepart = mbsHariIni - totalModalCashHariIni - tutupBukuMBS
  const selisihSparepart = fisikSparepartNum - seharusnyaSparepart

  const simpanKasOpname = async () => {
    await addDoc(collection(db, 'kasOpname'), {
      kodeToko: form.kodeToko,
      karyawan: form.karyawan,
      tanggal: today,
      jam: jamWIB(),
      modalSusukHariIni,
      modalSusukDariSetoran,
      modalSusukDariPusat,
      mbsHariIni,
      mbsDariSetoran,
      mbsDariPusat,
      setoranKeluar,
      tutupBukuMBS,
      totalCashHariIni,
      totalModalCashHariIni,
      seharusnyaUmum,
      seharusnyaSparepart,
      fisikUmum: fisikUmumNum,
      fisikSparepart: fisikSparepartNum,
      denomUmum,
      denomSparepart,
      selisihUmum,
      selisihSparepart,
      keterangan: form.keterangan,
      // Pakai Date.now() (bukan serverTimestamp()) supaya nilainya langsung
      // terisi saat itu juga, tidak "null" dulu sampai server konfirmasi —
      // serverTimestamp() sempat bikin urutan data yang baru saja disimpan
      // jadi tidak akurat karena nilainya belum sinkron sesaat setelah simpan.
      createdAt: Date.now(),
    })
    // Keterangan & keterangan lain dikosongkan lagi, tapi isian Qty denominasi
    // sengaja DIBIARKAN seperti semula (tidak direset) sesuai permintaan.
    setForm((f) => ({ ...formKosong, kodeToko: f.kodeToko, karyawan: f.karyawan }))
  }

  const hapusKasOpname = async (id) => {
    if (!window.confirm('Yakin hapus data kas opname ini? Tindakan ini tidak bisa dibatalkan.')) return
    await deleteDoc(doc(db, 'kasOpname', id))
  }

  // Laporan Kas Opname tidak perlu disimpan lama-lama — cukup 7 hari terakhir saja.
  const batasTanggal = tanggalWIBMundur(6)

  const namaToko = (kode) => daftarToko.find((t) => t.kode === kode)?.nama || kode

  const filtered = daftarKas
    .filter((k) => {
      const cocokToko = filterToko === 'Semua' || k.kodeToko === filterToko
      const cocok7Hari = k.tanggal >= batasTanggal
      return cocokToko && cocok7Hari
    })
    // Urutkan dari yang paling akhir diinput. Pakai createdAt (timestamp asli
    // saat disimpan) supaya urutannya selalu akurat walau tanggal & jam-nya
    // sama; data lama yang belum punya createdAt tetap jatuh ke bawah data
    // baru lewat fallback tanggal+jam.
    .sort((a, b) => {
      const waktuA = typeof a.createdAt === 'number' ? a.createdAt : 0
      const waktuB = typeof b.createdAt === 'number' ? b.createdAt : 0
      if (waktuA && waktuB) return waktuB - waktuA
      const tgl = (b.tanggal || '').localeCompare(a.tanggal || '')
      if (tgl !== 0) return tgl
      return (b.jam || '').localeCompare(a.jam || '')
    })

  // Panduan kemungkinan penyebab selisih — daftar spesifik per kartu & arah
  // selisihnya (Lebih/Kurang), bukan penjelasan umum.
  const saranSelisih = (kartu, n) => {
    if (kartu === 'umum') {
      return n > 0
        ? [
            'Salah tulis jumlah lembar kertas/koin uangnya',
            'Salah tulis nominal pemasukan service',
            'Salah tulis nominal Setoran ke Pusat',
            'Modal Susuk dari Pusat belum diklik "Konfirmasi"',
          ]
        : [
            'Uang hilang',
            'Salah tulis jumlah lembar kertas/koin uangnya',
            'Salah tulis nominal pemasukan service',
            'Salah tulis nominal Setoran ke Pusat',
          ]
    }
    return n > 0
      ? [
          'Salah tulis jumlah lembar kertas/koin uangnya',
          'Modal belanja cash salah tulis',
          'Modal Belanja Sp dari Pusat belum diklik "Konfirmasi"',
        ]
      : [
          'Uang hilang',
          'Salah tulis jumlah lembar kertas/koin uangnya',
          'Modal belanja cash salah tulis',
        ]
  }

  const selisihBadge = (n) => {
    if (n === 0) return 'bg-green-100 text-green-700'
    if (n > 0) return 'bg-blue-100 text-blue-700'
    return 'bg-red-100 text-red-700'
  }

  const formatTanggal = (str) => formatTanggalID(str, {
      weekday: 'long', year: 'numeric', month: 'long', day: 'numeric'
  })

  return (
    <div className="h-[calc(var(--layar)-52px)] flex flex-col overflow-hidden bg-gray-100 max-md:h-auto max-md:min-h-[calc(100dvh-52px)] max-md:overflow-visible">
      {/* HP: Input lalu Laporan bertumpuk ke bawah, halaman digulir biasa. */}
      <div className="flex-1 overflow-hidden flex gap-3 p-2 max-md:flex-col max-md:overflow-visible">

        {/* Input Kas Opname */}
        <div className="flex flex-col overflow-hidden bg-white rounded-xl shadow-sm shrink-0 w-[736px] max-md:w-full max-md:overflow-visible">
            <div className="px-3 py-2.5 border-b shrink-0 flex items-center justify-between gap-2">
              <p className="font-semibold text-sm">Input Kas Opname</p>
              {!tokoLogin && (
                <select name="kodeToko" value={form.kodeToko}
                  onChange={handleChange}
                  className="border rounded px-2.5 py-1.5 text-xs bg-white">
                  <option value="Semua">Semua Toko</option>
                  {daftarToko.map((t) => (
                    <option key={t.id} value={t.kode}>{t.nama}</option>
                  ))}
                </select>
              )}
            </div>
            <div className="p-2.5 flex flex-col gap-2">

              <div className="flex gap-4 max-md:flex-col max-md:gap-5">
                <TabelDenominasi
                  title="Kas Susuk & Pemasukan"
                  denom={denomUmum}
                  setDenom={setDenomUmum}
                  seharusnya={seharusnyaUmum}
                  readOnly={!bisaEditQty || form.kodeToko === 'Semua'}
                />
                <TabelDenominasi
                  title="Kas Modal Belanja Sp"
                  denom={denomSparepart}
                  setDenom={setDenomSparepart}
                  seharusnya={seharusnyaSparepart}
                  readOnly={!bisaEditQty || form.kodeToko === 'Semua'}
                />
              </div>

              <div className="flex items-center justify-end gap-2 mt-1">
                <div className="flex items-center max-md:flex-1 max-md:min-w-0 max-md:gap-1.5">
                  <label className="text-xs text-gray-500 max-md:shrink-0">PIC:</label>
                  <select name="karyawan" value={form.karyawan}
                    onChange={handleChange} className="border border-gray-300 rounded px-2 py-1 text-sm text-left bg-white focus:outline-none focus:border-blue-400 cursor-pointer max-md:flex-1 max-md:min-w-0 max-md:py-2">
                    {/* Semua karyawan ditampilkan, tidak dibatasi hanya milik toko ini —
                        supaya karyawan lintas toko bisa saling bantu/menginput. */}
                    {urutkanKaryawan(daftarKaryawan.filter((k) => k.statusAktif))
                      .map((k) => (
                        <option key={k.id} value={k.namaPanggilan || k.nama}>
                          {k.namaPanggilan || k.nama}{k.jabatan ? ` (${k.jabatan})` : ''}
                        </option>
                      ))}
                  </select>
                </div>
                <button onClick={simpanKasOpname}
                  disabled={selisihUmum !== 0 || selisihSparepart !== 0 || !bisaEditQty || form.kodeToko === 'Semua'}
                  title={
                    !bisaEditQty ? 'Hanya login toko yang boleh menyimpan kas opname'
                    : form.kodeToko === 'Semua' ? 'Pilih toko tertentu untuk menyimpan kas opname'
                    : (selisihUmum !== 0 || selisihSparepart !== 0) ? 'Belum bisa disimpan — masih ada selisih yang belum Pas' : ''
                  }
                  className="bg-blue-600 text-white rounded px-4 py-1 max-md:py-2 max-md:px-5 text-sm font-medium hover:bg-blue-700 shrink-0 disabled:bg-gray-300 disabled:cursor-not-allowed disabled:hover:bg-gray-300">
                  Simpan
                </button>
              </div>

              {(selisihUmum !== 0 || selisihSparepart !== 0) && (
                <div className="bg-amber-50 border border-amber-200 rounded-lg p-2.5 text-xs text-amber-800 flex flex-col gap-2">
                  {selisihUmum !== 0 && (
                    <div>
                      <p className="font-semibold mb-0.5">⚠ Ada selisih bagian Kas Susuk & Pemasukan, belum bisa disimpan. Bisa jadi:</p>
                      <ul className="list-disc list-inside max-md:list-outside max-md:pl-4 space-y-0.5">
                        {saranSelisih('umum', selisihUmum).map((s) => (
                          <li key={s}>{s}</li>
                        ))}
                      </ul>
                    </div>
                  )}
                  {selisihSparepart !== 0 && (
                    <div>
                      <p className="font-semibold mb-0.5">⚠ Ada selisih bagian Kas Modal Belanja Sp, belum bisa disimpan. Bisa jadi:</p>
                      <ul className="list-disc list-inside max-md:list-outside max-md:pl-4 space-y-0.5">
                        {saranSelisih('sparepart', selisihSparepart).map((s) => (
                          <li key={s}>{s}</li>
                        ))}
                      </ul>
                    </div>
                  )}
                </div>
              )}
            </div>
          </div>

        {/* Laporan Kas Opname — di sebelah kanan Input Kas Opname, mengisi sisa lebar & tinggi layar */}
        <div className="flex-1 flex flex-col overflow-hidden bg-white rounded-xl shadow-sm min-h-0 min-w-0 max-md:flex-none max-md:overflow-visible">
            <div className="flex items-center justify-between gap-2 px-3 py-1.5 border-b shrink-0">
              <p className="font-semibold text-sm">Laporan Kas Opname <span className="text-xs font-normal text-gray-400">(7 hari terakhir)</span></p>
              <div className="flex gap-2">
                {!tokoLogin && (
                  <select value={filterToko} onChange={(e) => setFilterToko(e.target.value)}
                    className="border rounded px-2.5 py-1.5 text-xs bg-white">
                    <option value="Semua">Semua Toko</option>
                    {daftarToko.map((t) => (
                      <option key={t.id} value={t.kode}>{t.nama}</option>
                    ))}
                  </select>
                )}
              </div>
            </div>

            <div className="flex-1 overflow-y-auto flex flex-col gap-1.5 p-2.5 max-md:overflow-visible">
              {filtered.length === 0 ? (
                <div className="bg-white shadow rounded-lg p-8 text-center text-gray-400 text-sm">
                  Belum ada data kas opname.
                </div>
              ) : (
                filtered.map((k) => (
                  <div key={k.id} className="relative bg-white shadow rounded-lg p-2.5">
                    <button onClick={() => hapusKasOpname(k.id)}
                      className="absolute top-1 right-1 text-red-500 hover:text-red-700 text-sm font-bold leading-none px-1.5 py-1">
                      ×
                    </button>
                    <div className="flex justify-between items-start gap-2 pr-5 max-md:flex-col max-md:gap-1.5">
                      <div className="min-w-0">
                        <p className="font-bold text-sm truncate">
                          {namaToko(k.kodeToko)}
                        </p>
                        <p className="text-xs text-gray-500 truncate">
                          {formatTanggal(k.tanggal)} • {k.jam}{k.karyawan && ` • ${k.karyawan}`}
                        </p>
                      </div>
                      <div className="flex flex-col items-end gap-1 shrink-0 max-md:items-start max-md:shrink">
                        <div className="flex items-center gap-1.5 max-md:flex-wrap">
                          <span className={`text-[11px] font-bold px-1.5 py-0.5 rounded whitespace-nowrap ${selisihBadge(k.selisihUmum)}`}>
                            Susuk: {selisihLabel(k.selisihUmum).label}
                          </span>
                          <span className={`text-[11px] font-bold px-1.5 py-0.5 rounded whitespace-nowrap ${selisihBadge(k.selisihSparepart)}`}>
                            MBS: {selisihLabel(k.selisihSparepart).label}
                          </span>
                        </div>
                        <button
                          onClick={() => setExpandedId(expandedId === k.id ? null : k.id)}
                          className="text-xs text-blue-600 hover:underline"
                        >
                          {expandedId === k.id ? '▲ Tutup rincian' : '▼ Lihat rincian lembaran'}
                        </button>
                      </div>
                    </div>

                    {k.keterangan && (
                      <p className="text-xs text-gray-400 truncate mt-1">Ket: {k.keterangan}</p>
                    )}

                    {expandedId === k.id && (
                      <div className="grid grid-cols-2 max-md:grid-cols-1 gap-2 text-xs mt-1.5">
                        <RincianDenom title="Kas Susuk & Pemasukan" denom={k.denomUmum} total={k.fisikUmum} />
                        <RincianDenom title="Kas Modal Belanja Sp" denom={k.denomSparepart} total={k.fisikSparepart} />
                      </div>
                    )}
                  </div>
                ))
              )}
            </div>
        </div>
      </div>
    </div>
  )
}
