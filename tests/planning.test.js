import {test} from 'node:test';
import assert from 'node:assert/strict';
import * as planner from '../src/planning/planner.js';
import * as routines from '../src/planning/routines.js';
import {normalizeLegacyState} from '../src/data/legacy-state.js';
import {legacyFixture} from './fixtures/legacy.js';
import {profile,exercises} from './fixtures/planning.js';

test('planner accepts 1–7 days/free positive duration, rejects invalid values and has no demo fallback',()=>{
 assert.equal(typeof planner.proposeWeek,'function');
 for(const days of [1,7])for(const minutes of [.5,125,300])assert.ok(planner.proposeWeek({...profile,days,minutes},[],[],'2026-10-26').reasons.length);
 for(const patch of [{days:0},{days:8},{days:1.2},{minutes:0},{minutes:NaN},{minutes:Infinity},{place:'moon'}])assert.throws(()=>planner.proposeWeek({...profile,...patch},[],[],'2026-10-26'));
 const empty=planner.proposeWeek(profile,[],[],'2026-10-26');assert.deepEqual(empty.changes,[]);assert.match(empty.reasons.join(' '),/vídeo|biblioteca/i);
 const unreviewed=exercises().map(e=>({...e,videos:e.videos.map(v=>({...v,reviewStatus:'pending'}))}));assert.deepEqual(planner.proposeWeek(profile,unreviewed,[],'2026-10-26').changes,[]);
});
test('pure planner ignores subjective history, uses declared restrictions, equipment and preserves input',()=>{
 const input=exercises();const before=structuredClone(input);
 const a=planner.proposeWeek(profile,input,[{date:'2026-10-01',effort:1,pain:null,sleep:8}], '2026-10-26');
 const b=planner.proposeWeek({...profile,sleep:2,pain:'knee',effort:10},input,[{date:'2026-10-01',effort:10,pain:'knee',sleep:1}], '2026-10-26');
 assert.deepEqual(a,b);assert.deepEqual(input,before);
 const restricted=planner.proposeWeek({...profile,restrictions:['squat']},input,[],'2026-10-26');assert.ok(restricted.changes.flatMap(c=>c.days??[]).flatMap(d=>d.exercises).every(e=>e.id!=='squat'));
 assert.deepEqual(planner.proposeWeek({...profile,equipment:[]},input,[],'2026-10-26').changes,[]);
});
test('reschedule offers up to three alternatives across civil weeks, avoids overlap, or offers rest/skip',()=>{
 const plan={revision:4,sessions:[{id:'a',date:'2026-10-24',status:'scheduled',muscles:['legs']},{id:'b',date:'2026-10-26',status:'scheduled',muscles:['legs']}]};
 const snapshot=structuredClone(plan);
 const options=planner.proposeReschedule(plan,{sessionId:'a',fromDate:'2026-10-25',toDate:'2026-11-05'},[]);
 assert.equal(options.length,3);assert.ok(options.every(p=>p.baseRevision===4));
 assert.ok(options.flatMap(p=>p.changes).every(c=>!['2026-10-25','2026-10-26','2026-10-27'].includes(c.date)));
 assert.deepEqual(options.map(p=>p.changes[0].date),['2026-10-28','2026-10-29','2026-10-30']);
 const blocked=planner.proposeReschedule(plan,{sessionId:'a',fromDate:'2026-10-26',toDate:'2026-10-26'},[]);assert.equal(blocked.length,2);assert.deepEqual(blocked.map(p=>p.changes[0].status),['rest','skipped']);assert.deepEqual(plan,snapshot);
});
test('multiweek blocks and routine copies have new IDs and no performed values',()=>{
 assert.equal(typeof planner.proposeBlock,'function');assert.equal(typeof routines.duplicateRoutine,'function');
 const block=planner.proposeBlock(profile,exercises(),[],'2026-10-26',4);assert.equal(block.changes[0].days.length,28);assert.equal(block.changes[0].days.at(-1).date,'2026-11-22');
 const routine={id:'r',revision:3,name:'Own',days:[{date:'2026-01-01',_sessionId:'old',exercises:[{id:'squat',sets:[{_setId:'oldset',done:true,kg:70,reps:10}]}]}]};
 const copy=routines.duplicateRoutine(routine,'copy');assert.notEqual(copy.id,routine.id);assert.equal(copy.revision,0);assert.equal(copy.days[0]._sessionId,undefined);assert.equal(copy.days[0].exercises[0].sets[0].done,false);assert.equal(copy.days[0].exercises[0].sets[0].kg,null);
});
test('legacy projection accepts new valid profiles without rejecting old copies or nonfinite inputs silently',()=>{
 for(const days of [1,7]){const s=legacyFixture();Object.assign(s.profile,{days,minutes:137.5,place:'outdoor'});assert.equal(normalizeLegacyState(s).profile.minutes,137.5);}
 for(const minutes of [NaN,Infinity,0]){const s=legacyFixture();s.profile.minutes=minutes;assert.throws(()=>normalizeLegacyState(s));}
 assert.ok(normalizeLegacyState(legacyFixture()));
});

test('seven available days preserve recovery and tiny durations return an explained empty proposal',()=>{
 const p=planner.proposeWeek({...profile,days:7},exercises(),[],'2026-10-26');
 const active=p.changes[0].days.filter(d=>d.exercises.length);assert.equal(active.length,4);
 for(let i=1;i<active.length;i++)assert.ok(planner.distance(active[i].date,active[i-1].date)>=2);
 assert.deepEqual(planner.proposeWeek({...profile,minutes:.001},exercises(),[],'2026-10-26').changes,[]);
 assert.ok(planner.proposeReschedule({revision:1,sessions:[{id:'x',date:'2026-10-24',status:'scheduled',muscles:['leg']}]},{sessionId:'x',fromDate:'2026-10-25',toDate:'2026-11-02'},[]).some(p=>p.changes[0].date==='2026-10-25'));
});
