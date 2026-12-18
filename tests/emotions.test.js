import {test} from 'node:test';
import assert from 'node:assert/strict';
import {JSDOM} from 'jsdom';
import {createEmotionService} from '../src/emotions/service.js';
import {families,angleDelta,indexForAngle} from '../src/emotions/wheel.js';
import {mountEmotions} from '../src/views/emotions.js';

test('wheel wraps continuously and exposes the complete reference vocabulary',()=>{
 assert.equal(families.length,9);assert.ok(families.every(f=>f.branches.length===3&&f.branches.every(b=>b.length===4)));
 assert.equal(angleDelta(179,-179),2);assert.equal(angleDelta(-179,179),-2);assert.equal(indexForAngle(-360),0);assert.equal(indexForAngle(40),8);
});
test('account scoped date entries are editable, serialized and validated',async()=>{
 const entities=[];let queue=Promise.resolve();const transact=builder=>{const p=queue.then(()=>{const t=builder({entities:structuredClone(entities)});const out=t.changes.map(c=>{const old=entities.find(r=>r.id===c.record.id);const saved={...c.record,revision:c.expectedRevision+1};if(old)old.value=saved;else entities.push({collection:c.collection,id:saved.id,value:saved});return saved;});return t.result(out);});queue=p.catch(()=>{});return p;};
 const s=createEmotionService({ownerId:'a',transact,now:()=>new Date('2026-01-01T23:30:00Z'),timeZone:'Europe/Madrid'});
 const a={mood:'calma',branch:0,nuance:0,intensity:2,note:'primero'};
 await Promise.all([s.save('a','2026-01-02',a),s.save('a','2026-01-02',{...a,note:'editado'})]);const saved=await s.today('a','2026-01-02');assert.equal(saved.date,'2026-01-02');assert.equal(saved.note,'editado');assert.equal(saved.revision,2);assert.equal(entities.length,1);
 assert.throws(()=>s.today('b','2026-01-02'),/Owner/);await assert.rejects(s.save('a','2026-01-02',{...a,note:'x'.repeat(281)}));
});
test('wheel text and keyboard selections lead to the same accessible choice',async()=>{
 const dom=new JSDOM('<div id="root"></div>',{pretendToBeVisual:true});const root=dom.window.document.querySelector('#root');const service={today:async()=>null,save:async(_,x)=>x};const view=mountEmotions(root,{emotions:service,ownerId:'a',now:()=>Date.now(),timeZone:'UTC'});await new Promise(r=>setTimeout(r,0));
 root.querySelector('[data-family="1"]').click();assert.match(root.querySelector('[role=status]').textContent,/Alegría/);
 root.querySelector('[data-branch="0"]').click();root.querySelector('[data-nuance="1"]').click();assert.match(root.querySelector('[role=status]').textContent,/Con ilusión/);
 root.querySelector('[data-ring="0"]').dispatchEvent(new dom.window.KeyboardEvent('keydown',{key:'ArrowRight',bubbles:true}));assert.match(root.querySelector('[role=status]').textContent,/Sorpresa/);view.destroy();
});

test('private emotion records survive backup validation and reject another owner',async()=>{
 const {validateBackup}=await import('../src/data/backup.js');const record={schemaVersion:1,ownerId:'a',id:'2026-01-02',revision:1,updatedAt:'2026-01-02T00:00:00.000Z',origin:'local',date:'2026-01-02',mood:'calma',branch:0,nuance:0,intensity:3,note:'hola'};
 const backup={version:1,ownerId:'a',storeVersion:1,entities:[{ownerId:'a',collection:'emotionRecords',id:record.id,value:record}],events:[],queue:[],meta:[]};assert.deepEqual(validateBackup('a',backup),backup);assert.throws(()=>validateBackup('b',backup),/owner/i);assert.throws(()=>validateBackup('a',{...backup,entities:[{...backup.entities[0],value:{...record,note:'x'.repeat(281)}}]}));
});
test('rendered wheel includes selectable nuance sectors and keeps focus on selection',async()=>{
 const dom=new JSDOM('<div id="root"></div>',{pretendToBeVisual:true});const root=dom.window.document.querySelector('#root');const view=mountEmotions(root,{emotions:{today:async()=>null,save:async()=>{}},ownerId:'a',timeZone:'UTC'});await new Promise(r=>setTimeout(r,0));assert.equal(root.querySelectorAll('[data-ring="2"] [data-index]').length,3);const button=root.querySelector('[data-family="2"]');button.focus();button.click();assert.equal(dom.window.document.activeElement,root.querySelector('[data-family="2"]'));view.destroy();
});

test('editing, remounting and switching accounts retains only each account’s entry',async()=>{
 const stores=new Map();const make=owner=>{const rows=stores.get(owner)??[];stores.set(owner,rows);return createEmotionService({ownerId:owner,now:()=>new Date('2026-03-01T10:00:00Z'),timeZone:'UTC',transact:async builder=>{const tx=builder({entities:structuredClone(rows)});const result=tx.changes.map(c=>{const value={...c.record,revision:c.expectedRevision+1};const row=rows.find(x=>x.id===value.id);if(row)row.value=value;else rows.push({collection:c.collection,id:value.id,value});return value;});return tx.result(result);}});};
 const a=make('a'),b=make('b'),dom=new JSDOM('<div id="root"></div>',{pretendToBeVisual:true}),root=dom.window.document.querySelector('#root');let view=mountEmotions(root,{emotions:a,ownerId:'a',now:()=>Date.parse('2026-03-01T10:00:00Z'),timeZone:'UTC'});await new Promise(r=>setTimeout(r,0));root.querySelector('[data-family="1"]').click();root.querySelector('[data-branch="0"]').click();root.querySelector('[data-nuance="0"]').click();root.querySelector('textarea').value='Mi nota';root.querySelector('form').dispatchEvent(new dom.window.Event('submit',{bubbles:true,cancelable:true}));await new Promise(r=>setTimeout(r,0));view.destroy();view=mountEmotions(root,{emotions:b,ownerId:'b',now:()=>Date.parse('2026-03-01T10:00:00Z'),timeZone:'UTC'});await new Promise(r=>setTimeout(r,0));assert.equal(root.querySelector('textarea').value,'');view.destroy();view=mountEmotions(root,{emotions:a,ownerId:'a',now:()=>Date.parse('2026-03-01T10:00:00Z'),timeZone:'UTC'});await new Promise(r=>setTimeout(r,0));assert.equal(root.querySelector('textarea').value,'Mi nota');assert.equal(root.querySelector('[data-family="1"]').getAttribute('aria-pressed'),'true');view.destroy();
});

test('new entries need a branch after switching families and an explicit nuance before saving', async () => {
  const {root, view} = await mountWheel();
  const submit = root.querySelector('[type=submit]');
  assert.equal(submit.disabled, true);
  root.querySelector('[data-family="1"]').click();
  assert.equal(submit.disabled, true);
  assert.equal(root.querySelector('[data-nuance="0"]').disabled, true);
  root.querySelector('[data-nuance="0"]').click();
  assert.equal(submit.disabled, true);
  root.querySelector('[data-branch="0"]').click();
  assert.equal(submit.disabled, true);
  root.querySelector('[data-nuance="0"]').click();
  assert.equal(submit.disabled, false);
  view.destroy();
});

test('stale dated draft cannot overwrite a new local day',async()=>{
 let instant='2026-03-01T22:30:00Z';const entities=[];const transact=async build=>{const tx=build({entities:structuredClone(entities)});const rows=tx.changes.map(c=>{const record={...c.record,revision:c.expectedRevision+1};entities.push({collection:c.collection,id:record.id,value:record});return record;});return tx.result(rows);};
 const service=createEmotionService({ownerId:'a',transact,now:()=>new Date(instant),timeZone:'Europe/Madrid'});const entry={mood:'calma',branch:0,nuance:0,intensity:3,note:'ayer'};await service.today('a','2026-03-01');instant='2026-03-01T23:30:00Z';await assert.rejects(async()=>service.save('a','2026-03-01',entry),/fecha|día/i);assert.equal(entities.length,0);await service.save('a','2026-03-02',{...entry,note:'hoy'});assert.equal(entities[0].id,'2026-03-02');
});
test('wheel changes keep form DOM, note focus and selection intact',async()=>{
 const dom=new JSDOM('<div id="root"></div>',{pretendToBeVisual:true});const root=dom.window.document.querySelector('#root');const view=mountEmotions(root,{emotions:{today:async()=>null,save:async()=>{}},ownerId:'a',timeZone:'UTC'});await new Promise(r=>setTimeout(r,0));const note=root.querySelector('textarea');note.value='abcdefgh';note.focus();note.setSelectionRange(2,5);const wheel=root.querySelector('[data-wheel]');wheel.querySelector('[data-ring="0"]').dispatchEvent(new dom.window.KeyboardEvent('keydown',{key:'ArrowRight',bubbles:true}));assert.equal(root.querySelector('textarea'),note);assert.equal(root.querySelector('[data-wheel]'),wheel);assert.equal(note.value,'abcdefgh');assert.equal(note.selectionStart,2);assert.equal(note.selectionEnd,5);view.destroy();
});

async function mountWheel({record = null, reduced = true, draftState = {}, save = async () => {}} = {}) {
  const dom = new JSDOM('<div id="root"></div>', {pretendToBeVisual: true});
  const win = dom.window, root = win.document.querySelector('#root');
  win.matchMedia = () => ({matches: reduced});
  const view = mountEmotions(root, {
    ownerId: 'a', timeZone: 'UTC', draftState, emotions: {today: async () => record, save},
  });
  await Promise.resolve();
  return {root, win, view};
}

// Coordinates are relative to the upper-right corner of the SVG viewport.
function ringPointer(root, level = 0, index = 0) {
  const wheel = root.querySelector('[data-wheel]');
  wheel.getBoundingClientRect = () => ({top: 0, right: 941, width: 941, height: 1116});
  const hit = wheel.querySelector(`[data-ring="${level}"] [data-index="${index}"] path`);
  assert.ok(hit, 'the selected part of the ring has a touchable path');
  return (type, x, y, id = 1) => {
    const event = new root.ownerDocument.defaultView.MouseEvent(type, {
      bubbles: true, cancelable: true, clientX: x + 941, clientY: y, detail: 1,
    });
    Object.defineProperty(event, 'pointerId', {value: id});
    hit.dispatchEvent(event);
  };
}

test('interrupting snap motion prevents an old frame from changing a text selection', async () => {
  const {root, win, view} = await mountWheel({reduced: false});
  let callback;
  win.requestAnimationFrame = fn => { callback = fn; return 1; };
  win.cancelAnimationFrame = () => {};
  const pointer = ringPointer(root);
  pointer('pointerdown', -100, 10);
  pointer('pointermove', -80, 80);
  pointer('pointerup', -80, 80);
  const stale = callback;
  assert.ok(stale);
  root.querySelector('[data-family="2"]').click();
  stale(win.performance.now() + 500);
  assert.match(root.querySelector('[role=status]').textContent, /Sorpresa/);
  assert.equal(root.querySelector('[data-ring="0"]').getAttribute('aria-valuetext'), 'Sorpresa');
  view.destroy();
});

test('a day rollover keeps the draft and requires loading the new day',async()=>{
 let now=Date.parse('2026-03-01T22:30:00Z');const records=[];const service=createEmotionService({ownerId:'a',now:()=>now,timeZone:'Europe/Madrid',transact:async builder=>{const tx=builder({entities:records});return tx.result(tx.changes.map(c=>{records.push({collection:c.collection,id:c.record.id,value:c.record});return c.record;}));}});
 const dom=new JSDOM('<div id="root"></div>',{pretendToBeVisual:true}),root=dom.window.document.querySelector('#root');const view=mountEmotions(root,{emotions:service,ownerId:'a',now:()=>now,timeZone:'Europe/Madrid'});await new Promise(r=>setTimeout(r,0));root.querySelector('[data-nuance="0"]').click();const note=root.querySelector('textarea');note.value='\nConservo esto';now=Date.parse('2026-03-01T23:30:00Z');root.querySelector('form').dispatchEvent(new dom.window.Event('submit',{bubbles:true,cancelable:true}));await new Promise(r=>setTimeout(r,0));assert.equal(records.length,0);assert.equal(note.value,'\nConservo esto');assert.match(root.querySelector('[role=status]').textContent,/cambiado el día/i);assert.equal(root.querySelector('[data-reload]').hidden,false);view.destroy();
});

test('real repository transaction persists edits and backup after reopening',async()=>{
 const {createAppPersistence}=await import('../src/data/app-persistence.js');
 const fields={entities:['ownerId','collection','id'],events:['ownerId','id'],queue:['ownerId','id'],meta:['ownerId','key']};let stores=Object.fromEntries(Object.keys(fields).map(k=>[k,new Map()]));let queue=Promise.resolve();
 const open=()=>({close(){},runTransaction(mode,work){const run=async()=>{const copy=Object.fromEntries(Object.entries(stores).map(([k,v])=>[k,new Map(structuredClone([...v]))]));const tx={objectStore(name){return {get:key=>Promise.resolve(structuredClone(copy[name].get(JSON.stringify(key)))),getAll:()=>Promise.resolve(structuredClone([...copy[name].values()])),put:value=>{copy[name].set(JSON.stringify(fields[name].map(k=>value[k])),structuredClone(value));return Promise.resolve();},delete:key=>{copy[name].delete(JSON.stringify(key));return Promise.resolve();}};}};const value=await work(tx);if(mode==='readwrite')stores=copy;return value;};const result=queue.then(run);queue=result.catch(()=>{});return result;}});
 const options={open,now:()=>Date.parse('2026-03-01T10:00:00Z'),timeZone:'UTC',legacyStorage:{getItem:()=>null}};let p=await createAppPersistence(options),owner=p.ownerId;const before=p.workouts.currentState();const entry={mood:'calma',branch:0,nuance:0,intensity:2,note:'\nGuardado'};await p.emotions.save(owner,'2026-03-01',entry);await p.emotions.save(owner,'2026-03-01',{...entry,note:'\nEditado'});assert.deepEqual(p.workouts.currentState(),before);const backup=await p.exportBackup();await p.previewRestore(backup);await p.close();p=await createAppPersistence(options);assert.equal(p.ownerId,owner);assert.equal((await p.emotions.today(owner,'2026-03-01')).note,'\nEditado');await p.close();
});
test('draft survives view reconstruction and clears after save',async()=>{
 const dom=new JSDOM('<div id="root"></div>',{pretendToBeVisual:true}),root=dom.window.document.querySelector('#root'),draftState={};const service={today:async()=>null,save:async()=>{}};let view=mountEmotions(root,{emotions:service,ownerId:'a',timeZone:'UTC',draftState});await new Promise(r=>setTimeout(r,0));root.querySelector('[data-nuance="1"]').click();const note=root.querySelector('textarea');note.value='\nBorrador';note.dispatchEvent(new dom.window.Event('input',{bubbles:true}));assert.equal(view.hasUnsavedChanges(),true);view.destroy();view=mountEmotions(root,{emotions:service,ownerId:'a',timeZone:'UTC',draftState});await new Promise(r=>setTimeout(r,0));assert.equal(root.querySelector('textarea').value,'\nBorrador');root.querySelector('form').dispatchEvent(new dom.window.Event('submit',{bubbles:true,cancelable:true}));await new Promise(r=>setTimeout(r,0));assert.equal(view.hasUnsavedChanges(),false);view.destroy();
});

test('app redraw retains the same wheel, note focus and unsaved account draft',async()=>{
 const {mountPersistentApp}=await import('../src/bootstrap.js');const {legacyFixture}=await import('./fixtures/legacy.js');const dom=new JSDOM('<main id="app"></main>',{url:'https://xgym.test'}),root=dom.window.document.querySelector('main');dom.window.scrollTo=()=>{};
 const persistence={ownerId:'account',initialState:legacyFixture(),emotions:{today:async()=>null,save:async()=>{}},save:async()=>{},flush:async()=>{},close:async()=>{}};
 const app=mountPersistentApp(root,{requirePersistence:true,createPersistence:async()=>persistence});await app.ready;root.querySelector('[data-view="emotions"]').click();await new Promise(r=>setTimeout(r,0));root.querySelector('[data-nuance="0"]').click();const textarea=root.querySelector('textarea');textarea.value='\nMi borrador';textarea.dispatchEvent(new dom.window.Event('input',{bubbles:true}));textarea.focus();textarea.setSelectionRange(2,5);const wheel=root.querySelector('[data-wheel]');root.querySelector('[data-view="emotions"]').click();assert.equal(root.querySelector('[data-wheel]'),wheel);assert.equal(root.querySelector('textarea'),textarea);assert.equal(textarea.value,'\nMi borrador');await assert.rejects(app.prepareLock(),/cambios sin guardar/i);root.querySelector('[data-view="settings"]').click();root.querySelector('[data-view="emotions"]').click();await new Promise(r=>setTimeout(r,0));assert.equal(root.querySelector('textarea').value,'\nMi borrador');await app.destroy();dom.window.close();
});

test('a stale draft stays visible after leaving and returning on a later day',async()=>{
 let now=Date.parse('2026-03-01T10:00:00Z');const dom=new JSDOM('<div id="root"></div>',{pretendToBeVisual:true}),root=dom.window.document.querySelector('#root'),draftState={};const service={today:async()=>null,save:async()=>{}};let view=mountEmotions(root,{emotions:service,ownerId:'a',now:()=>now,timeZone:'UTC',draftState});await new Promise(r=>setTimeout(r,0));root.querySelector('[data-nuance="0"]').click();const note=root.querySelector('textarea');note.value='ayer';note.dispatchEvent(new dom.window.Event('input',{bubbles:true}));view.destroy();now=Date.parse('2026-03-02T10:00:00Z');view=mountEmotions(root,{emotions:service,ownerId:'a',now:()=>now,timeZone:'UTC',draftState});await new Promise(r=>setTimeout(r,0));assert.equal(root.querySelector('textarea').value,'ayer');assert.equal(root.querySelector('[data-reload]').hidden,false);assert.equal(root.querySelector('form [type=submit]').disabled,true);view.destroy();
});
test('pointer cancellation snaps to the previous selection without scheduling inertia', async () => {
  const {root, win, view} = await mountWheel({reduced: false});
  let frames = 0;
  win.requestAnimationFrame = () => ++frames;
  const pointer = ringPointer(root);
  const active = root.querySelector('[data-ring="0"] [data-index="0"] text');
  const start = active.getAttribute('transform');
  pointer('pointerdown', -100, 10);
  pointer('pointermove', -80, 80);
  assert.notEqual(active.getAttribute('transform'), start);
  pointer('pointercancel', -80, 80);
  assert.equal(active.getAttribute('transform'), start);
  assert.equal(frames, 0);
  assert.equal(view.hasUnsavedChanges(), false);
  view.destroy();
});

test('save completion keeps the submit control focused',async()=>{
 const dom=new JSDOM('<div id="root"></div>',{pretendToBeVisual:true}),root=dom.window.document.querySelector('#root');let finish;const saving=new Promise(resolve=>{finish=resolve;});const view=mountEmotions(root,{emotions:{today:async()=>null,save:()=>saving},ownerId:'a',timeZone:'UTC'});await new Promise(r=>setTimeout(r,0));root.querySelector('[data-nuance="0"]').click();const button=root.querySelector('form [type=submit]');button.focus();root.querySelector('form').dispatchEvent(new dom.window.Event('submit',{bubbles:true,cancelable:true}));finish();await new Promise(r=>setTimeout(r,0));assert.equal(dom.window.document.activeElement,button);view.destroy();
});

test('many small drag moves invalidate an existing choice before reaching another family', async () => {
  const {root, view} = await mountWheel({record: {mood:'calma', branch:1, nuance:2, intensity:2, note:''}});
  const pointer = ringPointer(root);
  const emit = (type, degrees) => {
    const angle = degrees * Math.PI / 180;
    pointer(type, 100 * Math.cos(angle), 100 * Math.sin(angle));
  };
  emit('pointerdown', 140);
  for (let i = 1; i <= 80; i++) emit('pointermove', 140 - i * .5);
  assert.equal(root.querySelector('form [type=submit]').disabled, true);
  emit('pointerup', 100);
  assert.equal(root.querySelector('[data-family="1"]').getAttribute('aria-pressed'), 'true');
  assert.equal(root.querySelector('form [type=submit]').disabled, true);
  view.destroy();
});

test('lost pointer capture ends the drag and allows the next gesture', async () => {
  const {root, view} = await mountWheel();
  const emit = ringPointer(root);
  emit('pointerdown', -100, 10);
  emit('pointermove', -80, 80);
  emit('lostpointercapture', -80, 80);
  assert.equal(root.querySelector('[data-family="0"]').getAttribute('aria-pressed'), 'true');
  emit('pointerdown', -100, 10, 2);
  emit('pointermove', -80, 80, 2);
  emit('pointerup', -80, 80, 2);
  assert.equal(root.querySelector('[data-family="1"]').getAttribute('aria-pressed'), 'true');
  view.destroy();
});

test('same-view app redraw ends an active wheel gesture before detaching',async()=>{
 const {mountPersistentApp}=await import('../src/bootstrap.js');const {legacyFixture}=await import('./fixtures/legacy.js');const dom=new JSDOM('<main id="app"></main>',{url:'https://xgym.test',pretendToBeVisual:true}),win=dom.window,root=win.document.querySelector('main');win.scrollTo=()=>{};win.matchMedia=()=>({matches:true});const persistence={ownerId:'account',initialState:legacyFixture(),emotions:{today:async()=>null,save:async()=>{}},save:async()=>{},flush:async()=>{},close:async()=>{}};const app=mountPersistentApp(root,{requirePersistence:true,createPersistence:async()=>persistence});await app.ready;root.querySelector('[data-view="emotions"]').click();await new Promise(r=>setTimeout(r,0));
  const emit = ringPointer(root);
  const active = root.querySelector('[data-ring="0"] [data-index="0"] text');
  emit('pointerdown', -100, 10);
  emit('pointermove', -80, 80);
  root.querySelector('[data-view="emotions"]').click();
  const transform = active.getAttribute('transform');
  emit('pointermove', -10, 100);
  assert.equal(active.getAttribute('transform'), transform);
  emit('pointerdown', -100, 10, 2);
  emit('pointermove', -80, 80, 2);
  assert.notEqual(active.getAttribute('transform'), transform);
  emit('pointercancel', -80, 80, 2);
  await app.destroy();dom.window.close();
});

test('clean mounted emotions reload today on rollover before a new choice is saved',async()=>{
 const {JSDOM}=await import('jsdom'),{mountEmotions}=await import('../src/views/emotions.js');
 const dom=new JSDOM('<div></div>',{pretendToBeVisual:true}),root=dom.window.document.querySelector('div');let now=Date.parse('2026-03-01T22:30:00Z');const reads=[],saves=[];
 const view=mountEmotions(root,{ownerId:'a',now:()=>now,timeZone:'Europe/Madrid',emotions:{today:async(_o,day)=>{reads.push(day);return day==='2026-03-02'?{mood:'calma',branch:0,nuance:0,intensity:2,note:'hoy'}:null;},save:async(_o,day,payload)=>saves.push({day,payload})}});
 await new Promise(r=>setTimeout(r,0));now=Date.parse('2026-03-01T23:30:00Z');view.tick();await new Promise(r=>setTimeout(r,0));assert.deepEqual(reads,['2026-03-01','2026-03-02']);assert.equal(root.querySelector('textarea').value,'hoy');root.querySelector('[data-nuance="1"]').click();root.querySelector('form').dispatchEvent(new dom.window.Event('submit',{bubbles:true,cancelable:true}));await new Promise(r=>setTimeout(r,0));assert.equal(saves[0].day,'2026-03-02');assert.equal(saves[0].payload.note,'hoy');view.destroy();dom.window.close();
});

test('a keyboard choice after midnight loads today instead of creating an expired draft', async () => {
  let now = Date.parse('2026-03-01T23:59:59Z');
  const reads = [];
  const dom = new JSDOM('<div id="root"></div>', {pretendToBeVisual: true});
  const root = dom.window.document.querySelector('#root');
  const view = mountEmotions(root, {
    ownerId: 'a', now: () => now, timeZone: 'UTC',
    emotions: {today: async (_owner, date) => { reads.push(date); return null; }, save: async () => {}},
  });
  await new Promise(resolve => setTimeout(resolve, 0));
  now += 2000;
  const family = root.querySelector('[data-ring="0"]');
  family.dispatchEvent(new dom.window.KeyboardEvent('keydown', {key: 'ArrowRight', bubbles: true}));
  await new Promise(resolve => setTimeout(resolve, 0));
  view.tick();
  assert.deepEqual(reads, ['2026-03-01', '2026-03-02']);
  assert.equal(root.querySelector('[data-date]').textContent, 'HOY · 2026-03-02');
  assert.equal(root.querySelector('[data-reload]').hidden, true);
  assert.equal(view.hasUnsavedChanges(), false);
  view.destroy(); dom.window.close();
});

test('expired dirty draft announces rollover only once across ticks',async()=>{
 const {JSDOM}=await import('jsdom'),{mountEmotions}=await import('../src/views/emotions.js');const dom=new JSDOM('<div></div>',{pretendToBeVisual:true}),root=dom.window.document.querySelector('div');let now=Date.parse('2026-03-01T22:30:00Z');const reads=[];const view=mountEmotions(root,{ownerId:'a',now:()=>now,timeZone:'Europe/Madrid',emotions:{today:async(_o,day)=>{reads.push(day);return null;}}});await new Promise(r=>setTimeout(r,0));root.querySelector('[data-nuance="0"]').click();const status=root.querySelector('[role=status]');let changes=0;const observer=new dom.window.MutationObserver(records=>{changes+=records.length;});observer.observe(status,{childList:true,characterData:true,subtree:true});now=Date.parse('2026-03-01T23:30:00Z');view.tick();view.tick();view.tick();await Promise.resolve();assert.equal(changes,1);assert.equal(root.querySelector('[data-reload]').hidden,false);root.querySelector('[data-reload]').click();await new Promise(r=>setTimeout(r,0));assert.deepEqual(reads,['2026-03-01','2026-03-02']);observer.disconnect();view.destroy();dom.window.close();
});

test('intensity is adjustable from one to five and saves the selected value', async () => {
 const {JSDOM}=await import('jsdom'),{mountEmotions}=await import('../src/views/emotions.js');
 const dom=new JSDOM('<div></div>',{pretendToBeVisual:true}),root=dom.window.document.querySelector('div');let saved;
 const view=mountEmotions(root,{ownerId:'a',timeZone:'UTC',emotions:{today:async()=>null,save:async(_owner,_day,value)=>{saved=value;}}});
 await new Promise(r=>setTimeout(r,0));const intensity=root.querySelector('[name=intensity]');
 assert.equal(intensity.type,'range');assert.equal(intensity.min,'1');assert.equal(intensity.max,'5');
 intensity.value='5';intensity.dispatchEvent(new dom.window.Event('input',{bubbles:true}));root.querySelector('[data-nuance="0"]').click();
 root.querySelector('form').dispatchEvent(new dom.window.Event('submit',{bubbles:true,cancelable:true}));await new Promise(r=>setTimeout(r,0));assert.equal(saved.intensity,5);view.destroy();dom.window.close();
});

test('seven day history is owner scoped and excludes deleted and out-of-range records', async () => {
 const entry=(date,ownerId,extra={})=>({collection:'emotionRecords',id:date,value:{ownerId,date,mood:'calma',branch:0,nuance:0,intensity:3,note:'',...extra}});
 const entities=[entry('2026-03-01','a'),entry('2026-03-07','a'),entry('2026-02-28','a'),entry('2026-03-06','b'),entry('2026-03-05','a',{deletedAt:'2026-03-06'})];
 const service=createEmotionService({ownerId:'a',transact:async build=>{const tx=build({entities});return tx.result([]);},timeZone:'UTC'});
 assert.throws(()=>service.recent('b','2026-03-07'),/Owner/);
 assert.deepEqual((await service.recent('a','2026-03-07')).map(item=>item.date),['2026-03-01','2026-03-07']);
});

test('history displays seven dates and refreshes the saved emotion', async () => {
 const dom=new JSDOM('<div></div>',{pretendToBeVisual:true}),root=dom.window.document.querySelector('div');let records=[];
 const service={today:async()=>null,recent:async()=>records,save:async(_owner,day,entry)=>{records=[{date:day,...entry}];}};
 const view=mountEmotions(root,{ownerId:'a',now:()=>Date.parse('2026-03-07T10:00:00Z'),timeZone:'UTC',emotions:service});await new Promise(r=>setTimeout(r,0));
 assert.equal(root.querySelectorAll('.emotion-week li').length,7);assert.equal(root.querySelectorAll('.emotion-mark.empty').length,7);
 root.querySelector('[data-nuance="0"]').click();root.querySelector('form').dispatchEvent(new dom.window.Event('submit',{bubbles:true,cancelable:true}));await new Promise(r=>setTimeout(r,0));
 assert.equal(root.querySelectorAll('.emotion-mark.empty').length,6);assert.match(root.querySelector('.emotion-history').textContent,/Con menos tensión/);view.destroy();dom.window.close();
});

test('only the save button is disabled until a nuance is chosen', async () => {
 const dom=new JSDOM('<div></div>',{pretendToBeVisual:true}),root=dom.window.document.querySelector('div');
 const view=mountEmotions(root,{ownerId:'a',timeZone:'UTC',emotions:{today:async()=>null,save:async()=>{}}});await new Promise(r=>setTimeout(r,0));
 assert.equal(root.querySelector('[data-step="-1"]').disabled,false);assert.equal(root.querySelector('[type=submit]').disabled,true);
 root.querySelector('[data-nuance="0"]').click();assert.equal(root.querySelector('[type=submit]').disabled,false);view.destroy();dom.window.close();
});

test('a slow initial history read cannot replace the history refreshed after saving', async () => {
 const dom=new JSDOM('<div></div>',{pretendToBeVisual:true}),root=dom.window.document.querySelector('div');let resolveInitial,reads=0,records=[];
 const service={today:async()=>null,recent:()=>++reads===1?new Promise(resolve=>{resolveInitial=resolve;}):Promise.resolve(records),save:async(_owner,day,entry)=>{records=[{date:day,...entry}];}};
 const view=mountEmotions(root,{ownerId:'a',now:()=>Date.parse('2026-03-07T10:00:00Z'),timeZone:'UTC',emotions:service});await new Promise(r=>setTimeout(r,0));
 root.querySelector('[data-nuance="0"]').click();root.querySelector('form').dispatchEvent(new dom.window.Event('submit',{bubbles:true,cancelable:true}));await new Promise(r=>setTimeout(r,0));resolveInitial([]);await new Promise(r=>setTimeout(r,0));
 assert.equal(root.querySelectorAll('.emotion-mark.empty').length,6);view.destroy();dom.window.close();
});

test('clicks on form controls do not select a family from the surrounding scene', async () => {
 const dom=new JSDOM('<div></div>',{pretendToBeVisual:true}),root=dom.window.document.querySelector('div');
 const view=mountEmotions(root,{ownerId:'a',timeZone:'UTC',emotions:{today:async()=>null,save:async()=>{}}});await new Promise(r=>setTimeout(r,0));
 const errors=[];dom.window.addEventListener('error',event=>{errors.push(event.error);event.preventDefault();});
 const before=root.querySelector('[data-title]').textContent;
 root.querySelector('.emotion-options summary').click();root.querySelector('[name=intensity]').click();
 assert.deepEqual(errors,[]);assert.equal(root.querySelector('[data-title]').textContent,before);assert.equal(root.querySelector('[data-family="0"]').getAttribute('aria-pressed'),'true');view.destroy();dom.window.close();
});

test('a stale outer ring tap is ignored while the family ring is settling', async () => {
  const {root, win, view} = await mountWheel({reduced: false});
  let frame;
  win.requestAnimationFrame = fn => { frame = fn; return 1; };
  const emit = ringPointer(root), stale = ringPointer(root, 2, 0);
  emit('pointerdown', -100, 10);
  emit('pointermove', -80, 80);
  emit('pointerup', -80, 80);
  assert.ok(frame);
  for (const type of ['pointerdown', 'pointerup', 'click']) stale(type, -80, 80, 2);
  assert.equal(root.querySelector('[type=submit]').disabled, true);
  assert.equal(root.querySelector('[data-ring="2"]').getAttribute('aria-disabled'), 'true');
  frame(win.performance.now() + 500);
  assert.equal(root.querySelector('[type=submit]').disabled, true);
  view.destroy();
});

test('intensity label identifies the range control', async () => {
 const dom=new JSDOM('<div></div>',{pretendToBeVisual:true}),root=dom.window.document.querySelector('div');
 const view=mountEmotions(root,{ownerId:'a',timeZone:'UTC',emotions:{today:async()=>null,save:async()=>{}}});await new Promise(r=>setTimeout(r,0));
 assert.equal(root.querySelector('.emotion-intensity').control,root.querySelector('[name=intensity]'));view.destroy();dom.window.close();
});

test('three keyboard sliders wrap, activate progressively and preserve their own positions', async () => {
  const {root, win, view} = await mountWheel();
  const rings = [...root.querySelectorAll('[data-wheel] [role=slider]')];
  assert.equal(rings.length, 3);
  const [family, branch, nuance] = rings;
  const key = (ring, key) => ring.dispatchEvent(new win.KeyboardEvent('keydown', {key, bubbles: true}));
  const value = ring => ring.getAttribute('aria-valuetext');
  assert.equal(value(family), 'Calma');
  assert.equal(value(branch), 'Alivio');
  assert.match(value(nuance), /Con espacio.*sin elegir/);
  key(nuance, 'End');
  assert.equal(value(nuance), 'A salvo');
  key(branch, 'ArrowUp');
  assert.equal(value(branch), 'Tranquilidad');
  assert.match(value(nuance), /En silencio.*sin elegir/);
  assert.equal(root.querySelector('[type=submit]').disabled, true);
  key(family, 'ArrowLeft');
  assert.equal(value(family), 'Mezcla');
  assert.match(value(branch), /Ambivalencia.*sin elegir/);
  assert.equal(nuance.getAttribute('tabindex'), '-1');
  key(nuance, 'Enter');
  assert.equal(root.querySelector('[type=submit]').disabled, true);
  key(branch, 'Enter');
  assert.equal(nuance.getAttribute('tabindex'), '0');
  assert.match(value(nuance), /Con cambios de ánimo.*sin elegir/);
  key(nuance, ' ');
  assert.equal(root.querySelector('[data-result]').textContent, 'Mezcla · Ambivalencia · Con cambios de ánimo');
  assert.equal(root.querySelector('[type=submit]').disabled, false);
  key(family, 'ArrowDown');
  assert.equal(value(family), 'Calma');
  key(branch, 'End');
  key(nuance, 'Home');
  assert.equal(value(nuance), 'En compañía');
  view.destroy();
});

test('the template scene is the mounted wheel and owns the only intensity control', async () => {
  const {root, view} = await mountWheel();
  const form = root.querySelector('[data-emotion-form]');
  assert.ok(form.querySelector(':scope > .emotion-scene'));
  assert.equal(form.querySelectorAll('[data-wheel]').length, 1);
  assert.equal(form.querySelectorAll('[name="intensity"]').length, 1);
  assert.equal(form.querySelectorAll('[data-ring]').length, 3);
  assert.equal(form.querySelector('[data-title]').classList.contains('emotion-hidden'), true);
  view.destroy();
});

test('the 81 selectable paths save the original mood ID, branch and nuance', async () => {
  const saved = [];
  const {root, win, view} = await mountWheel({save: async (_owner, _day, entry) => saved.push(entry)});
  const form = root.querySelector('form');
  for (const [familyIndex, family] of families.entries()) {
    root.querySelector(`[data-family="${familyIndex}"]`).click();
    for (const [branchIndex, branch] of family.branches.entries()) {
      root.querySelector(`[data-branch="${branchIndex}"]`).click();
      for (let nuance = 0; nuance < 3; nuance++) {
        const name = branch[nuance + 1];
        const sector = root.querySelector(`[data-ring="2"] [data-index="${nuance}"]`);
        assert.ok(sector, name);
        sector.dispatchEvent(new win.MouseEvent('click', {bubbles: true, detail: 0}));
        assert.equal(root.querySelector('[data-ring="2"]').getAttribute('aria-valuetext'), name);
        assert.equal(root.querySelector('[data-result]').textContent, [family.title, branch[0], name].join(' · '));
        form.dispatchEvent(new win.Event('submit', {bubbles:true, cancelable:true}));
        await Promise.resolve();
        assert.deepEqual(saved.at(-1), {mood: family.id, branch: branchIndex, nuance, intensity: 3, note: ''});
      }
    }
  }
  assert.equal(saved.length, 81);
  view.destroy();
});

test('a partial choice survives re-entry, and reset keeps the note and restores intensity', async () => {
  const draftState = {};
  const initial = await mountWheel({draftState});
  initial.root.querySelector('[data-family="2"]').click();
  initial.root.querySelector('textarea').value = 'Un rato para mí';
  const range = initial.root.querySelector('input[name=intensity]');
  range.value = '5';
  range.dispatchEvent(new initial.win.Event('input', {bubbles: true}));
  assert.equal(range.getAttribute('aria-valuetext'), '5 de 5');
  initial.view.destroy();
  const {root, win, view} = await mountWheel({draftState});
  assert.equal(root.querySelector('[data-title]').textContent, 'Sorpresa');
  assert.equal(root.querySelector('[data-ring="2"]').getAttribute('aria-disabled'), 'true');
  assert.equal(root.querySelector('[data-branch][aria-pressed=true]'), null);
  root.querySelector('[data-branch="1"]').click();
  root.querySelector('[data-nuance="0"]').click();
  assert.equal(root.querySelector('[data-result]').textContent, 'Sorpresa · Desconcierto · Sin saber qué pensar');
  root.querySelector('[data-reset-wheel]').click();
  assert.equal(root.querySelector('textarea').value, 'Un rato para mí');
  assert.equal(root.querySelector('[name=intensity]').value, '3');
  assert.equal(root.querySelector('[data-title]').textContent, 'Calma');
  assert.equal(root.querySelector('[data-branch="1"]').getAttribute('aria-pressed'), 'true');
  assert.equal(root.querySelector('[type=submit]').disabled, true);
  assert.equal(win.document.activeElement, root.querySelector('[data-ring="0"]'));
  view.destroy();
});

test('offline update blocks real emotion drafts and pending profile writes',async()=>{
 const {mountPersistentApp}=await import('../src/bootstrap.js');const {legacyFixture}=await import('./fixtures/legacy.js');const dom=new JSDOM('<main id="app"></main>',{url:'https://xgym.test'}),root=dom.window.document.querySelector('main');dom.window.scrollTo=()=>{};
 let activated=0,hold=false,release;const initial=legacyFixture();for(const day of initial.week){day.startedAt=null;day.timerStarted=false;day.restTimer=null;}const persistence={originals:[],ownerId:'account',initialState:initial,emotions:{today:async()=>null,save:async()=>{}},save:()=>hold?new Promise(r=>{release=r;}):Promise.resolve(),flush:async()=>{},close:async()=>{}};
 const offline={subscribe:()=>()=>{},hasUpdate:()=>true,getOfflineStatus:()=>({ready:true}),activateUpdate:async()=>{activated++;}};
 const app=mountPersistentApp(root,{requirePersistence:true,createPersistence:async()=>persistence,offline,timeZone:'UTC'});await app.ready;await new Promise(r=>setTimeout(r,0));
 root.querySelector('[data-shell-action="activate-update"]').click();await new Promise(r=>setTimeout(r,0));assert.equal(activated,1);activated=0;
 hold=true;root.querySelector('[data-view="profile"]').click();root.querySelector('#profile-form').dispatchEvent(new dom.window.Event('submit',{bubbles:true,cancelable:true}));root.querySelector('[data-shell-action="activate-update"]').click();await new Promise(r=>setTimeout(r,0));assert.equal(activated,0);
 release();await new Promise(r=>setTimeout(r,0));root.querySelector('[data-view="emotions"]').click();await new Promise(r=>setTimeout(r,0));const note=root.querySelector('textarea');note.value='borrador';note.dispatchEvent(new dom.window.Event('input',{bubbles:true}));root.querySelector('[data-shell-action="activate-update"]').click();await new Promise(r=>setTimeout(r,0));assert.equal(activated,0);await app.destroy();dom.window.close();
});
