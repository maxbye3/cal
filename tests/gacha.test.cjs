const test = require('node:test'), assert = require('node:assert/strict');
const fs = require('node:fs'), vm = require('node:vm'), path = require('node:path');
function launch(initial = {}, cloudMode = false) {
  let saved = structuredClone(initial), fail = false;
  const clock = { date: '2026-12-11' }, nodes = {};
  const node = () => ({ hidden: false, textContent: '', attributes: {}, children: [], classList: { toggle() {}, remove() {} },
    addEventListener(type, fn) { this[type] = fn; }, setAttribute(key, value) { this.attributes[key] = value; },
    append(...items) { this.children.push(...items); }, appendChild(item) { this.children.push(item); }, replaceChildren() { this.children = []; }, focus() {} });
  const document = { querySelector(selector) { return nodes[selector] ||= node(); }, createElement: node, addEventListener() {} };
  class Clock extends Date { constructor(...args) { super(...(args.length ? args : [clock.date + 'T12:00:00'])); } }
  const window = { CALENDAR_FIREBASE_ONLY: cloudMode, CalendarCloud: { loaded: true, writable: true, capsules: () => structuredClone(saved), async saveCapsules(value) { if (fail) return false; saved = structuredClone(value); return true; } },
    SushiRolls: { get: index => ({ name: 'Roll ' + index, src: 'roll.svg' }) }, addEventListener() {}, setTimeout() {}, clearTimeout() {} };
  vm.runInNewContext(fs.readFileSync(path.join(__dirname, '../gacha.js'), 'utf8'), { window, document, Date: Clock,
    localStorage: { getItem: () => JSON.stringify(saved), setItem: (_, value) => { saved = JSON.parse(value); } } });
  return { nodes, clock, window, get saved() { return saved; }, deny() { fail = true; },
    async update(dates) { await window.PracticeGacha.update({ katakana: dates, kanji: [], listening: [] }); },
    async collect(id) { await nodes['#' + id + '-capsule'].click(); }, detail(id) { return nodes['#' + id + '-detail'].textContent; } };
}
const dates = (start, count) => Array.from({length: count}, (_, i) => new Date(Date.parse(start + 'T12:00:00Z') + i * 86400000).toISOString().slice(0,10));
test('all capsules reset after collection, unlock again, and preserve previous collections on reload', async () => {
  for (const [id, days] of [['sushi',7], ['ramen',14], ['fuji',30], ['ikebana',60]]) {
    const app = launch(); app.clock.date = '2026-12-11';
    const history = dates('2026-10-01',72);
    await app.update(history); assert.equal(app.nodes['#' + id + '-capsule'].disabled, false);
    await app.collect(id); assert.equal(app.detail(id), days + ' days to unlock');
    const prior = JSON.stringify(app.saved);
    await app.update(history); assert.equal(JSON.stringify(app.saved), prior);
    const later = dates('2026-12-12',days); app.clock.date = later.at(-1);
    await app.update([...history,...later.slice(0,-1)]); assert.equal(app.detail(id), '1 day to unlock');
    await app.update([...history,...later]); assert.equal(app.nodes['#' + id + '-capsule'].disabled, false);
    await app.collect(id); assert.equal(app.detail(id), days + ' days to unlock');
    const reloaded = launch(app.saved); reloaded.clock.date = app.clock.date;
    await reloaded.update([...history,...later]); assert.equal(reloaded.detail(id), days + ' days to unlock');
    if (id === 'sushi') assert.equal(reloaded.saved.sushiWeeks.filter(r=>r.openedOn).length,2);
    else { assert.equal(reloaded.saved.rewards[id].openedOn,'2026-12-11'); assert.equal(Object.values(reloaded.saved.rewardCycles).filter(r=>r.openedOn).length,1); }
  }
});
test('missed days reset progress, today without a stamp does not advance it, and future stamps are ignored', async () => {
  const app = launch({version:2,rewards:{ramen:{unlockedOn:'2026-11-14',openedOn:'2026-12-01'}}});
  await app.update(dates('2026-12-02',9)); assert.equal(app.detail('ramen'),'5 days to unlock');
  app.clock.date='2026-12-13'; await app.update([...dates('2026-12-02',9),'2026-12-13','2026-12-14']);
  assert.equal(app.detail('ramen'),'13 days to unlock');
  app.clock.date='2026-12-16'; await app.update([...dates('2026-12-02',9),'2026-12-13']); assert.equal(app.detail('ramen'),'14 days to unlock');
});
test('legacy collected rewards reset without losing sushi, rejected saves retain ready capsules, sign-out clears private cards', async () => {
  const app = launch({version:2,rewards:{ramen:{unlockedOn:'2026-11-14',openedOn:'2026-12-01'}},sushiWeeks:[{unlockedOn:'2026-12-07',openedOn:null,rollIndex:0}]},true);
  await app.update(dates('2026-12-01',11)); assert.equal(app.detail('ramen'),'4 days to unlock');
  app.deny(); await app.collect('sushi'); assert.equal(app.nodes['#sushi-capsule'].disabled,false); assert.equal(app.saved.sushiWeeks[0].openedOn,null);
  app.window.CalendarCloud.loaded=false; app.window.CalendarCloud.capsules=()=>({}); await app.update([]);
  assert.equal(app.nodes['#sushi-capsule'].disabled,true); assert.equal(app.detail('ramen'),'14 days to unlock');
});

test('visitors see saved capsules but cannot collect or persist unlocks',async()=>{
 const app=launch({version:2,sushiWeeks:[{unlockedOn:'2026-12-07',openedOn:null,rollIndex:0}]},true);
 app.window.CalendarCloud.writable=false;const before=JSON.stringify(app.saved);
 await app.update(dates('2026-12-01',11));assert.equal(app.nodes['#sushi-capsule'].disabled,true);
 await app.collect('sushi');assert.equal(JSON.stringify(app.saved),before);
});
