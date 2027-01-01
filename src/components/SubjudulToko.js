'use client'

// Nama toko kecil di bawah judul bar atas HP, untuk halaman tanpa pilihan toko
// (Setoran, Langganan). Sama dengan yang tampil di Transaksi, O&S & Kas Terkini.
import { useSyncExternalStore } from 'react'
import { createPortal } from 'react-dom'
import { namaToko } from '@/lib/tim'

const ambilSlot = () => document.getElementById('slot-subjudul-hp')
const tanpaLangganan = () => () => {}

export default function SubjudulToko({ kode }) {
  const slot = useSyncExternalStore(tanpaLangganan, ambilSlot, () => null)
  return slot && kode ? createPortal(<span className="md:hidden subjudul-hp text-blue-100">{namaToko(kode)}</span>, slot) : null
}
