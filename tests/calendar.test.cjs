const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const vm = require('node:vm');
const path = require('node:path');
const root = path.resolve(__dirname, '..');
const keys = ['aiInvestment', 'quietMoment', 'exercised', 'countries','flossing','creatine'];
function launch(saved = new Map(), clock = {now: new Date(2026, 11, 3, 12).getTime()}, cloud = null) {
  const nodes = {};
  const node = () => ({children:[], attributes:{}, dataset:{}, style:{}, classList:{add(){}}, addEventListener(type,fn){this[type]=fn;}, setAttribute(k,v){this.attributes[k]=v;}, appendChild(n){this.children.push(n);}, replaceChildren(){this.children=[];}});
  for (const match of fs.readFileSync(path.join(root,'index.html'),'utf8').matchAll(/id="([^"]+)"/g)) nodes[match[1]]=node();
  const events={}; let completions;
  class Clock extends Date {constructor(...args){super(...(args.length?args:[clock.now]));}}
  const storage={getItem:k=>saved.get(k)||null,setItem:(k,v)=>saved.set(k,v)};
  const window={CALENDAR_FIREBASE_ONLY:!!cloud,CalendarCloud:cloud,PracticeUI:{hats(){const activity=JSON.parse(saved.get('gettysburg-activity-v1')||'{}'); return new Set(Object.keys(activity));}},PracticeGacha:{update(c){completions=c;}},addEventListener:(type,fn)=>events[type]=fn,setInterval(){}};
  vm.runInNewContext(fs.readFileSync(path.join(root,'calendar.js'),'utf8'),{Date:Clock,Intl,localStorage:storage,window,document:{getElementById:id=>nodes[id],querySelector:s=>nodes[s.slice(1)],createElement:node}});
  return {nodes,saved,events,clock,storage,completions:()=>completions,cell:date=>nodes['calendar-grid'].children.find(c=>c.dataset.date===date)};
}
test('icons stamp once, survive reload, and become available after midnight',()=>{
 let app=launch();
 for(const key of keys){app.nodes['checkin-'+key].click();app.nodes['checkin-'+key].click();assert.deepEqual(JSON.parse(app.saved.get('practice-checkins-v1'))[key],['2026-12-03']);assert.equal(app.nodes['checkin-'+key].attributes['aria-pressed'],'true');}
 app=launch(app.saved);for(const key of keys)assert.equal(app.nodes['checkin-'+key].disabled,true);
 app.clock.now=new Date(2026,11,4,1).getTime();app.events.focus();for(const key of keys)assert.equal(app.nodes['checkin-'+key].disabled,false);
 assert.equal(app.nodes['calendar-grid'].children.length,42);
});
test('existing stamps and scores appear without rewriting practice history',()=>{
 const saved=new Map([
 ['katakana-quest-progress-v1',JSON.stringify({days:{'2026-12-02':{completed:true}},listeningSession:{date:'2026-12-02',answers:Array(10).fill({})}})],
 ['katakana-quest-kanji-v1',JSON.stringify({completedDays:['2026-12-02'],dailyStats:{'2026-12-02':{answered:14,correct:12}}})],
 ['exercise-album-snapshot-v1',JSON.stringify({earnedDays:['2026-12-02']})],
 ['gettysburg-activity-v1',JSON.stringify({'2026-12-02':true})],
 ['katakana-quest-gacha-v1','{"bestStreak":30}']]);
 const before=new Map(saved);const app=launch(saved);
 for(const key of ['katakana','listening','kanji','exercised','gettysburg'])assert.ok(app.completions()[key].has('2026-12-02'));
 assert.doesNotMatch(app.cell('2026-12-02').attributes['aria-label'],/correct/);
 app.nodes['week-view'].click();assert.match(app.cell('2026-12-02').attributes['aria-label'],/12 successful exercises/);app.nodes['month-view'].click();
 app.nodes['checkin-aiInvestment'].click();for(const [key,value] of before)assert.equal(saved.get(key),value);
 app.nodes['previous-month'].click();assert.equal(app.nodes['month-label'].textContent,'November 2026');app.nodes['next-month'].click();assert.equal(app.nodes['month-label'].textContent,'December 2026');
});
test('a failed save does not award a stamp; another tab preserves other check-ins',()=>{
 const app=launch();app.storage.setItem=()=>{throw Error('full');};app.nodes['checkin-exercised'].click();assert.equal(app.completions().exercised.size,0);assert.match(app.nodes['checkin-status'].textContent,/could not save/);
 const a=launch(),b=launch(a.saved);a.nodes['checkin-aiInvestment'].click();b.nodes['checkin-quietMoment'].click();a.nodes['checkin-exercised'].click();b.nodes['checkin-countries'].click();a.nodes['checkin-flossing'].click();b.nodes['checkin-creatine'].click();for(const key of keys)assert.equal(JSON.parse(a.saved.get('practice-checkins-v1'))[key].length,1);
});

const text=node=>String(node.textContent||'')+(node.children||[]).map(text).join(' ');
test('week shows per-category successes and Burns words, including partial practice; month shows only earned stamps',()=>{
 const saved=new Map([
 ['katakana-quest-progress-v1',JSON.stringify({days:{'2026-12-03':{correct:4}},listeningDailyStats:{'2026-12-03':{previous:7,correct:8}},listeningSession:{date:'2026-12-03',answers:[{gotIt:true},{gotIt:false}]}})],
 ['katakana-quest-kanji-v1',JSON.stringify({day:{date:'2026-12-03',answers:[{correct:true},{correct:true,assisted:true},{correct:false}],reviewAnswers:[{correct:true}]}})],
 ['burns-activity-v1','{"2026-12-03":true}'],['burns-daily-words-v1','{"2026-12-03":{"a":12,"b":4}}']]);
 const app=launch(saved);assert.doesNotMatch(text(app.cell('2026-12-03')),/words|correct/);
 app.nodes['week-view'].click();assert.equal(app.nodes['calendar-grid'].children.length,7);
 const cell=app.cell('2026-12-03');assert.match(text(cell),/16 words/);assert.match(text(cell),/Accuracy not saved/);assert.match(text(cell),/8 correct/);assert.match(text(cell),/2 correct/);assert.match(text(cell),/14 Japanese correct/);
 app.nodes['next-month'].click();assert.ok(app.cell('2026-12-10'));assert.equal(app.nodes['next-month'].attributes['aria-label'],'Next week');
 app.nodes['calendar-today'].click();assert.ok(app.cell('2026-12-03'));
 app.nodes['month-view'].click();assert.equal(app.nodes['calendar-grid'].children.length,42);assert.doesNotMatch(text(app.cell('2026-12-03')),/words|correct/);
});
test('Gettysburg completion is a single permanent milestone on 5 December, independent of the current date',()=>{
 const app=launch();assert.ok(app.completions().gettysburgComplete.has('2026-12-05'));
 assert.match(app.cell('2026-12-05').attributes['aria-label'],/Gettysburg Address completed/);
 app.clock.now=new Date(2026,11,6,12).getTime();app.events.focus();assert.equal(app.completions().gettysburgComplete.size,1);assert.ok(app.completions().gettysburgComplete.has('2026-12-05'));
});

test('historical stamps without recorded answer counts never invent zero successes',()=>{
 const saved=new Map([['katakana-quest-progress-v1','{"days":{"2026-12-03":{"completed":true}},"listeningCompletedDays":["2026-12-03"]}']]);
 const app=launch(saved);app.nodes['week-view'].click();const label=text(app.cell('2026-12-03'));
 assert.match(label,/count not saved/);assert.doesNotMatch(label,/0 correct|0 Japanese correct/);
 assert.match(app.cell('2026-12-03').attributes['aria-label'],/historical counts were not saved/);
});

test('katakana week stamp shows accuracy and denominator, including all-wrong days; month stays icon-only',()=>{
 const saved=new Map([['katakana-quest-progress-v1',JSON.stringify({days:{'2026-12-03':{completed:true,correct:10,accuracy:{correct:10,attempted:12,partial:false}},'2026-12-02':{correct:0,accuracy:{correct:0,attempted:3,partial:true}}}})]]);
 const app=launch(saved);app.nodes['week-view'].click();assert.match(text(app.cell('2026-12-03')),/83% · 10\/12/);assert.doesNotMatch(text(app.cell('2026-12-03')),/10 correct/);assert.match(text(app.cell('2026-12-02')),/0% · 0\/3 since update/);
 app.nodes['month-view'].click();assert.doesNotMatch(text(app.cell('2026-12-03')),/%|10\/12/);
});

test('Firebase tomatoes show focus hours in month and full counts in week without disturbing practice stamps',()=>{
 const data=Object.fromEntries(['aiInvestment','quietMoment','exercised','countries','flossing','creatine','gettysburg','gettysburgComplete','burns','katakana','listening','kanji','pomodoro'].map(key=>[key,new Set()]));
 data.pomodoro.add('2026-12-03');data.kanji.add('2026-12-03');
 data.dailyCounts={'2026-12-03':{pomodoroMinutes:135,pomodoroCycles:2,kanji:10}};data.kanjiStats={};
 const app=launch(new Map(),undefined,{read:()=>data,writable:true});
 assert.match(text(app.cell('2026-12-03')),/2.25 h/);
 assert.match(app.cell('2026-12-03').attributes['aria-label'],/3 tomatoes · 2.25 focus hours/);
 assert.match(app.cell('2026-12-03').attributes['aria-label'],/Everyday kanji/);
 app.nodes['week-view'].click();assert.match(text(app.cell('2026-12-03')),/3 tomatoes · 2.25 focus hours/);
 assert.match(text(app.cell('2026-12-03')),/10 correct/);assert.doesNotMatch(text(app.cell('2026-12-03')),/NaN/);
});
