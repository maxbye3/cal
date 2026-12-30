import { initializeApp } from 'https://www.gstatic.com/firebasejs/11.10.0/firebase-app.js';
import { getAuth, GoogleAuthProvider, signInWithPopup, signOut, onAuthStateChanged } from 'https://www.gstatic.com/firebasejs/11.10.0/firebase-auth.js';
import { getFirestore, doc, setDoc, runTransaction, serverTimestamp, deleteField, getDocFromServer, onSnapshot } from 'https://www.gstatic.com/firebasejs/11.10.0/firebase-firestore.js';

const app = initializeApp({apiKey:'AIzaSyAYu4teVOnU2Hzg_ImPRGxMIiCu7gMOwQg',authDomain:'maxbye-b0852.firebaseapp.com',projectId:'maxbye-b0852',storageBucket:'maxbye-b0852.firebasestorage.app',messagingSenderId:'57012876259',appId:'1:57012876259:web:c028eede6f0ddaa015a6d6'});
const auth = getAuth(app), db = getFirestore(app), target = doc(db, 'calendar', 'calendar'), diary = doc(db, 'calendar', 'diary');
const operations = new Set();
const link = document.querySelector('#owner-login'), status = document.querySelector('#owner-status');
const manualCheckins = ['aiInvestment','quietMoment','exercised','countries','flossing','creatine', ...window.WeeklyCheckins.categories];
const categories = [...manualCheckins,'gettysburg','gettysburgComplete','burns','katakana','listening','kanji','pomodoro','solar'];
let todoCounts = {}, todoEvents = [], todoCreatedAt = [], todosLoaded = false, unsubscribeTodos;
const emptyMoods = Object.freeze({});
let diaryEntries = {}, weeklySummaries = {}, diaryMoods = emptyMoods, diaryReady = false, unsubscribeDiary;
let data = {}, ready = false, busy = 0, generation = 0, unsubscribe;
const owner = user => user?.email?.toLowerCase() === 'maxbye@gmail.com' && user.emailVerified;
let renderFrame;
function emit() {
  // Combine calendar, diary and task snapshots that arrive before the same paint.
  if (!ready) {
    if (renderFrame) window.cancelAnimationFrame(renderFrame);
    renderFrame = undefined;
    window.dispatchEvent(new Event('calendar:cloud'));
    return;
  }
  if (renderFrame) return;
  renderFrame = window.requestAnimationFrame(() => {
    renderFrame = undefined;
    window.dispatchEvent(new Event('calendar:cloud'));
  });
}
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
function burnsCompletedDays() {
  try {
    const records = JSON.parse(data.practiceState?.['burns-practice-v1']?.value || '{}')?.completions;
    return new Set(Array.isArray(records) ? records.map(record => record?.date) : []);
  } catch {
    return new Set();
  }
}
window.CalendarCloud = {
  get signedIn() { return owner(auth.currentUser); },
  get loaded() { return ready; },
  get canStamp() { return owner(auth.currentUser) && ready && navigator.onLine; },
  get writable() { return this.canStamp && !busy; },
  read() {
    const dailyCounts = {...data.dailyCounts};
    for (const [date, counts] of Object.entries(todoCounts)) dailyCounts[date] = {...dailyCounts[date], ...counts};
    return { todo: new Set(Object.keys(todoCounts)), ...Object.fromEntries(categories.map(key => [key,new Set(Object.entries(data.stamps?.[key] || {}).filter(([,earned]) => earned === true).map(([date]) => date))])), dailyCounts, kanjiStats: data.kanjiStats || {} };
  },
  get diaryReady() { return owner(auth.currentUser) && diaryReady; },
  entries() { return this.diaryReady ? diaryEntries : {}; },
  weeklySummary(date) {
    const summary = weeklySummaries[date];
    if (this.diaryReady && typeof summary === 'string') return summary;
  },
  moods() { return this.diaryReady ? diaryMoods : emptyMoods; },
  async saveMood(date, mood) {
    if (!this.diaryReady || !this.canStamp || !/^\d{4}-\d{2}-\d{2}$/.test(date)
      || !Number.isInteger(mood) || mood < 1 || mood > 5) return false;
    const parsed = new Date(date + 'T00:00:00');
    if (!Number.isFinite(+parsed) || parsed.getDate() !== Number(date.slice(-2)) || parsed > new Date()) return false;
    return trackedWrite(current => current.moods?.[date] === mood ? null : { moods: { [date]: mood } }, diary);
  },
  insights() {
    if (!ready) return null;
    const events = [...todoEvents];
    for (const session of Object.values(data.pomodoroSessions || {})) {
      if (!Number.isFinite(session?.completedAt) || session.completedAt <= 0 || session.workMinutes !== 45) continue;
      events.push({ kind: 'pomodoro', completedAt: session.completedAt, minutes: session.workMinutes });
    }
    return { completions: this.read(), burnsCompleted: burnsCompletedDays(), entries: this.entries(), events, todoCreatedAt: [...todoCreatedAt], todosLoaded, diaryReady: this.diaryReady };
  },
  async saveEntry(date, text, expected = '', weeklyEdit) {
    if (!this.diaryReady || !/^\d{4}-\d{2}-\d{2}$/.test(date) || typeof text !== 'string' || text.length > 50000) return false;
    return trackedWrite(current => {
      const saved = current.journalEntries?.[date] || '';
      const changes = {};
      if (saved !== text) {
        if (saved !== expected) throw new Error('Entry changed on another device');
        changes.journalEntries = { [date]: text };
      }
      if (weeklyEdit && current.weeklySummaries?.[date] !== weeklyEdit.value) {
        if (current.weeklySummaries?.[date] !== weeklyEdit.expected) throw new Error('Weekly summary changed on another device');
        changes.weeklySummaries = { [date]: weeklyEdit.value };
      }
      return Object.keys(changes).length ? changes : null;
    }, diary);
  },
  capsules() {
    const saved = data.capsules || {};
    return { version: saved.version || 2, bestStreak: saved.bestStreak || 0, rewards: saved.rewards || {}, rewardCycles: saved.rewardCycles || {}, sushiWeeks: Array.isArray(saved.sushiWeeks) ? saved.sushiWeeks : Object.values(saved.sushiWeeks || {}) };
  },
  checkin(category, date) { return saveStamp(category, date, true); },
  undoCheckin(category, date) { return saveStamp(category, date, false); },
  async saveCapsules(value) {
    return trackedWrite(current => {
      const incoming = window.CalendarBackup.snapshot({ ...window.CalendarCloud.read(), dailyCounts: {} }, { getItem: () => JSON.stringify(value) });
      const merged = window.CalendarBackup.merge(current, incoming).capsules;
      merged.version = 2;
      return JSON.stringify(current.capsules || {}) === JSON.stringify(merged) ? null : { capsules: merged };
    });
  },
};
async function saveStamp(category, date, earned) {
  if (!window.CalendarCloud.canStamp || !manualCheckins.includes(category) || !/^\d{4}-\d{2}-\d{2}$/.test(date)) return false;
  if ((data.stamps?.[category]?.[date] === true) === earned) return true;
  const patch = { stamps: { [category]: { [date]: earned } } };
  if (earned && window.WeeklyCheckins.categories.has(category)) {
    if (!Number.isFinite(Date.parse(date)) || new Date(date).toISOString().slice(0, 10) !== date) return false;
    const week = window.WeeklyCheckins.dates(date);
    let duplicate = false;
    const saved = await trackedWrite(current => {
      const stamps = current.stamps?.[category];
      duplicate = stamps?.[date] !== true && week.some(day => stamps?.[day] === true);
      return duplicate || stamps?.[date] === true ? null : patch;
    });
    return saved && !duplicate;
  }
  const token = generation;
  // Each stamp is an independent leaf. Firestore resolves the write on server acknowledgement.
  return track(setDoc(target, {
    ...patch, updatedAt: serverTimestamp()
  }, { merge: true }).then(() => {
    if (generation !== token || !ready) return false;
    data.stamps ??= {};
    data.stamps[category] ??= {};
    data.stamps[category][date] = earned;
    renderStatus();
    emit();
    return true;
  }).catch(error => {
    if (generation === token) showError(error);
    return false;
  }));
}
function trackedWrite(patch, ref = target) {
  return track(write(patch, ref));
}
function track(operation) {
  operations.add(operation);
  void operation.then(() => operations.delete(operation));
  return operation;
}
for (const learn of document.querySelectorAll('.go-learn')) learn.addEventListener('click', async event => {
  if (!operations.size) return;
  event.preventDefault();
  let saved = true;
  while (operations.size) saved = (await Promise.all([...operations])).every(Boolean) && saved;
  if (saved) location.assign(learn.href);
});
async function write(patch, ref) {
  if (!owner(auth.currentUser) || !ready || !navigator.onLine) { renderStatus(); return false; }
  const token = generation, uid = auth.currentUser.uid;
  busy++; renderStatus(); window.dispatchEvent(new Event('calendar:cloud-status'));
  try {
    await runTransaction(db, async transaction => {
      const current = await transaction.get(ref);
      if (token !== generation || auth.currentUser?.uid !== uid || !owner(auth.currentUser)) throw new Error('Account changed');
      const changes = patch(current.data() || {});
      if (changes) transaction.set(ref, { ...changes, updatedAt: serverTimestamp() }, { merge: true });
    });
    // Confirm against the server; device state never becomes a successful save by itself.
    const confirmed = await getDocFromServer(ref);
    if (token !== generation) return false;
    if (!confirmed.metadata.hasPendingWrites) {
      if (ref === diary) applyDiary(confirmed);
      else apply(confirmed.data());
    }
    return true;
  } catch (error) { if (token === generation) showError(error); return false; }
  finally { busy--; if (token === generation) { if (ready && !busy && navigator.onLine && status.textContent === 'Saving…') renderStatus(); window.dispatchEvent(new Event('calendar:cloud-status')); } }
}
function clearDiary() {
  unsubscribeDiary?.();
  unsubscribeDiary = undefined;
  diaryEntries = {};
  weeklySummaries = {};
  diaryMoods = emptyMoods;
  diaryReady = false;
}
function applyDiary(snapshot) {
  const saved = snapshot.data();
  diaryEntries = saved?.journalEntries || {};
  weeklySummaries = saved?.weeklySummaries || {};
  diaryMoods = saved?.moods || emptyMoods;
  diaryReady = true;
  emit();
}
async function connectDiary(user, token, legacy) {
  if (legacy) {
    await runTransaction(db, async transaction => {
      const source = await transaction.get(target);
      const existing = await transaction.get(diary);
      if (token !== generation || auth.currentUser?.uid !== user.uid || !owner(auth.currentUser)) throw new Error('Account changed');
      const entries = source.data()?.journalEntries;
      if (entries === undefined) return;
      transaction.set(diary, { journalEntries: { ...entries, ...existing.data()?.journalEntries } }, { merge: true });
      transaction.update(target, { journalEntries: deleteField() });
    });
  }
  if (token !== generation) return;
  unsubscribeDiary = onSnapshot(diary, { includeMetadataChanges: true }, snapshot => {
    if (token === generation && !snapshot.metadata.hasPendingWrites && !snapshot.metadata.fromCache) applyDiary(snapshot);
  }, error => {
    if (token !== generation) return;
    clearDiary(); showError(error); emit();
  });
}
async function connect(user) {
  const token = ++generation;
  clearDiary();
  const healthRequests = new Map();
  function healthDay(date) {
    if (!healthRequests.has(date)) {
      const request = getDocFromServer(doc(db, 'privateHealth', user.uid, 'healthDays', date)).then(snapshot => {
        if (snapshot.metadata.hasPendingWrites) throw new Error('Health report is awaiting confirmation');
        return snapshot.data();
      }).finally(() => healthRequests.delete(date));
      healthRequests.set(date, request);
    }
    return healthRequests.get(date);
  }
  const canReadHealth = owner(user) && user.uid;
  window.CalendarCardio?.connect(canReadHealth ? async date => {
    const report = await healthDay(date);
    return {
      resting: report?.heart?.restingBpm,
      hrv: report?.overnight?.hrvRmssdMs,
    };
  } : null);
  window.CalendarMood?.connectSleep(canReadHealth ? async date => {
    const report = await healthDay(date);
    const sessions = report?.sleep?.sessions;
    const sleep = Array.isArray(sessions) ? sessions : [];
    const minutes = sleep.map(session => session?.asleepMin).filter(value => Number.isFinite(value) && value >= 0);
    const overnight = sleep.filter(session => session && !session.nap);
    const main = overnight.find(session => session.main === true)
      ?? overnight.reduce((longest, session) => (session.asleepMin ?? 0) > (longest.asleepMin ?? 0) ? session : longest, overnight[0]);
    const valid = value => Number.isFinite(value) && value >= 0 ? value : null;
    return {
      sleep: minutes.length ? Math.min(1440, Math.round(minutes.reduce((total, value) => total + value, 0))) : null,
      latency: valid(main?.fallAsleepMin),
      steps: valid(report?.activity?.steps),
    };
  } : null);
  unsubscribe?.(); unsubscribe = undefined; unsubscribeTodos?.(); unsubscribeTodos = undefined; todoCounts = {}; todoEvents = []; todoCreatedAt = []; todosLoaded = false; ready = false; data = {}; emit(); renderStatus();
  try {
    unsubscribe = onSnapshot(target, { includeMetadataChanges: true }, snapshot => {
      if (token !== generation || snapshot.metadata.hasPendingWrites || snapshot.metadata.fromCache) return;
      const initial = !ready;
      apply(snapshot.data());
      if (initial && owner(user)) void connectDiary(user, token, Object.hasOwn(data, 'journalEntries')).catch(error => {
        if (token === generation) { clearDiary(); showError(error); emit(); }
      });
    }, error => { if (token === generation) { ready = false; showError(error); emit(); } });
    let archive = new Map(), taskRevision = 0;
    const taskStatus = document.querySelector('#todo-status');
    function tasksUnavailable() {
      todoCounts = {}; todoEvents = []; todoCreatedAt = []; todosLoaded = false;
      if (taskStatus) taskStatus.textContent = 'Could not load completed tasks. Reconnect to try again.';
      emit();
    }
    unsubscribeTodos = onSnapshot(doc(db, 'sharedTodos', 'tasks'), { includeMetadataChanges: true }, async snapshot => {
      if (token !== generation || snapshot.metadata.hasPendingWrites || snapshot.metadata.fromCache) return;
      const revision = ++taskRevision;
      const { items, archiveMonths } = snapshot.data() || {};
      if (!Array.isArray(items)) { tasksUnavailable(); return; }
      const months = Object.entries(archiveMonths || {}).filter(([month]) => /^\d{4}-\d{2}$/.test(month));
      try {
        // The active document and archive versions change in the same transaction.
        const nextArchive = months.length ? new Map(await Promise.all(months.map(async ([month, version]) => {
          const saved = archive.get(month);
          if (saved && saved.version === version) return [month, saved];
          const archived = (await getDocFromServer(doc(db, 'sharedTodos', 'archive-' + month))).data()?.items;
          if (!Array.isArray(archived)) throw new Error('Invalid task archive');
          return [month, { version, items: archived }];
        }))) : new Map();
        if (token !== generation || revision !== taskRevision) return;
        archive = nextArchive;
      } catch {
        if (token === generation && revision === taskRevision) tasksUnavailable();
        return;
      }
      const activeIds = new Set(items.map(task => task?.id).filter(Boolean));
      const archived = [...archive.values()].flatMap(month => month.items);
      const tasks = [...items, ...archived.filter(task => !activeIds.has(task?.id))];

      todoCounts = {}; todoEvents = []; todoCreatedAt = [];
      for (const task of tasks) {
        if (typeof task?.createdAt === 'string' && Number.isFinite(Date.parse(task.createdAt))) todoCreatedAt.push(Date.parse(task.createdAt));
        if (task?.done !== true || typeof task.completedAt !== 'string' || !Number.isFinite(Date.parse(task.completedAt))) continue;
        const completed = new Date(task.completedAt);
        const date = `${completed.getFullYear()}-${String(completed.getMonth() + 1).padStart(2, '0')}-${String(completed.getDate()).padStart(2, '0')}`;
        const { difficulty } = task;
        const points = Number.isInteger(difficulty) && difficulty >= 1 && difficulty <= 5 ? difficulty : 1;
        const counts = todoCounts[date] ??= { todo: 0, todoPoints: 0 };
        counts.todo++;
        counts.todoPoints += points;
        todoEvents.push({ kind: 'todo', completedAt: completed.getTime(), label: typeof task.text === 'string' ? task.text : '' });
      }
      todosLoaded = true;
      if (taskStatus) taskStatus.textContent = '';
      emit();
    }, () => {
      if (token !== generation) return;
      taskRevision++;
      tasksUnavailable();
    });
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
onAuthStateChanged(auth, connect, error => { generation++; clearDiary(); window.CalendarCardio?.connect(null); window.CalendarMood?.connectSleep(null); ready = false; data = {}; todoCounts = {}; todoEvents = []; todoCreatedAt = []; todosLoaded = false; unsubscribeTodos?.(); unsubscribe?.(); showError(error); emit(); });
window.addEventListener('offline', () => { renderStatus(); emit(); });
window.addEventListener('online', () => { void connect(auth.currentUser); });
