'use client'

import { tanggalWIB, tahunWIB, tanggalWIBMundur, formatTanggalID } from '@/lib/tanggal'
import { useState, useEffect } from 'react'
import { db } from '@/lib/firebase'
import { useAuth } from '@/lib/auth'
import {
  collection,
  onSnapshot,
  query,
  orderBy,
  doc,
  setDoc,
  getDoc,
  deleteDoc,
  updateDoc,
} from 'firebase/firestore'
import { catatDeltaKeuangan, kolomSetoran, kolomModalPusat } from '@/lib/keuanganHarian'

// Ambil tanggal LOKAL (bukan UTC) dalam format YYYY-MM-DD — supaya tidak
// mundur satu hari di malam/dini hari WIB/WITA/WIT (lihat catatan yang sama
// di halaman Kas Opname).
// Patokan tanggal = WIB, apa pun zona waktu perangkat — lihat src/lib/tanggal.js.
const tanggalLokal = (date = new Date()) => tanggalWIB(date)

const formatRp = (n) => 'Rp ' + (n || 0).toLocaleString('id-ID')
const formatAngka = (nilai) => {
  if (!nilai && nilai !== 0) return ''
  return Number(nilai.toString().replace(/\D/g, '')).toLocaleString('id-ID')
}
const parseAngka = (nilai) => nilai.toString().replace(/\./g, '').replace(/\D/g, '')

// Skema ID dokumen custom (sesuai konvensi setoran/modal lainnya, biar gampang
// dicari langsung di Firestore console): jenisTanpaSpasi-kodeToko-tanggal-nominal
// mis. "Setoran-BTM-2026-07-15-50000". Spasi pada "jenis" DIHAPUS total (bukan
// diganti underscore) — sesuai instruksi eksplisit sebelumnya untuk "ModalSusuk".
const slugJenis = (s) => (s || '').replace(/\s+/g, '')
const buatIdSetoran = (jenis, kodeToko, tanggal, jumlah) =>
  `${slugJenis(jenis)}-${kodeToko}-${tanggal}-${jumlah}`

const formatTanggal = (str) => formatTanggalID(str, {
    weekday: 'long', year: 'numeric', month: 'long', day: 'numeric'
})

// Panel "Input Setoran / Tutup Buku MBS" di sini sengaja hanya untuk uang
// KELUAR dari toko (Setoran hasil penjualan & Tutup Buku MBS) — Modal Susuk/MBS
// yang MASUK dari pusat tetap dicatat lewat fitur "Modal dari Pusat" (via
// konfirmasi penerimaan), supaya tidak dicatat dobel.
const URUTAN_JABATAN = ['CS', 'Helper', 'Teknisi', 'Owner']
const urutkanKaryawan = (list) => [...list].sort((a, b) => {
  const ia = URUTAN_JABATAN.indexOf(a.jabatan)
  const ib = URUTAN_JABATAN.indexOf(b.jabatan)
  return (ia === -1 ? URUTAN_JABATAN.length : ia) - (ib === -1 ? URUTAN_JABATAN.length : ib)
})

const tahunSekarang = tahunWIB()
// Mundur N hari dari hari ini, format YYYY-MM-DD (untuk batas bawah rentang).
const mundurHari = (n) => tanggalWIBMundur(n)
const DAFTAR_TAHUN = Array.from({ length: 6 }, (_, i) => tahunSekarang - i)

// HP: riwayat setoran + modal dari pusat digabung jadi satu daftar per tahun,
// pilihan tahun mulai 2025 sampai tahun ini (terbaru di atas).
const TAHUN_AWAL_HP = 2025
const DAFTAR_TAHUN_HP = Array.from({ length: Math.max(1, tahunSekarang - TAHUN_AWAL_HP + 1) }, (_, i) => tahunSekarang - i)
const NAMA_BULAN = ['Januari', 'Februari', 'Maret', 'April', 'Mei', 'Juni', 'Juli', 'Agustus', 'September', 'Oktober', 'November', 'Desember']
// Nominal ringkas untuk total per bulan: 78.500 -> "78,5rb", 5.070.000 -> "5,07 jt".
const rpRingkas = (n) => {
  const desimal = (x, d) => x.toFixed(d).replace(/\.?0+$/, '').replace('.', ',')
  if (n >= 1e6) return `Rp ${desimal(n / 1e6, 2)} jt`
  if (n >= 1e3) return `Rp ${desimal(n / 1e3, 1)}rb`
  return `Rp ${n}`
}
// Kelompokkan riwayat (sudah urut terbaru) per bulan + total setoran/modal.
// Setoran yang ditolak tidak ikut dijumlah (sama seperti keuangan harian).
const kelompokkanPerBulan = (daftar) => {
  const hasil = []
  daftar.forEach((r) => {
    const kunci = (r.tanggal || '').slice(0, 7)
    let g = hasil[hasil.length - 1]
    if (!g || g.kunci !== kunci) {
      g = { kunci, bulan: NAMA_BULAN[Number(kunci.slice(5, 7)) - 1] || kunci, isi: [], setoran: 0, modal: 0 }
      hasil.push(g)
    }
    g.isi.push(r)
    if (r.tipe === 'modal') g.modal += Number(r.jumlah) || 0
    else if (r.statusApproval !== 'Rejected') g.setoran += Number(r.jumlah) || 0
  })
  return hasil
}

const RENTANG_LIST = [
  { value: 'hari_ini', label: 'Hari Ini' },
  { value: '7hari', label: '7 Hari Terakhir' },
  { value: '14hari', label: '14 Hari Terakhir' },
  { value: '30hari', label: '30 Hari Terakhir' },
  { value: 'tahun_ini', label: 'Tahun Ini' },
  { value: 'custom_tahun', label: 'Custom Tahun' },
]

const JENIS_SETORAN = [
  {
    value: 'Setoran',
    label: 'Setoran',
    desc: 'Menyetor uang hasil penjualan ke pusat',
    color: 'bg-green-100 text-green-700',
  },
  {
    value: 'Tutup Buku MBS',
    label: 'Tutup Buku MBS',
    desc: 'Menyetor sisa Modal Belanja Sp ke pusat saat tutup buku',
    color: 'bg-orange-100 text-orange-700',
  },
]

// HP: lembar popup dari bawah untuk input setoran baru & edit setoran.
function LembarSetoranHp({ judul, subjudul, nilai, ubah, daftarKaryawan, onTutup, onSimpan, labelSimpan, onHapus, sibuk }) {
  const bisaSimpan = Number(parseAngka(nilai.jumlah || '')) > 0 && !!nilai.tanggal
  return (
    <div className="md:hidden fixed inset-0 z-[80] bg-black/50 flex items-end" onClick={() => !sibuk && onTutup()}>
      <div role="dialog" aria-label={judul} onClick={(e) => e.stopPropagation()}
        className="w-full bg-white rounded-t-2xl shadow-2xl px-4 pt-3 pb-[calc(1rem+env(safe-area-inset-bottom))]">
        <div className="flex items-center justify-between gap-2 mb-3">
          <div className="min-w-0">
            <p className="text-[16px] font-semibold">{judul}</p>
            {subjudul && <p className="text-[12px] text-red-600 truncate">{subjudul}</p>}
          </div>
          <button onClick={onTutup} aria-label={`Tutup ${judul.toLowerCase()}`}
            className="shrink-0 w-8 h-8 -mr-1 flex items-center justify-center text-gray-400 text-2xl leading-none">×</button>
        </div>
        <div className="grid grid-cols-2 gap-2">
          <label className="block">
            <span className="text-xs text-gray-500 mb-1 block">Diinput oleh</span>
            <select value={nilai.karyawan} onChange={(e) => ubah({ karyawan: e.target.value })}
              className="border rounded px-2.5 py-2 w-full text-sm bg-white">
              {nilai.karyawan && !daftarKaryawan.some((k) => (k.namaPanggilan || k.nama) === nilai.karyawan) && (
                <option value={nilai.karyawan}>{nilai.karyawan}</option>
              )}
              {urutkanKaryawan(daftarKaryawan).map((k) => (
                <option key={k.id} value={k.namaPanggilan || k.nama}>
                  {k.namaPanggilan || k.nama}{k.jabatan ? ` (${k.jabatan})` : ''}
                </option>
              ))}
            </select>
          </label>
          <label className="block">
            <span className="text-xs text-gray-500 mb-1 block">Tanggal</span>
            <input type="date" value={nilai.tanggal} onChange={(e) => ubah({ tanggal: e.target.value })}
              className="border border-blue-200 bg-blue-50 rounded px-2.5 py-2 w-full text-sm font-medium text-blue-700" />
          </label>
          <label className="block col-span-2">
            <span className="text-xs text-gray-500 mb-1 block">Jenis Setoran</span>
            <select value={nilai.jenis} onChange={(e) => ubah({ jenis: e.target.value })}
              className="border rounded px-2.5 py-2 w-full text-sm bg-white">
              {JENIS_SETORAN.map((j) => <option key={j.value} value={j.value}>{j.label}</option>)}
            </select>
          </label>
          <label className="block col-span-2">
            <span className="text-xs text-gray-500 mb-1 block">Jumlah (Rp)</span>
            <input type="text" inputMode="numeric" placeholder="contoh: 500.000" value={formatAngka(nilai.jumlah)}
              onChange={(e) => ubah({ jumlah: parseAngka(e.target.value) })}
              className="border rounded px-2.5 py-2 w-full text-sm" />
          </label>
        </div>
        <div className="mt-4 flex gap-2">
          {onHapus && (
            <button onClick={onHapus} disabled={sibuk}
              className="px-4 h-10 rounded-lg border border-red-200 bg-red-50 text-red-600 text-sm font-medium disabled:opacity-50">Hapus</button>
          )}
          <button onClick={onSimpan} disabled={sibuk || !bisaSimpan}
            className="flex-1 h-10 rounded-lg bg-blue-600 text-white text-sm font-semibold disabled:bg-gray-200 disabled:text-gray-400">
            {sibuk ? 'Menyimpan…' : labelSimpan}
          </button>
        </div>
      </div>
    </div>
  )
}

export default function SetoranPusat() {
  const { user } = useAuth()
  const tokoLogin = user?.role === 'toko' ? user.kodeToko : null

  const [daftarToko, setDaftarToko] = useState([])
  const [daftarKaryawan, setDaftarKaryawan] = useState([])
  const [daftarSetoran, setDaftarSetoran] = useState([])
  const [daftarModalPusat, setDaftarModalPusat] = useState([])
  const [kodeToko, setKodeToko] = useState('')
  const [formSetoran, setFormSetoran] = useState({
    karyawan: '',
    jenis: 'Setoran',
    jumlah: '',
    keterangan: '',
    tanggal: tanggalLokal(),
  })
  const [editingSetoranId, setEditingSetoranId] = useState(null)
  const [rentang, setRentang] = useState('hari_ini')
  const [customTahun, setCustomTahun] = useState(tahunSekarang)
  const [tahunHp, setTahunHp] = useState(tahunSekarang)
  // HP: bulan yang dibuka/ditutup manual { 'YYYY-MM': true/false }. Bawaan:
  // hanya bulan terakhir (paling atas) yang terbuka; reset saat ganti tahun.
  const [bukaBulanHp, setBukaBulanHp] = useState({})
  // HP: popup edit setoran { id, karyawan, jenis, jumlah, tanggal, keterangan }
  const [editHp, setEditHp] = useState(null)
  const [simpanHp, setSimpanHp] = useState(false)
  // HP: popup input setoran baru (dibuka dari tombol + di bar atas).
  const [tambahHp, setTambahHp] = useState(false)
  useEffect(() => {
    const buka = () => {
      setFormSetoran((f) => ({ ...f, jumlah: '', keterangan: '', tanggal: tanggalLokal() }))
      setTambahHp(true)
    }
    window.addEventListener('erp:setoran-baru', buka)
    return () => window.removeEventListener('erp:setoran-baru', buka)
  }, [])

  useEffect(() => {
    const unsubToko = onSnapshot(collection(db, 'toko'), (snapshot) => {
      const data = snapshot.docs.map((d) => ({ id: d.id, ...d.data() }))
      setDaftarToko(data)
      if (data.length > 0) {
        setKodeToko((k) => tokoLogin || (k === '' ? data[0].kode : k))
      }
    })

    const unsubKaryawan = onSnapshot(collection(db, 'karyawan'), (snapshot) => {
      setDaftarKaryawan(snapshot.docs.map((d) => ({ id: d.id, ...d.data() })))
    })

    const unsubSetoran = onSnapshot(
      query(collection(db, 'setoran'), orderBy('tanggal', 'desc')),
      (snapshot) => {
        setDaftarSetoran(snapshot.docs.map((d) => ({ id: d.id, ...d.data() })))
      }
    )

    const unsubModal = onSnapshot(
      query(collection(db, 'modalPusat'), orderBy('tanggal', 'desc')),
      (snap) => {
        setDaftarModalPusat(snap.docs.map((d) => ({ id: d.id, ...d.data() })))
      }
    )

    return () => { unsubToko(); unsubKaryawan(); unsubSetoran(); unsubModal() }
  }, [])

  // Posisi login toko: kunci ke toko sendiri, tidak bisa diganti.
  useEffect(() => {
    if (tokoLogin) setKodeToko(tokoLogin)
  }, [tokoLogin])

  // Default karyawan: pilihkan otomatis CS-nya toko yang sedang aktif.
  useEffect(() => {
    const karyawanToko = daftarKaryawan.filter((k) => k.kodeToko === kodeToko)
    if (karyawanToko.length === 0) return
    const namaKaryawan = (k) => k.namaPanggilan || k.nama
    const masihValid = karyawanToko.some((k) => namaKaryawan(k) === formSetoran.karyawan)
    if (formSetoran.karyawan && masihValid) return
    const cs = karyawanToko.find((k) => k.jabatan === 'CS')
    setFormSetoran((f) => ({ ...f, karyawan: namaKaryawan(cs || karyawanToko[0]) }))
  }, [daftarKaryawan, kodeToko])

  // Simpan perubahan satu setoran (dipakai form edit desktop & popup edit HP).
  // Update data yang sudah ada, tidak menambah baris baru.
  // Rangkuman keuanganHarian ikut dikoreksi lewat SELISIH (hapus dari
  // tanggal lama, tambahkan ke tanggal baru) — jaga-jaga kalau tanggal
  // atau nominalnya ikut diubah saat edit.
  //
  // PENTING: kodeToko DIKUNCI ke toko ASLI pemilik record (lama.kodeToko),
  // BUKAN ikut dropdown toko yang sedang aktif di halaman ini (state
  // `kodeToko` itu cuma "toko yang sedang dilihat", bisa diganti-ganti
  // owner/manajemen kapan saja) — supaya kalau user tanpa sengaja ganti
  // toko di dropdown sebelum klik "Update", setoran orang lain tidak
  // ikut kepindah kepemilikan ke toko yang sedang dipilih.
  const perbaruiSetoran = async (id, f) => {
    const lama = daftarSetoran.find((s) => s.id === id)
    const kodeTokoAsli = lama?.kodeToko || kodeToko
    const jumlahBaru = Number(parseAngka(f.jumlah))
    await updateDoc(doc(db, 'setoran', id), {
      kodeToko: kodeTokoAsli,
      karyawan: f.karyawan,
      jenis: f.jenis,
      arah: 'keluar',
      jumlah: jumlahBaru,
      keterangan: f.keterangan,
      tanggal: f.tanggal,
    })
    // Jenis (Setoran / Tutup Buku MBS) juga bisa ikut berubah saat edit —
    // kolom lama dan kolom baru bisa beda, jadi dikirim sebagai 2 delta
    // terpisah (bukan cuma 1 kolom yang sama).
    //
    // PENTING: setoran berstatus 'Rejected' TIDAK ikut dihitung di
    // keuanganHarian (lihat kontrol-setoran/page.js rejectSetoran) — jadi
    // kalau record yang diedit sedang Rejected, jangan balikkan delta lama-
    // nya (tidak pernah ditambahkan, jadi tidak boleh dikurangi) ataupun
    // tambahkan delta barunya (statusnya tetap Rejected setelah edit, belum
    // ikut dihitung sampai di-Approve/Reset). Kalau tidak dijaga, edit pada
    // setoran yang lagi Rejected akan mengotori keuanganHarian toko lain.
    if (lama && lama.kodeToko && lama.tanggal && lama.statusApproval !== 'Rejected') {
      catatDeltaKeuangan(lama.kodeToko, lama.tanggal, { [kolomSetoran(lama.jenis)]: -(lama.jumlah || 0) }).catch(() => {})
    }
    if (kodeTokoAsli && f.tanggal && lama?.statusApproval !== 'Rejected') {
      catatDeltaKeuangan(kodeTokoAsli, f.tanggal, { [kolomSetoran(f.jenis)]: jumlahBaru }).catch(() => {})
    }
  }

  const tambahSetoran = async () => {
    if (!formSetoran.jumlah || !kodeToko) return

    if (editingSetoranId) {
      await perbaruiSetoran(editingSetoranId, formSetoran)
      setEditingSetoranId(null)
      setFormSetoran((f) => ({ ...f, jumlah: '', keterangan: '' }))
      return
    }

    const jumlahAngka = Number(parseAngka(formSetoran.jumlah))

    // Pakai ID dokumen custom (jenis-kodeToko-tanggal-nominal), BUKAN ID acak
    // dari addDoc — supaya konsisten dengan skema ID setoran/modal yang lain
    // dan gampang dicari langsung di Firestore console. Jaga-jaga kalau ID itu
    // ternyata sudah dipakai (mis. dua setoran jenis+nominal+tanggal sama
    // persis), tambahkan angka di belakangnya supaya tidak saling menimpa.
    let idDokumen = buatIdSetoran(formSetoran.jenis, kodeToko, formSetoran.tanggal, jumlahAngka)
    let salt = 1
    while ((await getDoc(doc(db, 'setoran', idDokumen))).exists()) {
      salt++
      idDokumen = `${buatIdSetoran(formSetoran.jenis, kodeToko, formSetoran.tanggal, jumlahAngka)}-${salt}`
    }

    await setDoc(doc(db, 'setoran', idDokumen), {
      kodeToko,
      karyawan: formSetoran.karyawan,
      jenis: formSetoran.jenis,
      arah: 'keluar',
      jumlah: jumlahAngka,
      keterangan: formSetoran.keterangan,
      tanggal: formSetoran.tanggal,
      statusApproval: 'Menunggu',
    })
    catatDeltaKeuangan(kodeToko, formSetoran.tanggal, { [kolomSetoran(formSetoran.jenis)]: jumlahAngka }).catch(() => {})
    setFormSetoran((f) => ({ ...f, jumlah: '', keterangan: '' }))
  }

  const mulaiEditSetoran = (s) => {
    setEditingSetoranId(s.id)
    setFormSetoran((f) => ({
      ...f,
      karyawan: s.karyawan || '',
      jenis: s.jenis,
      jumlah: String(s.jumlah || ''),
      keterangan: s.keterangan || '',
      tanggal: s.tanggal,
    }))
  }

  const batalEditSetoran = () => {
    setEditingSetoranId(null)
    setFormSetoran((f) => ({ ...f, jumlah: '', keterangan: '' }))
  }

  const hapusSetoran = async (id) => {
    if (!window.confirm('Yakin hapus data setoran ini? Tindakan ini tidak bisa dibatalkan.')) return false
    const lama = daftarSetoran.find((s) => s.id === id)
    await deleteDoc(doc(db, 'setoran', id))
    // Sama seperti di atas: setoran berstatus 'Rejected' tidak pernah ikut
    // dihitung di keuanganHarian, jadi hapus record Rejected tidak boleh
    // ikut mengurangi keuanganHarian (tidak pernah ditambahkan sebelumnya).
    if (lama && lama.kodeToko && lama.tanggal && lama.statusApproval !== 'Rejected') {
      catatDeltaKeuangan(lama.kodeToko, lama.tanggal, { [kolomSetoran(lama.jenis)]: -(lama.jumlah || 0) }).catch(() => {})
    }
    if (editingSetoranId === id) batalEditSetoran()
    return true
  }

  const konfirmasiTerima = async (id) => {
    const tglKonfirmasi = tanggalLokal()
    await updateDoc(doc(db, 'modalPusat', id), {
      statusTerima: 'Sudah Diterima',
      tanggalKonfirmasi: tglKonfirmasi,
    })
    // Modal dari pusat baru masuk hitungan keuanganHarian begitu benar-benar
    // dikonfirmasi diterima toko (bukan sejak dikirim) — dicatat pada tanggal
    // konfirmasinya, bukan tanggal kirimnya. Dipecah kolomnya sesuai jenis
    // (Modal Susuk vs MBS) supaya bisa dihitung terpisah di Arus Kas Toko.
    const m = daftarModalPusat.find((x) => x.id === id)
    if (m && m.kodeToko && m.jumlah) {
      catatDeltaKeuangan(m.kodeToko, tglKonfirmasi, { [kolomModalPusat(m.jenis)]: m.jumlah }).catch(() => {})
    }
  }

  // Filter rentang: Hari Ini (default), 7/14/30 Hari Terakhir, Tahun Ini,
  // atau Custom Tahun (pilih tahun bebas, tidak dibatasi tanggal).
  const hariIni = tanggalLokal()
  const isCustomTahun = rentang === 'custom_tahun'
  const batasBawah =
    rentang === 'hari_ini' ? hariIni :
    rentang === '7hari' ? mundurHari(6) :
    rentang === '14hari' ? mundurHari(13) :
    rentang === '30hari' ? mundurHari(29) :
    null // tahun_ini & custom_tahun — tidak dibatasi tanggal, cuma tahun

  const cocokRentang = (tgl) => {
    if (!tgl) return false
    if (isCustomTahun) return tgl.startsWith(String(customTahun))
    if (rentang === 'tahun_ini') return tgl.startsWith(String(tahunSekarang))
    return tgl >= batasBawah
  }

  const riwayatSetoran = daftarSetoran
    .filter((s) => s.kodeToko === kodeToko && cocokRentang(s.tanggal))
    .sort((a, b) => (b.tanggal || '').localeCompare(a.tanggal || ''))

  const riwayatModalPusat = daftarModalPusat
    .filter((m) => m.kodeToko === kodeToko && cocokRentang(m.tanggal))
    .sort((a, b) => (b.tanggal || '').localeCompare(a.tanggal || ''))

  const bukaEditHp = (r) => setEditHp({
    id: r.id, karyawan: r.karyawan || '', jenis: r.jenis, jumlah: String(r.jumlah || ''),
    tanggal: r.tanggal, keterangan: r.keterangan || '', status: r.statusApproval || 'Menunggu', alasanReject: r.alasanReject || '',
  })
  const simpanEditHp = async () => {
    if (!editHp || !Number(parseAngka(editHp.jumlah)) || !editHp.tanggal) return
    setSimpanHp(true)
    try {
      await perbaruiSetoran(editHp.id, editHp)
      setEditHp(null)
    } catch (e) {
      alert('Gagal menyimpan setoran: ' + e.message)
    } finally {
      setSimpanHp(false)
    }
  }
  const simpanBaruHp = async () => {
    if (!Number(parseAngka(formSetoran.jumlah || '')) || !kodeToko) return
    setSimpanHp(true)
    try {
      await tambahSetoran()
      setTambahHp(false)
      // Bulan setoran baru ikut dibuka supaya langsung kelihatan di daftar.
      const bulanBaru = (formSetoran.tanggal || '').slice(0, 7)
      if (bulanBaru) setBukaBulanHp((m) => ({ ...m, [bulanBaru]: true }))
    } catch (e) {
      alert('Gagal menyimpan setoran: ' + e.message)
    } finally {
      setSimpanHp(false)
    }
  }
  const hapusEditHp = async () => {
    if (!editHp) return
    if (await hapusSetoran(editHp.id)) setEditHp(null)
  }

  const riwayatGabunganHp = [
    ...daftarSetoran
      .filter((x) => x.kodeToko === kodeToko && (x.tanggal || '').startsWith(String(tahunHp)))
      .map((x) => ({ ...x, tipe: 'setoran' })),
    ...daftarModalPusat
      .filter((x) => x.kodeToko === kodeToko && (x.tanggal || '').startsWith(String(tahunHp)))
      .map((x) => ({ ...x, tipe: 'modal' })),
  ].sort((a, b) => (b.tanggal || '').localeCompare(a.tanggal || '') || (b.jam || '').localeCompare(a.jam || ''))

  return (
    // HP (< 768px): dua panel disusun ke bawah dan halaman bisa digulir
    // biasa; desktop tetap dua panel berdampingan setinggi layar.
    <div className="h-screen flex flex-col overflow-hidden bg-gray-100 max-md:h-auto max-md:overflow-visible">
      <div className="flex-1 overflow-hidden flex gap-3 p-2 max-md:flex-col max-md:overflow-visible">

        {/* Setoran ke Pusat (desktop; di HP input lewat popup dari tombol + di bar atas) */}
        <div className="flex flex-col overflow-hidden bg-white rounded-xl shadow-sm min-h-0 shrink-0 w-[420px] max-md:hidden">
          <div className="px-3 py-2.5 border-b shrink-0 flex items-center justify-between gap-2">
            <p className="font-semibold text-sm">Setoran ke Pusat</p>
            {!tokoLogin && (
              <select value={kodeToko} onChange={(e) => setKodeToko(e.target.value)}
                className="border rounded px-2.5 py-1.5 text-xs bg-white">
                {daftarToko.map((t) => (
                  <option key={t.id} value={t.kode}>{t.nama}</option>
                ))}
              </select>
            )}
          </div>
          <div className="p-2.5 flex flex-col gap-3 overflow-y-auto">

            <div className="grid grid-cols-3 gap-2 max-md:grid-cols-2">
              <div>
                <label className="text-xs text-gray-500 mb-1 block">Diinput oleh</label>
                <select value={formSetoran.karyawan}
                  onChange={(e) => setFormSetoran((f) => ({ ...f, karyawan: e.target.value }))}
                  className="border rounded px-2.5 py-1.5 w-full text-sm">
                  {/* Semua karyawan ditampilkan, tidak dibatasi hanya milik toko ini —
                      supaya karyawan lintas toko bisa saling bantu/menginput. */}
                  {urutkanKaryawan(daftarKaryawan)
                    .map((k) => (
                      <option key={k.id} value={k.namaPanggilan || k.nama}>
                        {k.namaPanggilan || k.nama}{k.jabatan ? ` (${k.jabatan})` : ''}
                      </option>
                    ))}
                </select>
              </div>
              <div>
                <label className="text-xs text-gray-500 mb-1 block">Tanggal</label>
                <input type="date" value={formSetoran.tanggal}
                  onChange={(e) => setFormSetoran((f) => ({ ...f, tanggal: e.target.value }))}
                  className="border border-blue-200 bg-blue-50 rounded px-2.5 py-1.5 w-full text-sm font-medium text-blue-700 cursor-pointer" />
              </div>
              <div className="max-md:col-span-2">
                <label className="text-xs text-gray-500 mb-1 block">Jenis Setoran</label>
                <select value={formSetoran.jenis}
                  onChange={(e) => setFormSetoran((f) => ({ ...f, jenis: e.target.value }))}
                  className="border rounded px-2.5 py-1.5 w-full text-sm">
                  {JENIS_SETORAN.map((j) => (
                    <option key={j.value} value={j.value}>{j.label}</option>
                  ))}
                </select>
              </div>
            </div>

            <div>
              <label className="text-xs text-gray-500 mb-1 block">Jumlah (Rp)</label>
              <input type="text" placeholder="contoh: 500.000"
                value={formatAngka(formSetoran.jumlah)}
                onChange={(e) => setFormSetoran((f) => ({
                  ...f, jumlah: parseAngka(e.target.value)
                }))}
                className="border rounded px-2.5 py-1.5 w-full text-sm" />
            </div>

            <div className="flex gap-2">
              <button onClick={tambahSetoran}
                className="flex-1 bg-blue-600 text-white rounded px-4 py-2 text-sm font-medium hover:bg-blue-700">
                {editingSetoranId ? 'Update' : 'Setorkan'}
              </button>
              {editingSetoranId && (
                <button onClick={batalEditSetoran}
                  className="bg-gray-200 text-gray-700 rounded px-4 py-2 text-sm font-medium hover:bg-gray-300">
                  Batal
                </button>
              )}
            </div>

            {/* Riwayat Setoran (desktop; di HP diganti tabel gabungan di bawah) */}
            <div className="bg-gray-50 border rounded-lg overflow-hidden shrink-0 mt-1 max-md:hidden">
              <div className="px-3 py-2 border-b bg-white flex items-center justify-between gap-2 flex-wrap">
                <h2 className="font-semibold text-sm">Riwayat Setoran</h2>
                <div className="flex items-center gap-1.5">
                  <select value={rentang} onChange={(e) => setRentang(e.target.value)}
                    className="border rounded px-2 py-1 text-xs bg-white">
                    {RENTANG_LIST.map((r) => <option key={r.value} value={r.value}>{r.label}</option>)}
                  </select>
                  {isCustomTahun && (
                    <select value={customTahun} onChange={(e) => setCustomTahun(Number(e.target.value))}
                      className="border rounded px-2 py-1 text-xs bg-white">
                      {DAFTAR_TAHUN.map((th) => <option key={th} value={th}>{th}</option>)}
                    </select>
                  )}
                </div>
              </div>
              {riwayatSetoran.length === 0 ? (
                <div className="p-4 text-center text-gray-400 text-xs">Belum ada data.</div>
              ) : (
                <div className="flex flex-col overflow-y-auto bg-white">
                  {riwayatSetoran.map((s, idx) => {
                    const jenisSemua = [
                      ...JENIS_SETORAN,
                      { value: 'Modal Susuk', label: 'Modal Susuk', arah: 'masuk', color: 'bg-blue-100 text-blue-700' },
                      { value: 'MBS', label: 'MBS', arah: 'masuk', color: 'bg-orange-100 text-orange-700' },
                    ]
                    const j = jenisSemua.find((x) => x.value === s.jenis)
                    const arahMasuk = j?.arah === 'masuk'
                    const status = s.statusApproval || 'Menunggu'
                    // Selama belum dikonfirmasi Manajemen, tampilkan "Belum Diterima
                    // Pusat" (bukan "Menunggu") untuk semua setoran keluar yang
                    // diinput lewat tombol "Setorkan" di sini.
                    const statusLabel =
                      status === 'Approved' ? 'Diterima Pusat' :
                      status === 'Rejected' ? 'Rejected' :
                      'Belum Diterima Pusat'
                    return (
                      <div key={s.id}
                        className={`flex justify-between items-center px-3 py-2 text-xs ${
                          idx !== riwayatSetoran.length - 1 ? 'border-b' : ''
                        } ${editingSetoranId === s.id ? 'bg-blue-50' : ''}`}>
                        <div>
                          <div className="flex items-center gap-1.5 mb-0.5">
                            <span className={`px-1.5 py-0.5 rounded-full font-medium ${j?.color || 'bg-gray-100 text-gray-500'}`}>
                              {j?.label || s.jenis}
                            </span>
                            {!arahMasuk && (
                              <span className={`px-1.5 py-0.5 rounded-full font-medium ${
                                status === 'Approved' ? 'bg-green-100 text-green-700' :
                                status === 'Rejected' ? 'bg-red-100 text-red-700' :
                                'bg-yellow-100 text-yellow-700'
                              }`}>
                                {statusLabel}
                              </span>
                            )}
                          </div>
                          <p className="text-gray-500">
                            {formatTanggal(s.tanggal)}{s.karyawan && ` • ${s.karyawan}`}
                          </p>
                          {s.keterangan && <p className="text-gray-400">{s.keterangan}</p>}
                          {status === 'Rejected' && s.alasanReject && (
                            <p className="text-red-500 mt-0.5">Alasan: {s.alasanReject}</p>
                          )}
                        </div>
                        <div className="flex flex-col items-end gap-1 shrink-0 ml-2">
                          <p className={`font-bold ${arahMasuk ? 'text-blue-600' : 'text-green-600'}`}>
                            {formatRp(s.jumlah)}
                          </p>
                          <div className="flex gap-1">
                            <button onClick={() => mulaiEditSetoran(s)}
                              className="text-[10px] px-2 py-0.5 rounded bg-gray-100 text-gray-600 hover:bg-gray-200">
                              Edit
                            </button>
                            <button onClick={() => hapusSetoran(s.id)}
                              className="text-[10px] px-2 py-0.5 rounded bg-red-50 text-red-600 hover:bg-red-100">
                              Hapus
                            </button>
                          </div>
                        </div>
                      </div>
                    )
                  })}
                </div>
              )}
            </div>

          </div>
        </div>

        {/* HP: riwayat setoran + modal dari pusat dalam satu daftar per tahun,
            dikelompokkan per bulan. Satu baris per data; status hanya muncul
            kalau perlu perhatian (belum diterima / ditolak; modal yang belum
            dikonfirmasi ditandai tombol Terima). */}
        <div className="md:hidden bg-white rounded-xl shadow-sm overflow-hidden">
          <div className="pl-3.5 pr-3 py-2.5 flex items-center justify-between gap-2">
            <p className="font-semibold text-[15px]">Riwayat</p>
            <div className="flex items-center gap-1.5 shrink-0">
              {!tokoLogin && (
                <select value={kodeToko} onChange={(e) => setKodeToko(e.target.value)} aria-label="Toko"
                  className="border rounded-lg px-2 py-1 text-sm bg-white max-w-[7.5rem]">
                  {daftarToko.map((t) => <option key={t.id} value={t.kode}>{t.nama}</option>)}
                </select>
              )}
              <select value={tahunHp} onChange={(e) => { setTahunHp(Number(e.target.value)); setBukaBulanHp({}) }} aria-label="Tahun riwayat"
                className="border rounded-lg px-2.5 py-1 text-sm bg-white text-gray-700">
                {DAFTAR_TAHUN_HP.map((th) => <option key={th} value={th}>{th}</option>)}
              </select>
            </div>
          </div>
          {riwayatGabunganHp.length === 0 ? (
            <div className="px-4 pb-6 pt-3 text-center text-gray-400 text-xs border-t border-gray-100">Belum ada setoran atau modal di tahun {tahunHp}.<br />Tekan + di kanan atas untuk input setoran.</div>
          ) : (
            <div role="list" aria-label="Riwayat setoran dan modal">
              {kelompokkanPerBulan(riwayatGabunganHp).map((g, gi) => {
                const terbuka = bukaBulanHp[g.kunci] ?? gi === 0
                return (
                <div key={g.kunci} role="presentation">
                  <button type="button" data-bulan aria-expanded={terbuka}
                    onClick={() => setBukaBulanHp((m) => ({ ...m, [g.kunci]: !terbuka }))}
                    className="w-full flex items-center justify-between gap-2 px-3.5 py-2 bg-gray-50 border-y border-gray-100 text-[12px] text-gray-500 text-left [-webkit-tap-highlight-color:transparent] active:bg-gray-100 transition-colors">
                    <span className="flex items-center gap-1.5 font-medium text-gray-600">
                      <svg viewBox="0 0 24 24" aria-hidden="true" fill="none" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round"
                        className={`w-3.5 h-3.5 text-gray-400 transition-transform duration-200 ${terbuka ? 'rotate-90' : ''}`}><path d="M9 6l6 6-6 6" /></svg>
                      {g.bulan}
                      {!terbuka && <span className="font-normal text-gray-400">· {g.isi.length}</span>}
                    </span>
                    <span className="truncate">
                      {[g.setoran ? `Setoran ${rpRingkas(g.setoran)}` : null, g.modal ? `Modal ${rpRingkas(g.modal)}` : null].filter(Boolean).join(' · ')}
                    </span>
                  </button>
                  {/* Buka/tutup dengan animasi tinggi (grid 0fr <-> 1fr). */}
                  <div className={`grid transition-[grid-template-rows,visibility] duration-200 ease-out ${terbuka ? 'grid-rows-[1fr] visible' : 'grid-rows-[0fr] invisible'}`}>
                  <div className="min-h-0 overflow-hidden">
                  {g.isi.map((r, i) => {
                    const setoran = r.tipe === 'setoran'
                    const status = setoran ? (r.statusApproval || 'Menunggu') : (r.statusTerima || 'Belum Dikonfirmasi')
                    const catatanStatus = setoran
                      ? (status === 'Rejected' ? { teks: 'ditolak', warna: 'text-red-600' } : status === 'Approved' ? null : { teks: 'belum diterima', warna: 'text-amber-600' })
                      : null // modal belum dikonfirmasi sudah ditandai tombol "Terima"
                    const ditolak = setoran && status === 'Rejected'
                    const ket = !setoran && r.keterangan && !/^import dari/i.test(r.keterangan.trim()) ? r.keterangan : ''
                    return (
                      <div key={`${r.tipe}-${r.id}`} role="listitem"
                        // Baris setoran diketuk -> popup edit (modal dari pusat tidak bisa diedit).
                        {...(setoran ? { onClick: () => bukaEditHp(r), tabIndex: 0, 'aria-label': `Edit setoran ${Number(r.tanggal.slice(8, 10))} ${g.bulan}` } : {})}
                        className={`grid grid-cols-[2rem_minmax(0,1fr)_auto] items-center gap-x-2 px-3.5 py-2.5 ${i ? 'border-t border-gray-100' : ''} ${
                          editHp?.id === r.id ? 'bg-blue-50' : ''} ${setoran ? 'cursor-pointer [-webkit-tap-highlight-color:transparent] active:bg-gray-100 transition-colors' : ''}`}>
                        <span className="text-[13px] text-gray-400 tabular-nums">{Number((r.tanggal || '').slice(8, 10)) || '-'}</span>
                        <span className="min-w-0 text-[14px] text-gray-800 truncate">
                          {r.jenis}
                          {catatanStatus && <span className={`text-[12px] ${catatanStatus.warna}`}> · {catatanStatus.teks}</span>}
                          {ket && <span className="block text-[12px] text-gray-400 truncate">{ket}</span>}
                        </span>
                        <span className="flex items-center gap-2 justify-end">
                          {!setoran && status !== 'Sudah Diterima' && (
                            <button onClick={() => konfirmasiTerima(r.id)}
                              className="text-[12px] font-medium px-2.5 py-0.5 rounded-full bg-green-600 text-white">Terima</button>
                          )}
                          <span className={`text-[14px] font-medium tabular-nums ${setoran ? (ditolak ? 'text-gray-400 line-through' : 'text-gray-900') : 'text-blue-600'}`}>
                            {setoran ? '' : '+'}{(Number(r.jumlah) || 0).toLocaleString('id-ID')}
                          </span>
                        </span>
                      </div>
                    )
                  })}
                  </div>
                  </div>
                </div>
                )
              })}
            </div>
          )}
        </div>

        {/* HP: popup input setoran baru & popup edit setoran (Simpan / Hapus) */}
        {tambahHp && (
          <LembarSetoranHp judul="Setoran ke Pusat" nilai={formSetoran} daftarKaryawan={daftarKaryawan}
            ubah={(perubahan) => setFormSetoran((f) => ({ ...f, ...perubahan }))}
            onTutup={() => setTambahHp(false)} onSimpan={simpanBaruHp} labelSimpan="Setorkan" sibuk={simpanHp} />
        )}
        {editHp && (
          <LembarSetoranHp judul="Edit Setoran" nilai={editHp} daftarKaryawan={daftarKaryawan}
            subjudul={editHp.status === 'Rejected' ? `Ditolak${editHp.alasanReject ? `: ${editHp.alasanReject}` : ''}` : ''}
            ubah={(perubahan) => setEditHp((f) => ({ ...f, ...perubahan }))}
            onTutup={() => setEditHp(null)} onSimpan={simpanEditHp} labelSimpan="Simpan" onHapus={hapusEditHp} sibuk={simpanHp} />
        )}

        {/* Modal dari Pusat (desktop; di HP digabung ke tabel di atas) */}
        <div className="flex-1 flex flex-col overflow-hidden bg-white rounded-xl shadow-sm min-h-0 min-w-0 max-md:hidden">
          <div className="flex items-center justify-between gap-2 px-3 py-2.5 border-b shrink-0 flex-wrap">
            <p className="font-semibold text-sm">Modal dari Pusat</p>
            <div className="flex items-center gap-1.5">
              <select value={rentang} onChange={(e) => setRentang(e.target.value)}
                className="border rounded px-2 py-1 text-xs bg-white">
                {RENTANG_LIST.map((r) => <option key={r.value} value={r.value}>{r.label}</option>)}
              </select>
              {isCustomTahun && (
                <select value={customTahun} onChange={(e) => setCustomTahun(Number(e.target.value))}
                  className="border rounded px-2 py-1 text-xs bg-white">
                  {DAFTAR_TAHUN.map((th) => <option key={th} value={th}>{th}</option>)}
                </select>
              )}
            </div>
          </div>
          <div className="flex-1 overflow-y-auto p-2.5">
            {riwayatModalPusat.length === 0 ? (
              <div className="bg-white shadow rounded-lg p-8 text-center text-gray-400 text-sm">
                Belum ada modal yang dikirim pusat.
              </div>
            ) : (
              <div className="flex flex-col gap-2">
                {riwayatModalPusat.map((m) => (
                  <div key={m.id} className={`border rounded-lg p-2.5 flex justify-between items-center text-xs ${
                    m.statusTerima === 'Sudah Diterima'
                      ? 'border-green-200 bg-green-50'
                      : 'border-yellow-200 bg-yellow-50'
                  }`}>
                    <div>
                      <div className="flex items-center gap-2 mb-1">
                        <span className="font-medium">{m.jenis}</span>
                        <span className={`px-1.5 py-0.5 rounded-full font-medium ${
                          m.statusTerima === 'Sudah Diterima'
                            ? 'bg-green-100 text-green-700'
                            : 'bg-yellow-100 text-yellow-700'
                        }`}>
                          {m.statusTerima || 'Belum Dikonfirmasi'}
                        </span>
                      </div>
                      <p className="text-gray-500">{m.tanggal} • {m.jam}</p>
                      {m.keterangan && <p className="text-gray-500">Ket: {m.keterangan}</p>}
                      {m.tanggalKonfirmasi && (
                        <p className="text-green-600 mt-1">
                          Dikonfirmasi: {m.tanggalKonfirmasi}
                        </p>
                      )}
                    </div>
                    <div className="text-right flex flex-col items-end gap-2 shrink-0 ml-2">
                      <p className="font-bold text-blue-600">{formatRp(m.jumlah)}</p>
                      {m.statusTerima !== 'Sudah Diterima' && (
                        <button onClick={() => konfirmasiTerima(m.id)}
                          className="bg-green-500 text-white rounded px-2.5 py-1 text-xs hover:bg-green-600">
                          Konfirmasi Diterima
                        </button>
                      )}
                    </div>
                  </div>
                ))}
              </div>
            )}
          </div>
        </div>
      </div>
    </div>
  )
}
