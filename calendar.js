(() => {
'use strict';
const read = key => { try { return JSON.parse(localStorage.getItem(key) || '{}') || {}; } catch { return {}; } };
  const CHECKIN_KEY = 'practice-checkins-v1';
  const CHECKINS = [
    { key: 'aiInvestment', label: 'AI investment', symbol: '🤖' },
    { key: 'quietMoment', label: 'Quiet moment', icon: 'assets/meditating-buddha.svg' },
    { key: 'exercised', label: 'Exercised', icon: 'assets/dumbbell.svg' },
  ];
  const STAMP_TYPES = [
    ...CHECKINS,
    { key: 'gettysburg', label: 'Gettysburg practice', symbol: '🎩' },
    { key: 'katakana', label: 'Katakana', symbol: 'カ' },
    { key: 'listening', label: 'Hard N5 listening', symbol: '♪' },
    { key: 'kanji', label: 'Everyday kanji', symbol: '漢' },
  ];
let calendarMonth = new Date(new Date().getFullYear(), new Date().getMonth(), 1);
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

  CHECKINS.forEach(({key, label, buttonLabel}) => {
    document.querySelector('#checkin-' + key).addEventListener('click', () => {
      const checkins = loadCheckins();
      const date = dateKey(new Date());
      if (checkins[key].has(date)) return;
      checkins[key].add(date);
      try {
        localStorage.setItem(CHECKIN_KEY, JSON.stringify(Object.fromEntries(
          CHECKINS.map(({key}) => [key, [...checkins[key]]])
        )));
      } catch {
        document.querySelector('#checkin-status').textContent = 'Your browser could not save this stamp. Please try again.';
        return;
      }
      refreshCalendar();
      document.querySelector('#checkin-status').textContent = label + ' stamped for today.';
    });
  });

  function albumDays() {
    const saved = read('exercise-album-snapshot-v1');
    return Array.isArray(saved.earnedDays) ? saved.earnedDays.filter(date => typeof date === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(date)) : [];
  }

  function getCalendarCompletions() {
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
    return {
      ...loadCheckins(),
      exercised: new Set([...loadCheckins().exercised, ...albumDays()]),
      gettysburg: window.PracticeUI.hats(),
      katakana: new Set(Object.keys(state.days).filter((date) => state.days[date] && state.days[date].completed)),
      listening: new Set(state.listeningCompletedDays),
      kanji: new Set(kanjiDays.filter((date) => typeof date === 'string')),
      kanjiStats,
    };
  }

  function renderCalendarStats() {
    const completions = getCalendarCompletions();
    CHECKINS.forEach(({key, label, buttonLabel}) => {
      const button = document.querySelector('#checkin-' + key);
      const stamped = completions[key].has(dateKey(new Date()));
      button.disabled = stamped;
      button.setAttribute('aria-pressed', String(stamped));

    });
    window.PracticeGacha.update(completions);
  }

  function refreshCalendar() {
    renderCalendarStats();
    renderCalendar();
  }

  function renderCalendar() {
    const year = calendarMonth.getFullYear();
    const month = calendarMonth.getMonth();
    const completions = getCalendarCompletions();
    renderCalendarStats();
    elements.monthLabel.textContent = new Intl.DateTimeFormat('en-GB', { month: 'long', year: 'numeric' }).format(calendarMonth);
    elements.calendarGrid.replaceChildren();
    const startOffset = (new Date(year, month, 1).getDay() + 6) % 7;
    for (let index = 0; index < 42; index += 1) {
      const cellDate = new Date(year, month, index - startOffset + 1);
      const key = dateKey(cellDate);
      const cell = document.createElement('div');
      cell.className = 'day-cell';
      cell.dataset.date = key;
      cell.setAttribute('role', 'gridcell');
      const number = document.createElement('span');
      number.className = 'day-number';
      number.textContent = String(cellDate.getDate());
      cell.appendChild(number);
      const dateLabel = cellDate.toLocaleDateString('en-GB', { day: 'numeric', month: 'long', year: 'numeric' });
      if (cellDate.getMonth() !== month) {
        cell.classList.add('is-outside');
        cell.setAttribute('aria-label', dateLabel);
      } else {
        if (key === dateKey(new Date())) cell.classList.add('is-today');
        const earned = STAMP_TYPES.filter((type) => completions[type.key].has(key));
        const kanjiStats = completions.kanjiStats[key];
        const showKanjiScore = kanjiStats && Number.isInteger(kanjiStats.answered) && kanjiStats.answered > 10
          && Number.isInteger(kanjiStats.correct) && kanjiStats.correct >= 0 && kanjiStats.correct <= kanjiStats.answered;
        const label = dateLabel + (earned.length ? ', completed: ' + earned.map((type) =>
          type.label + (type.key === 'kanji' && showKanjiScore
            ? ': ' + kanjiStats.correct + ' correct out of ' + kanjiStats.answered + ' signs practised (including reviews, without revealing the meaning)' : '')).join(', ') : '');
        cell.setAttribute('aria-label', label);
        cell.setAttribute('title', label);
        if (earned.length) {
          const stamps = document.createElement('div');
          stamps.className = 'day-stamps';
          stamps.setAttribute('aria-hidden', 'true');
          earned.forEach((type) => {
            const stamp = document.createElement('span');
            stamp.className = 'day-stamp stamp-' + type.key;
            if (type.icon) {
              const icon = document.createElement('img');
              icon.src = type.icon; icon.alt = ''; icon.width = 18; icon.height = 18;
              stamp.appendChild(icon);
            } else stamp.textContent = type.symbol;
            if (type.key === 'kanji' && showKanjiScore) {
              stamp.classList.add('has-score');
              stamp.textContent += ' ' + kanjiStats.correct;
            }
            stamps.appendChild(stamp);
          });
          cell.appendChild(stamps);
        }
      }
      elements.calendarGrid.appendChild(cell);
    }
  }

  elements.previousMonth.addEventListener('click', () => { calendarMonth = new Date(calendarMonth.getFullYear(), calendarMonth.getMonth() - 1, 1); renderCalendar(); });
  elements.nextMonth.addEventListener('click', () => { calendarMonth = new Date(calendarMonth.getFullYear(), calendarMonth.getMonth() + 1, 1); renderCalendar(); });
window.addEventListener('storage', refreshCalendar);
window.addEventListener('focus', refreshCalendar);
window.addEventListener('gacha:calendar', () => document.querySelector('#gacha-collection').scrollIntoView({behavior:'smooth'}));
window.setInterval(refreshCalendar, 60000);
window.CalendarHistory = { read: getCalendarCompletions };
renderCalendar();
})();