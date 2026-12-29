const {test}=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs'),path=require('node:path'),vm=require('node:vm');
const settle=()=>new Promise(resolve=>setImmediate(resolve));
function setup(today = '2026-12-11'){
 const nodes={},events={},writes=[],entries={},weeklySummaries={};let result=true,hold;
 const element=()=>({value:'',hidden:false,disabled:false,children:[],listeners:{},
  addEventListener(type,fn){this.listeners[type]=fn;},setAttribute(){},focus(){},
  appendChild(child){this.children.push(child);},querySelector(){return null;},
  showModal(){this.open=true;},close(){this.open=false;}});
 const node=id=>nodes[id]||=(element());
 const cloud={signedIn:true,diaryReady:true,loaded:true,writable:true,entries:()=>entries,weeklySummary:date=>weeklySummaries[date],async saveEntry(date,text,expected,weeklyEdit){writes.push({date,text,expected});if(hold)await hold;if(result){entries[date]=text;if(weeklyEdit)weeklySummaries[date]=weeklyEdit.value;}return result;}};
 const ctx={document:{getElementById:node,createElement:element},CalendarCloud:cloud,CalendarHistory:{dateKey:()=>today,renderDayStamps(){},renderDayCheckins(){}},
  addEventListener(type,fn){events[type]=fn;},setTimeout(){throw Error('Typing must not schedule autosaves');},Date};
 ctx.window=ctx;vm.runInNewContext(fs.readFileSync(path.join(__dirname,'../journal.js'),'utf8'),ctx);
 function open(date = '2026-12-10'){const cell=element();ctx.CalendarJournal.decorate(cell,date,new Date(date + 'T12:00:00').getDay() === 0);cell.children[0].listeners.click();}
 open();
 return {node,cloud,events,writes,entries,weeklySummaries,open,edit(value){node('journal-text').value=value;node('journal-text').listeners.input();},click(id){node(id).listeners.click?.();},reject(){result=false;},allow(){result=true;},pause(){let release;hold=new Promise(resolve=>release=resolve);return release;}};
}
test('typing, pausing, blur, close, Escape and unload never save a journal draft',async()=>{
 const app=setup();assert.equal(app.node('journal-save').disabled,true);
 app.edit('My draft');app.node('journal-text').listeners.blur?.();app.click('journal-close');
 app.node('journal-dialog').listeners.cancel({preventDefault(){}});
 let warned=false;app.events.beforeunload({preventDefault(){warned=true;}});await settle();
 assert.equal(warned,true);assert.equal(app.writes.length,0);assert.equal(app.node('journal-dialog').open,true);
 app.click('journal-save');await settle();assert.equal(app.writes.length,1);assert.equal(app.entries['2026-12-10'],'My draft');
 assert.equal(app.node('journal-save').disabled,true);app.click('journal-save');await settle();assert.equal(app.writes.length,1);
 app.click('journal-close');app.open();assert.equal(app.node('journal-text').value,'My draft');
});
test('typing during an in-flight save needs another explicit click',async()=>{
 const app=setup(),release=app.pause();app.edit('First');app.click('journal-save');app.click('journal-save');
 app.edit('Second');assert.equal(app.writes.length,1);release();await settle();
 assert.equal(app.entries['2026-12-10'],'First');assert.equal(app.node('journal-text').value,'Second');assert.equal(app.node('journal-save').disabled,false);
 app.click('journal-save');await settle();assert.equal(app.writes.length,2);assert.equal(app.entries['2026-12-10'],'Second');
});
test('offline and rejected saves retain the draft without background retries',async()=>{
 const app=setup();app.edit('Keep this');app.cloud.writable=false;app.click('journal-save');await settle();assert.equal(app.writes.length,0);
 app.cloud.writable=true;app.reject();app.click('journal-save');await settle();assert.equal(app.writes.length,1);assert.equal(app.node('journal-text').value,'Keep this');
 assert.equal(app.node('journal-save').disabled,false);app.allow();app.click('journal-save');await settle();assert.equal(app.entries['2026-12-10'],'Keep this');
});
test('remote conflicts do not overwrite the saved entry or retry',async()=>{
 const app=setup(),release=app.pause();app.edit('Local draft');app.click('journal-save');
 app.entries['2026-12-10']='Remote edit';app.reject();release();await settle();
 assert.equal(app.node('journal-save').disabled,true);assert.equal(app.node('journal-text').value,'Local draft');assert.equal(app.entries['2026-12-10'],'Remote edit');
 app.click('journal-save');await settle();assert.equal(app.writes.length,1);
});

test('reconnecting retains the draft without saving; signing out clears private entries',async()=>{
 const app=setup();app.edit('Unsaved draft');app.cloud.loaded=false;app.cloud.diaryReady=false;app.cloud.writable=false;app.events['calendar:cloud']();
 assert.equal(app.node('journal-dialog').open,true);assert.equal(app.node('journal-text').value,'Unsaved draft');app.click('journal-close');assert.equal(app.node('journal-dialog').open,true);
 app.cloud.loaded=true;app.cloud.diaryReady=true;app.cloud.writable=true;app.events['calendar:cloud']();assert.equal(app.node('journal-text').value,'Unsaved draft');assert.equal(app.writes.length,0);
 app.click('journal-save');await settle();assert.equal(app.writes.length,1);
 app.cloud.signedIn=false;app.cloud.loaded=false;app.cloud.diaryReady=false;app.events['calendar:cloud']();assert.equal(app.node('journal-dialog').open,false);assert.equal(app.node('journal-text').value,'');
});

 test('visitors only see stamps and cannot edit or save diary entries',async()=>{
 const app=setup();app.cloud.signedIn=false;app.cloud.diaryReady=false;app.cloud.writable=false;app.open();
 assert.equal(app.node('journal-text').value,'');assert.equal(app.node('journal-text').hidden,true);assert.equal(app.node('journal-text').readOnly,true);assert.equal(app.node('journal-save').hidden,true);
 app.click('journal-save');await settle();assert.equal(app.writes.length,0);
 });

test('saved health summary appears under the journal and survives edits', async () => {
 const app = setup();
 const date = '2026-12-10';
 const suffix = '\n\n## Health Summary\nSleep: 7h\nResting heart rate: 56 bpm';
 app.entries[date] = 'My entry' + suffix;
 app.open();
 assert.equal(app.node('journal-text').value, 'My entry');
 assert.equal(app.node('journal-health-summary').hidden, false);
 assert.equal(app.node('journal-health-summary-text').value, 'Sleep: 7h\nResting heart rate: 56 bpm');
 app.edit('Updated entry');
 app.click('journal-save');
 await settle();
 assert.equal(app.entries[date], 'Updated entry' + suffix);
});

test('a summary arriving while the owner types keeps the draft and is saved with it', async () => {
 const app = setup();
 const date = '2026-12-10';
 app.edit('My draft');
 app.entries[date] = '**Health Summary:**\nSleep: 7h';
 app.events['calendar:cloud']();
 assert.equal(app.node('journal-text').value, 'My draft');
 assert.equal(app.node('journal-health-summary').hidden, false);
 app.click('journal-save');
 await settle();
 assert.equal(app.entries[date], 'My draft\n\n**Health Summary:**\nSleep: 7h');
 app.cloud.signedIn = false;
 app.cloud.diaryReady = false;
 app.events['calendar:cloud']();
 assert.equal(app.node('journal-health-summary').hidden, true);
 assert.equal(app.node('journal-health-summary-text').value, '');
});

test('past dates display the health summary and preserve saved ideas', async () => {
 const app = setup();
 const date = '2026-12-10';
 const suffix = '\n\n## Health Summary\nSleep: 7h\n\n**Ideas for today:**\n- Take a walk\n- Read a book';
 app.entries[date] = 'My entry' + suffix;
 app.open();
 assert.equal(app.node('journal-text').value, 'My entry');
 assert.equal(app.node('journal-health-summary-text').value, 'Sleep: 7h');
 assert.equal(app.node('journal-ideas-text').value, '- Take a walk\n- Read a book');
 assert.equal(app.node('journal-ideas').hidden, true);
 app.edit('Updated entry');
 app.click('journal-save');
 await settle();
 assert.equal(app.entries[date], 'Updated entry' + suffix);
 app.cloud.signedIn = false;
 app.cloud.diaryReady = false;
 app.events['calendar:cloud']();
 assert.equal(app.node('journal-ideas').hidden, true);
 assert.equal(app.node('journal-ideas-text').value, '');
});

test('editing ideas preserves the journal and a newer health summary', async () => {
 const app = setup('2026-12-10');
 const date = '2026-12-10';
 app.entries[date] = 'My entry\n\n## Health Summary\nSleep: 7h\n\n## Ideas for today\n- Take a walk';
 app.open();
 const ideas = app.node('journal-ideas-text');
 assert.equal(ideas.readOnly, false);
 assert.equal(app.node('journal-ideas').hidden, false);
 assert.equal(app.node('journal-health-summary').hidden, true);
 ideas.value = '- Read a book';
 ideas.listeners.input();
 app.entries[date] = app.entries[date].replace('7h', '8h');
 app.events['calendar:cloud']();
 assert.equal(ideas.value, '- Read a book');
 assert.equal(app.node('journal-health-summary-text').value, 'Sleep: 8h');
 app.click('journal-save');
 await settle();
 assert.equal(app.entries[date], 'My entry\n\n## Health Summary\nSleep: 8h\n\n## Ideas for today\n- Read a book');
 assert.equal(app.node('journal-save').disabled, true);
});

test('a remote change to the edited summary blocks the save and keeps the draft', async () => {
 const app = setup();
 const date = '2026-12-10';
 app.entries[date] = '## Health Summary\nSleep: 7h';
 app.open();
 const summary = app.node('journal-health-summary-text');
 summary.value = 'My edit';
 summary.listeners.input();
 app.entries[date] = '## Health Summary\nSleep: 8h';
 app.events['calendar:cloud']();
 app.click('journal-save');
 await settle();
 assert.equal(app.writes.length, 0);
 assert.equal(summary.value, 'My edit');
 assert.match(app.node('journal-status').textContent, /changed on another device/);
});

test('plain Qwen ideas appear in their own editable field even when there is no daily entry', () => {
 const app = setup('2026-12-10');
 for (const [heading, newline] of [
   ['Ideas for today', '\n'],
   ['\u200bIdeas\u00a0for today\u200e', '\r\n'],
   ['Ideas for today', '\r'],
 ]) {
   app.entries['2026-12-10'] = [heading, '', '• Pick one unfinished item.'].join(newline);
   app.open();
   assert.equal(app.node('journal-text').value, '');
   assert.equal(app.node('journal-ideas').hidden, false);
   assert.equal(app.node('journal-ideas-text').value, '• Pick one unfinished item.');
   assert.equal(app.node('journal-ideas-text').readOnly, false);
 }
});

test('Sunday adds an editable weekly summary below the daily fields', async () => {
 const sunday = '2026-12-13';
 const app = setup(sunday);
 app.entries[sunday] = 'My Sunday\n\nIdeas for today\nWalk\n\nHealth summary\nSlept well';
 app.weeklySummaries[sunday] = 'This week I walked';
 app.open(sunday);
 assert.equal(app.node('journal-ideas').hidden, false);
 assert.equal(app.node('journal-health-summary').hidden, true);
 assert.equal(app.node('journal-weekly-summary').hidden, false);
 assert.equal(app.node('journal-weekly-summary-text').value, 'This week I walked');
 app.node('journal-weekly-summary-text').value = 'I walked four times';
 app.node('journal-weekly-summary-text').listeners.input();
 app.click('journal-save');
 await settle();
 assert.equal(app.weeklySummaries[sunday], 'I walked four times');
 assert.equal(app.entries[sunday], 'My Sunday\n\nIdeas for today\nWalk\n\nHealth summary\nSlept well');
 app.open('2026-12-14');
 assert.equal(app.node('journal-ideas').hidden, true);
 assert.equal(app.node('journal-health-summary').hidden, true);
 assert.equal(app.node('journal-weekly-summary').hidden, true);
});

test('historical Sundays show an inline weekly summary along with the daily summary', () => {
 const sunday = '2026-12-06';
 const app = setup();
 app.entries[sunday] = 'My Sunday\n\n## Weekly summary\nA busy week\n\n## Health summary\nSlept well';
 app.open(sunday);
 assert.equal(app.node('journal-text').value, 'My Sunday');
 assert.equal(app.node('journal-ideas').hidden, true);
 assert.equal(app.node('journal-health-summary').hidden, false);
 assert.equal(app.node('journal-weekly-summary').hidden, false);
 assert.equal(app.node('journal-weekly-summary-text').value, 'A busy week');
});
