'use client'

import { useState, useEffect, useRef } from 'react'
import { db } from '@/lib/firebase'
import {
  collection,
  addDoc,
  onSnapshot,
  doc,
  updateDoc,
  query,
  orderBy,
  getDocs
} from 'firebase/firestore'
import { useAuth } from '@/lib/auth'

const SAPAAN_LIST = ['Kak', 'Tn', 'Ny', 'Mas', 'Mbak', 'Bp', 'Ibu']

const jenisUnitList = [
  'HP Android', 'HP iPhone', 'Tablet',
  'Laptop Biasa', 'Laptop Flagship', 'Macbook', 'Komputer', 'Lain-lain'
]

const statusList = [
  'Diterima', 'Masih Proses', 'Pending (Mitra)', 'Pending (User)',
  'Selesai (Blm Diambil)', 'Batal (Blm Diambil)', 'Selesai', 'Batal', 'Klaim Garansi'
]

const statusColor = {
  'Diterima': 'bg-blue-100 text-blue-700',
  'Masih Proses': 'bg-yellow-100 text-yellow-700',
  'Pending (Mitra)': 'bg-orange-100 text-orange-700',
  'Pending (User)': 'bg-purple-100 text-purple-700',
  'Selesai (Blm Diambil)': 'bg-green-100 text-green-700',
  'Batal (Blm Diambil)': 'bg-red-100 text-red-600',
  'Selesai': 'bg-green-200 text-green-800',
  'Batal': 'bg-red-200 text-red-800',
  'Klaim Garansi': 'bg-purple-200 text-purple-800',
}

const approvalColor = {
  'Approved': 'bg-green-100 text-green-700',
  'Rejected': 'bg-red-100 text-red-700',
  'Menunggu Approval': 'bg-yellow-100 text-yellow-700',
}

const formatRp = (n) => 'Rp ' + (n || 0).toLocaleString('id-ID')
const formatAngka = (nilai) => {
  if (!nilai && nilai !== 0) return ''
  return Number(nilai.toString().replace(/\D/g, '')).toLocaleString('id-ID')
}
const parseAngka = (nilai) => nilai.toString().replace(/\./g, '').replace(/\D/g, '')

// Ambil tanggal LOKAL (bukan UTC) dalam format YYYY-MM-DD — supaya tidak
// mundur satu hari di malam/dini hari WIB/WITA/WIT.
const tanggalLokal = (date = new Date()) => {
  const tahun = date.getFullYear()
  const bulan = String(date.getMonth() + 1).padStart(2, '0')
  const tgl = String(date.getDate()).padStart(2, '0')
  return `${tahun}-${bulan}-${tgl}`
}

// Status yang dianggap "sudah tuntas" — di luar ini garapan masih dianggap
// aktif/menggantung dan perlu diingatkan lama sejak masuknya.
const STATUS_SELESAI = ['Selesai', 'Batal']

const hariSejakMasuk = (tanggalMasuk) => {
  if (!tanggalMasuk) return null
  const msMasuk = new Date(tanggalMasuk + 'T00:00:00').getTime()
  const msIni = new Date(tanggalLokal() + 'T00:00:00').getTime()
  if (isNaN(msMasuk)) return null
  return Math.round((msIni - msMasuk) / (1000 * 60 * 60 * 24))
}

const URUTAN_JABATAN = ['CS', 'Helper', 'Teknisi', 'Owner']
const urutkanKaryawan = (list) => [...list].sort((a, b) => {
  const ia = URUTAN_JABATAN.indexOf(a.jabatan)
  const ib = URUTAN_JABATAN.indexOf(b.jabatan)
  return (ia === -1 ? URUTAN_JABATAN.length : ia) - (ib === -1 ? URUTAN_JABATAN.length : ib)
})

const formKosong = {
  kodeToko: '', karyawan: '', sapaan: 'Kak', namaPelanggan: '', noHp: '',
  alamat: '', kecamatan: '', kabupaten: '', jenisUnit: 'HP Android',
  merk: '', kerusakan: '', riwayatKerusakan: '',
  riwayatService: '', hasilPengecekan: '',
  estimasiPengerjaan: '', estimasiBiaya: '', status: 'Diterima',
  tanggalMasuk: '',
}

function WAModal({ judul, pesan, onKirim, onTutup }) {
  return (
    <div className="fixed inset-0 bg-black bg-opacity-50 flex items-center justify-center z-50 p-4">
      <div className="bg-white rounded-lg shadow-xl max-w-lg w-full max-h-screen overflow-y-auto">
        <div className="p-4 border-b flex justify-between items-center">
          <h3 className="font-bold">{judul}</h3>
          <button onClick={onTutup} className="text-gray-400 hover:text-gray-600 text-xl">×</button>
        </div>
        <div className="p-4">
          <div className="bg-green-50 border border-green-200 rounded-lg p-3 text-sm whitespace-pre-wrap font-mono leading-relaxed">
            {pesan}
          </div>
        </div>
        <div className="p-4 border-t flex gap-3">
          <button onClick={onTutup} className="flex-1 bg-gray-100 text-gray-700 rounded px-4 py-2 hover:bg-gray-200">Batal</button>
          <button onClick={onKirim} className="flex-1 bg-green-500 text-white rounded px-4 py-2 hover:bg-green-600 font-medium">Kirim WA</button>
        </div>
      </div>
    </div>
  )
}

function TombolStatus({ trx, onUbahStatus, onBukaWA }) {
  const s = trx.status
  const bisa = (arr) => arr.includes(s)

  const btn = (label, warna, onClick, aktif) => (
    <button key={label} onClick={aktif ? onClick : undefined}
      className={`text-xs px-2 py-1 rounded font-medium ${aktif ? warna : 'bg-gray-100 text-gray-300 cursor-not-allowed'}`}>
      {label}
    </button>
  )

  const nota = (label, tipe, aktif) => (
    <button key={tipe} onClick={aktif ? () => onBukaWA(tipe) : undefined}
      className={`text-xs px-2 py-1 rounded font-medium ${aktif ? 'bg-blue-100 text-blue-700 hover:bg-blue-200' : 'bg-gray-100 text-gray-300 cursor-not-allowed'}`}>
      {label}
    </button>
  )

  const masihProses = ['Diterima', 'Masih Proses', 'Pending (Mitra)', 'Pending (User)', 'Klaim Garansi']
  const sudahDone = ['Selesai (Blm Diambil)', 'Selesai']
  const sudahCancel = ['Batal (Blm Diambil)', 'Batal']
  const sudahDiambil = ['Selesai', 'Batal']

  return (
    <div className="flex flex-col gap-1.5">
      <div className="flex flex-wrap gap-1">
        {btn('▶ Mulai', 'bg-yellow-500 text-white hover:bg-yellow-600',
          () => onUbahStatus('Masih Proses'),
          bisa(['Diterima', 'Klaim Garansi', 'Pending (Mitra)', 'Pending (User)']))}
        {btn('⏸ Mitra', 'bg-orange-100 text-orange-700 hover:bg-orange-200',
          () => onUbahStatus('Pending (Mitra)'),
          bisa(['Masih Proses', 'Pending (User)']))}
        {btn('⏸ User', 'bg-purple-100 text-purple-700 hover:bg-purple-200',
          () => onUbahStatus('Pending (User)'),
          bisa(['Masih Proses', 'Pending (Mitra)']))}
        {btn('✓ Done', 'bg-green-500 text-white hover:bg-green-600',
          () => onUbahStatus('Selesai (Blm Diambil)', 'nota_done'),
          bisa(['Masih Proses', 'Pending (Mitra)', 'Pending (User)']))}
        {btn('✗ Cancel', 'bg-red-500 text-white hover:bg-red-600',
          () => onUbahStatus('Batal (Blm Diambil)', 'nota_cancel'),
          bisa(['Masih Proses', 'Pending (Mitra)', 'Pending (User)']))}
        {btn('📦 Diambil', 'bg-green-600 text-white hover:bg-green-700',
          () => onUbahStatus('Selesai', 'nota_selesai'),
          bisa(['Selesai (Blm Diambil)', 'Batal (Blm Diambil)']))}
        {btn('🔧 Garansi', 'bg-purple-500 text-white hover:bg-purple-600',
          () => onUbahStatus('Klaim Garansi'),
          bisa(['Selesai (Blm Diambil)', 'Selesai']))}
      </div>
      <div className="flex flex-wrap gap-1">
        {nota('📋 Nota Tinggal', 'nota_tinggal', bisa(masihProses))}
        {nota('✓ Nota Done', 'nota_done', bisa(sudahDone))}
        {nota('✗ Nota Cancel', 'nota_cancel', bisa(sudahCancel))}
        {nota('🏁 Nota Selesai', 'nota_selesai', bisa(sudahDiambil))}
      </div>
    </div>
  )
}

export default function Transaksi() {
  const { user } = useAuth()
  const [daftarTransaksi, setDaftarTransaksi] = useState([])
  const [ringkasanPekerjaan, setRingkasanPekerjaan] = useState({})
  const [daftarToko, setDaftarToko] = useState([])
  const [daftarKaryawan, setDaftarKaryawan] = useState([])
  const [form, setForm] = useState(() => ({ ...formKosong, tanggalMasuk: tanggalLokal() }))
  const [tokoDefault, setTokoDefault] = useState('')
  const [showForm, setShowForm] = useState(false)
  const [isLokal, setIsLokal] = useState(false)
  const [filterStatus, setFilterStatus] = useState('Semua')
  const [filterToko, setFilterToko] = useState('Semua')
  const [searchQuery, setSearchQuery] = useState('')
  const [expandId, setExpandId] = useState(null)
  const [waModal, setWaModal] = useState(null)
  const [editingTrxId, setEditingTrxId] = useState(null)
  const karyawanDipilihManual = useRef(false)

  useEffect(() => {
    const unsubToko = onSnapshot(collection(db, 'toko'), (snapshot) => {
      const data = snapshot.docs.map((d) => ({ id: d.id, ...d.data() }))
      setDaftarToko(data)
      if (data.length > 0) {
        setTokoDefault(data[0].kode)
        const kodeAwal = user?.role === 'toko' ? user.kodeToko : data[0].kode
        setForm((f) => ({ ...f, kodeToko: f.kodeToko === '' ? kodeAwal : f.kodeToko }))
        if (user?.role === 'toko') setFilterToko(user.kodeToko)
      }
    })

    const unsubKaryawan = onSnapshot(collection(db, 'karyawan'), (snapshot) => {
      setDaftarKaryawan(snapshot.docs.map((d) => ({ id: d.id, ...d.data() })))
    })

    const unsubTransaksi = onSnapshot(
      query(collection(db, 'transaksi'), orderBy('tanggalMasuk', 'desc')),
      async (snapshot) => {
        const data = snapshot.docs.map((d) => ({ id: d.id, ...d.data() }))
        setDaftarTransaksi(data)
        const ringkasan = {}
        await Promise.all(data.map(async (trx) => {
          const snap = await getDocs(collection(db, 'transaksi', trx.id, 'pekerjaan'))
          const pekerjaan = snap.docs.map((d) => ({ id: d.id, ...d.data() }))
          ringkasan[trx.id] = {
            jumlah: pekerjaan.length,
            totalBiaya: pekerjaan.reduce((s, p) => s + (p.biayaDeal || 0), 0),
            totalMargin: pekerjaan.reduce((s, p) => s + (p.margin || 0), 0),
            adaRejected: pekerjaan.some((p) => p.statusApproval === 'Rejected'),
            adaMenunggu: pekerjaan.some((p) => p.modalTF > 0 && (p.statusApproval || 'Menunggu Approval') === 'Menunggu Approval'),
            pekerjaan,
          }
        }))
        setRingkasanPekerjaan(ringkasan)
      }
    )
    return () => { unsubToko(); unsubKaryawan(); unsubTransaksi() }
  }, [user])

  // Default karyawan yang menginput: CS toko yang sedang aktif kalau ada, kalau
  // tidak ada CS di toko itu, pakai karyawan seadanya (yang pertama di daftar).
  // Berhenti menimpa pilihan begitu user memilih karyawan lain secara manual.
  useEffect(() => {
    if (karyawanDipilihManual.current) return
    const karyawanToko = daftarKaryawan.filter((k) => k.kodeToko === form.kodeToko)
    if (karyawanToko.length === 0) return
    const namaKaryawan = (k) => k.namaPanggilan || k.nama
    const cs = karyawanToko.find((k) => k.jabatan === 'CS')
    const target = namaKaryawan(cs || karyawanToko[0])
    if (form.karyawan !== target) setForm((f) => ({ ...f, karyawan: target }))
  }, [daftarKaryawan, form.kodeToko])

  const handleChange = (e) => {
    if (e.target.name === 'karyawan') karyawanDipilihManual.current = true
    setForm((f) => ({ ...f, [e.target.name]: e.target.value }))
  }

  const handleLokal = (checked) => {
    setIsLokal(checked)
    setForm((f) => checked
      ? { ...f, kecamatan: 'Mranggen', kabupaten: 'Demak' }
      : { ...f, kecamatan: '', kabupaten: '' })
  }

  const generateKodeService = async (kodeToko, tanggalMasuk) => {
    const tglAcuan = tanggalMasuk || tanggalLokal()
    const tgl = tglAcuan.replace(/-/g, '')
    const snapshot = await getDocs(collection(db, 'transaksi'))
    const hariIni = snapshot.docs.filter((d) => {
      const data = d.data()
      return data.kodeToko === kodeToko && data.tanggalMasuk === tglAcuan
    })
    return `${kodeToko}-${tgl}-${String(hariIni.length + 1).padStart(3, '0')}`
  }

  const tambahTransaksi = async () => {
    if (!form.namaPelanggan || !form.noHp || !form.merk) return

    if (editingTrxId) {
      // Mode edit: cuma perbarui data dasar garapan yang sudah ada, tidak
      // menyentuh kodeService/status/pembayaran/dsb yang sudah berjalan.
      await updateDoc(doc(db, 'transaksi', editingTrxId), {
        kodeToko: form.kodeToko,
        karyawan: form.karyawan,
        sapaan: form.sapaan,
        namaPelanggan: form.namaPelanggan,
        noHp: form.noHp,
        alamat: form.alamat,
        kecamatan: form.kecamatan,
        kabupaten: form.kabupaten,
        jenisUnit: form.jenisUnit,
        merk: form.merk,
        kerusakan: form.kerusakan,
        riwayatKerusakan: form.riwayatKerusakan,
        riwayatService: form.riwayatService,
        hasilPengecekan: form.hasilPengecekan,
        estimasiPengerjaan: form.estimasiPengerjaan,
        estimasiBiaya: Number(form.estimasiBiaya) || 0,
        tanggalMasuk: form.tanggalMasuk || tanggalLokal(),
      })
    } else {
      const tanggalMasuk = form.tanggalMasuk || tanggalLokal()
      const kodeService = await generateKodeService(form.kodeToko, tanggalMasuk)
      await addDoc(collection(db, 'transaksi'), {
        ...form,
        kodeService,
        tanggalMasuk,
        tanggalDone: '', tanggalDiambil: '',
        bayarCash: 0, nominalTF: 0, bayarVia: '',
        estimasiBiaya: Number(form.estimasiBiaya) || 0,
      })
    }

    karyawanDipilihManual.current = false
    const kodeAwal = user?.role === 'toko' ? user.kodeToko : tokoDefault
    setForm({ ...formKosong, kodeToko: kodeAwal, tanggalMasuk: tanggalLokal() })
    setIsLokal(false)
    setShowForm(false)
    setEditingTrxId(null)
  }

  const mulaiEditTrx = (trx) => {
    karyawanDipilihManual.current = true
    setForm({
      kodeToko: trx.kodeToko || '',
      karyawan: trx.karyawan || '',
      sapaan: trx.sapaan || 'Kak',
      namaPelanggan: trx.namaPelanggan || '',
      noHp: trx.noHp || '',
      alamat: trx.alamat || '',
      kecamatan: trx.kecamatan || '',
      kabupaten: trx.kabupaten || '',
      jenisUnit: trx.jenisUnit || 'HP Android',
      merk: trx.merk || '',
      kerusakan: trx.kerusakan || '',
      riwayatKerusakan: trx.riwayatKerusakan || '',
      riwayatService: trx.riwayatService || '',
      hasilPengecekan: trx.hasilPengecekan || '',
      estimasiPengerjaan: trx.estimasiPengerjaan || '',
      estimasiBiaya: trx.estimasiBiaya || '',
      status: trx.status,
      tanggalMasuk: trx.tanggalMasuk || tanggalLokal(),
    })
    setIsLokal(trx.kecamatan === 'Mranggen' && trx.kabupaten === 'Demak')
    setEditingTrxId(trx.id)
    setShowForm(true)
  }

  const batalForm = () => {
    karyawanDipilihManual.current = false
    const kodeAwal = user?.role === 'toko' ? user.kodeToko : tokoDefault
    setForm({ ...formKosong, kodeToko: kodeAwal, tanggalMasuk: tanggalLokal() })
    setIsLokal(false)
    setShowForm(false)
    setEditingTrxId(null)
  }

  const buatPesan = async (trx, tipe) => {
    const noHp = trx.noHp.startsWith('0') ? '62' + trx.noHp.slice(1) : trx.noHp
    const snap = await getDocs(collection(db, 'transaksi', trx.id, 'pekerjaan'))
    const pekerjaan = snap.docs.map((d) => d.data())
    const totalBiaya = pekerjaan.reduce((s, p) => s + (p.biayaDeal || 0), 0)
    const totalBayar = (trx.bayarCash || 0) + (trx.nominalTF || 0)
    const sisa = totalBiaya - totalBayar
    const statusBayar = sisa <= 0 ? 'LUNAS' : totalBayar === 0
      ? 'Belum Bayar' : `DP - Sisa ${formatRp(sisa)}`

    let pesan = '', judul = ''

    if (tipe === 'nota_tinggal') {
      judul = 'Nota Tinggal'
      const baris = [
        `Halo ${trx.sapaan || 'Kak'} ${trx.namaPelanggan},`, ``,
        `Terima kasih sudah mempercayakan perangkat Kakak kepada kami.`, ``,
        `Detail service:`,
        `- No. Service : ${trx.kodeService}`,
        `- Perangkat   : ${trx.merk}`,
        `- Keluhan     : ${trx.kerusakan}`,
      ]
      if (trx.estimasiPengerjaan) baris.push(`- Est. Waktu  : ${trx.estimasiPengerjaan}`)
      if (trx.estimasiBiaya > 0) baris.push(`- Est. Biaya  : ${formatRp(trx.estimasiBiaya)}`)
      baris.push(``, `Pantau status: https://massiveindonesia.com/cek-status-service/?nomor=${trx.kodeService}`)
      baris.push(``, `Kami akan hubungi Kakak jika ada perkembangan. Terima kasih!`)
      pesan = baris.join('\n')
    } else if (tipe === 'nota_done') {
      judul = 'Nota Done'
      const baris = [
        `Halo ${trx.sapaan || 'Kak'} ${trx.namaPelanggan},`, ``,
        `Perangkat ${trx.merk} Kakak sudah selesai dan siap diambil!`, ``,
        `No. Service: ${trx.kodeService}`,
      ]
      if (pekerjaan.length > 0) {
        baris.push(``, `Ringkasan Pengerjaan:`)
        pekerjaan.forEach((p, i) => {
          baris.push(`${i + 1}. ${p.subKategori || p.kategori}${p.rincian ? ` (${p.rincian})` : ''}`)
        })
      }
      baris.push(``, `Silakan datang ke toko untuk mengambil perangkat Kakak ya!`)
      pesan = baris.join('\n')
    } else if (tipe === 'nota_cancel') {
      judul = 'Nota Cancel'
      const baris = [
        `Halo ${trx.sapaan || 'Kak'} ${trx.namaPelanggan},`, ``,
        `Kami informasikan bahwa proses service ${trx.merk} Kakak tidak dapat dilanjutkan.`, ``,
        `No. Service: ${trx.kodeService}`, ``,
        `Silakan datang ke toko untuk mengambil kembali perangkat Kakak.`,
        `Mohon maaf atas ketidaknyamanannya. Terima kasih!`,
      ]
      pesan = baris.join('\n')
    } else if (tipe === 'nota_selesai') {
      judul = 'Nota Transaksi Selesai'
      const baris = [
        `Halo ${trx.sapaan || 'Kak'} ${trx.namaPelanggan},`, ``,
        `Terima kasih sudah mengambil perangkat Kakak!`, ``,
        `Ringkasan lengkap service Kakak:`, ``,
        `No. Service : ${trx.kodeService}`,
        `Perangkat   : ${trx.merk}`,
        `Keluhan Awal: ${trx.kerusakan}`,
      ]
      if (pekerjaan.length > 0) {
        baris.push(``, `Rincian Pengerjaan:`)
        pekerjaan.forEach((p, i) => {
          baris.push(`${i + 1}. ${p.subKategori || p.kategori}${p.rincian ? ` (${p.rincian})` : ''}`)
          if (p.garansi) baris.push(`   Garansi: ${p.garansi}`)
        })
        const adaGaransi = pekerjaan.filter((p) => p.garansi)
        if (adaGaransi.length > 0) {
          baris.push(``, `Catatan Garansi:`)
          adaGaransi.forEach((p) => {
            baris.push(`- ${p.subKategori || p.kategori}: ${p.garansi}`)
          })
          baris.push(`  *Berlaku untuk kerusakan yang sama, tidak berlaku jika ada kerusakan fisik baru`)
        }
      }
      baris.push(``, `Pembayaran:`)
      if (trx.bayarCash > 0) baris.push(`- Cash : ${formatRp(trx.bayarCash)}`)
      if (trx.nominalTF > 0) baris.push(`- TF   : ${formatRp(trx.nominalTF)} (${trx.bayarVia || '-'})`)
      baris.push(`- Status: ${statusBayar}`)
      baris.push(``, `Satu hal Kak, boleh kami minta pendapatnya?`, ``,
        `"Apakah pelayanan kami sudah sesuai atau masih ada yang kurang? Masukan Kakak sangat berarti untuk kami."`,
        ``, `Terima kasih sudah mempercayakan perangkat Kakak kepada kami!`,
        `— Tim Massive Service Indonesia`)
      pesan = baris.join('\n')
    }

    return { judul, pesan, noHp }
  }

  const handleUbahStatus = async (trx, statusBaru, tipNota) => {
    const updateData = { status: statusBaru }
    if (statusBaru === 'Selesai (Blm Diambil)') updateData.tanggalDone = new Date().toISOString().slice(0, 10)
    if (statusBaru === 'Selesai') updateData.tanggalDiambil = new Date().toISOString().slice(0, 10)
    await updateDoc(doc(db, 'transaksi', trx.id), updateData)
    if (tipNota) {
      const hasil = await buatPesan({ ...trx, ...updateData }, tipNota)
      setWaModal(hasil)
    }
  }

  const handleBukaWA = async (trx, tipe) => {
    const hasil = await buatPesan(trx, tipe)
    setWaModal(hasil)
  }

  const kirimWA = () => {
    if (!waModal) return
    window.open(`https://wa.me/${waModal.noHp}?text=${encodeURIComponent(waModal.pesan)}`, '_blank')
    setWaModal(null)
  }

  const statusBayarLabel = (trx, ringkasan) => {
    if (!ringkasan || ringkasan.jumlah === 0) return null
    const totalBayar = (trx.bayarCash || 0) + (trx.nominalTF || 0)
    const sisa = ringkasan.totalBiaya - totalBayar
    if (sisa <= 0) return { label: 'LUNAS', color: 'text-green-600 font-bold' }
    if (totalBayar === 0) return { label: 'Belum Bayar', color: 'text-red-500' }
    return { label: `DP Sisa ${formatRp(sisa)}`, color: 'text-orange-500' }
  }

  // Kelompok urutan kartu: Diterima & Masih Proses dulu, lalu Selesai (Blm
  // Diambil), lalu Batal (Blm Diambil) — status lain menyusul di belakang
  // dengan urutan aslinya (dari query, tanggalMasuk terbaru dulu). Di dalam
  // masing-masing kelompok, urutkan berdasarkan tanggal masuk (paling lama dulu).
  const KELOMPOK_URUTAN = [
    ['Diterima', 'Masih Proses'],
    ['Selesai (Blm Diambil)'],
    ['Batal (Blm Diambil)'],
  ]
  const kelompokKe = (status) => {
    const idx = KELOMPOK_URUTAN.findIndex((grup) => grup.includes(status))
    return idx === -1 ? KELOMPOK_URUTAN.length : idx
  }

  const filtered = daftarTransaksi
    .filter((t) => {
      const cocokStatus = filterStatus === 'Semua' || t.status === filterStatus
      const cocokToko = filterToko === 'Semua' || t.kodeToko === filterToko
      const q = searchQuery.toLowerCase()
      const cocokSearch = !q || [t.namaPelanggan, t.noHp, t.kodeService, t.merk, t.kerusakan]
        .some((v) => v?.toLowerCase().includes(q))
      return cocokStatus && cocokToko && cocokSearch
    })
    .map((t, i) => ({ t, i }))
    .sort((a, b) => {
      const ka = kelompokKe(a.t.status)
      const kb = kelompokKe(b.t.status)
      if (ka !== kb) return ka - kb
      if (ka < KELOMPOK_URUTAN.length) {
        return (a.t.tanggalMasuk || '').localeCompare(b.t.tanggalMasuk || '')
      }
      return a.i - b.i
    })
    .map(({ t }) => t)

  const isRoleToko = user?.role === 'toko'

  return (
    <div className="p-4 max-w-screen-2xl mx-auto">
      {waModal && (
        <WAModal judul={waModal.judul} pesan={waModal.pesan}
          onKirim={kirimWA} onTutup={() => setWaModal(null)} />
      )}

      {/* Header */}
      <div className="flex justify-between items-center mb-3">
        <h1 className="text-xl font-bold">Transaksi Service</h1>
        <button onClick={() => setShowForm(true)}
          className="bg-blue-600 text-white rounded px-3 py-1.5 text-sm hover:bg-blue-700">
          + Transaksi Baru
        </button>
      </div>

      {/* Form — ditampilkan sebagai popup, baik untuk transaksi baru maupun edit */}
      {showForm && (
        <div className="fixed inset-0 bg-black bg-opacity-50 flex items-center justify-center z-50 p-4"
          onClick={batalForm}>
        <div className="bg-white shadow-xl rounded-lg p-4 mb-4 w-full max-w-3xl max-h-[90vh] overflow-y-auto"
          onClick={(e) => e.stopPropagation()}>
          <div className="flex flex-col gap-3">
            <div className="flex justify-between items-center -mb-1">
              <p className="font-bold text-sm">
                {editingTrxId ? '✏️ Edit Info Dasar Garapan' : '+ Transaksi Baru'}
              </p>
              <button onClick={batalForm} className="text-gray-400 hover:text-gray-600 text-xl leading-none">×</button>
            </div>
            <div className="grid grid-cols-2 md:grid-cols-3 gap-2">
              <div>
                <label className="text-xs text-gray-500 mb-1 block">Diinput oleh</label>
                <select name="karyawan" value={form.karyawan}
                  onChange={handleChange} className="border rounded px-2 py-1.5 w-full text-sm">
                  {urutkanKaryawan(daftarKaryawan
                    .filter((k) => k.kodeToko === form.kodeToko))
                    .map((k) => (
                      <option key={k.id} value={k.namaPanggilan || k.nama}>
                        {k.namaPanggilan || k.nama}{k.jabatan ? ` (${k.jabatan})` : ''}
                      </option>
                    ))}
                </select>
              </div>
              {!isRoleToko && (
                <div>
                  <label className="text-xs text-gray-500 mb-1 block">Toko</label>
                  <select name="kodeToko" value={form.kodeToko}
                    onChange={handleChange} className="border rounded px-2 py-1.5 w-full text-sm">
                    {daftarToko.map((t) => (
                      <option key={t.id} value={t.kode}>{t.kode}</option>
                    ))}
                  </select>
                </div>
              )}
              <div>
                <label className="text-xs text-gray-500 mb-1 block">Tanggal Masuk</label>
                <input name="tanggalMasuk" type="date"
                  value={form.tanggalMasuk} onChange={handleChange}
                  className="border rounded px-2 py-1.5 w-full text-sm" />
              </div>
            </div>
            <div className="grid grid-cols-3 gap-2">
              <div>
                <label className="text-xs text-gray-500 mb-1 block">Nama Pelanggan</label>
                <div className="flex gap-1">
                  <select name="sapaan" value={form.sapaan}
                    onChange={handleChange}
                    className="border rounded px-1 py-1.5 text-sm w-20 shrink-0">
                    {SAPAAN_LIST.map((s) => <option key={s} value={s}>{s}</option>)}
                  </select>
                  <input name="namaPelanggan" type="text" placeholder="Nama"
                    value={form.namaPelanggan} onChange={handleChange}
                    className="border rounded px-2 py-1.5 w-full text-sm" />
                </div>
              </div>
              <div>
                <label className="text-xs text-gray-500 mb-1 block">No WA</label>
                <input name="noHp" type="text" placeholder="08xx"
                  value={form.noHp} onChange={handleChange}
                  className="border rounded px-2 py-1.5 w-full text-sm" />
              </div>
              <div>
                <label className="text-xs text-gray-500 mb-1 block">Alamat</label>
                <input name="alamat" type="text" placeholder="Nama jalan, RT/RW, dsb"
                  value={form.alamat} onChange={handleChange}
                  className="border rounded px-2 py-1.5 w-full text-sm" />
              </div>
            </div>
            <div className="grid grid-cols-2 md:grid-cols-4 gap-2">
              <div>
                <label className="text-xs text-gray-500 mb-1 block">Kecamatan</label>
                <input name="kecamatan" type="text" placeholder="Kecamatan"
                  value={form.kecamatan} onChange={handleChange}
                  readOnly={isLokal}
                  className={`border rounded px-2 py-1.5 w-full text-sm ${isLokal ? 'bg-gray-100' : ''}`} />
              </div>
              <div>
                <label className="text-xs text-gray-500 mb-1 block">Kabupaten</label>
                <input name="kabupaten" type="text" placeholder="Kabupaten"
                  value={form.kabupaten} onChange={handleChange}
                  readOnly={isLokal}
                  className={`border rounded px-2 py-1.5 w-full text-sm ${isLokal ? 'bg-gray-100' : ''}`} />
              </div>
            </div>
            <div className="flex items-center gap-2">
              <input type="checkbox" id="lokal" checked={isLokal}
                onChange={(e) => handleLokal(e.target.checked)} className="w-3.5 h-3.5" />
              <label htmlFor="lokal" className="text-xs text-gray-600">Lokal Mranggen, Demak</label>
            </div>
            <div className="grid grid-cols-1 md:grid-cols-3 gap-2">
              <div>
                <label className="text-xs text-gray-500 mb-1 block">Jenis Unit</label>
                <select name="jenisUnit" value={form.jenisUnit}
                  onChange={handleChange} className="border rounded px-2 py-1.5 w-full text-sm">
                  {jenisUnitList.map((j) => <option key={j} value={j}>{j}</option>)}
                </select>
              </div>
              <div>
                <label className="text-xs text-gray-500 mb-1 block">Merk / Tipe</label>
                <input name="merk" type="text" placeholder="Samsung A52"
                  value={form.merk} onChange={handleChange}
                  className="border rounded px-2 py-1.5 w-full text-sm" />
              </div>
              <div>
                <label className="text-xs text-gray-500 mb-1 block">Keluhan</label>
                <input name="kerusakan" type="text" placeholder="LCD pecah"
                  value={form.kerusakan} onChange={handleChange}
                  className="border rounded px-2 py-1.5 w-full text-sm" />
              </div>
            </div>
            <div className="grid grid-cols-1 md:grid-cols-3 gap-2">
              <div>
                <label className="text-xs text-gray-500 mb-1 block">Riwayat Sebelum Rusak</label>
                <textarea name="riwayatKerusakan" placeholder="Habis jatuh, kena air..."
                  value={form.riwayatKerusakan} onChange={handleChange}
                  rows={2} className="border rounded px-2 py-1.5 w-full text-sm resize-none" />
              </div>
              <div>
                <label className="text-xs text-gray-500 mb-1 block">Riwayat Service</label>
                <textarea name="riwayatService" placeholder="Pernah service sebelumnya..."
                  value={form.riwayatService} onChange={handleChange}
                  rows={2} className="border rounded px-2 py-1.5 w-full text-sm resize-none" />
              </div>
              <div>
                <label className="text-xs text-gray-500 mb-1 block">Hasil Pengecekan</label>
                <textarea name="hasilPengecekan" placeholder="LCD masih hidup..."
                  value={form.hasilPengecekan} onChange={handleChange}
                  rows={2} className="border rounded px-2 py-1.5 w-full text-sm resize-none" />
              </div>
            </div>
            <div className="grid grid-cols-2 md:grid-cols-4 gap-2">
              <div>
                <label className="text-xs text-gray-500 mb-1 block">Est. Pengerjaan</label>
                <input name="estimasiPengerjaan" type="text" placeholder="1-2 hari"
                  value={form.estimasiPengerjaan} onChange={handleChange}
                  className="border rounded px-2 py-1.5 w-full text-sm" />
              </div>
              <div>
                <label className="text-xs text-gray-500 mb-1 block">Est. Biaya (Rp)</label>
                <input type="text" placeholder="250.000"
                  value={formatAngka(form.estimasiBiaya)}
                  onChange={(e) => setForm((f) => ({ ...f, estimasiBiaya: parseAngka(e.target.value) }))}
                  className="border rounded px-2 py-1.5 w-full text-sm" />
              </div>
            </div>
            <button onClick={tambahTransaksi}
              className="bg-blue-600 text-white rounded px-4 py-2 text-sm hover:bg-blue-700">
              {editingTrxId ? 'Simpan Perubahan' : 'Simpan Transaksi'}
            </button>
          </div>
        </div>
        </div>
      )}

      {/* Filter + Search */}
      <div className="flex gap-2 mb-3 flex-wrap">
        <input type="text"
          placeholder="Cari nama, no HP, kode, merk, kerusakan..."
          value={searchQuery}
          onChange={(e) => setSearchQuery(e.target.value)}
          className="border rounded px-3 py-1.5 text-sm flex-1 min-w-48" />
        {!isRoleToko && (
          <select value={filterToko} onChange={(e) => setFilterToko(e.target.value)}
            className="border rounded px-3 py-1.5 text-sm">
            <option value="Semua">Semua Toko</option>
            {daftarToko.map((t) => <option key={t.id} value={t.kode}>{t.kode}</option>)}
          </select>
        )}
        <select value={filterStatus} onChange={(e) => setFilterStatus(e.target.value)}
          className="border rounded px-3 py-1.5 text-sm">
          <option value="Semua">Semua Status</option>
          {statusList.map((s) => <option key={s} value={s}>{s}</option>)}
        </select>
        <span className="text-xs text-gray-400 self-center">{filtered.length} transaksi</span>
      </div>

      {/* Daftar Transaksi — lebar kartu pakem 370px, jumlah kolom menyesuaikan lebar layar */}
      <div className="grid gap-3 items-start" style={{ gridTemplateColumns: 'repeat(auto-fill, 500px)' }}>
        {filtered.length === 0 ? (
          <div className="col-span-full bg-white shadow rounded-lg p-8 text-center text-gray-400 text-sm">
            Belum ada transaksi.
          </div>
        ) : (
          filtered.map((trx) => {
            const ringkasan = ringkasanPekerjaan[trx.id]
            const bayar = statusBayarLabel(trx, ringkasan)
            const isExpand = expandId === trx.id
            const belumTuntas = !STATUS_SELESAI.includes(trx.status)
            const lamaHari = belumTuntas ? hariSejakMasuk(trx.tanggalMasuk) : null

            return (
              <div key={trx.id} className={`bg-white shadow-sm rounded-lg overflow-hidden border-l-4 flex flex-col ${
                ringkasan?.adaRejected ? 'border-red-400' :
                ringkasan?.adaMenunggu ? 'border-yellow-400' :
                trx.status === 'Klaim Garansi' ? 'border-purple-400' :
                'border-transparent'
              }`}>
                {ringkasan?.adaRejected && (
                  <div className="bg-red-500 text-white text-xs font-bold px-3 py-1 flex items-center gap-1">
                    ⚠ Ada TF yang DITOLAK — cek Edit Eksekusi
                  </div>
                )}
                <div className="px-4 py-3 flex flex-col flex-1">

                  {/* Nama + Status */}
                  <div className="flex justify-between items-start mb-1">
                    <div className="flex items-center gap-1.5 flex-wrap">
                      <span className="font-bold text-sm">{trx.namaPelanggan}</span>
                      <span className={`text-xs px-1.5 py-0.5 rounded-full font-medium ${statusColor[trx.status] || 'bg-gray-100 text-gray-600'}`}>
                        {trx.status}
                      </span>
                      <button onClick={() => mulaiEditTrx(trx)}
                        className="text-[10px] text-blue-500 hover:text-blue-700" title="Edit info dasar">
                        ✏️
                      </button>
                    </div>
                    <span className="text-xs text-gray-500 font-semibold shrink-0 ml-1">{trx.kodeToko}</span>
                  </div>

                  {/* Diinput oleh */}
                  {trx.karyawan && (
                    <div className="text-xs text-gray-500 mb-1">
                      👤 {trx.karyawan}
                    </div>
                  )}

                  {/* Badge alert */}
                  {ringkasan?.adaRejected && (
                    <div className="flex gap-1 mb-1 flex-wrap">
                      <span className="text-xs px-1.5 py-0.5 rounded-full bg-red-100 text-red-700 font-medium">⚠ TF Rejected</span>
                    </div>
                  )}

                  {/* Merk + Kendala */}
                  <div className="text-xs mb-2">
                    <span className="font-medium text-gray-700">{trx.merk}</span>
                    <span className="text-gray-500"> • {trx.kerusakan}</span>
                  </div>

                  {/* Expand */}
                  <button onClick={() => setExpandId(isExpand ? null : trx.id)}
                    className="text-xs text-blue-500 hover:text-blue-700 mb-2 text-left">
                    {isExpand ? '▲ Tutup Rincian' : '▼ Lihat Rincian'}
                  </button>

                  {isExpand && (
                    <div className="border-t pt-2 mb-2 flex flex-col gap-2">
                      <div className="text-xs text-gray-400">
                        {trx.kodeService} • {trx.tanggalMasuk}
                      </div>
                      <div className="text-xs text-gray-400">
                        {trx.noHp}{trx.alamat && ` • ${trx.alamat}`}
                      </div>
                      {(trx.kecamatan || trx.kabupaten) && (
                        <div className="text-xs text-gray-400">
                          {[trx.kecamatan, trx.kabupaten].filter(Boolean).join(', ')}
                        </div>
                      )}
                      {(trx.riwayatKerusakan || trx.riwayatService || trx.hasilPengecekan) && (
                        <div className="bg-blue-50 rounded p-2 text-xs flex flex-col gap-0.5">
                          {trx.riwayatKerusakan && <p>⚡ {trx.riwayatKerusakan}</p>}
                          {trx.riwayatService && <p>🔩 {trx.riwayatService}</p>}
                          {trx.hasilPengecekan && <p>🔍 {trx.hasilPengecekan}</p>}
                          {trx.estimasiPengerjaan && <p>⏱ {trx.estimasiPengerjaan}</p>}
                          {trx.estimasiBiaya > 0 && <p>💰 Est: {formatRp(trx.estimasiBiaya)}</p>}
                        </div>
                      )}
                      {ringkasan?.pekerjaan?.length > 0 && (
                        <div className="flex flex-col gap-1">
                          {ringkasan.pekerjaan.map((p) => (
                            <div key={p.id} className={`bg-gray-50 rounded p-2 text-xs border-l-2 ${
                              p.statusApproval === 'Rejected' ? 'border-l-red-400' :
                              (p.modalTF > 0 && (p.statusApproval || 'Menunggu Approval') === 'Menunggu Approval') ? 'border-l-yellow-400' : 'border-l-transparent'
                            }`}>
                              <div className="flex justify-between items-start mb-1">
                                <div>
                                  <p className="font-semibold">{p.subKategori || p.kategori}</p>
                                  <p className="text-gray-400">{p.kategori} • {p.teknisi}</p>
                                  {p.rincian && <p className="text-gray-400">{p.rincian}</p>}
                                  {p.garansi && <p className="text-gray-500">Garansi: {p.garansi}</p>}
                                </div>
                                <div className="text-right shrink-0 ml-2">
                                  <p className="font-bold">{formatRp(p.biayaDeal)}</p>
                                  <p className="text-green-600">{formatRp(p.margin)}</p>
                                </div>
                              </div>
                              <div className="flex flex-wrap gap-1.5 items-center border-t border-gray-200 pt-1">
                                <span className={p.modalTF > 0 ? 'text-orange-600' : 'text-gray-400'}>
                                  TF: {formatRp(p.modalTF || 0)}{p.tanggalTF && ` (${p.tanggalTF})`}
                                </span>
                                <span className={p.modalCash > 0 ? 'text-orange-600' : 'text-gray-400'}>
                                  Cash: {formatRp(p.modalCash || 0)}
                                </span>
                                {(!p.modalTF || p.modalTF === 0) && (!p.modalCash || p.modalCash === 0) && (
                                  <span className="text-gray-400 italic">Tidak ada modal</span>
                                )}
                                {p.modalTF > 0 && (
                                  <span className={`px-1.5 py-0.5 rounded-full font-medium ${approvalColor[p.statusApproval] || approvalColor['Menunggu Approval']}`}>
                                    {p.statusApproval || 'Menunggu Approval'}
                                  </span>
                                )}
                                {p.statusApproval === 'Rejected' && p.alasanReject && (
                                  <span className="text-red-600">— {p.alasanReject}</span>
                                )}
                              </div>
                            </div>
                          ))}
                        </div>
                      )}
                    </div>
                  )}

                  {/* Tombol aksi — selalu di bawah */}
                  <div className="border-t pt-2 mt-auto flex flex-col gap-1.5">
                    {(belumTuntas && lamaHari !== null) || (!ringkasan?.adaRejected && ringkasan?.adaMenunggu) || bayar ? (
                      <div className="flex flex-wrap items-center gap-1.5">
                        {belumTuntas && lamaHari !== null && (
                          <span className={`text-xs px-1.5 py-0.5 rounded-full font-medium ${
                            lamaHari >= 7 ? 'bg-red-100 text-red-700' :
                            lamaHari >= 3 ? 'bg-yellow-100 text-yellow-700' :
                            'bg-gray-100 text-gray-500'
                          }`}>
                            ⏳ {lamaHari <= 0 ? 'Baru masuk hari ini' : `Sudah ${lamaHari} hari sejak masuk`}
                          </span>
                        )}
                        {!ringkasan?.adaRejected && ringkasan?.adaMenunggu && (
                          <span className="text-xs px-1.5 py-0.5 rounded-full bg-yellow-100 text-yellow-700 font-medium">⏳ TF Menunggu</span>
                        )}
                        {bayar && (
                          <span className={`text-xs px-1.5 py-0.5 rounded-full font-medium ${
                            bayar.label === 'LUNAS' ? 'bg-gray-100 text-gray-500' :
                            bayar.label === 'Belum Bayar' ? 'bg-red-100 text-red-700' :
                            'bg-orange-100 text-orange-700'
                          }`}>
                            💰 {bayar.label}
                          </span>
                        )}
                      </div>
                    ) : null}
                    <div className="border-t pt-1.5 flex justify-end">
                      <button onClick={() => window.location.href = `/transaksi/${trx.id}`}
                        className="text-xs px-2 py-1 rounded bg-gray-100 text-gray-600 hover:bg-gray-200">
                        🛠️ Edit Eksekusi
                      </button>
                    </div>
                  </div>
                </div>
              </div>
            )
          })
        )}
      </div>
    </div>
  )
}