import test from 'node:test';
import assert from 'node:assert/strict';
import {buildExamples} from '../experiments/planning/dataset.js';
import {makePlanningFixture} from './fixtures/planning-history.js';

function fixture() {
 const s=makePlanningFixture('standard');
 s.timeZone='Europe/Madrid';
 s.sessions=[{id:'past',ownerId:s.ownerId,revision:1,recordedAt:'2026-12-07T20:00:00Z',date:'2026-12-07',status:'completed',setIds:['past-set']}, {id:'future',ownerId:s.ownerId,revision:1,recordedAt:'2026-12-18T20:00:00Z',date:'2026-12-18',status:'completed',setIds:['a','b','c']}];
 s.sets=[{id:'past-set',ownerId:s.ownerId,revision:1,recordedAt:'2026-12-07T20:00:00Z',sessionId:'past',exerciseId:'row',completed:true,actual:{reps:8,kg:0},variant:'cable'}, ...['a','b','c'].map(id=>({id,ownerId:s.ownerId,revision:1,recordedAt:'2026-12-18T20:00:00Z',sessionId:'future',exerciseId:'row',completed:true,actual:{reps:8,kg:20}}))];
 s.coverage=[{date:'2026-12-18',evaluable:true},{date:'2026-12-19',evaluable:false,reason:'INCOMPLETE_IMPORT'}];
 return s;
}

test('future results cannot change candidate inputs, and three sets create one positive',()=>{
 const s=fixture(), before=buildExamples(s,'2026-12-14');
 s.sets[1].actual.kg=99;
 const after=buildExamples(s,'2026-12-14');
 assert.deepEqual(after.X,before.X); assert.deepEqual(after.keys,before.keys);
 assert.equal(before.cutoffAt,'2026-12-13T23:00:00.000Z');
 const index=before.keys.findIndex(k=>k.date==='2026-12-18'&&k.exerciseId==='row');
 assert.equal(before.y[index],1);
 assert.equal(before.actuals.filter(a=>a.date==='2026-12-18'&&a.exerciseId==='row').length,1);
 assert.equal(before.y[before.keys.findIndex(k=>k.date==='2026-12-19')],null);
 assert.equal(before.y[before.keys.findIndex(k=>k.date==='2026-12-18'&&k.exerciseId==='squat')],0);
 assert.ok(before.X.every(row=>row.every(v=>v===null||typeof v==='string'||typeof v==='number')));
});

test('unknown coverage is not a negative and notes never reach output',()=>{
 const s=fixture(); s.coverage=[]; s.profile.note='secret'; s.sessions[0].note='secret';
 const out=buildExamples(s,'2026-12-14');
 assert.equal(out.y[out.keys.findIndex(k=>k.date==='2026-12-18'&&k.exerciseId==='row')],null);
 assert.equal(out.y[out.keys.findIndex(k=>k.date==='2026-12-18'&&k.exerciseId==='squat')],null);
 assert.ok(!JSON.stringify(out).includes('secret'));
 assert.equal(out.coverage.find(d=>d.date==='2026-12-18').evaluable,false);
});

test('explicit cutoff is midnight in the specified zone and the date is Monday',()=>{
 const s=fixture();
 assert.throws(()=>buildExamples(s,'2026-12-15'),RangeError);
 assert.throws(()=>buildExamples(s,'2026-12-14T00:00:00'),RangeError);
 assert.throws(()=>buildExamples(s,'2026-12-14T00:00:00Z'),RangeError);
 assert.equal(buildExamples(s,'2026-12-13T23:00:00Z').cutoffAt,'2026-12-13T23:00:00.000Z');
});

test('known commitments and other accounts do not contaminate inputs',()=>{
 const s=fixture();
 s.sessions.push({id:'fixed',ownerId:s.ownerId,revision:1,recordedAt:'2026-12-10T00:00:00Z',date:'2026-12-16',status:'scheduled',setIds:[],note:'secret'}, {id:'other',ownerId:'another',recordedAt:'2026-12-10T00:00:00Z',date:'2026-12-16',status:'rest',setIds:[]});
 const result=buildExamples(s,'2026-12-14');
 assert.deepEqual(result.fixed,[{date:'2026-12-16',sessionId:'fixed',status:'scheduled'}]);
 assert.ok(!JSON.stringify(result).includes('secret'));
 assert.equal(result.prior.exposures.length,1);
});

test('conflicting or invalid coverage cannot label a day or inject notes',()=>{
 const s=fixture(); s.coverage=[{date:'2026-12-18',evaluable:true},{date:'2026-12-18',evaluable:true},{date:'2026-12-19',evaluable:false,reason:'secret note'}];
 const result=buildExamples(s,'2026-12-14');
 assert.equal(result.coverage[4].reason,'CONFLICTING_COVERAGE');
 assert.equal(result.coverage[5].reason,'COVERAGE_NOT_VERIFIED');
 assert.ok(!JSON.stringify(result).includes('secret note'));
});

test('history features distinguish unavailable comparable measurements',()=>{
 const s=fixture(); s.sets[0].variant=null;
 const out=buildExamples(s,'2026-12-14');
 const row=out.X[out.keys.findIndex(k=>k.date==='2026-12-14'&&k.exerciseId==='row')];
 const get=name=>row[out.featureNames.indexOf(name)];
 assert.equal(get('daysSinceLast'),7); assert.equal(get('sessions7'),1); assert.equal(get('sets7'),1);
 assert.equal(get('lastKg'),null); assert.equal(get('missingKg'),1);
});

test('context from another account cannot change eligibility or features',()=>{
 const s=fixture(); s.dayContexts=[{date:'2026-12-14',ownerId:'another',minutes:0,place:'home'}];
 const result=buildExamples(s,'2026-12-14');
 assert.ok(result.keys.some(k=>k.date==='2026-12-14'));
 assert.equal(result.X[0][result.featureNames.indexOf('minutes')],20);
});

test('explicit contextual variant supplies comparable outcome and trend',()=>{
 const s=fixture(), row=s.catalogue.find(e=>e.id==='row');
 row.sources[0].metadata.variant='cable';
 s.sets[0].planned={reps:8,kg:0};
 s.sessions.unshift({id:'older',ownerId:s.ownerId,revision:1,recordedAt:'2026-11-30T20:00:00Z',date:'2026-11-30',status:'completed',setIds:['older-set']});
 s.sets.unshift({id:'older-set',ownerId:s.ownerId,revision:1,recordedAt:'2026-11-30T20:00:00Z',sessionId:'older',exerciseId:'row',variant:'cable',completed:true,planned:{reps:8,kg:0},actual:{reps:7,kg:0}});
 const out=buildExamples(s,'2026-12-14');
 const index=out.keys.findIndex(k=>k.date==='2026-12-14'&&k.exerciseId==='row');
 assert.equal(out.keys[index].variant,'cable');
 const get=name=>out.X[index][out.featureNames.indexOf(name)];
 assert.equal(get('lastKg'),0); assert.equal(get('missingKg'),0);
 assert.equal(get('lastGoalMet'),1); assert.equal(get('repsTrend'),1);
});

test('foreign coverage and suggested variants do not become evidence',()=>{
 const s=fixture(); s.coverage=[{date:'2026-12-18',ownerId:'another',evaluable:true}];
 s.catalogue.find(e=>e.id==='row').sources[0].metadata.variants=['cable'];
 const result=buildExamples(s,'2026-12-14');
 const index=result.keys.findIndex(k=>k.date==='2026-12-18'&&k.exerciseId==='row');
 assert.equal(result.keys[index].variant,null); assert.equal(result.y[index],null);
});

test('approved cutoff aliases resolve both past features and future actuals',()=>{
 const s=fixture(); s.mappings=[{exerciseId:'row',legacyIds:['old-row']}];
 s.sets.forEach(set=>{set.exerciseId='old-row';});
 s.sets[0].variant=null;
 s.sets.push({id:'extra',ownerId:s.ownerId,revision:1,recordedAt:'2026-12-18T20:00:00Z',sessionId:'future',exerciseId:'outside-catalogue',completed:true,actual:{reps:1,kg:1}});
 s.sessions[1].setIds.push('extra');
 const result=buildExamples(s,'2026-12-14');
 const index=result.keys.findIndex(k=>k.date==='2026-12-18'&&k.exerciseId==='row');
 assert.equal(result.y[index],1);
 assert.ok(result.actuals.some(a=>a.exerciseId==='outside-catalogue'));
 assert.equal(result.X[index][result.featureNames.indexOf('sessions28')],1);
});

test('conflicting set revisions make a covered day unevaluable',()=>{
 const s=fixture(); s.sets.push({...s.sets[1],actual:{reps:2,kg:99}});
 const result=buildExamples(s,'2026-12-14');
 assert.equal(result.coverage.find(d=>d.date==='2026-12-18').evaluable,false);
 assert.equal(result.coverage.find(d=>d.date==='2026-12-18').reason,'CONTRADICTORY');
 assert.ok(result.keys.every((k,i)=>k.date!=='2026-12-18'||result.y[i]===null));
});

test('alias mappings added after cutoff or belonging to another account are ignored',()=>{
 const s=fixture(); s.sets.slice(1).forEach(set=>{set.exerciseId='old-row';});
 s.mappings=[{exerciseId:'row',legacyIds:['old-row'],recordedAt:'2026-12-14T00:00:00Z'},{exerciseId:'row',legacyIds:['old-row'],ownerId:'another'}];
 const result=buildExamples(s,'2026-12-14');
 const index=result.keys.findIndex(k=>k.date==='2026-12-18'&&k.exerciseId==='row');
 assert.equal(result.y[index],0);
 assert.ok(result.actuals.some(a=>a.exerciseId==='old-row'));
});

test('ambiguous alias does not turn unidentified work into a negative',()=>{
 const s=fixture(); s.sets.slice(1).forEach(set=>{set.exerciseId='old-row';});
 s.mappings=[{exerciseId:'row',legacyIds:['old-row']},{exerciseId:'press',legacyIds:['old-row']}];
 const result=buildExamples(s,'2026-12-14');
 assert.equal(result.coverage.find(d=>d.date==='2026-12-18').evaluable,false);
});

test('structured feedback uses candidate history and keeps unknown units and missing values separate', async()=>{
 const {feedbackFeatures}=await import('../experiments/planning/feedback.js');
 const candidate={id:'row',primaryMuscles:['back'],secondaryMuscles:['arms'],zones:['upper']};
 const history=[{date:'2026-12-07',exerciseId:'row',muscles:['back'],effort:7,pain:2,rating:8,difficulty:3,sessionRpe:6,sessionRating:9,compliance:0.75,sets:[{reps:8,kg:20,weight:30,targetReps:10},{reps:10,kg:null,weight:30,targetReps:10}],durationSeconds:120}];
 const out=feedbackFeatures(history,candidate,'2026-12-14',[{date:'2026-12-08',zone:'upper',side:'front',intensity:4}]);
 assert.equal(out.lastExerciseEffort,7); assert.equal(out.lastExercisePain,2); assert.equal(out.lastExerciseRating,8); assert.equal(out.lastExerciseDifficulty,3);
 assert.equal(out.lastSessionRpe,6); assert.equal(out.lastSessionRating,9); assert.equal(out.lastSessionCompliance,0.75);
 assert.equal(out.lastSets,2); assert.equal(out.lastVolumeKg,160); assert.equal(out.lastRawWeight,30); assert.equal(out.lastTargetReps,10);
 assert.equal(out.matchingIssueIntensity,4); assert.equal(out.muscleExposures28,1);
 const empty=feedbackFeatures([],candidate,'2026-12-14');
 assert.equal(empty.lastExerciseEffort,null); assert.equal(empty.lastVolumeKg,null); assert.equal(empty.matchingIssueIntensity,null);
 assert.deepEqual(Object.keys(empty),Object.keys(out));
});

test('dataset feedback excludes foreign, future and unverified records and trusts matching exercise index',()=>{
 const s=fixture();
 s.catalogue.find(e=>e.id==='row').zones=['upper'];
 s.sessions[0].legacyDay={exercises:[{id:'row',effort:7,pain:2,rating:8,difficulty:3,note:'secret'}]};
 Object.assign(s.sessions[0],{effort:6,rating:9,compliance:0.75});
 s.sets[0].exerciseIndex=0; s.sets[0].planned={reps:10,kg:null};
 s.bodyIssues=[{id:'issue',ownerId:s.ownerId,revision:1,recordedAt:'2026-12-08T10:00:00Z',date:'2026-12-08',zone:'upper',side:'front',intensity:4,context:'secret'}, {id:'future-issue',ownerId:s.ownerId,recordedAt:'2026-12-14T00:00:00Z',date:'2026-12-08',zone:'upper',side:'front',intensity:10}, {id:'foreign',ownerId:'another',recordedAt:'2026-12-08T10:00:00Z',date:'2026-12-08',zone:'upper',side:'front',intensity:10}];
 const out=buildExamples(s,'2026-12-14');
 const row=out.X[out.keys.findIndex(k=>k.date==='2026-12-14'&&k.exerciseId==='row')];
 const get=name=>row[out.featureNames.indexOf(name)];
 assert.equal(get('lastExerciseEffort'),7); assert.equal(get('lastSessionRpe'),6); assert.equal(get('matchingIssueIntensity'),4); assert.equal(get('lastVolumeKg'),0);
 assert.ok(!JSON.stringify(out).includes('secret'));
 s.sessions[0].legacyDay.exercises[0].id='other';
 assert.equal(buildExamples(s,'2026-12-14').X[out.keys.findIndex(k=>k.date==='2026-12-14'&&k.exerciseId==='row')][out.featureNames.indexOf('lastExerciseEffort')],null);
});

test('feedback cannot use future or undated observations even when their values change', async()=>{
 const {feedbackFeatures}=await import('../experiments/planning/feedback.js');
 const candidate={id:'row',primaryMuscles:['back'],zones:['upper']};
 const future={date:'2026-12-14',exerciseId:'row',muscles:['back'],effort:10,sets:[{reps:100,kg:100}]};
 const issue={date:'2026-12-14',zone:'upper',side:'front',intensity:10};
 const before=feedbackFeatures([future,{...future,date:'bad'}],candidate,'2026-12-14',[issue,{...issue,date:'bad'}]);
 assert.equal(before.lastExerciseEffort,null); assert.equal(before.lastVolumeKg,null); assert.equal(before.matchingIssueIntensity,null);
});

test('unknown registration and later revisions cannot supply historical feedback',()=>{
 const s=fixture();
 s.sessions[0].legacyDay={exercises:[{id:'row',effort:4}]};
 s.sessions.push({...s.sessions[0],revision:2,recordedAt:'2026-12-14T01:00:00Z',legacyDay:{exercises:[{id:'row',effort:10}]}});
 s.bodyIssues=[{id:'missing',ownerId:s.ownerId,date:'2026-12-07',zone:'upper',side:'front',intensity:10}];
 const out=buildExamples(s,'2026-12-14');
 const index=out.keys.findIndex(k=>k.date==='2026-12-14'&&k.exerciseId==='row');
 assert.equal(out.X[index][out.featureNames.indexOf('lastExerciseEffort')],4);
 assert.equal(out.X[index][out.featureNames.indexOf('matchingIssueIntensity')],null);
});

test('body-zone signals retain allowed pain and work even without candidate zones', async()=>{
 const {feedbackFeatures}=await import('../experiments/planning/feedback.js');
 const result=feedbackFeatures([{date:'2026-12-07',exerciseId:'row',muscles:['espalda'],pain:'espalda',sets:[]}],{id:'row',primaryMuscles:['espalda']},'2026-12-14',[{date:'2026-12-09',zone:'espalda',side:'back',intensity:6}]);
 assert.equal(result.espaldaIssueIntensity,6); assert.equal(result.espaldaIssueDaysAgo,5);
 assert.equal(result.espaldaActivity28,1); assert.equal(result.espaldaCandidate,1); assert.equal(result.espaldaExercisePain,1);
 assert.equal(result.rodillaIssueIntensity,null); assert.equal(result.rodillaCandidate,0);
 const unknown=feedbackFeatures([{date:'2026-12-07',exerciseId:'row',muscles:[],pain:'secret',sets:[]}],{id:'row'},'2026-12-14');
 assert.equal(unknown.espaldaExercisePain,null); assert.equal(unknown.espaldaCandidate,null); assert.ok(!JSON.stringify(unknown).includes('secret'));
});

test('body issue updatedAt is a conservative registration bound without retroprojecting revisions',()=>{
 const s=fixture(); s.sessions[0].legacyDay={exercises:[{id:'row',muscles:['espalda'],pain:'espalda'}]};
 s.bodyIssues=[{id:'issue',ownerId:s.ownerId,revision:0,updatedAt:'2026-12-09T12:00:00Z',zone:'espalda',side:'back',intensity:6},{id:'late',ownerId:s.ownerId,revision:1,updatedAt:'2026-12-14T01:00:00Z',date:'2026-12-01',zone:'espalda',side:'back',intensity:10}];
 const out=buildExamples(s,'2026-12-14'), index=out.keys.findIndex(k=>k.date==='2026-12-14'&&k.exerciseId==='row');
 assert.equal(out.X[index][out.featureNames.indexOf('espaldaIssueIntensity')],6);
 assert.equal(out.X[index][out.featureNames.indexOf('espaldaExercisePain')],1);
 assert.equal(out.X[index][out.featureNames.indexOf('espaldaActivity28')],1);
});

test('body issue epoch envelope marker is not a verified registration time',()=>{
 const s=fixture(); s.bodyIssues=[{id:'placeholder',ownerId:s.ownerId,updatedAt:'1970-01-01T00:00:00.000Z',zone:'espalda',side:'back',intensity:9}];
 const out=buildExamples(s,'2026-12-14');
 assert.ok(out.X.every(row=>row[out.featureNames.indexOf('espaldaIssueIntensity')]===null));
});

test('codo resolves consistently to the brazo body zone',async()=>{
 const {feedbackFeatures}=await import('../experiments/planning/feedback.js');
 const result=feedbackFeatures([{date:'2026-12-07',exerciseId:'row',muscles:['codo'],pain:'codo',sets:[]}],{id:'row',zones:['codo']},'2026-12-14',[{date:'2026-12-09',zone:'codo',side:'front',intensity:5}]);
 assert.equal(result.brazoIssueIntensity,5); assert.equal(result.brazoCandidate,1);
 assert.equal(result.brazoActivity28,1); assert.equal(result.brazoExercisePain,1);
 assert.equal(result.matchingIssueIntensity,5);
});

test('malformed legacy exercises do not prevent extracting safe history',()=>{
 const s=fixture(); s.sessions[0].legacyDay={exercises:{id:'row',effort:7}};
 const result=buildExamples(s,'2026-12-14');
 const index=result.keys.findIndex(k=>k.date==='2026-12-14'&&k.exerciseId==='row');
 assert.equal(result.X[index][result.featureNames.indexOf('lastExerciseEffort')],null);
 assert.equal(result.X[index][result.featureNames.indexOf('lastVolumeKg')],0);
});
