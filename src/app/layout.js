'use client'

import { useState, useEffect } from 'react'
import { usePathname, useRouter } from 'next/navigation'
import Link from 'next/link'
import './globals.css'
import { AuthProvider, useAuth } from '@/lib/auth'

const menuOwner = [
  { label: 'Dashboard', icon: '🏠', href: '/', grup: null },
  { label: 'Transaksi', icon: '📋', href: '/transaksi', grup: 'TRANSAKSI' },
  { label: 'Kas Opname', icon: '💰', href: '/kas', grup: 'TRANSAKSI' },
  { label: 'Setoran & Modal', icon: '🏦', href: '/setoran', grup: 'TRANSAKSI' },
  { label: 'Kontrol TF', icon: '🔄', href: '/kontrol-tf', grup: 'KONTROL' },
  { label: 'Kontrol Setoran', icon: '💳', href: '/kontrol-setoran', grup: 'KONTROL' },
  { label: 'Presensi', icon: '📅', href: '/presensi', grup: 'SDM' },
  { label: 'KPI', icon: '📊', href: '/kpi', grup: 'SDM' },
  { label: 'Penggajian', icon: '💵', href: '/penggajian', grup: 'SDM' },
  { label: 'Kasbon', icon: '📝', href: '/kasbon', grup: 'SDM' },
  { label: 'Laporan', icon: '📈', href: '/laporan', grup: 'KEUANGAN' },
  { label: 'Operasional', icon: '🏢', href: '/operasional', grup: 'KEUANGAN' },
  { label: 'Aset', icon: '🖥️', href: '/aset', grup: 'KEUANGAN' },
  { label: 'Toko', icon: '🏪', href: '/master/toko', grup: 'MASTER' },
  { label: 'Karyawan', icon: '👤', href: '/master/karyawan', grup: 'MASTER' },
  { label: 'Kategori', icon: '✂️', href: '/master/kategori', grup: 'MASTER' },
  { label: 'Akun', icon: '🔑', href: '/master/users', grup: 'MASTER' },
]

// Role "manajemen": TIDAK boleh mengurus operasional harian toko (grup
// TRANSAKSI — Transaksi, Kas Opname) dan TIDAK boleh mengakses data
// master (grup MASTER). Tapi Kontrol TF & Kontrol Setoran memang wilayahnya
// manajemen (approval), jadi tetap diberikan — begitu juga SDM & KEUANGAN.
const menuManajemen = menuOwner.filter(
  (item) => item.grup !== 'TRANSAKSI' && item.grup !== 'MASTER'
)

// Prefix path yang harus diblokir untuk role manajemen, sebagai jaga-jaga kalau
// diakses langsung lewat URL (bukan lewat klik menu).
const pathTerlarangManajemen = [
  '/transaksi', '/kas', '/setoran', '/master',
]

function NavbarToko({ user, onLogout, pathname }) {
  const navItems = [
    { label: 'Transaksi', href: '/transaksi' },
    { label: 'Kas Opname', href: '/kas' },
    { label: 'Setoran & Modal', href: '/setoran' },
  ]
  return (
    <div style={{
      position: 'fixed', top: 0, left: 0, right: 0, zIndex: 50,
      background: '#0f172a', height: '52px',
      display: 'flex', alignItems: 'center',
      padding: '0 16px', gap: '8px',
      borderBottom: '1px solid #1e293b',
    }}>
      <span style={{ color: 'white', fontWeight: 'bold', fontSize: '14px', marginRight: '8px' }}>MASSIVE</span>
      <span style={{ color: '#475569', fontSize: '12px', marginRight: '16px' }}>{user.kodeToko}</span>
      {navItems.map((item) => (
        <Link key={item.href} href={item.href} style={{
          padding: '6px 14px', borderRadius: '6px',
          fontSize: '13px', fontWeight: '500', textDecoration: 'none',
          background: pathname === item.href ? '#1e40af' : 'transparent',
          color: pathname === item.href ? 'white' : '#94a3b8',
        }}>
          {item.label}
        </Link>
      ))}
      <div style={{ marginLeft: 'auto', display: 'flex', alignItems: 'center', gap: '12px' }}>
        <span style={{ color: '#64748b', fontSize: '12px' }}>{user.nama}</span>
        <button onClick={onLogout} style={{
          background: 'none', border: '1px solid #374151',
          borderRadius: '6px', color: '#ef4444',
          padding: '4px 10px', fontSize: '12px', cursor: 'pointer',
        }}>Keluar</button>
      </div>
    </div>
  )
}

function SidebarOwner({ user, onLogout, pathname, menu }) {
  const [expanded, setExpanded] = useState(false)
  let grupSebelumnya = null

  return (
    <div
      onMouseEnter={() => setExpanded(true)}
      onMouseLeave={() => setExpanded(false)}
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
        justifyContent: expanded ? 'flex-start' : 'center',
        minHeight: '60px', gap: '8px',
      }}>
        <span style={{ fontSize: '20px' }}>⚡</span>
        {expanded && (
          <div>
            <p style={{ color: 'white', fontWeight: 'bold', fontSize: '13px', whiteSpace: 'nowrap' }}>MASSIVE SERVICE</p>
            <p style={{ color: '#64748b', fontSize: '11px', whiteSpace: 'nowrap' }}>{user?.nama}</p>
          </div>
        )}
      </div>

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
      <div style={{ minHeight: '100vh', background: '#f1f5f9' }}>
        <NavbarToko user={user} onLogout={handleLogout} pathname={pathname} />
        <main style={{ paddingTop: '52px' }}>{children}</main>
      </div>
    )
  }

  const menuUntukRole = user.role === 'manajemen' ? menuManajemen : menuOwner

  return (
    <div style={{ display: 'flex', minHeight: '100vh', background: '#f1f5f9' }}>
      <SidebarOwner user={user} onLogout={handleLogout} pathname={pathname} menu={menuUntukRole} />
      <main style={{ marginLeft: '56px', flex: 1, minHeight: '100vh' }}>{children}</main>
    </div>
  )
}

export default function RootLayout({ children }) {
  return (
    <html lang="id">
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