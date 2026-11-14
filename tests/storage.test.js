import {test} from 'node:test';
import assert from 'node:assert/strict';
import {validateBackup,createBackupService} from '../src/data/backup.js';
import {validateRecord} from '../src/domain/model.js';
const owner='local:test';
const snapshot=()=>({version:1,ownerId:owner,storeVersion:1,entities:[],events:[],queue:[],meta:[]});
test('backup rejects unsupported versions, foreign owners, duplicate keys and broken canonical references',()=>{
 assert.deepEqual(validateBackup(owner,snapshot()),snapshot());
 assert.throws(()=>validateBackup(owner,{...snapshot(),version:2}),/version/);
 assert.throws(()=>validateBackup('foreign',snapshot()),/owner/);
 assert.throws(()=>validateBackup(owner,{...snapshot(),meta:[{ownerId:owner,key:'x'},{ownerId:owner,key:'x'}]}),/duplicate/);
 const record={schemaVersion:1,ownerId:owner,id:'s',revision:1,updatedAt:'2026-11-13T00:00:00.000Z',origin:'local',date:'2026-11-13',place:'gym',status:'scheduled',planRevision:0,setIds:['missing']};
 assert.throws(()=>validateBackup(owner,{...snapshot(),entities:[{ownerId:owner,id:'s',collection:'workoutSessions',value:record}]}),/reference/);
});
test('view projection stores references and preferences with a validated owner envelope',()=>{
 const value={schemaVersion:1,ownerId:owner,id:'current',revision:0,updatedAt:'2026-11-13T00:00:00.000Z',origin:'local',profile:{name:'Synthetic'},weekIds:['s'],historyIds:[],selectedDay:0,extensions:{}};
 assert.deepEqual(validateRecord('appStates',value),value);
 assert.throws(()=>validateRecord('appStates',{...value,weekIds:[null]}),TypeError);
});

test('database-open failure returns recoverable originals and refuses false durable success',async()=>{
 const {createAppPersistence}=await import('../src/data/app-persistence.js');
 const {legacyFixture}=await import('./fixtures/legacy.js');const raw=JSON.stringify(legacyFixture());
 const service=await createAppPersistence({open:async()=>{throw new Error('DB unavailable');},legacyStorage:{getItem:key=>key.endsWith('recovery')?' {raw recovery':raw}});
 assert.equal(service.initialState.profile.name,'Synthetic');
 assert.deepEqual(service.originals.map(s=>s.raw),[raw,' {raw recovery']);
 await assert.rejects(()=>service.save(service.initialState),/DB unavailable/);
 await assert.rejects(()=>service.exportBackup(),/unavailable/);service.close();
});

test('pre-restore snapshots are exportable for recovery with owner validation',async()=>{
 const before=snapshot();const service=createBackupService({snapshots:async()=>[{key:'snapshot:1',value:{createdAt:'2026-11-13T00:00:00.000Z',snapshot:before}}]});
 const exported=await service.exportPrevious(owner);
 assert.deepEqual(JSON.parse(await exported.text()),before);
 await assert.rejects(()=>service.exportPrevious('foreign'),/owner/);
});

test('backup rejects non-JSON metadata rather than silently truncating it on export',()=>{
 const extra=[];extra.note='would disappear';
 assert.throws(()=>validateBackup(owner,{...snapshot(),meta:[{ownerId:owner,key:'future',value:extra}]}),TypeError);
});

test('restore validation rejects unmountable profile and malformed migration metadata while preserving extensions',async()=>{
 const {canonicalFixture,malformedRestores}=await import('./fixtures/canonical.js');
 const valid=canonicalFixture(owner);valid.meta.push({ownerId:owner,key:'future-key',value:{untouched:[1,null,'x']}});
 assert.deepEqual(validateBackup(owner,valid),valid);
 for(const malformed of malformedRestores(owner))assert.throws(()=>validateBackup(owner,malformed),/profile|locales|migration|projection/i);
});

test('malformed restore never reaches preview capture or repository restoration',async()=>{
 const {malformedRestores}=await import('./fixtures/canonical.js');let captures=0,restores=0;
 const service=createBackupService({capture:async()=>{captures++;return snapshot();},restore:async()=>{restores++;}});
 for(const malformed of malformedRestores(owner))await assert.rejects(()=>service.restoreBackup(owner,JSON.stringify(malformed)),/profile|locales|migration|projection/i);
 assert.equal(captures,0);assert.equal(restores,0);
});

test('a UI snapshot retained across a workout commit cannot overwrite the newer displayed session',async()=>{
 const projection=await import('../src/data/app-projection.js');
 assert.equal(typeof projection.assertDisplayedWorkoutRevision,'function','workout freshness guard must protect the common UI writer');
 const before={week:[{_sessionId:'opaque-session',sessionRevision:1}],history:[]};
 const after={week:[{_sessionId:'opaque-session',sessionRevision:2}],history:[]};
 assert.throws(()=>projection.assertDisplayedWorkoutRevision(before,after),/revision|vista/i);
 assert.doesNotThrow(()=>projection.assertDisplayedWorkoutRevision({...after,selectedDay:3},after));
});
