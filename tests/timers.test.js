import {test} from 'node:test';
import assert from 'node:assert/strict';
const timers=await import('../src/workouts/timers.js').catch(()=>({}));
test('rest uses persisted deadlines through pause, adjustment, suspension and backward clocks',()=>{
 assert.equal(typeof timers.startRest,'function','durable timers API is required');
 const {startRest,remainingRest,pauseRest,resumeRest,adjustRest,reviewRest}=timers;
 let t=startRest('session','set',90,100000);
 assert.equal(t.deadline,190000);assert.equal(remainingRest(t,110000),80);
 t=pauseRest(t,120000);assert.equal(remainingRest(t,900000),70);
 t=adjustRest(t,-100,900000);assert.equal(remainingRest(t,900000),0);
 t=adjustRest(t,45,900000);t=resumeRest(t,900000);
 assert.equal(remainingRest(structuredClone(t),930000),15);assert.equal(remainingRest(t,999999),0);
 const backwards=reviewRest(t,899000);assert.equal(backwards.needsReview,true);assert.equal(remainingRest(backwards,899000),45);
 const jump=reviewRest(startRest('s','x',90,100000),100000+86400000);assert.equal(jump.needsReview,true);
 assert.throws(()=>startRest('s','x',-1,1));
});
test('malformed persisted timer records are rejected by the canonical model',async()=>{
 const {validateRecord}=await import('../src/domain/model.js');
 const session={schemaVersion:1,ownerId:'local:test',id:'s',revision:0,updatedAt:'2026-11-14T00:00:00.000Z',origin:'local',date:'2026-11-14',place:'gym',status:'in-progress',planRevision:0,setIds:['x']};
 const valid=timers.startRest('s','x',90,100000);assert.doesNotThrow(()=>validateRecord('workoutSessions',{...session,restTimer:valid}));
 for(const patch of [{deadline:-1},{remainingSeconds:-5},{paused:'yes'},{sessionId:'other'},{setId:'absent'},{observedAt:null}])assert.throws(()=>validateRecord('workoutSessions',{...session,restTimer:{...valid,...patch}}),/timer|rest/i);
});
test('I2 advancing observed state detects a rollback that remains later than the rest start',()=>{
 let timer=timers.startRest('session','set',120,100000);
 timer=timers.reviewRest(timer,120000);timer=timers.reviewRest(timer,130000);
 assert.equal(timer.observedAt,130000);assert.equal(timers.remainingRest(timer,130000),90);
 timer=timers.reviewRest(timer,120000);assert.equal(timer.needsReview,true);assert.equal(timer.paused,true);assert.equal(timers.remainingRest(timer,120000),90);
});
