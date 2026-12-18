import { test } from 'node:test';
import assert from 'node:assert/strict';
import { JSDOM } from 'jsdom';
import * as engine from '../src/engine.js';
import {createWeek as legacyWeek} from './fixtures/legacy-engine.js';
import { mountApp } from '../src/app.js';
function app(saved, setup = () => {}, services = {}) {
 const dom = new JSDOM('<div id="app"></div>', { url:'https://xgym.test', runScripts:'outside-only' });
 const w=dom.window;
 w.scrollTo=()=>{};
 w.HTMLDialogElement.prototype.showModal=function(){this.open=true;};
 if(saved)w.localStorage.setItem('xgym-prototype-v1',typeof saved==='string'?saved:JSON.stringify(saved));
 setup(w);
 let mounted;
 try { mounted = mountApp(w.document.querySelector('#app'),{engine:{...engine,createWeek:legacyWeek},...services}); } catch(error) { w.close(); throw error; }
 const close = w.close.bind(w);
 w.close = () => { mounted.destroy(); close(); };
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
 return {profile,week:legacyWeek(profile,'2026-10-26'),history:[],selectedDay:0};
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
   a.click('[data-view="profile"]');assert.equal(a.q('[name="name"]').value,'Patri');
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
test('legacy adaptation cannot mutate training without an approved proposal',()=>{
 const a=app();try{a.click('[data-view="session"]');const before=a.state().week;
 a.click('[data-action="adapt"]');a.change('[name="place"]','home');a.change('[name="minutes"]','30');a.change('[name="pain"]','rodilla');a.submit('#adapt-form');
 assert.deepEqual(a.state().week,before);
 }finally{a.w.close();}
});
test('finishing records effort and pain in history without changing future exercises',()=>{
 const a=app();try{
 a.click('[data-view="session"]');a.click('[data-action="set-done"]');const future=structuredClone(a.state().week.slice(1));a.click('[data-action="finish"]');
 a.change('[name="effort-0"]','8');a.change('[name="pain-0"]','rodilla');a.change('[name="note"]','Sesión corta');a.submit('#finish-form');
 const s=a.state();assert.equal(s.history.length,1);assert.equal(s.history[0].exercises[0].effort,8);assert.equal(s.history[0].note,'Sesión corta');
 assert.equal(s.history[0].exercises[0].pain,'rodilla');assert.equal(s.week[0].status,'completed');
 assert.deepEqual(s.week.slice(1),future);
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

// A forgotten listener flips the first set twice on remount; leaked timers keep
// reading/rendering an instance after its owner has destroyed it.
test('destroy releases resources and remount registers each interaction once', () => {
 const dom = new JSDOM('<div id="app"></div>', {url:'https://xgym.test'});
 const w = dom.window; w.scrollTo = () => {};
 const root = w.document.querySelector('#app');
 const timers = new Map(); let next = 0; let writes = 0;
 const values = new Map(); let now = 1800000000000;
 const services = {
  engine:{...engine,createWeek:legacyWeek},
  storage: {getItem:key=>values.get(key) ?? null, setItem:(key,value)=>{writes++;values.set(key,value);}},
  now: () => now,
  timers: {
   setInterval:fn=>{const id=++next;timers.set(id,fn);return id;},
   clearInterval:id=>timers.delete(id),
   setTimeout:fn=>{const id=++next;timers.set(id,fn);return id;},
   clearTimeout:id=>timers.delete(id),
  },
 };
 try {
  const first = mountApp(root, services);
  root.querySelector('[data-view="session"]').click();
  root.querySelector('[data-action="finish"]').click(); // toast owns a timeout
  assert.equal(timers.size,2);
  const stale = root.querySelector('[data-action="timer"]');
  const staleTick = [...timers.values()][0];
  first.destroy(); first.destroy();
  assert.equal(timers.size,0);
  const afterDestroy = writes;
  stale.click();w.dispatchEvent(new w.Event('pagehide'));
  assert.equal(writes,afterDestroy,'destroyed handlers must not persist');
  assert.equal(root.childElementCount,0);
  const second = mountApp(root, services);
  root.querySelector('[data-view="session"]').click();
  root.querySelector('[data-action="set-done"]').click();
  assert.equal(JSON.parse(values.get(KEY)).week[0].exercises[0].sets[0].done,true);
  assert.equal(writes,afterDestroy+2,'one initial save and one user save');
  now += 17000;
  [...timers.values()][0]();
  assert.equal(root.querySelector('[data-timer]').textContent,'00:17');
  staleTick();
  assert.equal(root.querySelector('[data-timer]').textContent,'00:17','already queued callbacks from destroyed mounts must be inert');
  first.destroy(); // old handles must not remove a newer mount
  assert.ok(root.querySelector('[data-action="set-done"]'));
  second.destroy();assert.equal(timers.size,0);
 } finally {w.close();}
});

test('two instances in one document keep selectors, storage, clocks and toasts isolated', () => {
 const dom = new JSDOM('<div id="one"></div><div id="two"></div>', {url:'https://xgym.test'});
 const w=dom.window;w.scrollTo=()=>{};
 const roots=['one','two'].map(id=>w.document.getElementById(id));
 let now=1800000000000;
 const stores=roots.map(()=>{const m=new Map();return {getItem:k=>m.get(k)??null,setItem:(k,v)=>m.set(k,v)};});
 const ticks=[];
 const mounts=roots.map((root,i)=>mountApp(root,{engine:{...engine,createWeek:legacyWeek},storage:stores[i],now:()=>now,timers:{setInterval:fn=>{ticks[i]=fn;return i;},clearInterval:()=>{},setTimeout:w.setTimeout.bind(w),clearTimeout:w.clearTimeout.bind(w)}}));
 try {
  for(const root of roots) root.querySelector('[data-view="session"]').click();
  roots[1].querySelector('[data-action="timer"]').click();now+=17000;
  ticks[0]();ticks[1]();
  assert.equal(roots[0].querySelector('[data-timer]').textContent,'00:00');
  assert.equal(roots[1].querySelector('[data-timer]').textContent,'00:17');
  roots[0].querySelector('[data-action="finish"]').click();
  assert.ok(roots[0].querySelector('.toast'));
  assert.equal(roots[1].querySelector('.toast'),null);
  mounts[0].destroy();
  roots[1].querySelector('[data-action="set-done"]').click();
  assert.equal(JSON.parse(stores[0].getItem(KEY)).week[0].exercises[0].sets[0].done,false);
  assert.equal(JSON.parse(stores[1].getItem(KEY)).week[0].exercises[0].sets[0].done,true);
 } finally {mounts.forEach(m=>m.destroy());w.close();}
});

test('leaving library cancels its request and detached controls cannot restart it', async () => {
 const dom=new JSDOM('<div id="app"></div>',{url:'https://xgym.test'});
 const w=dom.window;w.scrollTo=()=>{};
 const root=w.document.querySelector('#app');
 let calls=0, signal, resolve;
 const mounted=mountApp(root,{engine:{...engine,createWeek:legacyWeek},fetch:(_url,options)=>{calls++;signal=options.signal;return new Promise(r=>{resolve=r;});}});
 try {
  root.querySelector('[data-view="library"]').click();
  const library=root.querySelector('#video-library');
  const refresh=library.querySelector('[data-library-refresh]');
  const before=library.innerHTML;
  root.querySelector('[data-view="session"]').click();
  assert.equal(signal.aborted,true);
  refresh.click();assert.equal(calls,1);
  resolve({ok:true,json:async()=>[{id:'late',url:'/exercises/late.mp4',filename:'late.mp4',metadata:{name:'Late'}}]});
  await new Promise(r=>setImmediate(r));
  assert.equal(library.innerHTML,before,'a late response must not touch a destroyed library');
  assert.ok(root.querySelector('[data-timer]'));
 } finally {mounted.destroy();w.close();}
});

test('restricted localStorage getter still renders a usable warning and memory-only session', () => {
 const a=app(undefined,w=>{Object.defineProperty(w,'localStorage',{get(){throw new w.DOMException('Blocked','SecurityError');}});});
 try {
  assert.ok(a.q('[role="alert"]'));
  a.click('[data-view="session"]');a.click('[data-action="set-done"]');
  assert.equal(a.q('[data-action="set-done"]').getAttribute('aria-pressed'),'true');
  assert.ok(a.q('[role="alert"]'));
 } finally {a.w.close();}
});

test('destroy releases pending download URLs and prevents delayed revocation twice', () => {
 const dom=new JSDOM('<div id="app"></div>',{url:'https://xgym.test'});
 const w=dom.window;w.scrollTo=()=>{};
 w.HTMLAnchorElement.prototype.click=()=>{};
 const revoked=[];w.URL.createObjectURL=()=> 'blob:xgym';w.URL.revokeObjectURL=url=>revoked.push(url);
 const timers=new Map();let id=0;
 const mounted=mountApp(w.document.querySelector('#app'),{timers:{
  setTimeout:fn=>{timers.set(++id,fn);return id;},clearTimeout:id=>timers.delete(id),
  setInterval:fn=>{timers.set(++id,fn);return id;},clearInterval:id=>timers.delete(id),
 }});
 try {
  w.document.querySelector('[data-view="profile"]').click();
  w.document.querySelector('[data-action="export"]').click();
  assert.equal(timers.size,3); // clock, URL release, toast
  const queued=[...timers.values()];
  mounted.destroy();
  assert.deepEqual(revoked,['blob:xgym']);assert.equal(timers.size,0);
  queued.forEach(fn=>fn());
  assert.deepEqual(revoked,['blob:xgym']);
 } finally {mounted.destroy();w.close();}
});

test('async persistence reports pending/error/confirmed and late completion cannot repaint destroyed UI',async()=>{
 const dom=new JSDOM('<div id="app"></div>',{url:'https://xgym.test'});const w=dom.window;w.scrollTo=()=>{};
 const root=w.document.querySelector('#app');const calls=[];
 const persistence={initialState:savedState(),ownerId:'local:test',originals:[],save:()=>new Promise((resolve,reject)=>calls.push({resolve,reject}))};
 const mounted=mountApp(root,{persistence});
 try {
  assert.ok(root.querySelector('[data-save-status]'),'an explicit async save status must exist');
  assert.match(root.querySelector('[data-save-status]').textContent,/Guardando/);
  assert.ok(root.querySelector('.mobile-header [data-save-status]'),'mobile header must expose the real save status');
  assert.match(root.querySelector('.mobile-header [data-save-status]').textContent,/Guardando/);
  calls.shift().reject(new Error('Quota'));await new Promise(r=>setImmediate(r));
  assert.match(root.querySelector('[data-save-status]').textContent,/Sin guardar/);
  assert.match(root.querySelector('.mobile-header [data-save-status]').textContent,/Sin guardar/);
  assert.doesNotMatch(root.textContent,/Guardado en este dispositivo/);
  root.querySelector('[data-view="session"]').click();root.querySelector('[data-action="set-done"]').click();
  assert.ok(root.querySelector('[data-save-status]'),'an explicit async save status must exist');
  assert.match(root.querySelector('[data-save-status]').textContent,/Guardando/);
  calls.shift().resolve();await new Promise(r=>setImmediate(r));
  assert.match(root.querySelector('[data-save-status]').textContent,/Guardado/);
  assert.match(root.querySelector('.mobile-header [data-save-status]').textContent,/Guardado/);
  assert.ok([...root.querySelectorAll('[data-save-status]')].every(el=>el.dataset.saveStatus==='confirmed'));
  root.querySelector('[data-action="set-done"]').click();const pending=calls.shift();mounted.destroy();
  pending.resolve();await new Promise(r=>setImmediate(r));assert.equal(root.childElementCount,0);
 }finally{mounted.destroy();w.close();}
});

test('completed session shows a real save status after navigation, never template source',async()=>{
 const dom=new JSDOM('<div id="app"></div>',{url:'https://xgym.test'});const w=dom.window;w.scrollTo=()=>{};
 const saved=savedState();saved.week[0].status='completed';saved.history=[structuredClone(saved.week[0])];
 const mounted=mountApp(w.document.querySelector('#app'),{persistence:{initialState:saved,ownerId:'local:test',originals:[],save:async()=>{}}});
 try{await new Promise(r=>setImmediate(r));w.document.querySelector('[data-view="session"]').click();assert.equal(w.document.querySelector('.completed-label').textContent,'Guardado en este dispositivo');}finally{mounted.destroy();w.close();}
});

test('post-commit presentation error reports restoration honestly and keeps previous-copy recovery accessible',async()=>{
 const dom=new JSDOM('<div id="app"></div>',{url:'https://xgym.test'});const w=dom.window;w.scrollTo=()=>{};w.HTMLDialogElement.prototype.showModal=function(){this.open=true;};
 const root=w.document.querySelector('#app');let writes=0;
 const persistence={initialState:savedState(),ownerId:'local:test',originals:[],save:async()=>{writes++;},previewRestore:async()=>({token:'preview',records:1,currentRecords:1,deleted:0}),confirmRestore:async()=>({profile:{name:42}})};
 const mounted=mountApp(root,{persistence});
 try{
  await new Promise(r=>setImmediate(r));root.querySelector('[data-view="profile"]').click();
  const file=root.querySelector('[data-restore-file]');Object.defineProperty(file,'files',{value:[{}]});file.dispatchEvent(new w.Event('change',{bubbles:true}));
  await new Promise(r=>setImmediate(r));root.querySelector('[data-action="confirm-restore"]').click();
  await new Promise(r=>setImmediate(r));assert.match(root.querySelector('.toast').textContent,/restaurada.*mostrar|restauró.*mostrar/i);
  assert.ok(root.querySelector('[data-action="export-previous"]'));
  const before=writes;root.querySelector('#profile-form').dispatchEvent(new w.Event('submit',{bubbles:true,cancelable:true}));await new Promise(r=>setImmediate(r));assert.equal(writes,before,'old visible state must not overwrite restored data');
 }finally{mounted.destroy();w.close();}
});

test('training detail joins the library by explicit ID without trusting a raw legacy video URL or changing snapshots',async()=>{
 const state=savedState();const id=state.week[0].exercises[0].id;state.week[0].exercises[0].video={id:'unreviewed',url:'https://example.org/not-reviewed.mp4'};
 const a=app(state);try{
  a.click('[data-view="session"]');a.click('[data-action="detail"]');
  assert.equal(a.q('video'),null,'raw URLs in legacy snapshots cannot bypass catalogue review');
  const link=a.q('[data-action="library-exercise"]');assert.ok(link);assert.equal(link.dataset.exerciseId,id);
  a.click('[data-action="library-exercise"]');assert.ok(a.q('#video-library'));assert.equal(a.state().week[0].exercises[0].id,id);
 }finally{a.w.close();}
});

test('daily list is default and protagonist controls preserve values, date context and selected calendar day',()=>{
 const a=app(savedState());try{
  a.click('[data-action="select-day"][data-index="2"]');assert.equal(a.q('.week-days button[aria-pressed="true"]').dataset.index,'2');
  a.click('[data-view="session"]');const count=a.q('.exercise-list').children.length;assert.ok(count>1);
  a.change('[data-field="kg"]','0');a.click('[data-action="workout-view"][data-mode="focus"]');
  assert.equal(a.q('.exercise-list').children.length,1);assert.match(a.q('[data-workout-context]').textContent,/28.*octubre.*2026/);
  a.click('[data-action="exercise-next"]');a.click('[data-action="exercise-prev"]');assert.equal(a.q('[data-field="kg"]').value,'0');
  a.click('[data-action="workout-view"][data-mode="list"]');assert.equal(a.q('.exercise-list').children.length,count);
  a.click('[data-action="workout-back"]');assert.ok(a.q('.week-days'));assert.equal(a.q('.week-days button[aria-pressed="true"]').dataset.index,'2');
 }finally{a.w.close();}
});

test('week row selection preserves focus on the row, not its calendar tile',()=>{
 const a=app(savedState());try{
  const row=a.q('.week-rows [data-index="2"]');row.focus();row.click();
  assert.equal(a.w.document.activeElement,a.q('.week-rows [data-index="2"]'));
  assert.equal(a.q('.week-days [data-index="2"]').getAttribute('aria-pressed'),'true');
 }finally{a.w.close();}
});

test('an unplanned calendar day does not claim recovery',()=>{
 const state=savedState();state.week[1].displayPlaceholder=true;state.week[1].exercises=[];
 const a=app(state);try{
  const row=a.q('.week-rows [data-index="1"]');
  assert.match(row.textContent,/Sin planificación/);
  assert.match(row.textContent,/Sin datos/);
  assert.doesNotMatch(row.textContent,/Recuperación|Descanso/);
 }finally{a.w.close();}
});

test('Patri is the default and existing names are preserved',()=>{
 const oldState=savedState();
 for(const [saved,access,expected] of [
  [null,{protected:false},'Patri'],
  [oldState,{protected:false},'Alex'],
  [{...oldState,profile:{...oldState.profile,name:'Carmen'}},{protected:false},'Carmen'],
  [oldState,{protected:true,name:'Alex'},'Alex'],
 ]){
  const a=app(saved,undefined,{localAccess:access});
  try {a.click('[data-view="profile"]');assert.equal(a.q('[name="name"]').value,expected);}
  finally {a.w.close();}
 }
});

test('anonymous user can save Alex and retain it after remount',()=>{
 let a=app(null,undefined,{localAccess:{protected:false}});
 try {a.click('[data-view="profile"]');a.change('[name="name"]','Alex');a.submit('#profile-form');const saved=a.state();a.w.close();a=app(saved,undefined,{localAccess:{protected:false}});a.click('[data-view="profile"]');assert.equal(a.q('[name="name"]').value,'Alex');}finally{a.w.close();}
});
