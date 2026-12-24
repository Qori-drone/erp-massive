'use client'

import { useState, useEffect, useLayoutEffect, useRef } from 'react'
import { usePathname, useRouter } from 'next/navigation'
import Link from 'next/link'
import './globals.css'
import { AuthProvider, useAuth } from '@/lib/auth'
import { waktuWIB } from '@/lib/tanggal'

const menuOwner = [
  { label: 'Dashboard', icon: '🏠', href: '/', grup: null },
  { label: 'Transaksi', icon: '📋', href: '/transaksi', grup: 'TOKO' },
  { label: 'Pendapatan', icon: '💹', href: '/pendapatan', grup: 'TOKO' },
  { label: 'Kas Opname', icon: '💰', href: '/kas', grup: 'TOKO' },
  { label: 'Setoran & Modal', icon: '🏦', href: '/setoran', grup: 'TOKO' },
  { label: 'Garansi Berjalan', icon: '🛡️', href: '/garansi-berjalan', grup: 'TOKO' },
  { label: 'Garansi Habis', icon: '⏰', href: '/garansi-habis', grup: 'TOKO' },
  { label: 'Kontrol TF', icon: '🔄', href: '/kontrol-tf', grup: 'OPERASIONAL' },
  { label: 'Operasional', icon: '🏢', href: '/operasional', grup: 'OPERASIONAL' },
  { label: 'Postingan FB', icon: '📣', href: '/postingan-fb', grup: 'MARKETING' },
  { label: 'Bahan Iklan FB', icon: '🎨', href: '/bahan-iklan-fb', grup: 'MARKETING' },
  { label: 'Presensi', icon: '📅', href: '/presensi', grup: 'SDM' },
  { label: 'KPI', icon: '📊', href: '/kpi', grup: 'SDM' },
  { label: 'Penentuan Gaji', icon: '💵', href: '/penggajian', grup: 'SDM' },
  { label: 'Laporan', icon: '📈', href: '/laporan', grup: 'FINANCE' },
  { label: 'Kontrol Keuangan Toko', icon: '🧾', href: '/kontrol-keuangan-toko', grup: 'FINANCE' },
  { label: 'Cek Data Lawas', icon: '🗄️', href: '/cek-data-lawas', grup: 'FINANCE' },
  { label: 'Kas Pusat', icon: '🏛️', href: '/kas-pusat', grup: 'FINANCE' },
  { label: 'Aset', icon: '🖥️', href: '/aset', grup: 'FINANCE' },
  { label: 'Kontrol Setoran', icon: '💳', href: '/kontrol-setoran', grup: 'FINANCE' },
  { label: 'Kasbon & Gaji', icon: '📝', href: '/kasbon', grup: 'FINANCE' },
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
const menuManajemen = menuOwner.filter(
  (item) => item.grup !== 'TOKO' && item.grup !== 'MASTER'
)

// Prefix path yang harus diblokir untuk role manajemen, sebagai jaga-jaga kalau
// diakses langsung lewat URL (bukan lewat klik menu).
const pathTerlarangManajemen = [
  '/transaksi', '/pendapatan', '/kas', '/setoran', '/master', '/garansi-berjalan', '/garansi-habis',
]

// Tombol "+" di kanan bar atas — khusus tampilan HP: di /transaksi (Transaksi
// Baru) dan /setoran (Setoran Baru). Mengirim event ke halamannya supaya popup
// input dibuka.
const EVENT_TRANSAKSI_BARU = 'erp:transaksi-baru'
// id elemen di bawah judul bar atas HP — halaman (mis. Transaksi) bisa menaruh
// dropdown kecil di sini lewat React portal.
const SLOT_SUBJUDUL_HP = 'slot-subjudul-hp'
// Halaman yang punya tombol "+" di bar atas HP, beserta event yang dikirim.
const TOMBOL_TAMBAH_HP = {
  '/transaksi': { event: EVENT_TRANSAKSI_BARU, label: 'Transaksi Baru' },
  '/setoran': { event: 'erp:setoran-baru', label: 'Setoran Baru' },
}
function TombolTambahHp({ pathname }) {
  const tombol = TOMBOL_TAMBAH_HP[pathname]
  if (!tombol) return null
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
const HALAMAN_SIAP_HP = ['/login', '/', '/transaksi', '/pendapatan', '/kas', '/setoran']
// Menu yang tidak ditampilkan di laci HP: isinya sudah ada di Transaksi Service
// versi HP (tombol Garansi Berjalan / Garansi Habis di baris kelompok).
// Di desktop menu ini tetap ada.
const MENU_DISEMBUNYIKAN_HP = ['/garansi-berjalan', '/garansi-habis']
// Laci (menu samping) HP lebih ringkas lagi: Kas Opname & Setoran & Modal
// dibuka lewat judul halaman (dropdown), tidak perlu ada di laci.
const MENU_DISEMBUNYIKAN_LACI_HP = [...MENU_DISEMBUNYIKAN_HP, '/kas', '/setoran']
const labelMenuHp = (m) => m.labelHp || (m.href === '/transaksi' ? 'Transaksi Service' : m.label)

// HP: judul halaman di bar atas sekaligus tombol untuk pindah halaman (isi
// menunya sama dengan laci). Menu buatan sendiri (bukan <select> bawaan HP)
// supaya muncul halus tepat di bawah judul — jelas asalnya dari mana.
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
const KELAS_JUDUL_HP = 'min-w-0 max-w-[calc(100%+1.5rem)] -mx-3 px-3 py-1 rounded-full text-left text-white font-bold text-[16px] tracking-tight truncate [-webkit-tap-highlight-color:transparent] transition-[scale,background-color] duration-200 ease-out active:scale-[0.96] active:bg-white/20'
const KELAS_POPUP_JUDUL_HP = 'md:hidden fixed left-2 top-[48px] z-[71] rounded-xl bg-white shadow-[0_10px_30px_rgba(15,23,42,0.22),0_2px_6px_rgba(15,23,42,0.12)] origin-top-left transition-[opacity,scale,translate] ease-out'

function JudulPilihHp({ menu, aktif }) {
  const router = useRouter()
  const daftar = menu.filter((m) => !MENU_DISEMBUNYIKAN_HP.includes(m.href))
  const { tampil, buka, bukaMenu, tutupMenu } = useMenuJudul()
  const pilih = (href) => {
    tutupMenu()
    if (href !== aktif?.href) router.push(href)
  }
  return (
    <>
      {/* Efek tombol: kapsul lembut yang muncul/hilang beranimasi — sedikit
          mengecil saat ditekan, latar tipis selama menu terbuka. -mx-3 + px-3
          menjaga posisi teks tetap sejajar. */}
      <button type="button" onClick={() => (tampil && buka ? tutupMenu() : bukaMenu())}
        aria-haspopup="menu" aria-expanded={buka} aria-label="Pindah halaman"
        className={`min-w-0 max-w-[calc(100%+1.5rem)] -mx-3 px-3 py-1 rounded-full text-left text-white font-bold text-[16px] tracking-tight truncate [-webkit-tap-highlight-color:transparent] transition-[scale,background-color] duration-200 ease-out active:scale-[0.96] active:bg-white/20 ${
          buka ? 'bg-white/[0.14]' : 'bg-white/0'}`}>
        {aktif ? labelMenuHp(aktif) : 'MASSIVE'}
      </button>
      {tampil && (
        <>
          <div className="md:hidden fixed inset-0 z-[70]" aria-hidden="true" onClick={tutupMenu} />
          <div role="menu" aria-label="Pindah halaman"
            style={{ transitionDuration: `${DURASI_MENU_JUDUL}ms` }}
            className={`md:hidden fixed left-2 top-[48px] z-[71] min-w-[210px] max-w-[calc(100vw-1rem)] max-h-[70vh] overflow-y-auto overscroll-contain py-1.5 rounded-xl bg-white shadow-[0_10px_30px_rgba(15,23,42,0.22),0_2px_6px_rgba(15,23,42,0.12)] origin-top-left transition-[opacity,scale,translate] ease-out ${
              buka ? 'opacity-100 scale-100 translate-y-0' : 'opacity-0 scale-95 -translate-y-1'}`}>
            {daftar.map((m) => {
              const dipilih = m.href === aktif?.href
              return (
                <button key={m.href} type="button" role="menuitem" onClick={() => pilih(m.href)}
                  className={`w-full flex items-center justify-between gap-3 px-4 h-11 text-left text-[15px] active:bg-gray-100 ${
                    dipilih ? 'font-semibold text-blue-700' : 'text-gray-800'}`}>
                  <span className="truncate">{labelMenuHp(m)}</span>
                  {dipilih && <span aria-hidden="true" className="shrink-0 text-blue-600">✓</span>}
                </button>
              )
            })}
          </div>
        </>
      )}
    </>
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

// HP: bar navigasi bawah untuk pindah antar halaman bagian Transaksi
// (Transaksi, Kas Opname, Setoran & Modal) dengan sekali ketuk. Hanya tampil
// selama sedang di salah satu halaman itu — di Dashboard dan menu lain
// (owner) bar ini tidak muncul; pindah bagian lewat menu ☰.
// Disembunyikan saat sedang mengetik (keyboard terbuka) supaya tidak ikut naik
// menutupi isian. Tingginya dibagikan lewat CSS var --tinggi-bawah supaya
// elemen yang menempel di bawah (kartu Transaksi, dsb.) bergeser ke atasnya.
const NAV_BAWAH_HP = [
  { href: '/transaksi', label: 'Transaksi', ikon: 'M9 4h6a1 1 0 011 1v1H8V5a1 1 0 011-1zM8 6H6a1 1 0 00-1 1v13a1 1 0 001 1h12a1 1 0 001-1V7a1 1 0 00-1-1h-2M9 12h6M9 16h4' },
  { href: '/kas', label: 'Kas Opname', ikon: 'M3 7h18v12H3zM3 11h18M7 15h3M17 7V5H5v2' },
  { href: '/setoran', label: 'Setoran & Modal', ikon: 'M4 10h16M5 10V18M9.5 10V18M14.5 10V18M19 10V18M3 21h18M12 3l9 5H3z' },
]
const TINGGI_NAV_BAWAH = 'calc(56px + env(safe-area-inset-bottom, 0px))'
function NavBawahHp({ menu, pathname }) {
  const item = NAV_BAWAH_HP.filter((n) => menu.some((m) => m.href === n.href))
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
  const diBagianIni = item.some((n) => pathname === n.href || pathname.startsWith(n.href + '/'))
  const tampil = item.length > 1 && diBagianIni && !mengetik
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
        const aktif = pathname === n.href || pathname.startsWith(n.href + '/')
        return (
          <Link key={n.href} href={n.href} aria-current={aktif ? 'page' : undefined}
            className="group flex-1 min-w-0 h-14 flex flex-col items-center justify-center gap-0.5 [-webkit-tap-highlight-color:transparent]">
            <span className={`flex items-center justify-center w-14 h-7 rounded-full transition-[background-color,scale] duration-200 ease-out group-active:scale-90 ${
              aktif ? 'bg-blue-100 text-blue-700' : 'text-gray-500'}`}>
              <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round"
                className="w-[22px] h-[22px]" aria-hidden="true"><path d={n.ikon} /></svg>
            </span>
            <span className={`max-w-full truncate px-1 text-[11px] leading-tight ${aktif ? 'font-semibold text-blue-700' : 'text-gray-500'}`}>{n.label}</span>
          </Link>
        )
      })}
    </nav>
  )
}

const LEBAR_LAYOUT_HP = 360

// Menu akun toko (bar atas desktop, laci & judul HP, bar navigasi bawah HP).
const MENU_TOKO = [
  { label: 'Transaksi', labelHp: 'Transaksi Service', href: '/transaksi' },
  { label: 'Kas Opname', href: '/kas' },
  { label: 'Setoran & Modal', href: '/setoran' },
  { label: 'Garansi Berjalan', href: '/garansi-berjalan' },
  { label: 'Garansi Habis', href: '/garansi-habis' },
]

function NavbarToko({ user, onLogout, pathname }) {
  const navItems = MENU_TOKO
  // Tampilan HP (< 768px): bar atas berisi nama toko (diketuk -> identitas
  // toko + Keluar) dan tombol +; pindah halaman lewat bar navigasi bawah.
  // Di desktop tampilan tetap sama seperti sebelumnya.
  return (
    <div className="px-2.5 md:px-4 bg-[#0f172a] border-b border-[#1e293b] max-md:bg-[#2563eb] max-md:border-b-0 max-md:shadow-[0_1px_4px_rgba(15,23,42,0.18)]" style={{
      position: 'fixed', top: 0, left: 0, right: 0, zIndex: 50,
      height: '52px',
      display: 'flex', alignItems: 'center',
      gap: '8px',
    }}>
      <span className="hidden md:inline" style={{ color: 'white', fontWeight: 'bold', fontSize: '14px', marginRight: '8px' }}>MASSIVE</span>
      <span className="hidden md:inline shrink-0 md:mr-4" style={{ color: '#475569', fontSize: '12px' }}>{user.kodeToko}</span>

      {/* Desktop: deretan menu seperti biasa */}
      <nav className="hidden md:flex flex-1 min-w-0 items-center gap-2">
        {navItems.map((item) => (
          <Link key={item.href} href={item.href} className="shrink-0 whitespace-nowrap" style={{
            padding: '6px 14px', borderRadius: '6px',
            fontSize: '13px', fontWeight: '500', textDecoration: 'none',
            background: pathname === item.href ? '#1e40af' : 'transparent',
            color: pathname === item.href ? 'white' : '#94a3b8',
          }}>
            {item.label}
          </Link>
        ))}
      </nav>
      <div className="hidden md:flex shrink-0 items-center gap-3">
        <span style={{ color: '#64748b', fontSize: '12px' }}>{user.nama}</span>
        <button onClick={onLogout} style={{
          background: 'none', border: '1px solid #374151',
          borderRadius: '6px', color: '#ef4444',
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
        position: 'fixed', top: 0, left: 0, height: '100vh', zIndex: 50,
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
              <p style={{ color: 'white', fontWeight: 'bold', fontSize: '13px', whiteSpace: 'nowrap' }}>MASSIVE SERVICE</p>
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
          const tampilGrup = item.grup && item.grup !== grupSebelumnya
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
    if (diblokir) router.replace('/laporan')
  }, [user, pathname])

  const handleLogout = () => {
    setMenuHpTerbuka(false)
    logout()
    router.push('/login')
  }

  if (loading) {
    return (
      <div style={{
        minHeight: '100vh', display: 'flex',
        alignItems: 'center', justifyContent: 'center',
        background: '#0f172a', color: 'white', fontSize: '14px',
      }}>
        Memuat...
      </div>
    )
  }

  if (!user || pathname === '/login') {
    return <>{children}</>
  }

  if (user.role === 'toko') {
    return (
      // Bar menu atas setinggi 52px (HP & desktop). Variabel --tinggi-atas
      // (bawaan 52px) juga dipakai bagian atas halaman Transaksi yang sticky.
      <div style={{ minHeight: '100vh', background: '#f1f5f9' }}>
        <NavbarToko user={user} onLogout={handleLogout} pathname={pathname} />
        <main className="pt-[var(--tinggi-atas,52px)] max-md:pb-[var(--tinggi-bawah,0px)]">{children}</main>
        <NavBawahHp menu={MENU_TOKO} pathname={pathname} />
      </div>
    )
  }

  const menuUntukRole = user.role === 'manajemen' ? menuManajemen : menuOwner
  // Judul halaman untuk top bar HP — /transaksi/xxx tetap dianggap "Transaksi".
  const menuAktif = menuUntukRole.find((m) => m.href !== '/' && (pathname === m.href || pathname.startsWith(m.href + '/')))
    || menuUntukRole.find((m) => m.href === pathname)

  return (
    <div style={{ display: 'flex', minHeight: '100vh', background: '#f1f5f9' }}>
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
          <JudulPilihHp menu={menuUntukRole} aktif={menuAktif} />
          <div id={SLOT_SUBJUDUL_HP} className="empty:hidden" />
        </div>
        {/* Tempat halaman menaruh tombol kecil di kanan bar atas (mis. pilihan toko di Pendapatan) */}
        <div id="slot-kanan-hp" className="ml-auto shrink-0 pr-1 empty:hidden" />
        <TombolTambahHp pathname={pathname} />
      </div>
      {menuHpTerbuka && (
        <div className="md:hidden fixed inset-0 z-[60]"
          onClick={(e) => { if (e.target.closest('a')) setMenuHpTerbuka(false) }}>
          <div className="absolute inset-0 bg-black/50" onClick={() => setMenuHpTerbuka(false)} />
          <SidebarOwner user={user} onLogout={handleLogout} pathname={pathname}
            menu={menuUntukRole.filter((item) => !MENU_DISEMBUNYIKAN_LACI_HP.includes(item.href))}
            expanded={true} setExpanded={(buka) => { if (!buka) setMenuHpTerbuka(false) }} />
        </div>
      )}

      {/* min-w-0 (khusus HP) supaya isi halaman tidak melebar keluar layar. */}
      <main className={`pt-[52px] md:pt-0 max-md:pb-[var(--tinggi-bawah,0px)] min-w-0 md:min-w-[auto] ${sidebarExpanded ? 'md:ml-[220px]' : 'md:ml-14'}`}
        style={{ flex: 1, minHeight: '100vh', transition: 'margin-left 0.2s ease' }}>
        {children}
      </main>
      <NavBawahHp menu={menuUntukRole} pathname={pathname} />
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
        </AuthProvider>
      </body>
    </html>
  )
}