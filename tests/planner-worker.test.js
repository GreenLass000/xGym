import {test} from 'node:test';
import assert from 'node:assert/strict';
import {calculateBlock} from '../src/planning/calculator.js';
import {proposeBlock} from '../src/planning/planner.js';
import {profile,exercises} from './fixtures/planning.js';

test('calculator delegates to worker and returns its exact result',async()=>{
 const args=[profile,exercises(),[],'2026-10-26',1,{}];
 const expected=proposeBlock(...args);
 class WorkerStub { postMessage(data){assert.deepEqual(data,args);queueMicrotask(()=>this.onmessage({data:{result:expected}}));} terminate(){} }
 assert.deepEqual(await calculateBlock(...args,{WorkerClass:WorkerStub}),expected);
});
test('worker errors reject and terminate',async()=>{
 let terminated=false;
 class WorkerStub { postMessage(){queueMicrotask(()=>this.onerror({message:'worker failed',preventDefault(){}}));} terminate(){terminated=true;} }
 await assert.rejects(calculateBlock(profile,[],[],'2026-10-26',1,{}, {WorkerClass:WorkerStub}),/worker failed/);
 assert.equal(terminated,true);
});
