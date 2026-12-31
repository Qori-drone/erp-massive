// Menyimpan biaya operasional (`biayaOperasional`) beserta rekap bulanannya.
//
// Dibayar dari mana (permintaan owner, 31 Des 2026):
//   Operasional dan Stok = dibayarkan toko (cash) memakai uang yang dititipkan
//       owner ke toko, karena terlalu murah atau butuh cepat -> field `cash`
//   Pusat = dibayarkan owner, cash atau transfer, memakai uang toko yang
//       dititipkan ke owner -> field `tfPusat`
// Mulai Jan 2027 yang pertama mengurangi kas Operasional dan Stok (lib/arusKas.js),
// yang dari pusat mengurangi uang toko di tangan owner (lib/uangToko.js).
//
// Rekapnya `rekapOperasional/{kodeToko}_{YYYY-MM}`: { kodeToko, bulan, [id]:
// { tanggal, cash, pusat, kategori } }, mulai Jan 2027, ditulis dalam transaction
// yang sama dengan catatannya. Jadi hitungan kas cukup membaca 1 dokumen sebulan.
import { db } from '@/lib/firebase'
import { AKUN_STOK, hitungStokAda } from '@/lib/stok'
import { collection, doc, runTransaction } from 'firebase/firestore'

export const MULAI_OPERASIONAL = '2027-01'
export const NAMA_KAS_OPS = 'Operasional dan Stok'
export const DIBAYAR = { toko: 'Cash O&S', pusat: 'Pusat' } // O&S = NAMA_KAS_OPS
const angka = (x) => Number(x) || 0

// Bagian yang dibayar toko; sisanya dari pusat.
export const bagianCash = (b) => (angka(b.jumlah) < 0 ? Math.max(angka(b.cash), angka(b.jumlah)) : Math.min(angka(b.cash), angka(b.jumlah)))
// 'toko' | 'pusat' | '' (belum dicatat, atau catatan lama yang terbagi dua)
export const dibayarDari = (b) => {
  const cash = angka(b.cash), pusat = angka(b.tfPusat)
  return cash && !pusat ? 'toko' : pusat && !cash ? 'pusat' : ''
}
export const isiDibayar = (dari, jumlah) => ({ cash: dari === 'toko' ? jumlah : 0, tfPusat: dari === 'pusat' ? jumlah : 0 })
// Tebakan awal menurut kategorinya: tagihan rutin & rekening biasanya dari pusat.
export const dibayarBawaan = (k) => (k?.frekuensi && k.frekuensi !== 'Harian / Dadakan') || k?.grup === 'Keuangan' || ['Stok Sparepart', 'Iklan Online'].includes(k?.nama || k?.kategori) ? 'pusat' : 'toko'

// Kategori yang boleh dicatat akun toko: bukan urusan rekening & tagihan tahunan owner.
export const kategoriToko = (k) => k.grup !== 'Keuangan' && k.frekuensi !== 'Rutin Tahunan'

// `nonTunai: true` = beban bulanan dari uang yang sudah dibayar sebelumnya (sewa
// setahun yang dibagi per bulan): masuk profit, tapi tidak mengurangi kas mana pun.
const idRekap = (b) => (!b?.nonTunai && b?.tanggal?.slice(0, 7) >= MULAI_OPERASIONAL && b.kodeToko ? `${b.kodeToko}_${b.tanggal.slice(0, 7)}` : '')

// lama = catatan sebelum diubah (null = baru). data = field yang ditulis (null = hapus).
// ikut = { ref, ubah(isi, idCatatan) } dokumen lain yang berubah bersamaan (lib/retur.js).
export async function simpanBiaya(lama, data, ikut) {
  const ref = lama ? doc(db, 'biayaOperasional', lama.id) : doc(collection(db, 'biayaOperasional'))
  const baru = data && { ...lama, ...data }
  await runTransaction(db, async (tx) => {
    const isi = {}
    const stok = baru && (baru.akun === AKUN_STOK || lama?.akun === AKUN_STOK)
    const terkini = stok && lama ? (await tx.get(ref)).data() : null
    const isiIkut = ikut && ikut.ubah((await tx.get(ikut.ref)).data(), ref.id)
    const tulis = stok ? { ...data, stokAda: baru.akun === AKUN_STOK && hitungStokAda({ ...terkini, ...data }) } : data
    for (const id of new Set([idRekap(lama), idRekap(baru)])) {
      if (!id) continue
      const snap = await tx.get(doc(db, 'rekapOperasional', id))
      isi[id] = snap.exists() ? snap.data() : {}
    }
    if (idRekap(lama)) delete isi[idRekap(lama)][ref.id]
    if (idRekap(baru)) {
      const cash = bagianCash(baru)
      isi[idRekap(baru)] = {
        ...isi[idRekap(baru)], kodeToko: baru.kodeToko, bulan: baru.tanggal.slice(0, 7),
        [ref.id]: { tanggal: baru.tanggal, cash, pusat: angka(baru.jumlah) - cash, kategori: baru.kategori || '' },
      }
    }
    if (!data) tx.delete(ref)
    else if (lama) tx.update(ref, tulis)
    else tx.set(ref, tulis)
    if (isiIkut) tx.update(ikut.ref, isiIkut)
    Object.entries(isi).forEach(([id, d]) => tx.set(doc(db, 'rekapOperasional', id), d))
  })
}
