'use client'

// Memuat versi terbaru aplikasi sendiri (permintaan owner, 30 Des 2026). Tanpa
// ini, HP yang aplikasinya dibiarkan terbuka tetap memakai kode lama dan bisa
// menyimpan data dengan cara lama.
//
// Versi dicek saat aplikasi dibuka / kembali ke layar, saat pindah halaman, dan
// tiap 5 menit. Kalau ada yang baru, halaman dimuat ulang HANYA saat aman:
//  - tidak ada popup yang terbuka & tidak sedang mengetik;
//  - belum ada yang diketik di halaman ini (atau sudah 15 menit ditinggal);
//  - sudah beberapa detik tanpa sentuhan, supaya simpanan yang masih berjalan
//    di belakang layar (rekap) sempat selesai.
// Selama belum aman, tampil tombol "Muat ulang".
import { useEffect, useRef, useState } from 'react'
import { usePathname } from 'next/navigation'

const VERSI = process.env.NEXT_PUBLIC_VERSI || ''
const JEDA_CEK = 5 * 60 * 1000
const JEDA_DIAM = 4000
const DITINGGAL = 15 * 60 * 1000
const KUNCI = 'erp_versi_dimuat'

const sudahDicoba = (v) => { try { return sessionStorage.getItem(KUNCI) === v } catch { return true } }
const muatUlang = (v) => { try { sessionStorage.setItem(KUNCI, v) } catch { /* diblokir */ } window.location.reload() }
// Popup lama tidak semuanya bertanda dialog; semuanya memakai latar "fixed inset-0".
const adaPopup = () => !!document.querySelector('[role=dialog], .fixed.inset-0')
const sedangMengisi = () => adaPopup() || !!document.activeElement?.matches?.('input, textarea, select, [contenteditable=true]')

export default function PemuatVersi() {
  const pathname = usePathname()
  const [baru, setBaru] = useState('')
  const [tunda, setTunda] = useState(false)
  const sentuh = useRef(0) // waktu sentuhan / ketikan terakhir
  const kotor = useRef(false) // ada yang diketik sejak halaman dibuka
  const cek = useRef(() => {})

  useEffect(() => {
    if (!VERSI) return
    let terakhir = 0
    cek.current = async (jeda = 0) => {
      if (document.visibilityState !== 'visible' || Date.now() - terakhir < jeda) return
      terakhir = Date.now()
      try {
        const r = await fetch('/api/versi', { cache: 'no-store' })
        const { versi } = r.ok ? await r.json() : {}
        if (versi) setBaru(versi === VERSI ? '' : versi)
      } catch { /* sedang offline: dicoba lagi nanti */ }
    }
    const aktif = () => { sentuh.current = Date.now() }
    const ketik = () => { aktif(); kotor.current = true }
    const terlihat = () => { if (document.visibilityState === 'visible') cek.current(10000) }
    aktif()
    cek.current()
    const t = setInterval(() => cek.current(), JEDA_CEK)
    document.addEventListener('visibilitychange', terlihat)
    window.addEventListener('online', terlihat)
    document.addEventListener('pointerdown', aktif, true)
    document.addEventListener('keydown', aktif, true)
    document.addEventListener('input', ketik, true)
    return () => {
      clearInterval(t)
      document.removeEventListener('visibilitychange', terlihat)
      window.removeEventListener('online', terlihat)
      document.removeEventListener('pointerdown', aktif, true)
      document.removeEventListener('keydown', aktif, true)
      document.removeEventListener('input', ketik, true)
    }
  }, [])

  // Pindah halaman: isian halaman sebelumnya sudah tidak ada.
  useEffect(() => { kotor.current = false; sentuh.current = Date.now(); cek.current(60000) }, [pathname])

  useEffect(() => {
    if (!baru) return
    const nilai = () => {
      if (document.visibilityState !== 'visible') return
      const diam = Date.now() - sentuh.current
      const aman = !sedangMengisi() && diam > JEDA_DIAM && (!kotor.current || diam > DITINGGAL)
      // Sekali saja per versi, supaya tidak memuat ulang terus-menerus kalau
      // versi barunya belum merata.
      if (aman && !sudahDicoba(baru)) { muatUlang(baru); return }
      setTunda(!adaPopup() && (kotor.current || sudahDicoba(baru)))
    }
    const t = setInterval(nilai, 1000)
    return () => clearInterval(t)
  }, [baru])

  if (!baru || !tunda) return null
  return (
    <div role="status" className="fixed inset-x-3 bottom-[calc(var(--tinggi-bawah,0px)+0.75rem)] z-[60] md:left-auto md:right-6 md:bottom-6 md:w-80 pl-4 pr-2 py-2 flex items-center justify-between gap-3 rounded-xl bg-gray-900 text-white shadow-lg">
      <span className="text-[13px]">Ada versi baru</span>
      <button type="button" onClick={() => muatUlang(baru)} className="h-9 px-3.5 rounded-lg bg-white text-[13px] font-semibold text-gray-900">Muat ulang</button>
    </div>
  )
}
