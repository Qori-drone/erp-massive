'use client'

import { useState, useEffect, useRef } from 'react'
import { db } from '@/lib/firebase'
import { useAuth } from '@/lib/auth'
import {
  collection,
  onSnapshot,
  getDocs,
  addDoc,
  updateDoc,
  doc,
  query,
  orderBy,
  where
} from 'firebase/firestore'

const formatRp = (n) => 'Rp ' + (n || 0).toLocaleString('id-ID')

const formatAngka = (nilai) => {
  if (!nilai) return ''
  return Number(nilai.toString().replace(/\D/g, '')).toLocaleString('id-ID')
}

const parseAngka = (nilai) =>
  nilai.toString().replace(/\./g, '').replace(/\D/g, '')

const HARI = ['Minggu','Senin','Selasa','Rabu','Kamis','Jumat','Sabtu']
const BULAN_NAMA = ['Januari','Februari','Maret','April','Mei','Juni',
  'Juli','Agustus','September','Oktober','November','Desember']

const STANDAR_KPI = {
  'Teknisi': [
    { poin: 0, label: 'Evaluasi' },
    { poin: 2.5, label: 'Zona Aman' },
    { poin: 3.0, label: 'Dipertimbangkan Naik Gaji' },
    { poin: 3.5, label: 'Langsung Naik Gaji' },
  ],
  'Helper': [
    { poin: 0, label: 'Evaluasi' },
    { poin: 3.0, label: 'Zona Aman' },
    { poin: 3.5, label: 'Dipertimbangkan Naik Gaji' },
    { poin: 4.0, label: 'Langsung Naik Gaji' },
  ],
}

const getLabelKPI = (jabatan, poin) => {
  const tabel = STANDAR_KPI[jabatan]
  if (!tabel) return { label: 'Tidak ada standar', warna: 'text-blue-600' }
  let hasil = tabel[0]
  for (const t of tabel) {
    if (poin >= t.poin) hasil = t
  }
  if (hasil.label === 'Evaluasi') return { label: hasil.label, warna: 'text-red-600' }
  if (hasil.label === 'Zona Aman') return { label: hasil.label, warna: 'text-yellow-600' }
  return { label: hasil.label, warna: 'text-green-600' }
}

export default function Penggajian() {
  const { user } = useAuth()
  const isFinance = user?.role === 'owner'
  const [daftarKaryawan, setDaftarKaryawan] = useState([])
  const [daftarRekening, setDaftarRekening] = useState([])
  const [rekeningApprove, setRekeningApprove] = useState({})
  const [filterBulan, setFilterBulan] = useState(
    new Date().toISOString().slice(0, 7)
  )
  const [karyawanDipilih, setKaryawanDipilih] = useState(null)
  const [presensiData, setPresensiData] = useState([])
  const [kasbonData, setKasbonData] = useState([])
  const [dataPekerjaan, setDataPekerjaan] = useState([])
  const [bonus, setBonus] = useState([
    { nominal: '', keterangan: '' },
    { nominal: '', keterangan: '' },
    { nominal: '', keterangan: '' },
  ])
  const [slipTerbuka, setSlipTerbuka] = useState(false)
  const [riwayatGaji, setRiwayatGaji] = useState([])
  const slipRef = useRef(null)

  useEffect(() => {
    const unsub = onSnapshot(collection(db, 'karyawan'), (snap) => {
      const data = snap.docs
        .map((d) => ({ id: d.id, ...d.data() }))
        .filter((k) => k.statusAktif && k.role !== 'owner')
        .sort((a, b) => (a.nama || '').localeCompare(b.nama || ''))
      setDaftarKaryawan(data)
    })

    const unsubGaji = onSnapshot(
      query(collection(db, 'penggajian'), orderBy('bulan', 'desc')),
      (snap) => {
        setRiwayatGaji(snap.docs.map((d) => ({ id: d.id, ...d.data() })))
      }
    )

    const unsubRekening = onSnapshot(collection(db, 'rekeningKasPusat'), (snap) => {
      setDaftarRekening(
        snap.docs
          .map((d) => ({ id: d.id, ...d.data() }))
          .filter((r) => r.pemegang === 'finance')
      )
    })

    return () => { unsub(); unsubGaji(); unsubRekening() }
  }, [])

  useEffect(() => {
    const ambil = async () => {
      // Presensi bulan ini
      const snapPre = await getDocs(collection(db, 'presensi'))
      const pre = snapPre.docs
        .map((d) => ({ id: d.id, ...d.data() }))
        .filter((p) => p.tanggal?.startsWith(filterBulan))
      setPresensiData(pre)

      // Kasbon belum dipotong
      const snapKb = await getDocs(collection(db, 'kasbon'))
      const kb = snapKb.docs
        .map((d) => ({ id: d.id, ...d.data() }))
        .filter((k) => k.status === 'Belum Dipotong')
      setKasbonData(kb)

      // Pekerjaan bulan ini
      const snapTrx = await getDocs(collection(db, 'transaksi'))
      const trxBulanIni = snapTrx.docs
        .map((d) => ({ id: d.id, ...d.data() }))
        .filter((t) => t.tanggalMasuk?.startsWith(filterBulan))

      const semuaPekerjaan = []
      await Promise.all(trxBulanIni.map(async (trx) => {
        const snapPek = await getDocs(
          collection(db, 'transaksi', trx.id, 'pekerjaan')
        )
        snapPek.docs.forEach((d) => {
          semuaPekerjaan.push({ ...d.data(), tanggal: trx.tanggalMasuk })
        })
      }))
      setDataPekerjaan(semuaPekerjaan)
    }
    ambil()
    setKaryawanDipilih(null)
    setSlipTerbuka(false)
  }, [filterBulan])

  const hitungGaji = (karyawan) => {
    if (!karyawan) return null
    const presensiK = presensiData.filter((p) => p.idKaryawan === karyawan.id)
      .sort((a, b) => a.tanggal.localeCompare(b.tanggal))

    const hadirPagi = presensiK.filter((p) => p.status === 'Hadir: Shift Pagi').length
    const hadirSiang = presensiK.filter((p) => p.status === 'Hadir: Shift Siang').length
    const liburBonus = presensiK.filter((p) => p.status === 'Libur (Bonus)').length
    const totalHariGaji = hadirPagi + hadirSiang + liburBonus
    const totalHariMakan = hadirPagi + hadirSiang

    const gajiPokok = totalHariGaji * (karyawan.gajiHarian || 0)
    const totalMakan = totalHariMakan * (karyawan.uangMakan || 0)
    const totalBonus = bonus.reduce((s, b) => s + (Number(parseAngka(b.nominal || '')) || 0), 0)

    const kasbonK = kasbonData.filter((k) => k.idKaryawan === karyawan.id)
    const totalKasbon = kasbonK.reduce((s, k) => s + (k.jumlah || 0), 0)
    const tanggalKasbon = kasbonK.map((k) => {
      const d = new Date(k.tanggal)
      return `${String(d.getDate()).padStart(2, '0')}`
    }).join(', ')

    const totalKeseluruhan = gajiPokok + totalMakan + totalBonus
    const gajiBersih = totalKeseluruhan - totalKasbon

    // KPI
    const namaNormalized = karyawan.nama?.toLowerCase().trim()
    const pekerjaanK = dataPekerjaan.filter(
      (p) => p.teknisi?.toLowerCase().trim() === namaNormalized
    )
    const totalMargin = pekerjaanK.reduce((s, p) => s + (p.margin || 0), 0)
    const pendapatan = gajiPokok + totalMakan
    const poinPerforma = pendapatan > 0
      ? Math.round((totalMargin / pendapatan) * 100) / 100 : 0
    const unitDone = totalHariGaji > 0
      ? Math.round((pekerjaanK.length / totalHariGaji) * 100) / 100 : 0

    return {
      presensiK, hadirPagi, hadirSiang, liburBonus,
      totalHariGaji, totalHariMakan,
      gajiPokok, totalMakan, totalBonus, totalKasbon,
      tanggalKasbon, kasbonK, totalKeseluruhan, gajiBersih,
      totalMargin, poinPerforma, unitDone, pekerjaanK,
    }
  }

  const data = karyawanDipilih ? hitungGaji(karyawanDipilih) : null

  const simpanGaji = async () => {
    if (!karyawanDipilih || !data) return
    const gaji = {
      idKaryawan: karyawanDipilih.id,
      nama: karyawanDipilih.nama,
      jabatan: karyawanDipilih.jabatan,
      bulan: filterBulan,
      gajiPokok: data.gajiPokok,
      totalMakan: data.totalMakan,
      totalBonus: data.totalBonus,
      bonus: bonus.filter((b) => b.nominal),
      totalKasbon: data.totalKasbon,
      totalKeseluruhan: data.totalKeseluruhan,
      gajiBersih: data.gajiBersih,
      poinPerforma: data.poinPerforma,
      tanggalProses: new Date().toISOString().slice(0, 10),
      // SDM hanya MENGAJUKAN gaji di sini — status "Menunggu Approval" dulu.
      // Uang pusat (Kas Pusat) TIDAK berubah sampai Finance meng-approve
      // (lihat approveGaji di bawah, yang baru menulis mutasi Kas Pusat).
      status: 'Menunggu Approval',
    }
    await addDoc(collection(db, 'penggajian'), gaji)

    // Tandai kasbon sebagai sudah dipotong (ini cuma pembukuan potongan gaji,
    // bukan pergerakan uang pusat — tidak perlu menunggu approval Finance).
    await Promise.all(data.kasbonK.map((k) =>
      updateDoc(doc(db, 'kasbon', k.id), { status: 'Sudah Dipotong' })
    ))
    alert('Pengajuan gaji berhasil disimpan, menunggu approval Finance.')
  }

  // HANYA Finance (role owner) yang bisa approve — begitu di-approve, baru
  // dicatat sebagai mutasi keluar di Kas Pusat (rekening yang dipilih Finance
  // saat approve). Sebelum ini, uang pusat sama sekali belum berkurang.
  const approveGaji = async (g) => {
    const rekeningId = rekeningApprove[g.id]
    if (!rekeningId) { alert('Pilih rekening pembayaran dulu.'); return }
    const rek = daftarRekening.find((r) => r.id === rekeningId)
    if (!rek) return
    if (!window.confirm(`Approve gaji ${g.nama} (${formatRp(g.gajiBersih)}) dibayar dari ${rek.nama}?`)) return

    await addDoc(collection(db, 'mutasiKasPusat'), {
      rekeningId: rek.id,
      rekeningNama: rek.nama,
      pemegang: rek.pemegang,
      arah: 'keluar',
      kategori: 'Penggajian',
      jumlah: g.gajiBersih,
      keterangan: `Gaji ${g.nama} — ${g.bulan}`,
      tanggal: new Date().toISOString().slice(0, 10),
      jam: new Date().toLocaleTimeString('id-ID', { hour: '2-digit', minute: '2-digit' }),
    })
    await updateDoc(doc(db, 'penggajian', g.id), {
      status: 'Sudah Dibayar',
      rekeningPembayaran: rek.nama,
      tanggalApproval: new Date().toISOString().slice(0, 10),
    })
  }

  const kirimWA = () => {
    if (!karyawanDipilih || !data) return
    const [tahun, bulan] = filterBulan.split('-')
    const namaBulan = BULAN_NAMA[parseInt(bulan) - 1]
    const noHp = karyawanDipilih.noHp?.startsWith('0')
      ? '62' + karyawanDipilih.noHp.slice(1)
      : karyawanDipilih.noHp

    const kpiInfo = getLabelKPI(karyawanDipilih.jabatan, data.poinPerforma)
    const baris = [
      `Slip Gaji ${namaBulan} ${tahun}`,
      `Nama: ${karyawanDipilih.nama}`,
      `Jabatan: ${karyawanDipilih.jabatan}`,
      ``,
      `Kehadiran: ${data.totalHariGaji} hari (Pagi: ${data.hadirPagi}, Siang: ${data.hadirSiang}, Bonus: ${data.liburBonus})`,
      ``,
      `Gaji Pokok: ${formatRp(data.gajiPokok)}`,
      `Uang Makan: ${formatRp(data.totalMakan)}`,
      ...bonus.filter((b) => b.nominal).map((b) =>
        `Bonus${b.keterangan ? ` (${b.keterangan})` : ''}: ${formatRp(Number(parseAngka(b.nominal || '')) || 0)}`
      ),
      `Total: ${formatRp(data.totalKeseluruhan)}`,
      `Kasbon: -${formatRp(data.totalKasbon)}`,
      ``,
      `Gaji Diterima: ${formatRp(data.gajiBersih)}`,
      ``,
      `Performa: ${data.poinPerforma.toFixed(2)}x (${kpiInfo.label})`,
    ]
    const pesan = baris.join('\n')
    window.open(`https://wa.me/${noHp}?text=${encodeURIComponent(pesan)}`, '_blank')
  }

  const cetakSlip = () => {
    window.print()
  }

  const [tahunFilter, bulanFilter] = filterBulan.split('-')
  const namaBulanFilter = BULAN_NAMA[parseInt(bulanFilter) - 1]

  // Hari dalam bulan
  const hariDalamBulan = () => {
    const [y, m] = filterBulan.split('-').map(Number)
    const jumlah = new Date(y, m, 0).getDate()
    return Array.from({ length: jumlah }, (_, i) => {
      const tgl = new Date(y, m - 1, i + 1)
      return {
        tanggal: `${y}-${String(m).padStart(2, '0')}-${String(i + 1).padStart(2, '0')}`,
        hariNama: HARI[tgl.getDay()],
        tglAngka: i + 1,
      }
    })
  }

  return (
    <div className="p-8 max-w-5xl mx-auto">
      <h1 className="text-2xl font-bold mb-6">Penggajian</h1>

      {/* Filter & Pilih Karyawan */}
      <div className="bg-white shadow rounded-lg p-6 mb-6">
        <div className="flex gap-4 items-end flex-wrap">
          <div>
            <label className="text-sm text-gray-500 mb-1 block">Bulan Gaji</label>
            <input type="month" value={filterBulan}
              onChange={(e) => setFilterBulan(e.target.value)}
              className="border rounded px-3 py-2" />
          </div>
          <div className="flex-1">
            <label className="text-sm text-gray-500 mb-1 block">Pilih Karyawan</label>
            <div className="flex flex-wrap gap-2">
              {daftarKaryawan.map((k) => {
                const sudahDigaji = riwayatGaji.some(
                  (g) => g.idKaryawan === k.id && g.bulan === filterBulan
                )
                return (
                  <button key={k.id}
                    onClick={() => {
                      setKaryawanDipilih(k)
                      setSlipTerbuka(false)
                      setBonus([
                        { nominal: '', keterangan: '' },
                        { nominal: '', keterangan: '' },
                        { nominal: '', keterangan: '' },
                      ])
                    }}
                    className={`px-3 py-2 rounded border text-sm font-medium transition-all ${
                      karyawanDipilih?.id === k.id
                        ? 'bg-blue-600 text-white border-blue-600'
                        : sudahDigaji
                          ? 'bg-green-50 text-green-600 border-green-200'
                          : 'bg-white text-gray-600 border-gray-200 hover:border-blue-400'
                    }`}>
                    {k.namaPanggilan || k.nama}
                    {sudahDigaji && ' ✓'}
                  </button>
                )
              })}
            </div>
          </div>
        </div>
      </div>

      {karyawanDipilih && data && (
        <>
          {/* Input Bonus */}
          <div className="bg-white shadow rounded-lg p-6 mb-6">
            <h2 className="text-lg font-semibold mb-4">
              Bonus untuk {karyawanDipilih.namaPanggilan || karyawanDipilih.nama}
            </h2>
            <div className="flex flex-col gap-3">
              {bonus.map((b, i) => (
                <div key={i} className="flex gap-3 items-center">
                  <span className="text-sm text-gray-500 w-16">Bonus {i + 1}</span>
                  <input type="text" placeholder="Nominal"
                    value={formatAngka(b.nominal)}
                    onChange={(e) => {
                      const newBonus = [...bonus]
                      newBonus[i].nominal = parseAngka(e.target.value)
                      setBonus(newBonus)
                    }}
                    className="border rounded px-3 py-2 w-40" />
                  <input type="text" placeholder="Keterangan bonus"
                    value={b.keterangan}
                    onChange={(e) => {
                      const newBonus = [...bonus]
                      newBonus[i].keterangan = e.target.value
                      setBonus(newBonus)
                    }}
                    className="border rounded px-3 py-2 flex-1" />
                </div>
              ))}
            </div>
          </div>

          {/* Preview Ringkasan */}
          <div className="bg-white shadow rounded-lg p-6 mb-6">
            <h2 className="text-lg font-semibold mb-4">Ringkasan Gaji</h2>
            <div className="grid grid-cols-2 gap-4 text-sm">
              <div className="flex flex-col gap-2">
                <div className="flex justify-between">
                  <span className="text-gray-500">Hari Gaji ({data.totalHariGaji} hari)</span>
                  <span className="font-medium">{formatRp(data.gajiPokok)}</span>
                </div>
                <div className="flex justify-between">
                  <span className="text-gray-500">Uang Makan ({data.totalHariMakan} hari)</span>
                  <span className="font-medium">{formatRp(data.totalMakan)}</span>
                </div>
                {bonus.filter((b) => b.nominal).map((b, i) => (
                  <div key={i} className="flex justify-between">
                    <span className="text-gray-500">
                      Bonus {b.keterangan || i + 1}
                    </span>
                    <span className="font-medium text-green-600">
                      {formatRp(Number(parseAngka(b.nominal || '')) || 0)}
                    </span>
                  </div>
                ))}
                <div className="flex justify-between border-t pt-2 font-semibold">
                  <span>Total</span>
                  <span>{formatRp(data.totalKeseluruhan)}</span>
                </div>
                <div className="flex justify-between text-red-500">
                  <span>Kasbon ({data.tanggalKasbon ? `tgl ${data.tanggalKasbon}` : '-'})</span>
                  <span>- {formatRp(data.totalKasbon)}</span>
                </div>
                <div className="flex justify-between border-t pt-2 font-bold text-lg">
                  <span>Gaji Diterima</span>
                  <span className="text-green-600">{formatRp(data.gajiBersih)}</span>
                </div>
              </div>
              <div className="bg-gray-50 rounded p-4">
                <p className="text-sm font-semibold text-gray-600 mb-3">Performa Bulan Ini</p>
                <div className="flex justify-between mb-1">
                  <span className="text-gray-500 text-sm">Unit / Kehadiran</span>
                  <span className="font-medium">{data.unitDone} unit</span>
                </div>
                <div className="flex justify-between mb-3">
                  <span className="text-gray-500 text-sm">Poin Performa</span>
                  <span className={`font-bold text-lg ${getLabelKPI(karyawanDipilih.jabatan, data.poinPerforma).warna}`}>
                    {data.poinPerforma.toFixed(2)}x
                  </span>
                </div>
                {STANDAR_KPI[karyawanDipilih.jabatan] && (
                  <div className="flex flex-col gap-1">
                    {STANDAR_KPI[karyawanDipilih.jabatan].map((t) => (
                      <div key={t.poin} className={`flex justify-between text-xs px-2 py-1 rounded ${
                        data.poinPerforma >= t.poin &&
                        (STANDAR_KPI[karyawanDipilih.jabatan].indexOf(t) ===
                          STANDAR_KPI[karyawanDipilih.jabatan].filter((x) => data.poinPerforma >= x.poin).length - 1)
                          ? 'bg-blue-100 text-blue-700 font-bold'
                          : 'text-gray-500'
                      }`}>
                        <span>{t.poin.toFixed(2)}x</span>
                        <span>{t.label}</span>
                      </div>
                    ))}
                  </div>
                )}
              </div>
            </div>

            <div className="flex gap-3 mt-6">
              <button onClick={() => setSlipTerbuka(!slipTerbuka)}
                className="flex-1 bg-gray-100 text-gray-700 rounded px-4 py-2 hover:bg-gray-200">
                {slipTerbuka ? 'Tutup Slip' : 'Lihat Slip Lengkap'}
              </button>
              <button onClick={kirimWA}
                className="flex-1 bg-green-500 text-white rounded px-4 py-2 hover:bg-green-600">
                Kirim WA
              </button>
              <button onClick={cetakSlip}
                className="flex-1 bg-blue-500 text-white rounded px-4 py-2 hover:bg-blue-600">
                Cetak
              </button>
              <button onClick={simpanGaji}
                className="flex-1 bg-blue-700 text-white rounded px-4 py-2 hover:bg-blue-800">
                Simpan & Selesai
              </button>
            </div>
          </div>

          {/* Slip Lengkap */}
          {slipTerbuka && (
            <div ref={slipRef} className="bg-white shadow rounded-lg p-8 mb-6 print:shadow-none">
              {/* Header Slip */}
              <div className="text-center mb-6 border-b pb-4">
                <h2 className="text-xl font-bold">MASSIVE SERVICE INDONESIA</h2>
                <p className="text-gray-500 text-sm">Slip Gaji {namaBulanFilter} {tahunFilter}</p>
              </div>

              <div className="grid grid-cols-2 gap-4 mb-6 text-sm">
                <div>
                  <p><span className="text-gray-500">Nama:</span> <span className="font-medium">{karyawanDipilih.nama}</span></p>
                  <p><span className="text-gray-500">Jabatan:</span> <span className="font-medium">{karyawanDipilih.jabatan}</span></p>
                  <p><span className="text-gray-500">Toko:</span> <span className="font-medium">{karyawanDipilih.kodeToko}</span></p>
                </div>
                <div className="text-right">
                  <p><span className="text-gray-500">Periode:</span> <span className="font-medium">{namaBulanFilter} {tahunFilter}</span></p>
                  <p><span className="text-gray-500">Gaji/Hari:</span> <span className="font-medium">{formatRp(karyawanDipilih.gajiHarian)}</span></p>
                  <p><span className="text-gray-500">Makan/Hari:</span> <span className="font-medium">{formatRp(karyawanDipilih.uangMakan)}</span></p>
                </div>
              </div>

              {/* Tabel Kehadiran */}
              <h3 className="text-sm font-semibold text-gray-600 mb-2 uppercase tracking-wide">
                Kehadiran
              </h3>
              <table className="w-full text-sm mb-6 border-collapse">
                <thead>
                  <tr className="bg-gray-50">
                    <th className="border px-3 py-1.5 text-left">Tanggal</th>
                    <th className="border px-3 py-1.5 text-left">Status</th>
                    <th className="border px-3 py-1.5 text-center">Poin</th>
                  </tr>
                </thead>
                <tbody>
                  {hariDalamBulan().map(({ tanggal, hariNama, tglAngka }) => {
                    const presensi = data.presensiK.find((p) => p.tanggal === tanggal)
                    const status = presensi?.status || '-'
                    const poin = ['Hadir: Shift Pagi','Hadir: Shift Siang','Libur (Bonus)'].includes(status) ? 1 : 0
                    const bgColor = status === 'Hadir: Shift Pagi' ? 'bg-green-50' :
                      status === 'Hadir: Shift Siang' ? 'bg-teal-50' :
                      status === 'Libur (Bonus)' ? 'bg-purple-50' :
                      status === 'Izin' ? 'bg-blue-50' :
                      status === 'Sakit' ? 'bg-yellow-50' : ''
                    return (
                      <tr key={tanggal} className={bgColor}>
                        <td className="border px-3 py-1 text-xs">
                          {hariNama}, {tglAngka} {namaBulanFilter} {tahunFilter}
                        </td>
                        <td className="border px-3 py-1 text-xs">{status}</td>
                        <td className="border px-3 py-1 text-center text-xs font-medium">
                          {poin || '-'}
                        </td>
                      </tr>
                    )
                  })}
                  <tr className="bg-gray-100 font-semibold">
                    <td colSpan={2} className="border px-3 py-1.5 text-sm">Total Poin Keberangkatan</td>
                    <td className="border px-3 py-1.5 text-center">{data.totalHariGaji}</td>
                  </tr>
                </tbody>
              </table>

              {/* Gaji Pokok */}
              <h3 className="text-sm font-semibold text-gray-600 mb-2 uppercase tracking-wide">Gaji Pokok</h3>
              <table className="w-full text-sm mb-4 border-collapse">
                <tbody>
                  <tr>
                    <td className="border px-3 py-1.5 text-gray-500">Poin Keberangkatan</td>
                    <td className="border px-3 py-1.5">{data.totalHariGaji} hari</td>
                  </tr>
                  <tr>
                    <td className="border px-3 py-1.5 text-gray-500">Gaji Pokok / Hari</td>
                    <td className="border px-3 py-1.5">{formatRp(karyawanDipilih.gajiHarian)}</td>
                  </tr>
                  <tr className="bg-gray-50 font-semibold">
                    <td className="border px-3 py-1.5">Gaji Pokok (Total)</td>
                    <td className="border px-3 py-1.5">{formatRp(data.gajiPokok)}</td>
                  </tr>
                </tbody>
              </table>

              {/* Uang Makan */}
              <h3 className="text-sm font-semibold text-gray-600 mb-2 uppercase tracking-wide">Uang Makan</h3>
              <table className="w-full text-sm mb-4 border-collapse">
                <tbody>
                  <tr>
                    <td className="border px-3 py-1.5 text-gray-500">Hari Makan</td>
                    <td className="border px-3 py-1.5">{data.totalHariMakan}x</td>
                  </tr>
                  <tr>
                    <td className="border px-3 py-1.5 text-gray-500">Uang Makan / Hari</td>
                    <td className="border px-3 py-1.5">{formatRp(karyawanDipilih.uangMakan)}</td>
                  </tr>
                  <tr className="bg-gray-50 font-semibold">
                    <td className="border px-3 py-1.5">Uang Makan (Total)</td>
                    <td className="border px-3 py-1.5">{formatRp(data.totalMakan)}</td>
                  </tr>
                </tbody>
              </table>

              {/* Bonus */}
              <h3 className="text-sm font-semibold text-gray-600 mb-2 uppercase tracking-wide">Bonus</h3>
              <table className="w-full text-sm mb-4 border-collapse">
                <tbody>
                  {bonus.map((b, i) => (
                    <tr key={i}>
                      <td className="border px-3 py-1.5 text-gray-500">
                        Bonus {i + 1}{b.keterangan ? ` — ${b.keterangan}` : ''}
                      </td>
                      <td className="border px-3 py-1.5">
                        {formatRp(Number(parseAngka(b.nominal || '')) || 0)}
                      </td>
                    </tr>
                  ))}
                  <tr className="bg-gray-50 font-semibold">
                    <td className="border px-3 py-1.5">Bonus (Total)</td>
                    <td className="border px-3 py-1.5">{formatRp(data.totalBonus)}</td>
                  </tr>
                </tbody>
              </table>

              {/* Total & Kasbon */}
              <table className="w-full text-sm mb-6 border-collapse">
                <tbody>
                  <tr className="bg-blue-50 font-bold">
                    <td className="border px-3 py-2">Total Keseluruhan Gaji</td>
                    <td className="border px-3 py-2">{formatRp(data.totalKeseluruhan)}</td>
                  </tr>
                  <tr className="text-red-600">
                    <td className="border px-3 py-2">
                      Kasbon
                      {data.tanggalKasbon && (
                        <span className="text-xs text-gray-500 ml-2">
                          (tgl {data.tanggalKasbon})
                        </span>
                      )}
                    </td>
                    <td className="border px-3 py-2">- {formatRp(data.totalKasbon)}</td>
                  </tr>
                  <tr className="bg-green-50 font-bold text-green-700 text-base">
                    <td className="border px-3 py-2">Gaji yang Diterima</td>
                    <td className="border px-3 py-2">{formatRp(data.gajiBersih)}</td>
                  </tr>
                </tbody>
              </table>

              {/* Performa */}
              <h3 className="text-sm font-semibold text-gray-600 mb-2 uppercase tracking-wide">Performa</h3>
              <table className="w-full text-sm mb-4 border-collapse">
                <tbody>
                  <tr>
                    <td className="border px-3 py-1.5 text-gray-500">Jumlah Unit Done / Kehadiran</td>
                    <td className="border px-3 py-1.5">{data.unitDone} Unit / Kehadiran</td>
                  </tr>
                  <tr>
                    <td className="border px-3 py-1.5 text-gray-500">Poin Performa</td>
                    <td className={`border px-3 py-1.5 font-bold ${getLabelKPI(karyawanDipilih.jabatan, data.poinPerforma).warna}`}>
                      {data.poinPerforma.toFixed(2)} — {getLabelKPI(karyawanDipilih.jabatan, data.poinPerforma).label}
                    </td>
                  </tr>
                </tbody>
              </table>

              {STANDAR_KPI[karyawanDipilih.jabatan] && (
                <table className="w-full text-sm border-collapse">
                  <thead>
                    <tr className="bg-gray-50">
                      <th className="border px-3 py-1.5 text-left">Poin Performa</th>
                      <th className="border px-3 py-1.5 text-left">Tindakan</th>
                    </tr>
                  </thead>
                  <tbody>
                    {STANDAR_KPI[karyawanDipilih.jabatan].map((t) => {
                      const aktif = getLabelKPI(karyawanDipilih.jabatan, data.poinPerforma).label === t.label
                      return (
                        <tr key={t.poin} className={aktif ? 'bg-blue-50 font-bold' : ''}>
                          <td className="border px-3 py-1.5">{t.poin.toFixed(2)}</td>
                          <td className="border px-3 py-1.5">{t.label}</td>
                        </tr>
                      )
                    })}
                  </tbody>
                </table>
              )}

              <div className="mt-8 grid grid-cols-2 gap-8 text-sm text-center">
                <div>
                  <p className="text-gray-500 mb-8">Mengetahui,</p>
                  <p className="border-t pt-2 font-medium">Owner / Manajer</p>
                </div>
                <div>
                  <p className="text-gray-500 mb-8">Yang Menerima,</p>
                  <p className="border-t pt-2 font-medium">{karyawanDipilih.nama}</p>
                </div>
              </div>
            </div>
          )}
        </>
      )}

      {/* Riwayat Penggajian */}
      <div className="bg-white shadow rounded-lg p-6">
        <h2 className="text-lg font-semibold mb-4">Riwayat Penggajian</h2>
        {riwayatGaji.length === 0 ? (
          <p className="text-gray-400 text-sm">Belum ada riwayat penggajian.</p>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-sm">
              <thead>
                <tr className="bg-gray-50 text-xs">
                  <th className="text-left px-3 py-2 border">Nama</th>
                  <th className="text-left px-3 py-2 border">Jabatan</th>
                  <th className="text-left px-3 py-2 border">Bulan</th>
                  <th className="text-right px-3 py-2 border">Total</th>
                  <th className="text-right px-3 py-2 border">Kasbon</th>
                  <th className="text-right px-3 py-2 border bg-green-50">Diterima</th>
                  <th className="text-center px-3 py-2 border">Performa</th>
                  <th className="text-left px-3 py-2 border">Tgl Proses</th>
                  <th className="text-left px-3 py-2 border">Status</th>
                </tr>
              </thead>
              <tbody>
                {riwayatGaji.map((g) => {
                  const menunggu = g.status === 'Menunggu Approval'
                  return (
                  <tr key={g.id} className="hover:bg-gray-50">
                    <td className="px-3 py-2 border font-medium">{g.nama}</td>
                    <td className="px-3 py-2 border text-gray-500">{g.jabatan}</td>
                    <td className="px-3 py-2 border text-gray-500">{g.bulan}</td>
                    <td className="px-3 py-2 border text-right">{formatRp(g.totalKeseluruhan)}</td>
                    <td className="px-3 py-2 border text-right text-red-500">- {formatRp(g.totalKasbon)}</td>
                    <td className="px-3 py-2 border text-right font-bold text-green-600">
                      {formatRp(g.gajiBersih)}
                    </td>
                    <td className="px-3 py-2 border text-center">
                      <span className={`font-bold ${getLabelKPI(g.jabatan, g.poinPerforma).warna}`}>
                        {g.poinPerforma?.toFixed(2)}x
                      </span>
                    </td>
                    <td className="px-3 py-2 border text-gray-500 text-xs">{g.tanggalProses}</td>
                    <td className="px-3 py-2 border text-xs">
                      {!menunggu ? (
                        <span className="text-green-600 font-medium">
                          {g.status}{g.rekeningPembayaran ? ` · ${g.rekeningPembayaran}` : ''}
                        </span>
                      ) : isFinance ? (
                        <div className="flex items-center gap-1">
                          <select value={rekeningApprove[g.id] || ''}
                            onChange={(e) => setRekeningApprove((r) => ({ ...r, [g.id]: e.target.value }))}
                            className="border rounded px-1.5 py-1 text-xs">
                            <option value="">Rekening</option>
                            {daftarRekening.map((r) => (
                              <option key={r.id} value={r.id}>{r.nama}</option>
                            ))}
                          </select>
                          <button onClick={() => approveGaji(g)}
                            className="bg-blue-600 text-white px-2 py-1 rounded text-xs font-medium hover:bg-blue-700">
                            Approve
                          </button>
                        </div>
                      ) : (
                        <span className="text-yellow-600 font-medium">Menunggu Approval</span>
                      )}
                    </td>
                  </tr>
                  )
                })}
              </tbody>
            </table>
          </div>
        )}
      </div>
    </div>
  )
}