// Rekap bulanan catatan Setoran & Modal (koleksi 'setoran'), supaya Arus Kas &
// Kas Opname tidak membaca seluruh catatan setiap dibuka (hemat kuota baca).
//
// Koleksi `rekapSetoran` di Hot, 1 dokumen per toko per bulan, ID
// "{kodeToko}_{YYYY-MM}": { kodeToko, bulan, [idSetoran]: { jenis, tanggal,
// jumlah } }. Tidak menyimpan total — dijumlahkan dari isinya, jadi tidak bisa
// melenceng.
//
// PENTING: setiap menulis / menghapus dokumen 'setoran' harus lewat batch yang
// sama dengan catatRekapSetoran, supaya keduanya tersimpan atau gagal bersama.
import { db } from '@/lib/firebase'
import { deleteField, doc } from 'firebase/firestore'

const rujukan = (s) => doc(db, 'rekapSetoran', `${s.kodeToko}_${s.tanggal.slice(0, 7)}`)

// lama / baru: data setoran sebelum & sesudah (null = belum ada / dihapus).
export const catatRekapSetoran = (batch, id, lama, baru) => {
  const lengkap = (s) => !!(s?.kodeToko && s?.tanggal)
  const pindah = lengkap(lama) && (!lengkap(baru) || rujukan(lama).path !== rujukan(baru).path)
  if (pindah) batch.set(rujukan(lama), { [id]: deleteField() }, { merge: true })
  if (lengkap(baru)) {
    batch.set(rujukan(baru), {
      kodeToko: baru.kodeToko, bulan: baru.tanggal.slice(0, 7),
      [id]: { jenis: baru.jenis, tanggal: baru.tanggal, jumlah: Number(baru.jumlah) || 0 },
    }, { merge: true })
  }
}

// Dokumen-dokumen rekapSetoran -> daftar { kodeToko, jenis, tanggal, jumlah }.
export const uraiRekapSetoran = (daftar) => daftar.flatMap((d) => Object.values(d)
  .filter((v) => v && typeof v === 'object').map((v) => ({ ...v, kodeToko: d.kodeToko })))
