import test from 'node:test';
import assert from 'node:assert/strict';
import {rankWeeks} from '../src/planning/ranking.js';
import {baselineWeek} from '../experiments/planning/baseline.js';
import {makePlanningFixture} from './fixtures/planning-history.js';
import {addDays,distance,proposeWeek,RULE_LIMITS} from '../src/planning/planner.js';
import {buildTrainingHistory} from '../src/planning/history.js';

const startDate='2026-12-14';
const exercise=(id,pattern,muscle)=>({id,name:id,pattern,primaryMuscles:[muscle],secondaryMuscles:[],equipment:['rack'],videos:[{id:`video:${id}`} ]});
const candidates=[exercise('push','push','chest'),exercise('pull','pull','back'),exercise('legs','legs','legs')];
const profile={ownerId:'synthetic-owner',days:2,minutes:20,place:'gym',goal:'strength',equipment:['rack'],restrictions:[]};
const rows=(catalogue=candidates)=>Array.from({length:7},(_,i)=>({date:addDays(startDate,i),eligible:catalogue,excluded:[]}));
const rank=(catalogue,sessions=[],dailyWork=[])=>rankWeeks(rows(catalogue),{exposures:[],dailyWork},{profile,startDate,sessions});
const planned=result=>result.primary.days.filter(day=>day.exercises.length&&!day.preserved);
function replayMetrics(proposal,{profile,startDate,historySessions=[],evidence={exposures:[]},reference=false}){
 const days=proposal.changes[0].days,generated=days.filter(day=>day.exercises.length&&!day.preserved),metrics={
  sessions:generated.length,movements:generated.reduce((n,day)=>n+day.exercises.length,0),minutes:generated.reduce((n,day)=>n+day.plannedMinutes,0),
  objectives:[...new Set(generated.flatMap(day=>day.exercises.map(item=>item.pattern??item.group).filter(Boolean)))].sort(),
  dateViolations:0,capacityViolations:0,profileViolations:0,recoveryViolations:0,frequencyViolations:0,unsupportedLoadIncreases:0,
 };
 const validEnd=addDays(startDate,7),seenDates=new Set();
 for(const day of days){if(day.date<startDate||day.date>=validEnd||seenDates.has(day.date))metrics.dateViolations++;else seenDates.add(day.date);}
 metrics.profileViolations+=Number(generated.length>profile.days);
 for(const day of generated){
  const minutes=reference?day.exercises.length*RULE_LIMITS.minutesPerMovement:day.plannedMinutes;
  metrics.capacityViolations+=Number(day.exercises.length>RULE_LIMITS.maxMovements||!Number.isFinite(minutes)||minutes<0||minutes>(profile.dayContexts?.[day.date]?.minutes??profile.minutes));
  const availability=[profile,profile.availability,profile.dayContexts?.[day.date]].filter(Boolean);
  metrics.profileViolations+=Number(availability.some(context=>context.blockedDates?.includes(day.date)||(Array.isArray(context.availableDates)&&!context.availableDates.includes(day.date))));
  const markers=day.exercises.map(item=>item.pattern??item.group??item.id);
  metrics.profileViolations+=Number(new Set(markers).size!==markers.length);
  for(const item of day.exercises){
   const required=item.statsEvidence?.equipment??[];
   metrics.profileViolations+=Number(required.some(value=>value!=='bodyweight'&&!(profile.equipment??[]).includes(value)));
   const restrictions=profile.restrictions??[];
   metrics.profileViolations+=Number(restrictions.some(value=>[item.id,item.pattern,item.group,...(item.muscles??[])].includes(value)));
   const compared=item.progression?.comparedSessions?.length??0;
   metrics.unsupportedLoadIncreases+=Number(item.progression?.action==='progress'&&compared<3);
   metrics.unsupportedLoadIncreases+=(item.sets??[]).filter(set=>(set.planned?.kg??set.kg??0)>0&&compared===0).length;
  }
 }
 const byDateAndMuscle=new Map();
 const addOccurrence=(date,muscles,isGenerated)=>{
  for(const muscle of new Set(muscles??[])){
   const key=`${date}\u0000${muscle}`,prior=byDateAndMuscle.get(key);
   byDateAndMuscle.set(key,{date,muscle,isGenerated:isGenerated||prior?.isGenerated===true});
  }
 };
 for(const session of historySessions)addOccurrence(session.date,(session.exercises??[]).flatMap(exercise=>exercise.muscles??[]),false);
 for(const day of generated)addOccurrence(day.date,day.exercises.flatMap(item=>item.muscles??[]),true);
 const occurrences=[...byDateAndMuscle.values()];
 for(const [index,current] of occurrences.entries())for(const other of occurrences.slice(index+1))if(current.muscle===other.muscle&&(current.isGenerated||other.isGenerated)&&Math.abs(distance(current.date,other.date))<RULE_LIMITS.minRecoveryDays)metrics.recoveryViolations++;
 for(const muscle of new Set(occurrences.map(item=>item.muscle))){
  const entries=occurrences.filter(item=>item.muscle===muscle);
  for(const entry of entries.filter(item=>item.isGenerated))metrics.frequencyViolations+=Number(entries.filter(other=>distance(entry.date,other.date)>=0&&distance(entry.date,other.date)<7).length>RULE_LIMITS.maxMuscleSessions);
 }
 return metrics;
}
function protectedProjectionChanges(proposal,sessions){
 const days=proposal.changes[0].days;
 return sessions.filter(session=>{
  const projected=days.find(day=>day.date===session.date&&day.preserved===true);
  if(!projected)return true;
  if(session.status==='rest')return projected.exercises.length!==0;
  const expected=(session.exercises??[]).map(item=>item.id).sort(),actual=projected.exercises.map(item=>item.id).sort();
  return JSON.stringify(actual)!==JSON.stringify(expected);
 }).length;
}

test('replay accepts a short history-based session while detecting an exceeded budget',()=>{
 const short={changes:[{days:[{date:startDate,plannedMinutes:6,exercises:[{id:'push',pattern:'push',muscles:['chest'],sets:[]}]}]}]};
 const shortProfile={...profile,minutes:8};
 assert.equal(replayMetrics(short,{profile:shortProfile,startDate}).capacityViolations,0);
 short.changes[0].days[0].plannedMinutes=9;
 assert.equal(replayMetrics(short,{profile:shortProfile,startDate}).capacityViolations,1);
 short.changes[0].days[0].plannedMinutes=NaN;
 assert.equal(replayMetrics(short,{profile:shortProfile,startDate}).capacityViolations,1);
 delete short.changes[0].days[0].plannedMinutes;
 assert.equal(replayMetrics(short,{profile:shortProfile,startDate}).capacityViolations,1);
});

test('frozen reference checks its fixed movement cost rather than its profile-sized day field',()=>{
 const reference={changes:[{days:[{date:startDate,plannedMinutes:20,exercises:[{id:'push',pattern:'push',muscles:['chest'],sets:[]}]}]}]};
 assert.equal(replayMetrics(reference,{profile:{...profile,minutes:10},startDate,reference:true}).capacityViolations,0);
});

test('synthetic replay is deterministic when the catalogue order is reversed',()=>{
 const forward=rank(candidates),reverse=rank([...candidates].reverse());
 assert.deepEqual(forward,reverse);
});

test('replay obeys weekly session and per-day minute limits',()=>{
 const result=rank(candidates),days=planned(result);
 assert.ok(days.length<=profile.days);
 for(const day of days){assert.ok(day.exercises.length<=RULE_LIMITS.maxMovements);assert.ok(day.plannedMinutes<=profile.minutes);}
 assert.ok(days.every(day=>new Set(day.exercises.map(item=>item.pattern)).size===day.exercises.length));
});

test('future synthetic outcomes do not alter an already reconstructed week',()=>{
 const before=rank(candidates);
 const futureOutcome={date:'2026-12-18',muscles:['legs'],exercises:[{id:'legs'}]};
 const after=rank(candidates,[],[futureOutcome]);
 assert.deepEqual(after,before);
});

test('a protected session is preserved byte for byte and excluded from generated work',()=>{
 const fixed={id:'protected',ownerId:profile.ownerId,date:startDate,status:'completed',title:'synthetic protected',plannedMinutes:10,exercises:[{id:'push',name:'push',muscles:['chest'],sets:[{kg:20,reps:8,done:true}]}]};
 const input=structuredClone(fixed),result=rank(candidates,[fixed]),preserved=result.primary.days.find(day=>day.date===startDate);
 assert.deepEqual(fixed,input,'replay never mutates the protected source session');
 assert.deepEqual(preserved.exercises.map(({id,name,muscles})=>({id,name,muscles})),fixed.exercises.map(({id,name,muscles})=>({id,name,muscles})));
 assert.equal(preserved.preserved,true);
 assert.ok(planned(result).length<=profile.days-1);
});

test('P2 reference and current engine replay report concrete synthetic metrics',t=>{
 const fixture=makePlanningFixture('standard'),before=structuredClone(fixture);
 const baselineStart=performance.now();const result=baselineWeek(fixture,'catalogue-order');const baselineMs=performance.now()-baselineStart;
 const engineStart=performance.now();const current=proposeWeek(fixture.profile,fixture.catalogue,[],fixture.startDate);const engineMs=performance.now()-engineStart;
 assert.equal(fixture.ownerId,'synthetic-owner');
 assert.deepEqual(fixture,before);
 assert.equal(result.changes[0].days.length,7);
 assert.equal(current.changes[0].days.length,7);
 assert.ok(Number.isFinite(baselineMs)&&baselineMs>=0);
 assert.ok(Number.isFinite(engineMs)&&engineMs>=0);
 const referenceMetrics=replayMetrics(result,{profile:fixture.profile,startDate:fixture.startDate,reference:true}),currentMetrics=replayMetrics(current,{profile:fixture.profile,startDate:fixture.startDate});
 const overlap=result.changes[0].days.flatMap(day=>day.exercises.map(item=>`${day.date}:${item.id}`)).filter(key=>current.changes[0].days.some(day=>day.exercises.some(item=>`${day.date}:${item.id}`===key))).length;
 assert.deepEqual(referenceMetrics,{sessions:2,movements:4,minutes:40,objectives:['press','row'],dateViolations:0,capacityViolations:0,profileViolations:0,recoveryViolations:0,frequencyViolations:0,unsupportedLoadIncreases:0});
 assert.deepEqual(currentMetrics,{sessions:2,movements:3,minutes:30,objectives:['press','row','squat'],dateViolations:0,capacityViolations:0,profileViolations:0,recoveryViolations:0,frequencyViolations:0,unsupportedLoadIncreases:0});
 assert.equal(overlap,2);
 const protectedSession={id:'fixed',ownerId:fixture.ownerId,date:fixture.startDate,status:'scheduled',title:'synthetic fixed',plannedMinutes:10,exercises:[{id:'press',name:'press',muscles:['chest'],sets:[{kg:20,reps:8,done:true}]}]},protectedSets=[{id:'fixed-set',ownerId:fixture.ownerId,sessionId:'fixed',completed:true,planned:{kg:20,reps:8},actual:{kg:20,reps:8}}];
 const referenceInput={...structuredClone(fixture),sessions:[structuredClone(protectedSession)],sets:structuredClone(protectedSets)};
 const currentInput={...structuredClone(fixture),sessions:[structuredClone(protectedSession)],sets:structuredClone(protectedSets)};
 const referenceInputBefore=structuredClone({sessions:referenceInput.sessions,sets:referenceInput.sets}),currentInputBefore=structuredClone({sessions:currentInput.sessions,sets:currentInput.sets});
 const protectedReference=baselineWeek(referenceInput,'catalogue-order'),protectedCurrent=proposeWeek(currentInput.profile,currentInput.catalogue,currentInput.sessions,currentInput.startDate);
 const protectedMetrics={referenceProjectionChanges:protectedProjectionChanges(protectedReference,referenceInput.sessions),currentProjectionChanges:protectedProjectionChanges(protectedCurrent,currentInput.sessions),referenceSourceMutations:Number(JSON.stringify({sessions:referenceInput.sessions,sets:referenceInput.sets})!==JSON.stringify(referenceInputBefore)),currentSourceMutations:Number(JSON.stringify({sessions:currentInput.sessions,sets:currentInput.sets})!==JSON.stringify(currentInputBefore))};
 assert.deepEqual(protectedMetrics,{referenceProjectionChanges:1,currentProjectionChanges:0,referenceSourceMutations:0,currentSourceMutations:0});
 t.diagnostic(`synthetic strategy metrics: ${JSON.stringify({reference:referenceMetrics,current:currentMetrics,exactDayExerciseOverlap:overlap,protectedMetrics,baselineMs,engineMs})}`);
 assert.deepEqual(result.changes[0].days.filter(day=>day.exercises.length).map(day=>({date:day.date,exerciseIds:day.exercises.map(item=>item.id)})),fixture.expected.week);
 // Keep objective coverage and divergence observable without treating historical
 // agreement as evidence of training benefit.
 const referenceKeys=result.changes[0].days.flatMap(day=>day.exercises.map(item=>`${day.date}:${item.id}`));
 const currentKeys=current.changes[0].days.flatMap(day=>day.exercises.map(item=>`${day.date}:${item.id}`));
 assert.equal(referenceKeys.filter(key=>currentKeys.includes(key)).length,2);
});

test('unsubstantiated history never creates a load increase in a calendar recommendation',()=>{
 const result=rank(candidates);
 for(const day of result.primary.days)for(const item of day.exercises){
  assert.equal(item.kg,undefined);
  for(const set of item.sets??[])assert.equal(set.kg,null);
 }
});

test('reconstructs evidence at three synthetic Monday cutoffs and flags missing historical versions as partial',t=>{
 const fixture=makePlanningFixture('two-machines');
 for(const session of fixture.sessions)session.recordedAt=`${session.date}T18:30:00.000Z`;
 for(const set of fixture.sets)set.recordedAt=`${fixture.sessions.find(session=>session.id===set.sessionId).date}T18:00:00.000Z`;
 for(const source of fixture.revisions)source.recordedAt='2026-11-23T18:00:00.000Z';
 const cutoffs=['2026-11-30','2026-12-07','2026-12-14'];
 const replay=cutoffs.map(asOfDate=>{
  const cutoffAt=`${addDays(asOfDate,-1)}T23:00:00.000Z`,snapshot=structuredClone(fixture);
  snapshot.sessions=snapshot.sessions.filter(session=>session.date<asOfDate);
  snapshot.sets=snapshot.sets.filter(set=>snapshot.sessions.some(session=>session.id===set.sessionId));
  snapshot.revisions=snapshot.revisions.filter(source=>snapshot.sessions.some(session=>session.id===source.sessionId));
  if(asOfDate!=='2026-11-30')delete snapshot.sets.find(set=>set.id==='set:cable-b').recordedAt;
  const history=buildTrainingHistory(snapshot,{ownerId:fixture.ownerId,asOfDate,cutoffAt});
  const historySessions=history.dailyWork.map(day=>({id:`history:${day.date}`,ownerId:fixture.ownerId,date:day.date,status:'completed',exercises:history.exposures.filter(exposure=>exposure.date===day.date).map(exposure=>({id:exposure.exerciseId,muscles:exposure.muscles}))}));
  const forecast={...snapshot,profile:{...snapshot.profile,days:2,minutes:20},startDate:asOfDate,cutoffAt};
  const baselineStart=performance.now(),reference=baselineWeek(forecast,'weekday-frequency'),baselineMs=performance.now()-baselineStart;
  const engineStart=performance.now(),current=proposeWeek(forecast.profile,forecast.catalogue,historySessions,asOfDate,history),engineMs=performance.now()-engineStart;
  const partial=history.warnings.some(w=>w.code==='UNKNOWN_RECORDED_AT');
  const comparisonSessions=historySessions;
  return {asOfDate,exposureCount:history.exposures.length,latestDate:history.exposures.at(-1)?.date??null,partial,strictComparison:!partial,reference:replayMetrics(reference,{profile:forecast.profile,startDate:asOfDate,historySessions:comparisonSessions,evidence:history,reference:true}),current:replayMetrics(current,{profile:forecast.profile,startDate:asOfDate,historySessions:comparisonSessions,evidence:history}),baselineMs,engineMs};
 });
 assert.deepEqual(replay.map(({asOfDate,exposureCount,latestDate,partial,strictComparison})=>({asOfDate,exposureCount,latestDate,partial,strictComparison})),[
  {asOfDate:'2026-11-30',exposureCount:1,latestDate:'2026-11-23',partial:false,strictComparison:true},
  {asOfDate:'2026-12-07',exposureCount:1,latestDate:'2026-11-23',partial:true,strictComparison:false},
  {asOfDate:'2026-12-14',exposureCount:2,latestDate:'2026-12-07',partial:true,strictComparison:false},
 ]);
 for(const run of replay){
  const current=run.current;
  assert.deepEqual({dateViolations:current.dateViolations,capacityViolations:current.capacityViolations,profileViolations:current.profileViolations,recoveryViolations:current.recoveryViolations,frequencyViolations:current.frequencyViolations,unsupportedLoadIncreases:current.unsupportedLoadIncreases},{dateViolations:0,capacityViolations:0,profileViolations:0,recoveryViolations:0,frequencyViolations:0,unsupportedLoadIncreases:0});
  for(const strategy of ['reference','current'])for(const counter of ['dateViolations','capacityViolations','profileViolations','recoveryViolations','frequencyViolations','unsupportedLoadIncreases'])assert.ok(Number.isInteger(run[strategy][counter])&&run[strategy][counter]>=0,`${run.asOfDate} ${strategy} ${counter} is a concrete count`);
 }
 t.diagnostic(`Monday-by-Monday replay: ${JSON.stringify(replay)}`);
});

test('proposeWeek reports review progression and never increments planned load without evidence',()=>{
 const fixture=makePlanningFixture('standard');
 const proposal=proposeWeek(fixture.profile,fixture.catalogue,[],fixture.startDate);
 const exerciseRows=proposal.changes[0].days.flatMap(day=>day.exercises);
 const metrics={suggestions:exerciseRows.length,reviewActions:exerciseRows.filter(item=>item.progression?.action==='review').length,progressActions:exerciseRows.filter(item=>item.progression?.action==='progress').length,positivePlannedLoads:exerciseRows.flatMap(item=>item.sets).filter(set=>(set.planned?.kg??set.kg??0)>0).length};
 assert.deepEqual(metrics,{suggestions:3,reviewActions:3,progressActions:0,positivePlannedLoads:0});
});
