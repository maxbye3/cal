import { initializeApp } from 'https://www.gstatic.com/firebasejs/11.10.0/firebase-app.js';
import { getAuth, GoogleAuthProvider, signInWithPopup, signOut, onAuthStateChanged } from 'https://www.gstatic.com/firebasejs/11.10.0/firebase-auth.js';
import { getFirestore, doc, runTransaction, serverTimestamp, getDocFromServer, onSnapshot } from 'https://www.gstatic.com/firebasejs/11.10.0/firebase-firestore.js';

const app = initializeApp({apiKey:'AIzaSyAYu4teVOnU2Hzg_ImPRGxMIiCu7gMOwQg',authDomain:'maxbye-b0852.firebaseapp.com',projectId:'maxbye-b0852',storageBucket:'maxbye-b0852.firebasestorage.app',messagingSenderId:'57012876259',appId:'1:57012876259:web:c028eede6f0ddaa015a6d6'});
const auth = getAuth(app), db = getFirestore(app), target = doc(db, 'calendar', 'calendar');
const operations = new Set();
const link = document.querySelector('#owner-login'), status = document.querySelector('#owner-status');
const categories = ['aiInvestment','quietMoment','exercised','countries','flossing','creatine','gettysburg','gettysburgComplete','burns','katakana','listening','kanji','pomodoro'];
let todoCounts = {}, todoEvents = [], todoCreatedAt = [], todosLoaded = false, unsubscribeTodos;
let data = {}, ready = false, busy = 0, generation = 0, unsubscribe;
const owner = user => user?.email?.toLowerCase() === 'maxbye@gmail.com' && user.emailVerified;
const emit = () => window.dispatchEvent(new Event('calendar:cloud'));
const message = text => { status.textContent = text; };
function renderAccount() {
  link.textContent = owner(auth.currentUser) ? 'sign out' : 'I am max';
  link.href = owner(auth.currentUser) ? '#sign-out' : '#sign-in';
}
function renderStatus() {
  renderAccount();
  document.body?.classList?.toggle('firebase-loading', !ready);
  message('');
}
function showError(error) {
  renderAccount();
  document.body?.classList?.toggle('firebase-loading', !ready);
  message(error.code === 'permission-denied' ? 'Firebase access denied.' : 'Could not connect to Firebase.');
}
function apply(value) { data = value || {}; ready = true; renderStatus(); emit(); }
window.CalendarCloud = {
  get signedIn() { return owner(auth.currentUser); },
  get loaded() { return ready; },
  get writable() { return owner(auth.currentUser) && ready && navigator.onLine && !busy; },
  read() {
    const dailyCounts = {...data.dailyCounts};
    for (const [date, count] of Object.entries(todoCounts)) dailyCounts[date] = {...dailyCounts[date], todo: count};
    return { todo: new Set(Object.keys(todoCounts)), ...Object.fromEntries(categories.map(key => [key,new Set(Object.entries(data.stamps?.[key] || {}).filter(([,earned]) => earned === true).map(([date]) => date))])), dailyCounts, kanjiStats: data.kanjiStats || {} };
  },
  entries() { return data.journalEntries || {}; },
  insights() {
    if (!ready) return null;
    const events = [...todoEvents];
    for (const session of Object.values(data.pomodoroSessions || {})) {
      if (!Number.isFinite(session?.completedAt) || session.completedAt <= 0 || session.workMinutes !== 45) continue;
      events.push({ kind: 'pomodoro', completedAt: session.completedAt, minutes: session.workMinutes });
    }
    return { completions: this.read(), entries: this.entries(), events, todoCreatedAt: [...todoCreatedAt], todosLoaded };
  },
  async saveEntry(date, text, expected = '') {
    if (!/^\d{4}-\d{2}-\d{2}$/.test(date) || typeof text !== 'string' || text.length > 50000) return false;
    return trackedWrite(current => {
      const saved = current.journalEntries?.[date] || '';
      if (saved === text) return null;
      if (saved !== expected) throw new Error('Entry changed on another device');
      return { journalEntries: { [date]: text } };
    });
  },
  capsules() {
    const saved = data.capsules || {};
    return { version: saved.version || 2, bestStreak: saved.bestStreak || 0, rewards: saved.rewards || {}, rewardCycles: saved.rewardCycles || {}, sushiWeeks: Array.isArray(saved.sushiWeeks) ? saved.sushiWeeks : Object.values(saved.sushiWeeks || {}) };
  },
  async checkin(category, date) {
    if (!['aiInvestment','quietMoment','exercised','countries','flossing','creatine'].includes(category) || !/^\d{4}-\d{2}-\d{2}$/.test(date)) return false;
    return trackedWrite(current => current.stamps?.[category]?.[date] === true ? null : { stamps: { [category]: { [date]: true } } });
  },
  async undoCheckin(category, date) {
    if (!['aiInvestment','quietMoment','exercised','countries','flossing','creatine'].includes(category) || !/^\d{4}-\d{2}-\d{2}$/.test(date)) return false;
    return trackedWrite(current => current.stamps?.[category]?.[date] === true
      ? { stamps: { [category]: { [date]: false } } } : null);
  },
  async saveCapsules(value) {
    return trackedWrite(current => {
      const incoming = window.CalendarBackup.snapshot({ ...window.CalendarCloud.read(), dailyCounts: {} }, { getItem: () => JSON.stringify(value) });
      const merged = window.CalendarBackup.merge(current, incoming).capsules;
      merged.version = 2;
      return JSON.stringify(current.capsules || {}) === JSON.stringify(merged) ? null : { capsules: merged };
    });
  },
};
function trackedWrite(patch) {
  const operation = write(patch).catch(error => { showError(error); return false; });
  operations.add(operation);
  void operation.then(() => operations.delete(operation));
  return operation;
}
const learn = document.querySelector('.go-learn');
learn?.addEventListener('click', async event => {
  if (!operations.size) return;
  event.preventDefault();
  let saved = true;
  while (operations.size) saved = (await Promise.all([...operations])).every(Boolean) && saved;
  if (saved) location.assign(learn.href);
});
async function write(patch) {
  if (!owner(auth.currentUser) || !ready || !navigator.onLine) { renderStatus(); return false; }
  const token = generation, uid = auth.currentUser.uid;
  busy++; renderStatus(); window.dispatchEvent(new Event('calendar:cloud-status'));
  try {
    await runTransaction(db, async transaction => {
      const current = await transaction.get(target);
      if (token !== generation || auth.currentUser?.uid !== uid || !owner(auth.currentUser)) throw new Error('Account changed');
      const changes = patch(current.data() || {});
      if (changes) transaction.set(target, { ...changes, updatedAt: serverTimestamp() }, { merge: true });
    });
    // Confirm against the server; device state never becomes a successful save by itself.
    const confirmed = await getDocFromServer(target);
    if (token !== generation) return false;
    apply(confirmed.data());
    return true;
  } catch (error) { if (token === generation) showError(error); return false; }
  finally { busy--; if (token === generation) { if (ready && !busy && navigator.onLine && status.textContent === 'Saving…') renderStatus(); window.dispatchEvent(new Event('calendar:cloud-status')); } }
}
async function connect(user) {
  const token = ++generation;
  unsubscribe?.(); unsubscribe = undefined; unsubscribeTodos?.(); unsubscribeTodos = undefined; todoCounts = {}; todoEvents = []; todoCreatedAt = []; todosLoaded = false; ready = false; data = {}; emit(); renderStatus();
  try {
    let snapshot = await getDocFromServer(target);
    if (token !== generation) return;
    apply(snapshot.data());
    unsubscribeTodos = onSnapshot(doc(db, 'sharedTodos', 'tasks'), { includeMetadataChanges: true }, snapshot => {
      if (token !== generation || snapshot.metadata.hasPendingWrites || snapshot.metadata.fromCache) return;
      todoCounts = {}; todoEvents = []; todoCreatedAt = [];
      const items = snapshot.data()?.items;
      todosLoaded = Array.isArray(items);
      for (const task of Array.isArray(items) ? items : []) {
        if (typeof task?.createdAt === 'string' && Number.isFinite(Date.parse(task.createdAt))) todoCreatedAt.push(Date.parse(task.createdAt));
        if (task?.done !== true || typeof task.completedAt !== 'string' || !Number.isFinite(Date.parse(task.completedAt))) continue;
        const completed = new Date(task.completedAt);
        const date = `${completed.getFullYear()}-${String(completed.getMonth() + 1).padStart(2, '0')}-${String(completed.getDate()).padStart(2, '0')}`;
        todoCounts[date] = (todoCounts[date] || 0) + 1;
        todoEvents.push({ kind: 'todo', completedAt: completed.getTime(), label: typeof task.text === 'string' ? task.text : '' });
      }
      const status = document.querySelector('#todo-status');
      if (status) status.textContent = '';
      emit();
    }, () => {
      if (token !== generation) return;
      todoCounts = {}; todoEvents = []; todoCreatedAt = []; todosLoaded = false;
      const status = document.querySelector('#todo-status');
      if (status) status.textContent = 'Could not load completed tasks. Reconnect to try again.';
      emit();
    });
    unsubscribe = onSnapshot(target, { includeMetadataChanges: true }, snapshot => {
      if (token !== generation || snapshot.metadata.hasPendingWrites || snapshot.metadata.fromCache) return;
      apply(snapshot.data());
    }, error => { if (token === generation) { ready = false; showError(error); emit(); } });
  } catch (error) { if (token === generation) { ready = false; showError(error); emit(); } }
}
link.addEventListener('click', async event => {
  event.preventDefault();
  try {
    if (owner(auth.currentUser)) {
      while (operations.size) await Promise.all([...operations]);
      await signOut(auth);
      return;
    }
    const provider = new GoogleAuthProvider();
    provider.setCustomParameters({ prompt: 'select_account', login_hint: 'maxbye@gmail.com' });
    await signInWithPopup(auth, provider);
  } catch (error) { showError(error); }
});
onAuthStateChanged(auth, connect, error => { generation++; ready = false; data = {}; todoCounts = {}; todoEvents = []; todoCreatedAt = []; todosLoaded = false; unsubscribeTodos?.(); unsubscribe?.(); showError(error); emit(); });
window.addEventListener('offline', () => { renderStatus(); emit(); });
window.addEventListener('online', () => { void connect(auth.currentUser); });
