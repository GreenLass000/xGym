import test from 'node:test';
import assert from 'node:assert/strict';
import {baselineWeek} from '../experiments/planning/baseline.js';
import {exercises} from './fixtures/planning.js';
import {makePlanningFixture} from './fixtures/planning-history.js';

const profile={ownerId:'synthetic-owner',days:2,minutes:20,place:'gym',goal:'strength',equipment:['rack'],restrictions:[]};
const sample=()=>({ownerId:'synthetic-owner',profile,catalogue:exercises().reverse(),sessions:[],sets:[],revisions:[],startDate:'2026-12-14'});

test('catalogue-order freezes the legacy proposeWeek choice for the standard synthetic sample',()=>{
 const result=baselineWeek(sample(),'catalogue-order');
 assert.deepEqual(result.changes[0].days.filter(d=>d.exercises.length).map(d=>d.exercises.map(e=>e.id)),[['row','press'],['row','press']]);
 assert.deepEqual(result.changes[0].days.map(d=>d.date),['2026-12-14','2026-12-15','2026-12-16','2026-12-17','2026-12-18','2026-12-19','2026-12-20']);
 assert.deepEqual(result.reasons,['Distribución por disponibilidad, material, restricciones declaradas y frecuencia muscular.','Reglas locales orientativas y revisables; sin validación clínica. Sueño y sensaciones no modifican el plan.']);
});

test('weekday-frequency ranks same-weekday completed set records and resolves ties by canonical ID',()=>{
 const input=sample();
 input.sessions=[
  {id:'mon1',ownerId:input.ownerId,date:'2026-12-07',status:'completed',setIds:['mp','mr']},
  {id:'mon2',ownerId:input.ownerId,date:'2026-11-30',status:'completed',setIds:['mp2']},
  {id:'thu1',ownerId:input.ownerId,date:'2026-12-10',status:'completed',setIds:['ts','tr']},
  {id:'thu2',ownerId:input.ownerId,date:'2026-12-03',status:'completed',setIds:['ts2']},
 ];
 input.sets=[
  {id:'mp',ownerId:input.ownerId,sessionId:'mon1',exerciseId:'press',completed:true},
  {id:'mr',ownerId:input.ownerId,sessionId:'mon1',exerciseId:'row',completed:true},
  {id:'mp2',ownerId:input.ownerId,sessionId:'mon2',exerciseId:'press',completed:true},
  {id:'ts',ownerId:input.ownerId,sessionId:'thu1',exerciseId:'squat',completed:true},
  {id:'tr',ownerId:input.ownerId,sessionId:'thu1',exerciseId:'row',completed:true},
  {id:'ts2',ownerId:input.ownerId,sessionId:'thu2',exerciseId:'squat',completed:true},
 ];
 const result=baselineWeek(input,'weekday-frequency');
 assert.deepEqual(result.changes[0].days.filter(d=>d.exercises.length).map(d=>d.exercises.map(e=>e.id)),[['press','row'],['squat','row']]);
});

test('baseline methods reject unknown method names',()=>assert.throws(()=>baselineWeek(sample(),'future-selector'),/method|método/i));

test('standard shared fixture freezes catalogue-order IDs and reasons',()=>{
 const fixture=makePlanningFixture('standard');
 const baseline=baselineWeek(fixture,'catalogue-order');
 assert.deepEqual(baseline.changes[0].days.filter(d=>d.exercises.length).map(d=>({date:d.date,exerciseIds:d.exercises.map(e=>e.id)})),fixture.expected.week);
 assert.deepEqual(baseline.reasons,['Distribución por disponibilidad, material, restricciones declaradas y frecuencia muscular.','Reglas locales orientativas y revisables; sin validación clínica. Sueño y sensaciones no modifican el plan.']);
});

test('frequency uses only completed, same-owner, pre-cutoff sets and deduplicates revision aliases',()=>{
 const input=sample();input.ownerId='owner-a';input.profile={...profile,days:1,minutes:10};
 input.sessions=[
  {id:'old',ownerId:'owner-a',revision:1,date:'2026-12-07',status:'completed',setIds:['s1']},
  {id:'old',ownerId:'owner-a',revision:2,date:'2026-12-07',status:'completed',setIds:['s1','s2','s2b']},
  {id:'foreign',ownerId:'owner-b',revision:1,date:'2026-12-07',status:'completed',setIds:['s3']},
  {id:'future',ownerId:'owner-a',revision:1,date:'2026-12-21',status:'completed',setIds:['s4']},
 ];
 input.revisions=[];
 input.sets=[
  {id:'s1',ownerId:'owner-a',revision:1,sessionId:'old',exerciseId:'press',completed:true},
  {id:'s2',ownerId:'owner-a',revision:1,sessionId:'old',exerciseId:'press',completed:true},
  {id:'s2',ownerId:'owner-a',revision:2,sessionId:'old',exerciseId:'squat',completed:true},
  {id:'s2b',ownerId:'owner-a',revision:1,sessionId:'old',exerciseId:'squat',completed:false},
  {id:'s3',ownerId:'owner-b',sessionId:'foreign',exerciseId:'squat',completed:true},
  {id:'s4',ownerId:'owner-a',sessionId:'future',exerciseId:'row',completed:true},
 ];
 const result=baselineWeek(input,'weekday-frequency');
 assert.deepEqual(result.changes[0].days.find(d=>d.exercises.length).exercises.map(e=>e.id),['press']);
});

test('frequency excludes corrections recorded on or after the cutoff',()=>{
 const input=sample();input.profile={...profile,days:1,minutes:10};
 input.sessions=[{id:'monday',ownerId:input.ownerId,revision:1,date:'2026-12-07',status:'completed',setIds:['set'],updatedAt:'2026-12-14T00:00:00.000Z'}];
 input.sets=[{id:'set',ownerId:input.ownerId,revision:1,sessionId:'monday',exerciseId:'row',completed:true,updatedAt:'2026-12-14T00:00:00.000Z'}];
 const result=baselineWeek(input,'weekday-frequency');
 assert.deepEqual(result.changes[0].days.find(d=>d.exercises.length).exercises.map(e=>e.id),['press']);
});

test('an explicit cutoffAt applies the caller local-midnight instant in UTC',()=>{
 const input=sample();input.profile={...profile,days:1,minutes:10};
 input.cutoffAt='2026-12-14T05:00:00.000Z';
 input.sessions=[{id:'monday',ownerId:input.ownerId,revision:1,date:'2026-12-07',status:'completed',setIds:['set'],updatedAt:'2026-12-14T03:00:00.000Z'}];
 input.sets=[{id:'set',ownerId:input.ownerId,revision:1,sessionId:'monday',exerciseId:'row',completed:true,updatedAt:'2026-12-14T03:00:00.000Z'}];
 const result=baselineWeek(input,'weekday-frequency');
 assert.deepEqual(result.changes[0].days.find(d=>d.exercises.length).exercises.map(e=>e.id),['row']);
});

test('pre-cutoff sessions with unclassified exercise detail constrain recovery as unknown, while future completed sessions do not',()=>{
 const input=sample();input.profile={...profile,days:1};
 input.sessions=[{id:'unknown',ownerId:input.ownerId,date:'2026-12-13',status:'completed',exercises:[{id:'legacy'}]}];
 const result=baselineWeek(input);
 assert.deepEqual(result.changes[0].days.find(d=>d.date==='2026-12-14').exercises,[]);
 input.sessions=[{id:'future',ownerId:input.ownerId,date:'2026-12-14',status:'completed',exercises:[{muscles:['row']}]}];
 const future=baselineWeek(input);
 assert.ok(future.changes[0].days.find(d=>d.date==='2026-12-14').exercises.length>0);
});

test('a session with no exercises is active but has no muscle evidence, matching planner fits',()=>{
 const input=sample();input.profile={...profile,days:1};
 input.sessions=[{id:'empty',ownerId:input.ownerId,date:'2026-12-13',status:'completed'}];
 assert.ok(baselineWeek(input).changes[0].days.find(d=>d.date==='2026-12-14').exercises.length>0);
});

test('occupancy uses the planner muscle field rather than catalogue primary muscles',()=>{
 const input=sample();input.profile={...profile,days:1,minutes:10};
 input.sessions=[{id:'other-muscle',ownerId:input.ownerId,date:'2026-12-13',status:'completed',exercises:[{muscles:['other']}]}];
 assert.ok(baselineWeek(input).changes[0].days.find(d=>d.date==='2026-12-14').exercises.length>0);
});

test('occupancy ignores another owner and retains known scheduled commitments',()=>{
 const input=sample();input.profile={...profile,days:1};
 input.sessions=[{id:'foreign',ownerId:'another-owner',date:'2026-12-14',status:'scheduled',exercises:[{muscles:[]}]}];
 assert.ok(baselineWeek(input).changes[0].days.find(d=>d.date==='2026-12-14').exercises.length>0);
 input.sessions=[{id:'commitment',ownerId:input.ownerId,date:'2026-12-14',status:'scheduled',exercises:[{muscles:[]}]}];
 assert.deepEqual(baselineWeek(input).changes[0].days.find(d=>d.date==='2026-12-14').exercises,[]);
});

test('a registration instant before the cutoff keeps the record even when it was updated later',()=>{
 const input=sample();input.profile={...profile,days:1,minutes:10};input.cutoffAt='2026-12-14T00:00:00.000Z';
 input.sessions=[{id:'monday',ownerId:input.ownerId,revision:1,date:'2026-12-07',status:'completed',setIds:['set'],recordedAt:'2026-12-07T18:00:00.000Z',updatedAt:'2026-12-20T00:00:00.000Z'}];
 input.sets=[{id:'set',ownerId:input.ownerId,revision:1,sessionId:'monday',exerciseId:'row',completed:true,recordedAt:'2026-12-07T18:00:00.000Z',updatedAt:'2026-12-20T00:00:00.000Z'}];
 assert.deepEqual(baselineWeek(input,'weekday-frequency').changes[0].days.find(d=>d.exercises.length).exercises.map(e=>e.id),['row']);
 input.sessions[0].recordedAt=input.sets[0].recordedAt='2026-12-14T00:00:00.000Z';input.sessions[0].updatedAt=input.sets[0].updatedAt='2026-12-07T18:00:00.000Z';
 assert.deepEqual(baselineWeek(input,'weekday-frequency').changes[0].days.find(d=>d.exercises.length).exercises.map(e=>e.id),['press']);
});

test('caller occupancy constrains recovery like the experiment audit',()=>{
 const input=sample();input.profile={...profile,days:1,minutes:10};
 assert.ok(baselineWeek(input).changes[0].days.find(d=>d.date==='2026-12-14').exercises.length>0);
 input.occupancy=[{date:'2026-12-13',status:'completed',muscles:['unknown'],exercises:[{id:'history'}]}];
 assert.deepEqual(baselineWeek(input).changes[0].days.find(d=>d.date==='2026-12-14').exercises,[]);
});

test('caller occupancy replaces the occupancy derived from past sessions instead of doubling it',()=>{
 const input=sample();input.profile={...profile,days:1,minutes:10};
 const all=['row','press','squat'];
 input.sessions=['2026-12-09','2026-12-11'].map(date=>({id:date,ownerId:input.ownerId,date,status:'completed',legacyDay:{exercises:[{id:'squat',muscles:all}]}}));
 input.occupancy=input.sessions.map(s=>({date:s.date,status:'completed',muscles:all,exercises:[{id:'history'}]}));
 assert.ok(baselineWeek(input).changes[0].days.find(d=>d.date==='2026-12-14').exercises.length>0);
 input.sessions.push({id:'commitment',ownerId:input.ownerId,date:'2026-12-14',status:'scheduled',exercises:[{muscles:[]}]});
 assert.deepEqual(baselineWeek(input).changes[0].days.find(d=>d.date==='2026-12-14').exercises,[],'future commitments still occupy their day');
});

test('weekday-frequency can rank from caller exposures, one count per session',()=>{
 const input=sample();input.profile={...profile,days:1,minutes:10};
 input.exposures=[
  {date:'2026-12-07',sessionId:'a',exerciseId:'squat'},{date:'2026-12-07',sessionId:'a',exerciseId:'squat'},
  {date:'2026-11-30',sessionId:'b',exerciseId:'row'},{date:'2026-11-23',sessionId:'c',exerciseId:'row'},
  {date:'2026-12-08',sessionId:'d',exerciseId:'press'},{date:'2026-12-14',sessionId:'future',exerciseId:'press'},{date:'2026-12-07',sessionId:'e',exerciseId:null},
 ];
 input.sessions=[{id:'m',ownerId:input.ownerId,date:'2026-12-07',status:'completed',setIds:['x']}];
 input.sets=[{id:'x',ownerId:input.ownerId,sessionId:'m',exerciseId:'press',completed:true}];
 assert.deepEqual(baselineWeek(input,'weekday-frequency').changes[0].days.find(d=>d.exercises.length).exercises.map(e=>e.id),['row']);
});
