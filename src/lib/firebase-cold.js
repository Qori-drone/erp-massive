// Project Firebase "Cold" — arsip garapan lama (tahun-tahun sebelumnya,
// Selesai/Batal, di luar tahun berjalan). Ini project Firebase yang sudah
// ada sejak awal (dulu diekspor sebagai `db` dari firebase.js); sekarang
// perannya dipersempit jadi arsip saja. Sifatnya read-only dari sisi
// aplikasi — kalau ada transaksi arsip yang butuh diedit lagi, alurnya
// disalin dulu ke Hot, diedit di sana, baru dikirim balik.
import { initializeApp, getApps } from 'firebase/app'
import { getFirestore } from 'firebase/firestore'

const firebaseConfigCold = {
  apiKey: "AIzaSyBHmeX3dC66nSYGdoXVZsbUZyZEIJLT8vI",
  authDomain: "massive-service-indonesia.firebaseapp.com",
  projectId: "massive-service-indonesia",
  storageBucket: "massive-service-indonesia.firebasestorage.app",
  messagingSenderId: "340079500691",
  appId: "1:340079500691:web:7f608a3e50bb6086171c66",
}

// Dikasih nama "cold" (bukan default) supaya tidak bentrok dengan app
// Firebase "Hot" (firebase.js, default) & "Warm" (firebase-warm.js) yang
// juga aktif diinisialisasi di aplikasi yang sama.
const appCold = getApps().find((a) => a.name === 'cold') || initializeApp(firebaseConfigCold, 'cold')
export const dbCold = getFirestore(appCold)
