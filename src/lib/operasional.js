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
// Salinan lengkapnya per bulan: lib/operasionalBulanan.js.
import { db } from '@/lib/firebase'
import { AKUN_STOK, BELUM_BERES, hitungStokAda } from '@/lib/stok'
import { tulisBulanan } from '@/lib/operasionalBulanan'
import { collection, doc, runTransaction } from 'firebase/firestore'

export const MULAI_OPERASIONAL = '2027-01'
export const NAMA_KAS_OPS = 'Operasional dan Stok'
export const DIBAYAR = { toko: 'Cash O&S', pusat: 'Massive' } // O&S = NAMA_KAS_OPS
const angka = (x) => Number(x) || 0

// Bagian yang dibayar toko; sisanya dari pusat.
export const bagianCash = (b) => (angka(b.jumlah) < 0 ? Math.max(angka(b.cash), angka(b.jumlah)) : Math.min(angka(b.cash), angka(b.jumlah)))
// 'toko' | 'pusat' | '' (belum dicatat, atau catatan lama yang terbagi dua)
export const dibayarDari = (b) => {
  const cash = angka(b.cash), pusat = angka(b.tfPusat)
  return cash && !pusat ? 'toko' : pusat && !cash ? 'pusat' : ''
}
export const isiDibayar = (dari, jumlah) => ({ cash: dari === 'toko' ? jumlah : 0, tfPusat: dari === 'pusat' ? jumlah : 0 })
export const SUB_STNK = 'STNK & Plat' // tagihan tahunan motor, dibayar pusat
// Tebakan awal menurut kategorinya: tagihan rutin & rekening biasanya dari pusat.
export const dibayarBawaan = (k) => (k?.frekuensi && k.frekuensi !== 'Harian / Dadakan') || k?.grup === 'Keuangan' || ['Stok Sparepart', 'Iklan Online'].includes(k?.nama || k?.kategori) || k?.sub === SUB_STNK ? 'pusat' : 'toko'

// Kategori yang boleh dicatat akun toko: bukan urusan rekening & tagihan tahunan owner.
export const kategoriToko = (k) => k.grup !== 'Keuangan' && k.frekuensi !== 'Rutin Tahunan'

// `nonTunai: true` = beban bulanan dari uang yang sudah dibayar sebelumnya (sewa
// setahun yang dibagi per bulan): masuk profit, tapi tidak mengurangi kas mana pun.
const idRekap = (b) => (!b?.nonTunai && b?.tanggal?.slice(0, 7) >= MULAI_OPERASIONAL && b.kodeToko ? `${b.kodeToko}_${b.tanggal.slice(0, 7)}` : '')

// Selain cash & tfPusat, belanja stok bisa dibayar (minus = uangnya kembali lewat):
//   saldo + saldoToko — uang pusat yang dititipkan di toko sparepart (refund "nyaldo").
//   tukar             — nilai barang retur yang ditukar; tidak ada uang bergerak.
// Keduanya tidak mengurangi cash maupun uang pusat yang dipegang owner. Saldo per
// toko sparepart: satu dokumen `saldoSparepart/{kodeToko}` { catatan: { [idBiaya]:
// { toko, nominal (+ masuk / - dipakai), tanggal, ket } } }.
export const saldoPerToko = (d) => Object.values(d?.catatan || {}).reduce((m, x) => ({ ...m, [x.toko]: (m[x.toko] || 0) + angka(x.nominal) }), {})

// Beberapa catatan sekaligus dalam satu transaksi. daftar: [{ lama, data }] —
// lama = catatan sebelum diubah (null = baru), data = field yang ditulis (null = hapus).
// ikut = { ref, ubah(isi, idCatatan, semuaId) } dokumen lain yang berubah bersamaan (lib/retur.js).
export async function simpanBanyakBiaya(daftar, ikut) {
  // dicatat = waktu pencatatan, dipakai mengurutkan catatan di hari yang sama.
  const kini = Date.now()
  const isian = daftar.map(({ lama, data: isi }, i) => ({ lama, data: isi && !lama ? { ...isi, dicatat: new Date(kini + i).toISOString() } : isi })).map(({ lama, data }) => ({
    lama, data, ref: lama ? doc(db, 'biayaOperasional', lama.id) : doc(collection(db, 'biayaOperasional')), baru: data && { ...lama, ...data },
  }))
  await runTransaction(db, async (tx) => {
    const rekap = {}
    const saldo = {}
    for (const x of isian) {
      const stok = x.baru?.akun === AKUN_STOK || x.lama?.akun === AKUN_STOK
      const terkini = stok && x.lama ? (await tx.get(x.ref)).data() : null
      // Sparepart lama dari klaim yang masih menunggu retur boleh dibatalkan (lib/klaim.js).
      const batalKlaim = Object.values(terkini?.stokRetur || {}).every((r) => r.klaim && BELUM_BERES.includes(r.status))
      if (!x.data && terkini && (Object.keys(terkini.stokPakai || {}).length || !batalKlaim)) throw new Error('Barangnya sudah dipakai atau diretur, jadi tidak bisa dibatalkan.')
      x.tulis = stok && x.data ? { ...x.data, stokAda: x.baru.akun === AKUN_STOK && hitungStokAda({ ...terkini, ...x.data }) } : x.data
      for (const id of [idRekap(x.lama), idRekap(x.baru)]) {
        if (!id || rekap[id]) continue
        const snap = await tx.get(doc(db, 'rekapOperasional', id))
        rekap[id] = snap.exists() ? snap.data() : {}
      }
      for (const b of [x.lama, x.baru]) {
        if (!b?.saldo || saldo[b.kodeToko]) continue
        saldo[b.kodeToko] = (await tx.get(doc(db, 'saldoSparepart', b.kodeToko))).data() || { kodeToko: b.kodeToko, catatan: {} }
      }
    }
    const isiIkut = ikut && ikut.ubah((await tx.get(ikut.ref)).data(), isian[0].ref.id, isian.map((x) => x.ref.id))
    for (const { lama, baru, ref } of isian) {
      if (idRekap(lama)) delete rekap[idRekap(lama)][ref.id]
      if (idRekap(baru)) {
        const cash = bagianCash(baru)
        rekap[idRekap(baru)] = {
          ...rekap[idRekap(baru)], kodeToko: baru.kodeToko, bulan: baru.tanggal.slice(0, 7),
          [ref.id]: { tanggal: baru.tanggal, cash, pusat: angka(baru.jumlah) - cash - angka(baru.saldo) - angka(baru.tukar), kategori: baru.kategori || '', ...(baru.dicatat ? { dicatat: baru.dicatat } : {}) },
        }
      }
      if (lama?.saldo) delete saldo[lama.kodeToko].catatan[ref.id]
      if (baru?.saldo) saldo[baru.kodeToko].catatan[ref.id] = { toko: baru.saldoToko, nominal: -baru.saldo, tanggal: baru.tanggal, ket: baru.keterangan || '', dicatat: baru.dicatat || '' }
    }
    Object.values(saldo).forEach((d) => Object.entries(saldoPerToko(d)).forEach(([toko, n]) => {
      if (n < 0) throw new Error(`Saldo di ${toko} tidak cukup (kurang Rp ${(-n).toLocaleString('id-ID')}).`)
    }))
    isian.forEach(({ lama, data, ref, tulis }) => {
      if (!data) tx.delete(ref)
      else if (lama) tx.update(ref, tulis)
      else tx.set(ref, tulis)
    })
    tulisBulanan(tx, isian.map(({ lama, baru, ref }) => ({ id: ref.id, lama, baru })))
    if (isiIkut) tx.update(ikut.ref, isiIkut)
    Object.entries(rekap).forEach(([id, d]) => tx.set(doc(db, 'rekapOperasional', id), d))
    Object.entries(saldo).forEach(([id, d]) => tx.set(doc(db, 'saldoSparepart', id), d))
  })
}
export const simpanBiaya = (lama, data, ikut) => simpanBanyakBiaya([{ lama, data }], ikut)
