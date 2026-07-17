// Project Firebase "Hot" — database utama yang dipakai untuk operasional
// sehari-hari (garapan aktif, kas, setoran, master data karyawan/kategori/
// toko, dst). Diekspor sebagai `db` (nama yang sudah dipakai di HAMPIR SEMUA
// halaman aplikasi) supaya seluruh halaman otomatis membaca/menulis ke
// project Hot ini tanpa perlu diubah satu-satu.
//
// Riwayat: sebelumnya file ini berisi config project lama
// (massive-service-indonesia). Karena project itu makin lama makin besar
// datanya dan sering kena limit kuota baca harian, per Juli 2026 project itu
// perannya dipersempit jadi arsip saja (lihat firebase-cold.js, `dbCold`),
// sementara data yang aktif dipakai sehari-hari pindah ke project Hot ini.
// Data finished/selesai tahun berjalan ada di project Warm (firebase-warm.js,
// `dbWarm`).
import { initializeApp } from 'firebase/app'
import { getFirestore } from 'firebase/firestore'

const firebaseConfig = {
  apiKey: "AIzaSyCQbZ3v_7vtd3fUkKqNRK_0KCepEI_RpCs",
  authDomain: "massive-indonesia-hot.firebaseapp.com",
  projectId: "massive-indonesia-hot",
  storageBucket: "massive-indonesia-hot.firebasestorage.app",
  messagingSenderId: "341106994883",
  appId: "1:341106994883:web:c6bb586907a5c4665ffc76",
  measurementId: "G-CZFP8T988M",
}

const app = initializeApp(firebaseConfig)
export const db = getFirestore(app)
// Alias — dipakai di kode-kode baru yang sengaja ingin eksplisit menyebut
// "ini database Hot" (misalnya di halaman Garansi Berjalan/Habis yang perlu
// baca dari lebih dari 1 tier sekaligus). Instance-nya sama persis dengan
// `db` di atas, cuma nama beda supaya kode lebih mudah dibaca.
export const dbHot = db
