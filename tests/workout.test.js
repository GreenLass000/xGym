import {test} from 'node:test';
import assert from 'node:assert/strict';
import {migrateV1,envelope} from '../src/data/migration.js';
import {hydrateSnapshot} from '../src/data/app-projection.js';
import {legacyFixture} from './fixtures/legacy.js';
import {createPlanningService} from '../src/planning/proposals.js';
import {profile,exercises} from './fixtures/planning.js';
const module=await import('../src/workouts/session.js').catch(()=>({}));
function fixture(){
 assert.equal(typeof module.createWorkoutService,'function','canonical workout service is required');
 const state=legacyFixture(),ownerId='local:test';const m=migrateV1(JSON.stringify(state),null,ownerId);
 const view={...envelope(ownerId,'current'),profile:m.state.profile,weekIds:m.state.week.map(d=>d._sessionId),historyIds:m.state.history.map(d=>d._sessionId),selectedDay:2,extensions:{}};
 let snapshot={entities:[...Object.entries(m.records).flatMap(([collection,values])=>values.map(value=>({collection,id:value.id,value}))),{collection:'appStates',id:'current',value:view}]};let writes=0;
 const transact=async build=>{const tx=await build(structuredClone(snapshot));const results=tx.changes.map(c=>({...c.record,revision:c.record.revision+1}));for(const [i,c]of tx.changes.entries()){snapshot.entities=snapshot.entities.filter(r=>r.collection!==c.collection||r.id!==c.record.id);snapshot.entities.push({collection:c.collection,id:c.record.id,value:results[i]});}writes+=tx.changes.length;return tx.result(results);};
 let now=100000;
 const service=module.createWorkoutService({ownerId,transact,currentState:()=>hydrateSnapshot(snapshot),now:()=>now});
 const planning=createPlanningService({ownerId,transact,currentState:()=>hydrateSnapshot(snapshot),library:{recommendable:exercises,resolveExerciseId:id=>id}});
 const sid=m.state.week[2]._sessionId,ids=m.state.week[2].exercises[0].sets.map(s=>s._setId);
 return {service,planning,ownerId,sid,ids,read:()=>snapshot,writes:()=>writes,setNow:n=>now=n};
}
test('three canonical sets keep zero and unknown separate, correction and undo preserve stable IDs and idempotent events',async()=>{
 const f=fixture(),{service:s,ownerId:o,sid,ids}=f;
 const before=structuredClone(f.read().entities.filter(r=>r.collection==='workoutSets').map(r=>[r.id,r.value.planned]).sort(([a],[b])=>a.localeCompare(b)));
 await s.recordSet(o,sid,ids[0],{reps:8,kg:0},'one');const first=await s.load(sid),rest=first.session.restTimer;
 const writes=f.writes();await s.recordSet(o,sid,ids[0],{reps:8,kg:0},'one');assert.equal(f.writes(),writes);
 await assert.rejects(()=>s.recordSet(o,sid,ids[0],{reps:9,kg:0},'one'),/operation/i);
 await s.recordSet(o,sid,ids[0],{reps:9,kg:0},'correct');assert.deepEqual((await s.load(sid)).session.restTimer,rest,'correction does not restart rest');
 await s.recordSet(o,sid,ids[1],{reps:null,kg:0},'two');await s.recordSet(o,sid,ids[2],{reps:7,kg:null},'three');
 await s.recordSet(o,sid,ids[2],{reps:7,kg:null,completed:false},'undo');const afterUndo=f.writes();await s.recordSet(o,sid,ids[2],{reps:7,kg:null,completed:false},'undo-again');assert.equal(f.writes(),afterUndo);
 const loaded=await s.load(sid);assert.deepEqual(loaded.sets.slice(0,3).map(v=>v.actual),[{reps:9,kg:0},{reps:null,kg:0},{reps:null,kg:null}]);assert.deepEqual(loaded.sets.slice(0,3).map(v=>v.id),ids.slice(0,3));
 assert.deepEqual(f.read().entities.filter(r=>r.collection==='workoutSets').map(r=>[r.id,r.value.planned]).sort(([a],[b])=>a.localeCompare(b)),before);
 await assert.rejects(()=>s.recordSet('foreign',sid,ids[0],{reps:1,kg:1},'bad'),/owner/i);
 await assert.rejects(()=>s.reviseSession(o,sid,{note:'stale'},0),/revision/i);
});
test('finish is idempotent, retains optional subjective notes and never changes future prescriptions',async()=>{
 const f=fixture(),{service:s,ownerId:o,sid,ids}=f;
 const future=structuredClone(f.read().entities.filter(r=>r.collection==='workoutSets'&&r.value.sessionId!==sid));
 await s.recordSet(o,sid,ids[0],{reps:8,kg:0},'first');await s.finishSession(o,sid,{note:'Optional',effort:7,sensations:'Good'},'finish');
 const writes=f.writes();await s.finishSession(o,sid,{note:'Optional'},'finish-again');assert.equal(f.writes(),writes);
 assert.equal(s.currentState().history.filter(d=>d._sessionId===sid).length,1);assert.equal(s.currentState().week[2].note,'Optional');
 assert.deepEqual(f.read().entities.filter(r=>r.collection==='workoutSets'&&r.value.sessionId!==sid),future);
 assert.equal((await s.summary(sid)).completedSets,1);assert.equal((await s.summary(sid)).comparableRecords.length,0,'unknown or other exercises are not personal records');
});
test('objective registration invalidates pending proposals but subjective revision alone does not',async()=>{
 const f=fixture(),{service:s,planning:p,ownerId:o,sid,ids}=f;
 const proposal=await p.proposeWeek(profile,'2026-11-09');const session=(await s.load(sid)).session;
 await s.reviseSession(o,sid,{note:'Subjective'},session.revision);
 await p.approveProposal(o,proposal.id,0);
 const newer=await p.proposeWeek(profile,'2026-11-16');await s.recordSet(o,sid,ids[0],{reps:9,kg:0},'actual');
 await assert.rejects(()=>p.approveProposal(o,newer.id,1),/obsoleta|recalcular/i);
});

test('rest pause/adjust and session elapsed persist separately; repeated mark never restarts a rest',async()=>{
 const f=fixture(),{service:s,ownerId:o,sid,ids}=f;
 await s.recordSet(o,sid,ids[0],{reps:8,kg:0},'one');f.setNow(110000);
 await s.updateRest(o,sid,'pause',0,'rest-pause');await s.updateRest(o,sid,'adjust',30,'rest-adjust');
 let value=await s.load(sid);assert.equal(value.session.restTimer.paused,true);assert.equal(value.session.restTimer.remainingSeconds,value.session.legacyDay.exercises[0].rest+20);
 f.setNow(200000);await s.sessionClock(o,sid,'pause','clock-pause');value=await s.load(sid);assert.equal(value.session.elapsed,112);assert.equal(value.session.restTimer.remainingSeconds,value.session.legacyDay.exercises[0].rest+20);
 const rest=structuredClone(value.session.restTimer);await s.recordSet(o,sid,ids[0],{reps:8,kg:0,completed:false},'undo');await s.recordSet(o,sid,ids[0],{reps:8,kg:0},'redo');assert.deepEqual((await s.load(sid)).session.restTimer,rest);
 await s.updateRest(o,sid,'resume',0,'rest-resume');f.setNow(199000);await s.updateRest(o,sid,'review',0,'backward');assert.equal((await s.load(sid)).session.restTimer.needsReview,true);
});
test('session changes cannot inject invalid feedback or edit a prescription and add-set has a new identity with unknown measurements',async()=>{
 const f=fixture(),{service:s,ownerId:o,sid}=f,initial=(await s.load(sid)).session;
 await assert.rejects(()=>s.reviseSession(o,sid,{setIds:[]},initial.revision),/field/i);
 await assert.rejects(()=>s.reviseSession(o,sid,{sensations:42},initial.revision),/sensations/i);
 await assert.rejects(()=>s.finishSession(o,sid,{exerciseFeedback:[{effort:99}]},'invalid-feedback'),/effort/i);
 await assert.rejects(()=>s.recordSet(o,sid,initial.setIds[0],{reps:-1,kg:0,completed:false},'invalid-draft'),/draft|actual/i);
 await s.addSet(o,sid,0,'new-set');const value=await s.load(sid),added=value.sets.at(-1);
 assert.ok(!initial.setIds.includes(added.id));assert.deepEqual(added.planned,{reps:null,kg:null});assert.deepEqual(added.actual,{reps:null,kg:null});
});
test('summary compares exact repetitions and explicit aliases and ignores missing values',async()=>{
 const {summarizeSession}=await import('../src/workouts/history.js');
 const session={id:'today',date:'2026-11-14'},set={id:'set',sessionId:'today',exerciseId:'new-id',completed:true,actual:{reps:8,kg:20}};
 const history=[{sessionId:'past',exerciseId:'old-id',completed:true,date:'2026-11-12',actual:{reps:8,kg:15}},{sessionId:'past',exerciseId:'other',completed:true,date:'2026-11-12',actual:{reps:8,kg:100}},{sessionId:'past',exerciseId:'new-id',completed:true,date:'2026-11-12',actual:{reps:9,kg:30}}];
 const result=summarizeSession(session,[set],history,id=>id==='old-id'?'new-id':id);assert.deepEqual(result.comparableRecords,[{setId:'set',exerciseId:'new-id',reps:8,kg:20,previousKg:15}]);
 assert.equal(summarizeSession(session,[{...set,actual:{reps:8,kg:null}}],history).comparableRecords.length,0);
});
test('historical correction targets its own ID and a previous version is explicitly recoverable',async()=>{
 const f=fixture(),{service:s,ownerId:o,sid,ids}=f;
 await s.recordSet(o,sid,ids[0],{reps:8,kg:0},'one');await s.finishSession(o,sid,{note:'Original'},'finish');
 const initial=await s.load(sid),other=structuredClone(f.read().entities.filter(r=>r.collection==='workoutSets'&&r.value.sessionId!==sid));
 await s.reviseSession(o,sid,{note:'Correction',setCorrections:[{setId:ids[0],actual:{reps:9,kg:5}}]},initial.session.revision);
 const edited=await s.load(sid);assert.deepEqual(edited.sets[0].actual,{reps:9,kg:5});assert.equal(edited.session.previousVersions[0].revision,initial.session.revision);
 await s.reviseSession(o,sid,{restoreRevision:initial.session.revision},edited.session.revision);
 const restored=await s.load(sid);assert.deepEqual(restored.sets[0].actual,{reps:8,kg:0});assert.equal(restored.session.legacyDay.note,'Original');
 assert.deepEqual(f.read().entities.filter(r=>r.collection==='workoutSets'&&r.value.sessionId!==sid),other);
});
test('I2 observed rollback is committed from the latest shown instant and stale observations cannot change a newer timer',async()=>{
 const f=fixture(),{service:s,ownerId:o,sid,ids}=f;
 await s.recordSet(o,sid,ids[0],{reps:8,kg:0},'one');const before=await s.load(sid);
 f.setNow(120000);await s.updateRest(o,sid,'review',{timer:before.session.restTimer,observedAt:130000},'observed-rollback');const checked=await s.load(sid);
 assert.equal(checked.session.restTimer.paused,true);assert.equal(checked.session.restTimer.needsReview,true);assert.equal(checked.session.restTimer.remainingSeconds,90);assert.deepEqual(checked.sets,before.sets);
 await s.recordSet(o,sid,ids[1],{reps:8,kg:0},'two');const newer=await s.load(sid),writes=f.writes();await s.updateRest(o,sid,'review',{timer:before.session.restTimer,observedAt:130000},'stale-observation');assert.equal(f.writes(),writes);assert.deepEqual(await s.load(sid),newer);
});
test('I1 prescription fallback applies only when no draft exists, while an existing null draft wins',async()=>{
 const f=fixture(),{service:s,sid,ids}=f;const record=f.read().entities.find(r=>r.collection==='workoutSets'&&r.id===ids[0]).value;
 record.planned={reps:8,kg:30};delete record.draft;
 assert.equal(s.currentState().week[2].exercises[0].sets[0].reps,8);assert.equal(s.currentState().week[2].exercises[0].sets[0].kg,30);
 record.draft={reps:null,kg:0};assert.equal(s.currentState().week[2].exercises[0].sets[0].reps,null);assert.equal(s.currentState().week[2].exercises[0].sets[0].kg,0);
});
test('I2 a detected discontinuity remains reviewable if the clock rebounds before the queued write executes',async()=>{
 const f=fixture(),{service:s,ownerId:o,sid,ids}=f;await s.recordSet(o,sid,ids[0],{reps:8,kg:0},'one');const before=await s.load(sid);
 f.setNow(140000);await s.updateRest(o,sid,'review',{timer:before.session.restTimer,observedAt:130000,detectedAt:120000},'clock-rebound');const checked=await s.load(sid);
 assert.equal(checked.session.restTimer.needsReview,true);assert.equal(checked.session.restTimer.paused,true);assert.equal(checked.session.restTimer.remainingSeconds,90);
});

test('imported source history rejects all revisions without mutating its records',async()=>{
 const f=fixture(),id=f.read().entities.find(r=>r.collection==='workoutSessions'&&r.value.status==='completed').id,row=f.read().entities.find(r=>r.collection==='workoutSessions'&&r.id===id);row.value.readOnlySource=true;row.value.origin='harbiz';const before=structuredClone(f.read());const revision=row.value.revision;await assert.rejects(f.service.reviseSession(f.ownerId,id,{note:'changed'},revision),/solo lectura|read.only/i);assert.deepEqual(f.read(),before);
});

test('summary excludes superseded sets absent from the current session references',async()=>{const f=fixture(),set=f.read().entities.find(r=>r.collection==='workoutSets'&&r.id===f.ids[0]).value;f.read().entities.push({collection:'workoutSets',id:'superseded',value:{...structuredClone(set),id:'superseded',completed:true,actual:{reps:8,kg:40}}});const summary=await f.service.summary(f.sid);assert.equal(summary.completedSets,0);assert.equal(summary.totalSets,(await f.service.load(f.sid)).session.setIds.length);});

test('restoring a previous series preserves the current note and other series', async () => {
 const {service,ownerId,sid,ids}=fixture();
 await service.recordSet(ownerId,sid,ids[0],{reps:8,kg:0},'one');
 await service.recordSet(ownerId,sid,ids[1],{reps:9,kg:15},'two');
 await service.finishSession(ownerId,sid,{note:'Anterior'},'done');
 const original=await service.load(sid);
 await service.reviseSession(ownerId,sid,{note:'Actual',setCorrections:[
  {setId:ids[0],actual:{reps:10,kg:20},completed:true},
  {setId:ids[1],actual:{reps:11,kg:25},completed:true},
 ]},original.session.revision);
 const edited=await service.load(sid);
 const restore=(setId,revision=edited.session.revision)=>service.reviseSession(ownerId,sid,{
  restoreRevision:original.session.revision,restoreOnlySet:setId,
 },revision);
 await assert.rejects(()=>restore('foreign-set'),/serie|set/i);
 await assert.rejects(()=>restore(ids[0],original.session.revision),/revision/i);
 await restore(ids[0]);
 const current=await service.load(sid);
 assert.equal(current.session.legacyDay.note,'Actual');
 assert.deepEqual(current.sets[0].actual,{reps:8,kg:0});
 assert.deepEqual(current.sets[1],edited.sets[1]);
 assert.equal(current.session.previousVersions.at(-1).revision,edited.session.revision);
});
