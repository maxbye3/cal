import { initializeApp } from 'https://www.gstatic.com/firebasejs/11.10.0/firebase-app.js';
import { getAuth, GoogleAuthProvider, signInWithPopup, onAuthStateChanged } from 'https://www.gstatic.com/firebasejs/11.10.0/firebase-auth.js';
import { getFirestore, doc, runTransaction, serverTimestamp } from 'https://www.gstatic.com/firebasejs/11.10.0/firebase-firestore.js';

const app = initializeApp({apiKey:'AIzaSyAYu4teVOnU2Hzg_ImPRGxMIiCu7gMOwQg',authDomain:'maxbye-b0852.firebaseapp.com',projectId:'maxbye-b0852',storageBucket:'maxbye-b0852.firebasestorage.app',messagingSenderId:'57012876259',appId:'1:57012876259:web:c028eede6f0ddaa015a6d6'});
const auth = getAuth(app);
const db = getFirestore(app);
const target = doc(db, 'calendar', 'calendar');
const button = document.querySelector('#upload-calendar');
const status = document.querySelector('#upload-status');
let busy = false;
const owner = user => user?.email?.toLowerCase() === 'maxbye@gmail.com' && user.emailVerified;

onAuthStateChanged(auth, () => { if (!busy) button.disabled = false; }, () => {
  button.disabled = false;
  status.textContent = 'Sign-in unavailable. Reload to retry.';
});

button.addEventListener('click', async () => {
  if (busy) return;
  if (!navigator.onLine) { status.textContent = 'Connect to the internet, then try again.'; return; }
  busy = true;
  button.disabled = true;
  try {
    let user = auth.currentUser;
    if (!owner(user)) {
      status.textContent = 'Sign in with maxbye@gmail.com.';
      const provider = new GoogleAuthProvider();
      provider.setCustomParameters({ prompt: 'select_account', login_hint: 'maxbye@gmail.com' });
      user = (await signInWithPopup(auth, provider)).user;
    }
    if (!owner(user)) { status.textContent = 'Use the verified maxbye@gmail.com account.'; return; }
    const snapshot = window.CalendarBackup.snapshot(window.CalendarHistory.read(), localStorage);
    const count = Object.values(snapshot.stamps).reduce((sum, days) => sum + Object.keys(days).length, 0);
    status.textContent = 'Uploading…';
    await runTransaction(db, async transaction => {
      const existing = await transaction.get(target);
      const merged = window.CalendarBackup.merge(existing.data(), snapshot);
      transaction.set(target, { ...merged, updatedAt: serverTimestamp() }, { merge: true });
    });
    status.textContent = `Uploaded ${count} stamps to Firebase.`;
  } catch (error) {
    if (error.code === 'permission-denied') status.textContent = 'Upload blocked. Publish the calendar Firestore rule, then retry.';
    else if (error.code === 'auth/popup-blocked') status.textContent = 'Allow the Google sign-in window, then retry.';
    else if (error.code === 'auth/popup-closed-by-user' || error.code === 'auth/cancelled-popup-request') status.textContent = 'Sign-in cancelled. Tap Upload calendar to retry.';
    else if (error.code === 'auth/unauthorized-domain') status.textContent = 'Add maxbye.co to Firebase Authentication’s authorized domains.';
    else status.textContent = 'Upload failed. Your local calendar is kept. Try again.';
  } finally {
    busy = false;
    button.disabled = false;
  }
});
