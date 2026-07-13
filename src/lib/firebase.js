import { initializeApp } from 'firebase/app'
import { getFirestore } from 'firebase/firestore'

const firebaseConfig = {
  apiKey: "AIzaSyBHmeX3dC66nSYGdoXVZsbUZyZEIJLT8vI",
  authDomain: "massive-service-indonesia.firebaseapp.com",
  projectId: "massive-service-indonesia",
  storageBucket: "massive-service-indonesia.firebasestorage.app",
  messagingSenderId: "340079500691",
  appId: "1:340079500691:web:7f608a3e50bb6086171c66"
}

const app = initializeApp(firebaseConfig)
export const db = getFirestore(app)