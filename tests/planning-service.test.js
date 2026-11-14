import {test} from 'node:test';
import assert from 'node:assert/strict';
import {createPlanningService} from '../src/planning/proposals.js';
import {migrateV1,envelope} from '../src/data/migration.js';
import {legacyFixture} from './fixtures/legacy.js';
import {profile,exercises} from './fixtures/planning.js';
// Pure service transaction-builder exercise. Real IndexedDB atomicity is covered
// separately by planning-storage-scenarios.js, not claimed by this adapter.
function fixture(){
 const migration=migrateV1(JSON.stringify(legacyFixture()),null,'local:test');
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
