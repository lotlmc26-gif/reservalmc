// Firebase do projeto Reserva Mecânica
import { initializeApp } from "https://www.gstatic.com/firebasejs/10.8.0/firebase-app.js";
import { getAuth, setPersistence, browserLocalPersistence, signInWithEmailAndPassword, signOut, onAuthStateChanged } from "https://www.gstatic.com/firebasejs/10.8.0/firebase-auth.js";
import {
  getFirestore, collection, doc, getDoc, getDocs, setDoc, addDoc, deleteDoc,
  query, where, runTransaction, onSnapshot
} from "https://www.gstatic.com/firebasejs/10.8.0/firebase-firestore.js";

const firebaseConfig = {
  apiKey: "AIzaSyD51XN_6_0SDS_PAZT6TSjTv3Vtfc5oh3Q",
  authDomain: "reserva-mecanica.firebaseapp.com",
  projectId: "reserva-mecanica",
  storageBucket: "reserva-mecanica.firebasestorage.app",
  messagingSenderId: "1074908485316",
  appId: "1:1074908485316:web:8a0fed3ec11eadde36db91"
};
const app = initializeApp(firebaseConfig);
export const db = getFirestore(app);
export const auth = getAuth(app);
setPersistence(auth, browserLocalPersistence).catch(console.error);
export { signInWithEmailAndPassword, signOut, onAuthStateChanged, collection, doc, getDoc, getDocs, setDoc, addDoc, deleteDoc, query, where, runTransaction, onSnapshot };
