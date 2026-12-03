const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const vm = require('node:vm');
const path = require('node:path');
const root = path.resolve(__dirname, '..');
const keys = ['aiInvestment', 'quietMoment', 'exercised'];
function launch(saved = new Map(), clock = {now: new Date(2026, 11, 3, 12).getTime()}) {
  const nodes = {};
  const node = () => ({children:[], attributes:{}, dataset:{}, style:{}, classList:{add(){}}, addEventListener(type,fn){this[type]=fn;}, setAttribute(k,v){this.attributes[k]=v;}, appendChild(n){this.children.push(n);}, replaceChildren(){this.children=[];}});
  for (const match of fs.readFileSync(path.join(root,'index.html'),'utf8').matchAll(/id="([^"]+)"/g)) nodes[match[1]]=node();
  const events={}; let completions;
  class Clock extends Date {constructor(...args){super(...(args.length?args:[clock.now]));}}
  const storage={getItem:k=>saved.get(k)||null,setItem:(k,v)=>saved.set(k,v)};
  const window={PracticeUI:{hats(){const activity=JSON.parse(saved.get('gettysburg-activity-v1')||'{}'); return new Set(Object.keys(activity));}},PracticeGacha:{update(c){completions=c;}},addEventListener:(type,fn)=>events[type]=fn,setInterval(){}};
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
 assert.match(app.cell('2026-12-02').attributes['aria-label'],/12 correct out of 14/);
 app.nodes['checkin-aiInvestment'].click();for(const [key,value] of before)assert.equal(saved.get(key),value);
 app.nodes['previous-month'].click();assert.equal(app.nodes['month-label'].textContent,'November 2026');app.nodes['next-month'].click();assert.equal(app.nodes['month-label'].textContent,'December 2026');
});
test('a failed save does not award a stamp; another tab preserves other check-ins',()=>{
 const app=launch();app.storage.setItem=()=>{throw Error('full');};app.nodes['checkin-exercised'].click();assert.equal(app.completions().exercised.size,0);assert.match(app.nodes['checkin-status'].textContent,/could not save/);
 const a=launch(),b=launch(a.saved);a.nodes['checkin-aiInvestment'].click();b.nodes['checkin-quietMoment'].click();a.nodes['checkin-exercised'].click();for(const key of keys)assert.equal(JSON.parse(a.saved.get('practice-checkins-v1'))[key].length,1);
});
