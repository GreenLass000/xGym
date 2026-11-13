import {legacyFixture} from './legacy.js';
import {migrateV1,envelope} from '../../src/data/migration.js';
export function canonicalFixture(owner='local:test') {
 const migration=migrateV1(JSON.stringify(legacyFixture()),null,owner);
 const state=migration.state;
 const view={...envelope(owner,'current'),profile:state.profile,selectedDay:state.selectedDay,extensions:{future:{keep:true}},weekIds:state.week.map(d=>d._sessionId),historyIds:state.history.map(d=>d._sessionId)};
 return {version:1,ownerId:owner,storeVersion:1,entities:[...Object.entries(migration.records).flatMap(([collection,records])=>records.map(value=>({ownerId:owner,collection,id:value.id,value}))),{ownerId:owner,collection:'appStates',id:'current',value:view}],events:[],queue:[],meta:[{ownerId:owner,key:'version',value:1},{ownerId:owner,key:'migration-v1',value:migration}]};
}
export function malformedRestores(owner='local:test') {
 const profile=canonicalFixture(owner);profile.entities.find(r=>r.collection==='appStates').value.profile={name:42};
 const migration=canonicalFixture(owner);migration.meta.find(r=>r.key==='migration-v1').value={unexpected:true};
 return [profile,migration];
}
