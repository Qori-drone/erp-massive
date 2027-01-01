// Kekayaan toko (permintaan owner, 1 Jan 2027): aset − liabilitas = ekuitas.
// Fungsi murni; datanya dikumpulkan halaman /kekayaan-toko.
// Uang yang dititipkan ke owner = aset lancar yang di tangannya − hutang toko
// (hutang dibayar lewat owner). Inventaris, stok & uang laci tidak ikut dititipkan.
import { bagianAkun } from '@/lib/akunOperasional'
import { namaStok, nilaiSisa, returMenunggu, sisaStok } from '@/lib/stok'
import { masihBuka } from '@/lib/tokoAktif'
import { tahunWIB } from '@/lib/tanggal'

const angka = (x) => Number(x) || 0
const jumlah = (l) => l.reduce((s, [, n]) => s + n, 0)

// Nilai satu aset sekarang: harga beli disusutkan rata menurut umur pakainya.
export const nilaiAset = (aset) => {
  if (!aset.nilaiBeli || !aset.umurPakai) return aset.nilaiBeli || 0
  const tahunBerjalan = tahunWIB()
  const usia = tahunBerjalan - (parseInt(aset.tahunBeli) || tahunBerjalan)
  return Math.round(aset.nilaiBeli * (1 - Math.min(usia / (parseInt(aset.umurPakai) || 1), 1)))
}

// Uang toko di tangan owner − sisa KUR + saldo KUR yang ditahan BRI.
export const posisiTitipan = ({ saldo, kur, ditahan }) => ({ kur, ditahan: kur ? ditahan : 0, total: saldo - kur + (kur ? ditahan : 0) })

const baris = (label, rincian) => ({ label, rincian: rincian.filter(([, n]) => n), nilai: jumlah(rincian) })

// kas { susuk, belanja }, stok = catatan stok yang masih ada, saldoToko { nama: n },
// nanti = catatan bulan-bulan mendatang, dp [cash, nonCash] unit yang belum diambil.
export const hitungNeraca = ({ saldo, kur, ditahan, kas, stok, tempo = 0, saldoToko, nanti, aset, dp }) => {
  const dimuka = {}
  nanti.filter((b) => b.nonTunai || b.amortisasi).forEach((b) => bagianAkun(b).forEach(([a, n]) => {
    if (['Sewa', 'Langganan'].includes(a)) dimuka[b.sub || b.kategori] = (dimuka[b.sub || b.kategori] || 0) + n
  }))
  const perGrup = {}
  aset.filter((a) => masihBuka(a.lokasi)).forEach((a) => { perGrup[a.grup || 'Lainnya'] = (perGrup[a.grup || 'Lainnya'] || 0) + nilaiAset(a) * (angka(a.jumlah) || 1) })
  const titip = posisiTitipan({ saldo, kur, ditahan })
  // Uang yang bisa dipakai hari ini dipisah dari aset lancar lain (owner, 1 Jan 2027).
  const uang = [
    baris('Di tangan Anda', [['Uang Massive', Math.max(0, saldo)]]),
    baris('Di laci toko', [['Kas susuk', kas.susuk], ['Cash O&S (titipan Massive)', kas.belanja]]),
  ]
  // Stok dibeli & dimiliki pusat lewat O&S; toko memakai dulu, dibayar saat setoran
  // (owner, 2 Jan 2027). Yang sudah terpasang di unit yang belum diambil tetap milik
  // pusat sampai unitnya diambil pelanggan.
  const stokPusat = [
    baris('Stok sparepart', stok.flatMap((b) => [
      [`${namaStok(b)}${b.stokQty ? ` · ${sisaStok(b)}` : ''}`, nilaiSisa(b)],
      ...returMenunggu(b).map((r) => [`${namaStok(b)} · sedang diretur`, angka(r.nilai)]),
    ])),
    baris('Dipakai, unit belum diambil', [['Sparepart terpasang', tempo]]),
    baris('Saldo di toko sparepart', Object.entries(saldoToko)),
  ]
  const lancar = [
    baris('Saldo ditahan BRI', [['Cair setelah KUR lunas', titip.ditahan]]),
    baris('Langganan dibayar di muka', Object.entries(dimuka)),
  ]
  const tetap = [baris('Inventaris', Object.entries(perGrup).sort((a, b) => b[1] - a[1]))]
  const liabilitas = [
    baris('Sisa hutang KUR', [['KUR BRI', kur]]),
    baris('Hutang ke Anda', [['Massive memakai uang Anda', Math.max(0, -saldo)]]),
    baris('Pembayaran unit belum diambil', [['Cash', dp[0]], ['Non-cash', dp[1]]]),
  ]
  const total = (l) => l.reduce((s, b) => s + b.nilai, 0)
  const aktiva = total(uang) + total(stokPusat) + total(lancar) + total(tetap)
  return { uang, stokPusat, totalStok: total(stokPusat), lancar, tetap, liabilitas, totalUang: total(uang), totalLancar: total(lancar), totalTetap: total(tetap), totalAset: aktiva, totalLiabilitas: total(liabilitas), ekuitas: aktiva - total(liabilitas), titip: titip.total }
}
