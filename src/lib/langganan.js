// Langganan = yang dibayar di depan untuk jangka waktu tertentu: ruko, wifi, domain,
// UnlockTool, Borneo Schematic, Claude, dll (permintaan owner, 1 Jan 2027).
// Disimpan di `biayaOperasional`, kategori 'Langganan', sub = namanya.
//   Sampai 1 bulan  : satu catatan, langsung jadi beban di hari itu.
//   Lebih dari 1 bln: satu catatan bayar (akun 'Dibayar di muka', uangnya keluar) +
//                     satu catatan `amortisasi` per bulan (jumlah 0, nonTunai) yang
//                     menjadikannya beban sedikit demi sedikit (lib/akunOperasional.js).
// Semua catatan satu langganan punya `langgananKode` yang sama. Catatan bayarnya
// menyimpan langgananMulai & langgananSampai (ISO), langgananLama { n, satuan },
// langgananHarga — dipakai daftar aktif & pengingat di halaman Langganan.
import { db } from '@/lib/firebase'
import { AKUN_DIMUKA } from '@/lib/akunOperasional'
import { isiDibayar, simpanBanyakBiaya } from '@/lib/operasional'
import { arrayUnion, collection, doc, getDocs, query, updateDoc, where } from 'firebase/firestore'

export const KATEGORI_LANGGANAN = 'Langganan'
const ISI_KATEGORI = { frekuensi: 'Harian / Dadakan', grup: 'Tagihan', kategori: KATEGORI_LANGGANAN }
export const SATUAN = { jam: 'jam', hari: 'hari', bulan: 'bulan' }
export const LAMA_JAM = [[4, 'jam'], [5, 'jam'], [6, 'jam']]
export const LAMA_BULAN = [[1, 'bulan'], [3, 'bulan'], [6, 'bulan'], [12, 'bulan']]
const HARI = 86400e3

// Sewa ruko tetap punya baris sendiri di profit.
export const akunLangganan = (nama) => (/^ruko/i.test(nama) ? 'Sewa' : 'Langganan')
const tambahBulan = (tanggal, n) => {
  const [y, m, d] = tanggal.split('-').map(Number)
  const akhir = new Date(Date.UTC(y, m - 1 + n + 1, 0)).getUTCDate()
  return new Date(Date.UTC(y, m - 1 + n, Math.min(d, akhir))).toISOString().slice(0, 10)
}
const iso = (tanggal, jam) => new Date(Date.parse(`${tanggal}T${jam}:00+07:00`)).toISOString()
// 12 bulan dari 1 Sep berakhir 31 Agu pukul 23.59.
export const hitungSampai = (tanggal, jam, { n, satuan }) => {
  if (satuan === 'jam') return new Date(Date.parse(iso(tanggal, jam)) + n * 3600e3).toISOString()
  const habis = satuan === 'hari' ? new Date(Date.parse(`${tanggal}T00:00:00Z`) + n * HARI).toISOString().slice(0, 10) : tambahBulan(tanggal, n)
  return new Date(Date.parse(iso(habis, '00:00')) - 60e3).toISOString()
}
export const labelLama = (l) => (l ? `${l.n} ${SATUAN[l.satuan]}` : '')
export const sisaHari = (b) => Math.ceil((Date.parse(b.langgananSampai) - Date.now()) / HARI)
export const bebanPerBulan = (b) => (b.langgananLama?.satuan === 'bulan' ? Math.round((b.langgananHarga || 0) / b.langgananLama.n) : 0)
// Diingatkan 30 hari sebelum habis untuk ruko, 7 hari untuk yang lain. Hitungan jam tidak.
export const perluDiperpanjang = (b) => b.langgananLama?.satuan !== 'jam' && sisaHari(b) <= (akunLangganan(b.sub) === 'Sewa' ? 30 : 7)

// Yang masih jalan + yang baru habis (14 hari) supaya yang lupa diperpanjang terlihat.
export const kueriLangganan = () => query(collection(db, 'biayaOperasional'), where('langgananSampai', '>', new Date(Date.now() - 14 * HARI).toISOString()))
// Hanya catatan terbaru per nama & toko; hitungan jam yang sudah habis dibuang.
export const susunLangganan = (daftar) => {
  const m = {}
  daftar.forEach((b) => {
    if (b.langgananLama?.satuan === 'jam' && Date.parse(b.langgananSampai) <= Date.now()) return
    const k = `${b.kodeToko}|${b.sub}`
    if (!m[k] || m[k].langgananSampai < b.langgananSampai) m[k] = b
  })
  return Object.values(m).sort((a, b) => a.langgananSampai.localeCompare(b.langgananSampai))
}

export async function catatLangganan({ nama, kodeToko, lama, harga, tanggal, jam, dibayar, keterangan, olehToko }) {
  const kode = `L${Date.now().toString(36)}${Math.random().toString(36).slice(2, 6)}`
  const akun = akunLangganan(nama)
  const panjang = lama.satuan === 'bulan' && lama.n > 1
  const dasar = { ...ISI_KATEGORI, sub: nama, kodeToko, langgananKode: kode }
  const bayar = {
    ...dasar, akun: panjang ? AKUN_DIMUKA : akun, jumlah: harga, ...isiDibayar(dibayar, harga), tanggal,
    keterangan: [labelLama(lama), keterangan?.trim()].filter(Boolean).join(' · '), langgananLama: lama, langgananHarga: harga,
    langgananMulai: iso(tanggal, lama.satuan === 'jam' ? jam : '00:00'), langgananSampai: hitungSampai(tanggal, jam, lama), ...(olehToko ? { olehToko: true } : {}),
  }
  const rata = Math.floor(harga / lama.n)
  const bulanan = !panjang ? [] : Array.from({ length: lama.n }, (_, i) => ({
    ...dasar, akun, jumlah: 0, cash: 0, tfPusat: 0, nonTunai: true, amortisasi: rata + (i < harga - rata * lama.n ? 1 : 0),
    tanggal: i ? `${tambahBulan(`${tanggal.slice(0, 7)}-01`, i)}` : tanggal, keterangan: `Jatah bulan ke-${i + 1} dari ${lama.n}`,
  }))
  await simpanBanyakBiaya([bayar, ...bulanan].map((data) => ({ lama: null, data })))
}

// Menghapus catatan bayarnya beserta semua jatah bulanannya.
export async function hapusLangganan(b) {
  const semua = b.langgananKode
    ? (await getDocs(query(collection(db, 'biayaOperasional'), where('langgananKode', '==', b.langgananKode)))).docs.map((d) => ({ ...d.data(), id: d.id })) : [b]
  await simpanBanyakBiaya(semua.map((lama) => ({ lama, data: null })))
}

// Nama yang bisa dipilih = sub kategori Langganan.
export async function muatNamaLangganan() {
  const k = (await getDocs(query(collection(db, 'kategoriOperasional'), where('nama', '==', KATEGORI_LANGGANAN)))).docs[0]
  return { id: k?.id || '', nama: k?.data().sub || [] }
}
export const tambahNamaLangganan = (id, nama) => updateDoc(doc(db, 'kategoriOperasional', id), { sub: arrayUnion(nama) })
