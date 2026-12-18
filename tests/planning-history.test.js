import test from 'node:test';
import assert from 'node:assert/strict';
import {buildTrainingHistory} from '../src/planning/history.js';
import {computeMetrics} from '../src/stats/metrics.js';
import {makePlanningFixture} from './fixtures/planning-history.js';

const options={ownerId:'synthetic-owner',asOfDate:'2026-12-14'};
const run=(snapshot,extra={})=>buildTrainingHistory(snapshot,{...options,...extra});

test('joins only current sets of the account and preserves correction and provenance',()=>{
 const fixture=makePlanningFixture('p1-r1-corrected-reimport');
 const result=run(fixture);
 assert.equal(result.exposures.length,1);
 const exposure=result.exposures[0];
 assert.equal(exposure.sessionId,'session:corrected-example');
 assert.equal(exposure.exerciseId,'squat');
 assert.deepEqual(exposure.setIds,['set:corrected-example']);
 assert.deepEqual(exposure.sets[0].actual,{reps:8,kg:62.5});
 assert.equal(exposure.sets[0].revision,2);
 assert.equal(exposure.sourceIdentity,fixture.expected.provenance.sourceIdentity);
 assert.equal(exposure.sourceRecordId,fixture.expected.provenance.sourceRecordId);
 assert.equal(result.dailyWork[0].sets,1);
 assert.equal(result.dailyWork[0].volumeKg,500);
});

test('accounts, deleted records, unreferenced sets and future dates cannot leak into work',()=>{
 const fixture=makePlanningFixture('p1-r1-corrected-reimport');
 const session=fixture.sessions.at(-1), set=fixture.sets.at(-1);
 fixture.sessions.push({...session,id:'other',ownerId:'other',setIds:['foreign']},{...session,id:'future',date:'2026-12-14',setIds:['future-set']},{...session,id:'deleted',deletedAt:'2026-12-08T00:00:00Z',setIds:['deleted-set']});
 fixture.sets.push({...set,id:'foreign',ownerId:'other',sessionId:'other'},{...set,id:'future-set',sessionId:'future'},{...set,id:'deleted-set',sessionId:'deleted'},{...set,id:'orphan'});
 assert.equal(run(fixture).exposures.length,1);
});

test('partial sessions count completed sets, preserving unknown and zero load',()=>{
 const fixture=makePlanningFixture('two-machines');
 fixture.sessions=fixture.sessions.slice(0,1).map(s=>({...s,status:'in-progress',setIds:['a','b','c']}));
 const base=fixture.sets[0];
 fixture.sets=[{...base,id:'a',actual:{reps:10,kg:null}},{...base,id:'b',actual:{reps:10,kg:0}},{...base,id:'c',completed:false}];
 const result=run(fixture);
 assert.equal(result.dailyWork[0].sets,2);
 assert.equal(result.dailyWork[0].volumeKg,0);
 assert.equal(result.dailyWork[0].unknownLoadSets,1);
 assert.equal(result.exposures[0].comparable,false);
 const metrics=computeMetrics(fixture.sessions,{sets:fixture.sets,catalogue:fixture.catalogue},{start:'2026-11-23',end:'2026-11-23'});
 assert.equal(result.dailyWork[0].sets,metrics.performedSets);
 assert.equal(result.dailyWork[0].volumeKg,metrics.volumeKg);
});

test('variants remain distinct and ambiguous aliases are not comparable',()=>{
 const fixture=makePlanningFixture('two-machines');
 const result=run(fixture,{resolveExerciseId:()=>null});
 assert.equal(result.exposures.length,3);
 assert.deepEqual(result.exposures.map(e=>e.variant),['seated-cable-row','seated-cable-row','plate-loaded-row']);
 assert.deepEqual(result.exposures.map(e=>e.machine),['cable-row','cable-row','plate-loaded-row']);
 assert.ok(result.exposures.every(e=>e.exerciseId===null&&!e.comparable));
 assert.ok(result.warnings.some(w=>w.code==='UNRESOLVED_EXERCISE'));
});

test('cutoff uses explicit registration instants, excludes boundary and flags undated revisions',()=>{
 const fixture=makePlanningFixture('p1-r1-corrected-reimport');
 fixture.sessions=fixture.sessions.map((s,i)=>({...s,recordedAt:i?'2026-12-10T00:00:00Z':'2026-12-07T18:00:00Z'}));
 fixture.sets=fixture.sets.map((s,i)=>({...s,recordedAt:i?'2026-12-10T00:00:00Z':'2026-12-07T18:00:00Z'}));
 const before=run(fixture,{cutoffAt:'2026-12-10T00:00:00Z'});
 assert.deepEqual(before.exposures[0].sets[0].actual,{reps:7,kg:60});
 const undated=makePlanningFixture('p1-r1-corrected-reimport');
 const strict=run(undated,{cutoffAt:'2026-12-10T00:00:00Z'});
 assert.equal(strict.exposures.length,0);
 assert.ok(strict.warnings.some(w=>w.code==='UNKNOWN_RECORDED_AT'));
});

test('an undated correction makes the identity unavailable at an earlier cutoff',()=>{
 const fixture=makePlanningFixture('p1-r1-corrected-reimport');
 fixture.sessions=fixture.sessions.map(s=>({...s,recordedAt:'2026-12-07T18:00:00Z'}));
 fixture.sets[0].recordedAt='2026-12-07T18:00:00Z';
 const result=run(fixture,{cutoffAt:'2026-12-10T00:00:00Z'});
 assert.equal(result.exposures.length,0);
 assert.ok(result.warnings.some(w=>w.code==='UNKNOWN_RECORDED_AT'));
});

test('conflicting identical revisions and possible duplicates cannot support progression',()=>{
 const fixture=makePlanningFixture('two-machines');
 const first=fixture.sessions[0];
 fixture.sessions=[{...first,sourceIdentity:'same'}, {...first,id:'duplicate',sourceIdentity:'same',setIds:['duplicate-set']}];
 fixture.sets=[fixture.sets[0],{...fixture.sets[0],id:'duplicate-set',sessionId:'duplicate'}];
 const result=run(fixture);
 assert.ok(result.warnings.some(w=>w.code==='DUPLICATE_SOURCE'));
 assert.ok(result.exposures.every(e=>!e.comparable));
 const conflicted=makePlanningFixture('two-machines');
 conflicted.sets.push({...conflicted.sets[0],actual:{reps:1,kg:1}}, {...conflicted.sets[0]});
 assert.ok(!run(conflicted).exposures.some(e=>e.setIds.includes(conflicted.sets[0].id)));
});

test('a completed session with incomplete or missing referenced sets contributes work but not progression',()=>{
 const fixture=makePlanningFixture('two-machines');
 fixture.sessions=[{...fixture.sessions[0],setIds:['set:cable-a','unfinished','missing']}];
 fixture.sets=[{...fixture.sets[0],actual:{reps:10,kg:35,note:'private'},planned:{reps:10,kg:35,note:'private'}},{...fixture.sets[0],id:'unfinished',completed:false}];
 const result=run(fixture);
 assert.equal(result.dailyWork[0].sets,1);
 assert.equal(result.exposures[0].comparable,false);
 assert.deepEqual(result.exposures[0].sets[0].actual,{reps:10,kg:35});
 assert.deepEqual(result.exposures[0].sets[0].planned,{reps:10,kg:35});
});

test('reads variant, machine and equipment from the matching persisted exercise', async()=>{
 const {projectDay}=await import('../src/data/migration.js');
 const day={date:'2026-12-01',title:'Synthetic',status:'completed',elapsed:0,startedAt:null,note:'',exercises:[{id:'row',name:'Row',variant:'seated',machine:'cable',equipment:'cable',sets:[{reps:8,kg:25,done:true}]}]};
 const {session,sets}=projectDay(day,options.ownerId,'session','gym');
 const result=run({sessions:[session],sets,catalogue:[]});
 assert.equal(result.exposures[0].variant,'seated');
 assert.equal(result.exposures[0].machine,'cable');
 assert.deepEqual(result.exposures[0].equipment,['cable']);
 assert.equal(result.exposures[0].comparable,true);
 session.legacyDay.exercises[0].id='another';
 const unknown=run({sessions:[session],sets,catalogue:[]}).exposures[0];
 assert.equal(unknown.variant,null);
 assert.equal(unknown.machine,null);
 assert.equal(unknown.equipment,null);
 assert.equal(unknown.comparable,false);
});

test('an empty scheduled duplicate cannot hide completed work regardless of id order',()=>{
 const fixture=makePlanningFixture('two-machines');
 const completed={...fixture.sessions[0],id:'z-completed',sourceIdentity:'source:1',setIds:['done']};
 const scheduled={...completed,id:'a-scheduled',status:'scheduled',setIds:[]};
 const set={...fixture.sets[0],id:'done',sessionId:completed.id};
 const result=run({...fixture,sessions:[scheduled,completed],sets:[set]});
 assert.equal(result.dailyWork[0].sets,1);
 assert.equal(result.exposures[0].sessionId,'z-completed');
});

test('an empty in-progress duplicate cannot hide completed work',()=>{
 const fixture=makePlanningFixture('two-machines');
 const completed={...fixture.sessions[0],id:'z-completed',sourceIdentity:'source:1',setIds:['done']};
 const inProgress={...completed,id:'a-progress',status:'in-progress',setIds:[]};
 const set={...fixture.sets[0],id:'done',sessionId:completed.id};
 const result=run({...fixture,sessions:[inProgress,completed],sets:[set]});
 assert.equal(result.dailyWork[0].sets,1);
 assert.equal(result.exposures[0].sessionId,'z-completed');
});

test('uses preserved equipment evidence instead of a comma-separated display label', async()=>{
 const {projectDay}=await import('../src/data/migration.js');
 const day={date:'2026-12-01',title:'Synthetic',status:'completed',elapsed:0,startedAt:null,note:'',exercises:[{id:'row',name:'Row',variant:'seated',equipment:'rack, bench',statsEvidence:{equipment:['rack','bench']},sets:[{reps:8,kg:25,done:true}]}]};
 const {session,sets}=projectDay(day,options.ownerId,'session','gym');
 const {exposures}=run({sessions:[session],sets,catalogue:[]});
 assert.deepEqual(exposures[0].equipment,['rack','bench']);
});

test('duration evidence excludes duplicates, partial sessions and invalid references without requiring load', async()=>{
 const {projectDay}=await import('../src/data/migration.js');
 const make=(id,elapsed=600)=>projectDay({date:'2026-12-01',status:'completed',elapsed,exercises:[{id:'row',targetReps:10,rest:60,sets:[{reps:10,kg:null,done:true}]}]},options.ownerId,id,'gym');
 const valid=make('valid'), duplicate=make('duplicate'), partial=make('partial'), invalid=make('invalid'), zero=make('zero',0), other=make('other');
 valid.session.sourceIdentity='duplicate-source'; duplicate.session.sourceIdentity='duplicate-source';
 partial.sets[0].completed=false; invalid.session.setIds.push('missing'); other.session.ownerId='another';
 const standalone=make('standalone',720);
 const all=[valid,duplicate,partial,invalid,zero,other,standalone];
 const result=run({sessions:all.map(x=>x.session),sets:all.flatMap(x=>x.sets)});
 assert.equal(result.durationSamples.length,1);
 assert.equal(result.durationSamples[0].seconds,720);
 assert.equal(result.durationSamples[0].exercises[0].exerciseId,'row');
});
