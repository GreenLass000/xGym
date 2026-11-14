import {emptyDay,addDays,plannedExercise} from '../src/planning/planner.js';
import {test} from 'node:test';
import assert from 'node:assert/strict';
import {createPlanningService} from '../src/planning/proposals.js';
import {migrateV1,envelope} from '../src/data/migration.js';
import {legacyFixture} from './fixtures/legacy.js';
import {profile,exercises} from './fixtures/planning.js';
// Pure service transaction-builder exercise. Real IndexedDB atomicity is covered
// separately by planning-storage-scenarios.js, not claimed by this adapter.
function fixture(state=legacyFixture()){
 const migration=migrateV1(JSON.stringify(state),null,'local:test');
 const records={...migration.records,appStates:[{...envelope('local:test','current'),profile:migration.state.profile,weekIds:migration.state.week.map(d=>d._sessionId),historyIds:migration.state.history.map(d=>d._sessionId),selectedDay:0,extensions:{}}]};
 let snapshot={entities:Object.entries(records).flatMap(([collection,values])=>values.map(value=>({collection,id:value.id,value})))},id=0;
 const transact=async builder=>{const tx=builder(structuredClone(snapshot));const result=tx.changes.map(c=>({...c.record,revision:c.record.revision+1}));for(const [i,c]of tx.changes.entries()){snapshot.entities=snapshot.entities.filter(r=>r.collection!==c.collection||r.id!==c.record.id);snapshot.entities.push({collection:c.collection,id:c.record.id,value:result[i]});}return tx.result(result);};
 const service=createPlanningService({ownerId:'local:test',transact,library:{recommendable:exercises,resolveExerciseId:id=>id},newId:()=>`new-${++id}`,currentState:()=>null});
 return {service,read:()=>snapshot};
}
test('proposal preview preserves fixed completed/in-progress sessions in its actual after display',async()=>{
 const {service}=fixture();const p=await service.proposeWeek(profile,'2026-10-26');
 assert.equal(p.changes[0].days[0].status,'completed');assert.equal(p.changes[0].days[0].exercises[0].sets[0].kg,40);
});
test('routine proposals respect availability and preserve source history snapshots',async()=>{
 const {service,read}=fixture();const before=structuredClone(read().entities.filter(r=>r.collection==='workoutSets'));
 const days=Array.from({length:7},(_,i)=>({date:`2026-11-0${i+1}`,title:'Own',status:'pending',exercises:[{id:'squat',name:'squat',equipment:'rack',zones:[],targetReps:8,rest:90,sets:[{done:false,reps:null,kg:null}]}]}));
 await service.saveRoutine('local:test',{id:'r',revision:0,name:'Own',days});
 const p=await service.proposeRoutine('local:test','r','2026-11-09',{...profile,days:1});assert.equal(p.changes[0].days.filter(d=>d.exercises.length).length,1);
 assert.deepEqual(read().entities.filter(r=>r.collection==='workoutSets'),before);
});

test('I1 starting pending work after preview invalidates replacement without changing performed sets',async()=>{
 const state={profile:{...profile,name:'Test'},selectedDay:1,history:[],week:Array.from({length:7},(_,i)=>emptyDay(addDays('2026-10-26',i)))};
 state.week[1].exercises=[plannedExercise(exercises()[0])];
 const {service,read}=fixture(state);const p=await service.proposeWeek({...profile,days:1},'2026-10-26');
 const session=read().entities.find(r=>r.collection==='workoutSessions'&&r.value.date==='2026-10-27').value;
 session.status='in-progress';session.revision++;
 const set=read().entities.find(r=>r.collection==='workoutSets'&&r.value.sessionId===session.id).value;set.actual={reps:8,kg:32};set.completed=true;set.revision++;
 const before=structuredClone(read());
 await assert.rejects(()=>service.approveProposal('local:test',p.id,0),/obsoleta|recalcular|context/i);
 assert.deepEqual(read(),before,'rejection leaves the performed work and plan unchanged');
});

test('I2/I4 read-only presentation and readWeek retain exact canonical planned values instead of drafts or actuals',async()=>{
 const {service,read}=fixture();
 const first=read().entities.find(r=>r.collection==='workoutSets').value;first.planned={reps:null,kg:0};first.actual={reps:9,kg:40};first.completed=true;
 const before=structuredClone(read());const loaded=await service.load();const session=loaded.sessions.find(s=>s.id===first.sessionId);
 assert.deepEqual(session.presentation.exercises[0].sets[0].planned,{reps:null,kg:0});assert.deepEqual(session.presentation.exercises[0].sets[0].actual,{reps:9,kg:40});
 const week=await service.readWeek('2026-10-26');assert.equal(week.length,7);assert.deepEqual(week[0].exercises[0].sets[0],{planned:{reps:null,kg:0},done:false,reps:null,kg:null});assert.equal(week[0]._sessionId,undefined);
 assert.deepEqual(read(),before,'reads and template projection cannot mutate canonical history');
});
test('I1 subjective-only changes do not invalidate objective context, and approved retries remain idempotent',async()=>{
 const {service,read}=fixture();const p=await service.proposeWeek(profile,'2026-11-09');
 const session=read().entities.find(r=>r.collection==='workoutSessions').value;session.legacyDay.note='Note only';session.legacyDay.exercises[0].effort=10;session.legacyDay.exercises[0].pain='knee';session.revision++;
 const approved=await service.approveProposal('local:test',p.id,0);const before=structuredClone(read());assert.deepEqual(await service.approveProposal('local:test',p.id,0),approved);assert.deepEqual(read(),before);
});
test('I1 declared muscle context changes require a new preview even without plan revision changes',async()=>{
 const {service,read}=fixture();const preview=await service.proposeWeek(profile,'2026-11-09');
 read().entities.find(r=>r.collection==='workoutSessions').value.legacyDay.exercises[0].muscles=['different-declared-muscle'];
 await assert.rejects(()=>service.approveProposal('local:test',preview.id,0),/obsoleta|recalcular/);
});
