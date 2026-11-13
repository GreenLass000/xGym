import {openDatabase,localOwner} from './database.js';
import {createRepository} from './repository.js';
import {createBackupService} from './backup.js';
import {migrateV1,projectDay,envelope,stableJSON} from './migration.js';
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
/** The appStates entity contains references/preferences only. All performed
 * values and timers are reconstructed from workoutSessions/workoutSets. */
export function hydrateSnapshot(snapshot) {
 const entities=new Map(snapshot.entities.map(r=>[`${r.collection}/${r.id}`,r.value]));
 const view=entities.get('appStates/current');if(!view||view.deletedAt)return null;
 const day=id=>{
  const session=entities.get(`workoutSessions/${id}`);
  if(!session||session.deletedAt)throw new Error('Referenced session missing or removed');
  const result=structuredClone(session.legacyDay??{title:'Sesión',exercises:[],note:''});
  result._sessionId=id;result.date=session.date;result.elapsed=session.elapsed??0;result.startedAt=session.startedAt??null;result.timerStarted=session.timerStarted??false;
  result.status=session.status==='completed'?'completed':'pending';
  result.exercises.forEach(e=>{e.sets=[];});
  for(const setId of session.setIds){
   const set=entities.get(`workoutSets/${setId}`);
   if(!set||set.deletedAt)continue;
   const exercise=result.exercises[set.exerciseIndex??result.exercises.findIndex(e=>e.id===set.exerciseId)];
   if(!exercise)throw new Error('Exercise presentation missing');
   const done=set.completed??(set.actual.reps!==null||set.actual.kg!==null);
   exercise.sets.push({...set.legacySet,_setId:set.id,done,reps:done?set.actual.reps:(set.draft?.reps??set.planned.reps??null),kg:done?set.actual.kg:(set.draft?.kg??set.planned.kg??null)});
   if(set.planned.reps!==null)exercise.targetReps=set.planned.reps;
  }
  return result;
 };
 return {...structuredClone(view.extensions),profile:structuredClone(view.profile),selectedDay:view.selectedDay,week:view.weekIds.map(day),history:view.historyIds.map(day)};
}

export async function createAppPersistence({db,open=openDatabase,legacyStorage={getItem:key=>globalThis.localStorage?.getItem(key)??null}}={}) {
 const originals=[];let readError=null;
 for(const key of LEGACY_KEYS){try{originals.push({key,raw:legacyStorage?.getItem(key)??null});}catch(error){readError=error;originals.push({key,raw:null,unreadable:true});}}
 let ownerId=`local:unavailable:${crypto.randomUUID()}`,repository,backup,migration,baseline,connection=db;
 let initialError=readError;
 try {
  connection??=await open();ownerId=await localOwner(connection);repository=createRepository(connection);backup=createBackupService(repository);
  const captured=await repository.metadata(ownerId,'migration-v1');
  migration=captured??migrateV1(originals[0].raw,originals[1].raw,ownerId);
  if(!captured){if(readError)throw readError;await repository.importMigration(ownerId,migration);}
  baseline=await repository.capture(ownerId);
 }catch(error){initialError=error;}
 migration??=migrateV1(originals[0].raw,originals[1].raw,ownerId);
 let initialState=null;
 try{initialState=baseline?hydrateSnapshot(baseline):null;}catch(error){initialError=error;}
 initialState??=migration.state;
 let displayBaseline=initialState?structuredClone(initialState):null;
 let pending=Promise.resolve();let closed=false;
 const service={
  ownerId,originals:migration.sources.map((s,i)=>({key:LEGACY_KEYS[i],raw:s.raw,status:s.status})),
  initialState,initialError,attention:migration.status==='attention',conflicts:migration.conflicts,
  async load(){await pending;baseline=await repository.capture(ownerId);displayBaseline=hydrateSnapshot(baseline);return structuredClone(displayBaseline);},
  save(state){
   if(closed)return Promise.reject(new Error('Persistence is closed'));
   // Identity assignment is synchronous UI bookkeeping, never a save success.
   assignIds(state);const captured=normalizeLegacyState(structuredClone(state));
   const execute=async()=>{
    if(!repository||!baseline||initialError)throw initialError??new Error('Storage unavailable');
    const previous=new Map(baseline.entities.map(r=>[`${r.collection}/${r.id}`,r.value]));
    const candidates=new Map();
    const displayedDays=new Map();const displayedSets=new Map();
    for(const list of ['history','week'])for(const day of displayBaseline?.[list]??[]){
     displayedDays.set(day._sessionId,day);
     for(const exercise of day.exercises)for(const set of exercise.sets)displayedSets.set(set._setId,{set,targetReps:exercise.targetReps});
    }
    for(const list of ['history','week'])for(const day of captured[list]){
     const existing=previous.get(`workoutSessions/${day._sessionId}`);
     const {session,sets}=projectDay(day,ownerId,day._sessionId,existing?.place??captured.profile.place,existing?.origin??'local');
     if(existing){
      session.planRevision=existing.planRevision;
      if(stableJSON(day)===stableJSON(displayedDays.get(day._sessionId)))session.status=existing.status;
     }
     candidates.set(`workoutSessions/${session.id}`,{collection:'workoutSessions',record:session});
     for(const set of sets){
      const old=previous.get(`workoutSets/${set.id}`);const shown=displayedSets.get(set.id);
      if(old){
       set.origin=old.origin;set.planned={...old.planned,reps:set.planned.reps};
       // A compatibility render cannot turn unknown measurements into recorded
       // work, or rewrite fields which this UI did not edit.
       if(shown&&stableJSON(shown.set)===stableJSON(set.legacySet)){
        set.actual=old.actual;set.draft=old.draft??set.draft;set.completed=old.completed??set.completed;set.legacySet=old.legacySet??set.legacySet;
       }
      }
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
  async previewRestore(file){await pending;return backup.restoreBackup(ownerId,file);},
  async confirmRestore(token){await pending;await backup.confirmRestore(ownerId,token,{approved:true});baseline=await repository.capture(ownerId);displayBaseline=hydrateSnapshot(baseline);return structuredClone(displayBaseline);},
  close(){closed=true;pending.finally(()=>connection?.close()).catch(()=>{});},
 };
 return service;
}
