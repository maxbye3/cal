const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const vm = require('node:vm');
const path = require('node:path');
const root = path.resolve(__dirname, '..');
const categories = ['aiInvestment','quietMoment','exercised','gettysburg','katakana','listening','kanji'];
function setup({user=null, popupUser=user, failure=null, online=true, saved=new Map()}={}) {
 const nodes = {'#upload-calendar':{disabled:true,addEventListener(_type,fn){this.click=fn;}},'#upload-status':{textContent:''}};
 const completions = Object.fromEntries(categories.map(key=>[key,new Set(['2026-12-02'])]));
 completions.kanjiStats={'2026-12-02':{answered:15,correct:12}};
 const storage={getItem:key=>saved.get(key)||null};
 let data={hello:'world',stamps:{katakana:{'2026-11-01':true}},capsules:{bestStreak:30,rewards:{ramen:{unlockedOn:'2026-11-14',openedOn:'2026-11-15'}}}};
 let writes=0,popups=0;
 const auth={currentUser:user};
 const context={Date,Math,Set,JSON,navigator:{onLine:online},localStorage:storage,
  document:{querySelector:key=>nodes[key]},initializeApp:()=>({}),getAuth:()=>auth,getFirestore:()=>({}),
  GoogleAuthProvider:class{setCustomParameters(){}},signInWithPopup:async()=>{popups++;return {user:popupUser}},
  onAuthStateChanged:(_auth,cb)=>cb(user),doc:(_db,...parts)=>{assert.deepEqual(parts,['calendar','calendar']);return parts},serverTimestamp:()=> 'server-time',
  runTransaction:async(_db,fn)=>{if(failure)throw {code:failure};await fn({get:async()=>({data:()=>data}),set:(_doc,patch,options)=>{assert.equal(options.merge,true);data={...data,...patch};writes++;}})},
 };
 context.window=context;context.CalendarHistory={read:()=>completions};vm.createContext(context);
 vm.runInContext(fs.readFileSync(path.join(root,'calendar-backup.js'),'utf8'),context);
 vm.runInContext(fs.readFileSync(path.join(root,'firebase-calendar.js'),'utf8').replace(/^import .*;\n/gm,''),context);
 return {context,nodes,completions,saved,get data(){return data},get writes(){return writes},get popups(){return popups},click:()=>nodes['#upload-calendar'].click()};
}
const owner={email:'maxbye@gmail.com',emailVerified:true};
test('upload is explicit, includes every category, and preserves cloud and local history',async()=>{
 const saved=new Map([['katakana-quest-gacha-v1',JSON.stringify({bestStreak:7,rewards:{sushi:{unlockedOn:'2026-12-02',openedOn:'2026-12-03'}},sushiWeeks:[{unlockedOn:'2026-12-02',openedOn:'2026-12-03',rollIndex:0}]})],['practice-checkins-v1','unchanged']]);
 const app=setup({user:owner,saved});assert.equal(app.writes,0);const before=new Map(saved);
 await app.click();assert.equal(app.writes,1);assert.equal(app.data.hello,'world');
 for(const key of categories)assert.equal(app.data.stamps[key]['2026-12-02'],true);
 assert.equal(app.data.stamps.katakana['2026-11-01'],true);assert.equal(app.data.kanjiStats['2026-12-02'].correct,12);
 assert.equal(app.data.capsules.bestStreak,30);assert.equal(app.data.capsules.rewards.ramen.openedOn,'2026-11-15');assert.equal(app.data.capsules.sushiWeeks['2026-12-02'].openedOn,'2026-12-03');
 assert.deepEqual(saved,before);assert.match(app.nodes['#upload-status'].textContent,/Uploaded 7 stamps/);
 const first=JSON.stringify(app.data);await app.click();assert.equal(JSON.stringify(app.data),first);
});
test('signed-out phone signs in before uploading; other and unverified accounts cannot write',async()=>{
 const app=setup({popupUser:owner});await app.click();assert.equal(app.popups,1);assert.equal(app.writes,1);
 for(const popupUser of [{email:'other@example.com',emailVerified:true},{email:'maxbye@gmail.com',emailVerified:false}]){
  const bad=setup({popupUser});await bad.click();assert.equal(bad.writes,0);assert.match(bad.nodes['#upload-status'].textContent,/verified maxbye@gmail.com/);
 }
});
test('denied and offline uploads keep local data and allow retry, without false success',async()=>{
 const app=setup({user:owner,failure:'permission-denied'});await app.click();assert.equal(app.writes,0);assert.match(app.nodes['#upload-status'].textContent,/Publish the calendar Firestore rule/);assert.equal(app.nodes['#upload-calendar'].disabled,false);
 const offline=setup({online:false});await offline.click();assert.equal(offline.popups,0);assert.equal(offline.writes,0);assert.match(offline.nodes['#upload-status'].textContent,/internet/);
});
test('corrupt saved capsules abort the upload; invalid stamp dates are excluded',async()=>{
 const app=setup({user:owner,saved:new Map([['katakana-quest-gacha-v1','broken']])});await app.click();assert.equal(app.writes,0);assert.match(app.nodes['#upload-status'].textContent,/local calendar is kept/);
 const clean=setup({user:owner});clean.completions.katakana.add('2026-02-31');clean.completions.katakana.add(undefined);await clean.click();assert.deepEqual(Object.keys(clean.data.stamps.katakana),['2026-11-01','2026-12-02']);
});
test('an older phone does not reduce a longer saved kanji score or reopen collected rewards',()=>{
 const app=setup();const snapshot=app.context.CalendarBackup.snapshot(app.completions,{getItem:()=>null});
 snapshot.capsules.rewards.ramen={unlockedOn:'2026-12-01',openedOn:null};
 const merged=app.context.CalendarBackup.merge({kanjiStats:{'2026-12-02':{answered:20,correct:18}},capsules:{rewards:{ramen:{unlockedOn:'2026-11-14',openedOn:'2026-11-15'}}}},snapshot);
 assert.equal(merged.kanjiStats['2026-12-02'].answered,20);assert.equal(merged.capsules.rewards.ramen.openedOn,'2026-11-15');
});

test('Scottish activity, completion milestone and daily counts are included in backup without losing earlier dates',()=>{
 const app=setup({user:owner});app.completions.burns=new Set(['2026-12-05']);app.completions.gettysburgComplete=new Set(['2026-12-05']);
 app.completions.dailyCounts={'2026-12-05':{burns:12,katakana:4,listening:3,kanji:2,katakanaAccuracy:{correct:4,attempted:6,partial:false}}};
 const snapshot=app.context.CalendarBackup.snapshot(app.completions,{getItem:()=>null});
 const merged=app.context.CalendarBackup.merge({dailyCounts:{'2026-12-04':{burns:30},'2026-12-05':{burns:6}}},snapshot);
 assert.equal(merged.stamps.burns['2026-12-05'],true);assert.equal(merged.stamps.gettysburgComplete['2026-12-05'],true);
 assert.equal(merged.dailyCounts['2026-12-05'].katakanaAccuracy.attempted,6);assert.equal(merged.dailyCounts['2026-12-05'].katakanaAccuracy.correct,4);assert.equal(merged.dailyCounts['2026-12-05'].burns,12);assert.equal(merged.dailyCounts['2026-12-04'].burns,30);
});
