import { test } from 'node:test';
import assert from 'node:assert/strict';
import { validateRecord, MODEL_VERSION } from '../src/domain/model.js';

const envelope=()=>({schemaVersion:1,ownerId:'owner-A',id:'record-1',revision:0,updatedAt:'2026-10-25T01:30:00.000Z',origin:'local'});
const session=()=>({...envelope(),date:'2026-10-25',place:'gym',status:'scheduled',planRevision:0,setIds:['set-1']});
const set=()=>({...envelope(),sessionId:'session-1',exerciseId:'push-up',order:0,planned:{reps:8,kg:0},actual:{reps:null,kg:null}});
const video=()=>({schemaVersion:1,id:'video-1',exerciseId:'push-up',url:'https://example.com/push-up',source:'manual',language:'es',rightsStatus:'unknown',reviewStatus:'pending',reviewedAt:null});
const fixtures={
 workoutSessions:session,
 workoutSets:set,
 exerciseVideos:video,
 planProposals:()=>({...envelope(),baseRevision:0,changes:[],reasons:['Cambio solicitado'],status:'pending'}),
 privacyPolicies:()=>({...envelope(),category:'personal',storage:'local',consent:false,version:1}),
 changeEvents:()=>({...envelope(),entity:'workoutSessions',recordId:'session-1',operation:'save',previousVersion:null,baseRevision:0,authorId:'owner-A',deviceId:'device-A'}),
 syncOperations:()=>({...envelope(),operationId:'op-1',recordId:'session-1',category:'workout',baseRevision:0,payload:{},status:'pending'}),
};

test('versioned records keep unknown data without aliasing the caller or inventing work', () => {
 assert.equal(MODEL_VERSION,1);
 const value=set();value.extension={sourceRow:42,details:['kept']};
 const result=validateRecord('workoutSets',value);
 assert.deepEqual(result,value);
 assert.deepEqual(result.actual,{reps:null,kg:null});
 assert.equal(result.planned.kg,0,'bodyweight is a real zero, not missing');
 result.extension.details.push('modified');
 assert.deepEqual(value.extension.details,['kept']);
 assert.doesNotThrow(()=>validateRecord('workoutSets',{...set(),actual:{reps:0,kg:0}}));
});

test('all private entity envelopes require owner, identity, revision, UTC instant and origin', () => {
 for(const [collection,make] of Object.entries(fixtures).filter(([name])=>name!=='exerciseVideos')) {
  assert.deepEqual(validateRecord(collection,make()),make());
  for(const [key,bad] of [['ownerId',undefined],['ownerId',' '],['id',''],['revision',NaN],['revision',-1],['revision',0.5],['revision',Number.MAX_SAFE_INTEGER+1],['updatedAt','2026-02-30T00:00:00Z'],['updatedAt','2026-10-25T02:30:00+01:00'],['origin','unknown'],['schemaVersion',2],['schemaVersion',undefined]]) {
   const value=make();value[key]=bad;
   assert.throws(()=>validateRecord(collection,value),TypeError,`${collection}.${key} must reject ${bad}`);
  }
 }
 assert.throws(()=>validateRecord('unknown',session()),TypeError);
});

test('sessions reject impossible civil dates, invalid state and missing set references', () => {
 for(const patch of [{date:'2026-02-29'},{date:'2026-04-31'},{status:'pending'},{place:null},{planRevision:Infinity},{setIds:[null]}])assert.throws(()=>validateRecord('workoutSessions',{...session(),...patch}),TypeError);
 for(const status of ['scheduled','in-progress','completed','skipped','rest'])assert.equal(validateRecord('workoutSessions',{...session(),status}).status,status);
});

test('set measurements reject non-finite, missing, negative and coerced values at either stage', () => {
 for(const stage of ['planned','actual'])for(const bad of [NaN,Infinity,-Infinity,-1,'0',undefined])for(const field of ['reps','kg']) {
  const value=set();value[stage][field]=bad;
  assert.throws(()=>validateRecord('workoutSets',value),TypeError,`${stage}.${field} ${bad}`);
 }
 for(const patch of [{sessionId:''},{exerciseId:null},{order:-1},{order:0.5},{planned:null},{actual:null}])assert.throws(()=>validateRecord('workoutSets',{...set(),...patch}),TypeError);
 const value=set();value.extension={score:NaN};assert.throws(()=>validateRecord('workoutSets',value),TypeError);
 const cyclic=set();cyclic.extension=cyclic;assert.throws(()=>validateRecord('workoutSets',cyclic),TypeError);
});

test('video URL alone never becomes validation and does not require a private owner', () => {
 const result=validateRecord('exerciseVideos',video());
 assert.equal(result.reviewStatus,'pending');assert.equal(result.reviewedAt,null);
 assert.equal(result.ownerId,undefined);
 for(const status of ['pending','validated','rejected','unavailable'])assert.equal(validateRecord('exerciseVideos',{...video(),reviewStatus:status}).reviewStatus,status);
 assert.doesNotThrow(()=>validateRecord('exerciseVideos',{...video(),url:null,reviewStatus:'unavailable'}));
 assert.throws(()=>validateRecord('exerciseVideos',{...video(),reviewStatus:'yes'}),TypeError);
});

test('proposal status, policy opt-in and queue/event fields have explicit boundaries', () => {
 assert.throws(()=>validateRecord('planProposals',{...fixtures.planProposals(),baseRevision:-1}),TypeError);
 assert.throws(()=>validateRecord('planProposals',{...fixtures.planProposals(),status:'applied'}),TypeError);
 assert.throws(()=>validateRecord('privacyPolicies',{...fixtures.privacyPolicies(),storage:'cloud'}),TypeError);
 assert.doesNotThrow(()=>validateRecord('privacyPolicies',{...fixtures.privacyPolicies(),storage:'cloud',consent:true}));
 assert.throws(()=>validateRecord('privacyPolicies',{...fixtures.privacyPolicies(),category:'public'}),TypeError);
 assert.throws(()=>validateRecord('syncOperations',{...fixtures.syncOperations(),operationId:''}),TypeError);
 assert.throws(()=>validateRecord('changeEvents',{...fixtures.changeEvents(),previousVersion:[]} ),TypeError);
});

test('JSON boundary rejects Symbol keys, decorated arrays, sparse arrays and hidden properties without loss',()=>{
 for(const extension of [Object.assign({}, {[Symbol('secret')]:1}), Object.assign([], {metadata:{score:NaN}}),new Array(2),Object.defineProperty({},'hidden',{value:42})]) {
  assert.throws(()=>validateRecord('workoutSets',{...set(),extension}),TypeError);
 }
});

test('new proposal comparison rejects malformed entries while legacy proposals remain valid',()=>{
 const old=fixtures.planProposals();assert.doesNotThrow(()=>validateRecord('planProposals',old));
 assert.throws(()=>validateRecord('planProposals',{...old,inputFingerprint:'x',comparison:[{date:'2026-11-09',before:null,after:null,reasons:'bad',sourceIds:[],preserved:false}]}),TypeError);
});

test('fingerprinted proposals require a complete comparison aligned with their changes',()=>{
 const p={...fixtures.planProposals(),inputFingerprint:'x',changes:[{type:'replace-days',days:[{date:'2026-11-09',exercises:[]}]}]};
 assert.throws(()=>validateRecord('planProposals',p),TypeError);
 assert.throws(()=>validateRecord('planProposals',{...p,comparison:[{date:'2026-11-09',before:null,after:null,reasons:[],sourceIds:[],preserved:false}]}),TypeError);
});

test('fingerprinted proposal rejects a comparison that describes different exercises',()=>{
 const day={date:'2026-11-09',exercises:[{id:'squat'}]};const p={...fixtures.planProposals(),inputFingerprint:'x',changes:[{type:'replace-days',days:[day]}],comparison:[{date:day.date,before:null,after:{date:day.date,exercises:[{id:'press'}]},reasons:[],sourceIds:[],preserved:false}]};
 assert.throws(()=>validateRecord('planProposals',p),TypeError);
});

test('progression comparison rejects a different prescribed change',()=>{
 const before={date:'2026-11-09',exercises:[{id:'squat',sets:[{planned:{kg:40,reps:8}}]}]};const after=structuredClone(before);after.exercises[0].sets[0].planned.kg=99;
 const p={...fixtures.planProposals(),inputFingerprint:'x',changes:[{type:'progression',exerciseId:'squat',planned:{kg:42,reps:8}}],comparison:[{date:before.date,before,after,reasons:[],sourceIds:['session','set'],preserved:false}]};const valid=structuredClone(p);valid.comparison[0].after.exercises[0].sets[0].planned.kg=42;assert.doesNotThrow(()=>validateRecord('planProposals',valid));assert.throws(()=>validateRecord('planProposals',{...valid,comparison:[]}),TypeError);assert.throws(()=>validateRecord('planProposals',p),TypeError);
});
