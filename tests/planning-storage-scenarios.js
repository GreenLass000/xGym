import {emptyDay,addDays,plannedExercise} from '../src/planning/planner.js';
import {profile as planningProfile,exercises as planningExercises} from './fixtures/planning.js';
import {mountApp} from '../src/app.js';
import {createAppPersistence} from '../src/data/app-persistence.js';
import {openDatabase} from '../src/data/database.js';
import {createRepository} from '../src/data/repository.js';
import {legacyFixture} from './fixtures/legacy.js';
import {entries,evidence} from './fixtures/planning.js';
const check=(ok,msg)=>{if(!ok)throw new Error(msg);};
const equal=(a,b,msg)=>check(JSON.stringify(a)===JSON.stringify(b),msg);
const rejects=async(fn,pattern)=>{try{await fn();}catch(e){check(pattern.test(e.message),'Unexpected rejection: '+e.message);return;}throw new Error('Expected rejection');};
export async function planningStorageScenarios(){
 await planningChangedContextScenario();
 const name='planning-'+crypto.randomUUID();let db=await openDatabase({name});
 const legacyStorage={getItem:key=>key==='xgym-prototype-v1'?JSON.stringify(legacyFixture()):null};
 let service=await createAppPersistence({db,legacyStorage});const owner=service.ownerId;let repo=createRepository(db);
 try{
  check(service.planning,'task6 planning service must be injected into shared async persistence');
  await service.save(service.initialState);
  const original=await service.load();const doneId=original.week[0].exercises[0].sets[0]._setId;
  const performed=await repo.get(owner,'workoutSets',doneId);
  const library=await service.library.load(entries);for(const video of library.videos)await service.library.reviewVideo(video.id,'validated',evidence(video,owner));
  const profile={...original.profile,equipment:['rack'],restrictions:[],days:7,minutes:137.5,place:'outdoor'};
  const before=await repo.list(owner,'workoutSessions');
  const proposal=await service.planning.proposeWeek(profile,'2026-10-26');
  equal(await repo.list(owner,'workoutSessions'),before,'preview must never write sessions');
  await service.planning.rejectProposal(owner,proposal.id);
  equal(await repo.list(owner,'workoutSessions'),before,'cancel must never write plan');
  const p=await service.planning.proposeWeek(profile,'2026-10-26');
  const stale=await service.planning.proposeWeek(profile,'2026-11-02');
  await rejects(()=>service.planning.approveProposal('foreign',p.id,0),/owner/i);
  const approved=await service.planning.approveProposal(owner,p.id,0);
  equal(approved.revision,1,'plan revision advances');
  equal(await repo.get(owner,'workoutSets',doneId),performed,'performed record preserved exactly');
  const events=(await repo.list(owner,'changeEvents')).length;
  equal(await service.planning.approveProposal(owner,p.id,0),approved,'approval retry idempotent');
  equal((await repo.list(owner,'changeEvents')).length,events,'retry has no writes');
  await rejects(()=>service.planning.approveProposal(owner,stale.id,0),/revision|obsoleta/i);
  await rejects(()=>service.save(original),/display|vista|revision/i);
  const state=service.planning.currentState();state.profile.name='After approval';await service.save(state);
  equal(await repo.get(owner,'workoutSets',doneId),performed,'UI preferences preserve performed work');
  const loaded=await service.load();check(loaded.week.some(d=>d.exercises.some(e=>e.id==='squat')),'approved canonical plan visible');
  const routine=await service.planning.saveRoutine(owner,{id:'own',revision:0,name:'Mi rutina',days:loaded.week});
  const copy=await service.planning.duplicateRoutine(owner,routine.id);check(copy.id!==routine.id,'duplicate routine identity');
  check(copy.days.every(d=>!d._sessionId&&d.exercises.every(e=>e.sets.every(s=>!s.done&&!s._setId))),'copy strips performed identities');
  await rejects(()=>service.planning.saveRoutine(owner,{...routine,name:'stale',revision:0}),/revision/i);
  const blob=await service.exportBackup();check(blob.size>0,'new collections export');
  const second=await service.planning.proposeWeek(profile,'2026-11-02');await service.planning.approveProposal(owner,second.id,1);
  check((await repo.list(owner,'changeEvents')).some(e=>e.entity==='plans'&&e.previousVersion?.revision===1),'previous plan revision recoverable');
  service.close();db=await openDatabase({name});repo=createRepository(db);service=await createAppPersistence({db,legacyStorage});
  equal((await service.planning.load()).plan.revision,2,'reopen retains approved revision');
  equal((await repo.get(owner,'workoutSets',doneId)).actual,performed.actual,'reopen keeps completed actual');
  const restore=await service.previewRestore(blob);await service.confirmRestore(restore.token);equal((await service.planning.load()).plan.revision,1,'backup restore retains previous plan');
  // Drive the actual UI with the actual shared writer. Synthetic media stays
  // exclusively in this test transport, never in public/exercises.
  // A real page reload creates a fresh persistence service. initialState is the
  // boot snapshot, not a subscription to restores performed after boot.
  service.close();db=await openDatabase({name});repo=createRepository(db);service=await createAppPersistence({db,legacyStorage});
  equal(service.initialState.planningRevision,1,'fresh bootstrap after restore uses revision 1');
  const root=document.createElement('div');document.body.append(root);let mounted;
  const wait=async(predicate,message)=>{for(let i=0;i<200;i++){if(await predicate())return;await new Promise(r=>setTimeout(r,10));}throw new Error(message);};
  const transport=async()=>({ok:true,json:async()=>entries});
  try{
   mounted=mountApp(root,{persistence:service,fetch:transport});
   await wait(()=>root.querySelector('[data-save-status]')?.dataset.saveStatus==='confirmed','UI initial save');
   root.querySelector('[data-action="plan-open"]').click();
   await wait(()=>root.querySelector('[data-plan-form] button')&&!root.querySelector('[data-plan-form] button').disabled,'UI planner ready');
   const beforeUI=await repo.list(owner,'workoutSessions');
   root.querySelector('[name="equipment"]').value='rack';root.querySelector('[name="startDate"]').value='2026-11-16';
   root.querySelector('[data-plan-form]').dispatchEvent(new Event('submit',{bubbles:true,cancelable:true}));
   await wait(()=>root.querySelector('[data-plan-action="approve"]')&&!root.querySelector('[data-plan-action="approve"]').disabled,'UI preview ready');
   check(root.textContent.includes('Antes')&&root.textContent.includes('Después'),'UI before/after displayed');
   equal(await repo.list(owner,'workoutSessions'),beforeUI,'UI preview never applies');
   root.querySelector('[data-plan-action="approve"]').click();
   await wait(async()=> (await repo.get(owner,'plans','current')).revision===2,'UI approval commit');
   await wait(()=>root.querySelector('[data-plan-form] button')&&!root.querySelector('[data-plan-form] button').disabled,'UI refreshed baseline');
   root.querySelector('[data-view="session"]').click();
   const kg=root.querySelector('[data-field="kg"]');check(kg,'approved session opens in training');kg.value='28';kg.dispatchEvent(new Event('change',{bubbles:true}));
   root.querySelector('[data-action="set-done"]').click();
   await wait(()=>root.querySelector('[data-save-status]')?.dataset.saveStatus==='confirmed','UI post approval set saved');
   const current=await service.load();const setId=current.week[0].exercises[0].sets[0]._setId;
   equal((await repo.get(owner,'workoutSets',setId)).actual.kg,28,'UI uses approved canonical set identity');
   mounted.destroy();service.close();db=await openDatabase({name});repo=createRepository(db);service=await createAppPersistence({db,legacyStorage});mounted=mountApp(root,{persistence:service,fetch:transport});
   await wait(()=>root.querySelector('[data-save-status]')?.dataset.saveStatus==='confirmed','UI reload saved');root.querySelector('[data-view="session"]').click();
   equal(root.querySelector('[data-field="kg"]').value,'28','reload rehydrates approved canonical set');
   equal(service.initialState.week[0].exercises[0].sets[0]._setId,setId,'reload preserves exact ID');
  }finally{mounted?.destroy();root.remove();}
  return 'task6 real IndexedDB: proposals preview/cancel/atomic approval/owner/stale/idempotency/completed preservation/UI baseline/routines/previous revision/backup/reopen + actual mountApp preview/approval/series/reopen';
 }finally{service.close();indexedDB.deleteDatabase(name);}
}

// I1 regression: the writer is the actual shared persistence.save API, not a
// manual change to a mocked snapshot or an independent repository writer.
export async function planningChangedContextScenario(){
 const name='planning-i1-'+crypto.randomUUID();const db=await openDatabase({name});
 const initial={profile:{...planningProfile,name:'I1'},history:[],selectedDay:1,week:Array.from({length:7},(_,i)=>emptyDay(addDays('2026-10-26',i)))};
 initial.week[1].exercises=[plannedExercise(planningExercises()[0])];
 const service=await createAppPersistence({db,legacyStorage:{getItem:key=>key==='xgym-prototype-v1'?JSON.stringify(initial):null}});const owner=service.ownerId,repo=createRepository(db);
 try{
  await service.save(service.initialState);
  const library=await service.library.load(entries);for(const video of library.videos)await service.library.reviewVideo(video.id,'validated',evidence(video,owner));
  const preview=await service.planning.proposeWeek({...planningProfile,days:1},'2026-10-26');
  check(preview.changes[0].days[0].exercises.length>0,'I1 initial preview schedules Monday');
  const state=await service.load();const performed=state.week[1].exercises[0].sets[0];performed.done=true;performed.reps=8;performed.kg=32;
  await service.save(state);
  const before=await repo.capture(owner);
  await rejects(()=>service.planning.approveProposal(owner,preview.id,0),/obsoleta|recalcular|context/i);
  equal(await repo.capture(owner),before,'I1 rejected replacement changes no stores or performed values');
  equal((await repo.get(owner,'workoutSets',performed._setId)).actual,{reps:8,kg:32},'I1 actual remains exact');
 }finally{service.close();indexedDB.deleteDatabase(name);}
}
