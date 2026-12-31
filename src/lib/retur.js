// Retur barang cacat (permintaan owner, 31 Des 2026). Toko cukup menandai barang
// cacat (di pekerjaan atau di halaman Stok); hasil returnya dicatat owner:
//   uang  — uang kembali: satu catatan operasional bernominal minus (`returDari`),
//           jadi kas O&S / uang pusat bertambah pada tanggal itu. Kalau kembalinya
//           kurang dari harga beli, selisihnya jadi rugi.
//   ganti — diganti barang baru: kembali jadi stok.
//   rugi  — tidak bisa diretur: jadi beban.
import { db } from '@/lib/firebase'
import { doc, getDoc, runTransaction } from 'firebase/firestore'
import { isiDibayar, simpanBiaya } from '@/lib/operasional'
import { AKUN_STOK, KATEGORI_STOK, hitungStokAda, namaStok } from '@/lib/stok'

const refStok = (id) => doc(db, 'biayaOperasional', id)
// Field retur `rid` yang baru, setelah dipastikan statusnya masih `dari`.
const ganti = (b, rid, dari, x) => {
  const r = b?.stokRetur?.[rid]
  if (!r || r.status !== dari) throw new Error('Retur ini sudah diubah di perangkat lain. Muat ulang halaman.')
  const baru = { ...r, ...x }
  if (x.status === 'menunggu') { delete baru.kembali; delete baru.biaya; delete baru.selesai }
  return { [`stokRetur.${rid}`]: baru, stokAda: hitungStokAda({ ...b, stokRetur: { ...b.stokRetur, [rid]: baru } }) }
}
const ubahSaja = (b, rid, dari, x) => runTransaction(db, async (tx) => {
  const snap = await tx.get(refStok(b.id))
  tx.update(refStok(b.id), ganti(snap.data(), rid, dari, x))
})

export async function selesaikanRetur(b, r, { hasil, nominal, dari, tanggal }) {
  if (hasil !== 'uang') return ubahSaja(b, r.rid, 'menunggu', { status: hasil, selesai: tanggal })
  if (!(nominal > 0) || nominal > r.nilai) throw new Error('Uang kembali harus lebih dari 0 dan tidak melebihi harga belinya.')
  await simpanBiaya(null, {
    ...KATEGORI_STOK, sub: '', kodeToko: b.kodeToko, akun: AKUN_STOK, jumlah: -nominal, ...isiDibayar(dari, -nominal),
    keterangan: `Uang retur ${namaStok(b)}`, tanggal, returDari: b.id,
  }, { ref: refStok(b.id), ubah: (isi, idBiaya) => ganti(isi, r.rid, 'menunggu', { status: 'uang', kembali: nominal, biaya: idBiaya, selesai: tanggal }) })
}

// Salah pilih hasil: kembali ke "menunggu", uang returnya ikut dibatalkan.
export async function bukaLagiRetur(b, r) {
  const catatan = r.biaya ? await getDoc(refStok(r.biaya)) : null
  if (!catatan?.exists()) return ubahSaja(b, r.rid, r.status, { status: 'menunggu' })
  await simpanBiaya({ id: r.biaya, ...catatan.data() }, null, { ref: refStok(b.id), ubah: (isi) => ganti(isi, r.rid, r.status, { status: 'menunggu' }) })
}
