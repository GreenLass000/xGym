import {normalizeLegacyState} from './legacy-state.js';
import {validateRecord} from '../domain/model.js';

const epoch='1970-01-01T00:00:00.000Z';
export function envelope(ownerId,id,origin='local') {
 return {schemaVersion:1,ownerId,id,revision:0,updatedAt:epoch,origin};
}
// Stable canonical JSON for comparisons/idempotency; only validated JSON inputs.
export function stableJSON(value) {
 if(Array.isArray(value))return `[${value.map(stableJSON).join(',')}]`;
 if(value&&typeof value==='object')return `{${Object.keys(value).sort().map(k=>`${JSON.stringify(k)}:${stableJSON(value[k])}`).join(',')}}`;
 return JSON.stringify(value);
}

/** Pure, repeatable migration. Both original strings remain available even when
 * one cannot be parsed. Contradictory dates become retained variants, never an
 * implicit overwrite. The selected UI source is explicit in selectedSource. */
export function migrateV1(raw,recoveryRaw,ownerId) {
 if(typeof ownerId!=='string'||!ownerId.trim())throw new TypeError('ownerId required');
 const records={workoutSessions:[],workoutSets:[]};const mappings={};const conflicts=[];const dates=new Map();
 const sources=[['primary',raw],['recovery',recoveryRaw]].map(([name,bytes])=>{
  if(bytes===null)return {name,raw:null,status:'absent',state:null};
  if(typeof bytes!=='string')throw new TypeError('Original must be a string or null');
  try{
   const state=normalizeLegacyState(JSON.parse(bytes));
   // Validate conversion before joining sources so one malformed source cannot
   // abort recovery of the other or leave a half-built set of mappings.
   for(const day of [...state.week,...state.history])projectDay(day,ownerId,'validation',state.profile.place,'legacy-demo');
   return {name,raw:bytes,status:'valid',state};
  }
  catch{return {name,raw:bytes,status:'corrupt',state:null};}
 });
 const usable=sources.filter(s=>s.state);
 if(usable.length===2&&stableJSON(usable[0].state.profile)!==stableJSON(usable[1].state.profile))conflicts.push({kind:'profile',sources:usable.map(s=>s.name)});
 for(const source of usable)for(const list of ['week','history'])source.state[list].forEach((day,index)=>{
  const fingerprint=stableJSON(day);const variants=dates.get(day.date)??[];
  let existing=variants.find(v=>v.fingerprint===fingerprint);
  if(!existing){
   const id=`v1-session:${day.date}:${variants.length}`;
   existing={fingerprint,id};variants.push(existing);dates.set(day.date,variants);
   if(variants.length>1)conflicts.push({date:day.date,sessionIds:variants.map(v=>v.id),source:source.name});
   const material=projectDay(day,ownerId,id,source.state.profile.place,'legacy-demo');
   records.workoutSessions.push(material.session);records.workoutSets.push(...material.sets);
  }
  day._sessionId=existing.id;
  day.exercises.forEach((exercise,ei)=>exercise.sets.forEach((set,si)=>{set._setId=`${existing.id}:exercise:${ei}:set:${si}`;}));
  mappings[`${source.name}/${list}/${index}`]=existing.id;
 });
 const selected=sources.find(s=>s.state);
 return {version:1,status:sources.some(s=>s.status==='corrupt')||conflicts.length?'attention':selected?'ready':'empty',selectedSource:selected?.name??null,state:selected?.state??null,records,mappings,conflicts,sources};
}

/** Preserve the UI day as compatibility data. Numeric entry on an unchecked
 * legacy set is a draft, not performed work or a prescribed starting weight. */
export function projectDay(day,ownerId,id,place,origin='local') {
 const sets=[];
 day.exercises.forEach((exercise,ei)=>exercise.sets.forEach((set,si)=>{
  const record={...envelope(ownerId,set._setId??`${id}:exercise:${ei}:set:${si}`,origin),sessionId:id,exerciseId:exercise.id,order:sets.length,
   planned:{reps:exercise.targetReps??null,kg:null},actual:{reps:set.done?set.reps:null,kg:set.done?set.kg:null},
   exerciseIndex:ei,setIndex:si,draft:{reps:set.reps,kg:set.kg},completed:set.done,legacySet:structuredClone(set)};
  sets.push(validateRecord('workoutSets',record));
 }));
 const active=Boolean(day.timerStarted||day.startedAt||day.elapsed||sets.some(s=>s.completed));
 const session=validateRecord('workoutSessions',{...envelope(ownerId,id,origin),date:day.date,place:place??'unknown',status:day.status==='completed'?'completed':!day.exercises.length?'rest':active?'in-progress':'scheduled',planRevision:0,setIds:sets.map(s=>s.id),elapsed:day.elapsed??0,startedAt:day.startedAt??null,timerStarted:Boolean(day.timerStarted||day.startedAt||day.elapsed),legacyDay:structuredClone(day)});
 return {session,sets};
}
