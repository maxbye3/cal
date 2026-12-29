const test=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs'),vm=require('node:vm'),path=require('node:path');
const root=path.resolve(__dirname,'..');
const owner={uid:'max',email:'maxbye@gmail.com',emailVerified:true};
const settle=async()=>{for(let i=0;i<8;i++)await new Promise(r=>setImmediate(r));};
function setup(initial={}, privateEntries={}, privateWeeklySummaries={}){
 let diaryData={journalEntries:structuredClone(privateEntries),weeklySummaries:structuredClone(privateWeeklySummaries)},data=structuredClone(initial),authCallback,snapshotCallback,todoCallback,deny=false,writes=0;
 const archives=new Map(), archiveReads=[];
 const auth={currentUser:null},events={};const link={addEventListener(_,fn){this.click=fn;}},status={textContent:''};
 function merge(a,b){for(const [k,v]of Object.entries(b)){if(v&&typeof v==='object'&&!Array.isArray(v))a[k]=merge(a[k]&&typeof a[k]==='object'?a[k]:{},v);else a[k]=v;}return a;}
 const snapshot=(ref)=>({data:()=>structuredClone(ref?.[1]==='diary'?diaryData:data),exists:()=>true,metadata:{fromCache:false,hasPendingWrites:false}});
 const ctx={requestAnimationFrame:setImmediate,cancelAnimationFrame:clearImmediate,console,Date,JSON,Set,Object,Promise,Error,Event:class{constructor(type){this.type=type;}},navigator:{onLine:true},
 document:{querySelectorAll:()=>[],querySelector:s=>s==='.go-learn'?null:s==='#owner-login'?link:status},localStorage:{getItem:()=>'{"doNotImport":true}',setItem(){throw Error('Must not write local history');}},
 initializeApp:()=>({}),getAuth:()=>auth,getFirestore:()=>({}),doc:(_,...parts)=>{assert.ok(JSON.stringify(parts)==='["calendar","calendar"]'||parts[0]==='sharedTodos'&&(parts[1]==='tasks'||/^archive-\d{4}-\d{2}$/.test(parts[1]))||JSON.stringify(parts)==='["calendar","diary"]');return parts;},
 GoogleAuthProvider:class{setCustomParameters(){}},signInWithPopup:async()=>{},signOut:async()=>{auth.currentUser=null;await authCallback(null);},onAuthStateChanged:(_,fn)=>authCallback=fn,
 serverTimestamp:()=> 'now',deleteField:()=>undefined,getDocFromServer:async ref=>{if(deny || ref[1]==='diary' && auth.currentUser!==owner)throw {code:'permission-denied'};if(ref[0]==='sharedTodos'){archiveReads.push(ref[1]);return {data:()=>archives.get(ref[1])};}return snapshot(ref);},
 onSnapshot:(ref,opts,fn)=>{if(ref[0]==='sharedTodos'){todoCallback=fn;return ()=>todoCallback=null;}queueMicrotask(()=>fn(snapshot(ref)));if(ref[1]==='diary')return ()=>{};snapshotCallback=fn;return ()=>snapshotCallback=null;},
 setDoc:async(ref,patch,options)=>{
   assert.equal(options.merge,true);
   if(deny)throw {code:'permission-denied'};
   merge(data,patch);
   writes++;
 },
 runTransaction:async(_,fn)=>{if(deny)throw {code:'permission-denied'};await fn({get:async ref=>snapshot(ref),set:(ref,patch)=>{merge(ref[1]==='diary'?diaryData:data,patch);writes++;},update:(_,patch)=>{for(const key of Object.keys(patch))delete data[key];writes++;}});},
 addEventListener:(type,fn)=>{events[type]=fn;},dispatchEvent(){},
 };
 ctx.window=ctx;vm.createContext(ctx);for(const file of ['weekly-checkins.js','calendar-backup.js'])vm.runInContext(fs.readFileSync(path.join(root,file),'utf8'),ctx);vm.runInContext(fs.readFileSync(path.join(root,'firebase-calendar.js'),'utf8').replace(/^import .*;\n/gm,''),ctx);
 return {ctx,link,status,get data(){return data;},get diaryData(){return diaryData;},get writes(){return writes;},async signin(user=owner){auth.currentUser=user;await authCallback(user);await settle();},deny(value){deny=value;},publish(value,metadata={fromCache:false,hasPendingWrites:false}){data=value;snapshotCallback?.({...snapshot(),metadata});},async click(){await link.click({preventDefault(){}});},events,archives,archiveReads,publishTasks(items,metadata={fromCache:false,hasPendingWrites:false},archiveMonths){return todoCallback?.({data:()=>({items,archiveMonths}),metadata});}};
}
test('signed-out calendar loads read only, owner can write, sign-out preserves server history',async()=>{
 const app=setup({stamps:{katakana:{'2026-12-03':true}},dailyCounts:{'2026-12-03':{katakana:10}}});
 assert.equal(app.ctx.CalendarCloud.read().katakana.size,0);assert.equal(app.ctx.CalendarCloud.writable,false);
 await app.signin(null);assert.ok(app.ctx.CalendarCloud.read().katakana.has('2026-12-03'));assert.equal(app.ctx.CalendarCloud.loaded,true);assert.equal(await app.ctx.CalendarCloud.checkin('exercised','2026-12-03'),false);assert.equal(await app.ctx.CalendarCloud.saveCapsules({}),false);
 await app.signin();assert.ok(app.ctx.CalendarCloud.read().katakana.has('2026-12-03'));assert.equal(app.writes,0);assert.equal(app.link.textContent,'sign out');assert.equal(app.status.textContent,'');
 await app.click();assert.equal(app.ctx.CalendarCloud.read().katakana.size,1);assert.equal(app.ctx.CalendarCloud.writable,false);assert.equal(app.link.textContent,'I am max');assert.equal(app.status.textContent,'');
});
test('check-ins save automatically and preserve other Firebase dates and fields',async()=>{
 const app=setup({keep:'yes',stamps:{exercised:{'2026-12-02':true}},dailyCounts:{'2026-12-02':{katakana:7}}});await app.signin();
 assert.equal(await app.ctx.CalendarCloud.checkin('exercised','2026-12-05'),true);assert.equal(app.data.stamps.exercised['2026-12-05'],true);assert.equal(app.data.stamps.exercised['2026-12-02'],true);assert.equal(app.data.keep,'yes');assert.equal(app.data.dailyCounts['2026-12-02'].katakana,7);
 const writes=app.writes;await app.ctx.CalendarCloud.checkin('exercised','2026-12-05');assert.equal(app.writes,writes);
});
test('denied and offline writes do not produce device-only successes',async()=>{
 const app=setup();await app.signin();app.deny(true);assert.equal(await app.ctx.CalendarCloud.checkin('exercised','2026-12-05'),false);assert.equal(app.ctx.CalendarCloud.read().exercised.size,0);assert.match(app.status.textContent,/access denied/);
 app.deny(false);app.ctx.navigator.onLine=false;assert.equal(await app.ctx.CalendarCloud.checkin('exercised','2026-12-05'),false);assert.equal(app.writes,0);
});
test('server updates replace display data; cached and pending writes do not override confirmed Firebase state',async()=>{
 const app=setup({stamps:{katakana:{'2026-12-02':true}}});await app.signin();
 app.publish({stamps:{}},{fromCache:true,hasPendingWrites:false});assert.equal(app.ctx.CalendarCloud.read().katakana.size,1);
 app.publish({stamps:{}});assert.equal(app.ctx.CalendarCloud.read().katakana.size,0);
});
test('other accounts can read but cannot save calendar data; capsules preserve opened rewards',async()=>{
 const app=setup({capsules:{rewards:{ramen:{unlockedOn:'2026-12-01',openedOn:'2026-12-02'}},bestStreak:14,sushiWeeks:{}}});
 await app.signin({uid:'other',email:'other@example.com',emailVerified:true});assert.equal(app.ctx.CalendarCloud.writable,false);assert.equal(await app.ctx.CalendarCloud.checkin('exercised','2026-12-05'),false);
 await app.signin();assert.equal(await app.ctx.CalendarCloud.saveCapsules({bestStreak:7,rewards:{ramen:{unlockedOn:'2026-12-01',openedOn:null}},sushiWeeks:[]}),true);assert.equal(app.data.capsules.rewards.ramen.openedOn,'2026-12-02');assert.equal(app.data.capsules.bestStreak,14);
});

test('Firebase Pomodoro stamps and counts load and survive unrelated check-ins',async()=>{
 const app=setup({stamps:{pomodoro:{'2026-12-08':true}},dailyCounts:{'2026-12-08':{pomodoroMinutes:90,pomodoroCycles:1}},pomodoroSessions:{one:{workMinutes:45}}});
 await app.signin();assert.ok(app.ctx.CalendarCloud.read().pomodoro.has('2026-12-08'));
 await app.ctx.CalendarCloud.checkin('exercised','2026-12-08');
 assert.equal(app.data.dailyCounts['2026-12-08'].pomodoroMinutes,90);assert.equal(app.data.pomodoroSessions.one.workMinutes,45);
 assert.ok(app.ctx.CalendarCloud.read().pomodoro.has('2026-12-08'));
});

test('Solar stamps and cumulative totals follow confirmed snapshots and survive check-ins',async()=>{
 const app=setup({stamps:{solar:{'2026-12-15':true}},dailyCounts:{'2026-12-15':{solarPercent:35,solarMinutes:180,solarSessions:2}},solarSessions:{one:{percent:20},two:{percent:15}}});
 await app.signin();
 assert.ok(app.ctx.CalendarCloud.read().solar.has('2026-12-15'));
 assert.equal(app.ctx.CalendarCloud.read().dailyCounts['2026-12-15'].solarPercent,35);
 await app.ctx.CalendarCloud.checkin('exercised','2026-12-15');
 assert.equal(app.data.solarSessions.one.percent,20);
 assert.equal(app.ctx.CalendarCloud.read().dailyCounts['2026-12-15'].solarMinutes,180);
 app.publish({stamps:{solar:{'2026-12-15':true}},dailyCounts:{'2026-12-15':{solarPercent:40,solarMinutes:210}}});
 assert.equal(app.ctx.CalendarCloud.read().dailyCounts['2026-12-15'].solarPercent,40);
});

test('Countries saves once, reloads from Firebase, and preserves existing stamps and capsules',async()=>{
 const app=setup({stamps:{quietMoment:{'2026-12-08':true},exercised:{'2026-12-08':true}},capsules:{bestStreak:3}});
 assert.equal(await app.ctx.CalendarCloud.checkin('countries','2026-12-08'),false);
 await app.signin();
 assert.equal(await app.ctx.CalendarCloud.checkin('countries','2026-12-08'),true);
 assert.ok(app.ctx.CalendarCloud.read().countries.has('2026-12-08'));
 assert.equal(app.data.stamps.quietMoment['2026-12-08'],true);
 assert.equal(app.data.stamps.exercised['2026-12-08'],true);
 assert.equal(app.data.capsules.bestStreak,3);
 const writes=app.writes;
 await app.ctx.CalendarCloud.checkin('countries','2026-12-08');
 assert.equal(app.writes,writes);
 const reloaded=setup(app.data);await reloaded.signin();
 assert.ok(reloaded.ctx.CalendarCloud.read().countries.has('2026-12-08'));
 app.deny(true);
 assert.equal(await app.ctx.CalendarCloud.checkin('countries','2026-12-09'),false);
 assert.equal(app.ctx.CalendarCloud.read().countries.has('2026-12-09'),false);
});

test('journal entries require owner sign-in, persist exactly, and preserve other calendar data',async()=>{
 const app=setup({journalEntries:{'2026-12-01':'First'},capsules:{bestStreak:4}});
 assert.equal(await app.ctx.CalendarCloud.saveEntry('2026-12-02','Second'),false);
 await app.signin({uid:'other',email:'other@example.com',emailVerified:true});
 assert.equal(await app.ctx.CalendarCloud.saveEntry('2026-12-02','Second'),false);
 await app.signin();
 assert.equal(await app.ctx.CalendarCloud.saveEntry('2026-12-02','Second'),true);
 assert.equal(app.ctx.CalendarCloud.entries()['2026-12-02'],'Second');
 assert.equal(app.data.journalEntries,undefined);assert.equal(app.diaryData.journalEntries['2026-12-01'],'First');assert.equal(app.data.capsules.bestStreak,4);
 assert.equal(await app.ctx.CalendarCloud.saveEntry('2026-12-02','Edited','Second'),true);
 assert.equal(await app.ctx.CalendarCloud.saveEntry('2026-12-02','Stale edit','Second'),false);
 assert.equal(app.diaryData.journalEntries['2026-12-02'],'Edited');
 const reload=setup(app.data,app.diaryData.journalEntries);await reload.signin();assert.equal(reload.ctx.CalendarCloud.entries()['2026-12-02'],'Edited');
 app.deny(true);assert.equal(await app.ctx.CalendarCloud.saveEntry('2026-12-02','Denied','Edited'),false);
 assert.equal(app.ctx.CalendarCloud.entries()['2026-12-02'],'Edited');
 app.deny(false);app.ctx.navigator.onLine=false;assert.equal(await app.ctx.CalendarCloud.saveEntry('2026-12-02','Offline','Edited'),false);
});

for (const category of ['flossing','creatine']) test(category+' saves once and reloads without changing other stamps',async()=>{
 const app=setup({stamps:{countries:{'2026-12-09':true}}});await app.signin();
 assert.equal(await app.ctx.CalendarCloud.checkin(category,'2026-12-09'),true);
 const writes=app.writes;await app.ctx.CalendarCloud.checkin(category,'2026-12-09');assert.equal(app.writes,writes);
 const reloaded=setup(app.data);await reloaded.signin();
 assert.ok(reloaded.ctx.CalendarCloud.read()[category].has('2026-12-09'));
 assert.ok(reloaded.ctx.CalendarCloud.read().countries.has('2026-12-09'));
 app.deny(true);assert.equal(await app.ctx.CalendarCloud.checkin(category,'2026-12-10'),false);
 assert.equal(app.ctx.CalendarCloud.read()[category].has('2026-12-10'),false);
});

for (const category of ['aiInvestment','quietMoment','exercised','countries','flossing','creatine']) test('undo '+category+' affects only the selected date and survives reload',async()=>{
 const initial={stamps:{[category]:{'2026-12-08':true,'2026-12-09':true},kanji:{'2026-12-08':true}},dailyCounts:{'2026-12-08':{kanji:12}},journalEntries:{'2026-12-08':'Keep me'},capsules:{bestStreak:7}};
 const app=setup(initial);await app.signin();
 app.deny(true);assert.equal(await app.ctx.CalendarCloud.undoCheckin(category,'2026-12-08'),false);assert.ok(app.ctx.CalendarCloud.read()[category].has('2026-12-08'));
 app.deny(false);assert.equal(await app.ctx.CalendarCloud.undoCheckin(category,'2026-12-08'),true);
 assert.equal(app.ctx.CalendarCloud.read()[category].has('2026-12-08'),false);
 assert.ok(app.ctx.CalendarCloud.read()[category].has('2026-12-09'));
 assert.equal(app.data.dailyCounts['2026-12-08'].kanji,12);assert.equal(app.diaryData.journalEntries['2026-12-08'],'Keep me');assert.equal(app.data.capsules.bestStreak,7);
 const reloaded=setup(app.data);await reloaded.signin();assert.equal(reloaded.ctx.CalendarCloud.read()[category].has('2026-12-08'),false);
 assert.equal(await app.ctx.CalendarCloud.undoCheckin('kanji','2026-12-08'),false);
 assert.equal(await app.ctx.CalendarCloud.checkin(category,'2026-12-08'),true);
 assert.ok(app.ctx.CalendarCloud.read()[category].has('2026-12-08'));
});

test('to-do counts follow confirmed dated completions, update on uncheck, and clear on sign-out',async()=>{
 const app=setup({stamps:{flossing:{'2026-12-08':true}},dailyCounts:{'2026-12-08':{kanji:5}}});await app.signin();
 const tasks=[{done:true,completedAt:'2026-12-08T12:00:00Z'},{done:true,completedAt:'2026-12-08T13:00:00Z',section:'archive'},{done:false,completedAt:'2026-12-08T14:00:00Z'},{done:true},{done:true,completedAt:'invalid'}];
 app.publishTasks(tasks);assert.equal(app.ctx.CalendarCloud.read().dailyCounts['2026-12-08'].todo,2);assert.ok(app.ctx.CalendarCloud.read().todo.has('2026-12-08'));assert.equal(app.ctx.CalendarCloud.read().dailyCounts['2026-12-08'].kanji,5);assert.equal(app.writes,0);
 app.publishTasks([],{fromCache:true,hasPendingWrites:false});assert.equal(app.ctx.CalendarCloud.read().todo.size,1);
 app.publishTasks([],{fromCache:false,hasPendingWrites:true});assert.equal(app.ctx.CalendarCloud.read().todo.size,1);
 app.publishTasks(tasks.slice(1));assert.equal(app.ctx.CalendarCloud.read().dailyCounts['2026-12-08'].todo,1);
 app.publishTasks([]);assert.equal(app.ctx.CalendarCloud.read().todo.size,0);assert.equal(app.ctx.CalendarCloud.read().dailyCounts['2026-12-08'].todo,undefined);
 app.publishTasks(tasks);await app.signin(null);assert.equal(app.ctx.CalendarCloud.read().todo.size,0);
});

test('insights expose only confirmed task and focus times, clear on sign-out, and never write',async()=>{
 const at=Date.parse('2026-12-10T12:00:00Z');
 const app=setup({stamps:{creatine:{'2026-12-10':true}},pomodoroSessions:{valid:{completedAt:at,workMinutes:45},undated:{workMinutes:45},invalid:{completedAt:at,workMinutes:0}}});
 assert.equal(app.ctx.CalendarCloud.insights(),null);
 await app.signin();let value=app.ctx.CalendarCloud.insights();
 assert.equal(value.todosLoaded,false);assert.equal(value.events.length,1);assert.equal(value.events[0].kind,'pomodoro');
 const tasks=[{done:true,text:'Task A',completedAt:'2026-12-10T13:00:00Z'},{done:false,completedAt:'2026-12-10T14:00:00Z'},{done:true}];
 app.publishTasks(tasks,{fromCache:true,hasPendingWrites:false});assert.equal(app.ctx.CalendarCloud.insights().todosLoaded,false);
 app.publishTasks(tasks);value=app.ctx.CalendarCloud.insights();assert.equal(value.todosLoaded,true);assert.equal(value.events.length,2);assert.equal(value.events.find(e=>e.kind==='todo').label,'Task A');
 app.publishTasks([],{fromCache:false,hasPendingWrites:true});assert.equal(app.ctx.CalendarCloud.insights().events.length,2);
 app.publishTasks([]);assert.equal(app.ctx.CalendarCloud.insights().events.length,1);assert.equal(app.writes,0);
 await app.signin(null);assert.equal(app.ctx.CalendarCloud.insights().events.length,1);assert.equal(Object.keys(app.ctx.CalendarCloud.insights().entries).length,0);assert.equal(app.writes,0);
});

test('insights read completed Burns recitations separately from visit stamps', async () => {
  const yesterday = '2026-12-14', today = '2026-12-15';
  const app = setup({
    stamps: { burns: { [yesterday]: true, [today]: true } },
    practiceState: {
      'burns-practice-v1': { value: JSON.stringify({ draft: { text: 'Current draft' }, completions: [{ id: 'attempt', date: yesterday }] }) },
    },
  });
  await app.signin();
  const { burnsCompleted, completions } = app.ctx.CalendarCloud.insights();
  assert.deepEqual([...burnsCompleted], [yesterday]);
  assert.equal(completions.burns.has(today), true);
  const invalid = setup({ practiceState: { 'burns-practice-v1': { value: 'invalid JSON' } } });
  await invalid.signin();
  assert.equal(invalid.ctx.CalendarCloud.insights().burnsCompleted.size, 0);
});

test('recurring capsules preserve original collections and merge concurrent rounds without reopening them',async()=>{
 const first={unlockedOn:'2026-11-14',openedOn:'2026-11-15'};
 const app=setup({capsules:{rewards:{ramen:first},rewardCycles:{'ramen_2026-11-29':{unlockedOn:'2026-11-29',openedOn:'2026-11-30'}}}});await app.signin();
 await app.ctx.CalendarCloud.saveCapsules({rewardCycles:{'ramen_2026-11-29':{unlockedOn:'2026-11-29',openedOn:null},'ramen_2026-12-14':{unlockedOn:'2026-12-14',openedOn:null}},sushiWeeks:[]});
 assert.equal(app.data.capsules.rewards.ramen.openedOn,first.openedOn);
 assert.equal(app.ctx.CalendarCloud.capsules().rewardCycles['ramen_2026-11-29'].openedOn,'2026-11-30');
 assert.equal(app.ctx.CalendarCloud.capsules().rewardCycles['ramen_2026-12-14'].openedOn,null);
});
test('task additions include unfinished tasks and follow confirmed snapshots without writes',async()=>{
 const app=setup();await app.signin(null);
 const created='2026-12-10T12:00:00Z';
 app.publishTasks([{done:false,createdAt:created},{done:true,createdAt:created,completedAt:'2026-12-11T12:00:00Z'},{done:false,createdAt:'invalid'}]);
 assert.equal(app.ctx.CalendarCloud.insights().todoCreatedAt.length,2);assert.equal(app.ctx.CalendarCloud.insights().events.length,1);
 app.publishTasks([],{fromCache:true,hasPendingWrites:false});assert.equal(app.ctx.CalendarCloud.insights().todoCreatedAt.length,2);
 app.publishTasks([]);assert.equal(app.ctx.CalendarCloud.insights().todoCreatedAt.length,0);assert.equal(app.writes,0);
});

test('rapid stamps save independently and only appear after acknowledgement', async () => {
  const app = setup();
  await app.signin();
  const cloud = app.ctx.CalendarCloud;
  const date = '2026-12-08';
  const pending = {};
  app.ctx.setDoc = (_, patch) => new Promise((resolve, reject) => {
    const category = Object.keys(patch.stamps)[0];
    pending[category] = { resolve, reject };
  });
  const first = cloud.checkin('countries', date);
  assert.equal(cloud.canStamp, true);
  const second = cloud.checkin('creatine', date);
  assert.equal(cloud.read().countries.has(date), false);
  pending.creatine.resolve();
  assert.equal(await second, true);
  pending.countries.reject({code:'permission-denied'});
  assert.equal(await first, false);
  assert.equal(cloud.read().creatine.has(date), true);
  assert.equal(cloud.read().countries.has(date), false);
});

for (const category of ['ramen', 'journalCompilation']) test(category + ' checks the confirmed week and can be re-added after undo', async () => {
  const app = setup({stamps: {[category]: {'2026-12-06': true}}});
  await app.signin();
  assert.equal(await app.ctx.CalendarCloud.checkin(category, '2026-12-05'), false);
  assert.equal(app.writes, 0);
  assert.equal(await app.ctx.CalendarCloud.checkin(category, '2026-12-07'), true);
  assert.equal(await app.ctx.CalendarCloud.checkin(category, '2026-12-07'), true);
  assert.equal(app.writes, 1);
  assert.equal(await app.ctx.CalendarCloud.undoCheckin(category, '2026-12-07'), true);
  assert.equal(await app.ctx.CalendarCloud.checkin(category, '2026-12-13'), true);
  assert.deepEqual([...app.ctx.CalendarCloud.read()[category]], ['2026-12-06', '2026-12-13']);
});

test('difficulty earns points while archive moves and restores preserve task counts', async () => {
 const app = setup(); await app.signin();
 const date = '2026-12-08', completedAt = date + 'T12:00:00';
 const rated = { id: 'rated', done: true, completedAt, difficulty: 5 };
 const unrated = { id: 'unrated', done: true, completedAt };
 const invalid = { id: 'invalid', done: true, completedAt, difficulty: 6 };
 const unfinished = { id: 'unfinished', done: false, completedAt, difficulty: 5 };
 const counts = () => app.ctx.CalendarCloud.read().dailyCounts[date];
 await app.publishTasks([rated, unrated, invalid, unfinished]);
 assert.equal(counts().todo, 3);
 assert.equal(counts().todoPoints, 7);
 app.archives.set('archive-2026-12', { items: [rated] });
 await app.publishTasks([unrated, invalid, unfinished], undefined, { '2026-12': 1 });
 assert.equal(counts().todo, 3);
 assert.equal(counts().todoPoints, 7);
 await app.publishTasks([unrated], undefined, { '2026-12': 1 });
 assert.equal(counts().todoPoints, 6);
 assert.deepEqual(app.archiveReads, ['archive-2026-12']);
 app.archives.set('archive-2026-12', { items: [] });
 await app.publishTasks([unrated, { ...rated, done: false }], undefined, { '2026-12': 2 });
 assert.equal(counts().todo, 1);
 assert.equal(counts().todoPoints, 1);
 assert.equal(app.writes, 0);
});

test('mood saves update one private date and preserve journal entries', async () => {
  const date = '2024-12-19';
  const app = setup({}, { [date]: 'Journal entry' });
  const cloud = app.ctx.CalendarCloud;
  assert.equal(await cloud.saveMood(date, 5), false);
  await app.signin();
  assert.equal(await cloud.saveMood('2024-11-31', 4), false);
  assert.equal(await cloud.saveMood(date, 6), false);
  assert.equal(await cloud.saveMood(date, 5), true);
  assert.equal(await cloud.saveMood('2024-12-18', 2), true);
  assert.equal(await cloud.saveMood(date, 3), true);
  assert.equal(app.data.moods, undefined);
  assert.deepEqual(app.diaryData.moods, { '2024-12-18': 2, [date]: 3 });
  assert.equal(app.diaryData.journalEntries[date], 'Journal entry');
  assert.equal(cloud.moods()[date], 3);
  app.deny(true);
  assert.equal(await cloud.saveMood(date, 1), false);
  assert.equal(cloud.moods()[date], 3);
  app.deny(false);
  await app.click();
  assert.equal(cloud.moods()[date], undefined);
});

test('saving an edited weekly summary preserves other diary fields and checks for stale edits', async () => {
 const sunday = '2026-12-13';
 const app = setup({}, { [sunday]: 'Journal' }, { [sunday]: 'Old summary', '2026-12-06': 'Earlier week' });
 const cloud = app.ctx.CalendarCloud;
 assert.equal(cloud.weeklySummary(sunday), undefined);
 await app.signin();
 assert.equal(cloud.weeklySummary(sunday), 'Old summary');
 assert.equal(await cloud.saveEntry(sunday, 'Journal', 'Journal', { value: 'Edited', expected: 'Old summary' }), true);
 assert.equal(cloud.weeklySummary(sunday), 'Edited');
 assert.equal(cloud.weeklySummary('2026-12-06'), 'Earlier week');
 assert.equal(await cloud.saveEntry(sunday, 'Draft', 'Journal', { value: 'Stale edit', expected: 'Old summary' }), false);
 assert.equal(app.diaryData.journalEntries[sunday], 'Journal');
 assert.equal(cloud.weeklySummary(sunday), 'Edited');
});
