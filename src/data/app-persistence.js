import {createPersonalService,DEFAULT_ATTACHMENT_LIMIT} from '../personal/service.js';
import {createEmotionService} from '../emotions/service.js';
import {createBodyService} from '../body/issues.js';
import {createHealthService} from '../health/records.js';
import {createStatsService} from '../stats/metrics.js';
import {createHarbizImportService} from '../imports/harbiz.js';
import {createNavigationService} from '../navigation.js';
import {createWorkoutService} from '../workouts/session.js';
import {createPlanningService} from '../planning/proposals.js';
import {createLibraryService} from '../exercises/collections.js';
import {validateAppProjection,assertDisplayedWorkoutRevision} from './app-projection.js';
export {hydrateSnapshot} from './app-projection.js';
import {openDatabase,localOwner} from './database.js';
import {createRepository} from './repository.js';
import {createBackupService} from './backup.js';
import {migrateV1,projectDay,envelope,stableJSON,validateMigration} from './migration.js';
import {normalizeLegacyState} from './legacy-state.js';

export const LEGACY_KEYS=['xgym-prototype-v1','xgym-prototype-v1-recovery'];
const withoutVersion=record=>{const {revision,updatedAt,...data}=record;return data;};
function assignIds(state) {
 for(const list of ['week','history'])for(const day of state[list]){
  day._sessionId??=`local-session:${day.date}`;
  day.exercises.forEach((e,ei)=>e.sets.forEach((s,si)=>{s._setId??=`${day._sessionId}:exercise:${ei}:${e.id}:set:${si}`;}));
 }
 return state;
}
function projection(state,owner) {
 const {week,history,profile,selectedDay,...extensions}=state;
 return {...envelope(owner,'current'),profile,selectedDay,extensions,weekIds:week.map(d=>d._sessionId),historyIds:history.map(d=>d._sessionId)};
}

export async function createAppPersistence({db,open=openDatabase,now=()=>Date.now(),attachmentLimit=DEFAULT_ATTACHMENT_LIMIT,timeZone=Intl.DateTimeFormat().resolvedOptions().timeZone,legacyStorage={getItem:key=>globalThis.localStorage?.getItem(key)??null}}={}) {
 const originals=[];let readError=null;
 for(const key of LEGACY_KEYS){try{originals.push({key,raw:legacyStorage?.getItem(key)??null});}catch(error){readError=error;originals.push({key,raw:null,unreadable:true});}}
 let ownerId=`local:unavailable:${crypto.randomUUID()}`,repository,backup,migration,baseline,connection=db;
 let initialError=readError;
 try {
  connection??=await open();ownerId=await localOwner(connection);repository=createRepository(connection,{attachmentLimit});backup=createBackupService(repository,{attachmentLimit});
  const captured=await repository.metadata(ownerId,'migration-v1');
  if(captured)validateMigration(captured,ownerId);
  migration=captured??migrateV1(originals[0].raw,originals[1].raw,ownerId);
  if(!captured){if(readError)throw readError;await repository.importMigration(ownerId,migration);}
  baseline=await repository.capture(ownerId);
 }catch(error){initialError=error;}
 migration??=migrateV1(originals[0].raw,originals[1].raw,ownerId);
 let initialState=null;
 try{initialState=baseline?validateAppProjection(baseline):null;}catch(error){initialError=error;}
 initialState??=migration.state;
 let displayBaseline=initialState?structuredClone(initialState):null;
 let pending=Promise.resolve();let closed=false,closing;
 const libraryWrite=changes=>{
  if(closed)return Promise.reject(new Error('Persistence is closed'));
  const execute=async()=>{
   if(!repository||!baseline||initialError)throw initialError??new Error('Storage unavailable');
   const results=await repository.batch(ownerId,changes,{operationId:crypto.randomUUID(),expectedVersion:baseline.storeVersion});
   // Advance only our own committed records/version. Never capture and silently
   // adopt a concurrent workout edit which this UI has not displayed.
   const entities=new Map(baseline.entities.map(row=>[`${row.collection}/${row.id}`,row]));
   results.forEach((value,index)=>{const collection=changes[index].collection;entities.set(`${collection}/${value.id}`,{ownerId,collection,id:value.id,value});});
   baseline={...baseline,storeVersion:baseline.storeVersion+1,entities:[...entities.values()]};
   return results;
  };
  const result=pending.catch(()=>{}).then(execute);pending=result;return result;
 };
 const library=createLibraryService({repository,ownerId,write:libraryWrite,isWritable:()=>!closed&&!!baseline&&!initialError});
 let displayEpoch=0;
 const planningTransact=builder=>{
  if(closed)return Promise.reject(new Error('Persistence is closed'));
  const execute=async()=>{
   if(!repository||!baseline||initialError)throw initialError??new Error('Storage unavailable');
   const built=builder(structuredClone(baseline));
   const asynchronous=!!built&&typeof built.then==='function';
   const transaction=asynchronous?await built:built;
   if(asynchronous&&closed)throw new Error('Persistence is closed');
   if(transaction.verifyVersion&&(await repository.capture(ownerId)).storeVersion!==baseline.storeVersion)throw new Error('Store revision changed');
   let results=[];
   if(transaction.changes.length){
    // A malformed projection must fail before commit, never after replacing the
    // plan. Reuse the same validation boundary as backup restore.
    if(transaction.refreshDisplay){
     const preview=new Map(baseline.entities.map(row=>[`${row.collection}/${row.id}`,row]));
     for(const {collection,record}of transaction.changes)preview.set(`${collection}/${record.id}`,{ownerId,collection,id:record.id,value:record});
     validateAppProjection({...baseline,entities:[...preview.values()]});
    }
    results=await repository.batch(ownerId,transaction.changes,{operationId:transaction.operationId??crypto.randomUUID(),expectedVersion:baseline.storeVersion});
    const entities=new Map(baseline.entities.map(row=>[`${row.collection}/${row.id}`,row]));
    results.forEach((value,index)=>{const change=transaction.changes[index],collection=change.collection;const record=change.remove?{...value.previousVersion,revision:value.baseRevision+1,updatedAt:value.updatedAt,deletedAt:value.updatedAt}:value;entities.set(`${collection}/${record.id}`,{ownerId,collection,id:record.id,value:record});});
    baseline={...baseline,storeVersion:baseline.storeVersion+1,entities:[...entities.values()]};
   }
   if(transaction.refreshDisplay){displayBaseline=validateAppProjection(baseline);displayEpoch++;}
   return transaction.result(results);
  };
  const result=pending.catch(()=>{}).then(execute);pending=result;return result;
 };
 const planning=createPlanningService({ownerId,transact:planningTransact,library,currentState:()=>structuredClone(displayBaseline)});
 const personal=createPersonalService({ownerId,transact:planningTransact,attachmentLimit});
 const emotions=createEmotionService({ownerId,transact:planningTransact,now,timeZone});
 const body=createBodyService({ownerId,transact:planningTransact});
 const health=createHealthService({
  ownerId,transact:planningTransact,now:()=>new Date(now()).toISOString(),
  // Read current permissions without adopting another tab's write baseline.
  async readSnapshot(){
   await pending.catch(()=>{});
   if(closed)throw new Error('Persistence is closed');
   if(!repository||!baseline||initialError)throw initialError??new Error('Storage unavailable');
   return repository.capture(ownerId);
  },
 });
 const workouts=createWorkoutService({ownerId,transact:planningTransact,currentState:()=>structuredClone(displayBaseline),now,resolveExerciseId:id=>library.resolveExerciseId(id)??id});
 const navigation=createNavigationService({ownerId,transact:planningTransact,library});
 const stats=createStatsService({ownerId,transact:planningTransact,library});
 const imports=createHarbizImportService({ownerId,transact:planningTransact,library});
 const service={
  ownerId,library,planning,workouts,navigation,imports,stats,body,health,personal,emotions,originals:migration.sources.map((s,i)=>({key:LEGACY_KEYS[i],raw:s.raw,status:s.status})),
  initialState,initialError,attention:migration.status==='attention',conflicts:migration.conflicts,
  async load(){await pending;baseline=await repository.capture(ownerId);displayBaseline=validateAppProjection(baseline);return structuredClone(displayBaseline);},
  save(state){
   if(closed)return Promise.reject(new Error('Persistence is closed'));
   // Identity assignment is synchronous UI bookkeeping, never a save success.
   assignIds(state);const captured=normalizeLegacyState(structuredClone(state));const epoch=displayEpoch;
   const execute=async()=>{
    if(!repository||!baseline||initialError)throw initialError??new Error('Storage unavailable');
    if(epoch!==displayEpoch||captured.planningRevision!==displayBaseline?.planningRevision)throw new Error('Display revision changed: actualiza la vista aprobada');
    const previous=new Map(baseline.entities.map(r=>[`${r.collection}/${r.id}`,r.value]));
    const canonical=validateAppProjection(baseline);
    const imported=new Map((canonical?.history??[]).filter(day=>{const source=previous.get(`workoutSessions/${day._sessionId}`);return source?.readOnlySource||source?.origin==='harbiz';}).map(day=>[day._sessionId,day]));
    if(captured.week.some(day=>{const source=previous.get(`workoutSessions/${day._sessionId}`);return source?.readOnlySource||source?.origin==='harbiz';}))throw new Error('El historial importado no puede ser una sesión activa');
    const seen=new Set();captured.history=captured.history.filter(day=>!imported.has(day._sessionId)||!seen.has(day._sessionId)&&seen.add(day._sessionId)).map(day=>imported.has(day._sessionId)?structuredClone(imported.get(day._sessionId)):day);
    for(const [id,day] of imported)if(!seen.has(id))captured.history.push(structuredClone(day));
    assertDisplayedWorkoutRevision(captured,displayBaseline);
    const candidates=new Map();
    const displayedDays=new Map();const displayedSets=new Map();
    for(const list of ['history','week'])for(const day of displayBaseline?.[list]??[]){
     displayedDays.set(day._sessionId,day);
     for(const exercise of day.exercises)for(const set of exercise.sets)displayedSets.set(set._setId,{set,targetReps:exercise.targetReps});
    }
    for(const list of ['history','week'])for(const day of captured[list]){
     const source=previous.get(`workoutSessions/${day._sessionId}`);
     if(source?.readOnlySource||source?.origin==='harbiz')continue;
     const existing=previous.get(`workoutSessions/${day._sessionId}`);
     const {session,sets}=projectDay(day,ownerId,day._sessionId,existing?.place??captured.profile.place,existing?.origin??'local');
     if(existing){
      session.planRevision=existing.planRevision;
      if(stableJSON(day)===stableJSON(displayedDays.get(day._sessionId)))session.status=existing.status;
     }
     if(new Set(session.setIds).size!==session.setIds.length)throw new Error('Identidad de serie duplicada');
     candidates.set(`workoutSessions/${session.id}`,{collection:'workoutSessions',record:session});
     for(const set of sets){
      const old=previous.get(`workoutSets/${set.id}`);const shown=displayedSets.get(set.id);
      if(old){
       if(old.ownerId!==ownerId||old.sessionId!==session.id||old.exerciseId!==set.exerciseId||old.origin!==session.origin)throw new Error('Identidad de serie pertenece a otra sesión, ejercicio u origen');
       set.origin=old.origin;
       // The compatibility UI edits performed values, not per-set prescriptions.
       // New sets get an initial plan; existing plans change only through an
       // explicit canonical plan edit, never a shared exercise.targetReps.
       set.planned=old.planned;
       // A compatibility render cannot turn unknown measurements into recorded
       // work, or rewrite fields which this UI did not edit.
       if(shown&&stableJSON(shown.set)===stableJSON(set.legacySet)){
        set.actual=old.actual;set.draft=old.draft??set.draft;set.completed=old.completed??set.completed;set.legacySet=old.legacySet??set.legacySet;
       }
      }
      const staged=candidates.get(`workoutSets/${set.id}`);if(staged&&(staged.record.sessionId!==set.sessionId||staged.record.exerciseId!==set.exerciseId))throw new Error('Identidad de serie duplicada entre sesiones');
      candidates.set(`workoutSets/${set.id}`,{collection:'workoutSets',record:set});
     }
    }
    candidates.set('appStates/current',{collection:'appStates',record:projection(captured,ownerId)});
    const changes=[];
    for(const [key,{collection,record}]of candidates){
     const old=previous.get(key);
     const merged={...old,...record,revision:old?.revision??0,updatedAt:old?.updatedAt??record.updatedAt};
     if(!old||stableJSON(withoutVersion(old))!==stableJSON(withoutVersion(merged)))changes.push({collection,record:merged,expectedRevision:merged.revision});
    }
    if(changes.length)await repository.batch(ownerId,changes,{operationId:crypto.randomUUID(),expectedVersion:baseline.storeVersion});
    // Keep this writer's exact committed baseline, never adopt concurrent writes
    // and then overwrite them on the next input without showing a conflict.
    if(changes.length){
     for(const change of changes){const old=previous.get(`${change.collection}/${change.record.id}`);previous.set(`${change.collection}/${change.record.id}`,{...change.record,revision:(old?.revision??0)+1});}
     baseline={...baseline,storeVersion:baseline.storeVersion+1,entities:[...previous.entries()].map(([key,value])=>({ownerId,collection:key.slice(0,key.indexOf('/')),id:value.id,value}))};
    }
    displayBaseline=structuredClone(captured);
   };
   const result=pending.catch(()=>{}).then(execute);pending=result;return result;
  },
  async exportBackup(){await pending.catch(()=>{});if(!backup)throw new Error('Storage unavailable');return backup.exportBackup(ownerId);},
  async exportPrevious(){await pending.catch(()=>{});if(!backup)throw new Error('Storage unavailable');return backup.exportPrevious(ownerId);},
  async previewRestore(file){await pending.catch(()=>{});return backup.restoreBackup(ownerId,file);},
  confirmRestore(token){
   if(closed)return Promise.reject(new Error('Persistence is closed'));
   const restore=async()=>{
    await backup.confirmRestore(ownerId,token,{approved:true});
    displayEpoch++;
    try{baseline=await repository.capture(ownerId);displayBaseline=validateAppProjection(baseline);initialError=null;return structuredClone(displayBaseline);}
    catch(error){initialError=error;error.restoreCommitted=true;throw error;}
   };
   const result=pending.catch(()=>{}).then(restore);pending=result;return result;
  },
  async flush(){
   let observed;
   do { observed=pending; await observed; } while(observed!==pending);
  },
  close(){closed=true;closing??=pending.catch(()=>{}).then(()=>connection?.close());return closing;},
 };
 return service;
}
