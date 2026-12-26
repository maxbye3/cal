const test = require('node:test');
const assert = require('node:assert/strict');
const {execFileSync} = require('node:child_process');
const path = require('node:path');
const model = require('../insights-model.js');
const snapshot = (extra = {}) => model.build({ completions: {}, entries: {}, events: [], todosLoaded: true, ...extra });
test('cardio averages use six calendar days of lookback and preserve sparse overnight HRV readings', () => {
  const readings = new Map([
    ['2026-10-23', { resting: 60 }],
    ['2026-10-25', { resting: 56, hrv: 43.5 }],
    ['2026-10-28', { resting: null, hrv: 44 }],
  ]);
  const wide = model.cardioDays(readings, '2026-11-02', 12);
  const narrow = model.cardioDays(readings, '2026-11-02', 9);
  assert.deepEqual(narrow, wide.slice(3));
  assert.deepEqual(narrow[0], { date: '2026-10-25', average: 58, resting: 56, hrv: 43.5, hrvAverage: null, hrvNights: 1 });
  assert.deepEqual(narrow.filter(day => day.hrv !== null).map(day => day.date), ['2026-10-25', '2026-10-28']);
  assert.equal(narrow[3].hrv, 44);
  assert.equal(narrow[5].average, 56);
  assert.deepEqual(narrow.at(-1), { date: '2026-11-02', average: null, resting: null, hrv: null, hrvAverage: null, hrvNights: 1 });
  const restingOnly = model.cardioDays(new Map([['2026-11-02', { resting: 56 }]]), '2026-11-02', 7);
  assert.ok(restingOnly.every(day => day.hrv === null));
  assert.equal(restingOnly.at(-1).average, 56);
});
test('the HRV trend averages at least three measured nights in the trailing seven dates', () => {
  const readings = new Map([
    ['2026-12-20', { hrv: 42 }],
    ['2026-12-21', { hrv: 44 }],
    ['2026-12-22', { hrv: 0 }],
    ['2026-12-25', { hrv: 49 }],
  ]);
  const rows = model.cardioDays(readings, '2026-12-27', 4);
  assert.deepEqual(rows.map(({ hrv, hrvAverage, hrvNights }) => [hrv, hrvAverage, hrvNights]), [
    [null, null, 2], [49, 45, 3], [null, 45, 3], [null, null, 2],
  ]);
});
test('periods use complete civil dates, count each activity once, and keep unknown spokes', () => {
  const data = snapshot({completions: {
    exercised: new Set(['2026-12-03','2026-12-04','2026-12-10','2026-12-11','2026-02-31']),
    ramen: new Set(['2026-12-07', '2026-12-10']),
    journalCompilation: new Set(['2026-12-08']),
    kanjiStats: {'2026-12-09':{answered:3,correct:0}},
    dailyCounts: {'2026-12-10': {exercised: 4},'2026-12-09':{katakana:0,katakanaAccuracy:{correct:0,attempted:3}}},
  }, entries: {'2026-12-10':'An entry','2026-12-09':'  ','bad-date':'ignore'}});
  const scores = model.compare(data,'2026-12-10',7);
  assert.equal(scores.length,15);
  assert.equal(scores.find(a=>a.key==='ramen').now,2);
  assert.equal(scores.find(a=>a.key==='journalCompilation').now,1);
  assert.equal(scores.some(a => a.key.startsWith('gettysburg')), false);
  const exercise = scores.find(a=>a.key==='exercised');
  assert.equal(exercise.now,2); assert.equal(exercise.old,1); assert.equal(exercise.run,1);
  assert.equal(scores.find(a=>a.key==='katakana').now,1);
  assert.equal(scores.find(a=>a.key==='kanji').now,1);
  assert.equal(scores.find(a=>a.key==='journal').now,1);
  assert.equal(scores.find(a=>a.key==='creatine').now,null);
  assert.equal(data.rows.has('2026-02-31'),false);
  assert.equal(model.days(data,'2026-12-10',7)[0].date,'2026-12-04');
});
test('unavailable task data never becomes zero task activity; journal and input records stay intact', () => {
  const input={completions:{todo:new Set(['2026-12-10']),dailyCounts:{'2026-12-10':{todo:2}}},entries:{'2026-12-10':'Keep private'},events:[{kind:'todo',completedAt:new Date(2026,11,10,12).getTime()}],todosLoaded:false};
  const data=model.build(input);
  assert.equal(model.compare(data,'2026-12-10',7).find(a=>a.key==='todo').now,null);
  assert.equal(data.events.length,0);assert.equal(input.entries['2026-12-10'],'Keep private');
  assert.equal(input.completions.todo.size,1);
  assert.equal(model.compare(snapshot(),'2026-12-10',7).find(a=>a.key==='todo').now,0);
});
test('time bins reject invalid events, exclude dates outside the window and keep unknown times absent', () => {
  const stamp=(day,hour)=>new Date(2026,11,day,hour,30).getTime();
  const data=snapshot({completions:{exercised:new Set(['2026-12-10'])},events:[
    {kind:'todo',completedAt:stamp(10,0),label:'<img src=x onerror=alert(1)>'},
    {kind:'pomodoro',completedAt:stamp(10,18),minutes:45},
    {kind:'todo',completedAt:stamp(11,12)},{kind:'todo',completedAt:NaN},
    {kind:'todo',completedAt:0},{kind:'exercised',completedAt:stamp(10,12)},
  ]});
  const cells=model.times(data,'all','2026-12-10',7);
  assert.deepEqual(cells[3],[1,0,0,1]);
  assert.equal(model.times(data,'todo','2026-12-10',7).flat().reduce((a,b)=>a+b),1);
  assert.equal(data.rows.get('2026-12-10').events.length,2);
  assert.equal(data.rows.get('2026-12-10').active.has('exercised'),true);
});
test('weekly focus totals use recorded minutes, preserve missing historic counts, and end on Sunday', () => {
  const data=snapshot({completions:{pomodoro:new Set(['2026-12-06','2026-11-29']),dailyCounts:{'2026-12-06':{pomodoroMinutes:135},'2026-12-07':{pomodoroMinutes:45}}}});
  const weeks=model.weeks(data,'pomodoro','2026-12-10');
  assert.equal(weeks.length,8);assert.equal(weeks[7].end,'2026-12-06');assert.equal(weeks[7].value,2.25);
  assert.equal(weeks[6].value,null);assert.equal(weeks[0].value,null);
  assert.equal(model.weeks(data,'pomodoro','2026-12-06')[7].end,'2026-12-06');
});
test('weekday denominators include days with no recorded activity', () => {
  const data=snapshot({completions:{exercised:new Set(['2026-12-10']),quietMoment:new Set(['2026-12-10','2026-12-09'])}});
  const weekdays=model.weekdays(data,'exercised','2026-12-10',7);
  assert.equal(weekdays.every(w=>w.total===1),true);assert.equal(weekdays[3].logged,1);
});
test('day summary separates stamped routines, completed recitations, and pending activities', () => {
  const date = '2026-12-15';
  const input = {
    completions: {
      quietMoment: new Set([date]), exercised: new Set([date]), flossing: new Set([date]),
      countries: new Set(['2026-12-14']), burns: new Set([date]),
      dailyCounts: { [date]: { burns: 4, katakana: 3 } },
    },
    burnsCompleted: new Set(['2026-12-14']),
    events: [{ kind: 'todo', completedAt: new Date(2026, 11, 15, 12).getTime(), label: 'Send report' }],
  };
  const today = model.daySummary(snapshot(input), date);
  assert.deepEqual(today.completed, ['Quiet moment', 'Exercise', 'Flossing']);
  assert.ok(today.pending.includes('Geography quiz'));
  assert.ok(today.pending.includes('Robert Burns poem'));
  assert.ok(today.pending.includes('Katakana'));
  assert.ok(!today.pending.includes('Ramen video'));
  assert.equal(today.events[0].label, 'Send report');
  const yesterday = model.daySummary(snapshot(input), '2026-12-14');
  assert.deepEqual(yesterday.completed, ['Geography quiz', 'Robert Burns poem']);
  assert.ok(yesterday.pending.includes('Flossing'));
});
test('streak leaderboard ranks five per end by current run and breaks ties by days logged', () => {
  const end = '2026-12-10';
  const keys = model.activities.filter(activity => !['journal', 'todo', 'pomodoro', 'ramen', 'journalCompilation'].includes(activity.key)).map(activity => activity.key);
  const runs = [8, 4, 4, 3, 2, 1, 1, 0, 0, 0];
  const completions = Object.fromEntries(keys.map((key, index) => [key, [
    '2026-11-10',
    ...Array.from({ length: runs[index] }, (_, offset) => model.shift(end, -offset)),
  ]]));
  completions[keys[2]].push('2026-12-04');
  completions[keys[5]].push('2026-12-04');
  completions[keys[8]].push('2026-12-04');
  completions.pomodoro = ['2026-12-11'];
  const { longest, shortest } = model.streakLeaderboard(snapshot({ completions }), end, 7);
  assert.deepEqual(longest.map(({ key, run }) => [key, run]), [0, 2, 1, 3, 4].map(index => [keys[index], runs[index]]));
  assert.deepEqual(shortest.map(({ key, run }) => [key, run]), [9, 7, 8, 6, 5].map(index => [keys[index], runs[index]]));
});
test('streak leaderboard keeps smaller rankings distinct and includes inactive logged activities', () => {
  const data = snapshot({ completions: {
    exercised: ['2026-12-10', '2026-12-09'],
    quietMoment: ['2026-12-10'],
    aiInvestment: ['2026-12-10'],
    flossing: ['2026-12-01'],
  } });
  const { longest, shortest } = model.streakLeaderboard(data, '2026-12-10', 7);
  assert.deepEqual(longest.map(({ key }) => key), ['exercised', 'aiInvestment']);
  assert.deepEqual(shortest.map(({ key, run }) => [key, run]), [['flossing', 0], ['quietMoment', 1]]);
  assert.deepEqual(model.streakLeaderboard(data, '2026-11-30', 7), { longest: [], shortest: [] });
});
test('weekly check-in streaks count one per Monday–Sunday week and allow an open week', () => {
  const data = snapshot({ completions: {
    ramen: ['2026-12-06', '2026-12-14', '2026-12-20', '2026-12-23'],
    journalCompilation: ['2026-12-13', '2026-12-14', '2026-12-27'],
  } });
  const streak = (key, end) => model.compare(data, end, 7).find(activity => activity.key === key);
  assert.equal(streak('ramen', '2026-12-22').run, 1);
  assert.equal(streak('ramen', '2026-12-23').run, 2);
  assert.equal(streak('ramen', '2027-01-04').run, 0);
  assert.equal(streak('journalCompilation', '2026-12-26').run, 2);
  assert.equal(streak('journalCompilation', '2026-12-27').run, 3);
});
test('Pomodoro streaks skip weekends and stop at a missing weekday', () => {
  const data = snapshot({ completions: {
    pomodoro: ['2026-12-10', '2026-12-11', '2026-12-12', '2026-12-14', '2026-12-16'],
    creatine: ['2026-12-11'],
  } });
  const streak = (key, end) => model.compare(data, end, 7).find(activity => activity.key === key).run;
  assert.equal(streak('pomodoro', '2026-12-13'), 2);
  assert.equal(streak('pomodoro', '2026-12-14'), 3);
  assert.equal(streak('pomodoro', '2026-12-15'), 0);
  assert.equal(streak('pomodoro', '2026-12-16'), 1);
  assert.equal(streak('creatine', '2026-12-12'), 0);
});
test('civil date shifts cross DST and timestamps group in the browser timezone', () => {
  const modulePath=path.resolve(__dirname,'../insights-model.js');
  const script=`const m=require(${JSON.stringify(modulePath)});const d=m.build({todosLoaded:true,events:[{kind:'todo',completedAt:Date.parse('2026-12-11T01:30:00Z')}]});process.stdout.write(JSON.stringify({date:d.events[0].date,hour:d.events[0].hour,shift:m.shift('2026-03-07',2),days:m.days(d,'2026-03-10',7).map(r=>r.date)}))`;
  const result=JSON.parse(execFileSync(process.execPath,['-e',script],{env:{...process.env,TZ:'America/New_York'}}));
  assert.equal(result.date,'2026-12-10');assert.equal(result.hour,20);assert.equal(result.shift,'2026-03-09');
  assert.equal(result.days.length,7);assert.equal(new Set(result.days).size,7);assert.equal(result.days[0],'2026-03-04');
});
test('weekday task bars count additions and completions separately within the selected period', () => {
 const stamp = (day) => new Date(2026,11,day,12).getTime();
 const data=model.build({todosLoaded:true,todoCreatedAt:[stamp(7),stamp(7),stamp(8),stamp(1),stamp(14),NaN,0],completions:{dailyCounts:{'2026-12-07':{todo:1},'2026-12-08':{todo:3}}}});
 const bars=model.todoWeekdays(data,'2026-12-13',7);
 assert.deepEqual(bars[0],{created:2,completed:1});assert.deepEqual(bars[1],{created:1,completed:3});assert.deepEqual(bars[6],{created:0,completed:0});
 assert.deepEqual(model.todoWeekdays(model.build({todosLoaded:false,todoCreatedAt:[stamp(7)]}),'2026-12-13',7)[0],{created:null,completed:null});
});
test('task time bins distinguish added and completed events using local hours',()=>{
 const stamp=(day,hour)=>new Date(2026,11,day,hour,30).getTime();
 const data=model.build({todosLoaded:true,todoCreatedAt:[stamp(7,1),stamp(7,7),stamp(7,7),stamp(14,7)],events:[{kind:'todo',completedAt:stamp(7,19)},{kind:'pomodoro',completedAt:stamp(7,7)}]});
 const cells=model.todoTimes(data,'2026-12-13',7);
 assert.deepEqual(cells[0][0],{created:1,completed:0});assert.deepEqual(cells[0][1],{created:2,completed:0});assert.deepEqual(cells[0][3],{created:0,completed:1});
 assert.equal(cells.flat().reduce((sum,c)=>sum+c.created+c.completed,0),4);
 assert.equal(model.todoTimes(model.build({todosLoaded:false}),'2026-12-13',7).flat().reduce((sum,c)=>sum+c.created+c.completed,0),0);
});
test('weekly task totals compare creations and completions in their own calendar weeks', () => {
  const stamp = day => new Date(2026, 11, day, 12).getTime();
  const data = model.build({ todosLoaded: true, todoCreatedAt: [stamp(3), stamp(3), stamp(7), stamp(14)],
    completions: { dailyCounts: { '2026-12-08': { todo: 4 } } } });
  const weeks = model.weeks(data, 'todo', '2026-12-13');
  assert.deepEqual(weeks.slice(-2).map(({ created, value }) => [created, value]), [[2, 0], [1, 4]]);
  assert.equal(model.weeks(model.build({ todosLoaded: false }), 'todo', '2026-12-13').at(-1).created, null);
});

const balance = (data, date, mode) => model.weeklyHabitBalance(data, date, mode);
const categoryAt = (data, date, key, mode) => balance(data, date, mode).categories.find(category => category.key === key);
const habitAt = (data, date, key, mode) => balance(data, date, mode).categories.flatMap(category => category.habits).find(habit => habit.key === key);
const weekDates = ['2026-12-14', '2026-12-15', '2026-12-16', '2026-12-17', '2026-12-18', '2026-12-19', '2026-12-20'];

test('exercise milestones count early workouts and exclude exercise from pace until it is due', () => {
  const data = snapshot({ completions: { exercised: [weekDates[0]], creatine: weekDates } });
  const tuesday = habitAt(data, weekDates[1], 'exercise');
  assert.equal(tuesday.due, 0);
  assert.deepEqual(tuesday.current, { score: null, logged: 1, bonus: 0 });
  assert.equal(categoryAt(data, weekDates[1], 'physical').current, 50);
  assert.equal(habitAt(data, weekDates[2], 'exercise').current.score, 100);
  assert.equal(Math.round(habitAt(data, weekDates[2], 'exercise', 'weekly').current.score), 33);
  const custom = model.weeklyHabitBalance(data, weekDates[1], 'pace', {
    daily: [1, 2, 3, 4, 5, 6, 7], exercise: [0, 1, 1, 1, 2, 2, 3],
  });
  assert.equal(custom.categories[0].habits[0].current.score, 100);
});

test('habit balance caps bonuses and weights habit scores equally', () => {
  const completions = { exercised: weekDates.slice(0, 3), creatine: weekDates.slice(0, 5), flossing: weekDates };
  const sunday = weekDates[6];
  for (const mode of ['pace', 'weekly']) {
    assert.equal(Math.round(categoryAt(snapshot({ completions }), sunday, 'physical', mode).current), 90);
  }
  completions.exercised = weekDates.slice(0, 5);
  assert.deepEqual(habitAt(snapshot({ completions }), sunday, 'exercise', 'weekly').current, { score: 100, logged: 5, bonus: 2 });
  assert.equal(Math.round(categoryAt(snapshot({ completions }), sunday, 'physical', 'weekly').current), 90);
});

test('weekly comparisons align cutoffs and share comparable weeks with the habit breakdown', () => {
  const wednesday = weekDates[2];
  const shifts = weeks => weekDates.map(date => model.shift(date, -7 * weeks));
  const [last, second, third, fourth] = [1, 2, 3, 4].map(shifts);
  const data = snapshot({ completions: {
    katakana: [fourth[0], last[0], wednesday], listening: [last[0], last[4], wednesday],
    kanji: [wednesday, weekDates[5]], aiInvestment: [third[0], last[0], last[4], weekDates[0]],
    countries: [third[0], second[1], last[0], last[4], weekDates[0]],
  } });
  for (const mode of ['pace', 'weekly']) {
    const learning = categoryAt(data, wednesday, 'learning', mode);
    assert.equal(learning.sampleSize, 3);
    assert.equal(learning.habits[0].current.logged, 1);
    assert.equal(learning.habits[0].previous.logged, 1);
    assert.equal(learning.habits[0].average.logged, 1 / 3);
    assert.equal(learning.habits[0].previous.score, 100 * (1 / (mode === 'pace' ? 3 : 7)));
    assert.equal(learning.current, learning.previous);
    assert.ok(learning.average < learning.previous);
  }
});

test('Productivity scores and comparisons use task completions only', () => {
  const end = weekDates[3];
  const lastWeek = weekDates.map(date => model.shift(date, -7));
  const todo = [...weekDates.slice(0, 2), ...lastWeek.slice(0, 4)];
  const pomodoro = [...weekDates, ...lastWeek.slice(0, 1)];
  const baseline = snapshot({ completions: { todo } });
  const withPomodoro = snapshot({ completions: { todo, pomodoro } });
  for (const mode of ['pace', 'weekly']) {
    const result = categoryAt(withPomodoro, end, 'productivity', mode);
    assert.deepEqual(result.habits.map(habit => habit.key), ['todo']);
    assert.deepEqual(result, categoryAt(baseline, end, 'productivity', mode));
  }
});

test('unavailable task and diary records do not count as missed days', () => {
  const unavailable = snapshot({ todosLoaded: false, diaryReady: false, completions: { quietMoment: weekDates } });
  assert.equal(categoryAt(unavailable, weekDates[2], 'mental').current, null);
  assert.equal(categoryAt(unavailable, weekDates[2], 'productivity').previous, null);
  assert.equal(habitAt(unavailable, weekDates[2], 'journal').current, null);
  const ready = snapshot({ diaryReady: true, entries: { [weekDates[0]]: 'Entry' } });
  assert.equal(habitAt(ready, weekDates[2], 'journal').current.logged, 1);
  assert.equal(categoryAt(ready, weekDates[2], 'mental').previous, null);
});

test('the Tasks score credits up to ten difficulty points per day in both chart modes', () => {
  const [monday, tuesday, wednesday] = weekDates;
  const previous = model.shift(monday, -7);
  const data = snapshot({ completions: { pomodoro: [previous], dailyCounts: {
    [previous]: { todo: 1, todoPoints: 5 },
    [monday]: { todo: 2, todoPoints: 10 },
    [tuesday]: { todo: 4, todoPoints: 15 },
    [wednesday]: { todo: 4 },
  } } });
  const tasks = (date, mode) => habitAt(data, date, 'todo', mode);
  assert.deepEqual(tasks(monday).current, { logged: 10, score: 100, bonus: 0 });
  assert.equal(tasks(monday).previous.score, 50);
  assert.deepEqual(tasks(tuesday).current, { logged: 25, score: 100, bonus: 5 });
  assert.deepEqual(tasks(wednesday).current, { logged: 29, score: 80, bonus: 5 });
  assert.equal(tasks(wednesday, 'weekly').goal, 70);
  assert.equal(tasks(wednesday, 'weekly').current.score, 100 * 24 / 70);
  assert.deepEqual(model.todoWeekdays(data, wednesday, 7).slice(0, 3).map(day => day.completed), [2, 4, 4]);
});

test('selected weekly totals include both partial boundary weeks and only dates in the range', () => {
  const stamp = date => new Date(date + 'T12:00:00').getTime();
  const dates = ['2026-12-11', '2026-12-12', '2026-12-13', '2026-12-14', '2026-12-15'];
  const data = snapshot({
    todoCreatedAt: dates.map(stamp),
    completions: { dailyCounts: Object.fromEntries(dates.map(date => [date, { todo: 1 }])) },
  });
  assert.deepEqual(model.weeks(data, 'todo', '2026-12-14', 3), [
    { start: '2026-12-12', end: '2026-12-13', value: 2, created: 2 },
    { start: '2026-12-14', end: '2026-12-14', value: 1, created: 1 },
  ]);
  const fullYear = model.weeks(data, 'todo', '2026-12-14', 365);
  assert.equal(fullYear[0].start, model.shift('2026-12-14', -364));
  assert.equal(fullYear.at(-1).end, '2026-12-14');
  assert.equal(fullYear.reduce((sum, week) => sum + (week.value ?? 0), 0), 4);
});

test('habit balance scores the selected dates against scheduled days and matches comparison weekdays', () => {
  const end = '2026-12-16';
  const data = snapshot({ completions: {
    exercised: ['2026-11-30', '2026-12-05', '2026-12-12', '2026-12-16', '2026-12-17'],
  } });
  const exercise = result => result.categories[0].habits.find(habit => habit.key === 'exercise');
  const short = model.habitBalance(data, end, 3);
  const wide = model.habitBalance(data, end, 9);
  assert.equal(exercise(short).due, 1);
  assert.equal(exercise(short).current.logged, 1);
  assert.equal(wide.stride, 14);
  assert.equal(exercise(wide).due, 4);
  assert.equal(exercise(wide).current.logged, 2);
  assert.equal(exercise(model.habitBalance(data, end, 3, 'weekly')).goal, 9 / 7);
});
