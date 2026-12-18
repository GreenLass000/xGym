import test from 'node:test';
import assert from 'node:assert/strict';
import {buildTrainingHistory} from '../src/planning/history.js';
import {projectDay} from '../src/data/migration.js';
import {createDurationEstimator,summarizeDuration} from '../src/planning/duration.js';

const exercise=(id,extra={})=>({id,targetReps:10,rest:60,statsEvidence:{equipment:['bench','rack']},sets:[{reps:10,kg:null,done:true},{reps:10,kg:null,done:true}],...extra});
function history(days){
 const items=days.map((day,i)=>projectDay({date:`2026-12-${String(i+1).padStart(2,'0')}`,status:'completed',...day},'owner',`session-${i}`,'gym'));
 return buildTrainingHistory({sessions:items.map(x=>x.session),sets:items.flatMap(x=>x.sets)},{ownerId:'owner',asOfDate:'2026-12-14'});
}
const target=()=>exercise('row',{statsEvidence:{equipment:['rack','bench']}});

test('uses the median of one observation per comparable session and apportions mixed sessions',()=>{
 const evidence=history([{elapsed:300,exercises:[exercise('row')]},{elapsed:900,exercises:[exercise('row'),exercise('squat')]},{elapsed:1200,exercises:[exercise('row')]}]);
 const estimate=createDurationEstimator(evidence,'2026-12-14')(target(),'gym');
 assert.deepEqual(estimate,{seconds:450,sampleCount:3,apportioned:true});
});

test('falls back when identity, volume, place, date or recorded timing is incompatible',()=>{
 const evidence=history([{elapsed:300,exercises:[exercise('row',{variant:'other'})]},{elapsed:400,exercises:[exercise('row',{machine:'cable'})]},{elapsed:500,exercises:[exercise('row',{rest:90})]},{elapsed:600,exercises:[exercise('row',{targetReps:8})]},{elapsed:700,exercises:[exercise('row',{sets:[{reps:10,kg:null,done:true}]})]},{elapsed:0,plannedMinutes:30,exercises:[exercise('row')]}]);
 const estimate=createDurationEstimator(evidence,'2026-12-14');
 assert.deepEqual(estimate(target(),'gym'),{seconds:600,sampleCount:0,apportioned:false});
 assert.deepEqual(createDurationEstimator(history([{elapsed:300,exercises:[exercise('row')]}]),'2026-12-01')(target(),'gym'),{seconds:600,sampleCount:0,apportioned:false});
 assert.deepEqual(estimate(target(),'home'),{seconds:600,sampleCount:0,apportioned:false});
 assert.deepEqual(estimate(exercise('row',{statsEvidence:{equipment:['other']}}),'gym'),{seconds:600,sampleCount:0,apportioned:false});
});

test('summarizes seconds with one upward rounding and a readable explanation',()=>{
 const result=summarizeDuration([{seconds:61,sampleCount:1,apportioned:true},{seconds:60,sampleCount:0,apportioned:false}]);
 assert.equal(result.plannedMinutes,3);
 assert.match(result.reason,/historial/i);
 assert.match(result.reason,/repartido el tiempo/i);
 assert.match(result.reason,/1 minuto/i);
 assert.match(result.reason,/regla/i);
});

test('requires matching equipment and place even when other evidence matches',()=>{
 const evidence=history([{elapsed:300,exercises:[exercise('row')]}]);
 const estimate=createDurationEstimator(evidence,'2026-12-14');
 assert.equal(estimate(exercise('row',{statsEvidence:{equipment:['other']}}),'gym').sampleCount,0);
 assert.equal(estimate(target(),'home').sampleCount,0);
 assert.deepEqual(estimate(target(),'gym'),{seconds:300,sampleCount:1,apportioned:false});
});

test('uses the mean of the middle two observations for an even median',()=>{
 const evidence=history([{elapsed:240,exercises:[exercise('row')]},{elapsed:360,exercises:[exercise('row')]}]);
 assert.deepEqual(createDurationEstimator(evidence,'2026-12-14')(target(),'gym'),{seconds:300,sampleCount:2,apportioned:false});
});


test('avoids rounding a fractional allocation above its exact minute',()=>{
 const result=summarizeDuration([{seconds:10.000000000000002,sampleCount:1,apportioned:true},{seconds:50.00000000000001,sampleCount:1,apportioned:true}]);
 assert.equal(result.plannedMinutes,1);
});

test('accepts legacy display equipment when structured equipment is absent',()=>{
 const evidence=history([{elapsed:300,exercises:[exercise('row')]}]);
 const legacy=exercise('row'); delete legacy.statsEvidence; legacy.equipment='rack, bench';
 assert.deepEqual(createDurationEstimator(evidence,'2026-12-14')(legacy,'gym'),{seconds:300,sampleCount:1,apportioned:false});
});

test('matches historical source equipment before other historical equipment evidence',()=>{
 const row=exercise('row',{sourceEquipment:['cable'],statsEvidence:{equipment:['dumbbell']}});
 const evidence=history([{elapsed:120,exercises:[row]}]);
 assert.deepEqual(evidence.exposures[0].equipment,['dumbbell']);
 assert.deepEqual(createDurationEstimator(evidence,'2026-12-14')(row,'gym'),{seconds:120,sampleCount:1,apportioned:false});
});

test('does not compare different known load meanings or load units',()=>{
 const row=exercise('row',{loadMeaning:'assistance',loadUnit:'kg'});
 const estimate=createDurationEstimator(history([{elapsed:120,exercises:[row]}]),'2026-12-14');
 assert.deepEqual(estimate(exercise('row',{loadMeaning:'added',unit:'kg'}),'gym'),{seconds:600,sampleCount:0,apportioned:false});
 assert.deepEqual(estimate(exercise('row',{loadMeaning:'assistance',unit:'lb'}),'gym'),{seconds:600,sampleCount:0,apportioned:false});
 assert.deepEqual(estimate(exercise('row',{loadMeaning:'assistance',unit:'kg'}),'gym'),{seconds:120,sampleCount:1,apportioned:false});
});

test('separates sets with different load meanings within a session',()=>{
 const first=exercise('row',{loadMeaning:'assistance',unit:'kg'});
 const second=exercise('row',{loadMeaning:'added',unit:'kg'});
 const estimate=createDurationEstimator(history([{elapsed:400,exercises:[first,second]}]),'2026-12-14');
 assert.deepEqual(estimate(first,'gym'),{seconds:200,sampleCount:1,apportioned:true});
});
