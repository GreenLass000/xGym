import {videoIdentity} from '../exercises/videos.js';
import {proposeSpecialMode,contextualVideo} from '../body/wildcards.js';
import {proposeWeek,proposeBlock,proposeReschedule,proposal,addDays,emptyDay,compatible,plannedExercise,validateProfile} from './planner.js';
import {suggestProgression} from './progression.js';
import {duplicateRoutine} from './routines.js';
import {envelope,projectDay,stableJSON} from '../data/migration.js';
import {validateRecord} from '../domain/model.js';

/** transact(builder) shares app-persistence's queue and displayed baseline.
 * Builder gets a detached snapshot, returns {changes,result}; commits atomically.
 * No separate repository writer, network, or IndexedDB access lives here. */
export function createPlanningService({ownerId,transact,currentState,library,newId=()=>crypto.randomUUID()}){
 const checkOwner=owner=>{if(owner!==ownerId)throw new Error('Owner mismatch');};
 const rows=(snapshot,collection)=>snapshot.entities.filter(r=>r.collection===collection&&!r.value.deletedAt).map(r=>r.value);
 const get=(snapshot,collection,id)=>rows(snapshot,collection).find(r=>r.id===id);
 const put=(collection,record)=>({collection,record:validateRecord(collection,record),expectedRevision:record.revision});
 const planFor=snapshot=>get(snapshot,'plans','current')??{...envelope(ownerId,'current'),sessionIds:rows(snapshot,'workoutSessions').filter(s=>!s.readOnlySource&&s.origin!=='harbiz').map(s=>s.id)};
 const sessionsFor=snapshot=>{const ids=new Set(planFor(snapshot).sessionIds);return rows(snapshot,'workoutSessions').filter(s=>ids.has(s.id)&&!s.readOnlySource&&s.origin!=='harbiz');};
 // Bind approval to objective work, not subjective notes, effort or sleep.
 // The common UI writer can change this context without revising plans/current.
 const workoutContext=snapshot=>stableJSON({
  restrictions:get(snapshot,'appStates','current')?.profile?.restrictions??[],
  sessions:rows(snapshot,'workoutSessions').map(s=>({id:s.id,date:s.date,status:s.status,place:s.place,planRevision:s.planRevision,setIds:s.setIds,muscles:sessionMuscles(s)})).sort((a,b)=>a.id.localeCompare(b.id)),
  sets:rows(snapshot,'workoutSets').map(s=>({id:s.id,sessionId:s.sessionId,exerciseId:s.exerciseId,planned:s.planned,actual:s.actual,completed:s.completed??false})).sort((a,b)=>a.id.localeCompare(b.id)),
 });
 const presentation=(snapshot,session)=>{
  const sets=rows(snapshot,'workoutSets');
  return {...structuredClone(session.legacyDay),date:session.date,place:session.place,planStatus:session.status,status:session.status==='completed'?'completed':'pending',
   exercises:(session.legacyDay?.exercises??[]).map((exercise,index)=>({...structuredClone(exercise),canonicalId:library.resolveExerciseId(exercise.id)??exercise.id,
    sets:session.setIds.map(id=>sets.find(s=>s.id===id)).filter(s=>s&&(s.exerciseIndex===undefined?s.exerciseId===exercise.id:s.exerciseIndex===index)).map(s=>({planned:structuredClone(s.planned),actual:structuredClone(s.actual),done:s.completed??false,reps:s.completed?s.actual.reps:null,kg:s.completed?s.actual.kg:null})),
   })),
  };
 };
 const bindContextualVideos=(draft,available,place,profile)=>{
  for(const change of draft.changes)for(const day of change.days??[])for(const exercise of day.exercises){
   const source=available.find(e=>e.id===exercise.id);const video=source&&contextualVideo(source,place,null,exercise.video?.id,profile);
   if(!video)throw new Error('Vídeo contextual no disponible');
   exercise.video={...exercise.video,assetIdentity:videoIdentity(video),context:{place,equipment:[...(profile.equipment??[])],restrictions:[...(profile.restrictions??[])]}};
  }
  return draft;
 };
 const savePreview=(snapshot,draft,extras={})=>{
  const fixed=rows(snapshot,'workoutSessions').filter(s=>!s.readOnlySource&&s.origin!=='harbiz'&&['completed','in-progress'].includes(s.status));
  draft=structuredClone(draft);
  for(const change of draft.changes)if(change.days)change.days=change.days.map(day=>{const kept=fixed.find(s=>s.date===day.date);return kept?{...presentation(snapshot,kept),preserved:true}:day;});
  const record=validateRecord('planProposals',{...draft,...envelope(ownerId,newId()),baseRevision:planFor(snapshot).revision,workoutContext:workoutContext(snapshot),...extras});
  return {changes:[put('planProposals',record)],result:results=>results[0]};
 };
 const contextForRange=(snapshot,start,weeks)=>{const end=addDays(start,weeks*7-1);const relevant=[...sessionsFor(snapshot).filter(s=>s.date<start||s.date>end),...historyFor(snapshot).filter(s=>s.origin!=='harbiz'||s.date<start||s.date>end)];return [...new Map(relevant.map(s=>[s.id,s])).values()];};
 const historyFor=snapshot=>rows(snapshot,'workoutSessions').filter(s=>['completed','in-progress'].includes(s.status));
 function objectiveHistory(snapshot){
  const sets=rows(snapshot,'workoutSets');return historyFor(snapshot).flatMap(s=>{
   const ids=[...new Set(s.setIds.map(id=>sets.find(x=>x.id===id)?.exerciseId).filter(Boolean))];
   return ids.map(id=>({exerciseId:library.resolveExerciseId(id)??id,date:s.date,muscles:s.legacyDay?.exercises.find(e=>e.id===id)?.muscles??[],sets:sets.filter(x=>s.setIds.includes(x.id)&&x.exerciseId===id).map(x=>({done:x.completed??false,...x.actual}))}));
  });
 }
 const service={
  ownerId,currentState,
  load(){return transact(snapshot=>({changes:[],result:()=>({plan:planFor(snapshot),sessions:sessionsFor(snapshot).filter(s=>!s.displayPlaceholder).map(s=>({...s,presentation:presentation(snapshot,s)})),routines:rows(snapshot,'routines'),proposals:rows(snapshot,'planProposals')})}));},
  proposeWeek(profile,startDate,weeks=1){return transact(snapshot=>savePreview(snapshot,(weeks===1?proposeWeek:proposeBlock)(profile,library.recommendable(),contextForRange(snapshot,startDate,weeks),startDate,weeks),{profile:structuredClone(profile)}));},
  proposeReschedule(request){return transact(snapshot=>{
   const plan={...planFor(snapshot),sessions:sessionsFor(snapshot)};
   const drafts=proposeReschedule(plan,request,[]).map(d=>({...d,...envelope(ownerId,newId()),baseRevision:plan.revision,workoutContext:workoutContext(snapshot)}));
   return {changes:drafts.map(d=>put('planProposals',d)),result:r=>r};
  });},
  proposeSpecialModes(mode){return transact(snapshot=>{
   const plan={...planFor(snapshot),sessions:sessionsFor(snapshot)};
   const resting=proposeSpecialMode(plan,mode); // validates dates and context
   const originalProfile=get(snapshot,'appStates','current')?.profile??{};
   const profile={...originalProfile,days:mode.days??originalProfile.days,minutes:mode.minutes,place:['home','gym','outdoor'].includes(mode.place)?mode.place:'home',equipment:mode.equipment,restrictions:[...new Set([...(originalProfile.restrictions??[]),...(mode.restrictions??[])])]};
   validateProfile(profile);
   const weeks=Math.ceil((Date.parse(mode.end+'T12:00:00Z')-Date.parse(mode.start+'T12:00:00Z')+86400000)/604800000);
   if(weeks>12)throw new Error('Máximo 12 semanas');
   const drafts=[];
   for(const days of [...new Set([profile.days,Math.max(1,profile.days-1)])]){
    const p={...profile,days};const outside=sessionsFor(snapshot).filter(s=>s.date<mode.start||s.date>mode.end);const context=[...new Map([...outside,...historyFor(snapshot)].map(s=>[s.id,s])).values()];const available=library.recommendable().flatMap(e=>{const video=contextualVideo(e,mode.place,null,null,p);return video?[{...e,videos:[video]}]:[];});const candidate=bindContextualVideos(proposeBlock(p,available,context,mode.start,weeks),available,mode.place,p);
    if(candidate.changes.length){candidate.changes[0].days=candidate.changes[0].days.filter(d=>d.date<=mode.end);candidate.changes[0].place=mode.place;drafts.push(savePreview(snapshot,candidate,{profile:p,specialMode:structuredClone(mode),originalSessionIds:[...(plan.specialMode?.originalSessionIds??plan.sessionIds)]}));}
   }
   if(!resting.changes.length&&!drafts.length)resting.changes=[{type:'replace-days',days:Array.from({length:Math.round((Date.parse(mode.end+'T12:00:00Z')-Date.parse(mode.start+'T12:00:00Z'))/86400000)+1},(_,i)=>emptyDay(addDays(mode.start,i))),place:mode.place}];
   if(resting.changes.length)drafts.push(savePreview(snapshot,resting,{specialMode:structuredClone(mode),originalSessionIds:[...(plan.specialMode?.originalSessionIds??plan.sessionIds)]}));
   const unique=[...new Map(drafts.map(d=>[stableJSON(d.changes[0].record.changes),d])).values()];
   return {changes:unique.flatMap(d=>d.changes),result:r=>r};
  });},
  proposeModeReturn(start){return transact(snapshot=>{
   const plan=planFor(snapshot);if(!plan.specialMode)throw new Error('No hay modo activo');
   const current=get(snapshot,'appStates','current')?.profile??{};
   const profile={...current,days:Math.min(current.days,2),equipment:current.equipment??[],restrictions:current.restrictions??[]};
   const owned=new Set(plan.specialMode.sessionIds??[]),sessions=sessionsFor(snapshot),end=addDays(start,6);
   const context=[...new Map([...sessions.filter(s=>s.date<start||s.date>end||(!owned.has(s.id)&&!s.displayPlaceholder)),...historyFor(snapshot)].map(s=>[s.id,s])).values()];
   const available=library.recommendable().flatMap(e=>{const video=contextualVideo(e,profile.place,null,null,profile);return video?[{...e,videos:[video]}]:[];});const draft=bindContextualVideos(proposeWeek(profile,available,context,start),available,profile.place,profile);
   if(!draft.changes.length)draft.changes=[{type:'replace-days',days:Array.from({length:7},(_,i)=>emptyDay(addDays(start,i))),place:profile.place}];
   draft.changes[0].days=draft.changes[0].days.filter(day=>!sessions.some(s=>s.date===day.date&&!owned.has(s.id)&&!s.displayPlaceholder));
   if(!draft.changes[0].days.length)draft.changes=[];
   const horizon=plan.specialMode.horizonEnd??plan.specialMode.end;const firstAfterWeek=addDays(start,7);
   draft.changes.push(...sessions.filter(s=>owned.has(s.id)&&s.status==='scheduled'&&s.date>=firstAfterWeek&&s.date<=horizon).map(s=>({type:'status',sessionId:s.id,status:'rest'})));
   if(!draft.changes.length)draft.changes=[{type:'mode-end'}];
   draft.reasons.push('Vuelta revisable sin recuperar sesiones perdidas; el plan original permanece en el historial. Las sesiones pendientes del modo hasta '+horizon+' se revisan como descanso.');
   return savePreview(snapshot,draft,{profile,returnFromSpecialMode:true,returnStart:start});
  });},
  suggestProgression(constraints){return transact(snapshot=>savePreview(snapshot,suggestProgression(objectiveHistory(snapshot),constraints)));},
  rejectProposal(owner,id){checkOwner(owner);return transact(snapshot=>{
   const draft=get(snapshot,'planProposals',id);if(!draft)throw new Error('Propuesta desconocida');
   if(draft.status==='approved')throw new Error('Propuesta ya aprobada');
   if(draft.status==='rejected')return {changes:[],result:()=>draft};
   return {changes:[put('planProposals',{...draft,status:'rejected'})],result:r=>r[0]};
  });},
  approveProposal(owner,id,expectedRevision){checkOwner(owner);return transact(snapshot=>{
   const draft=get(snapshot,'planProposals',id);if(!draft)throw new Error('Propuesta desconocida');
   if(draft.status==='approved')return {changes:[],result:()=>draft.approvedPlan};
   if(draft.status!=='pending')throw new Error('Propuesta cancelada');
   const plan=planFor(snapshot);
   if(!Number.isSafeInteger(expectedRevision)||expectedRevision!==plan.revision||draft.baseRevision!==plan.revision)throw new Error('Propuesta obsoleta: revision changed; recalcular');
   if(draft.workoutContext!==workoutContext(snapshot))throw new Error('Propuesta obsoleta: cambió el entrenamiento; recalcular y revisar antes de aprobar');
   if(!draft.changes.length)throw new Error('Propuesta vacía: revisa la biblioteca o los límites');
   const entities=new Map(snapshot.entities.map(r=>[`${r.collection}/${r.id}`,r.value]));
   const pending=new Map();const stage=(collection,record)=>{pending.set(`${collection}/${record.id}`,put(collection,record));entities.set(`${collection}/${record.id}`,record);};
   const sessionIds=new Set(plan.sessionIds),modeOwned=new Set(plan.specialMode?.sessionIds??[]);let visibleDates=null;
   const recommendable=library.recommendable();
   for(const change of draft.changes){
    if(change.type==='replace-days'){
     if(!change.days.length)throw new Error('No days');visibleDates=change.days.slice(0,7).map(d=>d.date);
     for(const [index,day]of change.days.entries()){
      const existing=[...sessionIds].map(sid=>entities.get(`workoutSessions/${sid}`)).filter(s=>s?.date===day.date);
      if(existing.some(s=>['completed','in-progress'].includes(s.status)))continue;
      for(const ex of day.exercises)if(!recommendable.some(e=>e.id===ex.id&&(!draft.profile||compatible(e,draft.profile))&&(!(draft.specialMode||draft.returnFromSpecialMode)||(()=>{const v=contextualVideo(e,draft.specialMode?.place??draft.profile?.place,null,ex.video?.id,draft.profile??{});return v&&videoIdentity(v)===ex.video?.assetIdentity;})())))throw new Error('Vídeo o ejercicio ya no disponible: recalcular propuesta');
      const sid=`${draft.id}:session:${index}`;const clean=duplicateRoutine({id:'preview',days:[day]},sid).days[0];
      const material=projectDay({...clean,_sessionId:sid},ownerId,sid,change.place,'local');
      material.session.planRevision=plan.revision+1;stage('workoutSessions',material.session);
      for(const set of material.sets)stage('workoutSets',set);
      for(const old of existing){sessionIds.delete(old.id);modeOwned.delete(old.id);}sessionIds.add(sid);if(draft.specialMode)modeOwned.add(sid);
     }
    }else if(change.type==='move'||change.type==='status'){
     const session=entities.get(`workoutSessions/${change.sessionId}`);
     if(!session||!sessionIds.has(session.id)||['completed','in-progress'].includes(session.status))throw new Error('Sesión realizada/en curso: recalcular');
     if(change.type==='move'){
      // Recompute against the current objective sessions before approval.
      const valid=proposeReschedule({...plan,sessions:[...sessionIds].map(sid=>entities.get(`workoutSessions/${sid}`))},{sessionId:session.id,fromDate:change.date,toDate:change.date},[]);
      if(!valid.some(p=>p.changes[0].type==='move'))throw new Error('Solapamiento o frecuencia: recalcular');
      // An empty calendar day at the destination is replaced, not overlapped.
      for(const sid of sessionIds){const other=entities.get(`workoutSessions/${sid}`);if(sid!==session.id&&other.date===change.date&&other.status==='rest')sessionIds.delete(sid);}
     }
     stage('workoutSessions',{...session,...(change.type==='move'?{date:change.date}:{status:change.status}),planRevision:plan.revision+1});if(draft.specialMode)modeOwned.add(session.id);else if(!draft.returnFromSpecialMode)modeOwned.delete(session.id);
    }else if(change.type==='mode-end'&&draft.returnFromSpecialMode){
     // Explicitly end the mode even when no owned sessions need changes.
    }else if(change.type==='progression'){
     if(!recommendable.some(e=>e.id===change.exerciseId))throw new Error('Ejercicio sin vídeo vigente');
     let count=0;
     for(const sid of sessionIds){const session=entities.get(`workoutSessions/${sid}`);if(session.status!=='scheduled')continue;
      for(const setId of session.setIds){const set=entities.get(`workoutSets/${setId}`);if((library.resolveExerciseId(set.exerciseId)??set.exerciseId)!==change.exerciseId||set.completed)continue;
       stage('workoutSets',{...set,planned:change.planned,draft:change.planned});count++;
       stage('workoutSessions',{...session,planRevision:plan.revision+1});
      }
     }
     if(!count)throw new Error('No hay series pendientes compatibles para progresión');
    }else throw new Error('Tipo de cambio no permitido');
   }
   const priorMode=plan.specialMode?{...plan.specialMode,sessionIds:[...modeOwned]}:undefined;
   const approvedPlan={...plan,sessionIds:[...sessionIds],...(priorMode?{specialMode:priorMode}:{}),...(draft.specialMode?{specialMode:{...draft.specialMode,horizonEnd:[draft.specialMode.end,plan.specialMode?.horizonEnd??plan.specialMode?.end??draft.specialMode.end].sort().at(-1),intervals:[...(plan.specialMode?.intervals??[]),{start:draft.specialMode.start,end:draft.specialMode.end}],sessionIds:[...modeOwned],originalSessionIds:draft.originalSessionIds}}:{})};stage('plans',approvedPlan);
   if(draft.returnFromSpecialMode)delete approvedPlan.specialMode;
   const view=get(snapshot,'appStates','current');
   if(!view)throw new Error('Primero guarda el estado de la aplicación');
   const currentWeek=view.weekIds.map(id=>entities.get(`workoutSessions/${id}`));
   const start=draft.returnFromSpecialMode?draft.returnStart:visibleDates?.[0]??currentWeek[0].date;
   const week=[];
   for(let i=0;i<7;i++){
    const date=addDays(start,i);let session=[...sessionIds].map(sid=>entities.get(`workoutSessions/${sid}`)).find(s=>s.date===date);
    if(!session){const sid=`${draft.id}:rest:${date}`;session=projectDay({date,title:'Sin planificación',exercises:[],status:'pending',elapsed:0,startedAt:null,note:''},ownerId,sid,view.profile.place).session;session.planRevision=plan.revision+1;session.displayPlaceholder=true;stage('workoutSessions',session);sessionIds.add(sid);}
    week.push(session.id);
   }
   approvedPlan.sessionIds=[...sessionIds];stage('plans',approvedPlan);
   stage('appStates',{...view,weekIds:week,selectedDay:0,extensions:{...view.extensions,planningRevision:plan.revision+1}});
   stage('planProposals',{...draft,status:'approved',approvedPlan:{...approvedPlan,revision:plan.revision+1}});
   return {changes:[...pending.values()],refreshDisplay:true,result:results=>results.find(r=>r.id===draft.id).approvedPlan};
  });},
  saveRoutine(owner,routine){checkOwner(owner);if(routine.ownerId!==undefined)checkOwner(routine.ownerId);return transact(snapshot=>{
   const record={...envelope(owner,routine.id),...structuredClone(routine),ownerId:owner};
   return {changes:[put('routines',record)],result:r=>r[0]};
  });},
  duplicateRoutine(owner,id){checkOwner(owner);return transact(snapshot=>{
   const original=get(snapshot,'routines',id);if(!original)throw new Error('Rutina desconocida');
   const record=duplicateRoutine(original,newId());record.name=original.name+' · copia';
   return {changes:[put('routines',record)],result:r=>r[0]};
  });},
  proposeRoutine(owner,id,startDate,profile){checkOwner(owner);validateProfile(profile);return transact(snapshot=>{
   const routine=get(snapshot,'routines',id);if(!routine)throw new Error('Rutina desconocida');
   const available=library.recommendable();let excluded=0;
   const days=duplicateRoutine(routine,newId()).days.map((day,i)=>({...day,date:addDays(startDate,i),exercises:day.exercises.flatMap(ex=>{
    const canonical=library.resolveExerciseId(ex.id);const candidate=available.find(e=>e.id===canonical&&compatible(e,profile));if(!candidate){excluded++;return [];}
    const planned=plannedExercise(candidate,profile.goal);return [{...planned,targetReps:ex.targetReps,rest:ex.rest,sets:ex.sets.map(()=>({reps:null,kg:null,done:false}))}];
   })}));
   // Copies preserve intent only when objective availability permits it.
   const capacity=Math.min(5,Math.floor(profile.minutes/10));let used=[];const fixed=contextForRange(snapshot,startDate,days.length/7);
   const counts=new Map();
   for(const [index,day]of days.entries()){const week=Math.floor(index/7);day.exercises=day.exercises.slice(0,capacity);if((counts.get(week)??0)>=profile.days||!fitsRoutine(day,[...fixed,...used]))day.exercises=[];if(day.exercises.length){used.push(day);counts.set(week,(counts.get(week)??0)+1);}}
   const changes=days.some(d=>d.exercises.length)?[{type:'replace-days',days,place:profile.place}]:[];
   return savePreview(snapshot,proposal(changes,[`Copia de rutina con IDs nuevos. ${excluded} ejercicios excluidos por vídeo/material/restricciones. Recuperación, tiempo y series realizadas se conservan.`]),{profile:structuredClone(profile),sourceRoutineId:id});
  });},
  readWeek(startDate){return transact(snapshot=>{
   const sessions=sessionsFor(snapshot).filter(s=>!s.displayPlaceholder);const days=[];
   for(let i=0;i<7;i++){
    const date=addDays(startDate,i),matches=sessions.filter(s=>s.date===date);
    if(matches.length>1)throw new Error('Hay varias sesiones para '+date+'; revisa el conflicto antes de guardar una rutina');
    if(!matches.length){days.push({date,title:'Sin planificación',status:'pending',exercises:[],elapsed:0,startedAt:null,note:''});continue;}
    const day=presentation(snapshot,matches[0]);delete day._sessionId;
    days.push({...day,status:'pending',elapsed:0,startedAt:null,timerStarted:false,note:'',exercises:day.exercises.map(e=>({...e,effort:null,pain:null,blocked:false,sets:e.sets.map(s=>({planned:s.planned,reps:null,kg:null,done:false}))}))});
   }
   return {changes:[],result:()=>days};
  });},
  selectWeek(startDate){return transact(snapshot=>{
   const view=get(snapshot,'appStates','current');if(!view)throw new Error('No hay estado');const sessions=sessionsFor(snapshot);const changes=[];const ids=[];
   for(let i=0;i<7;i++){const date=addDays(startDate,i);let session=sessions.find(s=>s.date===date);
    if(!session){session=projectDay({date,title:'Sin planificación',exercises:[],status:'pending',elapsed:0,startedAt:null,note:''},ownerId,newId(),view.profile.place).session;session.displayPlaceholder=true;changes.push(put('workoutSessions',session));}ids.push(session.id);
   }
   changes.push(put('appStates',{...view,weekIds:ids,selectedDay:0}));return {changes,refreshDisplay:true,result:()=>true};
  });},
 };
 return service;
}
import {fits,sessionMuscles} from './planner.js';
const fitsRoutine=(day,sessions)=>fits(day.date,sessionMuscles(day),sessions);
