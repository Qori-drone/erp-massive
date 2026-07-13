// Seluruh tampilan halaman ini (header, info transaksi, daftar pekerjaan)
// sudah dipindahkan ke layout.js supaya tidak ikut remount/kedip saat
// pindah dari satu garapan ke garapan lain. File ini sengaja dikosongkan —
// Next.js tetap memerlukan page.js agar route /transaksi/[id] bisa diakses.
export default function EditPekerjaanPage() {
  return null
}
