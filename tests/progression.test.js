import {test} from 'node:test';
import assert from 'node:assert/strict';
import * as progression from '../src/planning/progression.js';
const history=[1,2,3].map(n=>({exerciseId:'squat',date:`2026-10-${String(n*3).padStart(2,'0')}`,muscles:['legs'],sets:[{done:true,reps:10,kg:40}],targetReps:10}));
test('objective repeated work suggests capped progression and ignores sleep/effort/pain',()=>{
 assert.equal(typeof progression.suggestProgression,'function');
 const constraints={exerciseId:'squat',targetReps:10,baseRevision:2};
 const p=progression.suggestProgression(history,constraints);assert.equal(p.changes[0].planned.kg,42);assert.ok(p.reasons.length);assert.ok(p.ruleLimits);
 assert.deepEqual(progression.suggestProgression(history.map(r=>({...r,effort:10,pain:'knee',sleep:1,feelings:'bad'})),constraints),p);
 assert.deepEqual(progression.suggestProgression([],constraints).changes,[]);
});
test('objective regression, plateau and excessive muscle frequency are explained, never applied',()=>{
 const constraints={exerciseId:'squat',targetReps:10,baseRevision:2};
 const reduced=progression.suggestProgression(history.map(r=>({...r,sets:[{done:true,kg:40,reps:5}]})),constraints);assert.equal(reduced.changes[0].planned.kg,38);assert.match(reduced.reasons.join(' '),/regresión/i);
 const plateau=progression.suggestProgression(history.map(r=>({...r,sets:[{done:true,kg:40,reps:9}]})),constraints);assert.equal(plateau.changes[0].planned.kg,40);assert.match(plateau.reasons.join(' '),/estancamiento/i);
 const frequent=progression.suggestProgression([...history,...history.map((r,i)=>({...r,date:`2026-10-0${i+1}`}))],{...constraints,asOfDate:'2026-10-09',maxMuscleSessions:2});assert.match(frequent.reasons.join(' '),/descarga/i);
});

import {buildTrainingHistory} from '../src/planning/history.js';
import {makePlanningFixture} from './fixtures/planning-history.js';
const evidence=(date,kg=40,reps=10,planned=10)=>({exerciseId:'squat',variant:'bar',machine:null,equipment:null,unit:null,loadMeaning:null,date,sessionId:date,status:'completed',comparable:true,muscles:['legs'],sets:[{id:date,completed:true,planned:{reps:planned,kg},actual:{kg,reps}}]});
const options={exerciseId:'squat',variant:'bar',targetReps:10,asOfDate:'2026-12-12'};
test('R1 machine variants supply references without creating a third comparable session',()=>{
 const fixture=makePlanningFixture('two-machines');const h=buildTrainingHistory(fixture,{ownerId:fixture.ownerId,asOfDate:'2026-12-14'});const before=structuredClone(h);
 const p=progression.suggestProgression(h.exposures,{exerciseId:'row',variant:'seated-cable-row',machine:'cable-row',targetReps:10,asOfDate:'2026-12-14'});
 assert.equal(p.changes.length,0);assert.equal(p.reference.kg,35);assert.deepEqual(p.comparedSessions.map(s=>s.date),['2026-11-23','2026-11-30']);assert.deepEqual(h,before);
});
test('three comparable exposures produce a traceable planned increase before the cutoff',()=>{
 const rows=[evidence('2026-12-01'),evidence('2026-12-05'),evidence('2026-12-10'),evidence('2026-12-12',100)];const before=structuredClone(rows);const p=progression.suggestProgression(rows,options);
 assert.equal(p.action,'progress');assert.equal(p.previousKg,40);assert.equal(p.candidateKg,42);assert.equal(p.changes[0].planned.kg,42);assert.deepEqual(p.comparedSessions.map(s=>s.date),['2026-12-01','2026-12-05','2026-12-10']);assert.deepEqual(rows,before);
 assert.deepEqual(progression.suggestProgression(rows.map(r=>({...r,sleep:1,effort:10,feelings:'bad'})),options),p);
});
test('unknown identity, inconsistent sets, objectives, stale evidence and equipment limits do not invent increases',()=>{
 const rows=[evidence('2026-12-01'),evidence('2026-12-05'),evidence('2026-12-10')];
 assert.equal(progression.suggestProgression(rows,{...options,variant:undefined}).changes.length,0);
 const varied=structuredClone(rows);varied[2].sets.push({id:'extra',completed:true,planned:{kg:20,reps:10},actual:{kg:20,reps:10}});
 assert.equal(progression.suggestProgression(varied,options).changes.length,0);
 const changed=structuredClone(rows);changed[0].sets[0].planned.reps=8;assert.equal(progression.suggestProgression(changed,options).changes.length,0);
 assert.equal(progression.suggestProgression(rows,{...options,asOfDate:'2027-01-15'}).changes.length,0);
 const limited=progression.suggestProgression(rows,{...options,loadIncrement:2.5});assert.equal(limited.candidateKg,40);assert.match(limited.reasons.join(' '),/incremento|material/i);
 const zeros=rows.map(r=>({...r,sets:r.sets.map(s=>({...s,actual:{...s.actual,kg:0},planned:{...s.planned,kg:0}}))}));assert.equal(progression.suggestProgression(zeros,options).candidateKg,0);
});
test('empty R1 evidence returns an explicit empty reference for consumers',()=>{
 const p=progression.suggestProgression([],{...options,historyFormat:'exposures'});assert.equal(p.reference,null);assert.deepEqual(p.comparedSessions,[]);assert.equal(p.candidateKg,null);assert.deepEqual(p.changes,[]);
});
test('changed prescribed loads and missing cutoff cannot generate a progression',()=>{
 const rows=[evidence('2026-12-01'),evidence('2026-12-05'),evidence('2026-12-10')];rows[0].sets[0].planned.kg=30;
 assert.equal(progression.suggestProgression(rows,options).changes.length,0);
 assert.throws(()=>progression.suggestProgression(rows,{...options,asOfDate:undefined}),/date/i);
});
test('partial and unknown-load work counts toward frequency without counting unresolved duplicates',()=>{
 const rows=[evidence('2026-12-06'),evidence('2026-12-08'),evidence('2026-12-10')];
 const partial={...evidence('2026-12-07'),status:'in-progress',comparable:false,sets:[{id:'p',completed:true,planned:{kg:null,reps:null},actual:{kg:null,reps:5}}]};
 const unknown={...evidence('2026-12-09'),exerciseId:'other',status:'completed',comparable:false,sets:[{id:'u',completed:true,planned:{kg:null,reps:null},actual:{kg:null,reps:5}}]};
 const p=progression.suggestProgression([...rows,partial,unknown],options);assert.equal(p.action,'deload');assert.equal(p.candidateKg,36);
 const duplicate={...partial,date:'2026-12-11',sessionId:'duplicate',duplicateUnresolved:true};
 const q=progression.suggestProgression([...rows,partial,duplicate],options);assert.equal(q.action,'progress');
});
test('R1 duplicate warnings exclude the retained ambiguous exposure from frequency',()=>{
 const rows=[evidence('2026-12-06'),evidence('2026-12-08'),evidence('2026-12-10')];
 const partial={...evidence('2026-12-07'),status:'in-progress',comparable:false};const suspect={...evidence('2026-12-09'),status:'in-progress',comparable:false,sessionId:'suspect'};
 const result=progression.suggestProgression({exposures:[...rows,partial,suspect],warnings:[{code:'DUPLICATE_SOURCE',sessionId:'other',otherSessionId:'suspect'}]},options);assert.equal(result.action,'progress');
});
