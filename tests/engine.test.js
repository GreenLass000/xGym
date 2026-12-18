import {test} from 'node:test';
import assert from 'node:assert/strict';
import {createWeek,adaptWeek,recommend} from '../src/engine.js';
import {createWeek as legacyWeek} from './fixtures/legacy-engine.js';
const profile={days:3,minutes:45,place:'gym',goal:'strength'};
test('new compatibility weeks contain no active demo exercises',()=>{const week=createWeek(profile,'2026-10-26');assert.equal(week.length,7);assert.equal(week.at(-1).date,'2026-11-01');assert.ok(week.every(d=>!d.exercises.length));});
test('compatibility adaptations never bypass explicit plan approval or mutate historical work',()=>{const week=legacyWeek(profile,'2026-10-26');week[0].exercises[0].sets[0]={done:true,reps:7,kg:30};const original=structuredClone(week);const result=adaptWeek(week,0,{place:'home',minutes:15,pain:'rodilla'});assert.deepEqual(result,original);assert.notEqual(result,week);assert.deepEqual(week,original);});
test('recommend only reads objective completed work and never asks for effort',()=>{const ex={targetReps:10,sets:[{done:true,reps:10,kg:40}]};const result=recommend(ex);for(const patch of [{effort:10},{effort:1},{pain:'knee'},{sleep:1},{blocked:true}])assert.deepEqual(recommend({...ex,...patch}),result);assert.equal(result.kg,40);assert.match(result.message,/aproba|propuesta/i);assert.equal(recommend({sets:[]}).kg,null);});
test('training recommendation uses the same comparable historical reference without altering sets',()=>{
 const rows=[{exerciseId:'row',variant:'cable',machine:null,equipment:null,unit:null,loadMeaning:null,date:'2026-12-01',sessionId:'s',status:'completed',comparable:true,sets:[{id:'one',completed:true,planned:{kg:20,reps:10},actual:{kg:20,reps:10}}]}];
 const exercise={id:'row',variant:'cable',sets:[{done:true,kg:99,reps:10}]};const before=structuredClone({exercise,rows});
 const rec=recommend(exercise,{exposures:rows,asOfDate:'2026-12-12'});assert.equal(rec.kg,20);assert.match(rec.message,/2026-12-01/);assert.deepEqual({exercise,rows},before);
});
test('planning history includes performed sessions outside the current plan in a single read',async()=>{
 const {createPlanningService}=await import('../src/planning/proposals.js');
 const session={id:'old',ownerId:'owner',date:'2026-12-01',status:'completed',setIds:['one']};const set={id:'one',ownerId:'owner',sessionId:'old',exerciseId:'row',variant:'cable',completed:true,planned:{kg:20,reps:10},actual:{kg:20,reps:10}};
 const snapshot={entities:[{collection:'plans',value:{id:'current',sessionIds:[]}},{collection:'workoutSessions',value:session},{collection:'workoutSets',value:set}]};let calls=0;
 const transact=async build=>{calls++;const tx=await build(structuredClone(snapshot));assert.deepEqual(tx.changes,[]);return tx.result([]);};
 const planning=createPlanningService({ownerId:'owner',transact,library:{resolveExerciseId:id=>id,recommendable:()=>[]}});
 const exposures=await planning.trainingHistory('2026-12-12');assert.equal(calls,1);assert.equal(exposures[0].sessionId,'old');assert.equal(exposures[0].sets[0].actual.kg,20);
});
test('training history uses inspected canonical catalogue before library publication',async()=>{
 const {createPlanningService}=await import('../src/planning/proposals.js');
 const session={id:'old',ownerId:'owner',date:'2026-12-01',status:'completed',setIds:['one']};const set={id:'one',ownerId:'owner',sessionId:'old',exerciseId:'row',variant:'cable',completed:true,planned:{kg:20,reps:10},actual:{kg:20,reps:10}};
 const snapshot={entities:[{collection:'workoutSessions',value:session},{collection:'workoutSets',value:set}]};const transact=async build=>(await build(snapshot)).result([]);
 const library={resolveExerciseId:()=>null,recommendable:()=>[]};const planning=createPlanningService({ownerId:'owner',transact,library});
 const result=await planning.trainingHistory('2026-12-12',{exercises:[{id:'row',canonical:true,primaryMuscles:['back']}],mappings:[]});assert.equal(result[0].exerciseId,'row');assert.equal(result[0].comparable,true);
});
test('training reference matches structured equipment rather than its display label',()=>{
 const rows=[{exerciseId:'row',variant:'cable',machine:null,equipment:['rack','bench'],unit:null,loadMeaning:null,date:'2026-12-01',sessionId:'s',status:'completed',comparable:true,sets:[{id:'one',completed:true,planned:{kg:20,reps:10},actual:{kg:20,reps:10}}]}];
 const exercise={id:'row',variant:'cable',equipment:'rack, bench',statsEvidence:{equipment:['rack','bench']},sets:[]};
 const before=structuredClone({exercise,rows});const result=recommend(exercise,{exposures:rows,asOfDate:'2026-12-12'});assert.equal(result.kg,20);assert.deepEqual({exercise,rows},before);
});
