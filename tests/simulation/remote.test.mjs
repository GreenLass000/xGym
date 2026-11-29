import {test} from 'node:test';
import assert from 'node:assert/strict';
import {startProvider} from './remote-provider.mjs';

test('synthetic accounts and sync contract over loopback', async t => {
 const p=await startProvider(); t.after(()=>p.close());
 const call=async(path,body={},token)=>{const r=await fetch(p.url+path,{method:'POST',headers:{'content-type':'application/json',...(token?{authorization:`Bearer ${token}`}:{})},body:JSON.stringify(body)});return {status:r.status,...await r.json()};};
 const google=await call('/google/start',{account:'A'});
 assert.equal((await call('/google/callback',{state:'wrong'})).status,400);
 const a=(await call('/google/callback',{state:google.state})).token;
 assert.equal((await call('/google/callback',{state:google.state})).status,400);
 const b=(await call('/email/login',{email:'b@example.test',password:'old'})).token;
 assert.ok(a&&b);
 const recovery=await call('/email/recover',{email:'b@example.test'});
 assert.equal((await call('/email/reset',{token:recovery.token,password:'new'})).status,200);
 assert.equal((await call('/email/reset',{token:recovery.token,password:'new'})).status,400);
 assert.equal((await call('/records/list',{},b)).status,401);
 assert.equal((await call('/email/login',{email:'b@example.test',password:'old'})).status,401);
 const b2=(await call('/email/login',{email:'b@example.test',password:'new'})).token;
 const expired=await call('/email/recover',{email:'b@example.test'}); p.advance(61);
 assert.equal((await call('/email/reset',{token:expired.token,password:'later'})).status,400);
 const base={sessionId:'session',exerciseId:'squat',order:0,planned:{reps:5,kg:10},actual:{reps:5,kg:10}};
 const op=(id,operationId,expectedRevision,patch={})=>({id,operationId,expectedRevision,payload:{...base,...patch}});
 await call('/consent',{enabled:true},a); await call('/consent',{enabled:true},b2);
 const first=op('set-1','op-1',0);
 assert.equal((await call('/records/write',{...first,ownerId:'B'},a)).status,400);
 await call('/records/write',first,a); // The first acknowledgement is lost to the client.
 const committed=await call('/records/write',first,a);
 assert.equal(committed.record.revision,1);
 assert.deepEqual((await call('/records/write',first,a)).record,committed.record);
 assert.equal((await call('/records/history',{id:'set-1'},a)).versions.length,1);
 assert.equal((await call('/records/list')).status,401);
 assert.equal((await call('/records/write',op('set-1','op-1',0,{order:3}),a)).status,409);
 assert.equal((await call('/records/get',{id:'set-1'},b2)).status,404);
 assert.deepEqual((await call('/records/list',{},b2)).records,[]);
 assert.equal((await call('/records/write',op('set-1','b-op',1),b2)).status,409);
 assert.equal((await call('/records/history',{id:'set-1'},b2)).status,404);
 assert.equal((await call('/records/write',op('set-2','op-2',0),a)).status,200);
 assert.equal((await call('/records/write',op('set-1','op-3',1,{order:1}),a)).record.revision,2);
 const conflict=await call('/records/write',op('set-1','op-4',1,{order:2}),a);
 assert.equal(conflict.status,409); assert.equal(conflict.current.order,1);
 assert.equal((await call('/records/get',{id:'set-2'},a)).record.order,0);
 const history=await call('/records/history',{id:'set-1'},a);
 assert.deepEqual(history.versions.map(v=>v.order),[0,1]);
 const restored=await call('/records/restore',{id:'set-1',operationId:'restore',expectedRevision:2,revision:1},a);
 assert.equal(restored.record.order,0); assert.equal(restored.record.revision,3);
 await call('/consent',{enabled:false},a);
 assert.equal((await call('/records/write',op('set-3','op-5',0),a)).status,403);
 await call('/consent',{enabled:true},a);
 const removed=await call('/records/delete',{id:'set-1',operationId:'delete',expectedRevision:3},a);
 assert.equal(removed.record.revision,4); assert.ok(removed.record.deletedAt);
 assert.equal((await call('/records/write',op('set-1','stale',3),a)).status,409);
 assert.equal((await call('/records/list',{},a)).records.find(r=>r.id==='set-1').revision,4);
 p.advance(3601); assert.equal((await call('/records/write',op('set-3','offline',0),a)).status,401);
 const a2=(await call('/google/callback',{state:(await call('/google/start',{account:'A'})).state})).token;
 assert.equal((await call('/records/write',op('set-3','offline',0),a2)).status,200);
 await call('/session/revoke',{},a2); assert.equal((await call('/records/list',{},a2)).status,401);
});

test('two simulated devices retain owner-specific offline work and gate before sending', async t=>{
 const p=await startProvider();t.after(()=>p.close());
 const {SimulatedDevice}=await import('./remote-client.mjs');
 const a=new SimulatedDevice(p.url), b=new SimulatedDevice(p.url);
 await a.google('A'); await b.email('b@example.test','old');
 await a.consent(true); await b.consent(true);
 const payload={sessionId:'s',exerciseId:'e',order:0,planned:{reps:1,kg:1},actual:{reps:1,kg:1}};
 const pending={id:'offline',operationId:'offline-1',expectedRevision:0,payload};
 a.enqueue(pending);a.online=false;
 assert.equal((await a.flush()).sent,0);assert.equal(a.pending.length,1);
 assert.equal(b.pending.length,0);assert.equal((await b.list()).records.length,0);
 await a.email('b@example.test','old');assert.equal(a.pending.length,0);
 await a.google('A');assert.equal(a.pending.length,1);
 a.online=true;await a.consent(false);
 assert.equal((await a.flush()).sent,0);assert.equal(a.pending.length,1);
 await a.consent(true);p.advance(3601);
 assert.equal((await a.flush()).sent,0);assert.equal(a.pending.length,1);
 await a.google('A');assert.equal((await a.flush()).sent,1);assert.equal(a.pending.length,0);
 assert.equal((await a.list()).records.length,1);assert.equal((await b.google('A'),(await b.list()).records.length),1);
});

test('temporary outage and quota exhaustion retain queued writes until one successful retry', async t=>{
 const p=await startProvider();t.after(()=>p.close());
 const {SimulatedDevice}=await import('./remote-client.mjs');
 const a=new SimulatedDevice(p.url), observer=new SimulatedDevice(p.url);
 await a.google('A');await observer.google('A');await a.consent(true);
 const payload={sessionId:'s',exerciseId:'e',order:0,planned:{reps:1,kg:1},actual:{reps:1,kg:1}};
 for(const [status,id] of [[503,'outage'],[507,'quota']]){
  const write={id,operationId:`op-${id}`,expectedRevision:0,payload};
  a.enqueue(write);p.failWrites(status);
  assert.equal((await a.request('/records/write',write)).status,status);
  assert.equal((await a.flush()).sent,0);assert.equal(a.pending.length,1);
  assert.equal((await observer.list()).records.some(r=>r.id===id),false);
  p.failWrites(null);
  assert.equal((await a.flush()).sent,1);assert.equal(a.pending.length,0);
  assert.equal((await a.request('/records/write',write)).record.revision,1);
  const history=await observer.request('/records/history',{id});
  assert.equal(history.versions.length,1);
 }
});
