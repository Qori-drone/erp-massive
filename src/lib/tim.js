// Siapa orang toko, siapa orang pusat (permintaan owner, 2 Jan 2027).
//
// Toko hanya wadah mencari profit: bahannya pekerjaan service, alat konversinya
// teknisi (termasuk helper yang ikut mengerjakan). Selain itu — CS, kepala toko,
// marketing, owner — utusan tim pusat; gajinya, stok, alat & operasional adalah
// fasilitas pendukung dari pusat. Ditentukan dari jabatannya.
const JABATAN_TOKO = ['Teknisi', 'Helper']
export const TIM = { toko: 'Teknisi (toko)', pusat: 'Tim pusat' }
export const timDari = (k) => (JABATAN_TOKO.includes(String(k?.jabatan || '').trim()) ? 'toko' : 'pusat')
