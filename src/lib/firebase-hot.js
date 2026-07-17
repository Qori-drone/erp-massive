// Project Firebase "Hot" — garapan aktif (Masih Proses, Selesai Blm Diambil,
// Batal Blm Diambil). Project terpisah dari project lama (sekarang jadi
// "Cold", lihat src/lib/firebase.js) supaya kuota baca/tulis hariannya juga
// terpisah sendiri, tidak berbagi kuota dengan data lama.
import { initializeApp, getApps, getApp } from 'firebase/app'
import { getFirestore } from 'firebase/firestore'

const firebaseConfigHot = {
  apiKey: "AIzaSyCQbZ3v_7vtd3fUkKqNRK_0KCepEI_RpCs",
  authDomain: "massive-indonesia-hot.firebaseapp.com",
  projectId: "massive-indonesia-hot",
  storageBucket: "massive-indonesia-hot.firebasestorage.app",
  messagingSenderId: "341106994883",
  appId: "1:341106994883:web:c6bb586907a5c4665ffc76",
  measurementId: "G-CZFP8T988M",
}

// Dikasih nama "hot" (bukan default) karena app Firebase "Cold" (firebase.js)
// juga aktif diinisialisasi di aplikasi yang sama — initializeApp tanpa nama
// kedua akan bentrok kalau dipanggil lebih dari sekali tanpa nama unik.
const appHot = getApps().find((a) => a.name === 'hot') || initializeApp(firebaseConfigHot, 'hot')
export const dbHot = getFirestore(appHot)
