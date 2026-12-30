'use client'

// Bagian bersama halaman grup "Pribadi Owner" (Kas Terkini, Konsumsi Rumah
// Tangga, Pemasukan Pribadi). Datanya di Firestore Hot, koleksi berawalan `pribadi`,
// terpisah dari keuangan toko: tidak ikut laporan / rekap mana pun.
import { useEffect } from 'react'
import { useRouter } from 'next/navigation'
import { useAuth } from '@/lib/auth'

export const NAMA_BULAN = ['Jan', 'Feb', 'Mar', 'Apr', 'Mei', 'Jun', 'Jul', 'Agu', 'Sep', 'Okt', 'Nov', 'Des']
const NAMA_BULAN_PANJANG = ['Januari', 'Februari', 'Maret', 'April', 'Mei', 'Juni', 'Juli', 'Agustus', 'September', 'Oktober', 'November', 'Desember']
const HARI = ['Minggu', 'Senin', 'Selasa', 'Rabu', 'Kamis', 'Jumat', 'Sabtu']
// Dipakai Kas Terkini (bagian Hutang) & Konsumsi (dibayar pakai Hutang). Nama =
// data di Firestore, jangan diubah tanpa memindahkan datanya.
export const DAFTAR_HUTANG = ['Kartu Kredit Honest', 'SPayLater Qori', 'SPayLater Hanna']
export const formatRp = (n) => 'Rp ' + (n || 0).toLocaleString('id-ID')
export const angka = (s) => Number(String(s ?? '').replace(/\D/g, '')) || 0
export const labelBulan = (b) => { const [y, m] = b.split('-').map(Number); return `${NAMA_BULAN_PANJANG[m - 1]} ${y}` }
export const labelTanggal = (iso) => {
  const [y, m, d] = iso.split('-').map(Number)
  return `${HARI[new Date(Date.UTC(y, m - 1, d)).getUTCDay()]}, ${d} ${NAMA_BULAN[m - 1]}`
}
export const geserBulan = (b, n) => {
  const [y, m] = b.split('-').map(Number)
  const i = y * 12 + (m - 1) + n
  return `${Math.floor(i / 12)}-${String((i % 12) + 1).padStart(2, '0')}`
}

// true hanya untuk owner; akun lain dikembalikan ke halamannya sendiri.
export function useKhususOwner() {
  const { user } = useAuth()
  const router = useRouter()
  const owner = user?.role === 'owner'
  useEffect(() => { if (user && !owner) router.replace(user.role === 'toko' ? '/transaksi' : '/operasional') }, [user, owner, router])
  return owner
}

// atas / bawah: bagian yang diam (mis. tab, tombol). tinggi: kelas tinggi tetap,
// supaya popup tidak naik turun saat isinya berganti.
export function Lembar({ judul, onTutup, atas, bawah, tinggi = '', children }) {
  return (
    <div className="fixed inset-0 z-[80] bg-black/50 flex items-end md:items-center md:justify-center" onClick={onTutup}>
      <div role="dialog" aria-label={judul} onClick={(e) => e.stopPropagation()}
        className={`${tinggi} w-full md:max-w-md max-h-[90dvh] flex flex-col overflow-hidden bg-white rounded-t-3xl md:rounded-2xl shadow-2xl`}>
        <div className="shrink-0 px-4 pt-4 pb-3 flex items-center gap-2">
          <p className="flex-1 min-w-0 truncate text-[16px] font-semibold text-gray-900">{judul}</p>
          <button type="button" onClick={onTutup} aria-label="Tutup" className="shrink-0 w-8 h-8 rounded-full bg-gray-100 text-gray-500">✕</button>
        </div>
        {/* Judul & tombol tutup tetap di tempat; hanya isinya yang digulir. */}
        {atas}
        <div className={`flex-1 min-h-0 overflow-y-auto px-4 ${bawah ? 'pb-3' : 'pb-[calc(1rem+env(safe-area-inset-bottom))]'}`}>{children}</div>
        {bawah && <div className="shrink-0 px-4 pt-3 pb-[calc(1rem+env(safe-area-inset-bottom))]">{bawah}</div>}
      </div>
    </div>
  )
}
