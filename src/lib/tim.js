// Siapa orang toko, siapa orang pusat (permintaan owner, 2 Jan 2027).
//
// Pusat = Massive Indonesia, manajemen milik owner (direkturnya). Q-TECH Service &
// Massive Service Batursari = merk / tempat konversi ciptaannya. Profit milik
// Massive; toko hanya punya "hasil toko".
//
// Toko hanya wadah mencari profit: bahannya pekerjaan service, alat konversinya
// teknisi (termasuk helper yang ikut mengerjakan). Selain itu — CS, kepala toko,
// marketing, owner — utusan tim pusat; gajinya, stok, alat & operasional adalah
// fasilitas pendukung dari pusat. Ditentukan dari jabatannya.
import { masihBuka } from '@/lib/tokoAktif'

const JABATAN_TOKO = ['Teknisi', 'Helper']
export const PUSAT = 'Massive Indonesia'
export const NAMA_TOKO = { QT: 'Q-TECH Service', BTM: 'Massive Service Batursari' }
// Kode satu-satunya toko yang buka ('' kalau lebih dari satu).
const buka = Object.keys(NAMA_TOKO).filter(masihBuka)
export const TOKO_TUNGGAL = buka.length === 1 ? buka[0] : ''
export const namaToko = (kode) => NAMA_TOKO[kode] || kode || 'Toko'
export const timDari = (k) => (JABATAN_TOKO.includes(String(k?.jabatan || '').trim()) ? 'toko' : 'pusat')
// Nama tempat ia bekerja: Massive Indonesia, atau tokonya.
export const tempatKerja = (k) => (timDari(k) === 'pusat' ? PUSAT : namaToko(k?.kodeToko))
