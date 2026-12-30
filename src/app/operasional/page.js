'use client'

import { tanggalWIB, bulanWIB, formatTanggalID } from '@/lib/tanggal'
import { useState, useEffect } from 'react'
import OperasionalHp from './OperasionalHp'
import OperasionalToko from './OperasionalToko'
import { useAuth } from '@/lib/auth'
import { adaPemakaian } from '@/lib/stok'
import { DIBAYAR, dibayarBawaan, isiDibayar, simpanBiaya } from '@/lib/operasional'
import { akunBawaan, akunBiaya, bukanBeban, ringkasAkun } from '@/lib/akunOperasional'
import { db } from '@/lib/firebase'
import {
  collection,
  addDoc,
  onSnapshot,
  doc,
  deleteDoc,
  updateDoc,
  query,
  orderBy,
  writeBatch
} from 'firebase/firestore'

const formatRp = (n) => 'Rp ' + (n || 0).toLocaleString('id-ID')
const formatAngka = (nilai) => {
  if (!nilai) return ''
  return Number(nilai.toString().replace(/\D/g, '')).toLocaleString('id-ID')
}
const parseAngka = (nilai) =>
  nilai.toString().replace(/\./g, '').replace(/\D/g, '')

const FREKUENSI_LIST = ['Harian / Dadakan', 'Rutin Bulanan', 'Rutin Tahunan']

const KATEGORI_DEFAULT = [
  // ── HARIAN / DADAKAN ──────────────────────────────
  { frekuensi: 'Harian / Dadakan', grup: 'Acara', nama: 'Acara Bersama non-Service' },
  { frekuensi: 'Harian / Dadakan', grup: 'Bensin', nama: 'Bensin [Revo Merah]' },
  { frekuensi: 'Harian / Dadakan', grup: 'Bensin', nama: 'Bensin [Supra Helm In]' },
  { frekuensi: 'Harian / Dadakan', grup: 'Dapur Bersama', nama: 'Beras' },
  { frekuensi: 'Harian / Dadakan', grup: 'Dapur Bersama', nama: 'Cemilan' },
  { frekuensi: 'Harian / Dadakan', grup: 'Dapur Bersama', nama: 'Gula' },
  { frekuensi: 'Harian / Dadakan', grup: 'Dapur Bersama', nama: 'Isi ulang galon' },
  { frekuensi: 'Harian / Dadakan', grup: 'Dapur Bersama', nama: 'Korek' },
  { frekuensi: 'Harian / Dadakan', grup: 'Dapur Bersama', nama: 'Lilin (mati lampu di malam hari)' },
  { frekuensi: 'Harian / Dadakan', grup: 'Dapur Bersama', nama: 'Minuman sachet' },
  { frekuensi: 'Harian / Dadakan', grup: 'Dapur Bersama', nama: 'Obat Nyamuk Bakar' },
  { frekuensi: 'Harian / Dadakan', grup: 'Iuran Sosial', nama: 'Jimpitan [Q-TECH Service]' },
  { frekuensi: 'Harian / Dadakan', grup: 'Iuran Sosial', nama: 'Jimpitan [Jateng_Demak_Mranggen]' },
  { frekuensi: 'Harian / Dadakan', grup: 'Iuran Sosial', nama: 'Lain-lain [Q-TECH Service]' },
  { frekuensi: 'Harian / Dadakan', grup: 'Iuran Sosial', nama: 'Lain-lain [Jateng_Demak_Mranggen]' },
  { frekuensi: 'Harian / Dadakan', grup: 'Keb. Administrasi', nama: 'Baterai CMOS untuk Running Text' },
  { frekuensi: 'Harian / Dadakan', grup: 'Keb. Administrasi', nama: 'Baterai Jam Dinding' },
  { frekuensi: 'Harian / Dadakan', grup: 'Keb. Administrasi', nama: 'Cetak Nota' },
  { frekuensi: 'Harian / Dadakan', grup: 'Keb. Administrasi', nama: 'Correction Tape' },
  { frekuensi: 'Harian / Dadakan', grup: 'Keb. Administrasi', nama: 'Double Tip' },
  { frekuensi: 'Harian / Dadakan', grup: 'Keb. Administrasi', nama: 'Isi Binder' },
  { frekuensi: 'Harian / Dadakan', grup: 'Keb. Administrasi', nama: 'Label' },
  { frekuensi: 'Harian / Dadakan', grup: 'Keb. Administrasi', nama: 'Print / Fotokopi' },
  { frekuensi: 'Harian / Dadakan', grup: 'Keb. Administrasi', nama: 'Pulpen' },
  { frekuensi: 'Harian / Dadakan', grup: 'Keb. Administrasi', nama: 'Refill Tinta Spidol' },
  { frekuensi: 'Harian / Dadakan', grup: 'Keb. Administrasi', nama: 'Solasi Bening Besar' },
  { frekuensi: 'Harian / Dadakan', grup: 'Keb. Administrasi', nama: 'Solasi Bening Kecil' },
  { frekuensi: 'Harian / Dadakan', grup: 'Keb. Administrasi', nama: 'Spidol non-Refill' },
  { frekuensi: 'Harian / Dadakan', grup: 'Keb. Kebersihan', nama: 'Sabun Cuci Piring' },
  { frekuensi: 'Harian / Dadakan', grup: 'Keb. Kebersihan', nama: 'Sabun Lantai' },
  { frekuensi: 'Harian / Dadakan', grup: 'Keb. Kebersihan', nama: 'Tisu' },
  { frekuensi: 'Harian / Dadakan', grup: 'Keb. Service', nama: 'Bahan Latihan Keytune' },
  { frekuensi: 'Harian / Dadakan', grup: 'Keb. Service', nama: 'Bahan Latihan Koncas' },
  { frekuensi: 'Harian / Dadakan', grup: 'Keb. Service', nama: 'Bahan Latihan Lain-lain' },
  { frekuensi: 'Harian / Dadakan', grup: 'Keb. Service', nama: 'Alat Service' },
  { frekuensi: 'Harian / Dadakan', grup: 'Keb. Service', nama: 'Solder Wick' },
  { frekuensi: 'Harian / Dadakan', grup: 'Keb. Service', nama: 'Bahan Service Lainnya' },
  { frekuensi: 'Harian / Dadakan', grup: 'Keb. Service', nama: 'Bahan Latihan LCD gagal retur' },
  { frekuensi: 'Harian / Dadakan', grup: 'Keb. Service', nama: 'Baterai Multitester' },
  { frekuensi: 'Harian / Dadakan', grup: 'Keb. Service', nama: 'Beban Ongkir Cancel' },
  { frekuensi: 'Harian / Dadakan', grup: 'Keb. Service', nama: 'Double Tip Busa (Hijau)' },
  { frekuensi: 'Harian / Dadakan', grup: 'Keb. Service', nama: 'Flux' },
  { frekuensi: 'Harian / Dadakan', grup: 'Keb. Service', nama: 'Glue Breaker' },
  { frekuensi: 'Harian / Dadakan', grup: 'Keb. Service', nama: 'IPA' },
  { frekuensi: 'Harian / Dadakan', grup: 'Keb. Service', nama: 'Kabel Jumper' },
  { frekuensi: 'Harian / Dadakan', grup: 'Keb. Service', nama: 'Lem Bakar' },
  { frekuensi: 'Harian / Dadakan', grup: 'Keb. Service', nama: 'Lem Dextone' },
  { frekuensi: 'Harian / Dadakan', grup: 'Keb. Service', nama: 'Lem LCD' },
  { frekuensi: 'Harian / Dadakan', grup: 'Keb. Service', nama: 'Lem UV' },
  { frekuensi: 'Harian / Dadakan', grup: 'Keb. Service', nama: 'Plastik Seal' },
  { frekuensi: 'Harian / Dadakan', grup: 'Keb. Service', nama: 'Refill Mata Pisau' },
  { frekuensi: 'Harian / Dadakan', grup: 'Keb. Service', nama: 'Solasi Alumunium Foil (Putih)' },
  { frekuensi: 'Harian / Dadakan', grup: 'Keb. Service', nama: 'Solasi Anti Static (Oranye)' },
  { frekuensi: 'Harian / Dadakan', grup: 'Keb. Service', nama: 'Solasi Kertas (Krem)' },
  { frekuensi: 'Harian / Dadakan', grup: 'Keb. Service', nama: 'Solasi Listrik (Hitam)' },
  { frekuensi: 'Harian / Dadakan', grup: 'Keb. Service', nama: 'Thinner' },
  { frekuensi: 'Harian / Dadakan', grup: 'Keb. Service', nama: 'Timah Cair' },
  { frekuensi: 'Harian / Dadakan', grup: 'Keb. Service', nama: 'Timah Gulung / Tenol' },
  { frekuensi: 'Harian / Dadakan', grup: 'Kendala Bangunan Ruko', nama: 'Kendala Bangunan Ruko [Q-TECH Service]' },
  { frekuensi: 'Harian / Dadakan', grup: 'Kendala Bangunan Ruko', nama: 'Kendala Bangunan Ruko [Jateng_Demak_Mranggen]' },
  { frekuensi: 'Harian / Dadakan', grup: 'Langganan', nama: 'Langganan Shopee VIP 6 bulan' },
  { frekuensi: 'Harian / Dadakan', grup: 'Marketing', nama: 'Biaya Online Ads' },
  { frekuensi: 'Harian / Dadakan', grup: 'Marketing', nama: 'Cetak Brosur' },
  { frekuensi: 'Harian / Dadakan', grup: 'Marketing', nama: 'Jasa Advertising' },
  { frekuensi: 'Harian / Dadakan', grup: 'Marketing', nama: 'Kartu Nama' },
  { frekuensi: 'Harian / Dadakan', grup: 'Pulsa / Kuota', nama: 'Pulsa/Kuota [Admin Q-TECH - 089609978527]' },
  { frekuensi: 'Harian / Dadakan', grup: 'Pulsa / Kuota', nama: 'Pulsa/Kuota [Admin Daleman - 0895810476050]' },
  { frekuensi: 'Harian / Dadakan', grup: 'Pulsa / Kuota', nama: 'Pulsa/Kuota [Nopri Qori - 0895810476655]' },
  { frekuensi: 'Harian / Dadakan', grup: 'Pulsa / Kuota', nama: 'Pulsa/Kuota [Nopri Hanna - 085725038856]' },
  { frekuensi: 'Harian / Dadakan', grup: 'Service Motor', nama: 'Service Motor Dadakan [Revo Merah]' },
  { frekuensi: 'Harian / Dadakan', grup: 'Service Motor', nama: 'Service Motor Dadakan [Supra Helm In]' },
  { frekuensi: 'Harian / Dadakan', grup: 'Lain-lain', nama: 'Lain-lain' },
  // Admin TF = biaya tambahan saat transfer untuk toko (yang pribadi: Konsumsi
  // Rumah Tangga). "Admin [nama rekening]" di bawah = biaya bulanan rekening.
  { frekuensi: 'Harian / Dadakan', grup: 'Rekening', nama: 'Admin TF' },

  // ── RUTIN BULANAN ─────────────────────────────────
  { frekuensi: 'Rutin Bulanan', grup: 'Utilitas', nama: 'Air [Q-TECH Service]' },
  { frekuensi: 'Rutin Bulanan', grup: 'Utilitas', nama: 'Air [Jateng_Demak_Mranggen]' },
  { frekuensi: 'Rutin Bulanan', grup: 'Utilitas', nama: 'Listrik [Q-TECH Service]' },
  { frekuensi: 'Rutin Bulanan', grup: 'Utilitas', nama: 'Listrik [Jateng_Demak_Mranggen]' },
  { frekuensi: 'Rutin Bulanan', grup: 'Utilitas', nama: 'Wifi [Q-TECH Service]' },
  { frekuensi: 'Rutin Bulanan', grup: 'Utilitas', nama: 'Wifi [Jateng_Demak_Mranggen]' },
  { frekuensi: 'Rutin Bulanan', grup: 'Utilitas', nama: 'Iuran Sampah [Q-TECH Service]' },
  { frekuensi: 'Rutin Bulanan', grup: 'Utilitas', nama: 'Iuran Sampah [Jateng_Demak_Mranggen]' },
  { frekuensi: 'Rutin Bulanan', grup: 'Rekening', nama: 'Admin [SEABANK QORI HAQQUN NAFI]' },
  { frekuensi: 'Rutin Bulanan', grup: 'Rekening', nama: 'Admin [SEABANK AISYA HANNA]' },
  { frekuensi: 'Rutin Bulanan', grup: 'Rekening', nama: 'Admin [DANA QORI HAQQUN NAFI]' },
  { frekuensi: 'Rutin Bulanan', grup: 'Rekening', nama: 'Admin [BCA QORI HAQQUN NAFI]' },
  { frekuensi: 'Rutin Bulanan', grup: 'Rekening', nama: 'Admin [BRI QORI HAQQUN NAFI]' },
  { frekuensi: 'Rutin Bulanan', grup: 'Rekening', nama: 'Admin [BRI AISYA HANNA]' },
  { frekuensi: 'Rutin Bulanan', grup: 'Rekening', nama: 'Angsuran [KUR BRI]' },
  { frekuensi: 'Rutin Bulanan', grup: 'Rekening', nama: 'Bunga [KUR BRI]' },
  { frekuensi: 'Rutin Bulanan', grup: 'Rekening', nama: 'Bunga [Pinjaman SeaBank]' },
  { frekuensi: 'Rutin Bulanan', grup: 'Rekening', nama: 'Angsuran [Hutang Gilang]' },
  { frekuensi: 'Rutin Bulanan', grup: 'Rekening', nama: 'Angsuran [Lain-lain]' },
  { frekuensi: 'Rutin Bulanan', grup: 'Motor', nama: 'Ganti Oli [Revo Merah]' },
  { frekuensi: 'Rutin Bulanan', grup: 'Motor', nama: 'Ganti Oli [Supra Helm In]' },

  // ── RUTIN TAHUNAN ─────────────────────────────────
  { frekuensi: 'Rutin Tahunan', grup: 'Sewa', nama: 'Sewa Ruko [Q-TECH Service]' },
  { frekuensi: 'Rutin Tahunan', grup: 'Sewa', nama: 'Sewa Ruko [Jateng_Demak_Mranggen]' },
  { frekuensi: 'Rutin Tahunan', grup: 'Kendaraan', nama: 'Perpanjang STNK [Revo Merah]' },
  { frekuensi: 'Rutin Tahunan', grup: 'Kendaraan', nama: 'Perpanjang STNK [Supra Helm In]' },
  { frekuensi: 'Rutin Tahunan', grup: 'Kendaraan', nama: 'Perpanjang Plat [Revo Merah]' },
  { frekuensi: 'Rutin Tahunan', grup: 'Kendaraan', nama: 'Perpanjang Plat [Supra Helm In]' },
  { frekuensi: 'Rutin Tahunan', grup: 'Sosial', nama: 'Hampers Idul Fitri' },
  { frekuensi: 'Rutin Tahunan', grup: 'Pajak', nama: 'Pajak non Kendaraan Tahunan' },
  { frekuensi: 'Rutin Tahunan', grup: 'Langganan', nama: 'Perpanjang Sewa Borneo Schematic' },
  { frekuensi: 'Rutin Tahunan', grup: 'Langganan', nama: 'domain massiveindonesia.com' },
  { frekuensi: 'Rutin Tahunan', grup: 'Langganan', nama: 'hosting massiveindonesia.com' },
]

const frekuensiColor = {
  'Harian / Dadakan': 'bg-blue-100 text-blue-700',
  'Rutin Bulanan': 'bg-green-100 text-green-700',
  'Rutin Tahunan': 'bg-purple-100 text-purple-700',
}

export default function Operasional() {
  const { user } = useAuth()
  if (!user) return null
  return user.role === 'toko' ? <OperasionalToko toko={user.kodeToko} /> : <OperasionalOwner />
}

function OperasionalOwner() {
  const [daftarBiaya, setDaftarBiaya] = useState([])
  const [daftarKategori, setDaftarKategori] = useState([])
  const [daftarToko, setDaftarToko] = useState([])
  const [tab, setTab] = useState('input')
  const [filterBulan, setFilterBulan] = useState(bulanWIB())
  const [filterToko, setFilterToko] = useState('Semua')
  const [filterFrekuensi, setFilterFrekuensi] = useState('Semua')
  const [biayaTermuat, setBiayaTermuat] = useState(false)
  const [sudahImport, setSudahImport] = useState(false)

  const [form, setForm] = useState({
    kodeToko: 'PUSAT',
    frekuensi: 'Harian / Dadakan',
    grup: '',
    kategori: '',
    jumlah: '',
    keterangan: '',
    tanggal: tanggalWIB(),
  })

  const [formKat, setFormKat] = useState({ frekuensi: 'Harian / Dadakan', grup: '', nama: '' })
  const [editKatId, setEditKatId] = useState(null)
  const [editKatData, setEditKatData] = useState({ frekuensi: '', grup: '', nama: '' })

  useEffect(() => {
    const unsubToko = onSnapshot(collection(db, 'toko'), (snap) => {
      setDaftarToko(snap.docs.map((d) => ({ id: d.id, ...d.data() })))
    })

    const unsubKat = onSnapshot(
      query(collection(db, 'kategoriOperasional'), orderBy('grup')),
      (snap) => {
        const data = snap.docs.map((d) => ({ id: d.id, ...d.data() }))
        setDaftarKategori(data)
        if (data.length > 0) {
          setSudahImport(true)
          const filtered = data.filter((k) => k.frekuensi === 'Harian / Dadakan')
          if (filtered.length > 0 && !form.grup) {
            setForm((f) => ({
              ...f,
              grup: filtered[0].grup,
              kategori: filtered[0].nama,
            }))
          }
        }
      }
    )

    const unsubBiaya = onSnapshot(
      query(collection(db, 'biayaOperasional'), orderBy('tanggal', 'desc')),
      (snap) => {
        setDaftarBiaya(snap.docs.map((d) => ({ id: d.id, ...d.data() })))
        setBiayaTermuat(true)
      }
    )

    return () => { unsubToko(); unsubKat(); unsubBiaya() }
  }, [])

const importDefault = async () => {
  const batch = writeBatch(db)
  let jumlahBaru = 0
  KATEGORI_DEFAULT.forEach((k) => {
    const sudahAda = daftarKategori.some(
      (existing) =>
        existing.frekuensi === k.frekuensi &&
        existing.grup === k.grup &&
        existing.nama.toLowerCase().trim() === k.nama.toLowerCase().trim()
    )
    if (!sudahAda) {
      const ref = doc(collection(db, 'kategoriOperasional'))
      batch.set(ref, { ...k, aktif: true })
      jumlahBaru++
    }
  })
  await batch.commit()
  alert(`Import selesai. ${jumlahBaru} kategori baru ditambahkan, duplikat dilewati.`)
}

  const kategoriPerFrekuensi = (frek) =>
    daftarKategori.filter((k) => k.frekuensi === frek)

  const grupPerFrekuensi = (frek) =>
    [...new Set(kategoriPerFrekuensi(frek).map((k) => k.grup))].sort()

  const kategoriPerGrupDanFrek = (frek, grup) =>
    daftarKategori.filter((k) => k.frekuensi === frek && k.grup === grup)

  const handleFrekuensiChange = (frek) => {
    const kat = daftarKategori.find((k) => k.frekuensi === frek)
    setForm((f) => ({
      ...f,
      frekuensi: frek,
      grup: kat?.grup || '',
      kategori: kat?.nama || '',
    }))
  }

  const handleGrupChange = (grup) => {
    const kat = daftarKategori.find((k) => k.frekuensi === form.frekuensi && k.grup === grup)
    setForm((f) => ({ ...f, grup, kategori: kat?.nama || '' }))
  }

  const tambahBiaya = async () => {
    if (!form.jumlah || !form.kategori) return
    await simpanBiaya(null, {
      kodeToko: form.kodeToko,
      frekuensi: form.frekuensi,
      grup: form.grup,
      kategori: form.kategori,
      akun: akunBawaan(form),
      jumlah: Number(parseAngka(form.jumlah)),
      ...isiDibayar(form.dibayar || dibayarBawaan(form), Number(parseAngka(form.jumlah))),
      keterangan: form.keterangan,
      tanggal: form.tanggal,
    })
    setForm((f) => ({ ...f, jumlah: '', keterangan: '', dibayar: '' }))
  }

  const hapusBiaya = async (id) => {
    if (adaPemakaian(daftarBiaya.find((b) => b.id === id) || {})) { alert('Stok ini sudah dipakai di transaksi. Hapus dulu dari pekerjaannya.'); return }
    await simpanBiaya(daftarBiaya.find((b) => b.id === id), null)
  }

const tambahKategori = async () => {
  if (!formKat.grup || !formKat.nama) return
  const sudahAda = daftarKategori.some(
    (k) => k.frekuensi === formKat.frekuensi &&
           k.grup === formKat.grup &&
           k.nama.toLowerCase().trim() === formKat.nama.toLowerCase().trim()
  )
  if (sudahAda) {
    alert(`Kategori "${formKat.nama}" sudah ada di grup ${formKat.grup} (${formKat.frekuensi}).`)
    return
  }
  await addDoc(collection(db, 'kategoriOperasional'), { ...formKat, aktif: true })
  setFormKat((f) => ({ ...f, grup: '', nama: '' }))
}

  const simpanEditKat = async () => {
    if (!editKatData.grup || !editKatData.nama) return
    await updateDoc(doc(db, 'kategoriOperasional', editKatId), editKatData)
    setEditKatId(null)
  }

  const hapusKategori = async (id) => {
    await deleteDoc(doc(db, 'kategoriOperasional', id))
  }

  const filtered = daftarBiaya.filter((b) => {
    const cocokToko = filterToko === 'Semua' || b.kodeToko === filterToko
    const cocokBulan = b.tanggal?.startsWith(filterBulan)
    const cocokFrek = filterFrekuensi === 'Semua' || b.frekuensi === filterFrekuensi
    return cocokToko && cocokBulan && cocokFrek
  })

  const totalFiltered = filtered.reduce((s, b) => s + (b.jumlah || 0), 0)

  const ringkasan = ringkasAkun(filtered)
  const ringkasanAkun = [...ringkasan.beban, ...ringkasan.bukan].map(([akun, total]) => ({ akun, total }))

  const grouped = filtered.reduce((acc, b) => {
    if (!acc[b.tanggal]) acc[b.tanggal] = []
    acc[b.tanggal].push(b)
    return acc
  }, {})

  const formatTanggal = (str) => formatTanggalID(str, {
      weekday: 'long', year: 'numeric', month: 'long', day: 'numeric'
  })

  const tabStyle = (t) => tab === t
    ? 'bg-blue-600 text-white px-4 py-2 rounded text-sm font-medium'
    : 'bg-white border text-gray-600 px-4 py-2 rounded text-sm hover:border-blue-400'

  const FilterBar = () => (
    <div className="flex gap-3 mb-4 flex-wrap items-end">
      <div>
        <label className="text-sm text-gray-500 mb-1 block">Toko</label>
        <select value={filterToko} onChange={(e) => setFilterToko(e.target.value)}
          className="border rounded px-3 py-2 text-sm">
          <option value="Semua">Semua</option>
          <option value="PUSAT">PUSAT</option>
          {daftarToko.map((t) => (
            <option key={t.id} value={t.kode}>{t.kode}</option>
          ))}
        </select>
      </div>
      <div>
        <label className="text-sm text-gray-500 mb-1 block">Frekuensi</label>
        <select value={filterFrekuensi} onChange={(e) => setFilterFrekuensi(e.target.value)}
          className="border rounded px-3 py-2 text-sm">
          <option value="Semua">Semua</option>
          {FREKUENSI_LIST.map((f) => (
            <option key={f} value={f}>{f}</option>
          ))}
        </select>
      </div>
      <div>
        <label className="text-sm text-gray-500 mb-1 block">Bulan</label>
        <input type="month" value={filterBulan}
          onChange={(e) => setFilterBulan(e.target.value)}
          className="border rounded px-3 py-2 text-sm" />
      </div>
      <div className="ml-auto text-right">
        <p className="text-xs text-gray-400">Total</p>
        <p className="font-bold text-red-600">{formatRp(totalFiltered)}</p>
      </div>
    </div>
  )

  return (
    <>
    {/* HP: tampilan sendiri; "Kelola kategori" memakai tampilan di bawah. */}
    {tab !== 'kategori' && (
      <OperasionalHp daftarBiaya={biayaTermuat ? daftarBiaya : null} daftarKategori={daftarKategori} daftarToko={daftarToko}
        toko={filterToko} setToko={setFilterToko} bulan={filterBulan} setBulan={setFilterBulan}
        onKelolaKategori={() => { setTab('kategori'); window.scrollTo(0, 0) }} />
    )}
    <div className={`p-8 max-md:p-3 max-w-5xl mx-auto ${tab !== 'kategori' ? 'max-md:hidden' : ''}`}>
      <h1 className="text-2xl font-bold mb-6 max-md:hidden">Biaya Operasional</h1>
      <button type="button" onClick={() => setTab('input')} className="md:hidden mb-2 px-1 py-2 text-sm font-medium text-blue-600">‹ Kembali ke Operasional</button>

      {!sudahImport && (
        <div className="bg-yellow-50 border border-yellow-300 rounded-lg p-4 mb-6">
          <p className="text-sm text-yellow-800 mb-3">
            Belum ada kategori. Import kategori default?
          </p>
          <button onClick={importDefault}
            className="bg-yellow-500 text-white rounded px-4 py-2 text-sm hover:bg-yellow-600">
            Import Kategori Default
          </button>
        </div>
      )}

      <div className="flex gap-2 mb-6 max-md:hidden">
        <button className={tabStyle('input')} onClick={() => setTab('input')}>Input Biaya</button>
        <button className={tabStyle('laporan')} onClick={() => setTab('laporan')}>Laporan</button>
        <button className={tabStyle('kategori')} onClick={() => setTab('kategori')}>Kelola Kategori</button>
      </div>

      {/* TAB: Input Biaya */}
      {tab === 'input' && (
        <>
          <div className="bg-white shadow rounded-lg p-6 mb-6">
            <h2 className="text-lg font-semibold mb-4">Catat Biaya Baru</h2>
            <div className="grid grid-cols-2 gap-3">
              <div>
                <label className="text-sm text-gray-500 mb-1 block">Toko / Pusat</label>
                <select value={form.kodeToko}
                  onChange={(e) => setForm((f) => ({ ...f, kodeToko: e.target.value }))}
                  className="border rounded px-3 py-2 w-full">
                  <option value="PUSAT">PUSAT (semua toko)</option>
                  {daftarToko.map((t) => (
                    <option key={t.id} value={t.kode}>{t.kode} — {t.nama}</option>
                  ))}
                </select>
              </div>
              <div>
                <label className="text-sm text-gray-500 mb-1 block">Tanggal</label>
                <input type="date" value={form.tanggal}
                  onChange={(e) => setForm((f) => ({ ...f, tanggal: e.target.value }))}
                  className="border rounded px-3 py-2 w-full" />
              </div>
              <div>
                <label className="text-sm text-gray-500 mb-1 block">Frekuensi</label>
                <select value={form.frekuensi}
                  onChange={(e) => handleFrekuensiChange(e.target.value)}
                  className="border rounded px-3 py-2 w-full">
                  {FREKUENSI_LIST.map((f) => (
                    <option key={f} value={f}>{f}</option>
                  ))}
                </select>
              </div>
              <div>
                <label className="text-sm text-gray-500 mb-1 block">Grup Kategori</label>
                <select value={form.grup}
                  onChange={(e) => handleGrupChange(e.target.value)}
                  className="border rounded px-3 py-2 w-full">
                  {grupPerFrekuensi(form.frekuensi).map((g) => (
                    <option key={g} value={g}>{g}</option>
                  ))}
                </select>
              </div>
              <div className="col-span-2">
                <label className="text-sm text-gray-500 mb-1 block">Kategori</label>
                <select value={form.kategori}
                  onChange={(e) => setForm((f) => ({ ...f, kategori: e.target.value }))}
                  className="border rounded px-3 py-2 w-full">
                  {kategoriPerGrupDanFrek(form.frekuensi, form.grup).map((k) => (
                    <option key={k.id} value={k.nama}>{k.nama}</option>
                  ))}
                </select>
              </div>
              <div>
                <label className="text-sm text-gray-500 mb-1 block">Jumlah (Rp)</label>
                <input type="text" placeholder="contoh: 50.000"
                  value={formatAngka(form.jumlah)}
                  onChange={(e) => setForm((f) => ({
                    ...f, jumlah: parseAngka(e.target.value)
                  }))}
                  className="border rounded px-3 py-2 w-full" />
              </div>
              <div>
                <label className="text-sm text-gray-500 mb-1 block">Dibayar dari</label>
                <select aria-label="Dibayar dari" value={form.dibayar || dibayarBawaan(form)}
                  onChange={(e) => setForm((f) => ({ ...f, dibayar: e.target.value }))}
                  className="border rounded px-3 py-2 w-full">
                  {Object.entries(DIBAYAR).map(([k, label]) => <option key={k} value={k}>{label}</option>)}
                </select>
              </div>
              <div>
                <label className="text-sm text-gray-500 mb-1 block">Keterangan (opsional)</label>
                <input type="text" placeholder="keterangan tambahan"
                  value={form.keterangan}
                  onChange={(e) => setForm((f) => ({ ...f, keterangan: e.target.value }))}
                  className="border rounded px-3 py-2 w-full" />
              </div>
            </div>
            <button onClick={tambahBiaya}
              className="mt-4 bg-blue-600 text-white rounded px-4 py-2 hover:bg-blue-700 w-full">
              Simpan Biaya
            </button>
          </div>

          <FilterBar />

          {Object.keys(grouped).length === 0 ? (
            <div className="bg-white shadow rounded-lg p-8 text-center text-gray-400">
              Belum ada data.
            </div>
          ) : (
            Object.keys(grouped).sort((a, b) => b.localeCompare(a)).map((tgl) => {
              const items = grouped[tgl]
              const totalHari = items.reduce((s, b) => s + (b.jumlah || 0), 0)
              return (
                <div key={tgl} className="mb-4">
                  <div className="flex justify-between items-center mb-2">
                    <p className="text-sm font-semibold text-gray-600">{formatTanggal(tgl)}</p>
                    <p className="text-sm font-bold text-red-600">{formatRp(totalHari)}</p>
                  </div>
                  <div className="bg-white shadow rounded-lg overflow-hidden">
                    {items.map((b, idx) => (
                      <div key={b.id}
                        className={`flex justify-between items-center px-4 py-3 ${idx !== items.length - 1 ? 'border-b' : ''}`}>
                        <div>
                          <div className="flex items-center gap-2 mb-1">
                            <span className="text-xs bg-gray-100 text-gray-500 px-2 py-0.5 rounded">{b.kodeToko}</span>
                            <span className={`text-xs px-2 py-0.5 rounded font-medium ${frekuensiColor[b.frekuensi] || 'bg-gray-100 text-gray-500'}`}>
                              {b.frekuensi}
                            </span>
                            <span className="text-xs bg-blue-50 text-blue-600 px-2 py-0.5 rounded">{akunBiaya(b)}</span>
                          </div>
                          <p className="font-medium text-sm">{b.kategori}</p>
                          {b.keterangan && <p className="text-xs text-gray-400">{b.keterangan}</p>}
                        </div>
                        <div className="flex items-center gap-3">
                          <p className="font-bold text-red-600">{formatRp(b.jumlah)}</p>
                          <button onClick={() => hapusBiaya(b.id)}
                            className="text-red-400 hover:text-red-600 text-xs">Hapus</button>
                        </div>
                      </div>
                    ))}
                  </div>
                </div>
              )
            })
          )}
        </>
      )}

      {/* TAB: Laporan */}
      {tab === 'laporan' && (
        <>
          <FilterBar />

          <div className="bg-white shadow rounded-lg p-6 mb-6">
            <div className="flex justify-between items-center mb-4">
              <h2 className="text-lg font-semibold">Ringkasan per Akun</h2>
              <p className="font-bold text-red-600 text-lg">{formatRp(totalFiltered)}</p>
            </div>
            {ringkasanAkun.length === 0 ? (
              <p className="text-gray-400 text-sm">Belum ada data.</p>
            ) : (
              <div className="flex flex-col gap-2">
                {ringkasanAkun.map((g) => {
                  const persen = totalFiltered > 0 ? Math.round((g.total / totalFiltered) * 100) : 0
                  return (
                    <div key={g.akun}>
                      <div className="flex justify-between text-sm mb-1">
                        <div className="flex items-center gap-2">
                          <span className="font-medium">{g.akun}</span>
                          {bukanBeban(g.akun) && <span className="text-xs bg-gray-100 text-gray-500 px-2 py-0.5 rounded">Bukan beban</span>}
                        </div>
                        <span className="text-red-600 font-bold">
                          {formatRp(g.total)}
                          <span className="text-gray-400 font-normal ml-2">({persen}%)</span>
                        </span>
                      </div>
                      <div className="w-full bg-gray-100 rounded-full h-2">
                        <div className="h-2 bg-red-400 rounded-full" style={{ width: `${persen}%` }} />
                      </div>
                    </div>
                  )
                })}
              </div>
            )}
          </div>

          <div className="bg-white shadow rounded-lg overflow-hidden">
            <table className="w-full text-sm">
              <thead>
                <tr className="bg-gray-50 text-xs">
                  <th className="text-left px-4 py-3 border-b">Tanggal</th>
                  <th className="text-left px-4 py-3 border-b">Toko</th>
                  <th className="text-left px-4 py-3 border-b">Frekuensi</th>
                  <th className="text-left px-4 py-3 border-b">Akun</th>
                  <th className="text-left px-4 py-3 border-b">Kategori</th>
                  <th className="text-right px-4 py-3 border-b">Jumlah</th>
                </tr>
              </thead>
              <tbody>
                {filtered.length === 0 ? (
                  <tr><td colSpan={6} className="px-4 py-8 text-center text-gray-400">Belum ada data.</td></tr>
                ) : (
                  filtered.map((b) => (
                    <tr key={b.id} className="hover:bg-gray-50 border-b">
                      <td className="px-4 py-2 text-gray-500 text-xs">{b.tanggal}</td>
                      <td className="px-4 py-2">
                        <span className="text-xs bg-gray-100 text-gray-500 px-2 py-0.5 rounded">{b.kodeToko}</span>
                      </td>
                      <td className="px-4 py-2">
                        <span className={`text-xs px-2 py-0.5 rounded font-medium ${frekuensiColor[b.frekuensi] || ''}`}>
                          {b.frekuensi}
                        </span>
                      </td>
                      <td className="px-4 py-2 text-xs text-blue-600">{akunBiaya(b)}</td>
                      <td className="px-4 py-2">
                        {b.kategori}
                        {b.keterangan && <span className="text-xs text-gray-400 ml-1">({b.keterangan})</span>}
                      </td>
                      <td className="px-4 py-2 text-right font-bold text-red-600">{formatRp(b.jumlah)}</td>
                    </tr>
                  ))
                )}
              </tbody>
              {filtered.length > 0 && (
                <tfoot>
                  <tr className="bg-gray-50 font-bold">
                    <td colSpan={5} className="px-4 py-3 border-t">Total</td>
                    <td className="px-4 py-3 border-t text-right text-red-600">{formatRp(totalFiltered)}</td>
                  </tr>
                </tfoot>
              )}
            </table>
          </div>
        </>
      )}

      {/* TAB: Kelola Kategori */}
      {tab === 'kategori' && (
        <>
          <div className="bg-white shadow rounded-lg p-6 mb-6">
            <h2 className="text-lg font-semibold mb-4">Tambah Kategori Baru</h2>
            <div className="grid grid-cols-3 max-md:grid-cols-1 gap-3">
              <div>
                <label className="text-sm text-gray-500 mb-1 block">Frekuensi</label>
                <select value={formKat.frekuensi}
                  onChange={(e) => setFormKat((f) => ({ ...f, frekuensi: e.target.value }))}
                  className="border rounded px-3 py-2 w-full">
                  {FREKUENSI_LIST.map((f) => (
                    <option key={f} value={f}>{f}</option>
                  ))}
                </select>
              </div>
              <div>
                <label className="text-sm text-gray-500 mb-1 block">Grup</label>
                <input type="text" placeholder="contoh: Keb. Service"
                  value={formKat.grup}
                  onChange={(e) => setFormKat((f) => ({ ...f, grup: e.target.value }))}
                  className="border rounded px-3 py-2 w-full"
                  list="grupListAll" />
                <datalist id="grupListAll">
                  {[...new Set(daftarKategori.map((k) => k.grup))].sort().map((g) => (
                    <option key={g} value={g} />
                  ))}
                </datalist>
              </div>
              <div>
                <label className="text-sm text-gray-500 mb-1 block">Nama Kategori</label>
                <input type="text" placeholder="contoh: Timah Gulung"
                  value={formKat.nama}
                  onChange={(e) => setFormKat((f) => ({ ...f, nama: e.target.value }))}
                  className="border rounded px-3 py-2 w-full" />
              </div>
            </div>
            <button onClick={tambahKategori}
              className="mt-3 bg-blue-600 text-white rounded px-4 py-2 hover:bg-blue-700">
              Tambah
            </button>
            <button
  onClick={async () => {
    const seen = new Set()
    const toDelete = []
    daftarKategori.forEach((k) => {
      const key = `${k.frekuensi}|${k.grup}|${k.nama.toLowerCase().trim()}`
      if (seen.has(key)) {
        toDelete.push(k.id)
      } else {
        seen.add(key)
      }
    })
    if (toDelete.length === 0) {
      alert('Tidak ada duplikat ditemukan.')
      return
    }
    await Promise.all(toDelete.map((id) => deleteDoc(doc(db, 'kategoriOperasional', id))))
    alert(`${toDelete.length} duplikat berhasil dihapus.`)
  }}
  className="mt-3 ml-2 bg-red-500 text-white rounded px-4 py-2 hover:bg-red-600 text-sm">
  Hapus Duplikat Otomatis
</button>
          </div>

          {FREKUENSI_LIST.map((frek) => (
            <div key={frek} className="mb-6">
              <div className="flex items-center gap-2 mb-3">
                <span className={`px-3 py-1 rounded-full text-sm font-bold ${frekuensiColor[frek]}`}>
                  {frek}
                </span>
              </div>
              {grupPerFrekuensi(frek).map((g) => (
                <div key={g} className="bg-white shadow rounded-lg p-4 mb-3">
                  <p className="font-semibold text-gray-700 mb-2">{g}</p>
                  <div className="flex flex-col gap-2">
                    {kategoriPerGrupDanFrek(frek, g).map((k) => (
                      <div key={k.id} className="flex items-center gap-2 max-md:flex-wrap border max-md:border-gray-200 rounded px-3 py-2">
                        {editKatId === k.id ? (
                          <>
                            <select value={editKatData.frekuensi}
                              onChange={(e) => setEditKatData((d) => ({ ...d, frekuensi: e.target.value }))}
                              className="border rounded px-2 py-1 text-sm">
                              {FREKUENSI_LIST.map((f) => <option key={f} value={f}>{f}</option>)}
                            </select>
                            <input type="text" value={editKatData.grup}
                              onChange={(e) => setEditKatData((d) => ({ ...d, grup: e.target.value }))}
                              className="border rounded px-2 py-1 text-sm w-32" />
                            <input type="text" value={editKatData.nama}
                              onChange={(e) => setEditKatData((d) => ({ ...d, nama: e.target.value }))}
                              className="border rounded px-2 py-1 text-sm flex-1" />
                            <button onClick={simpanEditKat}
                              className="bg-yellow-500 text-white rounded px-3 py-1 text-xs hover:bg-yellow-600">Simpan</button>
                            <button onClick={() => setEditKatId(null)}
                              className="bg-gray-200 text-gray-700 rounded px-3 py-1 text-xs">Batal</button>
                          </>
                        ) : (
                          <>
                            <p className="flex-1 text-sm">{k.nama}</p>
                            <button onClick={() => { setEditKatId(k.id); setEditKatData({ frekuensi: k.frekuensi, grup: k.grup, nama: k.nama }) }}
                              className="text-blue-500 hover:text-blue-700 text-xs">Edit</button>
                            <button onClick={() => hapusKategori(k.id)}
                              className="text-red-500 hover:text-red-700 text-xs">Hapus</button>
                          </>
                        )}
                      </div>
                    ))}
                  </div>
                </div>
              ))}
            </div>
          ))}
        </>
      )}
    </div>
    </>
  )
}
