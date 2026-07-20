import { initializeApp, getApps } from 'firebase/app'
import { getFirestore } from 'firebase/firestore'

// Project Firebase terpisah khusus data "Kontrol Medsos" (bukan project ERP
// massive-service-indonesia). Dipakai bersama oleh halaman "Postingan FB" di
// sini dan aplikasi Kontrol Medsos yang berjalan sendiri.
const firebaseConfigMedsos = {
  apiKey: "AIzaSyBeyikEFA6qdgWwjhJfdjgNEaEDMjul30U",
  authDomain: "qtech-medsos-control.firebaseapp.com",
  projectId: "qtech-medsos-control",
  storageBucket: "qtech-medsos-control.firebasestorage.app",
  messagingSenderId: "605804503865",
  appId: "1:605804503865:web:d1cc215765bbea0d2e3ee8",
}

// Diberi nama app terpisah ("medsos") supaya tidak bentrok dengan app default
// Firebase milik ERP yang sudah diinisialisasi di lib/firebase.js.
const appMedsos = getApps().find((a) => a.name === 'medsos')
  || initializeApp(firebaseConfigMedsos, 'medsos')

export const dbMedsos = getFirestore(appMedsos)
