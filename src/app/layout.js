'use client'

import { useState, useEffect, useLayoutEffect, useRef, useSyncExternalStore } from 'react'
import { usePathname, useRouter } from 'next/navigation'
import Link from 'next/link'
import Image from 'next/image'
import './globals.css'
import { AuthProvider, useAuth } from '@/lib/auth'
import { waktuWIB } from '@/lib/tanggal'
import PemuatVersi from './PemuatVersi'
import { BERANDA_DESKTOP, DESKTOP_NONAKTIF, bolehDiDesktop, fiturNonaktif } from '@/lib/fiturNonaktif'
import { kueriLangganan, perluDiperpanjang, susunLangganan } from '@/lib/langganan'
import { getDocs } from 'firebase/firestore'
import { TOKO_TUNGGAL, namaToko } from '@/lib/tim'

// Grup TOKO hanya penanda hak akses (lihat menuManajemen); judulnya tidak ditampilkan.
const menuOwner = [
  { label: 'Dashboard', icon: '🏠', href: '/', grup: null },
  { label: 'Toko', icon: '🏪', href: '/transaksi', grup: 'TOKO' },
  { label: 'Pendapatan', icon: '💹', href: '/pendapatan', grup: 'TOKO' },
  { label: 'Profit Massive Indonesia', icon: '📊', href: '/profit', grup: 'TOKO' },
  { label: 'Prestasi', icon: '🏆', href: '/prestasi', grup: 'TOKO' },
  { label: 'Staf', icon: '👥', href: '/staf', grup: 'TOKO' },
  { label: 'Presensi', icon: '📅', href: '/presensi', grup: 'TOKO' },
  { label: 'Penentuan Gaji', icon: '💵', href: '/penggajian', grup: 'TOKO' },
  { label: 'Pengambilan Gaji', icon: '💴', href: '/pengambilan-gaji', grup: 'TOKO' },
  { label: 'Operasional', labelHp: 'Operasional & Stok', icon: '🏢', href: '/operasional', grup: 'TOKO' },
  { label: 'Stok', labelHp: 'Operasional & Stok', icon: '📦', href: '/stok', grup: 'TOKO' },
  { label: 'Langganan', labelHp: 'Operasional & Stok', icon: '🔁', href: '/langganan', grup: 'TOKO' },
  { label: 'Arus Kas', icon: '💧', href: '/arus-kas', grup: 'TOKO' },
  { label: 'Kekayaan Massive Indonesia', icon: '⚖️', href: '/kekayaan-toko', grup: 'TOKO' },
  { label: 'Kas Terkini', icon: '💰', href: '/kas', grup: 'TOKO' },
  { label: 'Setoran & Modal', icon: '🏦', href: '/setoran', grup: 'TOKO' },
  { label: 'Kontrol TF', icon: '🔄', href: '/kontrol-tf', grup: 'OPERASIONAL' },
  { label: 'Postingan FB', icon: '📣', href: '/postingan-fb', grup: 'MARKETING' },
  { label: 'Bahan Iklan FB', icon: '🎨', href: '/bahan-iklan-fb', grup: 'MARKETING' },
  { label: 'KPI', icon: '📊', href: '/kpi', grup: 'SDM' },
  { label: 'Laporan', icon: '📈', href: '/laporan', grup: 'FINANCE' },
  { label: 'Cek Data Lawas', icon: '🗄️', href: '/cek-data-lawas', grup: 'FINANCE' },
  { label: 'Kas Pusat', icon: '🏛️', href: '/kas-pusat', grup: 'FINANCE' },
  { label: 'Aset', icon: '🖥️', href: '/aset', grup: 'FINANCE' },
  { label: 'Kontrol Setoran', icon: '💳', href: '/kontrol-setoran', grup: 'FINANCE' },
  { label: 'Kasbon & Gaji', icon: '📝', href: '/kasbon', grup: 'FINANCE' },
  { label: 'Kas Terkini', icon: '👛', href: '/pribadi/kas-terkini', grup: 'PRIBADI OWNER' },
  { label: 'Konsumsi Rumah Tangga', icon: '🍚', href: '/pribadi/konsumsi', grup: 'PRIBADI OWNER' },
  { label: 'Pemasukan Pribadi', icon: '💸', href: '/pribadi/sumber-uang', grup: 'PRIBADI OWNER' },
  { label: 'Uang Titip', icon: '🤝', href: '/pribadi/uang-titip', grup: 'PRIBADI OWNER' },
  { label: 'Opsi Kursus', icon: '📚', href: '/pribadi/kursus', grup: 'KURSUS PRIVAT' },
  { label: 'Peserta Kursus', icon: '🎓', href: '/pribadi/peserta', grup: 'KURSUS PRIVAT' },
  { label: 'Toko', icon: '🏪', href: '/master/toko', grup: 'MASTER' },
  { label: 'Karyawan', icon: '👤', href: '/master/karyawan', grup: 'MASTER' },
  { label: 'Kategori', icon: '✂️', href: '/master/kategori', grup: 'MASTER' },
  { label: 'Akun', icon: '🔑', href: '/master/users', grup: 'MASTER' },
]

// Role "manajemen": TIDAK boleh mengurus operasional harian toko (grup
// TOKO — Transaksi, Kas Opname) dan TIDAK boleh mengakses data
// master (grup MASTER). Tapi grup OPERASIONAL, SDM, & FINANCE tetap
// diberikan (menu di dalamnya sudah membatasi aksesnya sendiri-sendiri,
// misal Kas Pusat otomatis jadi tampilan "Kas Operasional" untuk role ini).
// Halaman Operasional ada di grup TOKO untuk owner, tapi manajemen tetap boleh
// membukanya — di menunya tetap tampil di grup OPERASIONAL.
const menuManajemen = menuOwner
  .map((item) => (item.href === '/operasional' ? { ...item, labelHp: undefined, grup: 'OPERASIONAL' } : item))
  .filter((item) => item.grup !== 'TOKO' && item.grup !== 'MASTER' && item.grup !== 'PRIBADI OWNER' && item.grup !== 'KURSUS PRIVAT')

// Prefix path yang harus diblokir untuk role manajemen, sebagai jaga-jaga kalau
// diakses langsung lewat URL (bukan lewat klik menu).
const pathTerlarangManajemen = [
  '/transaksi', '/pendapatan', '/profit', '/prestasi', '/staf', '/presensi', '/penggajian', '/pengambilan-gaji', '/stok', '/langganan', '/arus-kas', '/kekayaan-toko', '/kas', '/setoran', '/pribadi', '/master', '/garansi-berjalan', '/garansi-habis',
]

// Akun toko bebas mengelola semua isi tab toko, dan hanya itu (permintaan owner, 2 Jan 2027).
const pathToko = ['/transaksi', '/operasional', '/stok', '/langganan', '/kas', '/setoran', '/garansi-berjalan', '/garansi-habis', '/ruang-tunggu-warm']
const terlarangToko = (user, pathname) => user?.role === 'toko' && pathname !== '/login' && !pathToko.some((p) => pathname === p || pathname.startsWith(p + '/'))

// Tombol "+" di kanan bar atas — khusus tampilan HP: di /transaksi (Transaksi
// Baru) dan /setoran (Setoran Baru). Mengirim event ke halamannya supaya popup
// input dibuka.
const EVENT_TRANSAKSI_BARU = 'erp:transaksi-baru'
// id elemen di bawah judul bar atas HP — halaman (mis. Transaksi) bisa menaruh
// dropdown kecil di sini lewat React portal.
const SLOT_SUBJUDUL_HP = 'slot-subjudul-hp'
// Nama toko di bawah judul dipasang di sini (bukan oleh halamannya) supaya tidak hilang
// sebentar / berkedip saat pindah tab. Halaman hanya mengisi slot di atas kalau memang
// ada lebih dari satu toko untuk dipilih; nama ini otomatis mengalah.
const HALAMAN_NAMA_TOKO = ['/transaksi', '/operasional', '/stok', '/langganan', '/kas', '/setoran', '/pendapatan', '/arus-kas', '/prestasi']
// Halaman yang punya tombol "+" di bar atas HP, beserta event yang dikirim.
const TOMBOL_TAMBAH_HP = {
  '/transaksi': { event: EVENT_TRANSAKSI_BARU, label: 'Transaksi Baru' },
  '/setoran': { event: 'erp:setoran-baru', label: 'Setoran Baru' },
  '/kas': { event: 'erp:kas-opname-baru', label: 'Catat Kas' },
  '/operasional': { event: 'erp:operasional-baru', label: 'Biaya Baru' },
  '/stok': { event: 'erp:stok-baru', label: 'Belanja Stok' },
  '/langganan': { event: 'erp:langganan-baru', label: 'Langganan Baru' },
  '/staf': { event: 'erp:staf-baru', label: 'Staf Baru', hanyaOwner: true },
  '/pengambilan-gaji': { event: 'erp:ambil-gaji-baru', label: 'Ambil Gaji', hanyaOwner: true },
  '/pribadi/kas-terkini': { event: 'erp:kas-terkini-baru', label: 'Catat Kas', hanyaOwner: true },
  '/pribadi/konsumsi': { event: 'erp:konsumsi-baru', label: 'Pengeluaran Baru', hanyaOwner: true },
  '/pribadi/sumber-uang': { event: 'erp:sumber-uang-baru', label: 'Uang Masuk Baru', hanyaOwner: true },
  '/pribadi/uang-titip': { event: 'erp:uang-titip-baru', label: 'Catat Titipan', hanyaOwner: true },
  '/pribadi/kursus': { event: 'erp:kursus-baru', label: 'Kursus Baru', hanyaOwner: true },
  '/pribadi/peserta': { event: 'erp:peserta-baru', label: 'Peserta Baru', hanyaOwner: true },
}
function TombolTambahHp({ pathname }) {
  const { user } = useAuth()
  const tombol = TOMBOL_TAMBAH_HP[pathname]
  if (!tombol || (tombol.hanyaOwner && user?.role !== 'owner')) return null
  return (
    <div className="md:hidden shrink-0 ml-auto flex items-center">
      <button onClick={() => window.dispatchEvent(new Event(tombol.event))}
        aria-label={tombol.label} title={tombol.label}
        className="w-9 h-9 mr-0.5 flex items-center justify-center rounded-full bg-white text-[#2563eb] shadow-[0_1px_3px_rgba(15,23,42,0.25)] [-webkit-tap-highlight-color:transparent] transition-[scale] duration-150 ease-out active:scale-90">
        <svg viewBox="0 0 24 24" aria-hidden="true" className="w-5 h-5" fill="none" stroke="currentColor" strokeWidth="2.6" strokeLinecap="round">
          <path d="M12 5v14M5 12h14" />
        </svg>
      </button>
    </div>
  )
}

// Halaman yang tampilannya sudah disesuaikan untuk HP — di HP zoom-nya dikunci
// (lihat efek viewport di AppLayout). Tambahkan path lain di sini kalau
// halamannya sudah dibuat responsif.
// Kas Opname & Setoran ikut, supaya header, bar navigasi bawah, dan
// tulisannya sama besar dengan halaman Transaksi saat berpindah halaman.
// '/' (Dashboard) dicocokkan persis, tidak ikut halaman lain.
const HALAMAN_SIAP_HP = ['/login', '/', '/transaksi', '/pendapatan', '/profit', '/prestasi', '/staf', '/presensi', '/penggajian', '/pengambilan-gaji', '/operasional', '/stok', '/langganan', '/arus-kas', '/kekayaan-toko', '/kas', '/setoran', '/pribadi']
// Garansi Berjalan / Garansi Habis tidak ada di menu (HP & desktop): isinya
// sudah jadi tombol kategori di halaman Transaksi Service.
// Laci (menu samping) HP lebih ringkas lagi (owner): Stok, Operasional, Kas Opname,
// Setoran & Modal,
// serta Presensi, Prestasi & gaji (lewat Staf), Arus Kas & Profit (lewat
// Pendapatan) dibuka lewat bar navigasi bawah, tidak perlu ada di laci.
const MENU_DISEMBUNYIKAN_LACI_HP = ['/stok', '/langganan', '/operasional', '/kas', '/setoran', '/presensi', '/prestasi', '/penggajian', '/pengambilan-gaji', '/arus-kas', '/kekayaan-toko', '/profit']
const labelMenuHp = (m) => m.labelHp || (m.href === '/transaksi' ? 'Transaksi Service' : m.label)

const DURASI_MENU_JUDUL = 160
// Buka/tutup popup kecil di bawah judul dengan animasi masuk/keluar.
// tampil = sedang dipasang di layar; buka = keadaan animasi (masuk/keluar).
function useMenuJudul() {
  const [tampil, setTampil] = useState(false)
  const [buka, setBuka] = useState(false)
  const refTutup = useRef(0)
  const bukaMenu = () => {
    clearTimeout(refTutup.current)
    setTampil(true)
    requestAnimationFrame(() => requestAnimationFrame(() => setBuka(true)))
  }
  const tutupMenu = () => {
    setBuka(false)
    clearTimeout(refTutup.current)
    refTutup.current = setTimeout(() => setTampil(false), DURASI_MENU_JUDUL)
  }
  useEffect(() => () => clearTimeout(refTutup.current), [])
  useEffect(() => {
    if (!tampil) return
    const tombol = (e) => { if (e.key === 'Escape') tutupMenu() }
    window.addEventListener('keydown', tombol)
    return () => window.removeEventListener('keydown', tombol)
  }, [tampil])
  return { tampil, buka, bukaMenu, tutupMenu }
}
const KELAS_POPUP_JUDUL_HP = 'md:hidden fixed left-2 top-[48px] z-[71] rounded-xl bg-white shadow-[0_10px_30px_rgba(15,23,42,0.22),0_2px_6px_rgba(15,23,42,0.12)] origin-top-left transition-[opacity,scale,translate] ease-out'

// HP: judul halaman di bar atas — tulisan biasa (pindah halaman lewat bar
// bawah atau laci ☰).
function JudulHalamanHp({ aktif }) {
  return (
    <div className="min-w-0 py-0.5 text-white font-bold text-[15px] leading-5 tracking-tight truncate">
      {aktif ? labelMenuHp(aktif) : 'MASSIVE'}
    </div>
  )
}
// HP (akun toko): judul bar atas = nama toko. Diketuk -> popup identitas
// toko (kode, alamat, WA) + tombol Keluar. Data toko dimuat saat
// popup pertama kali dibuka.
const formatWaHp = (wa) => {
  const d = String(wa || '').replace(/\D/g, '')
  return d.startsWith('62') ? `0${d.slice(2)}` : d
}
// Ikon bulat toko di bar atas & popup identitas (HP): logo toko kalau ada,
// selain itu huruf depan nama toko.
const IKON_TOKO_HP = { QT: '/logo-qt-ikon.png' }
function IkonTokoHp({ kodeToko, nama, besar = false }) {
  const src = IKON_TOKO_HP[kodeToko]
  return (
    <span aria-hidden="true" className={`shrink-0 rounded-full bg-white flex items-center justify-center ${besar
      ? 'w-10 h-10 ring-1 ring-blue-100' : 'w-[34px] h-[34px] shadow-[0_1px_3px_rgba(15,23,42,0.25)]'}`}>
      {src
        ? <span className={`${besar ? 'w-[30px] h-[30px]' : 'w-[26px] h-[26px]'} bg-contain bg-center bg-no-repeat`} style={{ backgroundImage: `url(${src})` }} />
        : <span className={`${besar ? 'text-[17px]' : 'text-[15px]'} font-bold text-[#2563eb]`}>{(nama || 'M').trim().charAt(0).toUpperCase()}</span>}
    </span>
  )
}
// Tombol judul (akun toko): ikon + nama toko + tanggal hari ini (WIB).
const KELAS_JUDUL_TOKO_HP = 'min-w-0 max-w-full -ml-1.5 pl-1.5 pr-3 py-1 rounded-full flex items-center gap-2.5 text-left text-white [-webkit-tap-highlight-color:transparent] transition-[scale,background-color] duration-200 ease-out active:scale-[0.97] active:bg-white/20'
function JudulTokoHp({ user, onLogout }) {
  const { tampil, buka, bukaMenu, tutupMenu } = useMenuJudul()
  const [toko, setToko] = useState(null) // null = belum dimuat
  const refMuat = useRef(false)
  const muatToko = async () => {
    if (refMuat.current || !user.kodeToko) return
    refMuat.current = true
    try {
      const [{ db }, fs] = await Promise.all([import('@/lib/firebase'), import('firebase/firestore')])
      const snap = await fs.getDocs(fs.query(fs.collection(db, 'toko'), fs.where('kode', '==', user.kodeToko)))
      setToko(snap.empty ? {} : snap.docs[0].data())
    } catch {
      refMuat.current = false
      setToko({})
    }
  }
  const nama = toko?.nama || user.nama || 'MASSIVE'
  return (
    <>
      <button type="button" onClick={() => { if (tampil && buka) tutupMenu(); else { bukaMenu(); muatToko() } }}
        aria-haspopup="dialog" aria-expanded={buka} aria-label="Identitas toko"
        className={`${KELAS_JUDUL_TOKO_HP} ${buka ? 'bg-white/[0.14]' : 'bg-white/0'}`}>
        <IkonTokoHp kodeToko={user.kodeToko} nama={user.nama} />
        <span className="min-w-0 flex flex-col">
          <span data-nama-toko className="truncate text-[16px] font-bold tracking-tight leading-[1.2]">{user.nama || 'MASSIVE'}</span>
          <span className="truncate text-[11.5px] font-medium text-white/75 leading-[1.25]">{waktuWIB(new Date(), { weekday: 'long', day: 'numeric', month: 'long' })}</span>
        </span>
      </button>
      {tampil && (
        <>
          <div className="md:hidden fixed inset-0 z-[70]" aria-hidden="true" onClick={tutupMenu} />
          <div role="dialog" aria-label="Identitas toko" style={{ transitionDuration: `${DURASI_MENU_JUDUL}ms` }}
            className={`${KELAS_POPUP_JUDUL_HP} w-[min(20rem,calc(100vw-1rem))] p-4 ${
              buka ? 'opacity-100 scale-100 translate-y-0' : 'opacity-0 scale-95 -translate-y-1'}`}>
            <div className="flex items-start gap-3">
              <IkonTokoHp kodeToko={user.kodeToko} nama={nama} besar />
              <div className="min-w-0">
                <div className="text-[16px] font-bold text-gray-900 leading-snug">{nama}</div>
                <div className="text-[12px] text-gray-500">Kode toko · {user.kodeToko || '-'}</div>
              </div>
            </div>
            <dl className="mt-3 flex flex-col gap-2 text-[13px]">
              <div className="flex gap-2">
                <dt aria-label="Alamat" className="shrink-0">📍</dt>
                <dd className="text-gray-700 leading-snug">{toko === null ? <span className="text-gray-400">Memuat…</span> : (toko.alamat || '-')}</dd>
              </div>
              <div className="flex gap-2">
                <dt aria-label="WhatsApp" className="shrink-0">💬</dt>
                <dd className="text-gray-700">{toko === null ? <span className="text-gray-400">Memuat…</span> : (formatWaHp(toko.wa || toko.noWa) || '-')}</dd>
              </div>
            </dl>
            <button type="button" onClick={() => { tutupMenu(); onLogout() }}
              className="mt-4 w-full h-10 rounded-lg border border-red-200 bg-red-50 text-red-600 text-[14px] font-semibold active:bg-red-100">
              Keluar
            </button>
          </div>
        </>
      )}
    </>
  )
}

// HP: bar navigasi bawah untuk pindah antar halaman dalam satu bagian (toko:
// Transaksi, O&S, Kas Terkini, Setoran; staf & keuangan: lihat NAV_STAF, NAV_KEUANGAN) sekali ketuk. Hanya tampil
// selama sedang di salah satu halaman itu — di Dashboard dan menu lain
// (owner) bar ini tidak muncul; pindah bagian lewat menu ☰.
// Disembunyikan saat sedang mengetik (keyboard terbuka) supaya tidak ikut naik
// menutupi isian. Tingginya dibagikan lewat CSS var --tinggi-bawah supaya
// elemen yang menempel di bawah (kartu Transaksi, dsb.) bergeser ke atasnya.
const diHalaman = (n, pathname) => [n.href, ...(n.juga || [])].some((h) => (pathname === h || pathname.startsWith(h + '/')))
const NAV_TOKO = [
  { href: '/transaksi', label: 'Transaksi', ikon: 'M9 4h6a1 1 0 011 1v1H8V5a1 1 0 011-1zM8 6H6a1 1 0 00-1 1v13a1 1 0 001 1h12a1 1 0 001-1V7a1 1 0 00-1-1h-2M9 12h6M9 16h4' },
  // Operasional & Stok satu tombol; pindahnya lewat PilihOS di atas halamannya.
  { href: '/operasional', juga: ['/stok', '/langganan'], label: 'O&S', ikon: 'M12 3l8 4.5v9L12 21l-8-4.5v-9L12 3zM4 7.5l8 4.5 8-4.5M12 12v9' },
  { href: '/kas', label: 'Kas Terkini', ikon: 'M3 7h18v12H3zM3 11h18M7 15h3M17 7V5H5v2' },
  { href: '/setoran', label: 'Setoran & Modal', labelBar: 'Setoran', ikon: 'M4 10h16M5 10V18M9.5 10V18M14.5 10V18M19 10V18M3 21h18M12 3l9 5H3z' },
]
// Bagian Staf (owner): urut dari orangnya, kehadiran, hasil kerja, lalu gajinya.
const NAV_STAF = [
  { href: '/staf', label: 'Staf', ikon: 'M9 11a3.5 3.5 0 100-7 3.5 3.5 0 000 7zM2.5 20c0-3.5 2.9-6 6.5-6s6.5 2.5 6.5 6M16 4.3a3.5 3.5 0 010 6.4M18.5 14.6c1.9.9 3 2.8 3 5.4' },
  { href: '/presensi', label: 'Presensi', ikon: 'M5 5h14a1 1 0 011 1v13a1 1 0 01-1 1H5a1 1 0 01-1-1V6a1 1 0 011-1zM4 10h16M8 3v4M16 3v4M9 15l2 2 4-4' },
  { href: '/prestasi', label: 'Prestasi', ikon: 'M7 4h10v5a5 5 0 01-10 0zM7 6H4v1a3 3 0 003 3M17 6h3v1a3 3 0 01-3 3M12 14v4M8 20h8M10 18h4' },
  { href: '/penggajian', label: 'Penentuan Gaji', labelBar: 'Penentuan', ikon: 'M6 3h12a1 1 0 011 1v16a1 1 0 01-1 1H6a1 1 0 01-1-1V4a1 1 0 011-1zM8 7h8M8.5 12h.01M12 12h.01M15.5 12h.01M8.5 16.5h.01M12 16.5h.01M15.5 16.5h.01' },
  { href: '/pengambilan-gaji', label: 'Pengambilan Gaji', labelBar: 'Gajian', ikon: 'M3 6h18v12H3zM12 14.5a2.5 2.5 0 100-5 2.5 2.5 0 000 5zM6.5 12h.01M17.5 12h.01' },
]
// Bagian keuangan toko (owner).
const NAV_KEUANGAN = [
  { href: '/pendapatan', label: 'Pendapatan', ikon: 'M4 20h16M6 20v-6h3v6M11 20V9h3v11M16 20V4h3v16' },
  { href: '/arus-kas', label: 'Arus Kas', ikon: 'M4 8h15M15 4l4 4-4 4M20 16H5M9 12l-4 4 4 4' },
  { href: '/profit', label: 'Profit Massive Indonesia', labelBar: 'Profit', ikon: 'M3 17l6-6 4 4 8-9M15 6h6v6' },
  { href: '/kekayaan-toko', label: 'Kekayaan Massive Indonesia', labelBar: 'Kekayaan', ikon: 'M12 4v16M8 20h8M5 7h14M5 7l-3 6h6L5 7zM19 7l-3 6h6l-3-6z' },
]
// Tombol untuk bagian yang sedang dibuka; kosong = halaman ini tanpa tombol.
const navBagian = (menu, pathname) => {
  const bagian = [NAV_TOKO, NAV_STAF, NAV_KEUANGAN].find((b) => b.some((n) => diHalaman(n, pathname))) || []
  return bagian.filter((n) => menu.some((m) => m.href === n.href))
}
const TINGGI_NAV_BAWAH = 'calc(56px + env(safe-area-inset-bottom, 0px))'
function NavBawahHp({ menu, pathname }) {
  const item = navBagian(menu, pathname)
  const [mengetik, setMengetik] = useState(false)
  useEffect(() => {
    const isian = (el) => el && (el.isContentEditable || el.tagName === 'TEXTAREA'
      || (el.tagName === 'INPUT' && !['checkbox', 'radio', 'button', 'submit', 'reset', 'range', 'color', 'file'].includes(el.type)))
    let t = 0
    const masuk = (e) => { if (isian(e.target)) { clearTimeout(t); setMengetik(true) } }
    // Jeda singkat supaya tidak berkedip saat pindah dari satu isian ke isian lain.
    const keluar = () => { clearTimeout(t); t = setTimeout(() => setMengetik(isian(document.activeElement)), 120) }
    document.addEventListener('focusin', masuk)
    document.addEventListener('focusout', keluar)
    return () => { clearTimeout(t); document.removeEventListener('focusin', masuk); document.removeEventListener('focusout', keluar) }
  }, [])
  const tampil = item.length > 1 && !mengetik
  useEffect(() => {
    const akar = document.documentElement
    akar.style.setProperty('--tinggi-bawah', tampil ? TINGGI_NAV_BAWAH : '0px')
    return () => akar.style.removeProperty('--tinggi-bawah')
  }, [tampil])
  if (!tampil) return null
  return (
    <nav aria-label="Navigasi utama"
      className="md:hidden fixed inset-x-0 bottom-0 z-40 flex bg-white border-t border-gray-200 shadow-[0_-1px_6px_rgba(15,23,42,0.06)] pb-[env(safe-area-inset-bottom)]">
      {item.map((n) => {
        const aktif = diHalaman(n, pathname)
        return (
          <Link key={n.href} href={n.href} aria-current={aktif ? 'page' : undefined}
            className="group flex-1 min-w-0 h-14 flex flex-col items-center justify-center gap-0.5 [-webkit-tap-highlight-color:transparent]">
            <span className={`flex items-center justify-center w-14 h-7 rounded-full transition-[background-color,scale] duration-200 ease-out group-active:scale-90 ${
              aktif ? 'bg-blue-100 text-blue-700' : 'text-gray-500'}`}>
              <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round"
                className="w-[22px] h-[22px]" aria-hidden="true"><path d={n.ikon} /></svg>
            </span>
            <span className={`max-w-full truncate text-[11px] leading-tight ${item.length > 4 ? 'tracking-tight' : 'px-1'} ${aktif ? 'font-semibold text-blue-700' : 'text-gray-500'}`}>{n.labelBar || n.label}</span>
          </Link>
        )
      })}
    </nav>
  )
}

// Desktop: tiga tombol yang sama dengan bar bawah HP, disusun mendatar di atas
// halaman (ikon + tulisan sebaris). gelap = dipasang di bar biru akun toko.
function TombolBagianDesktop({ menu, pathname, gelap = false }) {
  return navBagian(menu, pathname).map((n) => {
    const aktif = diHalaman(n, pathname)
    const warna = gelap
      ? (aktif ? 'bg-white text-blue-700 font-semibold' : 'text-white/85 font-medium hover:bg-white/15')
      : (aktif ? 'bg-blue-100 text-blue-700 font-semibold' : 'text-gray-500 font-medium hover:bg-gray-100 hover:text-gray-700')
    return (
      <Link key={n.href} href={n.href} aria-current={aktif ? 'page' : undefined}
        className={`shrink-0 h-9 px-3.5 flex items-center gap-2 rounded-full whitespace-nowrap text-[13px] transition-colors ${warna}`}>
        <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round"
          className="w-[18px] h-[18px]" aria-hidden="true"><path d={n.ikon} /></svg>
        {n.label}
      </Link>
    )
  })
}
// Desktop owner: bar putih 52px di atas ketiga halaman itu (sama tinggi dengan
// bar akun toko, jadi posisi menempel di bawahnya sama untuk semua akun).
function BarBagianDesktop({ menu, pathname }) {
  const bagian = navBagian(menu, pathname)
  if (bagian.length < 2 || !bagian.some((n) => n.href === pathname || n.juga?.includes(pathname))) return null
  return (
    <nav aria-label="Bagian halaman" className="hidden md:flex sticky top-0 z-30 h-[52px] items-center gap-1 px-5 bg-white border-b border-gray-200">
      <TombolBagianDesktop menu={menu} pathname={pathname} />
    </nav>
  )
}

// Tombol O&S berisi tiga halaman.
const HALAMAN_OS = [['/operasional', 'Operasional'], ['/stok', 'Stok'], ['/langganan', 'Langganan']]
function PilihOS({ menu, pathname }) {
  const { user } = useAuth()
  const diSini = HALAMAN_OS.some(([h]) => h === pathname) && ['owner', 'toko'].includes(user?.role)
  const tokoSendiri = user?.role === 'toko' ? user.kodeToko : ''
  const [perlu, setPerlu] = useState(0) // langganan yang hampir / sudah habis
  useEffect(() => {
    if (!diSini) return
    let batal = false
    getDocs(kueriLangganan()).then((s) => { if (!batal) setPerlu(susunLangganan(s.docs.map((d) => d.data()).filter((b) => !tokoSendiri || b.kodeToko === tokoSendiri)).filter(perluDiperpanjang).length) }).catch(() => {})
    return () => { batal = true }
  }, [diSini, tokoSendiri])
  if (!HALAMAN_OS.some(([h]) => h === pathname) || !HALAMAN_OS.every(([h]) => menu.some((m) => m.href === h))) return null
  return (
    <nav aria-label="Operasional dan Stok" className="px-3 pt-3 md:pt-5">
      <div className="flex p-1 rounded-xl bg-gray-200/70 md:max-w-xs md:mx-auto">
        {HALAMAN_OS.map(([h, label]) => (
          <Link key={h} href={h} replace aria-current={h === pathname ? 'page' : undefined}
            className={`flex-1 h-9 flex items-center justify-center rounded-lg text-sm [-webkit-tap-highlight-color:transparent] ${h === pathname ? 'bg-white font-semibold text-blue-700 shadow-sm' : 'text-gray-500'}`}>{label}{h === '/langganan' && perlu > 0 && <span aria-label={`${perlu} perlu diperpanjang`} className="ml-1.5 min-w-5 h-5 px-1 grid place-items-center rounded-full bg-amber-500 text-[11px] font-semibold text-white">{perlu}</span>}</Link>
        ))}
      </div>
    </nav>
  )
}

const LEBAR_LAYOUT_HP = 360

// Menu akun toko (bar atas desktop, laci & judul HP, bar navigasi bawah HP).
const MENU_TOKO = [
  { label: 'Transaksi', labelHp: 'Transaksi Service', href: '/transaksi' },
  { label: 'Stok', href: '/stok' },
  { label: 'Langganan', href: '/langganan' },
  { label: 'Operasional', href: '/operasional' },
  { label: 'Kas Terkini', href: '/kas' },
  { label: 'Setoran & Modal', href: '/setoran' },
]

function NavbarToko({ user, onLogout, pathname }) {
  // Tampilan HP (< 768px): bar atas berisi nama toko (diketuk -> identitas
  // toko + Keluar) dan tombol +; pindah halaman lewat bar navigasi bawah.
  // Di desktop tampilan tetap sama seperti sebelumnya.
  return (
    <div className="px-2.5 md:px-6 bg-[#2563eb] shadow-[0_1px_4px_rgba(15,23,42,0.18)]" style={{
      position: 'fixed', top: 0, left: 0, right: 0, zIndex: 50,
      height: '52px',
      display: 'flex', alignItems: 'center',
      gap: '8px',
    }}>
      <span className="hidden md:inline" style={{ color: 'white', fontWeight: 'bold', fontSize: '14px', marginRight: '8px' }}>MASSIVE</span>
      <span className="hidden md:inline shrink-0 md:mr-4" style={{ color: 'rgba(255,255,255,0.75)', fontSize: '12px' }}>{user.kodeToko}</span>

      {/* Desktop: deretan menu seperti biasa */}
      <nav className="hidden md:flex flex-1 min-w-0 items-center gap-2">
        <TombolBagianDesktop menu={MENU_TOKO} pathname={pathname} gelap />
      </nav>
      <div className="hidden md:flex shrink-0 items-center gap-3">
        <span style={{ color: 'rgba(255,255,255,0.85)', fontSize: '12px' }}>{user.nama}</span>
        <button onClick={onLogout} style={{
          background: 'none', border: '1px solid rgba(255,255,255,0.5)',
          borderRadius: '6px', color: 'white',
          padding: '4px 10px', fontSize: '12px', cursor: 'pointer',
        }}>Keluar</button>
      </div>

      {/* HP: nama toko + tombol + */}
      <div className="md:hidden flex-1 min-w-0 flex items-center gap-2">
        <div className="flex-1 min-w-0 pl-1.5 flex flex-col items-start justify-center leading-tight">
          {/* Judul = ikon + nama toko + tanggal (pindah halaman lewat bar navigasi bawah). */}
          <JudulTokoHp user={user} onLogout={onLogout} />
          {/* Tempat halaman menaruh dropdown kecil di bawah judul (lihat SLOT_SUBJUDUL_HP) */}
          <div id={SLOT_SUBJUDUL_HP} className="empty:hidden" />
        </div>
        <TombolTambahHp pathname={pathname} />
      </div>

    </div>
  )
}

function SidebarOwner({ user, onLogout, pathname, menu, expanded, setExpanded }) {
  let grupSebelumnya = null

  return (
    <div
      style={{
        position: 'fixed', top: 0, left: 0, height: 'var(--layar)', zIndex: 50,
        width: expanded ? '220px' : '56px',
        background: '#0f172a', transition: 'width 0.2s ease',
        overflowX: 'hidden', overflowY: 'auto',
        display: 'flex', flexDirection: 'column',
        borderRight: '1px solid #1e293b',
      }}>
      <div style={{
        padding: expanded ? '16px 14px' : '16px 0',
        borderBottom: '1px solid #1e293b',
        display: 'flex', alignItems: 'center',
        justifyContent: expanded ? 'space-between' : 'center',
        minHeight: '60px', gap: '8px',
      }}>
        <div style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
          <span style={{ fontSize: '20px' }}>⚡</span>
          {expanded && (
            <div>
              <p style={{ color: 'white', fontWeight: 'bold', fontSize: '13px', whiteSpace: 'nowrap' }}>MASSIVE INDONESIA</p>
              <p style={{ color: '#64748b', fontSize: '11px', whiteSpace: 'nowrap' }}>{user?.nama}</p>
            </div>
          )}
        </div>
        {expanded && (
          <button onClick={() => setExpanded(false)} title="Tutup sidebar" style={{
            background: 'none', border: 'none', color: '#64748b', cursor: 'pointer',
            fontSize: '16px', padding: '4px', lineHeight: 1,
          }}>
            ‹
          </button>
        )}
      </div>
      {!expanded && (
        <button onClick={() => setExpanded(true)} title="Buka sidebar" style={{
          background: 'none', border: 'none', color: '#64748b', cursor: 'pointer',
          fontSize: '16px', padding: '8px 0', borderBottom: '1px solid #1e293b',
          width: '100%', textAlign: 'center',
        }}>
          ›
        </button>
      )}

      <nav style={{ flex: 1, padding: '8px 4px' }}>
        {menu.map((item) => {
          const tampilGrup = item.grup && item.grup !== 'TOKO' && item.grup !== grupSebelumnya
          if (item.grup) grupSebelumnya = item.grup
          const aktif = pathname === item.href
          return (
            <div key={item.href}>
              {tampilGrup && expanded && (
                <p style={{
                  padding: '10px 12px 3px', fontSize: '9px', fontWeight: '700',
                  color: '#475569', letterSpacing: '0.1em', textTransform: 'uppercase', whiteSpace: 'nowrap',
                }}>{item.grup}</p>
              )}
              {tampilGrup && !expanded && <div style={{ height: '8px' }} />}
              <Link href={item.href} title={!expanded ? item.label : ''} style={{
                display: 'flex', alignItems: 'center', gap: '10px',
                padding: expanded ? '7px 12px' : '7px 0',
                justifyContent: expanded ? 'flex-start' : 'center',
                borderRadius: '6px', marginBottom: '1px',
                textDecoration: 'none',
                background: aktif ? '#1e40af' : 'transparent',
                color: aktif ? 'white' : '#94a3b8',
                fontSize: '13px', whiteSpace: 'nowrap',
              }}>
                <span style={{ fontSize: '16px', flexShrink: 0 }}>{item.icon}</span>
                {expanded && <span>{item.label}</span>}
              </Link>
            </div>
          )
        })}
      </nav>

      <div style={{ padding: '8px 4px', borderTop: '1px solid #1e293b' }}>
        <button onClick={onLogout} title={!expanded ? 'Keluar' : ''} style={{
          display: 'flex', alignItems: 'center', gap: '10px',
          padding: expanded ? '7px 12px' : '7px 0',
          justifyContent: expanded ? 'flex-start' : 'center',
          width: '100%', borderRadius: '6px',
          background: 'none', border: 'none',
          color: '#ef4444', fontSize: '13px', cursor: 'pointer', whiteSpace: 'nowrap',
        }}>
          <span style={{ fontSize: '16px' }}>🚪</span>
          {expanded && <span>Keluar</span>}
        </button>
      </div>
    </div>
  )
}

function PesanNonaktif() {
  return (
    <div className="px-6 pt-24 text-center">
      <h1 className="text-base font-semibold text-gray-900">Fitur ini sementara dimatikan</h1>
      <p className="mt-1.5 text-sm text-gray-500">Akan dinyalakan lagi setelah diperbaiki. Datanya tetap aman.</p>
    </div>
  )
}

// Layar yang sisi pendeknya >= 600px = laptop / komputer / tablet (batas yang sama
// dengan pengatur viewport di AppLayout), jadi jendela yang dikecilkan tetap kena.
const tanpaLangganan = () => () => {}
const layarBesar = () => Math.min(window.screen.width, window.screen.height) >= 600
function PesanBukaDiHp({ bolehIklan, onLogout }) {
  return (
    <div className="min-h-screen px-6 grid place-items-center text-center bg-slate-100">
      <div className="max-w-sm">
        <h1 className="text-xl font-semibold text-gray-900">Buka lewat HP</h1>
        <p className="mt-2 text-[15px] leading-relaxed text-gray-600">Di laptop / komputer, halaman ini sementara dimatikan supaya pencatatan tidak salah. Buka erp.massiveindonesia.com di HP Android. Datanya tetap aman.</p>
        {bolehIklan && <Link href={BERANDA_DESKTOP} className="mt-5 mr-2 h-10 px-5 rounded-lg bg-blue-600 text-sm font-medium text-white inline-flex items-center align-middle">Buka halaman iklan</Link>}
        {onLogout && <button type="button" onClick={onLogout} className="mt-5 h-10 px-5 rounded-lg bg-white border border-gray-300 text-sm text-gray-700 align-middle">Keluar dari akun ini</button>}
      </div>
    </div>
  )
}

function AppLayout({ children }) {
  const { user, loading, logout } = useAuth()
  const pathname = usePathname()
  const router = useRouter()
  // Default tampil terbuka (bukan lagi hover-to-expand) — cuma menutup kalau
  // tombol toggle-nya diklik secara sengaja.
  const [sidebarExpanded, setSidebarExpanded] = useState(true)
  // Menu laci khusus tampilan HP (owner/manajemen) — tertutup sendiri begitu
  // salah satu menu diketuk (lihat onClick di pembungkus laci di bawah).
  const [menuHpTerbuka, setMenuHpTerbuka] = useState(false)
  const diDesktop = useSyncExternalStore(tanpaLangganan, layarBesar, () => false) && DESKTOP_NONAKTIF

  // Kunci zoom di HP untuk halaman yang sudah disesuaikan untuk HP: layar
  // selalu dianggap selebar LEBAR_LAYOUT_HP px lalu diperbesar memenuhi
  // lebar HP, dan cubit-zoom dimatikan. Hasilnya di HP mana pun tulisan
  // tampil sama besar (±3–4 kartu transaksi per layar). Halaman lain yang
  // belum disesuaikan tetap normal (bisa di-zoom). Desktop/tablet tidak
  // terpengaruh.
  // Next.js memasang ulang viewport bawaan (width=device-width) setiap pindah
  // halaman; kalau baru dikoreksi di useEffect, sempat tergambar satu frame
  // dengan lebar asli HP -> header terlihat mengecil lalu membesar. Jadi
  // setiap perubahan pada <meta viewport> langsung dikoreksi lewat
  // MutationObserver (jalan sebelum layar digambar ulang).
  const refIsiViewport = useRef(null)
  const terapkanViewport = () => {
    const isi = refIsiViewport.current
    if (!isi) return
    document.querySelectorAll('meta[name="viewport"]').forEach((m) => {
      if (m.getAttribute('content') !== isi) m.setAttribute('content', isi)
    })
  }
  useEffect(() => {
    const pengamat = new MutationObserver(terapkanViewport)
    pengamat.observe(document.head, { childList: true, subtree: true, attributes: true, attributeFilter: ['content'] })
    return () => pengamat.disconnect()
  }, [])
  useLayoutEffect(() => {
    const atur = () => {
      const hp = Math.min(window.screen.width, window.screen.height) < 600
      const potret = window.matchMedia('(orientation: portrait)').matches
      const halamanSiapHp = HALAMAN_SIAP_HP.some((p) => pathname === p || pathname.startsWith(p + '/'))
      refIsiViewport.current = hp && potret && halamanSiapHp
        ? `width=${LEBAR_LAYOUT_HP}, user-scalable=no`
        : 'width=device-width, initial-scale=1'
      terapkanViewport()
    }
    atur()
    const mqPotret = window.matchMedia('(orientation: portrait)')
    mqPotret.addEventListener('change', atur)
    return () => mqPotret.removeEventListener('change', atur)
  }, [pathname])

  useEffect(() => {
    if (!loading && !user && pathname !== '/login') {
      router.push('/login')
    }
  }, [user, loading, pathname])

  // Guard: role manajemen tidak boleh membuka halaman operasional toko atau
  // master data walau diakses langsung lewat URL.
  useEffect(() => {
    if (!user || user.role !== 'manajemen') return
    const diblokir = pathTerlarangManajemen.some(
      (p) => pathname === p || pathname.startsWith(p + '/')
    )
    if (diblokir) router.replace('/operasional')
  }, [user, pathname])

  useEffect(() => { if (terlarangToko(user, pathname)) router.replace('/transaksi') }, [user, pathname, router])

  // Komputer: hanya masuk (login) & halaman iklan (lihat lib/fiturNonaktif.js).
  const bolehIklan = ['owner', 'manajemen'].includes(user?.role)
  const alihDesktop = !diDesktop || loading ? '' : !user ? (pathname === '/login' ? '' : '/login')
    : bolehIklan && ['/', '/login'].includes(pathname) ? BERANDA_DESKTOP : ''
  useEffect(() => { if (alihDesktop) router.replace(alihDesktop) }, [alihDesktop, router])

  const handleLogout = () => {
    setMenuHpTerbuka(false)
    logout()
    router.push('/login')
  }

  if (loading) {
    return (
      <>
        <LayarPembuka />
        <div className="hidden md:flex" style={{
          minHeight: 'var(--layar)',
          alignItems: 'center', justifyContent: 'center',
          background: '#0f172a', color: 'white', fontSize: '14px',
        }}>
          Memuat...
        </div>
      </>
    )
  }

  if (alihDesktop) return null
  if (diDesktop && user && !(bolehIklan && bolehDiDesktop(pathname))) return <PesanBukaDiHp bolehIklan={bolehIklan} onLogout={handleLogout} />

  if (!user || pathname === '/login') {
    return <>{children}</>
  }

  if (user.role === 'toko') {
    return (
      // Bar menu atas setinggi 52px (HP & desktop). Variabel --tinggi-atas
      // (bawaan 52px) juga dipakai bagian atas halaman Transaksi yang sticky.
      <div style={{ minHeight: 'var(--layar)', background: '#f1f5f9' }}>
        <NavbarToko user={user} onLogout={handleLogout} pathname={pathname} />
        <main className="pt-[var(--tinggi-atas,52px)] max-md:pb-[var(--tinggi-bawah,0px)]"><PilihOS menu={MENU_TOKO} pathname={pathname} />{terlarangToko(user, pathname) ? null : fiturNonaktif(pathname) ? <PesanNonaktif /> : children}</main>
        <NavBawahHp menu={MENU_TOKO} pathname={pathname} />
      </div>
    )
  }

  // Fitur yang sementara dimatikan tidak tampil di menu (lihat lib/fiturNonaktif.js).
  const menuUntukRole = (user.role === 'manajemen' ? menuManajemen : menuOwner).filter((m) => !fiturNonaktif(m.href) && (!diDesktop || bolehDiDesktop(m.href)))
  // Judul halaman untuk top bar HP — /transaksi/xxx tetap dianggap "Transaksi".
  const menuAktif = menuUntukRole.find((m) => m.href !== '/' && (pathname === m.href || pathname.startsWith(m.href + '/')))
    || menuUntukRole.find((m) => m.href === pathname)

  return (
    <div style={{ display: 'flex', minHeight: 'var(--layar)', background: '#f1f5f9' }}>
      {/* Desktop (>= 768px): sidebar seperti biasa. */}
      <div className="hidden md:block">
        <SidebarOwner user={user} onLogout={handleLogout} pathname={pathname} menu={menuUntukRole}
          expanded={sidebarExpanded} setExpanded={setSidebarExpanded} />
      </div>

      {/* HP (< 768px): top bar + menu laci (drawer) yang dibuka lewat tombol ☰. */}
      <div className="md:hidden fixed top-0 inset-x-0 z-50 h-[52px] flex items-center gap-2 px-2"
        style={{ backgroundColor: '#2563eb', boxShadow: '0 1px 4px rgba(15,23,42,0.18)' }}>
        <button onClick={() => setMenuHpTerbuka(true)} aria-label="Buka menu"
          className="w-10 h-10 flex items-center justify-center rounded-lg text-xl text-white active:bg-white/20">
          ☰
        </button>
        <div className="min-w-0 flex flex-col justify-center leading-tight">
          <JudulHalamanHp aktif={menuAktif} />
          <div id={SLOT_SUBJUDUL_HP} className="peer relative -mt-[3px] leading-[14px] empty:hidden" />
          {TOKO_TUNGGAL && HALAMAN_NAMA_TOKO.includes(pathname) && <span data-nama-toko className="subjudul-hp -mt-[3px] text-blue-100 peer-[:not(:empty)]:hidden!">{namaToko(TOKO_TUNGGAL)}</span>}
        </div>
        <TombolTambahHp pathname={pathname} />
      </div>
      {menuHpTerbuka && (
        <div className="md:hidden fixed inset-0 z-[60]"
          onClick={(e) => { if (e.target.closest('a')) setMenuHpTerbuka(false) }}>
          <div className="absolute inset-0 bg-black/50" onClick={() => setMenuHpTerbuka(false)} />
          <SidebarOwner user={user} onLogout={handleLogout} pathname={pathname}
            menu={menuUntukRole.filter((item) => user.role !== 'owner' || !MENU_DISEMBUNYIKAN_LACI_HP.includes(item.href))}
            expanded={true} setExpanded={(buka) => { if (!buka) setMenuHpTerbuka(false) }} />
        </div>
      )}

      {/* min-w-0 (khusus HP) supaya isi halaman tidak melebar keluar layar. */}
      <main className={`pt-[52px] md:pt-0 max-md:pb-[var(--tinggi-bawah,0px)] min-w-0 md:min-w-[auto] ${sidebarExpanded ? 'md:ml-[220px]' : 'md:ml-14'}`}
        style={{ flex: 1, minHeight: 'var(--layar)', transition: 'margin-left 0.2s ease' }}>
        <BarBagianDesktop menu={menuUntukRole} pathname={pathname} />
        <PilihOS menu={menuUntukRole} pathname={pathname} />
        {fiturNonaktif(pathname) ? <PesanNonaktif /> : children}
      </main>
      <NavBawahHp menu={menuUntukRole} pathname={pathname} />
    </div>
  )
}

// Layar pembuka HP: latar terang & logo di tengah, sama dengan layar pembuka
// bawaan HP (background_color + ikon di manifest.js) supaya tidak berkedip gelap.
function LayarPembuka() {
  return (
    <div role="status" aria-label="Memuat" className="md:hidden fixed inset-0 bg-[#f5f9ff]">
      <Image src="/icons/logo-pembuka.png" alt="Massive Service Indonesia" width={600} height={251} priority unoptimized
        className="absolute left-1/2 top-1/2 -translate-x-1/2 -translate-y-1/2 w-[51vw] h-auto" />
      <div aria-hidden="true" className="absolute left-1/2 top-[calc(50%+19vw)] -translate-x-1/2 flex gap-2">
        {[0, 1, 2].map((i) => (
          <span key={i} className="w-2 h-2 rounded-full bg-[#2563eb] titik-pembuka" style={{ animationDelay: `${i * 0.16}s` }} />
        ))}
      </div>
    </div>
  )
}

export default function RootLayout({ children }) {
  return (
    <html lang="id">
      <head>
        {/* Supaya bisa dipasang di layar utama HP (lihat juga app/manifest.js). */}
        <meta name="theme-color" content="#2563eb" />
        <meta name="mobile-web-app-capable" content="yes" />
        <meta name="apple-mobile-web-app-capable" content="yes" />
        <meta name="apple-mobile-web-app-status-bar-style" content="black" />
        <meta name="apple-mobile-web-app-title" content="ERP Massive" />
      </head>
      <body>
        <AuthProvider>
          <AppLayout>
            {children}
          </AppLayout>
          {/* HP dimiringkan memakai tampilan desktop: ditutup, isiannya tidak hilang. */}
          {DESKTOP_NONAKTIF && <div className="putar-hp fixed inset-0 z-[300] place-items-center bg-slate-100 px-6 text-center text-base font-semibold text-gray-900">Putar HP ke posisi tegak</div>}
          <PemuatVersi />
        </AuthProvider>
      </body>
    </html>
  )
}