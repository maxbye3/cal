(() => {
'use strict';
const read = key => { try { return JSON.parse(localStorage.getItem(key) || '{}') || {}; } catch { return {}; } };
  const CHECKIN_KEY = 'practice-checkins-v1';
  const CHECKINS = [
    { key: 'aiInvestment', label: 'AI investment', symbol: '🤖' },
    { key: 'quietMoment', label: 'Quiet moment', icon: 'assets/meditating-buddha.svg' },
    { key: 'exercised', label: 'Exercised', icon: 'assets/dumbbell.svg' },
    { key: 'countries', label: 'Countries', icon: 'assets/globe.svg' },
    { key: 'flossing', label: 'Flossing', icon: 'assets/tooth.svg' },
    { key: 'creatine', label: 'Supplement', icon: 'assets/pill.svg' },
    { key: 'ramen', label: 'Ramen video', icon: 'assets/ramen.svg' },
    { key: 'journalCompilation', label: 'Journal compilation', icon: 'assets/book.svg' },
  ];
  const STAMP_TYPES = [
    ...CHECKINS,
    { key: 'burns', label: 'Burns practice', icon: 'assets/haggis.svg' },
    { key: 'gettysburgComplete', label: 'Gettysburg Address completed', icon: 'assets/gettysburg-complete.svg' },
    { key: 'gettysburg', label: 'Gettysburg practice', symbol: '🎩' },
    { key: 'katakana', label: 'Katakana', symbol: 'カ' },
    { key: 'listening', label: 'Hard N5 listening', symbol: '♪' },
    { key: 'kanji', label: 'Everyday kanji', symbol: '漢' },
    { key: 'todo', label: 'Tasks completed', icon: 'assets/checklist.svg' },
    { key: 'pomodoro', label: 'Pomodoro focus', icon: 'assets/tomato.svg' },
    { key: 'solar', label: 'Solar charging', icon: 'assets/solar.svg' },
  ];
let calendarMonth = new Date(new Date().getFullYear(), new Date().getMonth(), 1);
let calendarView = 'month';
let weekDate = new Date();
const elements = Object.fromEntries(['monthLabel','calendarGrid','previousMonth','nextMonth'].map(key => [key, document.getElementById(key.replace(/[A-Z]/g, c => '-'+c.toLowerCase()))]));
  function dateKey(date) {
    const year = date.getFullYear();
    const month = String(date.getMonth() + 1).padStart(2, '0');
    const day = String(date.getDate()).padStart(2, '0');
    return `${year}-${month}-${day}`;
  }

  function loadCheckins() {
    let saved = {};
    try { saved = JSON.parse(localStorage.getItem(CHECKIN_KEY) || '{}') || {}; } catch { /* Recover unreadable check-ins. */ }
    return Object.fromEntries(CHECKINS.map(({key}) => [key, new Set(
      (Array.isArray(saved[key]) ? saved[key] : []).filter((date) => typeof date === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(date))
    )]));
  }

  const pendingCheckins = new Set();
  const canStamp = () => !window.CALENDAR_FIREBASE_ONLY || (window.CalendarCloud?.canStamp ?? window.CalendarCloud?.writable);
  const checkinDates = (key, date) => window.WeeklyCheckins.categories.has(key) ? window.WeeklyCheckins.dates(date) : [date];
  const checkinOperation = (key, date) => key + ':' + checkinDates(key, date)[0];
  const isStamped = (completions, key, date) => checkinDates(key, date).some(day => completions[key].has(day));
  function updateCheckin(button, key, date, completions) {
    const stamped = isStamped(completions, key, date);
    const pending = pendingCheckins.has(checkinOperation(key, date));
    button.disabled = stamped || pending || !canStamp();
    button.setAttribute('aria-pressed', String(stamped));
    button.setAttribute('aria-busy', String(pending));
  }
  function updateToday(completions) {
    const today = dateKey(new Date());
    CHECKINS.forEach(({key}) => updateCheckin(document.querySelector('#checkin-' + key), key, today, completions));
  }
  async function saveCheckin(key, date, status = document.querySelector('#checkin-status')) {
    const type = CHECKINS.find(type => type.key === key);
    const parsed = new Date(date + 'T12:00:00');
    if (!type || dateKey(parsed) !== date || date > dateKey(new Date())) return;
    const operation = checkinOperation(key, date);
    if (pendingCheckins.has(operation) || isStamped(getCalendarCompletions(), key, date)) return;
    if (!canStamp()) return;
    pendingCheckins.add(operation);
    updateToday(getCalendarCompletions());
    let saved = false;
    try {
      if (window.CALENDAR_FIREBASE_ONLY) saved = await window.CalendarCloud.checkin(key, date);
      else {
        const checkins = loadCheckins();
        checkins[key].add(date);
        localStorage.setItem(CHECKIN_KEY, JSON.stringify(Object.fromEntries(
          CHECKINS.map(({key}) => [key, [...checkins[key]]])
        )));
        saved = true;
      }
    } catch { /* Keep confirmed history unchanged when a save fails. */ }
    finally {
      pendingCheckins.delete(operation);
      if (window.CALENDAR_FIREBASE_ONLY) updateToday(getCalendarCompletions());
      else refreshCalendar();
      const dateLabel = parsed.toLocaleDateString('en-GB', { day: 'numeric', month: 'long', year: 'numeric' });
      if (!status.dataset.date || status.dataset.date === date) {
        status.dataset.error = String(!saved);
        status.textContent = saved ? type.label + ' stamped for ' + dateLabel + '.' : 'We could not save ' + type.label + '.';
      }
    }
  }

  document.querySelectorAll('.checkin-dropdown').forEach(dropdown => {
    window.addEventListener('click', event => {
      if (dropdown.open && !dropdown.contains(event.target)) dropdown.open = false;
    });
    window.addEventListener('keydown', event => {
      if (event.key !== 'Escape' || !dropdown.open) return;
      event.preventDefault();
      dropdown.open = false;
      dropdown.querySelector('summary').focus();
    });
  });

  CHECKINS.forEach(({key}) => {
    const button = document.querySelector('#checkin-' + key);
    button.addEventListener('click', () => {
      void saveCheckin(key, dateKey(new Date()));
    });
  });

  function renderDayCheckins(date, container, status) {
    status.dataset.date = date;
    container.hidden = date > dateKey(new Date());
    if (container.hidden) {
      container.dataset.date = date;
      container.replaceChildren();
      status.textContent = '';
      return;
    }
    if (container.dataset.date !== date || container.children.length !== CHECKINS.length) {
      container.dataset.date = date;
      container.replaceChildren();
      status.textContent = '';
      const dateLabel = new Date(date + 'T12:00:00').toLocaleDateString('en-GB', { day: 'numeric', month: 'long', year: 'numeric' });
      CHECKINS.forEach(type => {
        const button = document.createElement('button');
        button.type = 'button';
        button.setAttribute('aria-label', 'Add ' + type.label + ' stamp for ' + dateLabel);
        button.setAttribute('title', type.label);
        if (type.icon) {
          const icon = document.createElement('img');
          icon.src = type.icon; icon.alt = ''; icon.width = 32; icon.height = 32;
          button.appendChild(icon);
        } else {
          const symbol = document.createElement('span');
          symbol.setAttribute('aria-hidden', 'true'); symbol.textContent = type.symbol;
          button.appendChild(symbol);
        }
        button.addEventListener('click', async () => {
          button.disabled = true;
          button.setAttribute('aria-busy', 'true');
          await saveCheckin(type.key, date, status);
          if (container.dataset.date === date) renderDayCheckins(date, container, status);
        });
        container.appendChild(button);
      });
    }
    const completions = getCalendarCompletions();
    CHECKINS.forEach(({key}, index) => updateCheckin(container.children[index], key, date, completions));
  }

  function albumDays() {
    const saved = read('exercise-album-snapshot-v1');
    return Array.isArray(saved.earnedDays) ? saved.earnedDays.filter(date => typeof date === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(date)) : [];
  }

  function getLocalCalendarCompletions() {
    const state = read('katakana-quest-progress-v1');
    state.days = state.days || {};
    state.listeningCompletedDays = Array.isArray(state.listeningCompletedDays) ? state.listeningCompletedDays : [];
    if (state.listeningSession?.answers?.length >= 10) state.listeningCompletedDays = [...state.listeningCompletedDays, state.listeningSession.date];
    let kanjiDays = [];
    let kanjiStats = {};
    try {
      const kanji = JSON.parse(localStorage.getItem('katakana-quest-kanji-v1') || '{}');
      kanjiDays = Array.isArray(kanji.completedDays) ? kanji.completedDays : [];
      kanjiStats = kanji.dailyStats && typeof kanji.dailyStats === 'object' ? { ...kanji.dailyStats } : {};
      if (kanji.day && Array.isArray(kanji.day.answers)) {
        const reviewAnswers = Array.isArray(kanji.day.reviewAnswers) ? kanji.day.reviewAnswers
          : (kanji.reviewSession && Array.isArray(kanji.reviewSession.answers) ? kanji.reviewSession.answers : []);
        const answers = [...kanji.day.answers, ...reviewAnswers];
        kanjiStats[kanji.day.date] = {
          answered: answers.length,
          correct: answers.filter((answer) => answer.correct && !answer.assisted).length,
        };
        if (answers.length >= 10) kanjiDays = [...kanjiDays, kanji.day.date];
      }
    } catch {
      // Katakana and listening stamps remain available if kanji storage cannot be read.
    }
    const dailyCounts = {};
    const count = value => Number.isSafeInteger(value) && value >= 0 ? value : 0;
    function day(date) { return dailyCounts[date] ||= { katakana: null, listening: null, kanji: null, burns: 0 }; }
    Object.entries(state.days).forEach(([date, value]) => { day(date).katakana = Number.isSafeInteger(value?.correct) && value.correct >= 0 ? value.correct : null; });
    Object.entries(state.days).forEach(([date, value]) => {
      const score = value?.accuracy;
      if (Number.isSafeInteger(score?.attempted) && score.attempted > 0 && Number.isSafeInteger(score.correct) && score.correct >= 0 && score.correct <= score.attempted) {
        day(date).katakanaAccuracy = { correct: score.correct, attempted: score.attempted, partial: score.partial === true };
      }
    });
    Object.entries(state.listeningDailyStats || {}).forEach(([date, value]) => { day(date).listening = count(value?.correct); });
    const session = state.listeningSession;
    if (session?.date && Array.isArray(session.answers)) {
      day(session.date).listening = count(state.listeningDailyStats?.[session.date]?.previous) + session.answers.filter(answer => answer?.gotIt).length;
    }
    Object.entries(kanjiStats).forEach(([date, value]) => { day(date).kanji = count(value?.correct); });
    Object.entries(read('burns-daily-words-v1')).forEach(([date, attempts]) => {
      if (attempts && typeof attempts === 'object') day(date).burns = Object.values(attempts).reduce((sum, value) => sum + count(value), 0);
    });
    return {
      ...loadCheckins(),
      exercised: new Set([...loadCheckins().exercised, ...albumDays()]),
      gettysburg: window.PracticeUI.hats(),
      burns: new Set(Object.keys(read('burns-activity-v1')).filter(date => /^\d{4}-\d{2}-\d{2}$/.test(date))),
      // A dated, user-requested milestone; never moves with the viewer's clock.
      gettysburgComplete: new Set(['2026-12-05']),
      dailyCounts,
      katakana: new Set(Object.keys(state.days).filter((date) => state.days[date] && state.days[date].completed)),
      listening: new Set(state.listeningCompletedDays),
      kanji: new Set(kanjiDays.filter((date) => typeof date === 'string')),
      pomodoro: new Set(),
      solar: new Set(),
      kanjiStats,
    };
  }

  function getCalendarCompletions() {
    if (!window.CALENDAR_FIREBASE_ONLY) return getLocalCalendarCompletions();
    return window.CalendarCloud?.read() || { ...Object.fromEntries(STAMP_TYPES.map(type => [type.key, new Set()])), dailyCounts: {}, kanjiStats: {} };
  }

  const dayFormat = new Intl.DateTimeFormat('en-GB', { day: 'numeric', month: 'long', year: 'numeric' });
  const hourFormat = new Intl.NumberFormat('en-GB', { maximumFractionDigits: 2 });

  function refreshCalendar() {
    renderCalendar();
  }

  function stampRow(type, key, dateLabel, weekly, counts) {
    const focusMinutes = Number.isSafeInteger(counts.pomodoroMinutes) && counts.pomodoroMinutes > 0 ? counts.pomodoroMinutes : 0;
    const focusHours = hourFormat.format(focusMinutes / 60);
    const tomatoes = Math.floor(focusMinutes / 45);
    const focusLabel = `${tomatoes} tomato${tomatoes === 1 ? '' : 'es'} · ${focusHours} focus hours`;
    const accuracy = counts.katakanaAccuracy;
    const accuracyText = accuracy ? Math.round(accuracy.correct / accuracy.attempted * 100) + '% · ' + accuracy.correct + '/' + accuracy.attempted + (accuracy.partial ? ' since update' : '') : 'Accuracy not saved';
    const row = document.createElement('span');
    row.className = 'stamp-row';
    const removable = CHECKINS.some(item => item.key === type.key) && window.CALENDAR_FIREBASE_ONLY;
    const stamp = document.createElement(removable ? 'button' : 'span');
    if (removable) {
      stamp.type = 'button';
      const operation = checkinOperation(type.key, key);
      stamp.disabled = !canStamp() || pendingCheckins.has(operation);
      stamp.setAttribute('aria-busy', String(pendingCheckins.has(operation)));
      stamp.setAttribute('aria-label', 'Remove ' + type.label + ' stamp for ' + dateLabel);
      stamp.setAttribute('title', 'Remove ' + type.label + ' stamp');
      stamp.addEventListener('click', async () => {
        if (!canStamp() || pendingCheckins.has(operation)) return;
        const inJournal = stamp.closest('#journal-dialog');
        pendingCheckins.add(operation);
        stamp.disabled = true;
        stamp.setAttribute('aria-busy', 'true');
        const saved = await window.CalendarCloud.undoCheckin(type.key, key).catch(() => false);
        pendingCheckins.delete(operation);
        stamp.disabled = !canStamp();
        stamp.setAttribute('aria-busy', 'false');
        const status = inJournal
          ? document.querySelector('#journal-checkin-status')
          : document.querySelector('#checkin-status');
        status.dataset.error = String(!saved);
        status.textContent = saved
          ? type.label + ' stamp removed for ' + dateLabel + '.'
          : 'Could not remove the stamp. Please try again.';
        if (!saved) {
          refreshCalendar();
          window.dispatchEvent(new Event('calendar:cloud-status'));
        }
      });
    } else stamp.setAttribute('aria-hidden', 'true');
    stamp.className = 'day-stamp stamp-' + type.key;
    if (type.icon) {
      const icon = document.createElement('img');
      icon.src = type.icon; icon.alt = ''; icon.width = 28; icon.height = 28;
      stamp.appendChild(icon);
    } else stamp.textContent = type.symbol;
    row.appendChild(stamp);
    if (weekly) {
      const detail = document.createElement('span');
      detail.className = 'stamp-detail' + (type.key === 'pomodoro' ? ' pomodoro-detail' : '');
      detail.textContent = type.key === 'solar' ? solarLabel(counts) : type.key === 'todo' ? counts.todo + (counts.todo === 1 ? ' task completed' : ' tasks completed') : type.key === 'pomodoro' ? focusLabel : type.key === 'katakana' ? accuracyText : type.key === 'burns' ? counts.burns + ' words'
        : ['katakana', 'listening', 'kanji'].includes(type.key) ? counts[type.key] === null ? type.label + ' · count not saved' : counts[type.key] + ' correct' : type.label;
      row.appendChild(detail);
    }
    return row;
  }

  function solarLabel(counts) {
    if (!Number.isSafeInteger(counts.solarPercent) || !Number.isSafeInteger(counts.solarMinutes)) return 'Solar charging · totals unavailable';
    const hours = Math.floor(counts.solarMinutes / 60), minutes = counts.solarMinutes % 60;
    const exposure = [hours ? hours + ' h' : '', minutes ? minutes + ' min' : ''].filter(Boolean).join(' ') || '0 min';
    return counts.solarPercent + '% charge · ' + exposure;
  }

  function renderCalendar() {
    const year = calendarMonth.getFullYear();
    const month = calendarMonth.getMonth();
    const completions = getCalendarCompletions();
    const weekly = calendarView === 'week';
    const today = dateKey(new Date());
    updateToday(completions);
    window.PracticeGacha.update(completions);
    let start;
    if (weekly) {
      start = new Date(weekDate.getFullYear(), weekDate.getMonth(), weekDate.getDate());
      start.setDate(start.getDate() - (start.getDay() + 6) % 7);
      const end = new Date(start.getFullYear(), start.getMonth(), start.getDate() + 6);
      const format = date => new Intl.DateTimeFormat('en-GB', { day: 'numeric', month: 'short', year: 'numeric' }).format(date);
      elements.monthLabel.textContent = format(start) + ' – ' + format(end);
    } else {
      const offset = (new Date(year, month, 1).getDay() + 6) % 7;
      start = new Date(year, month, 1 - offset);
      elements.monthLabel.textContent = new Intl.DateTimeFormat('en-GB', { month: 'long', year: 'numeric' }).format(calendarMonth);
    }
    const rangeStart = weekly ? start : calendarMonth;
    const length = weekly ? 7 : new Date(year, month + 1, 0).getDate();
    window.CalendarMood?.setRange(Array.from({ length }, (_, i) => dateKey(
      new Date(rangeStart.getFullYear(), rangeStart.getMonth(), rangeStart.getDate() + i)
    )), today);
    elements.previousMonth.setAttribute('aria-label', weekly ? 'Previous week' : 'Previous month');
    elements.nextMonth.setAttribute('aria-label', weekly ? 'Next week' : 'Next month');
    elements.calendarGrid.className = weekly ? 'calendar-grid week-grid' : 'calendar-grid';
    document.querySelector('#weekday-row').hidden = weekly;
    document.querySelector('#month-view').setAttribute('aria-pressed', String(!weekly));
    document.querySelector('#week-view').setAttribute('aria-pressed', String(weekly));
    elements.calendarGrid.replaceChildren();
    for (let index = 0; index < (weekly ? 7 : 42); index += 1) {
      const cellDate = new Date(start.getFullYear(), start.getMonth(), start.getDate() + index);
      const key = dateKey(cellDate);
      const cell = document.createElement('div');
      cell.className = 'day-cell';
      cell.dataset.date = key;
      cell.setAttribute('role', 'gridcell');
      const number = document.createElement('span');
      number.className = 'day-number';
      number.textContent = weekly ? cellDate.toLocaleDateString('en-GB', { weekday: 'short', day: 'numeric', month: 'short' }) : String(cellDate.getDate());
      cell.appendChild(number);
      const dateLabel = dayFormat.format(cellDate);
      if (!weekly && cellDate.getMonth() !== month) {
        cell.classList.add('is-outside');
        cell.setAttribute('aria-label', dateLabel);
      } else {
        if (key === today) cell.classList.add('is-today');
        const counts = { katakana: null, listening: null, kanji: null, burns: 0, ...completions.dailyCounts[key] };
        // Partial successful practice is visible in week view before a full stamp is earned.
        const earned = STAMP_TYPES.filter(type => completions[type.key]?.has(key) || weekly && (counts[type.key] > 0 || type.key === 'katakana' && counts.katakanaAccuracy));
        const mood = window.CalendarMood?.stamp(key);
        if (mood) earned.push(mood);
        const focusMinutes = Number.isSafeInteger(counts.pomodoroMinutes) && counts.pomodoroMinutes > 0 ? counts.pomodoroMinutes : 0;
        const focusHours = hourFormat.format(focusMinutes / 60);
        const tomatoes = Math.floor(focusMinutes / 45);
        const focusLabel = `${tomatoes} tomato${tomatoes === 1 ? '' : 'es'} · ${focusHours} focus hours`;
        const japanese = counts.katakana + counts.listening + counts.kanji;
        const missingCounts = ['katakana', 'listening', 'kanji'].some(category => completions[category].has(key) && counts[category] === null);
        const accuracy = counts.katakanaAccuracy;
        const accuracyText = accuracy ? Math.round(accuracy.correct / accuracy.attempted * 100) + '% · ' + accuracy.correct + '/' + accuracy.attempted + (accuracy.partial ? ' since update' : '') : 'Accuracy not saved';
        const label = dateLabel + (earned.length ? ', ' + earned.map(type => type.label).join(', ') : '')
          + (earned.some(type => type.key === 'todo') ? ', ' + counts.todo + (counts.todo === 1 ? ' task completed' : ' tasks completed') : '')
          + (earned.some(type => type.key === 'pomodoro') ? ', ' + focusLabel : '')
          + (earned.some(type => type.key === 'solar') ? ', ' + solarLabel(counts) : '')
          + (weekly ? `, Burns: ${counts.burns} words, Katakana: ${accuracyText}, Japanese: ${japanese} successful exercises${missingCounts ? ", some historical counts were not saved" : ""}` : '');
        cell.setAttribute('aria-label', label);
        cell.setAttribute('title', label);
        if (earned.length) {
          const stamps = document.createElement('div');
          stamps.className = 'day-stamps';

          earned.forEach(type => {
            const row = stampRow(type, key, dateLabel, weekly, counts);
            stamps.appendChild(row);
          });
          cell.appendChild(stamps);
        }
        if (weekly) {
          const total = document.createElement('p');
          total.className = 'week-total';
          total.textContent = missingCounts ? japanese ? japanese + '+ Japanese correct' : 'Count not saved' : japanese + ' Japanese correct';
          cell.appendChild(total);
        }
      }
      if (window.CalendarJournal) window.CalendarJournal.decorate(cell, key, cellDate.getDay() === 0);
      elements.calendarGrid.appendChild(cell);
    }
  }

  function navigate(direction) {
    if (calendarView === 'week') weekDate = new Date(weekDate.getFullYear(), weekDate.getMonth(), weekDate.getDate() + direction * 7);
    else calendarMonth = new Date(calendarMonth.getFullYear(), calendarMonth.getMonth() + direction, 1);
    renderCalendar();
  }
  elements.previousMonth.addEventListener('click', () => navigate(-1));
  elements.nextMonth.addEventListener('click', () => navigate(1));
  document.querySelector('#week-view').addEventListener('click', () => {
    if (calendarView !== 'week') {
      const now = new Date();
      weekDate = calendarMonth.getFullYear() === now.getFullYear() && calendarMonth.getMonth() === now.getMonth() ? now : new Date(calendarMonth);
    }
    calendarView = 'week'; renderCalendar();
  });
  document.querySelector('#month-view').addEventListener('click', () => {
    if (calendarView === 'week') calendarMonth = new Date(weekDate.getFullYear(), weekDate.getMonth(), 1);
    calendarView = 'month'; renderCalendar();
  });
  document.querySelector('#calendar-today').addEventListener('click', () => {
    weekDate = new Date(); calendarMonth = new Date(weekDate.getFullYear(), weekDate.getMonth(), 1); renderCalendar();
    window.CalendarInsights?.selectDate(dateKey(weekDate));
  });
window.addEventListener('storage', refreshCalendar);
window.addEventListener('calendar:cloud', refreshCalendar);
window.addEventListener('focus', refreshCalendar);
window.addEventListener('gacha:calendar', () => document.querySelector('#gacha-collection').scrollIntoView({behavior:'smooth'}));
window.setInterval(refreshCalendar, 60000);
window.CalendarHistory = { showDate(date) {
  weekDate = new Date(date + 'T12:00:00');
  calendarMonth = new Date(weekDate.getFullYear(), weekDate.getMonth(), 1);
  renderCalendar();
}, read: getCalendarCompletions, legacy: getLocalCalendarCompletions, renderDayCheckins, renderDayStamps(key, container) {
  const completions = getCalendarCompletions();
  const counts = {katakana:null, listening:null, kanji:null, burns:0, ...completions.dailyCounts[key]};
  const types = STAMP_TYPES.filter(type => completions[type.key]?.has(key) || counts[type.key] > 0 || type.key === 'katakana' && counts.katakanaAccuracy);
  const mood = window.CalendarMood?.stamp(key);
  if (mood) types.push(mood);
  if (window.CalendarCloud?.entries?.()[key]?.trim()) types.push({key:'journal', label:'Daily entry', icon:'assets/journal.svg'});
  const dateLabel = new Date(key + 'T12:00:00').toLocaleDateString('en-GB', {day:'numeric', month:'long', year:'numeric'});
  container.replaceChildren();
  types.forEach(type => container.appendChild(stampRow(type, key, dateLabel, true, counts)));
  if (!types.length) container.textContent = 'No stamps earned yet.';
} };
renderCalendar();
})();
