'use client'

import { segarkanRingkas } from '@/lib/daftarRingkas'
import { tanggalWIB } from '@/lib/tanggal'
import { useEffect, useState, useMemo } from 'react'
import { useRouter } from 'next/navigation'
import { db } from '@/lib/firebase'
import { dbWarm } from '@/lib/firebase-warm'
import { collection, onSnapshot, getDocs, doc, updateDoc, query, where } from 'firebase/firestore'
import { sapuGaransiHabisKeWarm } from '@/lib/simpanArsip'
import { useAuth } from '@/lib/auth'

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
const approvalColor = {
  'Approved': 'bg-green-100 text-green-700',
  'Rejected': 'bg-red-100 text-red-700',
  'Menunggu Approval': 'bg-yellow-100 text-yellow-700',
}
const statusColor = {
  'Selesai': 'bg-green-200 text-green-800',
  'Batal': 'bg-red-200 text-red-800',
}

const tanggalLokal = () => tanggalWIB()
const hariTersisa = (tanggalHabis) => {
  if (!tanggalHabis) return null
  const a = new Date(tanggalLokal())
  const b = new Date(tanggalHabis)
  return Math.round((b - a) / 86400000)
}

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
  filterToko: 'Semua',
  filterCek: 'semua',
  cari: '',
}

export default function GaransiBerjalanPage() {
  const { user } = useAuth()
  const router = useRouter()
  const [filterToko, setFilterToko] = useState(filterMemory.filterToko)
  const [filterCek, setFilterCek] = useState(filterMemory.filterCek)
  const [cari, setCari] = useState(filterMemory.cari)

  // Sinkronkan tiap perubahan filter ke memori modul di atas.
  useEffect(() => { filterMemory.filterToko = filterToko }, [filterToko])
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

  // Sejak 24 Des 2026 Selesai yang garansinya masih berjalan disimpan di Hot
  // (lihat simpanArsip.js); Warm tetap ikut dibaca untuk data lama. Dua-duanya
  // hanya membaca transaksi yang garansinya belum habis — bukan seluruh arsip.
  const [daftarHot, setDaftarHot] = useState([])
  const [daftarWarm, setDaftarWarm] = useState([])
  useEffect(() => {
    sapuGaransiHabisKeWarm()
    const hariIniWIB = tanggalLokal()
    const ambil = (snap, sumber) => snap.docs.map((d) => ({ id: d.id, ...d.data(), _sumber: sumber }))
      .filter((t) => t.status === 'Selesai')
    const unsubHot = onSnapshot(query(collection(db, 'transaksi'), where('garansiHinggaTanggal', '>=', hariIniWIB)),
      (snap) => setDaftarHot(ambil(snap, 'hot')), () => setDaftarHot([]))
    const unsubWarm = onSnapshot(query(collection(dbWarm, 'transaksi'), where('garansiHinggaTanggal', '>=', hariIniWIB)),
      (snap) => setDaftarWarm(ambil(snap, 'warm')), () => setDaftarWarm([]))
    return () => { unsubHot(); unsubWarm() }
  }, [])
  const daftar = useMemo(() => {
    const peta = new Map()
    daftarWarm.forEach((t) => peta.set(t.id, t))
    daftarHot.forEach((t) => peta.set(t.id, t))
    return [...peta.values()]
  }, [daftarHot, daftarWarm])

  const hariIni = tanggalLokal()
  const dbDari = (t) => (t._sumber === 'hot' ? db : dbWarm)

  const toggleDicek = async (t) => {
    try {
      await updateDoc(doc(dbDari(t), 'transaksi', t.id), { dicekGaransi: !t.dicekGaransi })
      if (dbDari(t) === db) await segarkanRingkas(t)
    } catch (e) {
      alert(`Gagal menandai: ${e.message}`)
    }
  }

  const bukaRincian = async (t) => {
    if (expandId === t.id) { setExpandId(null); return }
    setExpandId(t.id)
    if (pekerjaanMap[t.id]) return // sudah pernah diambil, tidak perlu fetch ulang
    setLoadingPekerjaanId(t.id)
    try {
      const snap = await getDocs(collection(dbDari(t), 'transaksi', t.id, 'pekerjaan'))
      setPekerjaanMap((prev) => ({ ...prev, [t.id]: snap.docs.map((d) => ({ id: d.id, ...d.data() })) }))
    } catch (e) {
      setPekerjaanMap((prev) => ({ ...prev, [t.id]: [] }))
    } finally {
      setLoadingPekerjaanId(null)
    }
  }

  const hasil = useMemo(() => {
    const q = cari.trim().toLowerCase()
    return daftar
      .filter((t) => t.garansiHinggaTanggal && t.garansiHinggaTanggal >= hariIni)
      .filter((t) => filterToko === 'Semua' || t.kodeToko === filterToko)
      .filter((t) => !q || (t.namaPelanggan || '').toLowerCase().includes(q) || (t.kodeService || '').toLowerCase().includes(q) || (t.noHp || '').includes(q))
      .filter((t) => {
        if (filterCek === 'semua') return true
        if (filterCek === 'sudah') return !!t.dicekGaransi
        return !t.dicekGaransi
      })
      .sort((a, b) => (a.garansiHinggaTanggal || '').localeCompare(b.garansiHinggaTanggal || ''))
  }, [daftar, filterToko, cari, hariIni, filterCek])

  const daftarToko = useMemo(() => {
    const set = new Set(daftar.map((t) => t.kodeToko).filter(Boolean))
    return Array.from(set).sort()
  }, [daftar])

  const renderKartu = (t) => {
    const isExpand = expandId === t.id
    const sisa = hariTersisa(t.garansiHinggaTanggal)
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
              {[t.alamat, t.kecamatan, t.kabupaten].filter(Boolean).join(', ') || ' '}
            </div>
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
              <span className="text-xs px-1.5 py-0.5 rounded-full font-medium bg-emerald-100 text-emerald-700">
                🛡️ Sampai {t.garansiHinggaTanggal}
              </span>
              {sisa !== null && (
                <span className="text-xs px-1.5 py-0.5 rounded-full font-medium bg-gray-100 text-gray-500">
                  {sisa} hari lagi
                </span>
              )}
            </div>
            <div className="border-t pt-1.5 flex justify-between items-center">
              <span className="text-xs text-gray-500">🏪 {t.kodeToko || '-'}</span>
              <button onClick={() => router.push(`/transaksi/${t.id}?src=${t._sumber || 'warm'}&from=garansi-berjalan`)}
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
        <h1 className="text-xl font-bold">🛡️ Garansi Berjalan</h1>
      </div>
      <p className="text-sm text-gray-500 mb-3">Garapan tuntas tahun ini yang garansinya masih berlaku (data dari arsip Warm).</p>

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
        <select value={filterCek} onChange={(e) => setFilterCek(e.target.value)}
          className="border rounded px-3 py-1.5 text-sm">
          {CEK_LIST.map((k) => <option key={k.value} value={k.value}>{k.label}</option>)}
        </select>
        <span className="text-xs text-gray-400 self-center">{hasil.length} garapan dalam masa garansi</span>
      </div>

      {/* Daftar */}
      <div className="grid gap-3 items-start" style={{ gridTemplateColumns: 'repeat(auto-fill, 480px)' }}>
        {hasil.length === 0 ? (
          <div className="col-span-full bg-white shadow rounded-lg p-8 text-center text-gray-400 text-sm">
            Tidak ada garapan dengan garansi berjalan.
          </div>
        ) : (
          hasil.map(renderKartu)
        )}
      </div>
    </div>
  )
}
