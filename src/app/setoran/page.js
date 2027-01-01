'use client'

import SubjudulToko from '@/components/SubjudulToko'
import { masihBuka, tokoDiPeriode } from '@/lib/tokoAktif'
import { TOKO_REKAP } from '@/app/_gaji/umum'
import { angka } from '@/app/pribadi/_ui/umum'
import { PECAHAN, PetakIsian, hitung, kelasInput, kunci } from '@/app/pribadi/_ui/kas'
import { tanggalWIB, tahunWIB, tanggalWIBMundur, formatTanggalID, jamDicatat } from '@/lib/tanggal'
import { useState, useEffect, useMemo } from 'react'
import { db } from '@/lib/firebase'
import { useAuth } from '@/lib/auth'
import {
  collection,
  onSnapshot,
  query,
  orderBy,
  where,
} from 'firebase/firestore'
import { catatDeltaKeuangan, kolomJenisSetoran, JENIS_MASUK_TOKO } from '@/lib/keuanganHarian'
import { dengarSetoran, simpanSetoran } from '@/lib/setoran'
import { MULAI_ISI_SETORAN, hitungIsiSetoran } from '@/lib/isiSetoran'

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

const formatTanggal = (str) => formatTanggalID(str, {
    weekday: 'long', year: 'numeric', month: 'long', day: 'numeric'
})

// Semua uang keluar-masuk antara toko dan pusat sekarang DICATAT MANDIRI oleh
// toko di sini, tersimpan per bulan (lihat lib/setoran.js), 4 jenis:
//  - KELUAR: Setoran (hasil penjualan) & Tutup Buku MBS (sisa MBS)
//  - MASUK : Modal Susuk & MBS (sekarang bernama Operasional dan Stok)
// Tidak ada lagi persetujuan/konfirmasi pusat di halaman ini; catatan pusat
// sendiri (koleksi 'modalPusat') nanti dibandingkan terpisah. Modal dari pusat
// yang dulu SUDAH dikonfirmasi disalin sekali jadi catatan toko (dariModalPusat
// = id aslinya; dokumen pusat ditandai dicatatToko dan tidak dihitung lagi di
// Kas Opname / hitung ulang keuangan). Yang belum disalin tampil hanya dibaca.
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
    if (r.statusApproval === 'Rejected') return
    if (r.tipe === 'modal' || JENIS_MASUK_TOKO.includes(r.jenis)) g.modal += Number(r.jumlah) || 0
    else g.setoran += Number(r.jumlah) || 0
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
    arah: 'keluar',
    desc: 'Menyetor uang hasil penjualan ke Massive',
    color: 'bg-green-100 text-green-700',
  },
  {
    value: 'Tutup Buku MBS',
    label: 'Tutup Buku Ops & Stok',
    arah: 'keluar',
    desc: 'Menyetor sisa Operasional dan Stok ke Massive saat tutup buku',
    color: 'bg-orange-100 text-orange-700',
  },
  {
    value: 'Modal Susuk',
    label: 'Modal Susuk',
    arah: 'masuk',
    desc: 'Menerima modal susuk (kembalian) dari Massive',
    color: 'bg-blue-100 text-blue-700',
  },
  {
    value: 'MBS',
    label: 'Operasional dan Stok',
    arah: 'masuk',
    desc: 'Menerima titipan Operasional dan Stok dari Massive',
    color: 'bg-purple-100 text-purple-700',
  },
]
const arahJenis = (jenis) => (JENIS_MASUK_TOKO.includes(jenis) ? 'masuk' : 'keluar')
// Nama tampilan jenis (nilai tersimpan tetap 'MBS' / 'Tutup Buku MBS' — dipakai
// Kas Opname, laporan & keuangan harian).
const labelJenis = (jenis) => JENIS_SETORAN.find((j) => j.value === jenis)?.label || jenis
// Pilihan jenis dikelompokkan: uang keluar ke pusat / uang masuk dari pusat.
const OpsiJenis = () => (
  <>
    <optgroup label="Keluar ke Massive">
      {JENIS_SETORAN.filter((j) => j.arah === 'keluar').map((j) => <option key={j.value} value={j.value}>{j.label}</option>)}
    </optgroup>
    <optgroup label="Masuk dari Massive">
      {JENIS_SETORAN.filter((j) => j.arah === 'masuk').map((j) => <option key={j.value} value={j.value}>{j.label}</option>)}
    </optgroup>
  </>
)

// Jumlah uang = hasil hitungan lembaran. Catatan lama belum punya rincian: jumlah
// tersimpannya dipakai sampai ada lembaran yang diisi.
const adaLembaran = (isi) => Object.values(isi || {}).some((v) => angka(v) > 0)
const jumlahIsian = (f) => (adaLembaran(f.pecahan) ? hitung(f.pecahan) : Number(parseAngka(f.jumlah || '')) || 0)
const rapikanPecahan = (isi) => (adaLembaran(isi) ? Object.fromEntries(Object.entries(isi).map(([k, v]) => [k, angka(v)]).filter(([, v]) => v)) : null)

// HP: lembar popup dari bawah untuk input setoran baru & edit setoran. Jenis
// (baris atas = keluar ke pusat, baris bawah = masuk dari pusat) -> jumlah (dihitung
// dari lembaran) -> lembaran uang -> PIC & tanggal. Tingginya tetap; yang digulir
// hanya lembarannya.
const KELAS_ISIAN_HP = 'w-full h-10 rounded-xl bg-gray-100 px-3 text-[14px]! text-gray-700 outline-none focus:bg-white focus:ring-2 focus:ring-blue-200 transition-colors'
function LembarSetoranHp({ judul, subjudul, nilai, ubah, daftarKaryawan, onTutup, onSimpan, labelSimpan, onHapus, sibuk }) {
  const jumlah = jumlahIsian(nilai)
  const bisaSimpan = jumlah > 0 && !!nilai.tanggal
  const masuk = JENIS_MASUK_TOKO.includes(nilai.jenis)
  // Saat mengubah catatan: beda hitungan lembaran dengan jumlah yang tersimpan.
  const tersimpan = nilai.id ? Number(parseAngka(nilai.jumlah || '')) || 0 : 0
  const beda = nilai.id ? jumlah - tersimpan : 0
  return (
    <div className="md:hidden fixed inset-0 z-[80] bg-black/50 flex items-end" onClick={() => !sibuk && onTutup()}>
      <div role="dialog" aria-label={judul} onClick={(e) => e.stopPropagation()}
        className="w-full h-[35rem] max-h-[94dvh] flex flex-col bg-white rounded-t-3xl shadow-2xl px-4 pt-2 pb-[calc(1rem+env(safe-area-inset-bottom))]">
        <div aria-hidden="true" className="shrink-0 mx-auto mb-2 h-1 w-10 rounded-full bg-gray-200" />
        <div className="shrink-0 flex items-center justify-between gap-2 mb-3">
          <div className="min-w-0">
            <p className="text-[16px] font-semibold text-gray-900">{judul}</p>
            {subjudul && <p className="text-[12px] text-red-600 truncate">{subjudul}</p>}
          </div>
          <button onClick={onTutup} aria-label={`Tutup ${judul.toLowerCase()}`}
            className="shrink-0 w-8 h-8 -mr-1 rounded-full bg-gray-100 flex items-center justify-center text-gray-500 active:bg-gray-200">
            <svg viewBox="0 0 24 24" aria-hidden="true" className="w-4 h-4" fill="none" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round"><path d="M6 6l12 12M18 6L6 18" /></svg>
          </button>
        </div>

        {/* Jenis: pil pilihan (bukan dropdown bawaan HP). */}
        <div role="radiogroup" aria-label="Jenis" className="shrink-0 grid grid-cols-2 gap-1.5">
          {JENIS_SETORAN.map((j) => {
            const dipilih = nilai.jenis === j.value
            return (
              <button key={j.value} type="button" role="radio" aria-checked={dipilih}
                aria-label={`${j.label} (${j.arah === 'masuk' ? 'masuk dari Massive' : 'keluar ke Massive'})`}
                onClick={() => ubah({ jenis: j.value })}
                className={`h-9 rounded-full text-[13px] font-medium [-webkit-tap-highlight-color:transparent] transition-colors ${dipilih
                  ? 'bg-blue-600 text-white'
                  : 'bg-gray-100 text-gray-600 active:bg-gray-200'}`}>
                {j.label}
              </button>
            )
          })}
        </div>

        <div className="shrink-0 mt-3 mb-2 flex items-baseline justify-between gap-3">
          <p data-jumlah className={`text-[22px] leading-7 font-semibold tabular-nums ${jumlah ? (masuk ? 'text-blue-600' : 'text-gray-900') : 'text-gray-300'}`}>{masuk && jumlah ? '+' : ''}{formatRp(jumlah)}</p>
          <p className={`min-w-0 truncate text-xs tabular-nums ${beda ? 'text-red-600' : 'text-gray-400'}`}>
            {beda ? `${beda < 0 ? 'Kurang' : 'Lebih'} ${formatRp(Math.abs(beda))} dari tersimpan` : nilai.id && !adaLembaran(nilai.pecahan) ? 'Lembaran belum dirinci' : 'Isi jumlah lembar'}
          </p>
        </div>

        <div className="flex-1 min-h-0 -mx-4 px-4 overflow-y-auto">
          <div className="grid grid-cols-3 gap-2">
            {PECAHAN.flatMap((p) => p.nilai.map((n) => {
              const k = kunci(p.bentuk, n)
              return (
                <PetakIsian key={k} label={`${n.toLocaleString('id-ID')}${p.bentuk === 'Koin' ? ' koin' : ''}`} terisi={angka(nilai.pecahan?.[k]) > 0}>
                  <input inputMode="numeric" aria-label={`${p.bentuk} ${n}`} placeholder="0" value={nilai.pecahan?.[k] ?? ''}
                    onChange={(e) => ubah({ pecahan: { ...nilai.pecahan, [k]: e.target.value.replace(/\D/g, '').slice(0, 5) } })} className={kelasInput} />
                </PetakIsian>
              )
            }))}
          </div>
          <div className="grid grid-cols-2 gap-2 mt-2">
            <div className="relative">
                {/* PIC = penanggung jawab uangnya (bawaan: CS toko), bukan yang mengetik. */}
                <span aria-hidden="true" className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-[11px] font-semibold text-gray-400">PIC</span>
                <select value={nilai.karyawan} onChange={(e) => ubah({ karyawan: e.target.value })} aria-label="PIC"
                  className={`${KELAS_ISIAN_HP} appearance-none pl-10 pr-8`}>
                  {nilai.karyawan && !daftarKaryawan.some((k) => (k.namaPanggilan || k.nama) === nilai.karyawan) && (
                    <option value={nilai.karyawan}>{nilai.karyawan}</option>
                  )}
                  {urutkanKaryawan(daftarKaryawan.filter((k) => k.statusAktif)).map((k) => (
                    <option key={k.id} value={k.namaPanggilan || k.nama}>
                      {k.namaPanggilan || k.nama}{k.jabatan ? ` (${k.jabatan})` : ''}
                    </option>
                  ))}
                </select>
                <svg viewBox="0 0 24 24" aria-hidden="true" className="pointer-events-none absolute right-3 top-1/2 -translate-y-1/2 w-4 h-4 text-gray-400" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round"><path d="M6 9l6 6 6-6" /></svg>
            </div>
            <input type="date" value={nilai.tanggal} onChange={(e) => ubah({ tanggal: e.target.value })} aria-label="Tanggal"
              className={KELAS_ISIAN_HP} />
          </div>
        </div>

        <div className="shrink-0 mt-3 flex gap-2">
          {onHapus && (
            <button onClick={onHapus} disabled={sibuk}
              className="px-5 h-12 rounded-2xl bg-red-50 text-red-600 text-[15px] font-medium active:bg-red-100 disabled:opacity-50">Hapus</button>
          )}
          <button onClick={onSimpan} disabled={sibuk || !bisaSimpan}
            className="flex-1 h-12 rounded-2xl bg-blue-600 text-white text-[15px] font-semibold active:bg-blue-700 disabled:bg-blue-200 transition-colors">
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
    pecahan: {}, // isian lembaran uang { kertas_50000: '2' }
    keterangan: '',
    tanggal: tanggalLokal(),
  })
  const [editingSetoranId, setEditingSetoranId] = useState(null)
  const [rentang, setRentang] = useState('hari_ini')
  const [customTahun, setCustomTahun] = useState(tahunSekarang)
  const [tahunHp, setTahunHp] = useState(tahunSekarang)
  const tokoTahunIni = tokoDiPeriode(daftarToko, tahunHp)
  const gantiTahunHp = (th) => {
    setTahunHp(th)
    setBukaBulanHp({})
    // Toko yang sudah tutup tidak ada di tahun itu: kembali ke toko yang buka.
    if (!tokoLogin && !tokoDiPeriode([kodeToko], th).length) setKodeToko(TOKO_REKAP.find(masihBuka))
  }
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
      // Setiap dibuka mulai dari jenis "Setoran" lagi (supaya tidak salah jenis).
      setFormSetoran((f) => ({ ...f, jenis: 'Setoran', jumlah: '', pecahan: {}, keterangan: '', tanggal: tanggalLokal() }))
      // Sedang melihat riwayat toko yang sudah tutup: catatan baru tetap ke toko yang buka.
      setKodeToko((k) => (masihBuka(k) ? k : TOKO_REKAP.find(masihBuka)))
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

    // Tersimpan per bulan (lib/setoran.js) — sedikit dokumen, bukan per catatan.
    const unsubSetoran = dengarSetoran('', (l) => setDaftarSetoran(l.sort((a, b) => b.tanggal.localeCompare(a.tanggal))))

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
    const jumlahBaru = jumlahIsian(f)
    if (!lama) throw new Error('Catatan tidak ditemukan. Muat ulang halaman.')
    await simpanSetoran(lama, { kodeToko: kodeTokoAsli, karyawan: f.karyawan, jenis: f.jenis, jumlah: jumlahBaru, pecahan: rapikanPecahan(f.pecahan), keterangan: f.keterangan, tanggal: f.tanggal })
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
      catatDeltaKeuangan(lama.kodeToko, lama.tanggal, { [kolomJenisSetoran(lama.jenis)]: -(lama.jumlah || 0) }).catch(() => {})
    }
    if (kodeTokoAsli && f.tanggal && lama?.statusApproval !== 'Rejected') {
      catatDeltaKeuangan(kodeTokoAsli, f.tanggal, { [kolomJenisSetoran(f.jenis)]: jumlahBaru }).catch(() => {})
    }
  }

  const tambahSetoran = async () => {
    if (!jumlahIsian(formSetoran) || !kodeToko) return

    if (editingSetoranId) {
      await perbaruiSetoran(editingSetoranId, formSetoran)
      setEditingSetoranId(null)
      setFormSetoran((f) => ({ ...f, jumlah: '', pecahan: {}, keterangan: '' }))
      return
    }

    const jumlahAngka = jumlahIsian(formSetoran)

    await simpanSetoran(null, { kodeToko, karyawan: formSetoran.karyawan, jenis: formSetoran.jenis, jumlah: jumlahAngka, pecahan: rapikanPecahan(formSetoran.pecahan), keterangan: formSetoran.keterangan, tanggal: formSetoran.tanggal })
    catatDeltaKeuangan(kodeToko, formSetoran.tanggal, { [kolomJenisSetoran(formSetoran.jenis)]: jumlahAngka }).catch(() => {})
    setFormSetoran((f) => ({ ...f, jumlah: '', pecahan: {}, keterangan: '' }))
  }

  const mulaiEditSetoran = (s) => {
    setEditingSetoranId(s.id)
    setFormSetoran((f) => ({
      ...f,
      karyawan: s.karyawan || '',
      jenis: s.jenis,
      jumlah: String(s.jumlah || ''),
      pecahan: s.pecahan || {},
      keterangan: s.keterangan || '',
      tanggal: s.tanggal,
    }))
  }

  const batalEditSetoran = () => {
    setEditingSetoranId(null)
    setFormSetoran((f) => ({ ...f, jumlah: '', pecahan: {}, keterangan: '' }))
  }

  const hapusSetoran = async (id) => {
    if (!window.confirm('Yakin hapus data setoran ini? Tindakan ini tidak bisa dibatalkan.')) return false
    const lama = daftarSetoran.find((s) => s.id === id)
    if (!lama) return false
    try { await simpanSetoran(lama, null) } catch (e) { alert('Gagal menghapus: ' + e.message); return false }
    // Sama seperti di atas: setoran berstatus 'Rejected' tidak pernah ikut
    // dihitung di keuanganHarian, jadi hapus record Rejected tidak boleh
    // ikut mengurangi keuanganHarian (tidak pernah ditambahkan sebelumnya).
    if (lama && lama.kodeToko && lama.tanggal && lama.statusApproval !== 'Rejected') {
      catatDeltaKeuangan(lama.kodeToko, lama.tanggal, { [kolomJenisSetoran(lama.jenis)]: -(lama.jumlah || 0) }).catch(() => {})
    }
    if (editingSetoranId === id) batalEditSetoran()
    return true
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

  // Catatan lama modal dari pusat — hanya yang sudah dikonfirmasi (hanya dibaca).
  const riwayatModalPusat = daftarModalPusat
    .filter((m) => m.kodeToko === kodeToko && m.statusTerima === 'Sudah Diterima' && !m.dicatatToko && cocokRentang(m.tanggal))
    .sort((a, b) => (b.tanggal || '').localeCompare(a.tanggal || ''))

  const bukaEditHp = (r) => setEditHp({
    id: r.id, karyawan: r.karyawan || '', jenis: r.jenis, jumlah: String(r.jumlah || ''), pecahan: r.pecahan || {},
    tanggal: r.tanggal, keterangan: r.keterangan || '', status: r.statusApproval || 'Menunggu', alasanReject: r.alasanReject || '',
  })
  const simpanEditHp = async () => {
    if (!editHp || !jumlahIsian(editHp) || !editHp.tanggal) return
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
    if (!jumlahIsian(formSetoran) || !kodeToko) return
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

  // Isi setoran (modal + margin) mulai 2027: rekap bulanannya dibaca hanya saat
  // tahun itu dibuka. 'BlmDiambil' ikut terambil, tapi tidak dihitung.
  const [rekapIsi, setRekapIsi] = useState({})
  const perluIsi = String(tahunHp) >= MULAI_ISI_SETORAN.slice(0, 4)
  useEffect(() => {
    if (!perluIsi) return
    const lepas = ['rekapModalStok', 'rekapModalCash', 'rekapModalTF', 'rekapOmsetTF'].map((k) => onSnapshot(
      query(collection(db, k), where('bulan', '>=', MULAI_ISI_SETORAN)), (s) => setRekapIsi((x) => ({ ...x, [k]: s.docs.map((d) => d.data()) })), () => {}))
    return () => lepas.forEach((u) => u())
  }, [perluIsi])
  const isiSetoran = useMemo(() => {
    const { rekapModalStok, rekapModalCash, rekapModalTF, rekapOmsetTF } = rekapIsi
    if (!rekapModalStok || !rekapModalCash || !rekapModalTF || !rekapOmsetTF) return null
    return hitungIsiSetoran({ kodeToko, setoran: daftarSetoran, modal: [rekapModalStok, rekapModalCash, rekapModalTF], omsetTF: rekapOmsetTF })
  }, [rekapIsi, kodeToko, daftarSetoran])

  const riwayatGabunganHp = [
    ...daftarSetoran
      .filter((x) => x.kodeToko === kodeToko && (x.tanggal || '').startsWith(String(tahunHp)))
      .map((x) => ({ ...x, tipe: 'setoran' })),
    // Modal dari pusat (catatan lama, sebelum toko mencatat mandiri) — hanya
    // yang sudah dikonfirmasi diterima & BELUM disalin jadi catatan toko
    // (dicatatToko); tampil hanya dibaca.
    ...daftarModalPusat
      .filter((x) => x.kodeToko === kodeToko && x.statusTerima === 'Sudah Diterima' && !x.dicatatToko && (x.tanggal || '').startsWith(String(tahunHp)))
      .map((x) => ({ ...x, tipe: 'modal' })),
  ].sort((a, b) => (b.tanggal || '').localeCompare(a.tanggal || '') || (b.dicatat || b.jam || '').localeCompare(a.dicatat || a.jam || ''))

  return (
    // HP (< 768px): dua panel disusun ke bawah dan halaman bisa digulir
    // biasa; desktop tetap dua panel berdampingan setinggi layar.
    <div className="h-[calc(var(--layar)-52px)] flex flex-col overflow-hidden bg-gray-100 max-md:h-auto max-md:overflow-visible">
      {!tokoLogin && <SubjudulToko kode={kodeToko} />}
      <div className="flex-1 overflow-hidden flex gap-3 p-2 max-md:flex-col max-md:overflow-visible">

        {/* Setoran ke Pusat (desktop; di HP input lewat popup dari tombol + di bar atas) */}
        <div className="flex flex-col overflow-hidden bg-white rounded-xl shadow-sm min-h-0 shrink-0 w-[420px] max-md:hidden">
          <div className="px-3 py-2.5 border-b shrink-0 flex items-center justify-between gap-2">
            <p className="font-semibold text-sm">Input Setoran/Modal</p>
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
                <label className="text-xs text-gray-500 mb-1 block">PIC</label>
                <select value={formSetoran.karyawan}
                  onChange={(e) => setFormSetoran((f) => ({ ...f, karyawan: e.target.value }))}
                  className="border rounded px-2.5 py-1.5 w-full text-sm">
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
              <div>
                <label className="text-xs text-gray-500 mb-1 block">Tanggal</label>
                <input type="date" value={formSetoran.tanggal}
                  onChange={(e) => setFormSetoran((f) => ({ ...f, tanggal: e.target.value }))}
                  className="border border-blue-200 bg-blue-50 rounded px-2.5 py-1.5 w-full text-sm font-medium text-blue-700 cursor-pointer" />
              </div>
              <div className="max-md:col-span-2">
                <label className="text-xs text-gray-500 mb-1 block">Jenis</label>
                <select value={formSetoran.jenis}
                  onChange={(e) => setFormSetoran((f) => ({ ...f, jenis: e.target.value }))}
                  className="border rounded px-2.5 py-1.5 w-full text-sm">
                  <OpsiJenis />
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
                {editingSetoranId ? 'Update' : 'Simpan'}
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
                <h2 className="font-semibold text-sm">Riwayat</h2>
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
                    const j = JENIS_SETORAN.find((x) => x.value === s.jenis)
                    const arahMasuk = arahJenis(s.jenis) === 'masuk'
                    // Status persetujuan pusat sudah tidak dipakai; hanya setoran
                    // lama yang pernah ditolak pusat yang masih ditandai.
                    const status = s.statusApproval === 'Rejected' ? 'Rejected' : ''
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
                            {status === 'Rejected' && (
                              <span className="px-1.5 py-0.5 rounded-full font-medium bg-red-100 text-red-700">Ditolak</span>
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
                            {arahMasuk ? '+' : ''}{formatRp(s.jumlah)}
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
            dikelompokkan per bulan. Satu baris per data; uang masuk dari pusat
            (Modal Susuk / Operasional dan Stok) bertanda + biru. */}
        <div className="md:hidden bg-white rounded-xl shadow-sm overflow-hidden">
          <div className="pl-3.5 pr-3 py-2.5 flex items-center justify-between gap-2">
            <p className="font-semibold text-[15px]">Riwayat</p>
            <div className="flex items-center gap-1.5 shrink-0">
              {!tokoLogin && tokoTahunIni.length > 1 && (
                <select value={kodeToko} onChange={(e) => setKodeToko(e.target.value)} aria-label="Toko"
                  className="border rounded-lg px-2 py-1 text-sm bg-white max-w-[7.5rem]">
                  {tokoTahunIni.map((t) => <option key={t.id} value={t.kode}>{t.nama}</option>)}
                </select>
              )}
              <select value={tahunHp} onChange={(e) => gantiTahunHp(Number(e.target.value))} aria-label="Tahun riwayat"
                className="border rounded-lg px-2.5 py-1 text-sm bg-white text-gray-700">
                {DAFTAR_TAHUN_HP.map((th) => <option key={th} value={th}>{th}</option>)}
              </select>
            </div>
          </div>
          {isiSetoran?.sisa > 0 && tahunHp === tahunSekarang && (
            <p data-sisa-modal className="px-3.5 pb-2.5 flex justify-between gap-3 text-[13px]">
              <span className="text-gray-500">Modal belum disetor</span><span className="font-semibold tabular-nums text-gray-900">{formatRp(isiSetoran.sisa)}</span>
            </p>
          )}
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
                    const masuk = !setoran || JENIS_MASUK_TOKO.includes(r.jenis)
                    // Status pusat sudah tidak dipakai; hanya setoran lama yang
                    // pernah ditolak pusat yang masih ditandai (tidak ikut dihitung).
                    const ditolak = setoran && r.statusApproval === 'Rejected'
                    // "dari pusat": modal lama kiriman pusat — yang sudah disalin jadi
                    // catatan toko (dariModalPusat) tetap bertanda, tapi bisa diedit.
                    const catatanStatus = ditolak ? { teks: 'ditolak', warna: 'text-red-600' }
                      : (!setoran || r.dariModalPusat) ? { teks: 'dari Massive', warna: 'text-gray-400' } : null
                    const ket = !setoran && r.keterangan && !/^import dari/i.test(r.keterangan.trim()) ? r.keterangan : ''
                    return (
                      <div key={`${r.tipe}-${r.id}`} role="listitem"
                        // Catatan toko diketuk -> popup edit (modal lama dari pusat hanya dibaca).
                        {...(setoran ? { onClick: () => bukaEditHp(r), tabIndex: 0, 'aria-label': `Edit ${labelJenis(r.jenis)} ${Number(r.tanggal.slice(8, 10))} ${g.bulan}` } : {})}
                        className={`grid grid-cols-[2rem_minmax(0,1fr)_auto] items-center gap-x-2 px-3.5 py-2.5 ${i ? 'border-t border-gray-100' : ''} ${
                          editHp?.id === r.id ? 'bg-blue-50' : ''} ${setoran ? 'cursor-pointer [-webkit-tap-highlight-color:transparent] active:bg-gray-100 transition-colors' : ''}`}>
                        <span className="text-[13px] text-gray-400 tabular-nums">{Number((r.tanggal || '').slice(8, 10)) || '-'}</span>
                        <span className="min-w-0 text-[14px] text-gray-800 truncate">
                          {labelJenis(r.jenis)}
                          {jamDicatat(r) && <span className="text-[12px] text-gray-400 tabular-nums"> · {jamDicatat(r)}</span>}
                          {catatanStatus && <span className={`text-[12px] ${catatanStatus.warna}`}> · {catatanStatus.teks}</span>}
                          {ket && <span className="block text-[12px] text-gray-400 truncate">{ket}</span>}
                          {setoran && isiSetoran?.per[r.id] && <span data-isi className="block text-[12px] text-gray-500 tabular-nums truncate">
                            Modal {isiSetoran.per[r.id].modal.toLocaleString('id-ID')} · margin {isiSetoran.per[r.id].margin.toLocaleString('id-ID')}
                          </span>}
                        </span>
                        <span className={`text-[14px] font-medium tabular-nums text-right ${ditolak ? 'text-gray-400 line-through' : masuk ? 'text-blue-600' : 'text-gray-900'}`}>
                          {masuk ? '+' : ''}{(Number(r.jumlah) || 0).toLocaleString('id-ID')}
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
          <LembarSetoranHp judul="Input Setoran/Modal" nilai={formSetoran} daftarKaryawan={daftarKaryawan}
            ubah={(perubahan) => setFormSetoran((f) => ({ ...f, ...perubahan }))}
            onTutup={() => setTambahHp(false)} onSimpan={simpanBaruHp} labelSimpan="Simpan" sibuk={simpanHp} />
        )}
        {editHp && (
          <LembarSetoranHp judul="Edit Catatan" nilai={editHp} daftarKaryawan={daftarKaryawan}
            subjudul={editHp.status === 'Rejected' ? `Ditolak${editHp.alasanReject ? `: ${editHp.alasanReject}` : ''}` : ''}
            ubah={(perubahan) => setEditHp((f) => ({ ...f, ...perubahan }))}
            onTutup={() => setEditHp(null)} onSimpan={simpanEditHp} labelSimpan="Simpan" onHapus={hapusEditHp} sibuk={simpanHp} />
        )}

        {/* Modal dari Pusat (desktop; di HP digabung ke tabel di atas) */}
        <div className="flex-1 flex flex-col overflow-hidden bg-white rounded-xl shadow-sm min-h-0 min-w-0 max-md:hidden">
          <div className="flex items-center justify-between gap-2 px-3 py-2.5 border-b shrink-0 flex-wrap">
            <p className="font-semibold text-sm">Modal dari Massive <span className="font-normal text-gray-400">(catatan lama, hanya dibaca)</span></p>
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
                Tidak ada catatan lama modal dari Massive di rentang ini.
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
                        <span className="font-medium">{labelJenis(m.jenis)}</span>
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
