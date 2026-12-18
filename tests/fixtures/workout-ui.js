// Transaction builder adapter for UI contracts. IndexedDB atomicity is tested
// separately by workout-storage-scenarios.js with production persistence.
import {migrateV1,envelope} from '../../src/data/migration.js';
import {hydrateSnapshot} from '../../src/data/app-projection.js';
import {createPlanningService} from '../../src/planning/proposals.js';
import {exercises} from './planning.js';
import {createWorkoutService} from '../../src/workouts/session.js';
import {legacyFixture} from './legacy.js';
export function workoutUIFixture(now,{planned}={}){
 const ownerId='local:ui',m=migrateV1(JSON.stringify(legacyFixture()),null,ownerId);
 if(planned){const id=m.state.week[2]._sessionId;for(const set of m.records.workoutSets.filter(s=>s.sessionId===id))set.planned=structuredClone(planned);}
 const view={...envelope(ownerId,'current'),profile:m.state.profile,weekIds:m.state.week.map(d=>d._sessionId),historyIds:m.state.history.map(d=>d._sessionId),selectedDay:2,extensions:{}};
 let snapshot={entities:[...Object.entries(m.records).flatMap(([collection,records])=>records.map(value=>({collection,id:value.id,value}))),{collection:'appStates',id:'current',value:view}]};
 const transact=async build=>{const tx=await build(structuredClone(snapshot)),results=tx.changes.map(c=>({...c.record,revision:c.record.revision+1}));for(const [i,c]of tx.changes.entries()){snapshot.entities=snapshot.entities.filter(r=>r.collection!==c.collection||r.id!==c.record.id);snapshot.entities.push({collection:c.collection,id:c.record.id,value:results[i]});}return tx.result(results);};
 const currentState=()=>hydrateSnapshot(snapshot),workouts=createWorkoutService({ownerId,transact,currentState,now});
 const library={load:async()=>({exercises:exercises()}),recommendable:exercises,resolveExerciseId:id=>id==='sample-goblet-squat'?'squat':id};
 const planning=createPlanningService({ownerId,transact,currentState,library});
 const p={ownerId,workouts,planning,library,initialState:currentState(),originals:[],save:async state=>{view.selectedDay=state.selectedDay;view.profile=structuredClone(state.profile);snapshot.entities=snapshot.entities.map(r=>r.collection==='appStates'?{...r,value:structuredClone(view)}:r);}};
 return p;
}
