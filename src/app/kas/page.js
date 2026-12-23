'use client'

// Kas Opname SEMENTARA DINONAKTIFKAN (permintaan owner, 24 Des 2026):
// halaman lamanya membaca SELURUH transaksi Hot + Warm beserta pekerjaannya
// setiap kali dibuka (ribuan dokumen), sehingga kuota baca Firestore Warm
// harian cepat habis. Selama dinonaktifkan, halaman ini TIDAK membaca apa pun
// dari Firestore — komponen lamanya (KasOpnameAsli) sama sekali tidak dipasang.
// Untuk menyalakan lagi: ubah KAS_OPNAME_AKTIF jadi true.
import KasOpnameAsli from './KasOpnameAsli'

const KAS_OPNAME_AKTIF = false

export default function KasOpname() {
  if (KAS_OPNAME_AKTIF) return <KasOpnameAsli />
  return (
    <div className="p-4 max-w-md mx-auto">
      <div className="mt-8 rounded-2xl border border-amber-200 bg-amber-50 dark:bg-amber-950/30 dark:border-amber-800 p-5 text-center">
        <div className="text-3xl mb-2" aria-hidden="true">⏸️</div>
        <h1 className="text-base font-semibold text-gray-900 dark:text-gray-100">Kas Opname sementara dinonaktifkan</h1>
        <p className="mt-2 text-sm text-gray-600 dark:text-gray-300">
          Halaman ini sedang dimatikan dulu untuk menghemat kuota data. Silakan catat opname secara manual dulu.
        </p>
      </div>
    </div>
  )
}
