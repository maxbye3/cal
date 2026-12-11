const test=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs'),vm=require('node:vm'),path=require('node:path');
const context={window:{}};vm.runInNewContext(fs.readFileSync(path.join(__dirname,'../calendar-backup.js'),'utf8'),context);const backup=context.window.CalendarBackup;
const categories=['aiInvestment','quietMoment','exercised','countries','flossing','creatine','gettysburg','burns','gettysburgComplete','katakana','listening','kanji'];
function completions(){return {...Object.fromEntries(categories.map(key=>[key,new Set(['2026-12-02'])])),kanjiStats:{'2026-12-02':{answered:15,correct:12}},dailyCounts:{'2026-12-02':{katakana:10,katakanaAccuracy:{correct:10,attempted:12,partial:false}}}};}
test('normalizes cloud capsules and excludes invalid stamps without changing the supplied data',()=>{
 const data=completions();data.katakana.add('2026-02-31');const saved=JSON.stringify(data.dailyCounts);const snapshot=backup.snapshot(data,{getItem:()=>null});assert.equal(snapshot.stamps.katakana['2026-02-31'],undefined);assert.equal(snapshot.stamps.countries['2026-12-02'],true);assert.equal(JSON.stringify(data.dailyCounts),saved);assert.equal(snapshot.dailyCounts['2026-12-02'].katakanaAccuracy.attempted,12);
});
test('merges capsule rewards without reopening collected items or reducing the known streak',()=>{
 const snapshot=backup.snapshot(completions(),{getItem:()=>JSON.stringify({bestStreak:7,rewards:{ramen:{unlockedOn:'2026-12-02',openedOn:null}}})});const merged=backup.merge({capsules:{bestStreak:30,rewards:{ramen:{unlockedOn:'2026-11-14',openedOn:'2026-11-15'}}}},snapshot);assert.equal(merged.capsules.bestStreak,30);assert.equal(merged.capsules.rewards.ramen.openedOn,'2026-11-15');
});
test('corrupt reward data fails before any write',()=>{assert.throws(()=>backup.snapshot(completions(),{getItem:()=> 'bad json'}));});

test('legacy sushi arrays merge by unlock date without duplicate uncollected entries',()=>{
 const original={unlockedOn:'2026-12-07',openedOn:null,rollIndex:0};
 const snapshot=backup.snapshot(completions(),{getItem:()=>JSON.stringify({sushiWeeks:[{...original,openedOn:'2026-12-11'}]})});
 const merged=backup.merge({capsules:{sushiWeeks:[original]}},snapshot);
 assert.equal(Object.keys(merged.capsules.sushiWeeks).length,1);
 assert.equal(merged.capsules.sushiWeeks['2026-12-07'].openedOn,'2026-12-11');
});
