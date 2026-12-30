'use client'

import { tanggalWIB, tahunWIB, tanggalWIBMundur } from '@/lib/tanggal'
import { useEffect, useState, useMemo } from 'react'
import { useRouter } from 'next/navigation'
import { db } from '@/lib/firebase'
import { dbWarm } from '@/lib/firebase-warm'
import { dbCold } from '@/lib/firebase-cold'
import { collection, onSnapshot, query, where, getDocs, doc, updateDoc } from 'firebase/firestore'
import { useAuth } from '@/lib/auth'
import { sapuGaransiHabisKeWarm } from '@/lib/simpanArsip'

// Format tampilan teknisi disamakan dengan halaman Transaksi: "Jabatan Nama
// Panggilan" (mis. "Teknisi Afif"), dicocokkan ke Master Karyawan supaya data
// lama (tersimpan sebagai nama lengkap/nama panggilan saja) tetap tampil rapi.
const labelTeknisi = (k) => `${k.jabatan || ''} ${k.namaPanggilan || k.nama || ''}`.trim()
const cocokkanTeknisi = (namaTersimpan, daftarKaryawan) => {
  if (!namaTersimpan) return namaTersimpan
  const normal = (s) => (s || '').trim().toLowerCase().replace(/\s+/g, ' ')
  const cocok = daftarKaryawan.find((k) =>
    normal(labelTeknisi(k)) === normal(namaTersimpan) ||
    normal(k.nama) === normal(namaTersimpan) ||
    normal(k.namaPanggilan) === normal(namaTersimpan) ||
      (k.namaLama || []).some((n) => normal(n) === normal(namaTersimpan)))
  return cocok ? labelTeknisi(cocok) : namaTersimpan
}

const formatRp = (n) => 'Rp ' + (n || 0).toLocaleString('id-ID')
const approvalColor = {
  'Approved': 'bg-green-100 text-green-700',
  'Rejected': 'bg-red-100 text-red-700',
  'Menunggu Approval': 'bg-yellow-100 text-yellow-700',
}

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

const statusColor = {
  'Selesai': 'bg-green-200 text-green-800',
  'Batal': 'bg-red-200 text-red-800',
}

const tanggalLokal = () => tanggalWIB()
const tahunSekarang = tahunWIB()
// Mundur N hari dari hari ini, format YYYY-MM-DD (untuk batas bawah rentang).
const mundurHari = (n) => tanggalWIBMundur(n)
// Tahun-tahun sebelumnya yang bisa dipilih dari arsip Cold. Sesuaikan
// batas bawah jika toko sudah beroperasi lebih lama dari ini.
const DAFTAR_TAHUN_COLD = Array.from({ length: 6 }, (_, i) => tahunSekarang - 1 - i)

const RENTANG_LIST = [
  { value: 'hari_ini', label: 'Hari Ini' },
  { value: '7hari', label: '7 Hari Terakhir' },
  { value: '14hari', label: '14 Hari Terakhir' },
  { value: '30hari', label: '30 Hari Terakhir' },
  { value: 'tahun_ini', label: 'Tahun Ini' },
  { value: 'custom_tahun', label: 'Custom Tahun' },
]

const KELOMPOK_LIST = [
  { value: 'semua', label: 'Semua' },
  { value: 'habis', label: 'Selesai — Garansi Habis' },
  { value: 'tanpa_garansi', label: 'Selesai — Tanpa Garansi' },
  { value: 'batal', label: 'Batal' },
]

const CEK_LIST = [
  { value: 'semua', label: 'Semua' },
  { value: 'sudah', label: 'Sudah Dicek' },
  { value: 'belum', label: 'Perlu Dicek' },
]

// Menyimpan pilihan filter terakhir di memori modul (BUKAN localStorage/
// sessionStorage) — supaya kalau user buka detail transaksi lalu tombol
// kembali balik ke sini, filter tidak reset ke default. Modul JS ini hanya
// hidup selama SPA berjalan, jadi begitu website benar-benar di-reload
// (F5/refresh), variabel ini otomatis kembali ke nilai default di bawah.
const filterMemory = {
  rentang: 'hari_ini',
  customTahun: DAFTAR_TAHUN_COLD[0],
  filterToko: 'Semua',
  filterKelompok: 'semua',
  filterCek: 'semua',
  cari: '',
}

export default function GaransiHabisPage() {
  const { user } = useAuth()
  const router = useRouter()
  // Default "Hari Ini". Semua opsi kecuali "Custom Tahun" bersumber dari Warm
  // (tahun berjalan) — "Custom Tahun" baca dari arsip Cold & read-only
  // (konsisten dengan halaman detail transaksi yang mengunci Cold).
  const [rentang, setRentang] = useState(filterMemory.rentang)
  const [customTahun, setCustomTahun] = useState(filterMemory.customTahun)
  const [daftar, setDaftar] = useState([])
  const [loadingCold, setLoadingCold] = useState(false)
  const [filterToko, setFilterToko] = useState(filterMemory.filterToko)
  const [filterKelompok, setFilterKelompok] = useState(filterMemory.filterKelompok)
  const [filterCek, setFilterCek] = useState(filterMemory.filterCek)
  const [cari, setCari] = useState(filterMemory.cari)

  // Sinkronkan tiap perubahan filter ke memori modul di atas.
  useEffect(() => { filterMemory.rentang = rentang }, [rentang])
  useEffect(() => { filterMemory.customTahun = customTahun }, [customTahun])
  useEffect(() => { filterMemory.filterToko = filterToko }, [filterToko])
  useEffect(() => { filterMemory.filterKelompok = filterKelompok }, [filterKelompok])
  useEffect(() => { filterMemory.filterCek = filterCek }, [filterCek])
  useEffect(() => { filterMemory.cari = cari }, [cari])
  const [expandId, setExpandId] = useState(null)
  // Cache detail pekerjaan per id, diambil sekali saja saat pertama kali
  // di-expand (bukan sekaligus untuk semua kartu, supaya hemat baca Firestore).
  const [pekerjaanMap, setPekerjaanMap] = useState({})
  const [loadingPekerjaanId, setLoadingPekerjaanId] = useState(null)
  const [daftarKaryawan, setDaftarKaryawan] = useState([])

  useEffect(() => {
    if (user?.role === 'toko') setFilterToko(user.kodeToko)
  }, [user])

  useEffect(() => {
    const unsub = onSnapshot(collection(db, 'karyawan'), (snapshot) => {
      setDaftarKaryawan(snapshot.docs.map((d) => ({ id: d.id, ...d.data() })))
    })
    return () => unsub()
  }, [])

  const hariIni = tanggalLokal()
  const isCustomTahun = rentang === 'custom_tahun'
  const dbSumber = isCustomTahun ? dbCold : dbWarm

  const bukaRincian = async (t) => {
    if (expandId === t.id) { setExpandId(null); return }
    setExpandId(t.id)
    if (pekerjaanMap[t.id]) return // sudah pernah diambil, tidak perlu fetch ulang
    setLoadingPekerjaanId(t.id)
    try {
      const snap = await getDocs(collection(dbSumber, 'transaksi', t.id, 'pekerjaan'))
      setPekerjaanMap((prev) => ({ ...prev, [t.id]: snap.docs.map((d) => ({ id: d.id, ...d.data() })) }))
    } catch (e) {
      setPekerjaanMap((prev) => ({ ...prev, [t.id]: [] }))
    } finally {
      setLoadingPekerjaanId(null)
    }
  }

  // Tandai kartu sudah/belum dicek — disimpan di field `dicekGaransi` pada
  // dokumen transaksi. Dinonaktifkan untuk data Cold (read-only).
  const toggleDicek = async (t) => {
    if (isCustomTahun) return
    try {
      await updateDoc(doc(dbWarm, 'transaksi', t.id), { dicekGaransi: !t.dicekGaransi })
    } catch (e) {
      alert(`Gagal menandai: ${e.message}`)
    }
  }

  useEffect(() => {
    // Sumber datanya beda tiap ganti tier — cache pekerjaan lama sudah tidak
    // relevan (dan berpotensi ID bentrok antar tier), jadi dikosongkan lagi.
    setPekerjaanMap({})
    setExpandId(null)
    if (!isCustomTahun) {
      // Selesai di Hot yang garansinya baru habis dipindah ke Warm dulu (sekali sehari).
      sapuGaransiHabisKeWarm()
      const unsub = onSnapshot(collection(dbWarm, 'transaksi'), (snapshot) => {
        setDaftar(snapshot.docs.map((d) => ({ id: d.id, ...d.data() })))
      })
      return () => unsub()
    } else {
      // Cold itu arsip read-only (datanya tidak pernah berubah lagi setelah
      // masuk sana) — jadi cukup baca SEKALI (getDocs), bukan listener
      // realtime (onSnapshot). onSnapshot menahan koneksi tetap terbuka
      // selama tab dibuka dan bisa berulang kali re-fetch seluruh koleksi 1
      // tahun tiap kali reconnect, itu yang bikin kuota baca Cold cepat habis
      // padahal "sudah tidak dipakai".
      setLoadingCold(true)
      let batal = false
      const awal = `${customTahun}-01-01`
      const akhir = `${customTahun}-12-31`
      const q = query(collection(dbCold, 'transaksi'), where('tanggalMasuk', '>=', awal), where('tanggalMasuk', '<=', akhir))
      getDocs(q).then((snapshot) => {
        if (batal) return
        setDaftar(snapshot.docs.map((d) => ({ id: d.id, ...d.data() })))
        setLoadingCold(false)
      }).catch(() => setLoadingCold(false))
      return () => { batal = true }
    }
  }, [isCustomTahun, customTahun])

  const hasil = useMemo(() => {
    const q = cari.trim().toLowerCase()
    // Batas bawah rentang tanggal, null = tidak ada batas bawah.
    const batasBawah =
      rentang === 'hari_ini' ? hariIni :
      rentang === '7hari' ? mundurHari(7) :
      rentang === '14hari' ? mundurHari(14) :
      rentang === '30hari' ? mundurHari(30) :
      null // tahun_ini & custom_tahun — tidak dibatasi tanggal, cuma tahun

    return daftar
      .filter((t) => filterToko === 'Semua' || t.kodeToko === filterToko)
      // "Garansi Habis" sekarang mencakup 2 kasus: (1) garansinya beneran sudah
      // lewat tanggal habisnya, atau (2) item ini memang TIDAK punya garansi
      // sama sekali (tanpa garansi = otomatis dianggap "habis" sejak awal).
      .filter((t) => !t.garansiHinggaTanggal || t.garansiHinggaTanggal < hariIni)
      .filter((t) => {
        // Acuan tanggal untuk filter rentang: pakai tanggal habis garansi kalau
        // ada, kalau tidak ada garansi sama sekali pakai tanggal unit diambil
        // (atau tanggal masuk kalau itu pun kosong) sebagai gantinya.
        const acuan = t.garansiHinggaTanggal || t.tanggalDiambil || t.tanggalMasuk
        if (!acuan) return false
        if (batasBawah && acuan < batasBawah) return false
        return true
      })
      .filter((t) => !q || (t.namaPelanggan || '').toLowerCase().includes(q) || (t.kodeService || '').toLowerCase().includes(q) || (t.noHp || '').includes(q))
      .filter((t) => {
        if (filterCek === 'semua') return true
        if (filterCek === 'sudah') return !!t.dicekGaransi
        return !t.dicekGaransi
      })
      .sort((a, b) => {
        const acuanA = a.garansiHinggaTanggal || a.tanggalDiambil || a.tanggalMasuk || ''
        const acuanB = b.garansiHinggaTanggal || b.tanggalDiambil || b.tanggalMasuk || ''
        return acuanB.localeCompare(acuanA)
      })
  }, [daftar, filterToko, cari, rentang, hariIni, filterCek])

  const daftarToko = useMemo(() => {
    const set = new Set(daftar.map((t) => t.kodeToko).filter(Boolean))
    return Array.from(set).sort()
  }, [daftar])

  // Dikelompokkan 3 tingkat (dipisah garis), urutan: Garansi Habis -> Tanpa
  // Garansi -> Batal. Batal selalu di kelompok terakhir apa pun status garansinya.
  const kelompokHabis = useMemo(
    () => hasil.filter((t) => t.status !== 'Batal' && t.garansiHinggaTanggal), [hasil])
  const kelompokTanpaGaransi = useMemo(
    () => hasil.filter((t) => t.status !== 'Batal' && !t.garansiHinggaTanggal), [hasil])
  const kelompokBatal = useMemo(() => hasil.filter((t) => t.status === 'Batal'), [hasil])
  const [grupTersembunyi, setGrupTersembunyi] = useState(new Set())
  const toggleGrupTersembunyi = (idx) => {
    setGrupTersembunyi((prev) => {
      const next = new Set(prev)
      next.has(idx) ? next.delete(idx) : next.add(idx)
      return next
    })
  }

  const srcParam = isCustomTahun ? 'cold' : 'warm'

  const renderKartu = (t) => {
    const isExpand = expandId === t.id
    return (
      <div key={t.id} className={`bg-white shadow-sm rounded-lg overflow-hidden border-l-4 flex flex-col ${
        t.dicekGaransi ? 'border-green-400' : 'border-transparent'
      }`}>
        <div className="px-4 py-3 flex flex-col flex-1">

          {/* Nama + Status */}
          <div className="flex justify-between items-start mb-1">
            <div className="flex items-center gap-1.5 flex-wrap">
              <span className="font-bold text-sm">{namaDenganSapaan(t.sapaan, t.namaPelanggan)}</span>
              <span className={`text-xs px-1.5 py-0.5 rounded-full font-medium ${statusColor[t.status] || 'bg-gray-100 text-gray-600'}`}>
                {t.status}
              </span>
            </div>
            <div className="flex items-center gap-1 shrink-0 ml-1">
              <span className="text-xs text-gray-500 font-semibold">{t.kodeService}</span>
            </div>
          </div>

          {/* Alamat + Tombol Sudah/Perlu Dicek, sejajar */}
          <div className="flex justify-between items-center gap-2 mb-1">
            <div className="text-xs text-gray-400">
              {[t.alamat, t.kecamatan, t.kabupaten].filter(Boolean).join(', ') || ' '}
            </div>
            {!isCustomTahun && (
              <button
                onClick={() => toggleDicek(t)}
                className={`flex items-center gap-1 text-xs px-1.5 py-0.5 rounded-full font-medium shrink-0 ${
                  t.dicekGaransi ? 'bg-green-100 text-green-700 hover:bg-green-200' : 'bg-gray-100 text-gray-500 hover:bg-gray-200'
                }`}
              >
                <span className={`relative inline-block w-6 h-3.5 rounded-full transition-colors ${
                  t.dicekGaransi ? 'bg-green-500' : 'bg-gray-300'
                }`}>
                  <span className={`absolute top-0.5 left-0.5 w-2.5 h-2.5 bg-white rounded-full transition-transform ${
                    t.dicekGaransi ? 'translate-x-2.5' : ''
                  }`} />
                </span>
                {t.dicekGaransi ? 'Sudah Dicek' : 'Perlu Dicek'}
              </button>
            )}
          </div>

          {/* Merk + Kendala */}
          <div className="text-xs mb-2">
            <span className="font-medium text-gray-700">{t.merk}</span>
            {t.kerusakan && <span className="text-gray-500"> • {t.kerusakan}</span>}
          </div>

          {/* Expand */}
          <button onClick={() => bukaRincian(t)}
            className="text-xs text-blue-500 hover:text-blue-700 mb-2 text-left">
            {isExpand ? '▲ Tutup Rincian' : '▼ Lihat Rincian'}
          </button>

          {isExpand && (
            <div className="border-t pt-2 mb-2 flex flex-col gap-2">
              <div className="text-xs text-gray-400">
                {t.noHp} • Masuk: {t.tanggalMasuk}{t.tanggalDiambil && ` • Diambil: ${t.tanggalDiambil}`}
              </div>
              {(t.riwayatKerusakan || t.riwayatService || t.hasilPengecekan || t.analisaMesin || t.estimasiPengerjaan) && (
                <div className="bg-blue-50 rounded p-2 text-xs flex flex-col gap-0.5">
                  {t.riwayatKerusakan && <p>⚡ {t.riwayatKerusakan}</p>}
                  {t.riwayatService && <p>🔩 {t.riwayatService}</p>}
                  {t.hasilPengecekan && <p>🔍 Analisa fisik: {t.hasilPengecekan}</p>}
                  {t.analisaMesin && <p>⚙️ Analisa mesin: {t.analisaMesin}</p>}
                  {t.estimasiPengerjaan && <p>⏱ Lama disepakati: {t.estimasiPengerjaan}</p>}
                </div>
              )}

              {loadingPekerjaanId === t.id && (
                <div className="text-xs text-gray-400 py-2">Memuat rincian pekerjaan...</div>
              )}

              {pekerjaanMap[t.id]?.length > 0 && (
                <div className="flex flex-col gap-1">
                  {pekerjaanMap[t.id].map((p) => (
                    <div key={p.id} className={`bg-gray-50 rounded p-2 text-xs border-l-2 ${
                      p.statusApproval === 'Rejected' ? 'border-l-red-400' :
                      (p.modalTF > 0 && (p.statusApproval || 'Menunggu Approval') === 'Menunggu Approval') ? 'border-l-yellow-400' : 'border-l-transparent'
                    }`}>
                      <div className="flex justify-between items-start mb-1">
                        <div>
                          <p className="font-semibold">{p.subKategori || p.kategori}</p>
                          <p className="text-gray-400">{p.kategori} • {cocokkanTeknisi(p.teknisi, daftarKaryawan)}</p>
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
              {loadingPekerjaanId !== t.id && pekerjaanMap[t.id]?.length === 0 && (
                <div className="text-xs text-gray-400 italic">Belum ada item pekerjaan.</div>
              )}

              {(Array.isArray(t.pembayaranSlot) && t.pembayaranSlot.length > 0) && (
                <div className="flex flex-col gap-0.5 text-xs border-t pt-2">
                  {t.pembayaranSlot.filter((s) => (s.nominal || 0) > 0).map((s, i) => (
                    <div key={i} className="flex justify-between">
                      <span className="text-gray-500">Payment {i + 1} ({s.via || '-'})</span>
                      <span className="font-medium">{formatRp(s.nominal)}</span>
                    </div>
                  ))}
                  {t.bonusNominal > 0 && (
                    <div className="flex justify-between">
                      <span className="text-gray-500">Kembalian yang Didonasikan</span>
                      <span className="font-medium text-blue-600">{formatRp(t.bonusNominal)}</span>
                    </div>
                  )}
                </div>
              )}
            </div>
          )}

          {/* Footer */}
          <div className="border-t pt-2 mt-auto flex flex-col gap-1.5">
            <div className="flex flex-wrap items-center gap-1.5">
              <span className="text-xs px-1.5 py-0.5 rounded-full font-medium bg-gray-100 text-gray-500">
                {t.garansiHinggaTanggal
                  ? `⏰ Garansi ${t.tanggalDiambil || t.tanggalMasuk || '?'} s/d ${t.garansiHinggaTanggal}`
                  : '⏰ Tanpa garansi'}
              </span>
            </div>
            <div className="border-t pt-1.5 flex justify-between items-center">
              <span className="text-xs text-gray-500">🏪 {t.kodeToko || '-'}</span>
              <button onClick={() => router.push(`/transaksi/${t.id}?src=${srcParam}&from=garansi-habis`)}
                className="text-xs px-2 py-1 rounded bg-gray-100 text-gray-600 hover:bg-gray-200">
                🛠️ Lihat Detail
              </button>
            </div>
          </div>
        </div>
      </div>
    )
  }

  return (
    <div className="p-4 max-w-screen-2xl mx-auto">
      {/* Header */}
      <div className="flex justify-between items-center mb-3">
        <h1 className="text-xl font-bold">⏰ Garansi Habis</h1>
      </div>
      <p className="text-sm text-gray-500 mb-3">
        Garapan yang garansinya sudah habis. {isCustomTahun
          ? `Membaca arsip Cold tahun ${customTahun} — data ini tidak bisa diedit.`
          : 'Membaca arsip Warm (tahun berjalan).'}
      </p>

      {/* Filter + Search */}
      <div className="flex gap-2 mb-3 flex-wrap">
        <input type="text"
          placeholder="Cari nama, no. service, atau no. HP..."
          value={cari}
          onChange={(e) => setCari(e.target.value)}
          className="border rounded px-3 py-1.5 text-sm flex-1 min-w-48" />
        {user?.role !== 'toko' && (
          <select value={filterToko} onChange={(e) => setFilterToko(e.target.value)}
            className="border rounded px-3 py-1.5 text-sm">
            <option value="Semua">Semua Toko</option>
            {daftarToko.map((kt) => <option key={kt} value={kt}>{kt}</option>)}
          </select>
        )}
        <select value={rentang} onChange={(e) => setRentang(e.target.value)}
          className="border rounded px-3 py-1.5 text-sm">
          {RENTANG_LIST.map((r) => <option key={r.value} value={r.value}>{r.label}</option>)}
        </select>
        <select value={filterKelompok} onChange={(e) => setFilterKelompok(e.target.value)}
          className="border rounded px-3 py-1.5 text-sm">
          {KELOMPOK_LIST.map((k) => <option key={k.value} value={k.value}>{k.label}</option>)}
        </select>
        <select value={filterCek} onChange={(e) => setFilterCek(e.target.value)}
          className="border rounded px-3 py-1.5 text-sm">
          {CEK_LIST.map((k) => <option key={k.value} value={k.value}>{k.label}</option>)}
        </select>
        {isCustomTahun && (
          <select value={customTahun} onChange={(e) => setCustomTahun(Number(e.target.value))}
            className="border rounded px-3 py-1.5 text-sm">
            {DAFTAR_TAHUN_COLD.map((th) => <option key={th} value={th}>{th}</option>)}
          </select>
        )}
        <span className="text-xs text-gray-400 self-center">
          {loadingCold ? 'Memuat arsip Cold...' : `${hasil.length} garapan`}
        </span>
      </div>

      {/* Daftar — dikelompokkan: Garansi Habis -> Tanpa Garansi -> Batal, dipisah garis */}
      {(() => {
        const KELOMPOK_KEY = ['habis', 'tanpa_garansi', 'batal']
        const semuaGrup = [kelompokHabis, kelompokTanpaGaransi, kelompokBatal]
        const jumlahTampil = semuaGrup.reduce(
          (total, grup, idx) => (filterKelompok === 'semua' || filterKelompok === KELOMPOK_KEY[idx]) ? total + grup.length : total, 0)
        if (jumlahTampil === 0) {
          return (
            <div className="bg-white shadow rounded-lg p-8 text-center text-gray-400 text-sm">
              {loadingCold ? 'Memuat...' : 'Tidak ada data.'}
            </div>
          )
        }
        let sudahAdaGrup = false // dipakai supaya garis pemisah cuma muncul SETELAH grup non-kosong pertama
        return semuaGrup.map((grup, idx) => {
          if (filterKelompok !== 'semua' && filterKelompok !== KELOMPOK_KEY[idx]) return null
          if (grup.length === 0) return null
          const tampilGaris = sudahAdaGrup
          sudahAdaGrup = true
          return (
            <div key={idx} className={tampilGaris ? 'mt-4' : ''}>
              {tampilGaris && (
                <div className="flex items-center gap-2 mb-3">
                  <div className="flex-1 border-t" />
                  <button
                    onClick={() => toggleGrupTersembunyi(idx)}
                    className="text-xs text-gray-400 hover:text-gray-600 shrink-0 px-1"
                  >
                    {grupTersembunyi.has(idx) ? '˅' : '˄'}
                  </button>
                </div>
              )}
              {!grupTersembunyi.has(idx) && (
                <div className="grid gap-3 items-start" style={{ gridTemplateColumns: 'repeat(auto-fill, 480px)' }}>
                  {grup.map(renderKartu)}
                </div>
              )}
            </div>
          )
        })
      })()}
    </div>
  )
}
