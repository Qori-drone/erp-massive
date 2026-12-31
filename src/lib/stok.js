// Stok sparepart (permintaan owner, 27 Des 2026).
//
// Tidak ada koleksi stok terpisah: SATU BELANJA STOK = SATU CATATAN di
// `biayaOperasional` dengan akun 'Persediaan sparepart'. Jadi nominalnya hanya
// dicatat sekali. Belanja stok bukan beban; barangnya baru jadi modal saat
// dipakai di sebuah pekerjaan (modalStok), dan ikut mengurangi margin.
//
// Field tambahan di catatan itu:
//   stokNama  — nama barang
//   stokQty   — jumlah barang yang dibeli (kosong = belum diisi, belum bisa dipakai)
//   stokKeluar— berkurang di luar transaksi (rusak, hilang, latihan) -> jadi beban
//   stokPakai — { [idPekerjaan]: { trx, nama, merk, qty, nilai, tanggal } }
//   stokCek   — true: sisanya belum pernah dicocokkan dengan barang aslinya
// Sisa selalu dihitung dari situ, tidak disimpan, supaya tidak bisa selisih.
//
// Di pekerjaan: modalStok (Rp) dan stokDipakai [{ id, nama, qty, nilai }].
// Modal stok TIDAK masuk keuanganHarian: uangnya sudah keluar saat belanja.
'use client'

import { db } from '@/lib/firebase'
import { AKUN_STOK } from '@/lib/akunOperasional'
import { doc, collection, query, where, updateDoc, deleteField } from 'firebase/firestore'

export { AKUN_STOK }
export const KATEGORI_STOK = { frekuensi: 'Harian / Dadakan', grup: 'Bahan & Alat Service', kategori: 'Stok Sparepart' }

const angka = (n) => Number(n) || 0
export const namaStok = (b) => b.stokNama || b.keterangan || b.kategori || 'Tanpa nama'
export const adaPemakaian = (b) => Object.keys(b.stokPakai || {}).length > 0

// kecuali = id pekerjaan yang tidak ikut dihitung (sedang diubah).
export const totalPakai = (b, kecuali) => Object.entries(b.stokPakai || {}).reduce((s, [id, p]) => (
  id === kecuali ? s : { qty: s.qty + angka(p.qty), nilai: s.nilai + angka(p.nilai) }), { qty: 0, nilai: 0 })
export const sisaStok = (b, kecuali) => Math.max(0, angka(b.stokQty) - angka(b.stokKeluar) - totalPakai(b, kecuali).qty)
export const nilaiKeluar = (b) => (angka(b.stokQty) ? Math.round(angka(b.jumlah) * angka(b.stokKeluar) / angka(b.stokQty)) : 0)
export const nilaiSisa = (b, kecuali) => {
  if (!angka(b.stokQty)) return angka(b.jumlah)
  if (sisaStok(b, kecuali) === 0) return 0
  return Math.max(0, angka(b.jumlah) - nilaiKeluar(b) - totalPakai(b, kecuali).nilai)
}
export const hargaStok = (b) => (angka(b.stokQty) ? Math.round(angka(b.jumlah) / angka(b.stokQty)) : 0)
// Modal untuk mengambil `qty` barang. Jumlah yang tidak berubah memakai nilai
// lamanya; pengambil barang terakhir menanggung sisa pembulatan.
export const nilaiAmbil = (b, qty, idPekerjaan) => {
  const lama = b.stokPakai?.[idPekerjaan]
  if (lama && angka(lama.qty) === qty) return angka(lama.nilai)
  return qty >= sisaStok(b, idPekerjaan) ? nilaiSisa(b, idPekerjaan) : Math.round(angka(b.jumlah) * qty / angka(b.stokQty))
}

export const kueriStok = (kodeToko) => query(collection(db, 'biayaOperasional'),
  where('akun', '==', AKUN_STOK), ...(kodeToko ? [where('kodeToko', '==', kodeToko)] : []))

// Dipanggil di dalam runTransaction (Hot) saat pekerjaan disimpan: mengurangi /
// mengembalikan stok sekaligus, lalu mengembalikan field untuk pekerjaannya.
// SEMUA pembacaan dilakukan sebelum penulisan pertama (syarat Firestore).
export async function pindahkanStok(tx, { idPekerjaan, trx, lama, pilihan, tanggal }) {
  const mau = Object.fromEntries((pilihan || []).filter((x) => x.qty > 0).map((x) => [x.id, x.qty]))
  const idLama = (lama || []).map((x) => x.id)
  const ids = [...new Set([...idLama, ...Object.keys(mau)])]
  const snap = await Promise.all(ids.map((id) => tx.get(doc(db, 'biayaOperasional', id))))
  const dipakai = []
  const ubah = []
  ids.forEach((id, i) => {
    const qty = mau[id] || 0
    if (!snap[i].exists()) {
      const l = (lama || []).find((x) => x.id === id)
      if (qty && l && l.qty === qty) { dipakai.push(l); return }
      if (qty) throw new Error('Barang stok yang dipilih sudah dihapus dari operasional.')
      return
    }
    const b = snap[i].data()
    if (!qty) { ubah.push([id, deleteField()]); return }
    const sisa = sisaStok(b, idPekerjaan)
    if (qty > sisa) throw new Error(`Stok ${namaStok(b)} tinggal ${sisa}.`)
    const nilai = nilaiAmbil(b, qty, idPekerjaan)
    dipakai.push({ id, nama: namaStok(b), qty, nilai })
    ubah.push([id, {
      trx: trx.id, nama: trx.namaPelanggan || '', merk: trx.merk || '', qty, nilai,
      tanggal: b.stokPakai?.[idPekerjaan]?.tanggal || tanggal,
    }])
  })
  ubah.forEach(([id, isi]) => tx.update(doc(db, 'biayaOperasional', id), { [`stokPakai.${idPekerjaan}`]: isi }))
  return { stokDipakai: dipakai, modalStok: dipakai.reduce((s, x) => s + x.nilai, 0) }
}

// Pekerjaan / transaksinya dihapus: barangnya kembali ke stok.
export const kembalikanStok = (pekerjaan) => Promise.all((pekerjaan.stokDipakai || []).map((x) =>
  updateDoc(doc(db, 'biayaOperasional', x.id), { [`stokPakai.${pekerjaan.id}`]: deleteField() })
    .catch((e) => { if (e?.code !== 'not-found') throw e })))
