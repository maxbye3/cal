const test = require('node:test');
const assert = require('node:assert/strict');
const {execFileSync} = require('node:child_process');
const path = require('node:path');
const model = require('../insights-model.js');
const snapshot = (extra = {}) => model.build({ completions: {}, entries: {}, events: [], todosLoaded: true, ...extra });
test('periods use complete civil dates, count each activity once, and keep unknown spokes', () => {
  const data = snapshot({completions: {
    exercised: new Set(['2026-12-03','2026-12-04','2026-12-10','2026-12-11','2026-02-31']),
    ramen: new Set(['2026-12-07', '2026-12-10']),
    kanjiStats: {'2026-12-09':{answered:3,correct:0}},
    dailyCounts: {'2026-12-10': {exercised: 4},'2026-12-09':{katakana:0,katakanaAccuracy:{correct:0,attempted:3}}},
  }, entries: {'2026-12-10':'An entry','2026-12-09':'  ','bad-date':'ignore'}});
  const scores = model.compare(data,'2026-12-10',7);
  assert.equal(scores.length,14);
  assert.equal(scores.find(a=>a.key==='ramen').now,2);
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
  const keys = model.activities.filter(activity => !['journal', 'todo', 'pomodoro', 'ramen'].includes(activity.key)).map(activity => activity.key);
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
