// Barang yang tidak jadi dipakai (permintaan owner, 1 Jan 2027), hanya dua hasil:
//   uang  — refund: satu catatan operasional bernominal minus (`returDari`), jadi
//           kas O&S / uang pusat bertambah pada tanggal itu. Kalau kembalinya
//           kurang dari harga beli, selisihnya jadi `rugi`.
//   rugi  — hangus rugi: satu catatan tanpa uang keluar (jumlah 0, nonTunai) dengan
//           `rugi` = nilai barangnya, jadi beban di bulan barang itu hangus.
// Tukar barang yang sama tidak dicatat; kalau terlanjur ditandai, "Batal refund"
// mengembalikannya ke stok (status 'ganti').
import { db } from '@/lib/firebase'
import { doc, getDoc, runTransaction } from 'firebase/firestore'
import { isiDibayar, simpanBiaya } from '@/lib/operasional'
import { AKUN_STOK, KATEGORI_STOK, hitungStokAda, namaStok, nilaiAmbil, sisaStok } from '@/lib/stok'
import { tanggalWIB } from '@/lib/tanggal'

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

const catatan = (b, isi) => ({
  ...KATEGORI_STOK, sub: '', kodeToko: b.kodeToko, akun: AKUN_STOK, returDari: b.id, ...isi,
})

export const batalRefund = (b, r) => ubahSaja(b, r.rid, 'menunggu', { status: 'ganti', selesai: tanggalWIB() })

export async function catatRefund(b, r, { nominal, dari, tanggal }) {
  if (!(nominal > 0) || nominal > r.nilai) throw new Error('Refund harus lebih dari 0 dan tidak melebihi harga belinya.')
  await simpanBiaya(null, catatan(b, {
    jumlah: -nominal, ...isiDibayar(dari, -nominal), keterangan: `Refund ${namaStok(b)}`, tanggal, ...(nominal < r.nilai ? { rugi: r.nilai - nominal } : {}),
  }), { ref: refStok(b.id), ubah: (isi, idBiaya) => ganti(isi, r.rid, 'menunggu', { status: 'uang', kembali: nominal, biaya: idBiaya, selesai: tanggal }) })
}

const catatHangus = (b, nilai, ubah) => simpanBiaya(null, catatan(b, {
  jumlah: 0, cash: 0, tfPusat: 0, nonTunai: true, rugi: nilai, keterangan: `Hangus ${namaStok(b)}`, tanggal: tanggalWIB(),
}), { ref: refStok(b.id), ubah })

// Barang yang sedang menunggu refund ternyata tidak bisa di-refund.
export const hangusRefund = (b, r) => catatHangus(b, r.nilai, (isi, idBiaya) => ganti(isi, r.rid, 'menunggu', { status: 'rugi', biaya: idBiaya, selesai: tanggalWIB() }))

// Barang di rak langsung dinyatakan hangus.
export const hangusStok = (b, qty) => {
  const nilai = nilaiAmbil(b, qty)
  return catatHangus(b, nilai, (isi, idBiaya) => {
    if (qty < 1 || qty > sisaStok(isi) || nilaiAmbil(isi, qty) !== nilai) throw new Error('Stoknya baru saja berubah. Coba lagi.')
    const baru = { qty, nilai, tanggal: tanggalWIB(), selesai: tanggalWIB(), status: 'rugi', biaya: idBiaya }
    return { [`stokRetur.${idBiaya}`]: baru, stokAda: hitungStokAda({ ...isi, stokRetur: { ...isi.stokRetur, [idBiaya]: baru } }) }
  })
}

// Salah pilih hasil: kembali ke "menunggu", catatan refund / hangusnya ikut dihapus.
export async function bukaLagiRetur(b, r) {
  const lama = r.biaya ? await getDoc(refStok(r.biaya)) : null
  if (!lama?.exists()) return ubahSaja(b, r.rid, r.status, { status: 'menunggu' })
  await simpanBiaya({ id: r.biaya, ...lama.data() }, null, { ref: refStok(b.id), ubah: (isi) => ganti(isi, r.rid, r.status, { status: 'menunggu' }) })
}
