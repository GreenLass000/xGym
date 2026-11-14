import {createAppPersistence} from '../src/data/app-persistence.js';
import {openDatabase} from '../src/data/database.js';
import {createRepository} from '../src/data/repository.js';
import {mountApp} from '../src/app.js';
import {legacyFixture} from './fixtures/legacy.js';
const check=(ok,m)=>{if(!ok)throw new Error(m);};
const equal=(a,b,m)=>check(JSON.stringify(a)===JSON.stringify(b),m+': '+JSON.stringify(a));
const wait=async(fn,m)=>{for(let i=0;i<300;i++){if(await fn())return;await new Promise(r=>setTimeout(r,10));}throw new Error(m);};
export async function workoutStorageScenarios(){
 const fix1Passed=await workoutFix1StorageScenarios();
 const name='workout-'+crypto.randomUUID(),legacyStorage={getItem:key=>key==='xgym-prototype-v1'?JSON.stringify(legacyFixture()):null};
 let now=100000;
 let db=await openDatabase({name}),p=await createAppPersistence({db,legacyStorage,now:()=>now}),repo=createRepository(db),mounted;
 const owner=p.ownerId;const root=document.createElement('div');document.body.append(root);
 const q=s=>root.querySelector(s),click=s=>{check(q(s),'Missing '+s);q(s).click();},saved=()=>q('[data-save-status]')?.dataset.saveStatus==='confirmed';
 const change=async(s,value)=>{q(s).value=value;q(s).dispatchEvent(new Event('change',{bubbles:true}));await wait(saved,'input commit');};
 try{
  check(p.workouts,'Task7 must expose workouts on the shared persistence writer');
  mounted=mountApp(root,{persistence:p,now:()=>now});await wait(saved,'initial save');
  click('.sidebar [data-view="session"]');const sid=p.workouts.currentState().week[2]._sessionId;
  const original=await p.workouts.load(sid),ids=original.sets.slice(0,3).map(s=>s.id),future=original.sets.map(s=>s.planned);
  for(let i=0;i<3;i++){
   await change(`[data-field="kg"][data-exercise="0"][data-set="${i}"]`,String(i===0?0:20+i));
   await change(`[data-field="reps"][data-exercise="0"][data-set="${i}"]`,String(8+i));
   click(`[data-action="set-done"][data-exercise="0"][data-set="${i}"]`);await wait(()=>q('dialog [data-rest-remaining]')&&saved(),'rest modal after committed set');
   if(i===0){
    check(q('dialog').contains(document.activeElement),'rest focus inside dialog');
    const rest=(await p.workouts.load(sid)).session.restTimer;now+=10000;
    click('[data-action="rest-pause"]');await wait(saved,'pause save');
    click('[data-action="rest-adjust"][data-seconds="30"]');await wait(saved,'adjust save');
    const paused=(await p.workouts.load(sid)).session.restTimer;equal(paused.paused,true,'pause persisted');check(paused.remainingSeconds===rest.durationSeconds+20,'adjusted paused time');
    click('[data-action="close"]');click('[data-action="rest-open"]');check(q('dialog [data-rest-remaining]'),'reopen rest');
   }
   click('[data-action="close"]');
  }
  await change('[data-field="reps"][data-exercise="0"][data-set="0"]','11');
  click('[data-action="timer"]');await wait(saved,'session pause commit');click('[data-action="timer"]');await wait(saved,'session resume commit');
  click('.sidebar [data-view="profile"]');q('[name="name"]').value='Workout preference one';q('#profile-form').dispatchEvent(new Event('submit',{bubbles:true,cancelable:true}));await wait(saved,'first own preference save');
  q('[name="name"]').value='Workout preference two';q('#profile-form').dispatchEvent(new Event('submit',{bubbles:true,cancelable:true}));await wait(saved,'second own preference save');
  equal(p.workouts.currentState().profile.name,'Workout preference two','fresh own successive UI saves accepted');click('.sidebar [data-view="session"]');
  click('[data-action="workout-view"][data-mode="focus"]');await wait(saved,'view saved');click('[data-action="exercise-next"]');await wait(saved,'next exercise');click('[data-action="exercise-prev"]');await wait(saved,'previous exercise');
  click('[data-action="detail"]');check(q('dialog').textContent.includes('Vídeo pendiente'),'missing video warning does not block registration');click('[data-action="close"]');
  const canonical=await p.workouts.load(sid);equal(canonical.sets.slice(0,3).map(s=>s.id),ids,'stable set IDs');equal(canonical.sets.slice(0,3).map(s=>s.actual),[{reps:11,kg:0},{reps:9,kg:21},{reps:10,kg:22}],'canonical actuals');equal(canonical.sets.map(s=>s.planned),future,'plans unchanged');
  mounted.destroy();mounted=null;p.close();db=await openDatabase({name});p=await createAppPersistence({db,legacyStorage,now:()=>now});repo=createRepository(db);
  now+=3600000;mounted=mountApp(root,{persistence:p,now:()=>now});await wait(saved,'reopen save');click('.sidebar [data-view="session"]');
  equal(q('[data-field="kg"]').value,'0','zero after reopen');check(q('.exercise-list').children.length===1,'focus mode survives reopen');
  click('[data-action="rest-open"]');check(q('[data-rest-remaining]'),'rest survives reopen');click('[data-action="close"]');
  click('[data-action="finish"]');q('[name="note"]').value='Recoverable note';q('#finish-form').dispatchEvent(new Event('submit',{bubbles:true,cancelable:true}));await wait(()=>saved()&&!q('#finish-form'),'finish commit');
  const events=(await repo.list(owner,'changeEvents')).length;await p.workouts.finishSession(owner,sid,{},'repeat-finish');equal((await repo.list(owner,'changeEvents')).length,events,'finish retry no events');
  check((await repo.list(owner,'changeEvents')).some(e=>e.recordId===ids[0]&&e.previousVersion?.actual?.reps===8),'correction retains previous actual');
  equal(p.workouts.currentState().history.filter(d=>d._sessionId===sid).length,1,'history unique');equal((await p.workouts.load(sid)).sets.slice(0,3).map(s=>s.actual),[{reps:11,kg:0},{reps:9,kg:21},{reps:10,kg:22}],'actuals after close/reopen/finish');
  // T07 explicitly edits history by its opaque ID, not the active selection.
  click('[data-action="close"]');click('.sidebar [data-view="progress"]');click('[data-action="history"]');click('[data-action="history-edit"]');await wait(()=>q('[data-history-form]')&&saved(),'historical editor');
  equal(q('[data-history-form]').dataset.sessionId,sid,'historical destination identity');
  q('[data-history-field="kg"]').value='5';q('[name="history-note"]').value='Historical correction';q('[data-history-form]').dispatchEvent(new Event('submit',{bubbles:true,cancelable:true}));
  await wait(()=>saved()&&q('[data-action="history-restore"]'),'history correction commit');equal((await p.workouts.load(sid)).sets[0].actual,{reps:11,kg:5},'explicit history correction');
  click('[data-action="history-restore"]');await wait(()=>saved()&&q('[data-history-field="kg"]')?.value==='0','history version restored');
  equal((await p.workouts.load(sid)).sets[0].actual,{reps:11,kg:0},'recover historical zero');
  // Concurrent library/plan/UI writes share one baseline and stale UI is rejected.
  const oldState=p.workouts.currentState();await p.workouts.reviseSession(owner,sid,{note:'Later note'},(await p.workouts.load(sid)).session.revision);
  let rejected=false;try{await p.save(oldState);}catch{rejected=true;}check(rejected,'old pre-workout UI snapshot rejected');
  const fresh=p.workouts.currentState();fresh.profile.name='Fresh one';await p.save(fresh);const second=p.workouts.currentState();second.profile.name='Fresh two';await p.save(second);equal(p.workouts.currentState().profile.name,'Fresh two','fresh own saves after rejecting stale state');
  return [...fix1Passed,'workouts real IndexedDB + mountApp: three canonical series / zero / correction / rest pause+adjust+reopen / views / missing video / connection close+reopen / idempotent finish / previous event / stale UI'];
 }finally{mounted?.destroy();root.remove();p.close();await new Promise((resolve,reject)=>{const r=indexedDB.deleteDatabase(name);r.onsuccess=resolve;r.onerror=()=>reject(r.error);});}
}

export async function workoutFix1StorageScenarios(){
 const name='workout-fix1-'+crypto.randomUUID();let now=100000,tick=()=>{},mounted;
 const legacyStorage={getItem:key=>key==='xgym-prototype-v1'?JSON.stringify(legacyFixture()):null};
 let db=await openDatabase({name}),p=await createAppPersistence({db,legacyStorage,now:()=>now}),repo=createRepository(db);const owner=p.ownerId;
 const root=document.createElement('div');document.body.append(root);
 const q=s=>root.querySelector(s),click=s=>{check(q(s),'Missing '+s);q(s).click();},saved=()=>q('[data-save-status]')?.dataset.saveStatus==='confirmed';
 const mount=()=>mountApp(root,{persistence:p,now:()=>now,timers:{setInterval:fn=>{tick=fn;return 1;},clearInterval:()=>{},setTimeout:window.setTimeout.bind(window),clearTimeout:window.clearTimeout.bind(window)}});
 const change=async(field,index,value)=>{const input=q(`[data-field="${field}"][data-exercise="0"][data-set="${index}"]`);input.value=value;input.dispatchEvent(new Event('change',{bubbles:true}));await wait(saved,'fix1 input save');};
 try{
  // Explicit known-dose test fixture. Seed before mounting, then open a fresh
  // production writer so no second writer shares the UI's displayed baseline.
  await p.save(p.initialState);const sid=p.workouts.currentState().week[2]._sessionId,initial=await p.workouts.load(sid);p.close();db=await openDatabase({name});repo=createRepository(db);
  const first=await repo.get(owner,'workoutSets',initial.sets[0].id);await repo.save(owner,'workoutSets',{...first,planned:{reps:8,kg:30}},{operationId:'fixture-known-dose',expectedRevision:first.revision});db.close();
  db=await openDatabase({name});p=await createAppPersistence({db,legacyStorage,now:()=>now});repo=createRepository(db);mounted=mount();await wait(saved,'fix1 initial mount');click('.sidebar [data-view="session"]');
  await change('reps',0,'');await change('kg',0,'');equal((await p.workouts.load(sid)).sets[0].draft,{reps:null,kg:null},'I1 canonical draft retains both cleared measurements');
  click('[data-action="workout-view"][data-mode="focus"]');await wait(saved,'fix1 focus save');click('[data-action="workout-view"][data-mode="list"]');await wait(saved,'fix1 list save');
  mounted.destroy();mounted=null;p.close();db=await openDatabase({name});p=await createAppPersistence({db,legacyStorage,now:()=>now});repo=createRepository(db);mounted=mount();await wait(saved,'fix1 reopen');click('.sidebar [data-view="session"]');
  equal(q('[data-field="reps"]').value,'','I1 blank reps after reload');equal(q('[data-field="kg"]').value,'','I1 blank load after reload');click('[data-action="set-done"]');await wait(()=>saved()&&q('dialog'),'fix1 complete unknowns');
  const before=await p.workouts.load(sid);equal(before.sets[0].actual,{reps:null,kg:null},'I1 no prescribed value invented as actual');const eventsBefore=(await repo.list(owner,'changeEvents')).length;
  now=120000;tick();now=130000;tick();equal(q('[data-rest-remaining]').textContent,'01:30','I2 forward elapsed shown');equal((await repo.list(owner,'changeEvents')).length,eventsBefore,'I2 no periodic writes');
  now=120000;tick();equal(q('[data-rest-remaining]').textContent,'01:30','I2 rollback does not add time');await wait(async()=>saved()&&(await p.workouts.load(sid)).session.restTimer.needsReview,'I2 discontinuity persisted');
  const reviewed=await p.workouts.load(sid);check(reviewed.session.restTimer.paused,'I2 review is paused');equal(reviewed.sets,before.sets,'I2 clock cannot alter sets');const eventsAfter=(await repo.list(owner,'changeEvents')).length;equal(eventsAfter,eventsBefore+1,'I2 one session event for discontinuity');tick();tick();await wait(saved,'I2 repeated ticks');equal((await repo.list(owner,'changeEvents')).length,eventsAfter,'I2 no duplicate discontinuity commits');
  click('[data-action="close"]');tick();check(q('[data-action="rest-open"]').textContent.includes('Revisar'),'I2 closed modal still warns');click('[data-action="rest-open"]');check(q('[data-action="rest-resume"]'),'I2 reopen presents resume and review');
  mounted.destroy();mounted=null;p.close();db=await openDatabase({name});p=await createAppPersistence({db,legacyStorage,now:()=>now});repo=createRepository(db);mounted=mount();await wait(saved,'I2 durable reopen');click('.sidebar [data-view="session"]');click('[data-action="rest-open"]');equal(q('[data-rest-remaining]').textContent,'01:30','I2 reviewed duration survived reopen');check(q('[data-rest-state]').textContent.includes('reloj'),'I2 review warning survived reopen');click('[data-action="close"]');
  await change('reps',1,'');await change('kg',1,'0');click('[data-action="set-done"][data-exercise="0"][data-set="1"]');await wait(()=>saved()&&q('dialog'),'I1 explicit zero commit');equal((await p.workouts.load(sid)).sets[1].actual,{reps:null,kg:0},'I1 zero remains distinct from missing');
  return ['fix1 I1 real IndexedDB cleared known prescription/draft null/zero/views/reopen/actual; I2 forward+rollback observation/one durable review/no periodic writes/closed-modal signal/reopen'];
 }finally{mounted?.destroy();root.remove();p.close();await new Promise((resolve,reject)=>{const r=indexedDB.deleteDatabase(name);r.onsuccess=resolve;r.onerror=()=>reject(r.error);});}
}
