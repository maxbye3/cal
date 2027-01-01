const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const vm = require('node:vm');
const path = require('node:path');
const root = path.resolve(__dirname, '..');
const keys = ['aiInvestment', 'quietMoment', 'exercised', 'countries','flossing','creatine','ramen','journalCompilation'];
function launch(saved = new Map(), clock = {now: new Date(2026, 11, 3, 12).getTime()}, cloud = null) {
  const nodes = {};
  const node = () => ({children:[], attributes:{}, dataset:{}, style:{}, classList:{add(){}}, addEventListener(type,fn){this[type]=fn;}, setAttribute(k,v){this.attributes[k]=v;}, appendChild(n){this.children.push(n);}, replaceChildren(){this.children=[];}});
  for (const match of fs.readFileSync(path.join(root,'index.html'),'utf8').matchAll(/id="([^"]+)"/g)) nodes[match[1]]=node();
  const events={}; let completions;
  class Clock extends Date {constructor(...args){super(...(args.length?args:[clock.now]));}}
  const storage={getItem:k=>saved.get(k)||null,setItem:(k,v)=>saved.set(k,v)};
  const opened = [];
  const window={open(url,target){opened.push([url,target])},CALENDAR_FIREBASE_ONLY:!!cloud,CalendarCloud:cloud,PracticeUI:{hats(){const activity=JSON.parse(saved.get('gettysburg-activity-v1')||'{}'); return new Set(Object.keys(activity));}},PracticeGacha:{update(c){completions=c;}},addEventListener:(type,fn)=>events[type]=fn,setInterval(){}};
  const context = vm.createContext({Date:Clock,Intl,localStorage:storage,window,document:{getElementById:id=>nodes[id],querySelector:s=>nodes[s.slice(1)],querySelectorAll:()=>[nodes['health-checkins'],nodes['weekly-checkins']],createElement:node}});
  for (const file of ['weekly-checkins.js', 'calendar.js']) vm.runInContext(fs.readFileSync(path.join(root,file),'utf8'),context);
  return {opened,nodes,saved,events,clock,storage,history:window.CalendarHistory,completions:()=>completions,cell:date=>nodes['calendar-grid'].children.find(c=>c.dataset.date===date)};
}
test('icons stamp once, survive reload, and become available after midnight',()=>{
 let app=launch();
 for(const key of keys){app.nodes['checkin-'+key].click();app.nodes['checkin-'+key].click();assert.deepEqual(JSON.parse(app.saved.get('practice-checkins-v1'))[key],['2026-12-03']);assert.equal(app.nodes['checkin-'+key].attributes['aria-pressed'],'true');}
 app=launch(app.saved);for(const key of keys)assert.equal(app.nodes['checkin-'+key].disabled,true);
 app.clock.now=new Date(2026,11,4,1).getTime();app.events.focus();for(const key of keys.slice(0, -2))assert.equal(app.nodes['checkin-'+key].disabled,false);
 assert.equal(app.nodes['calendar-grid'].children.length,42);
});

for (const key of ['ramen', 'journalCompilation']) test(key + ' stamps the selected date once per Monday–Sunday week', async () => {
  const app = launch();
  const container = app.nodes['journal-checkins'], status = app.nodes['journal-checkin-status'];
  app.history.renderDayCheckins('2026-11-30', container, status);
  await container.children[keys.indexOf(key)].click();
  const today = app.nodes['checkin-' + key];
  assert.equal(today.disabled, true);
  today.click();
  assert.deepEqual([...app.completions()[key]], ['2026-11-30']);
  app.clock.now = new Date(2026, 11, 6, 23).getTime();
  app.events.focus();
  assert.equal(today.disabled, true);
  app.clock.now = new Date(2026, 11, 7, 0).getTime();
  app.events.focus();
  assert.equal(today.disabled, false);
  today.click();
  assert.deepEqual([...app.completions()[key]], ['2026-11-30', '2026-12-07']);
});

test('past-day controls save all manual stamps to that date, preserve today, and reload without duplicates',async()=>{
 const app=launch(),container=app.nodes['journal-checkins'],status=app.nodes['journal-checkin-status'];
 app.nodes['checkin-exercised'].click();
 app.history.renderDayCheckins('2026-11-30',container,status);
 assert.equal(container.hidden,false);assert.equal(container.children.length,keys.length);
 for(let i=0;i<keys.length;i++){
  const button=container.children[i];assert.match(button.attributes['aria-label'],/30 November 2026/);
  await button.click();await button.click();
  assert.equal(button.disabled,true);assert.equal(button.attributes['aria-pressed'],'true');
  assert.equal(JSON.parse(app.saved.get('practice-checkins-v1'))[keys[i]].filter(date=>date==='2026-11-30').length,1);
 }
 assert.deepEqual(JSON.parse(app.saved.get('practice-checkins-v1')).exercised,['2026-12-03','2026-11-30']);
 assert.equal(app.nodes['checkin-aiInvestment'].disabled,false);
 app.nodes['previous-month'].click();assert.match(app.cell('2026-11-30').attributes['aria-label'],/Supplement/);
 const reload=launch(app.saved);reload.history.renderDayCheckins('2026-11-30',reload.nodes['journal-checkins'],reload.nodes['journal-checkin-status']);
 for(const button of reload.nodes['journal-checkins'].children)assert.equal(button.disabled,true);
 app.history.renderDayCheckins('2026-12-04',container,status);assert.equal(container.hidden,true);
 assert.equal(container.children.length,0);assert.equal(app.completions().aiInvestment.has('2026-12-04'),false);
 app.clock.now=new Date(2026,11,4,1).getTime();app.history.renderDayCheckins('2026-12-04',container,status);
 assert.equal(container.hidden,false);assert.equal(container.children.length,keys.length);assert.equal(container.children[0].disabled,false);
});

test('backdated Firebase saves wait for confirmation, reject duplicate clicks, and recover from failures',async()=>{
 const data=Object.fromEntries([...keys,'gettysburg','gettysburgComplete','burns','katakana','listening','kanji','pomodoro'].map(key=>[key,new Set()]));
 data.dailyCounts={};data.kanjiStats={};let resolve,result=false,writes=[];
 const cloud={read:()=>data,writable:true,async checkin(key,date){writes.push({key,date});await new Promise(done=>resolve=done);if(result)data[key].add(date);return result;}};
 const app=launch(new Map(),undefined,cloud),container=app.nodes['journal-checkins'],status=app.nodes['journal-checkin-status'];
 app.history.renderDayCheckins('2026-12-01',container,status);
 const button=container.children[2],pending=button.click();await button.click();
 assert.equal(button.disabled,true);assert.equal(writes.length,1);assert.equal(data.exercised.size,0);
 resolve();await pending;assert.equal(button.disabled,false);assert.match(status.textContent,/could not save/);
 result=true;const retry=button.click();resolve();await retry;
 assert.equal(button.disabled,true);assert.equal(data.exercised.has('2026-12-01'),true);assert.equal(data.exercised.has('2026-12-03'),false);
 assert.deepEqual(writes,[{key:'exercised',date:'2026-12-01'},{key:'exercised',date:'2026-12-01'}]);
 cloud.writable=false;app.history.renderDayCheckins('2026-12-02',container,status);
 for(const item of container.children)assert.equal(item.disabled,true);
 await container.children[0].click();assert.equal(writes.length,2);
});

test('finishing a stamp save keeps the newly opened date selected',async()=>{
 const data=Object.fromEntries([...keys,'gettysburg','gettysburgComplete','burns','katakana','listening','kanji','pomodoro'].map(key=>[key,new Set()]));
 data.dailyCounts={};data.kanjiStats={};let resolve;
 const app=launch(new Map(),undefined,{read:()=>data,writable:true,async checkin(key,date){await new Promise(done=>resolve=done);data[key].add(date);return true;}});
 const container=app.nodes['journal-checkins'],status=app.nodes['journal-checkin-status'];
 app.history.renderDayCheckins('2026-12-01',container,status);const pending=container.children[0].click();
 app.history.renderDayCheckins('2026-12-02',container,status);resolve();await pending;
 assert.equal(container.dataset.date,'2026-12-02');assert.equal(status.textContent,'');
 assert.equal(container.children[0].attributes['aria-pressed'],'false');
 const next=container.children[1].click();app.history.renderDayCheckins('2026-12-04',container,status);resolve();await next;
 assert.equal(container.dataset.date,'2026-12-04');assert.equal(container.hidden,true);assert.equal(container.children.length,0);assert.equal(status.textContent,'');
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
 const a=launch(),b=launch(a.saved);a.nodes['checkin-aiInvestment'].click();b.nodes['checkin-quietMoment'].click();a.nodes['checkin-exercised'].click();b.nodes['checkin-countries'].click();a.nodes['checkin-flossing'].click();b.nodes['checkin-creatine'].click();a.nodes['checkin-ramen'].click();b.nodes['checkin-journalCompilation'].click();assert.deepEqual(b.opened,[['https://www.geoguessr.com/vgp/3069','_blank']]);for(const key of keys)assert.equal(JSON.parse(a.saved.get('practice-checkins-v1'))[key].length,1);
});

const text=node=>String(node.textContent||'')+(node.children||[]).map(text).join(' ');
test('solar uses one daily icon and cumulative charge and exposure in week and day views',()=>{
 const data=Object.fromEntries([...keys,'gettysburg','gettysburgComplete','burns','katakana','listening','kanji','pomodoro','solar'].map(key=>[key,new Set()]));
 data.solar.add('2026-12-03');data.dailyCounts={'2026-12-03':{solarPercent:35,solarMinutes:150,solarSessions:2}};data.kanjiStats={};
 const app=launch(new Map(),undefined,{read:()=>data,writable:false});
 assert.match(app.cell('2026-12-03').attributes['aria-label'],/35% charge · 2 h 30 min/);
 assert.doesNotMatch(text(app.cell('2026-12-03')),/35%/);
 app.nodes['week-view'].click();assert.match(text(app.cell('2026-12-03')),/35% charge · 2 h 30 min/);
 app.history.renderDayStamps('2026-12-03',app.nodes['journal-stamps']);
 assert.match(text(app.nodes['journal-stamps']),/35% charge · 2 h 30 min/);
});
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

test('month stamps stay icon-only while week and day retain focus and task counts',()=>{
 const data=Object.fromEntries([...keys,'gettysburg','gettysburgComplete','burns','katakana','listening','kanji','pomodoro','todo'].map(key=>[key,new Set()]));
 data.todo.add('2026-12-03');data.pomodoro.add('2026-12-03');data.kanji.add('2026-12-03');
 data.dailyCounts={'2026-12-03':{pomodoroMinutes:135,pomodoroCycles:2,kanji:10,todo:7}};data.kanjiStats={};
 const app=launch(new Map(),undefined,{read:()=>data,writable:true});
 assert.match(text(app.cell('2026-12-03')), /^3\D*$/);
 assert.match(app.cell('2026-12-03').attributes['aria-label'],/3 tomatoes · 2.25 focus hours/);
 assert.match(app.cell('2026-12-03').attributes['aria-label'],/Everyday kanji/);
 app.nodes['week-view'].click();assert.match(text(app.cell('2026-12-03')),/3 tomatoes · 2.25 focus hours/);
 assert.match(text(app.cell('2026-12-03')),/10 correct/);assert.doesNotMatch(text(app.cell('2026-12-03')),/NaN/);
 assert.match(text(app.cell('2026-12-03')),/7 tasks completed/);
 const container=app.nodes['journal-stamps'];app.history.renderDayStamps('2026-12-03',container);
 assert.match(text(container),/3 tomatoes · 2.25 focus hours/);assert.match(text(container),/7 tasks completed/);
 app.nodes['month-view'].click();assert.match(text(app.cell('2026-12-03')), /^3\D*$/);
});
