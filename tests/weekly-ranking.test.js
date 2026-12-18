import test from 'node:test';
import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import {addDays,distance,fits} from '../src/planning/planner.js';

const start='2026-12-14';
const exercise=(id,pattern,muscle)=>({id,name:id,pattern,primaryMuscles:[muscle],secondaryMuscles:[],equipment:[],videos:[{id:'v'}]});
const a=exercise('a','push','chest'), b=exercise('b','pull','back');
const input=(list=[a,b])=>Array.from({length:7},(_,i)=>({date:addDays(start,i),eligible:list,excluded:[]}));
const settings={startDate:start,profile:{days:2,minutes:10,place:'gym',equipment:[],restrictions:[]},sessions:[]};

test('rankWeeks exists and avoids recent work while finding two valid dates',async()=>{
 let rank; try {({rankWeeks:rank}=await import('../src/planning/ranking.js'));} catch {}
 assert.equal(typeof rank,'function');
 const result=rank(input(),{exposures:[],dailyWork:[{date:'2026-12-13',muscles:['chest']}]},settings);
 const days=result.primary.days.filter(d=>d.exercises.length);
 assert.equal(days.length,2);
 assert.notEqual(days.find(d=>d.date===start)?.exercises[0].id,'a');
 assert.ok(result.alternatives.length<=2);
});

test('ranking is deterministic across catalogue order and preserves fixed days',async()=>{
 const {rankWeeks}=await import('../src/planning/ranking.js');
 const session={id:'fixed',date:start,status:'completed',exercises:[{id:'a',muscles:['chest']}],note:'secret'};
 const options={...settings,sessions:[session]};
 const one=rankWeeks(input(),{exposures:[],dailyWork:[]},options);
 const two=rankWeeks(input([b,a]),{exposures:[],dailyWork:[]},options);
 assert.deepEqual(one,two);
 assert.equal(one.primary.days.find(d=>d.date===start).preserved,true);
 assert.equal(one.primary.days.filter(d=>d.exercises.length).length,2);
 assert.ok(!JSON.stringify(one).includes('secret'));
});

test('public planner uses daily eligibility and supplies alternatives without changing the source',async()=>{
 const {proposeWeek}=await import('../src/planning/planner.js');
 const {exercises,profile}=await import('./fixtures/planning.js');
 const catalogue=exercises(),before=structuredClone(catalogue);
 const result=proposeWeek({...profile,days:2,minutes:10,blockedDates:[start]},catalogue,[],start);
 assert.equal(result.changes[0].days.find(d=>d.date===start).exercises.length,0);
 assert.equal(result.changes[0].days.filter(d=>d.exercises.length).length,2);
 assert.ok(result.alternatives.length>0);
 assert.deepEqual(catalogue,before);
});

test('large catalogues retain a preferred exercise and pass the actual date to the scorer',async()=>{
 const {rankWeeks}=await import('../src/planning/ranking.js');
 const catalogue=Array.from({length:80},(_,i)=>exercise(`e${String(i).padStart(3,'0')}`,'push','chest'));
 const seen=[];const profile={...settings.profile,days:1,preferredExerciseIds:['e079']};
 const result=rankWeeks(input(catalogue),{exposures:[],dailyWork:[]},{...settings,profile,scoreCandidate:(ex,date)=>{seen.push(date);return ex.id==='e079'?1:0;}});
 assert.equal(result.primary.days.flatMap(d=>d.exercises)[0].id,'e079');
 assert.ok(seen.length&&seen.every(d=>/^2026-12-\d\d$/.test(d)));
});

test('an exhausted quota preserves a fixed session without offering an empty alternative',async()=>{
 const {rankWeeks}=await import('../src/planning/ranking.js');
 const fixed={id:'fixed',date:start,status:'completed',setIds:['one']};
 const result=rankWeeks(input(),{exposures:[],dailyWork:[]},{...settings,profile:{...settings.profile,days:1},sessions:[fixed]});
 assert.equal(result.primary.days.find(d=>d.date===start).preserved,true);
 assert.equal(result.alternatives.length,0);
 assert.equal(result.unfilled,0);
});

test('planner applies explicit source variant progression to primary and alternative planned sets',async()=>{
 const {proposeWeek}=await import('../src/planning/planner.js');
 const {exercises,profile}=await import('./fixtures/planning.js');
 const catalogue=exercises().slice(0,1);catalogue[0].sources[0].metadata={...catalogue[0].sources[0].metadata,variant:'rack-v1',unit:'kg',loadMeaning:'total'};
 const exposures=['2026-11-20','2026-11-27','2026-12-04'].map((date,i)=>({date,sessionId:`s${i}`,exerciseId:catalogue[0].id,variant:'rack-v1',machine:null,equipment:['rack'],unit:'kg',loadMeaning:'total',status:'completed',comparable:true,muscles:[catalogue[0].id],sets:[{id:`set${i}`,planned:{kg:20,reps:8},actual:{kg:20,reps:8},completed:true}]}));
 const result=proposeWeek({...profile,days:1,minutes:10},catalogue,[],start,{exposures,dailyWork:[],warnings:[]});
 for(const option of [{days:result.changes[0].days},...result.alternatives]){
  const movement=option.days.flatMap(d=>d.exercises)[0];
  assert.equal(movement.variant,'rack-v1');assert.equal(movement.progression.action,'progress');
  assert.equal(movement.sets[0].planned.kg,21);assert.equal(movement.sets[0].kg,null);
 }
});

test('a protected rest blocks its date while a completed session consumes one slot',async()=>{
 const {rankWeeks}=await import('../src/planning/ranking.js');
 const fixed={id:'fixed',date:start,status:'completed',exercises:[{id:'a',muscles:['chest']}]};
 const rest={id:'rest',date:addDays(start,2),status:'rest',exercises:[]};
 const result=rankWeeks(input(),{exposures:[],dailyWork:[]},{...settings,profile:{...settings.profile,days:3},sessions:[fixed,rest]});
 assert.equal(result.primary.days.find(d=>d.date===rest.date).exercises.length,0);
 assert.equal(result.primary.days.filter(d=>d.exercises.length).length,3);
});

test('progression service uses the account history and exact variant instead of legacy aggregate',async()=>{
 const {makePlanningFixture}=await import('./fixtures/planning-history.js');
 const {createPlanningService}=await import('../src/planning/proposals.js');
 const f=makePlanningFixture('two-machines');
 const entities=[...f.sessions.map(value=>({collection:'workoutSessions',value})),...f.sets.map(value=>({collection:'workoutSets',value})),...f.revisions.map(value=>({collection:'sourceRecords',value}))];
 const before=structuredClone(entities);
 const service=createPlanningService({ownerId:f.ownerId,library:{recommendable:()=>f.catalogue,resolveExerciseId:id=>id},newId:()=> 'preview:test',currentState:()=>null,transact:async builder=>{const tx=await builder({entities:structuredClone(entities)});return tx.result(tx.changes.map(c=>c.record));}});
 const result=await service.suggestProgression({exerciseId:'row',variant:'seated-cable-row',machine:'cable-row',targetReps:10,asOfDate:start});
 assert.equal(result.comparedSessions.length,2);
 assert.equal(result.action,'review');assert.deepEqual(result.changes,[]);
 assert.deepEqual(entities,before);
});

test('recent comparable evidence changes the selected exercise, independently of catalogue order',async()=>{
 const {rankWeeks}=await import('../src/planning/ranking.js');
 const c={...a,id:'c',variant:'v'},d={...a,id:'d',variant:'v'};
 const options={...settings,profile:{...settings.profile,days:1}};
 const history=id=>({dailyWork:[],exposures:[{exerciseId:id,variant:'v',equipment:[],date:'2026-12-01',comparable:true}]});
 const first=rankWeeks(input([c,d]),history('c'),options);
 const second=rankWeeks(input([d,c]),history('d'),options);
 assert.equal(first.primary.days.flatMap(x=>x.exercises)[0].id,'c');
 assert.equal(second.primary.days.flatMap(x=>x.exercises)[0].id,'d');
});

test('a twelve-week block stays within the requested civil calendar across clock changes',async()=>{
 const {proposeBlock}=await import('../src/planning/planner.js');
 const {exercises,profile}=await import('./fixtures/planning.js');
 const result=proposeBlock({...profile,days:2,minutes:10},exercises(),[],'2026-03-23',12);
 const days=result.changes[0].days;
 assert.equal(days.length,84);assert.equal(days.at(-1).date,'2026-06-14');
 assert.equal(new Set(days.map(d=>d.date)).size,84);
});

test('a fixed session with unavailable muscle identity conservatively blocks adjacent work',async()=>{
 const {rankWeeks}=await import('../src/planning/ranking.js');
 const result=rankWeeks(input([a]),{exposures:[],dailyWork:[]},{...settings,sessions:[{id:'unknown',date:'2026-12-13',status:'completed',setIds:['one']}]});
 assert.equal(result.primary.days.find(d=>d.date===start).exercises.length,0);
});

test('bounded combinations still cover patterns absent from the fixed session',async()=>{
 const {rankWeeks}=await import('../src/planning/ranking.js');
 const catalogue=Array.from({length:12},(_,i)=>exercise(`e${String(i).padStart(2,'0')}`,`p${i}`,`m${i}`));
 const fixed={id:'fixed',date:start,status:'completed',exercises:catalogue.slice(0,9).map(e=>({id:e.id,pattern:e.pattern,muscles:['other']}))};
 const result=rankWeeks(input(catalogue),{exposures:[],dailyWork:[]},{...settings,profile:{...settings.profile,days:2,minutes:50},sessions:[fixed]});
 const selected=result.primary.days.filter(d=>!d.preserved).flatMap(d=>d.exercises);
 assert.equal(selected.length,3);assert.ok(selected.every(e=>Number(e.id.slice(1))>=9));
});

test('continuity requires matching explicit machine and load semantics',async()=>{
 const {rankWeeks}=await import('../src/planning/ranking.js');
 const c={...a,id:'c',variant:'v'},d={...a,id:'d',variant:'v',machine:'machine-one'};
 const options={...settings,profile:{...settings.profile,days:1}};
 const onMachine=machine=>({exerciseId:'d',variant:'v',machine,equipment:[],date:'2026-12-01',comparable:true});
 // Ambos comparten el mismo martes habitual: solo la continuidad comparable puede separarlos.
 const sameWeekday={exerciseId:'c',date:'2026-12-01'};
 const first=exposures=>rankWeeks(input([c,d]),{dailyWork:[],exposures},options).primary.days.flatMap(x=>x.exercises)[0];
 const other=first([onMachine('machine-two'),sameWeekday]);
 assert.equal(other.id,'c');assert.equal(other.continuity,false);
 const same=first([onMachine('machine-one'),sameWeekday]);
 assert.equal(same.id,'d');assert.equal(same.continuity,true);
 const unit=first([{...onMachine('machine-one'),unit:'lb'},sameWeekday]);
 assert.equal(unit.id,'c');
 assert.equal(rankWeeks(input([d]),{dailyWork:[],exposures:[onMachine('machine-two')]},options).primary.days.flatMap(x=>x.exercises)[0].continuity,false);
});

test('an empty catalogue reports unfilled requested sessions and explained exclusions',async()=>{
 const {proposeWeek}=await import('../src/planning/planner.js');
 const result=proposeWeek(settings.profile,[],[],start);
 assert.equal(result.unfilled,2);assert.deepEqual(result.alternatives,[]);assert.ok(result.reasons.length);
});

test('date-specific minutes cap the number of exercises in that session',async()=>{
 const {proposeWeek}=await import('../src/planning/planner.js');
 const {exercises,profile}=await import('./fixtures/planning.js');
 const result=proposeWeek({...profile,days:1,minutes:30,availableDates:[start],dayContexts:{[start]:{minutes:10}}},exercises(),[],start);
 assert.equal(result.changes[0].days.find(d=>d.date===start).exercises.length,1);
 assert.equal(result.changes[0].days.find(d=>d.date===start).plannedMinutes,10);
});

test('a protected rest is preserved without consuming the session quota',async()=>{
 const {rankWeeks}=await import('../src/planning/ranking.js');
 const result=rankWeeks(input(),{exposures:[],dailyWork:[]},{...settings,sessions:[{id:'rest',date:start,status:'rest'}]});
 const rest=result.primary.days.find(d=>d.date===start);
 assert.equal(rest.preserved,true);assert.equal(rest.exercises.length,0);
 assert.equal(result.primary.days.filter(d=>d.exercises.length).length,2);
});

test('block alternatives span all weeks and respect recovery across their boundary',async()=>{
 const {proposeBlock,distance}=await import('../src/planning/planner.js');
 const {exercises,profile}=await import('./fixtures/planning.js');
 const result=proposeBlock({...profile,days:2,minutes:10},exercises().slice(0,1),[],start,2);
 assert.ok(result.alternatives.length>0);
 for(const alternative of result.alternatives){
  assert.equal(alternative.days.length,14);
  const active=alternative.days.filter(d=>d.exercises.length);
  for(let i=1;i<active.length;i++)assert.ok(distance(active[i].date,active[i-1].date)>=2);
 }
});

test('multiweek primary minimizes accumulated unfilled sessions across competing paths',async()=>{
 const {proposeBlock}=await import('../src/planning/planner.js');
 const {exercises,profile}=await import('./fixtures/planning.js');
 const requested={...profile,days:1,minutes:10,availableDates:['2026-12-20','2026-12-21'],dayContexts:{'2026-12-21':{restrictions:['row','squat']}}};
 const result=proposeBlock(requested,exercises(),[],'2026-12-14',2);
 assert.equal(result.unfilled,0);
 const selected=result.changes[0].days.filter(d=>d.exercises.length);
 assert.deepEqual(selected.map(d=>d.date),['2026-12-20','2026-12-21']);
 assert.notEqual(selected[0].exercises[0].id,'press');
 assert.equal(selected[1].exercises[0].id,'press');
});

test('each block alternative exposes its own unfilled session count',async()=>{
 const {proposeBlock}=await import('../src/planning/planner.js');
 const {exercises,profile}=await import('./fixtures/planning.js');
 const requested={...profile,days:1,minutes:10,availableDates:['2026-12-20','2026-12-21'],dayContexts:{'2026-12-21':{restrictions:['row','squat']}}};
 const result=proposeBlock(requested,exercises(),[],'2026-12-14',2);
 assert.ok(result.alternatives.length);
 for(const alternative of result.alternatives)assert.equal(alternative.unfilled,2-alternative.days.filter(d=>d.exercises.length).length);
});

test('planned source identity survives recording and rebuilding completed history',async()=>{
 const {proposeWeek}=await import('../src/planning/planner.js');
 const {projectDay}=await import('../src/data/migration.js');
 const {buildTrainingHistory}=await import('../src/planning/history.js');
 const {exercises,profile}=await import('./fixtures/planning.js');
 const catalogue=exercises().slice(0,1);
 Object.assign(catalogue[0].sources[0].metadata,{variant:'machine-A',machine:'smith',unit:'kg',loadMeaning:'added'});
 const result=proposeWeek({...profile,days:1,minutes:10},catalogue,[],start);
 const day=structuredClone(result.changes[0].days.find(d=>d.exercises.length));
 day.status='completed';for(const exercise of day.exercises)for(const set of exercise.sets)Object.assign(set,{done:true,reps:8,kg:20});
 const {session,sets}=projectDay(day,profile.ownerId,'identity-session','gym');
 const history=buildTrainingHistory({sessions:[session],sets,catalogue},{ownerId:profile.ownerId,asOfDate:addDays(day.date,1),resolveExerciseId:id=>id});
 assert.equal(history.exposures.length,1);
 const exposure=history.exposures[0];
 assert.deepEqual({variant:exposure.variant,machine:exposure.machine,unit:exposure.unit,loadMeaning:exposure.loadMeaning},{variant:'machine-A',machine:'smith',unit:'kg',loadMeaning:'added'});
});

test('loadUnit alias matches comparable evidence when ranking continuity',async()=>{
 const {rankWeeks}=await import('../src/planning/ranking.js');
 const c={...a,id:'c',variant:'v'},d={...a,id:'d',variant:'v',loadUnit:'kg'};
 const result=rankWeeks(input([c,d]),{dailyWork:[],exposures:[{exerciseId:'d',variant:'v',equipment:[],unit:'kg',date:'2026-12-01',comparable:true}]},{...settings,profile:{...settings.profile,days:1}});
 assert.equal(result.primary.days.flatMap(day=>day.exercises)[0].id,'d');
});

test('source loadUnit alias supports progression against historical unit',async()=>{
 const {proposeWeek}=await import('../src/planning/planner.js');
 const {exercises,profile}=await import('./fixtures/planning.js');
 const catalogue=exercises().slice(0,1);Object.assign(catalogue[0].sources[0].metadata,{variant:'rack-v1',loadUnit:'kg',loadMeaning:'total'});
 const exposures=['2026-11-20','2026-11-27','2026-12-04'].map((date,i)=>({date,sessionId:`s${i}`,exerciseId:catalogue[0].id,variant:'rack-v1',machine:null,equipment:['rack'],unit:'kg',loadMeaning:'total',status:'completed',comparable:true,muscles:[catalogue[0].id],sets:[{id:`set${i}`,planned:{kg:20,reps:8},actual:{kg:20,reps:8},completed:true}]}));
 const result=proposeWeek({...profile,days:1,minutes:10},catalogue,[],start,{exposures,dailyWork:[],warnings:[]});
 const exercise=result.changes[0].days.flatMap(day=>day.exercises)[0];
 assert.equal(exercise.continuity,true);assert.equal(exercise.progression.action,'progress');assert.equal(exercise.sets[0].planned.kg,21);
});

test('timed history fits two quick patterns, excludes a slow one, and remains deterministic',async()=>{
 const {rankWeeks}=await import('../src/planning/ranking.js');
 const slow=exercise('slow','legs','legs');
 const history={durationSamples:[['a',240],['b',300],['slow',1200]].map(([exerciseId,seconds])=>({date:'2026-12-01',place:'gym',seconds,exercises:[{exerciseId,setCount:3,equipment:[]}]}))};
 const options={...settings,profile:{...settings.profile,days:1,minutes:10}};
 const result=rankWeeks(input([slow,a,b]),history,options);
 assert.deepEqual(result,rankWeeks(input([b,a,slow]),history,options));
 const day=result.primary.days.find(d=>d.exercises.length);
 assert.deepEqual(day.exercises.map(e=>e.id).sort(),['a','b']);
 assert.equal(day.plannedMinutes,9);assert.match(day.reasons.join(' '),/historial/i);
 for(const option of result.alternatives)for(const d of option.days)assert.ok(d.plannedMinutes<=10);
});

test('individual duration filters before bounded candidate pruning',async()=>{
 const {rankWeeks}=await import('../src/planning/ranking.js');
 const slow=Array.from({length:35},(_,i)=>exercise(`a${String(i).padStart(2,'0')}`,'push','chest'));
 const fast=exercise('z','pull','back');
 const samples=[...slow.map(e=>({date:'2026-12-01',place:'gym',seconds:1200,exercises:[{exerciseId:e.id,setCount:3,equipment:[]}]})),{date:'2026-12-01',place:'gym',seconds:360,exercises:[{exerciseId:'z',setCount:3,equipment:[]}]}];
 const result=rankWeeks(input([...slow,fast]),{durationSamples:samples},{...settings,profile:{...settings.profile,days:1,minutes:8}});
 assert.equal(result.primary.days.flatMap(d=>d.exercises)[0].id,'z');
});

test('duration breaks otherwise equal choices using actual seconds, not rounded minutes',async()=>{
 const {rankWeeks}=await import('../src/planning/ranking.js');
 const slower=exercise('a-slower','push','chest'),faster=exercise('z-faster','push','chest');
 const durationSamples=[['a-slower',299],['z-faster',241]].map(([exerciseId,seconds])=>({date:'2026-12-01',place:'gym',seconds,exercises:[{exerciseId,setCount:3,equipment:[]}]}));
 const result=rankWeeks(input([slower,faster]),{durationSamples},{...settings,profile:{...settings.profile,days:1,minutes:5}});
 assert.equal(result.primary.days.flatMap(d=>d.exercises)[0].id,'z-faster');
});

test('the total is rounded only after adding fractional movement times',async()=>{
 const {rankWeeks}=await import('../src/planning/ranking.js');
 const durationSamples=[['a',241],['b',241]].map(([exerciseId,seconds])=>({date:'2026-12-01',place:'gym',seconds,exercises:[{exerciseId,setCount:3,equipment:[]}]}));
 const result=rankWeeks(input(),{durationSamples},{...settings,profile:{...settings.profile,days:1,minutes:9}});
 const day=result.primary.days.find(d=>d.exercises.length);
 assert.equal(day.exercises.length,2);assert.equal(day.plannedMinutes,9);
});

test('an empty day does not blame time when a candidate fits',async()=>{
 const {rankWeeks}=await import('../src/planning/ranking.js');
 const slow=exercise('slow','legs','legs');
 const durationSamples=[{date:'2026-12-01',place:'gym',seconds:1200,exercises:[{exerciseId:'slow',setCount:3,equipment:[]}]}];
 const result=rankWeeks(input([a,slow]),{durationSamples},{...settings,profile:{...settings.profile,days:1,minutes:10}});
 assert.ok(result.primary.days.filter(d=>!d.exercises.length).every(d=>!d.reasons.join(' ').includes('tiempo disponible')));
});

test('reports time exclusion even when faster exercises fit',async()=>{
 const {rankWeeks}=await import('../src/planning/ranking.js');
 const slow=exercise('slow','legs','legs');
 const durationSamples=[['a',240],['b',300],['slow',1200]].map(([exerciseId,seconds])=>({date:'2026-12-01',place:'gym',seconds,exercises:[{exerciseId,setCount:3,equipment:[]}]}));
 const result=rankWeeks(input([a,b,slow]),{durationSamples},{...settings,profile:{...settings.profile,days:1,minutes:10}});
 assert.equal(result.primary.days.find(d=>d.exercises.length).exercises.length,2);
 assert.match(result.reasons.join(' '),/tiempo/i);
});

test('a fitting candidate on a fixed date does not hide time exhaustion on free dates',async()=>{
 const {rankWeeks}=await import('../src/planning/ranking.js');
 const rows=input([a]).map((row,i)=>({...row,minutes:i===0?10:5}));
 const fixed={date:start,status:'completed',exercises:[{id:'fixed',muscles:['other']}]};
 const result=rankWeeks(rows,{}, {...settings,profile:{...settings.profile,days:2},sessions:[fixed]});
 assert.equal(result.unfilled,1);
 assert.match(result.reasons.join(' '),/ningún movimiento cabe en el tiempo disponible/i);
});

// --- Hábito por día de la semana (§4.A.4) -----------------------------------------------------
const row=exercise('row','pull','back'), squat=exercise('squat','legs','legs'), press=exercise('press','push','chest');
const weekly=(id,offset,extra={})=>[1,2,3,4].map(week=>({exerciseId:id,date:addDays(start,offset-7*week),...extra}));
const habitHistory={dailyWork:[],exposures:[...weekly('squat',0),...weekly('row',3)]};
const twoDays={...settings,profile:{...settings.profile,days:2,minutes:20}};
const chosen=result=>Object.fromEntries(result.primary.days.filter(d=>d.exercises.length).map(d=>[d.date,d.exercises.map(e=>e.id).sort()]));

test('weekday habit keeps each exercise on the day it was recently trained, behind coverage',async()=>{
 const {rankWeeks}=await import('../src/planning/ranking.js');
 const result=rankWeeks(input([press,row,squat]),habitHistory,twoDays);
 assert.deepEqual(chosen(result),{[start]:['press','squat'],[addDays(start,3)]:['row']});
 assert.deepEqual(result,rankWeeks(input([squat,row,press]),habitHistory,twoDays));
});

test('weekday habit needs two exposures on that weekday within the 28 days before the start',async()=>{
 const {rankWeeks}=await import('../src/planning/ranking.js');
 const options={...settings,profile:{...settings.profile,days:1}};
 const c={...a,id:'c'},d={...a,id:'d'};
 const pick=offsets=>rankWeeks(input([c,d]),{dailyWork:[],exposures:offsets.map(offset=>({exerciseId:'d',date:addDays(start,offset)}))},options).primary.days.find(day=>day.exercises.length).exercises[0].id;
 assert.equal(pick([-28,-7]),'d');
 assert.equal(pick([-7]),'c','una exposición única no es un hábito');
 assert.equal(pick([-7,-7]),'c','dos registros de la misma fecha cuentan una vez');
 assert.equal(pick([-35,-7]),'c','fuera de los 28 días no cuenta');
 assert.equal(pick([-13,-7]),'c','otro día de la semana no cuenta');
 assert.equal(pick([-7,0,7]),'c','desde el inicio no cuenta');
});

test('weekday habit is the last tie-break and never outranks an earlier criterion',async()=>{
 const {rankWeeks}=await import('../src/planning/ranking.js');
 const c={...a,id:'c',variant:'v'},d={...a,id:'d',variant:'v'};
 const session=result=>result.primary.days.find(day=>day.exercises.length);
 const first=result=>session(result).exercises[0].id;
 const habit=weekly('d',0);
 const one={...settings.profile,days:1};
 assert.equal(first(rankWeeks(input([c,d]),{dailyWork:[],exposures:habit},{...settings,profile:one})),'d');
 assert.equal(first(rankWeeks(input([c,d]),{dailyWork:[],exposures:habit},{...settings,profile:{...one,preferredExerciseIds:['c']}})),'c');
 assert.equal(first(rankWeeks(input([c,d]),{dailyWork:[],exposures:[...habit,{exerciseId:'c',variant:'v',equipment:[],date:addDays(start,-5),comparable:true}]},{...settings,profile:one})),'c');
 // Un segundo más de duración pesa más que el hábito.
 const plain=[{...a,id:'c'},{...a,id:'d'}];
 const timed=(seconds,exposures)=>({dailyWork:[],exposures,durationSamples:Object.entries(seconds).map(([exerciseId,value])=>({date:'2026-12-01',place:'gym',seconds:value,exercises:[{exerciseId,setCount:3,equipment:[]}]}))});
 assert.equal(first(rankWeeks(input(plain),timed({c:241,d:240},[]),{...settings,profile:one})),'d');
 assert.equal(first(rankWeeks(input(plain),timed({c:240,d:241},habit),{...settings,profile:one})),'c');
 // El hábito no saca la sesión de su fecha preferida.
 const midweek=rankWeeks(input(plain),{dailyWork:[],exposures:weekly('d',2)},{...settings,profile:one});
 assert.equal(session(midweek).date,start);assert.equal(first(midweek),'c');
});

test('weekday habit never adds a redundant movement or minutes',async()=>{
 const {rankWeeks}=await import('../src/planning/ranking.js');
 const push=exercise('a-push','push','chest'),legs=exercise('b-pull','pull','legs'),back=exercise('c-pull','pull','back');
 const options={...settings,profile:{...settings.profile,days:2,minutes:30}};
 const minutes=result=>result.primary.days.reduce((sum,day)=>sum+day.plannedMinutes,0);
 const plain=rankWeeks(input([push,legs,back]),{dailyWork:[],exposures:[]},options);
 assert.deepEqual(chosen(plain),{[start]:['a-push'],[addDays(start,3)]:['b-pull']});
 for(const exposures of [[...weekly('b-pull',0),...weekly('c-pull',3)],[...weekly('b-pull',0)],[...weekly('c-pull',3)]]){
  const habitual=rankWeeks(input([push,legs,back]),{dailyWork:[],exposures},options);
  assert.equal(habitual.primary.days.flatMap(day=>day.exercises).length,2);
  assert.equal(minutes(habitual),minutes(plain));
  assert.deepEqual(habitual,rankWeeks(input([back,legs,push]),{dailyWork:[],exposures},options));
 }
 const both=rankWeeks(input([push,legs,back]),{dailyWork:[],exposures:[...weekly('b-pull',0),...weekly('c-pull',3)]},options);
 assert.deepEqual(chosen(both),{[start]:['a-push'],[addDays(start,3)]:['c-pull']});
});

test('weekday habit is replaced together with continuity when a candidate scorer is supplied',async()=>{
 const {rankWeeks}=await import('../src/planning/ranking.js');
 const c={...a,id:'c'},d={...a,id:'d'};
 const result=rankWeeks(input([c,d]),{dailyWork:[],exposures:weekly('d',0)},{...settings,profile:{...settings.profile,days:1},scoreCandidate:()=>0.5});
 assert.equal(result.primary.days.flatMap(day=>day.exercises)[0].id,'c');
 assert.doesNotMatch(JSON.stringify(result),/habitual/i);
});

test('the same movements take the same time however the week groups them',async()=>{
 const {rankWeeks}=await import('../src/planning/ranking.js');
 // (a+b)+c y a+(b+c) difieren en el último bit con decimales; ese ruido no puede decidir antes
 // que las fechas preferidas ni que el hábito.
 for(const seconds of [{press:254.4,row:255.3,squat:256.2},{press:254.8,row:255.6,squat:256.4},{press:255.1,row:255.6,squat:256.1}]){
  const durationSamples=Object.entries(seconds).map(([exerciseId,value])=>({date:'2026-12-01',place:'gym',seconds:value,exercises:[{exerciseId,setCount:3,equipment:[]}]}));
  const result=rankWeeks(input([press,row,squat]),{...habitHistory,durationSamples},twoDays);
  assert.deepEqual(chosen(result),{[start]:['press','squat'],[addDays(start,3)]:['row']});
 }
});

test('a readable reason reports the weekday habit only when it decided, without copying private notes',async()=>{
 const {rankWeeks}=await import('../src/planning/ranking.js');
 const exposures=habitHistory.exposures.map(x=>({...x,note:'nota privada',sessionId:'sesion-privada'}));
 const result=rankWeeks(input([press,row,squat]),{dailyWork:[],exposures},twoDays);
 assert.match(result.primary.reasons.join(' '),/día habitual/i);
 assert.match(result.primary.days.find(d=>d.date===start).reasons.join(' '),/día habitual/i);
 assert.ok(!/privada/.test(JSON.stringify(result)));
 const plain=rankWeeks(input([press,row,squat]),{dailyWork:[],exposures:[]},twoDays);
 assert.doesNotMatch(JSON.stringify(plain),/habitual/i);
 // La sentadilla cae en su lunes habitual, pero lo decide la fecha preferida: no hay empate que romper.
 const alone=rankWeeks(input([squat]),{dailyWork:[],exposures},{...settings,profile:{...settings.profile,days:1}});
 assert.deepEqual(chosen(alone),{[start]:['squat']});
 assert.doesNotMatch(JSON.stringify(alone),/habitual/i);
});

test('pruning a week that trains today behind one that rests never reports a deciding habit',async()=>{
 const {rankWeeks}=await import('../src/planning/ranking.js');
 // Modo especial, seis días y pecho la víspera del inicio: solo caben viernes, domingo y martes.
 // Descansar hoy domina a entrenar hoy, pero las dos semanas no tienen las mismas continuaciones,
 // así que esa poda no demuestra que el hábito decidiera. Aquí los dos movimientos son habituales
 // el viernes y toda semana igualada con la elegida mantiene uno ese día.
 const from='2026-12-31',friday=addDays(from,1);
 const list=[{...exercise('ex-a',null,'chest')},exercise('ex-b','pull','chest')];
 const exposures=list.flatMap(e=>[1,2,3,4].map(week=>({exerciseId:e.id,date:addDays(friday,-7*week)})));
 const rows=catalogue=>Array.from({length:7},(_,i)=>({date:addDays(from,i),eligible:catalogue,excluded:[]}));
 const options={startDate:from,sessions:[],profile:{...settings.profile,days:6,minutes:15,specialModeRecovery:true}};
 const history={dailyWork:[{date:addDays(from,-1),muscles:['chest']}],exposures};
 const result=rankWeeks(rows(list),history,options);
 assert.deepEqual(Object.fromEntries(result.primary.days.filter(d=>d.exercises.length).map(d=>[d.date,d.exercises.map(e=>e.id)])),{[friday]:['ex-a'],[addDays(from,3)]:['ex-a'],[addDays(from,5)]:['ex-b']});
 assert.doesNotMatch(JSON.stringify(result.primary),/habitual/i);
 assert.deepEqual(rankWeeks(rows([...list].reverse()),history,options),result);
});

// --- Comparación con búsqueda exhaustiva en catálogos pequeños (§4.B.5, §8.2.4) ---------------
// Oráculo independiente: enumera todas las semanas válidas y calcula el vector de §8.2.3 sin
// reutilizar la poda ni la puntuación del motor.
function exhaustiveWeek(list,history,options){
 const {profile,startDate,sessions=[],scoreCandidate}=options;
 const dates=Array.from({length:7},(_,i)=>addDays(startDate,i));
 const recent=(history.exposures??[]).filter(x=>x.date<startDate&&distance(startDate,x.date)<=28);
 const preferredDates=new Set(Array.from({length:profile.days},(_,j)=>addDays(startDate,Math.floor(j*7/profile.days))));
 const preferred=new Set(profile.preferredExerciseIds??[]);
 // Hechos por fecha y ejercicio, calculados una sola vez para todas las semanas enumeradas.
 const facts=new Map(dates.map(date=>[date,new Map(list.map(e=>[e.id,{
  preferred:preferred.has(e.id),
  continuity:!!e.variant&&recent.some(x=>x.comparable===true&&x.exerciseId===e.id&&x.variant===e.variant),
  habit:new Set(recent.filter(x=>x.exerciseId===e.id&&distance(date,x.date)%7===0).map(x=>x.date)).size>=2,
  score:scoreCandidate?scoreCandidate(e,date):0}]))]));
 const session=(date,exercises)=>({date,exercises,
  duplicates:exercises.length-new Set(exercises.map(e=>e.pattern)).size,
  changes:new Set(exercises.map(e=>JSON.stringify(e.equipment))).size-1});
 const vector=week=>{
  let days=0,picks=0,chosenPreferred=0,continuity=0,habit=0,total=0,duplicates=0,changes=0,onPreferredDates=0;
  const patterns=new Set();
  for(const day of week){
   for(const e of day.exercises)if(e.pattern)patterns.add(e.pattern);
   if(day.preserved||!day.exercises.length)continue;
   days++;onPreferredDates+=Number(preferredDates.has(day.date));duplicates+=day.duplicates;changes+=day.changes;
   for(const e of day.exercises){const fact=facts.get(day.date).get(e.id);picks++;chosenPreferred+=Number(fact.preferred);continuity+=Number(fact.continuity);habit+=Number(fact.habit);total+=fact.score;}
  }
  return [days,patterns.size,chosenPreferred,scoreCandidate?(picks?total/picks:0):continuity,-duplicates,-changes,-600*picks,-picks,onPreferredDates,scoreCandidate?0:habit];
 };
 const better=(x,y)=>{for(let i=0;i<x.length;i++)if(x[i]!==y[i])return x[i]>y[i];return false;};
 const limit=Math.min(5,Math.floor(profile.minutes/10));
 const subsets=[];
 for(let mask=1;mask<1<<list.length;mask++){const subset=list.filter((_,i)=>mask&1<<i);if(subset.length<=limit&&new Set(subset.map(e=>e.pattern)).size===subset.length)subsets.push(subset);}
 const occupied=[...sessions,...(history.dailyWork??[]).filter(d=>d.date<startDate).map(d=>({date:d.date,status:'completed',muscles:d.muscles?.length?d.muscles:['unknown'],exercises:[{id:'history'}]}))];
 const isActive=s=>s.status!=='rest'&&(s.exercises??[]).length>0;
 const target=Math.max(0,profile.days-sessions.filter(s=>dates.includes(s.date)&&isActive(s)).length);
 const kept=dates.map(date=>{const s=sessions.find(x=>x.date===date);return s?{date,preserved:true,exercises:isActive(s)?s.exercises:[]}:null;});
 const choices=dates.map(date=>subsets.map(subset=>({...session(date,subset),muscles:[...new Set(subset.flatMap(e=>e.primaryMuscles))],status:'pending'})));
 let best=null,weeks=0;const week=[];
 const walk=(index,prior,count)=>{
  if(index===7){weeks++;const v=vector(week);if(!best||better(v,best))best=v;return;}
  const step=(day,next,total)=>{week.push(day);walk(index+1,next,total);week.pop();};
  if(kept[index]){step(kept[index],prior,count);return;}
  step({date:dates[index],exercises:[]},prior,count);
  if(count>=target)return;
  // Igual que el motor: cada movimiento debe caber por separado frente a lo ya ocupado.
  const open=new Set(list.filter(e=>fits(dates[index],e.primaryMuscles,prior)));
  for(const day of choices[index])if(day.exercises.every(e=>open.has(e)))step(day,[...prior,day],count+1);
 };
 walk(0,occupied,0);
 const byId=new Map(list.map(e=>[e.id,e]));
 // Cero incumplimientos: cupo, fechas ocupadas, tiempo, patrones repetidos y recuperación.
 const valid=days=>{
  const prior=[...occupied];let count=0;
  return days.every(d=>{
   if(d.preserved||!d.exercises.length)return true;
   const picked=d.exercises.map(e=>byId.get(e.id));count++;
   const allowed=!kept[dates.indexOf(d.date)]&&picked.length<=limit&&d.plannedMinutes<=profile.minutes&&new Set(picked.map(e=>e.pattern)).size===picked.length&&picked.every(e=>fits(d.date,e.primaryMuscles,prior));
   prior.push({date:d.date,status:'pending',muscles:[...new Set(picked.flatMap(e=>e.primaryMuscles))],exercises:picked});
   return allowed;
  })&&count<=target;
 };
 return {best,weeks,valid,measure:days=>vector(days.map(d=>d.preserved?d:session(d.date,d.exercises.map(e=>byId.get(e.id)))))};
}
const rowV={...row,variant:'v'},curl=exercise('curl','arms','arms'),dip={...exercise('dip','push','chest'),equipment:['bars']};
const smallCatalogues={two:[rowV,squat],three:[press,rowV,squat],four:[curl,press,rowV,squat],shared:[dip,press,rowV,squat]};
const legsOn=offset=>({date:addDays(start,offset),muscles:['legs']});
const smallHistories={
 none:{exposures:[],dailyWork:[]},
 weekly:{exposures:[...weekly('squat',0),...weekly('row',3)],dailyWork:[...weekly('squat',0).map(x=>({date:x.date,muscles:['legs']})),...weekly('row',3).map(x=>({date:x.date,muscles:['back']}))]},
 mixed:{exposures:[{exerciseId:'row',variant:'v',equipment:[],date:addDays(start,-5),comparable:true},{exerciseId:'press',date:addDays(start,-3)},{exerciseId:'squat',date:addDays(start,-34)},{exerciseId:'squat',date:addDays(start,-1)}],dailyWork:[legsOn(-1),{date:addDays(start,-5),muscles:['back']}]},
 dense:{exposures:[-3,-2,-1].map(offset=>({exerciseId:'squat',date:addDays(start,offset)})),dailyWork:[legsOn(-3),legsOn(-2),legsOn(-1)]},
};

// Compara el motor con el oráculo en una configuración y devuelve cuántas semanas se enumeraron.
function compareWithExhaustive(rankWeeks,failures,label,list,history,options){
 const {best,weeks,measure,valid}=exhaustiveWeek(list,history,options);
 const result=rankWeeks(input(list),history,options);
 for(const option of [result.primary,...result.alternatives])assert.ok(valid(option.days),`${label}: propuesta sin incumplimientos`);
 const observed=measure(result.primary.days);
 if(JSON.stringify(observed)!==JSON.stringify(best))failures.push(`${label}: ${JSON.stringify(observed)} en lugar de ${JSON.stringify(best)} → ${JSON.stringify(chosen(result))}`);
 assert.deepEqual(rankWeeks(input([...list].reverse()),history,options),result,`${label}: el orden del catálogo no decide`);
 return weeks;
}

test('pruned search reaches the exhaustive optimum on small catalogues',async()=>{
 const {rankWeeks}=await import('../src/planning/ranking.js');
 const failures=[];let configurations=0,enumerated=0;
 const check=(label,list,history,options)=>{configurations++;enumerated+=compareWithExhaustive(rankWeeks,failures,label,list,history,options);};
 for(const [catalogue,list] of Object.entries(smallCatalogues))for(const [name,history] of Object.entries(smallHistories))for(const days of [1,2,3])for(const minutes of [10,20]){
  check(`${catalogue}/${name}/${days}d/${minutes}m`,list,history,{startDate:start,sessions:[],profile:{...settings.profile,days,minutes}});
 }
 for(const [name,history] of Object.entries(smallHistories))for(const days of [2,3]){
  const profile={...settings.profile,days,minutes:30};
  check(`three/${name}/${days}d/30m`,smallCatalogues.three,history,{startDate:start,sessions:[],profile});
  check(`four/${name}/${days}d/20m/preferencia`,smallCatalogues.four,history,{startDate:start,sessions:[],profile:{...profile,minutes:20,preferredExerciseIds:['press']}});
  const sessions=[{id:'fixed',date:addDays(start,2),status:'completed',exercises:[{id:'row',pattern:'pull',muscles:['back']}]},{id:'rest',date:addDays(start,4),status:'rest',exercises:[]}];
  check(`shared/${name}/${days}d/20m/fijas`,smallCatalogues.shared,history,{startDate:start,sessions,profile:{...profile,minutes:20}});
  const scoreCandidate=(e,date)=>smallHistories.weekly.exposures.some(x=>x.exerciseId===e.id&&distance(date,x.date)%7===0)?0.875:e.id==='press'?0.5:0.25;
  check(`three/${name}/${days}d/20m/red`,smallCatalogues.three,history,{startDate:start,sessions:[],profile:{...profile,minutes:20},scoreCandidate});
  check(`four/${name}/${days}d/20m/red`,smallCatalogues.four,history,{startDate:start,sessions:[],profile:{...profile,minutes:20},scoreCandidate});
 }
 // De cuatro a siete días casi todas las fechas llevan sesión y la víspera decide qué cabe.
 // Con cuatro ejercicios la enumeración crece mucho: bastan los extremos.
 for(const [catalogue,list] of Object.entries(smallCatalogues))for(const [name,history] of Object.entries(smallHistories))for(const days of list.length<4?[4,5,6,7]:[4,7]){
  check(`${catalogue}/${name}/${days}d/10m`,list,history,{startDate:start,sessions:[],profile:{...settings.profile,days,minutes:10}});
  if(list.length<3)check(`${catalogue}/${name}/${days}d/20m`,list,history,{startDate:start,sessions:[],profile:{...settings.profile,days,minutes:20}});
 }
 assert.deepEqual(failures,[],`${failures.length} de ${configurations} configuraciones difieren de la búsqueda exhaustiva`);
 assert.ok(configurations>=190&&enumerated>300000);
});

test('pruned search reaches the exhaustive optimum on seeded random configurations',async()=>{
 const {rankWeeks}=await import('../src/planning/ranking.js');
 let seed=20261216;
 const random=()=>(seed=(Math.imul(seed,1664525)+1013904223)>>>0)/4294967296;
 const pick=list=>list[Math.floor(random()*list.length)];
 const failures=[];let longWeeks=0;
 for(let run=0;run<120;run++){
  const size=2+Math.floor(random()*3);
  const list=Array.from({length:size},(_,i)=>({...exercise(`e${i}`,pick(['push','pull','legs']),pick(['chest','back','legs'])),...(random()<0.3?{variant:'v'}:{}),equipment:random()<0.2?['bar']:[]}));
  const days=1+Math.floor(random()*7),minutes=size*days<=12&&random()<0.5?20:10;
  const dailyWork=[],exposures=[],sessions=[];
  for(let offset=-8;offset<0;offset++)if(random()<0.35)dailyWork.push({date:addDays(start,offset),muscles:random()<0.2?[]:[pick(['chest','back','legs'])]});
  for(const e of list)if(random()<0.5){
   const weekday=Math.floor(random()*7),weeks=1+Math.floor(random()*3),comparable=!!e.variant&&random()<0.5;
   for(let week=1;week<=weeks;week++)exposures.push({exerciseId:e.id,date:addDays(start,weekday-7*week),...(comparable?{variant:'v',equipment:e.equipment,comparable:true}:{})});
  }
  for(let offset=0;offset<7;offset++){
   const kind=random(),e=pick(list);
   if(kind<0.12)sessions.push({id:`rest-${offset}`,date:addDays(start,offset),status:'rest',exercises:[]});
   else if(kind<0.2)sessions.push({id:`fixed-${offset}`,date:addDays(start,offset),status:'completed',exercises:[{id:e.id,pattern:e.pattern,muscles:e.primaryMuscles}]});
  }
  const profile={...settings.profile,days,minutes,...(random()<0.25?{preferredExerciseIds:[pick(list).id]}:{})};
  // Octavos exactos: la media no depende del orden en que se sumen.
  const scoreCandidate=random()<0.25?(e,date)=>((Number(e.id.slice(1))*3+distance(date,start)*5)%8)/8:undefined;
  longWeeks+=Number(days>=4);
  compareWithExhaustive(rankWeeks,failures,`#${run} ${size} ejercicios/${days}d/${minutes}m${scoreCandidate?'/red':''}`,list,{exposures,dailyWork},{startDate:start,sessions,profile,scoreCandidate});
 }
 assert.deepEqual(failures,[],`${failures.length} de 120 configuraciones aleatorias difieren de la búsqueda exhaustiva`);
 assert.ok(longWeeks>=40);
});

test('clustered history keeps apart partial weeks that the weekly muscle limit treats differently',async()=>{
 const {rankWeeks}=await import('../src/planning/ranking.js');
 // Tres días seguidos de músculo desconocido cuentan para cualquier músculo. Tras entrenar pecho
 // el martes, el límite de cuatro sesiones en siete días lo bloquea el jueves, su día habitual;
 // la semana que empieza por tríceps comparte patrones y víspera, pero no ese bloqueo.
 const chest=exercise('a-chest','push','chest'),triceps=exercise('b-triceps','push','triceps');
 const history={exposures:[-11,-4].map(offset=>({exerciseId:'a-chest',date:addDays(start,offset)})),dailyWork:[-3,-2,-1].map(offset=>({date:addDays(start,offset),muscles:[]}))};
 const sessions=[2,4,5,6].map(offset=>({id:`rest-${offset}`,date:addDays(start,offset),status:'rest',exercises:[]}));
 const options={startDate:start,sessions,profile:{...settings.profile,days:2,minutes:10}};
 const result=rankWeeks(input([chest,triceps]),history,options);
 assert.deepEqual(chosen(result),{[addDays(start,1)]:['b-triceps'],[addDays(start,3)]:['a-chest']});
 const {best,measure,valid}=exhaustiveWeek([chest,triceps],history,options);
 assert.deepEqual(measure(result.primary.days),best);assert.ok(valid(result.primary.days));
});

test('partial weeks that differ only in the muscle trained the day before stay apart',async()=>{
 const {rankWeeks}=await import('../src/planning/ranking.js');
 // Solo lunes, martes y miércoles están libres. Tras el martes, «a, b» y «b, a» empatan en todo y
 // solo se distinguen por el músculo de la víspera, que decide qué cabe el miércoles: la que
 // gana el empate por identidad impide repetir el movimiento preferido.
 const sessions=[3,4,5,6].map(offset=>({id:`rest-${offset}`,date:addDays(start,offset),status:'rest',exercises:[]}));
 const options={startDate:start,sessions,profile:{...settings.profile,days:3,minutes:10,preferredExerciseIds:['b']}};
 const history={exposures:[],dailyWork:[]};
 const result=rankWeeks(input([a,b]),history,options);
 assert.deepEqual(chosen(result),{[start]:['b'],[addDays(start,1)]:['a'],[addDays(start,2)]:['b']});
 const {best,measure,valid}=exhaustiveWeek([a,b],history,options);
 assert.deepEqual(measure(result.primary.days),best);assert.ok(valid(result.primary.days));
});

test('identity tie-breaks follow code units, never the regional alphabet',async()=>{
 const {rankWeeks}=await import('../src/planning/ranking.js');
 const history={exposures:[],dailyWork:[]};
 const lead=ids=>{
  const list=ids.map(id=>exercise(id,'pull','back')),options={...settings,profile:{...settings.profile,days:2,minutes:10}};
  const result=rankWeeks(input(list),history,options);
  assert.deepEqual(rankWeeks(input([...list].reverse()),history,options),result);
  return result.primary.days.flatMap(day=>day.exercises)[0].id;
 };
 assert.equal(lead(['chin-up','dead-row','hang-row']),'chin-up','«ch» va detrás de «h» en checo');
 assert.equal(lead(['aa-row','zz-row']),'aa-row','«aa» va detrás de «z» en danés');
 assert.equal(lead(['Zeta-row','alfa-row']),'Zeta-row','las mayúsculas van antes por unidades de código');
 assert.equal(lead(['zorro-row','ébano-row']),'zorro-row','los acentos van después por unidades de código');
 const day=rankWeeks(input([exercise('alfa','push','chest'),exercise('Zulu','pull','back')]),history,{...settings,profile:{...settings.profile,days:1,minutes:20}}).primary.days.find(d=>d.exercises.length);
 assert.deepEqual(day.exercises.map(e=>e.id),['Zulu','alfa']);
 assert.doesNotMatch(await readFile(new URL('../src/planning/ranking.js',import.meta.url),'utf8'),/localeCompare|Intl\.Collator/);
});

test('scored candidates do not add a redundant movement that the exhaustive optimum avoids',async()=>{
 const {rankWeeks}=await import('../src/planning/ranking.js');
 const usual=(e,date)=>(e.id==='squat'&&date===start)||(e.id==='row'&&date===addDays(start,3));
 const empty={exposures:[],dailyWork:[]};
 const two=rankWeeks(input([press,row,squat]),empty,{...twoDays,scoreCandidate:(e,date)=>usual(e,date)?0.9:0.2});
 assert.deepEqual(chosen(two),{[start]:['press','squat'],[addDays(start,3)]:['row']});
 const three=rankWeeks(input([press,row,squat]),empty,{...twoDays,profile:{...twoDays.profile,days:3},scoreCandidate:(e,date)=>usual(e,date)?0.875:e.id==='press'?0.5:0.25});
 assert.deepEqual(chosen(three),{[start]:['squat'],[addDays(start,2)]:['press'],[addDays(start,3)]:['row']});
});

test('two movements on preferred dates beat an earlier adjacent pair',async()=>{
 const {rankWeeks}=await import('../src/planning/ranking.js');
 const result=rankWeeks(input([row,squat]),{exposures:[],dailyWork:[]},twoDays);
 assert.deepEqual(chosen(result),{[start]:['row'],[addDays(start,3)]:['squat']});
});
