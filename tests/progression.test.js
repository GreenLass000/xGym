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
