import {validateRecord} from '../domain/model.js';
import {envelope,stableJSON} from '../data/migration.js';
import {startRest,reviewRest,pauseRest,resumeRest,adjustRest} from './timers.js';
import {summarizeSession} from './history.js';

/** Uses the SAME transaction queue and displayed baseline as planning, library
 * and UI. This module never owns a database connection or a parallel writer. */
export function createWorkoutService({ownerId,transact,currentState,now=()=>Date.now(),newId=()=>crypto.randomUUID(),resolveExerciseId=id=>id}){
 const checkOwner=owner=>{if(owner!==ownerId)throw new Error('Owner mismatch');};
 const rows=(s,c)=>s.entities.filter(r=>r.collection===c&&!r.value.deletedAt).map(r=>r.value);
 const get=(s,c,id)=>{const r=rows(s,c).find(r=>r.id===id);if(!r)throw new Error('Record missing: '+id);if(r.ownerId!==ownerId)throw new Error('Owner mismatch');return r;};
 const put=(collection,record)=>({collection,record:validateRecord(collection,record),expectedRevision:record.revision});
 const validateFeedback=feedback=>{
  for(const field of ['note','sensations','pain'])if(feedback[field]!==undefined&&feedback[field]!==null&&typeof feedback[field]!=='string')throw new Error('Invalid '+field);
  const effort=value=>{if(value!==undefined&&value!==null&&(!Number.isInteger(value)||value<1||value>10))throw new Error('Invalid effort');};effort(feedback.effort);
  if(feedback.exerciseFeedback!==undefined){if(!Array.isArray(feedback.exerciseFeedback))throw new Error('Invalid exercise feedback');for(const f of feedback.exerciseFeedback){effort(f.effort);if(f.pain!==undefined&&f.pain!==null&&typeof f.pain!=='string')throw new Error('Invalid pain');}}
 };
 const editable=session=>{if(['completed','rest','skipped'].includes(session.status))throw new Error('Session is not editable');};
 async function run(owner,id,kind,payload,operationId,build){
  checkOwner(owner);if(typeof operationId!=='string'||!operationId.trim())throw new Error('Operation ID required');
  const signature=stableJSON({kind,payload});
  return transact(snapshot=>{
   const session=get(snapshot,'workoutSessions',id),receipt=session.workoutOperations?.find(o=>o.id===operationId);
   if(receipt){if(receipt.signature!==signature)throw new Error('Operation ID reused with different payload');return {changes:[],result:()=>session};}
   const tx=build(snapshot,session);
   if(!tx.changes.length)return tx;
   let stage=tx.changes.find(c=>c.collection==='workoutSessions'&&c.record.id===id);
   if(!stage){stage=put('workoutSessions',session);tx.changes.push(stage);}
   stage.record={...stage.record,workoutOperations:[...(session.workoutOperations??[]),{id:operationId,signature}]};
   return {...tx,operationId:`workout:${id}:${operationId}`,refreshDisplay:true};
  });
 }
 const resultSession=(id,changes)=>({changes,result:r=>r.find(x=>x.id===id)});
 const service={
  ownerId,currentState,
  load(id){return transact(snapshot=>{const session=get(snapshot,'workoutSessions',id);const source=session.sourceRecordId?rows(snapshot,'sourceRecords').find(r=>r.id===session.sourceRecordId)??null:null;return {changes:[],result:()=>({session,sets:session.setIds.map(sid=>get(snapshot,'workoutSets',sid)),...(source?{source}:{})})};});},
  recordSet(owner,id,setId,actual,operationId){
   return run(owner,id,'record-set',{setId,actual},operationId,(snapshot,session)=>{
    editable(session);const set=get(snapshot,'workoutSets',setId);if(set.sessionId!==id||!session.setIds.includes(setId))throw new Error('Set does not belong to session');
    const completed=actual.completed??true;
    if(typeof completed!=='boolean')throw new Error('Invalid completed value');
    const draft={reps:actual.reps,kg:actual.kg},performed=completed?draft:{reps:null,kg:null};
    const updated=validateRecord('workoutSets',{...set,actual:performed,draft,completed});
    if(stableJSON(set.actual)===stableJSON(performed)&&set.completed===completed&&stableJSON(set.draft)===stableJSON(draft))return {changes:[],result:()=>session};
    const at=now();let next={...session};
    if(completed){next.status='in-progress';next.timerStarted=true;if(next.startedAt===null||next.startedAt===undefined)next.startedAt=at;}
    if(completed&&!set.completed&&!set.restStarted){
     const exercise=session.legacyDay.exercises[set.exerciseIndex??session.legacyDay.exercises.findIndex(e=>e.id===set.exerciseId)];
     next.restTimer=startRest(id,setId,exercise.rest,at);updated.restStarted=true;
    }
    return resultSession(id,[put('workoutSets',updated),put('workoutSessions',next)]);
   });
  },
  editSet(owner,id,setId,draft,operationId){return run(owner,id,'edit-set',{setId,draft},operationId,(snapshot,session)=>{
   editable(session);const set=get(snapshot,'workoutSets',setId);if(set.sessionId!==id||!session.setIds.includes(setId))throw new Error('Set does not belong to session');
   const next=validateRecord('workoutSets',{...set,draft,actual:set.completed?draft:set.actual});
   // validate draft using the same measurement boundary, even before completion.
   validateRecord('workoutSets',{...next,actual:draft});
   if(stableJSON(set.draft)===stableJSON(draft)&&stableJSON(next.actual)===stableJSON(set.actual))return {changes:[],result:()=>session};
   return resultSession(id,[put('workoutSets',next),put('workoutSessions',session)]);
  });},
  addSet(owner,id,exerciseIndex,operationId){return run(owner,id,'add-set',{exerciseIndex},operationId,(snapshot,session)=>{
   editable(session);const exercise=session.legacyDay.exercises[exerciseIndex];if(!exercise)throw new Error('Exercise missing');
   const current=session.setIds.map(sid=>get(snapshot,'workoutSets',sid)).filter(s=>s.exerciseIndex===exerciseIndex);if(current.length>=10)throw new Error('Maximum 10 sets');
   const record={...envelope(ownerId,newId(),session.origin),sessionId:id,exerciseId:exercise.id,exerciseIndex,setIndex:current.length,order:session.setIds.length,planned:{reps:null,kg:null},draft:{reps:null,kg:null},actual:{reps:null,kg:null},completed:false};
   return resultSession(id,[put('workoutSets',record),put('workoutSessions',{...session,setIds:[...session.setIds,record.id]})]);
  });},
  async reviseSession(owner,id,patch,expectedRevision){
   const allowed=['note','effort','sensations','pain','exerciseFeedback','workoutView','exerciseIndex','restAlerts','setCorrections','restoreRevision','restoreOnlySet'];
   checkOwner(owner);validateFeedback(patch);if(Object.keys(patch).some(k=>!allowed.includes(k)))return Promise.reject(new Error('Session patch field not permitted'));
   if(patch.restoreOnlySet!==undefined&&(typeof patch.restoreOnlySet!=='string'||!patch.restoreOnlySet||!Number.isSafeInteger(patch.restoreRevision)||Object.keys(patch).length!==2))throw new Error('Selección de revisión de serie no válida');
   if(patch.note!==undefined&&(typeof patch.note!=='string'||patch.note.length>400))return Promise.reject(new Error('Invalid note'));
   if(patch.effort!==undefined&&patch.effort!==null&&(!Number.isInteger(patch.effort)||patch.effort<1||patch.effort>10))return Promise.reject(new Error('Invalid effort'));
   if(patch.workoutView!==undefined&&!['list','focus'].includes(patch.workoutView))return Promise.reject(new Error('Invalid workout view'));
   if(patch.exerciseIndex!==undefined&&(!Number.isInteger(patch.exerciseIndex)||patch.exerciseIndex<0))return Promise.reject(new Error('Invalid exercise index'));
   return transact(snapshot=>{
    const session=get(snapshot,'workoutSessions',id);if(session.readOnlySource||session.origin==='harbiz')throw new Error('El historial de origen es de solo lectura');if(session.revision!==expectedRevision)throw new Error('Revision conflict');
    const {setCorrections,restoreRevision,restoreOnlySet,...fields}=structuredClone(patch);
    const historical=setCorrections!==undefined||restoreRevision!==undefined;
    if(historical&&session.status!=='completed')throw new Error('Historical edits require a completed session');
    const sets=session.setIds.map(sid=>get(snapshot,'workoutSets',sid));
    const previous={revision:session.revision,date:session.date,note:session.legacyDay.note,sets:sets.map(s=>({setId:s.id,actual:s.actual,completed:s.completed??false,draft:s.draft??s.actual}))};
    let corrections=setCorrections,note=fields.note;
    if(restoreRevision!==undefined){
     const version=session.previousVersions?.find(v=>v.revision===restoreRevision);
     if(!version)throw new Error('Previous version missing');
     if(restoreOnlySet!==undefined){
      const previousSet=version.sets.find(set=>set.setId===restoreOnlySet);
      if(!previousSet)throw new Error('La serie no existe en esa revisión');
      corrections=[previousSet];
     }else{
      corrections=version.sets;
      note=version.note;
     }
    }
    if(corrections!==undefined&&!Array.isArray(corrections))throw new Error('Invalid set corrections');
    const changes=[];
    for(const correction of corrections??[]){
     const set=sets.find(s=>s.id===correction.setId);if(!set)throw new Error('Historical set does not belong to session');
     const completed=correction.completed??set.completed??false;
     const next=validateRecord('workoutSets',{...set,actual:correction.actual,draft:correction.draft??correction.actual,completed});
     changes.push(put('workoutSets',next));Object.assign(set,next);
    }
    const legacyDay=structuredClone(session.legacyDay);if(note!==undefined)legacyDay.note=note;
    if(fields.exerciseFeedback)for(const [i,f]of fields.exerciseFeedback.entries())if(legacyDay.exercises[i])Object.assign(legacyDay.exercises[i],{effort:f.effort??null,pain:f.pain??null});
    if(historical){for(const e of legacyDay.exercises)e.sets=[];for(const set of sets)legacyDay.exercises[set.exerciseIndex].sets.push({...set.legacySet,_setId:set.id,...(set.completed?set.actual:set.draft??set.planned),done:set.completed??false});}
    const next={...session,...fields,...(note!==undefined?{note}:{}),legacyDay,...(historical?{previousVersions:[...(session.previousVersions??[]),previous]}:{})};
    changes.push(put('workoutSessions',next));return {...resultSession(id,changes),refreshDisplay:true};
   });
  },
  sessionClock(owner,id,action,operationId){return run(owner,id,'session-clock',{action},operationId,(snapshot,session)=>{
   editable(session);const at=now();let next={...session,status:'in-progress',timerStarted:true};
   if(action==='pause')next={...next,elapsed:(session.elapsed??0)+(session.startedAt!==null&&session.startedAt!==undefined?Math.max(0,Math.floor((at-session.startedAt)/1000)):0),startedAt:null};
   else if(action==='resume')next.startedAt=session.startedAt??at;
   else throw new Error('Invalid session clock action');
   return resultSession(id,[put('workoutSessions',next)]);
  });},
  updateRest(owner,id,action,value,operationId){return run(owner,id,'rest',{action,value},operationId,(snapshot,session)=>{
   if(!session.restTimer)throw new Error('No rest timer');
   const at=now();let source=session.restTimer,observedAt=at;
   if(action==='review'&&value&&typeof value==='object'){
    // The UI observed a discontinuity after ordinary forward repaints. Bind it
    // to the exact persisted timer so a delayed observation cannot undo a newer
    // set, pause, resume or adjustment already queued by the same writer.
    if(stableJSON(value.timer)!==stableJSON(source))return {changes:[],result:()=>session};
    if(!Number.isFinite(value.observedAt)||value.observedAt<source.observedAt)throw new Error('Invalid rest observation');
    source={...source,observedAt:value.observedAt};
    observedAt=value.detectedAt??at;
   }
   let rest=reviewRest(source,observedAt);
   if(action==='pause')rest=pauseRest(rest,at);else if(action==='resume')rest=resumeRest(rest,at);else if(action==='adjust')rest=adjustRest(rest,value,at);else if(action!=='review')throw new Error('Invalid rest action');
   return resultSession(id,[put('workoutSessions',{...session,restTimer:rest})]);
  });},
  finishSession(owner,id,feedback={},operationId){return run(owner,id,'finish',feedback,operationId,(snapshot,session)=>{
   validateFeedback(feedback);if(session.status==='completed')return {changes:[],result:()=>session};editable(session);
   const at=now(),elapsed=(session.elapsed??0)+(session.startedAt!==null&&session.startedAt!==undefined?Math.max(0,Math.floor((at-session.startedAt)/1000)):0);
   const legacyDay=structuredClone(session.legacyDay);legacyDay.note=String(feedback.note??legacyDay.note??'').slice(0,400);
   if(feedback.exerciseFeedback)for(const [i,f]of feedback.exerciseFeedback.entries()){if(legacyDay.exercises[i])Object.assign(legacyDay.exercises[i],{effort:f.effort??null,pain:f.pain??null});}
   // Keep the compatibility snapshot coherent; canonical values remain source.
   for(const exercise of legacyDay.exercises)exercise.sets=[];
   for(const setId of session.setIds){const set=get(snapshot,'workoutSets',setId);legacyDay.exercises[set.exerciseIndex].sets.push({...set.legacySet,_setId:set.id,...(set.completed?set.actual:set.draft??set.planned),done:set.completed??false});}
   Object.assign(legacyDay,{status:'completed',elapsed,startedAt:null});
   const next={...session,status:'completed',elapsed,startedAt:null,legacyDay,note:legacyDay.note,effort:feedback.effort??null,sensations:feedback.sensations??null,restTimer:session.restTimer?pauseRest(session.restTimer,at):null};
   const view=get(snapshot,'appStates','current');
   return resultSession(id,[put('workoutSessions',next),put('appStates',{...view,historyIds:[...new Set([...view.historyIds,id])]})]);
  });},
  summary(id){return transact(snapshot=>{const session=get(snapshot,'workoutSessions',id),sessions=rows(snapshot,'workoutSessions'),allSets=rows(snapshot,'workoutSets'),sets=allSets.filter(set=>sessions.some(s=>s.id===set.sessionId&&s.setIds.includes(set.id)));return {changes:[],result:()=>summarizeSession(session,sets,sets.map(s=>({...s,date:sessions.find(d=>d.id===s.sessionId)?.date??''})),resolveExerciseId)};});},
 };
 return service;
}
