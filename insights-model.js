(function (root, factory) {
  const model = factory();
  if (typeof module === 'object' && module.exports) module.exports = model;
  else root.CalendarInsightsModel = model;
})(typeof window === 'undefined' ? globalThis : window, function () {
  'use strict';
  const activities = [
    { key: 'aiInvestment', label: 'AI investment', icon: 'robot' },
    { key: 'quietMoment', label: 'Quiet moment', icon: 'meditating-buddha' },
    { key: 'exercised', label: 'Exercise', icon: 'dumbbell' },
    { key: 'countries', label: 'Countries', icon: 'globe' },
    { key: 'flossing', label: 'Flossing', icon: 'tooth' },
    { key: 'creatine', label: 'Supplement', icon: 'pill' },
    { key: 'ramen', label: 'Ramen video', icon: 'ramen', streakUnit: 'week' },
    { key: 'journalCompilation', label: 'Journal compilation', icon: 'book', streakUnit: 'week' },
    { key: 'burns', label: 'Burns practice', icon: 'haggis' },
    { key: 'katakana', label: 'Katakana', symbol: 'カ' },
    { key: 'listening', label: 'N5 listening', symbol: '♪' },
    { key: 'kanji', label: 'Kanji', symbol: '漢' },
    { key: 'todo', label: 'Tasks completed', icon: 'checklist' },
    { key: 'pomodoro', label: 'Pomodoro focus', icon: 'tomato', streakUnit: 'weekday' },
    { key: 'journal', label: 'Journal entry', icon: 'journal' },
  ];
  const dailyLabels = {
    aiInvestment: 'AI investment',
    quietMoment: 'Quiet moment',
    exercised: 'Exercise',
    countries: 'Geography quiz',
    flossing: 'Flossing',
    creatine: 'Supplement',
    burns: 'Robert Burns poem',
    katakana: 'Katakana',
    listening: 'N5 listening',
    kanji: 'Kanji',
  };
  const taskDailyGoal = 10;
  const habitCategories = [
    { key: 'physical', label: 'Physical', icon: 'dumbbell', habits: [
      { key: 'exercise', label: 'Exercise', sources: ['exercised'], goal: 3, pace: 'exercise' },
      { key: 'nutrition', label: 'Nutrition', sources: ['creatine'], goal: 7 },
      { key: 'dental', label: 'Dental care', sources: ['flossing'], goal: 7 },
    ] },
    { key: 'mental', label: 'Mental', icon: 'meditating-buddha', habits: [
      { key: 'meditation', label: 'Meditation', sources: ['quietMoment'], goal: 7 },
      { key: 'journal', label: 'Journalling', sources: ['journal'], goal: 7, readiness: 'diaryReady' },
    ] },
    { key: 'learning', label: 'Learning', icon: 'brain', habits: [
      { key: 'japanese', label: 'Japanese', sources: ['katakana', 'listening', 'kanji'], goal: 7 },
      { key: 'ai', label: 'AI', sources: ['aiInvestment'], goal: 7 },
      { key: 'geography', label: 'Geography', sources: ['countries'], goal: 7 },
    ] },
    { key: 'productivity', label: 'Productivity', icon: 'checklist', habits: [
      { key: 'todo', label: 'Tasks', sources: ['todo'], goal: 7 * taskDailyGoal, dailyTarget: taskDailyGoal, readiness: 'todosLoaded' },
    ] },
  ];
  const paceSchedules = {
    daily: [1, 2, 3, 4, 5, 6, 7],
    exercise: [0, 0, 1, 1, 2, 2, 3],
  };
  const dateKey = value => {
    const d = value instanceof Date ? value : new Date(value);
    return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
  };
  const validDate = key => typeof key === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(key) && dateKey(new Date(key + 'T12:00:00')) === key;
  const shift = (key, days) => { const d = new Date(key + 'T12:00:00'); d.setDate(d.getDate() + days); return dateKey(d); };
  const weekday = key => (new Date(key + 'T12:00:00').getDay() + 6) % 7;
  const positive = n => Number.isFinite(n) && n > 0;
  function build(input = {}) {
    const rows = new Map(), known = new Set(), events = [];
    const completions = input.completions || {}, counts = completions.dailyCounts || {};
    const row = date => {
      if (!rows.has(date)) rows.set(date, { date, active: new Set(), tasks: null, taskPoints: null, focusMinutes: null, events: [] });
      return rows.get(date);
    };
    const add = (key, date) => { if (validDate(date)) { row(date).active.add(key); known.add(key); } };
    activities.forEach(a => { if (a.key === 'todo' && !input.todosLoaded) return; for (const date of completions[a.key] || []) add(a.key, date); });
    for (const [date, value] of Object.entries(counts)) {
      if (!validDate(date) || !value || typeof value !== 'object') continue;
      for (const a of activities) {
        if (a.key === 'todo' && !input.todosLoaded) continue;
        if (positive(value[a.key])) add(a.key, date);
      }
      if (positive(value.katakanaAccuracy?.attempted)) add('katakana', date);
      if (Number.isFinite(value.pomodoroMinutes) && value.pomodoroMinutes >= 0) {
        row(date).focusMinutes = value.pomodoroMinutes;
        if (value.pomodoroMinutes > 0) add('pomodoro', date);
      }
      if (input.todosLoaded && Number.isSafeInteger(value.todo) && value.todo >= 0) {
        row(date).tasks = value.todo;
        row(date).taskPoints = Number.isSafeInteger(value.todoPoints) && value.todoPoints >= value.todo ? value.todoPoints : value.todo;
      }
    }
    for (const [date, value] of Object.entries(completions.kanjiStats || {})) if (positive(value?.answered) || positive(value?.attempted)) add('kanji', date);
    for (const [date, value] of Object.entries(input.entries || {})) if (typeof value === 'string' && value.trim()) add('journal', date);
    for (const saved of Array.isArray(input.events) ? input.events : []) {
      if (!['todo', 'pomodoro'].includes(saved.kind) || saved.kind === 'todo' && !input.todosLoaded || !positive(saved.completedAt)) continue;
      const time = new Date(saved.completedAt), date = dateKey(time);
      if (!validDate(date)) continue;
      const event = { kind: saved.kind, completedAt: saved.completedAt, date, hour: time.getHours(), minute: time.getMinutes(), label: typeof saved.label === 'string' ? saved.label : '', minutes: positive(saved.minutes) ? saved.minutes : null };
      events.push(event); row(date).events.push(event);
    }
    events.sort((a, b) => a.completedAt - b.completedAt);
    for (const value of rows.values()) value.events.sort((a, b) => a.completedAt - b.completedAt);
    const taskCreationTimes = input.todosLoaded && Array.isArray(input.todoCreatedAt) ? input.todoCreatedAt.filter(value => positive(value) && validDate(dateKey(new Date(value)))) : [];
    const taskCreations = taskCreationTimes.map(value => dateKey(new Date(value)));
    const dailyCompleted = Object.fromEntries(Object.keys(dailyLabels).map(key => [
      key, new Set((key === 'burns' ? input.burnsCompleted : completions[key]) || []),
    ]));
    return { rows, events, known, taskCreations, taskCreationTimes, todosLoaded: input.todosLoaded === true, diaryReady: input.diaryReady === true, dailyCompleted };
  }
  function daySummary(data, date) {
    const row = data.rows.get(date), events = row?.events || [];
    const completed = [], pending = [];
    for (const { key, label } of activities) {
      const dailyLabel = dailyLabels[key];
      if (dailyLabel) {
        (data.dailyCompleted[key].has(date) ? completed : pending).push(dailyLabel);
      } else if (row?.active.has(key) && !events.some(event => event.kind === key)) {
        completed.push(label);
      }
    }
    return { events, completed, pending };
  }
  const available = (data, key) => key === 'todo' ? data.todosLoaded : data.known.has(key);
  function days(data, end, length) {
    return Array.from({ length }, (_, i) => {
      const date = shift(end, i - length + 1);
      return data.rows.get(date) || { date, active: new Set(), tasks: null, taskPoints: null, focusMinutes: null, events: [] };
    });
  }
  const mean = values => values.reduce((sum, value) => sum + value, 0) / values.length;
  function weeklyHabitBalance(data, end, mode = 'pace', schedules = paceSchedules) {
    const day = weekday(end), start = shift(end, -day);
    const categories = scoreHabitBalance(data, end, day + 1, 7, 7, mode, schedules);
    return { start, end: shift(start, 6), day, categories };
  }
  function habitBalance(data, end, length, mode = 'pace') {
    // Use non-overlapping comparison windows with the same mix of weekdays.
    const stride = 7 * Math.ceil(length / 7);
    return { categories: scoreHabitBalance(data, end, length, stride, length, mode, paceSchedules), stride };
  }
  function scoreHabitBalance(data, end, length, stride, goalDays, mode, schedules) {
    const completed = (row, habit) => habit.sources.some(key => row.active.has(key)
      || row.events.some(event => event.kind === key));
    const periods = Array.from({ length: 13 }, (_, index) => {
      const until = shift(end, -stride * index);
      return { start: shift(until, 1 - length), end: until };
    });
    const oldest = [...data.rows.keys(), ...data.taskCreations].reduce((first, date) => date < first ? date : first, end);
    for (const [index, period] of periods.entries()) {
      period.rows = index === 0 || period.start >= oldest ? days(data, period.end, length) : [];
    }
    const startingWeekday = weekday(periods[0].start);
    return habitCategories.map(category => {
      const habits = category.habits.map(habit => {
        const { dailyTarget } = habit;
        const milestones = schedules[habit.pace || 'daily'];
        let due = Math.floor(length / 7) * milestones[6];
        for (let i = 0; i < length % 7; i++) {
          const day = (startingWeekday + i) % 7;
          due += milestones[day] - (milestones[day - 1] ?? 0);
        }
        due *= dailyTarget || 1;
        const goal = habit.goal * goalDays / 7;
        const denominator = mode === 'pace' ? due : goal;
        const ready = !habit.readiness || data[habit.readiness];
        // A dated record establishes coverage. Blank dates after that count as missed days.
        let first = null;
        const starts = habit.key === 'todo' ? data.taskCreations : [];
        for (const date of starts) if (!first || date < first) first = date;
        for (const row of data.rows.values()) {
          if ((!first || row.date < first) && completed(row, habit)) first = row.date;
        }
        const scores = periods.map((period, week) => {
          if (!ready || (week > 0 && (!first || first > period.start))) return null;
          if (dailyTarget) {
            const pointsByDay = period.rows.map(row => row.taskPoints ?? Number(completed(row, habit)));
            const logged = pointsByDay.reduce((sum, points) => sum + points, 0);
            const credited = pointsByDay.reduce((sum, points) => sum + Math.min(points, dailyTarget), 0);
            return {
              logged,
              score: denominator ? Math.min(100 * credited / denominator, 100) : null,
              bonus: logged - credited,
            };
          }
          const logged = period.rows.filter(row => completed(row, habit)).length;
          return {
            logged,
            score: denominator ? 100 * Math.min(logged / denominator, 1) : null,
            bonus: Math.max(0, logged - Math.ceil(goal)),
          };
        });
        return { ...habit, goal, due, denominator, scores };
      });
      const eligible = habits.filter(habit => habit.denominator > 0);
      const scores = periods.map((_, week) => {
        if (!eligible.length || eligible.some(habit => habit.scores[week] === null)) return null;
        return mean(eligible.map(habit => habit.scores[week].score));
      });
      const comparable = scores.slice(1).flatMap((score, index) => score === null ? [] : [index + 1]);
      return {
        ...category,
        current: scores[0],
        previous: scores[1],
        average: comparable.length ? mean(comparable.map(week => scores[week])) : null,
        sampleSize: comparable.length,
        habits: habits.map(({ scores: records, ...habit }) => {
          const history = comparable.map(week => records[week]).filter(Boolean);
          return {
            ...habit,
            current: records[0],
            previous: scores[1] === null ? null : records[1],
            average: history.length === comparable.length && history.length ? {
              logged: mean(history.map(record => record.logged)),
              score: habit.denominator ? mean(history.map(record => record.score)) : null,
              bonus: mean(history.map(record => record.bonus)),
            } : null,
          };
        }),
      };
    });
  }
  function currentStreak(data, { key, streakUnit }, end) {
    const done = date => data.rows.get(date)?.active.has(key);
    if (streakUnit === 'week') {
      let monday = shift(end, -weekday(end));
      const weekDone = through => {
        for (let date = through; date >= monday; date = shift(date, -1)) {
          if (done(date)) return true;
        }
        return false;
      };
      // The current week is still open, so only count it if it has a check-in.
      let run = Number(weekDone(end));
      for (monday = shift(monday, -7); weekDone(shift(monday, 6)); monday = shift(monday, -7)) run++;
      return run;
    }

    let run = 0;
    for (let date = end; ; date = shift(date, -1)) {
      if (streakUnit === 'weekday' && weekday(date) >= 5) continue;
      if (!done(date)) return run;
      run++;
    }
  }
  function compare(data, end, length) {
    const recent = days(data, end, length), previous = days(data, shift(end, -length), length);
    return activities.map((a, index) => {
      const known = available(data, a.key), now = recent.filter(r => r.active.has(a.key)).length, old = previous.filter(r => r.active.has(a.key)).length;
      return { ...a, index, now: known ? now : null, old: known ? old : null, change: known ? (now - old) / length * 100 : null, run: known ? currentStreak(data, a, end) : null };
    });
  }
  function streakLeaderboard(data, end, length) {
    const logged = new Set();
    for (const [date, row] of data.rows) {
      if (date <= end) for (const key of row.active) logged.add(key);
    }
    const ranked = compare(data, end, length)
      .filter(activity => activity.run !== null && logged.has(activity.key))
      .sort((a, b) => b.run - a.run || b.now - a.now || a.index - b.index);
    const longest = ranked.filter(activity => activity.run > 0)
      .slice(0, Math.min(5, Math.ceil(ranked.length / 2)));
    const shortest = ranked.slice(longest.length).reverse().slice(0, 5);
    return { longest, shortest };
  }
  function weekdays(data, key, end, length) {
    const result = Array.from({ length: 7 }, () => ({ logged: 0, total: 0 }));
    for (const row of days(data, end, length)) { const cell = result[weekday(row.date)]; cell.total++; if (row.active.has(key)) cell.logged++; }
    return available(data, key) ? result : result.map(cell => ({ ...cell, logged: null }));
  }
  function todoWeekdays(data, end, length) {
    const result = Array.from({ length: 7 }, () => ({ created: 0, completed: 0 }));
    if (!data.todosLoaded) return result.map(() => ({ created: null, completed: null }));
    const start = shift(end, 1 - length);
    for (const date of data.taskCreations) if (date >= start && date <= end) result[weekday(date)].created++;
    for (const row of days(data, end, length)) result[weekday(row.date)].completed += row.tasks || 0;
    return result;
  }
  function todoTimes(data, end, length) {
    const start = shift(end, 1 - length), cells = Array.from({ length: 7 }, () => Array.from({length:4}, () => ({created:0,completed:0})));
    if (!data.todosLoaded) return cells;
    for (const stamp of data.taskCreationTimes) {
      const time = new Date(stamp), date = dateKey(time);
      if (date >= start && date <= end) cells[weekday(date)][Math.floor(time.getHours() / 6)].created++;
    }
    for (const event of data.events) if (event.kind === 'todo' && event.date >= start && event.date <= end) cells[weekday(event.date)][Math.floor(event.hour / 6)].completed++;
    return cells;
  }
  function times(data, kind, end, length) {
    const start = shift(end, 1 - length), cells = Array.from({ length: 7 }, () => [0, 0, 0, 0]);
    for (const event of data.events) if (event.date >= start && event.date <= end && (kind === 'all' || kind === event.kind)) cells[weekday(event.date)][Math.floor(event.hour / 6)]++;
    return cells;
  }
  function weeks(data, kind, end, length) {
    if (length === undefined) {
      end = shift(end, -(weekday(end) + 1) % 7);
      length = 56;
    }
    const first = [...data.rows.keys(), ...(kind === 'todo' ? data.taskCreations : [])].sort()[0];
    const rangeStart = shift(end, 1 - length);
    const calendarStart = shift(rangeStart, -weekday(rangeStart));
    return Array.from({ length: Math.ceil((length + weekday(rangeStart)) / 7) }, (_, i) => {
      const monday = shift(calendarStart, i * 7), sunday = shift(monday, 6);
      const start = monday < rangeStart ? rangeStart : monday;
      const until = sunday > end ? end : sunday;
      const records = days(data, until, 7).filter(row => row.date >= start);
      let value = null;
      if (first && until >= first) {
        if (kind === 'todo' && data.todosLoaded) value = records.reduce((sum, r) => sum + (r.tasks || 0), 0);
        if (kind === 'pomodoro' && data.known.has('pomodoro')) value = records.some(r => r.active.has('pomodoro') && r.focusMinutes === null) ? null : records.reduce((sum, r) => sum + (r.focusMinutes || 0), 0) / 60;
        if (kind === 'japanese' && ['katakana', 'listening', 'kanji'].some(k => data.known.has(k))) value = records.filter(r => ['katakana', 'listening', 'kanji'].some(k => r.active.has(k))).length;
      }
      const created = kind === 'todo' && value !== null
        ? data.taskCreations.filter(date => date >= start && date <= until).length : null;
      return { start, end: until, value, created };
    });
  }
  function cardioDays(readings, end, length) {
    return Array.from({ length }, (_, index) => {
      const date = shift(end, index - length + 1);
      let sum = 0, count = 0, hrvSum = 0, hrvNights = 0;
      for (let offset = 0; offset < 7; offset++) {
        const { resting, hrv } = readings.get(shift(date, -offset)) || {};
        if (positive(resting)) {
          sum += resting;
          count++;
        }
        if (positive(hrv)) {
          hrvSum += hrv;
          hrvNights++;
        }
      }
      const { resting, hrv } = readings.get(date) || {};
      return {
        date, average: count ? sum / count : null,
        resting: positive(resting) ? resting : null,
        hrv: positive(hrv) ? hrv : null,
        hrvAverage: hrvNights >= 3 ? hrvSum / hrvNights : null,
        hrvNights,
      };
    });
  }
  return { activities, habitCategories, dateKey, validDate, shift, weekday, build, daySummary, available, days, weeklyHabitBalance, habitBalance, compare, streakLeaderboard, weekdays, todoWeekdays, todoTimes, times, weeks, cardioDays };
});
