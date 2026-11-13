import {test} from 'node:test';
import assert from 'node:assert/strict';
import {migrateV1} from '../src/data/migration.js';
import {legacyFixture} from './fixtures/legacy.js';

test('migration deduplicates completed history and preserves drafts and timer-only work deterministically',()=>{
 const raw=JSON.stringify(legacyFixture());const first=migrateV1(raw,null,'local-A');
 assert.equal(first.records.workoutSessions.length,7);
 assert.equal(first.state.week[0]._sessionId,first.state.history[0]._sessionId);
 const done=first.records.workoutSets.find(s=>s.completed);
 assert.deepEqual(done.actual,{reps:10,kg:40});assert.deepEqual(done.planned,{reps:8,kg:null});
 const draft=first.records.workoutSets.find(s=>s.draft.kg===22);
 assert.deepEqual(draft.actual,{reps:null,kg:null});assert.deepEqual(draft.draft,{reps:7,kg:22});
 const timer=first.records.workoutSessions.find(s=>s.date==='2026-10-30');
 assert.equal(timer.elapsed,17);assert.equal(timer.timerStarted,true);assert.equal(timer.status,'in-progress');
 assert.ok(first.records.workoutSets.every(s=>s.ownerId==='local-A'&&s.origin==='legacy-demo'));
 assert.deepEqual(migrateV1(raw,null,'local-A'),first);
 assert.equal(first.sources[0].raw,raw);
});

test('migration keeps both exact original strings and retains contradictory recovery as explicit variants',()=>{
 const saved=legacyFixture();const recovery=legacyFixture();recovery.week[2].exercises[0].sets[0].kg=99;
 const raw=JSON.stringify(saved,null,2)+'\n';const recoveryRaw=JSON.stringify(recovery);
 const result=migrateV1(raw,recoveryRaw,'local-A');
 assert.deepEqual(result.sources.map(s=>s.raw),[raw,recoveryRaw]);
 assert.equal(result.records.workoutSessions.length,8);assert.equal(result.conflicts.length,1);
 assert.ok(result.records.workoutSets.some(s=>s.draft.kg===99));
 assert.equal(result.state.week[2].exercises[0].sets[0].kg,22);
 assert.ok(result.sources[1].state.week[2]._sessionId!==result.state.week[2]._sessionId);
});

test('corruption is distinct from empty storage and usable recovery stays recoverable',()=>{
 const empty=migrateV1(null,null,'local-A');assert.equal(empty.status,'empty');assert.equal(empty.state,null);
 const raw=' {bad\n';const result=migrateV1(raw,JSON.stringify(legacyFixture()),'local-A');
 assert.equal(result.status,'attention');assert.equal(result.sources[0].status,'corrupt');
 assert.equal(result.sources[0].raw,raw);assert.equal(result.state.profile.name,'Synthetic');
 assert.equal(migrateV1('{"week":[]}',null,'local-A').sources[0].status,'corrupt');
});

test('legacy numeric data outside canonical representation remains raw recovery instead of crashing bootstrap',()=>{
 const source=legacyFixture();source.week[0].exercises[0].sets[0].reps=2.5;
 const raw=JSON.stringify(source);const result=migrateV1(raw,null,'local-A');
 assert.equal(result.status,'attention');assert.equal(result.sources[0].raw,raw);assert.equal(result.sources[0].status,'corrupt');
});

test('contradictory profile preferences retain both sources and demand attention even with identical sessions',()=>{
 const primary=legacyFixture();const recovery=legacyFixture();recovery.profile.place='home';
 const result=migrateV1(JSON.stringify(primary),JSON.stringify(recovery),'local-A');
 assert.equal(result.status,'attention');assert.ok(result.conflicts.some(c=>c.kind==='profile'));
 assert.equal(result.sources[0].state.profile.place,'gym');assert.equal(result.sources[1].state.profile.place,'home');
});
