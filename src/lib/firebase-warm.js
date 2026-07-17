// Project Firebase "Warm" — garapan yang sudah tuntas tahun ini
// (Selesai/Batal, unit sudah diambil) + tab "Garansi Berjalan". Project
// terpisah dari Hot & Cold supaya kuota baca/tulis hariannya juga terpisah
// sendiri.
import { initializeApp, getApps, getApp } from 'firebase/app'
import { getFirestore } from 'firebase/firestore'

const firebaseConfigWarm = {
  apiKey: "AIzaSyCZ-KIpPqo_2tWsIpeI96B2Q20VxzYPQx0",
  authDomain: "massive-indonesia-warm.firebaseapp.com",
  projectId: "massive-indonesia-warm",
  storageBucket: "massive-indonesia-warm.firebasestorage.app",
  messagingSenderId: "197742454157",
  appId: "1:197742454157:web:e45e2a23ab35b8f48309c4",
  measurementId: "G-N80QNJMDKV",
}

// Dikasih nama "warm" (bukan default) supaya tidak bentrok dengan app
// Firebase "Hot" (firebase.js, default) & "Cold" (firebase-cold.js) yang
// juga aktif diinisialisasi di aplikasi yang sama.
const appWarm = getApps().find((a) => a.name === 'warm') || initializeApp(firebaseConfigWarm, 'warm')
export const dbWarm = getFirestore(appWarm)
