import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { JSDOM } from 'jsdom';
import * as engine from '../src/engine.js';
const source = readFileSync(new URL('../src/main.js', import.meta.url), 'utf8').replace(/^import .*;\n/gm, '');
function app(saved, setup = () => {}) {
 const dom = new JSDOM('<div id="app"></div>', { url:'https://xgym.test', runScripts:'outside-only' });
 const w=dom.window;
 Object.assign(w,engine);
 w.scrollTo=()=>{};
 w.HTMLDialogElement.prototype.showModal=function(){this.open=true;};
 if(saved)w.localStorage.setItem('xgym-prototype-v1',typeof saved==='string'?saved:JSON.stringify(saved));
 setup(w);
 try { w.eval(source); } catch(error) { w.close(); throw error; }
 const q=s=>w.document.querySelector(s);
 const click=s=>{assert.ok(q(s),`Missing control ${s}`);q(s).click();};
 const change=(s,v)=>{q(s).value=v;q(s).dispatchEvent(new w.Event('change',{bubbles:true}));};
 const submit=s=>q(s).dispatchEvent(new w.Event('submit',{bubbles:true,cancelable:true}));
 const state=()=>JSON.parse(w.localStorage.getItem('xgym-prototype-v1'));
 return {dom,w,q,click,change,submit,state};
}
test('set weights and completion survive reload, details expose video metadata',()=>{
 let a=app();
 try {
  a.click('[data-view="session"]');a.change('[data-field="kg"]','40');a.change('[data-field="reps"]','10');a.click('[data-action="set-done"]');
  const saved=a.state();a.dom.window.close();a=app(saved);a.click('[data-view="session"]');
  assert.equal(a.q('[data-field="kg"]').value,'40');assert.equal(a.q('[data-action="set-done"]').getAttribute('aria-pressed'),'true');
  a.click('[data-action="detail"]');assert.match(a.q('dialog').textContent,/Vídeo pendiente/);assert.match(a.q('dialog').textContent,/Músculos/);assert.equal(a.q('video'),null);
 }finally{a.dom.window.close();}
});
const KEY = 'xgym-prototype-v1';
const BACKUP_KEY = `${KEY}-recovery`;
function savedState() {
 const profile={name:'Alex',days:3,minutes:45,place:'gym',goal:'strength'};
 return {profile,week:engine.createWeek(profile,'2026-10-26'),history:[],selectedDay:0};
}
test('malformed saved records recover before rendering and retain the original bytes',()=>{
 const mutations=[
  s=>s.week=[null],
  s=>s.profile.name=42,
  s=>delete s.week[0].exercises,
  s=>delete s.week[0].exercises[0].sets,
  s=>s.week[0].exercises[0].sets=[null],
  s=>s.week[0].exercises[0].zones={},
  s=>s.history=[null],
  s=>s.week[0].date='invalid',
  s=>s.week[0].exercises[0].sets[0].done='false',
 ];
 for(const mutate of mutations){
  const saved=savedState();mutate(saved);const raw=JSON.stringify(saved);
  let a;
  assert.doesNotThrow(()=>{a=app(raw);},'Malformed local data must not leave a blank application');
  try{
   assert.ok(a.q('[role="alert"]'));
   assert.equal(a.w.localStorage.getItem(BACKUP_KEY),raw);
   assert.ok(a.state().week[0].exercises.length);
   a.click('[data-view="session"]');a.click('[data-action="detail"]');a.click('[data-action="close"]');
   a.click('[data-view="profile"]');assert.equal(a.q('[name="name"]').value,'Alex');
  }finally{a.w.close();}
 }
});
test('invalid JSON backup survives reload and can be downloaded without modification',async()=>{
 const raw='{invalid json';let download;
 const a=app(raw);let b;
 try{
  assert.equal(a.w.localStorage.getItem(BACKUP_KEY),raw);
  b=app(a.state(),w=>{
   w.localStorage.setItem(BACKUP_KEY,raw);w.Blob=Blob;
   w.URL.createObjectURL=blob=>{download=blob;return 'blob:recovery';};
   w.URL.revokeObjectURL=()=>{};w.HTMLAnchorElement.prototype.click=()=>{};
  });
  assert.ok(b.q('[role="alert"]'));
  b.click('[data-action="export-recovery"]');
  assert.equal(await download.text(),raw);
 }finally{a.w.close();b?.w.close();}
});
test('failed recovery backup leaves the original storage untouched and the app usable',()=>{
 const raw='{invalid json';const a=app(raw,w=>{
  const setItem=w.Storage.prototype.setItem;
  w.Storage.prototype.setItem=function(key,value){if(key===BACKUP_KEY)throw new Error('Storage full');return setItem.call(this,key,value);};
 });
 try{
  a.click('[data-view="session"]');a.click('[data-action="timer"]');
  assert.equal(a.w.localStorage.getItem(KEY),raw);
  assert.ok(a.q('[role="alert"]'));
  assert.ok(a.q('[data-action="export-recovery"]'));
 }finally{a.w.close();}
});
test('storage read failures render a visible warning without replacing unreadable data',()=>{
 const saved=savedState();const raw=JSON.stringify(saved);
 const a=app(raw,w=>{w.Storage.prototype.getItem=function(){throw new Error('Storage unavailable');};});
 try{
  assert.ok(a.q('[role="alert"]'));
  a.click('[data-view="profile"]');
  assert.equal(a.w.localStorage[KEY],raw);
 }finally{a.w.close();}
});
test('older valid records normalize optional fields without losing performed work',()=>{
 const saved=savedState();saved.week[0].exercises[0].sets[0].done=true;
 saved.week[0].elapsed=17;saved.history=[structuredClone({...saved.week[0],status:'completed'})];
 delete saved.selectedDay;delete saved.week[0].note;delete saved.week[0].exercises[0].tags;
 const a=app(saved);try{
  a.click('[data-view="session"]');assert.equal(a.q('[data-action="set-done"]').getAttribute('aria-pressed'),'true');
  assert.equal(a.state().selectedDay,0);assert.equal(a.state().week[0].elapsed,17);
  assert.equal(a.state().history.length,1);assert.equal(a.q('[data-action="export-recovery"]'),null);
 }finally{a.w.close();}
});
for(const mode of ['timer-only','unchecked last set','immediate pause','saved timer-only','running timer']){
 test(`${mode} session closes with actual time and zero work, releasing next-week creation`,()=>{
  let now=1800000000000;
  const older=mode==='saved timer-only'?savedState():undefined;
  if(older)older.week[0].elapsed=17;
  const a=app(older,w=>{w.Date.now=()=>now;});try{
   a.click('[data-view="session"]');
   if(!older){
    a.click(mode==='unchecked last set'?'[data-action="set-done"]':'[data-action="timer"]');
    if(mode!=='immediate pause')now+=17000;
    if(mode==='unchecked last set')a.click('[data-action="set-done"]');
    if(mode!=='running timer')a.click('[data-action="timer"]');
   }
   a.click('[data-action="finish"]');assert.ok(a.q('#finish-form'));
   a.submit('#finish-form');
   const saved=a.state();assert.equal(saved.history.length,1);assert.equal(saved.week[0].status,'completed');
   assert.equal(saved.history[0].elapsed,mode==='immediate pause'?0:17);
   assert.equal(saved.history[0].startedAt,null);
   assert.ok(saved.history[0].exercises.every(e=>e.sets.every(s=>!s.done)));
   a.click('[data-view="progress"]');a.click('[data-action="history"]');
   assert.match(a.q('dialog').textContent,/0 series registradas/);
   a.click('[data-action="close"]');a.click('[data-view="profile"]');a.click('[data-action="new-week"]');
   assert.equal(a.q('[data-action="confirm-week"]').disabled,false);a.click('[data-action="confirm-week"]');
   assert.notEqual(a.state().week[0].date,saved.week[0].date);assert.equal(a.state().history.length,1);
  }finally{a.w.close();}
 });
}
test('a session with neither started time nor performed sets still requires activity before closure',()=>{
 const a=app();try{
  a.click('[data-view="session"]');a.click('[data-action="finish"]');
  assert.equal(a.q('#finish-form'),null);assert.equal(a.state().history.length,0);
 }finally{a.w.close();}
});
test('adapting again with keep-location selected preserves a prior home adaptation',()=>{
 const a=app();try{
  a.click('[data-view="session"]');a.click('[data-action="adapt"]');
  a.change('[name="place"]','home');a.change('[name="minutes"]','30');a.submit('#adapt-form');
  assert.ok(a.state().week[0].exercises.every(e=>e.equipment==='bodyweight'));
  a.click('[data-action="adapt"]');assert.equal(a.q('[name="place"]').value,'');a.submit('#adapt-form');
  assert.ok(a.state().week[0].exercises.every(e=>e.equipment==='bodyweight'));
 }finally{a.w.close();}
});
test('adapting for home preserves recorded work and pain pauses remaining weekly movements',()=>{
 const a=app();try{
 a.click('[data-view="session"]');a.change('[data-field="kg"]','35');a.click('[data-action="set-done"]');
 const before=a.state().week[0].exercises[0];
 a.click('[data-action="adapt"]');a.change('[name="place"]','home');a.change('[name="minutes"]','30');a.change('[name="pain"]','rodilla');a.submit('#adapt-form');
 const s=a.state();assert.deepEqual(s.week[0].exercises[0].sets,before.sets);
 assert.ok(s.week[0].exercises[0].blocked);
 for(const d of s.week)for(const e of d.exercises.filter(e=>e.zones.includes('rodilla')))assert.ok(e.blocked);
 assert.ok(s.week[0].exercises.slice(1).every(e=>e.blocked||e.equipment==='bodyweight'));
 }finally{a.dom.window.close();}
});
test('finishing records effort and pain in history and pauses future affected exercises',()=>{
 const a=app();try{
 a.click('[data-view="session"]');a.click('[data-action="set-done"]');a.click('[data-action="finish"]');
 a.change('[name="effort-0"]','8');a.change('[name="pain-0"]','rodilla');a.change('[name="note"]','Sesión corta');a.submit('#finish-form');
 const s=a.state();assert.equal(s.history.length,1);assert.equal(s.history[0].exercises[0].effort,8);assert.equal(s.history[0].note,'Sesión corta');
 assert.equal(s.history[0].exercises[0].pain,'rodilla');assert.equal(s.week[0].status,'completed');
 assert.ok(s.week[2].exercises.find(e=>e.zones.includes('rodilla')).blocked);
 assert.ok(a.q('[data-field="kg"]').disabled);
 a.click('[data-view="progress"]');a.click('[data-action="history"]');assert.match(a.q('dialog').textContent,/Sesión corta/);
 }finally{a.dom.window.close();}
});
test('profile changes preserve active week and refuse replacing unfinished records',()=>{
 const a=app();try{
 a.click('[data-view="session"]');a.click('[data-action="set-done"]');const before=a.state().week;
 a.click('[data-view="profile"]');a.change('[name="name"]','<b>Marcos</b>');a.change('[name="days"]','5');a.submit('#profile-form');
 assert.deepEqual(a.state().week,before);assert.equal(a.q('.account strong').textContent,'<b>Marcos</b>');
 a.click('[data-action="new-week"]');assert.ok(a.q('[data-action="confirm-week"]').disabled);
 }finally{a.dom.window.close();}
});
test('rest days cannot be recorded as workout sessions and invalid JSON recovers',()=>{
 const a=app('{invalid json');try{
 a.click('[data-action="select-day"][data-index="1"]');a.click('[data-view="session"]');
 assert.equal(a.q('[data-action="finish"]'),null);assert.equal(a.q('[data-action="timer"]'),null);
 assert.equal(a.state().history.length,0);
 }finally{a.dom.window.close();}
});
test('successive new weeks move forward rather than replacing same dates',()=>{
 const a=app();try{
 const first=a.state().week[0].date;
 for(let i=0;i<2;i++){a.click('[data-view="profile"]');a.click('[data-action="new-week"]');a.click('[data-action="confirm-week"]');}
 assert.ok(new Date(a.state().week[0].date)-new Date(first)>=14*86400000);
 }finally{a.dom.window.close();}
});
