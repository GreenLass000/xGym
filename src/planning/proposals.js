import {calculateBlock} from './calculator.js';
import {resolveExerciseId as resolveCatalogueId} from '../exercises/catalogue.js';
import {buildTrainingHistory} from './history.js';
import {eligibleExercises} from './candidates.js';
import {createDurationEstimator,summarizeDuration} from './duration.js';
import {plannedCandidate} from './ranking.js';
import {videoIdentity} from '../exercises/videos.js';
import {proposeSpecialMode,contextualVideo} from '../body/wildcards.js';
import {proposeReschedule,proposal,addDays,emptyDay,compatible,validateProfile,RULE_LIMITS} from './planner.js';
import {suggestProgression} from './progression.js';
import {duplicateRoutine} from './routines.js';
import {envelope,projectDay,stableJSON} from '../data/migration.js';
import {validateRecord} from '../domain/model.js';

/** transact(builder) shares app-persistence's queue and displayed baseline.
 * Builder gets a detached snapshot, returns {changes,result}; commits atomically.
 * No separate repository writer, network, or IndexedDB access lives here. */
export function createPlanningService({ownerId,transact,currentState,library,calculate=calculateBlock,newId=()=>crypto.randomUUID()}){
 const catalogueStamp=snapshot=>{
  const catalogue=library.recommendable();
  const ids=[...new Set([...catalogue.map(e=>e.id),...rows(snapshot,'workoutSets').flatMap(set=>[set.exerciseId,set.canonicalExerciseId].filter(Boolean))])].sort();
  return stableJSON({catalogue,aliases:ids.map(id=>[id,library.resolveExerciseId(id)??null])});
 };
 const checkOwner=owner=>{if(owner!==ownerId)throw new Error('Owner mismatch');};
 const rows=(snapshot,collection)=>snapshot.entities.filter(r=>r.collection===collection&&r.value.ownerId===ownerId&&!r.value.deletedAt).map(r=>r.value);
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
 const objective=value=>{
  if(Array.isArray(value))return value.map(objective);
  if(value&&typeof value==='object')return Object.fromEntries(Object.entries(value).filter(([k])=>!['note','notes','effort','pain','sleep','description'].includes(k)).map(([k,v])=>[k,objective(v)]));
  return value;
 };
 const profileContext=profile=>Object.fromEntries(['days','minutes','place','goal','equipment','restrictions','dayContexts','preferredExerciseIds','excludedExerciseIds','availability','availableDates','blockedDates','preferredDays'].filter(k=>profile?.[k]!==undefined).map(k=>[k,objective(profile[k])]));
 const fingerprint=(snapshot,draft)=>{
  const catalogue=library.recommendable().map(e=>objective(e));
  const aliases=[...new Set(rows(snapshot,'workoutSets').flatMap(s=>[s.exerciseId,s.canonicalExerciseId].filter(Boolean)).concat(catalogue.map(e=>e.id)))].sort().map(id=>[id,library.resolveExerciseId(id)??null]);
  const sessions=rows(snapshot,'workoutSessions').map(s=>({id:s.id,date:s.date,status:s.status,place:s.place,elapsed:s.elapsed,sourceIdentity:s.sourceIdentity,sourceRecordId:s.sourceRecordId,sourceLinkedRevision:s.sourceRecordId?s.revision:undefined,blocked:s.blocked,protected:s.protected,explicitRest:s.explicitRest,setIds:s.setIds,origin:s.origin,legacyDay:objective(s.legacyDay)})).sort((a,b)=>a.id.localeCompare(b.id));
  const sets=rows(snapshot,'workoutSets').map(s=>({id:s.id,sessionId:s.sessionId,exerciseId:s.exerciseId,canonicalExerciseId:s.canonicalExerciseId,exerciseIndex:s.exerciseIndex,variant:s.variant,variantId:s.variantId,machine:s.machine,equipment:s.equipment,unit:s.unit,loadUnit:s.loadUnit,loadMeaning:s.loadMeaning,planned:s.planned,actual:s.actual,completed:s.completed})).sort((a,b)=>a.id.localeCompare(b.id));
  const sources=rows(snapshot,'sourceRecords').map(s=>({id:s.id,sessionId:s.sessionId,identity:s.identity,revision:s.revision,sourceSessionRevision:s.sourceSessionRevision})).sort((a,b)=>a.id.localeCompare(b.id));
  const data=stableJSON({ownerId,sources,profile:profileContext(get(snapshot,'appStates','current')?.profile),catalogue,aliases,sessions,sets,changes:draft.changes,reasons:draft.reasons,comparison:draft.comparison,unfilled:draft.unfilled,proposalProfile:profileContext(draft.profile),progressionConstraints:draft.progressionConstraints});
  let a=2166136261,b=2246822519;for(const c of data){a=Math.imul(a^c.charCodeAt(0),16777619);b=Math.imul(b^c.charCodeAt(0),3266489917);}return `${a>>>0}-${b>>>0}`;
 };
 const presentation=(snapshot,session)=>{
  const sets=rows(snapshot,'workoutSets');
  return {...structuredClone(session.legacyDay),date:session.date,place:session.place,planStatus:session.status,status:session.status==='completed'?'completed':'pending',
   exercises:(session.legacyDay?.exercises??[]).map((exercise,index)=>({...structuredClone(exercise),canonicalId:library.resolveExerciseId(exercise.id)??exercise.id,
    sets:session.setIds.map(id=>sets.find(s=>s.id===id)).filter(s=>s&&(s.exerciseIndex===undefined?s.exerciseId===exercise.id:s.exerciseIndex===index)).map(s=>({planned:structuredClone(s.planned),actual:structuredClone(s.actual),done:s.completed??false,reps:s.completed?s.actual.reps:null,kg:s.completed?s.actual.kg:null})),
   })),
  };
 };
 const bindContextualVideos=(draft,available,place,profile)=>{
  for(const change of draft.changes)for(const day of change.days??[])for(const exercise of day.preserved?[]:day.exercises){
   const daily=profile.dayContexts?.[day.date]??{},context={...profile,...daily,restrictions:[...new Set([...(profile.restrictions??[]),...(daily.restrictions??[])])]};const effectivePlace=daily.place??place;
   const source=available.find(e=>e.id===exercise.id);const video=source&&contextualVideo(source,effectivePlace,null,exercise.video?.id,context);
   if(!video)throw new Error('Vídeo contextual no disponible');
   day.place=effectivePlace;exercise.video={...exercise.video,assetIdentity:videoIdentity(video),context:{place:effectivePlace,equipment:[...(context.equipment??[])],restrictions:context.restrictions}};
  }
  return draft;
 };
 const dateAvailable=(profile,date)=>{
  const day=profile.dayContexts?.[date]??{};return [profile,day,profile.availability,day.availability].filter(Boolean).every(a=>!(a.blockedDates??[]).includes(date)&&(!Array.isArray(a.availableDates)||a.availableDates.includes(date)));
 };
 const durationFor=(snapshot,catalogue,date,exercises,place)=>{
  const history=buildTrainingHistory({...snapshot,catalogue},{ownerId,asOfDate:date,resolveExerciseId:id=>library.resolveExerciseId(id)});
  const estimate=createDurationEstimator(history,date);
  return summarizeDuration(exercises.map(ex=>estimate({...ex,id:library.resolveExerciseId(ex.id)??ex.id},place)));
 };
 const moveAvailable=(snapshot,profile,session,date,catalogue)=>{
  if(!dateAvailable(profile,date))return null;
  const daily=profile.dayContexts?.[date]??{},place=daily.place??profile.place;
  const exercises=presentation(snapshot,session).exercises;
  if(place!==session.place||exercises.length>5)return null;
  const eligible=eligibleExercises(catalogue,profile,{date,...daily},{deferDuration:true}).eligible;
  if(!exercises.every(ex=>{const id=library.resolveExerciseId(ex.id)??ex.id;return eligible.some(e=>e.id===id&&(!ex.video?.id||e.videos.some(v=>v.id===ex.video.id&&(!ex.video.assetIdentity||videoIdentity(v)===ex.video.assetIdentity))));}))return null;
  const duration=durationFor(snapshot,catalogue,date,exercises,place);
  return duration.plannedMinutes<=(daily.minutes??profile.minutes)?duration:null;
 };
 const isFixed=s=>['completed','in-progress'].includes(s.status)||s.blocked===true||s.protected===true||(s.status==='rest'&&(s.explicitRest===true||s.legacyDay?.status==='rest'||(s.legacyDay?.exercises?.length??0)>0));
 const progressionMatches=(session,set,change,c)=>{
  if(!session||session.status!=='scheduled'||session.blocked||session.protected||!set||set.completed||(library.resolveExerciseId(set.exerciseId)??set.exerciseId)!==change.exerciseId)return false;
  const matches=session.legacyDay?.exercises?.filter(e=>e.id===set.exerciseId)??[];const candidate=set.exerciseIndex===undefined?(matches.length===1?matches[0]:null):session.legacyDay?.exercises?.[set.exerciseIndex];const ex=candidate?.id===set.exerciseId?candidate:null;
  const same=(a,b)=>stableJSON(a??null)===stableJSON(b??null);const equipment=value=>Array.isArray(value)?(value.filter(x=>typeof x==='string'&&x.trim()).length?value.filter(x=>typeof x==='string'&&x.trim()):null):(typeof value==='string'&&value.trim()?[value]:null);
  return !!c.variant&&same(set.variant??set.variantId??ex?.variant??ex?.variantId,c.variant)&&same(set.machine??ex?.machine,c.machine)&&same(equipment(set.equipment??ex?.statsEvidence?.equipment??ex?.equipment),equipment(c.equipment))&&same(set.unit??set.loadUnit??ex?.unit??ex?.loadUnit,c.unit)&&same(set.loadMeaning??ex?.loadMeaning,c.loadMeaning)&&set.planned?.reps===c.targetReps;
 };
 const savePreview=(snapshot,draft,extras={})=>{
  const fixed=sessionsFor(snapshot).filter(s=>!s.displayPlaceholder&&isFixed(s));
  draft=structuredClone(draft);
  for(const change of draft.changes)if(change.days)change.days=change.days.map(day=>{const kept=fixed.find(s=>s.date===day.date);if(!kept)return day;return {...objective(presentation(snapshot,kept)),note:'',preserved:true};});
  const comparison=draft.changes.flatMap(change=>(change.days??[]).map(day=>{const existing=sessionsFor(snapshot).filter(s=>!s.displayPlaceholder&&s.date===day.date);return {date:day.date,before:existing[0]?objective(presentation(snapshot,existing[0])):null,after:objective(day),reasons:[...(day.reasons??[])],sourceIds:[...new Set([...existing.map(s=>s.id),...day.exercises.flatMap(e=>[e.video?.id,...(e.progression?.comparedSessions??[]).map(s=>s.sessionId)].filter(Boolean))])],preserved:!!day.preserved};}));
  for(const change of draft.changes.filter(c=>c.type==='progression'))for(const session of sessionsFor(snapshot)){
   const allSets=session.setIds.map(id=>get(snapshot,'workoutSets',id));const chosen=allSets.filter(set=>progressionMatches(session,set,change,extras.progressionConstraints??{}));if(!chosen.length)continue;
   const before=objective(presentation(snapshot,session)),after=structuredClone(before);for(const [index,ex] of after.exercises.entries()){
    const matching=allSets.filter(set=>set&&(set.exerciseIndex===undefined?set.exerciseId===ex.id:set.exerciseIndex===index));
    for(const [i,set] of matching.entries())if(chosen.some(x=>x.id===set.id))ex.sets[i].planned=structuredClone(change.planned);
   }
   comparison.push({date:session.date,before,after,reasons:[...draft.reasons],sourceIds:[session.id,...chosen.map(s=>s.id)],preserved:false});
  }
  if(draft.changes.some(c=>c.type==='progression')&&!comparison.length){draft.changes=[];draft.reasons.push('No hay series pendientes compatibles para aplicar esta progresión.');}
  const record={...draft,...envelope(ownerId,newId()),baseRevision:planFor(snapshot).revision,workoutContext:workoutContext(snapshot),...extras,comparison};
  record.inputFingerprint=fingerprint(snapshot,record);
  validateRecord('planProposals',record);
  return {changes:[put('planProposals',record)],result:results=>results[0]};
 };
 const contextForRange=(snapshot,start,weeks)=>{const end=addDays(start,weeks*7-1);const relevant=[...sessionsFor(snapshot).filter(s=>s.date<start||s.date>end),...historyFor(snapshot).filter(s=>s.origin!=='harbiz'||s.date<start||s.date>end)];return [...new Map(relevant.map(s=>[s.id,s])).values()];};
 const historyFor=snapshot=>rows(snapshot,'workoutSessions').filter(s=>['completed','in-progress'].includes(s.status));
 const service={
  ownerId,currentState,
  trainingHistory(asOfDate,source){return transact(snapshot=>({changes:[],result:()=>{const catalogue=source?.exercises??library.recommendable();const resolveExerciseId=source?id=>resolveCatalogueId(id,catalogue,source.mappings??[]):id=>library.resolveExerciseId(id);const history=buildTrainingHistory({...snapshot,catalogue},{ownerId,asOfDate,resolveExerciseId});const duplicates=new Set(history.warnings.filter(w=>w.code==='DUPLICATE_SOURCE').flatMap(w=>[w.sessionId,w.otherSessionId]));return history.exposures.map(e=>duplicates.has(e.sessionId)?{...e,duplicateUnresolved:true}:e);}}));},
  load(){return transact(snapshot=>({changes:[],result:()=>{
   const active=sessionsFor(snapshot).filter(s=>!s.displayPlaceholder);
   const activeIds=new Set(active.map(s=>s.id));
   const history=rows(snapshot,'workoutSessions').filter(s=>s.status==='completed'&&!s.displayPlaceholder&&!activeIds.has(s.id));
   const present=s=>({...s,presentation:presentation(snapshot,s)});
   return {plan:planFor(snapshot),sessions:active.map(present),historySessions:history.map(present),routines:rows(snapshot,'routines'),proposals:rows(snapshot,'planProposals')};
  }}));},
  proposeWeek(profile,startDate,weeks=1){profile=structuredClone(profile);return transact(async snapshot=>{
   const catalogue=library.recommendable();
   const evidence=buildTrainingHistory({...snapshot,catalogue},{ownerId,asOfDate:startDate,resolveExerciseId:id=>library.resolveExerciseId(id)});
   const end=addDays(startDate,weeks*7-1);
   const fixed=sessionsFor(snapshot).filter(s=>!s.displayPlaceholder&&s.date>=startDate&&s.date<=end&&isFixed(s));
   const context=[...new Map([...contextForRange(snapshot,startDate,weeks),...fixed].map(s=>[s.id,s])).values()];
   const stamp=catalogueStamp(snapshot);const draft=await calculate(profile,catalogue,context,startDate,weeks,evidence);if(stamp!==catalogueStamp(snapshot))throw new Error('Biblioteca modificada: recalcular');const options=draft.alternatives??[];delete draft.alternatives;
   const groupId=newId();const previews=[draft,...options.map(option=>({...structuredClone(draft),changes:[{...draft.changes[0],days:option.days}],reasons:option.reasons,unfilled:option.unfilled}))].map(option=>{
    for(const change of option.changes)for(const day of change.days??[]){if(day.preserved)continue;const daily=profile.dayContexts?.[day.date]??{};const context={...profile,...daily,restrictions:[...new Set([...(profile.restrictions??[]),...(daily.restrictions??[])])]};const eligible=eligibleExercises(catalogue,profile,{date:day.date,...daily},{deferDuration:true}).eligible;day.place=context.place;
     for(const ex of day.exercises){const video=eligible.find(e=>e.id===ex.id)?.videos.find(v=>v.id===ex.video?.id);if(!video)throw new Error('Vídeo contextual no disponible');ex.video={...ex.video,assetIdentity:videoIdentity(video),context:{place:context.place,equipment:[...(context.equipment??[])],restrictions:context.restrictions}};}
    }return savePreview(snapshot,option,{profile:structuredClone(profile),groupId});});
   return {changes:previews.flatMap(p=>p.changes),result:r=>({...r[0],alternatives:r.slice(1)})};
  });},
  proposeReschedule(request){return transact(snapshot=>{
   const plan={...planFor(snapshot),sessions:sessionsFor(snapshot)};
   const source=plan.sessions.find(s=>s.id===request.sessionId);if(source?.blocked||source?.protected)throw new Error('Sesión protegida o bloqueada');
   proposeReschedule(plan,request,[]); // validate the requested range and source
   const profile=get(snapshot,'appStates','current')?.profile??{},catalogue=library.recommendable();let options=[];
   for(let date=request.fromDate;date<=request.toDate&&options.length<3;date=addDays(date,1)){
    const choice=proposeReschedule(plan,{...request,fromDate:date,toDate:date},[]).find(d=>d.changes[0].type==='move');
    const duration=choice&&moveAvailable(snapshot,profile,source,date,catalogue);
    if(choice&&duration&&!plan.sessions.some(s=>s.id!==request.sessionId&&s.date===date&&isFixed(s))){choice.changes[0].plannedMinutes=duration.plannedMinutes;choice.reasons.push(duration.reason);options.push(choice);}
   }
   if(!options.length){options=proposeReschedule(plan,{...request,fromDate:source.date,toDate:source.date},[]);for(const option of options)option.reasons.push('No hay una fecha compatible con el tiempo disponible para la sesión completa.');}
   const drafts=options.map(d=>savePreview(snapshot,d));
   return {changes:drafts.flatMap(d=>d.changes),result:r=>r};
  });},
  proposeSpecialModes(mode){mode=structuredClone(mode);return transact(async snapshot=>{
   const plan={...planFor(snapshot),sessions:sessionsFor(snapshot)};
   const resting=proposeSpecialMode(plan,mode); // validates dates and context
   const originalProfile=get(snapshot,'appStates','current')?.profile??{};
   const profile={...originalProfile,days:mode.days??originalProfile.days,minutes:mode.minutes,place:['home','gym','outdoor'].includes(mode.place)?mode.place:'home',equipment:mode.equipment,restrictions:[...new Set([...(originalProfile.restrictions??[]),...(mode.restrictions??[])])]};
   validateProfile(profile);
   const weeks=Math.ceil((Date.parse(mode.end+'T12:00:00Z')-Date.parse(mode.start+'T12:00:00Z')+86400000)/604800000);
   if(weeks>12)throw new Error('Máximo 12 semanas');
   const drafts=[];const stamp=catalogueStamp(snapshot);
   for(const days of [...new Set([profile.days,Math.max(1,profile.days-1)])]){
    const p={...profile,days,specialModeRecovery:true,dayContexts:Object.fromEntries(Array.from({length:weeks*7},(_,i)=>[addDays(mode.start,i),{place:mode.place}]))};const outside=sessionsFor(snapshot).filter(s=>s.date<mode.start||s.date>mode.end);const context=[...new Map([...outside,...historyFor(snapshot)].map(s=>[s.id,s])).values()];const available=library.recommendable().flatMap(e=>{const video=contextualVideo(e,mode.place,null,null,p);return video?[{...e,videos:[video]}]:[];});const evidence=buildTrainingHistory({...snapshot,catalogue:available},{ownerId,asOfDate:mode.start,resolveExerciseId:id=>library.resolveExerciseId(id)});const candidate=bindContextualVideos(await calculate(p,available,context,mode.start,weeks,evidence),available,mode.place,p);
    if(stamp!==catalogueStamp(snapshot))throw new Error('Biblioteca modificada: recalcular');
    if(candidate.changes.length){candidate.changes[0].days=candidate.changes[0].days.filter(d=>d.date<=mode.end);candidate.changes[0].place=mode.place;drafts.push(savePreview(snapshot,candidate,{profile:p,specialMode:structuredClone(mode),originalSessionIds:[...(plan.specialMode?.originalSessionIds??plan.sessionIds)]}));}
   }
   if(!resting.changes.length&&!drafts.length)resting.changes=[{type:'replace-days',days:Array.from({length:Math.round((Date.parse(mode.end+'T12:00:00Z')-Date.parse(mode.start+'T12:00:00Z'))/86400000)+1},(_,i)=>emptyDay(addDays(mode.start,i))),place:mode.place}];
   if(resting.changes.length)drafts.push(savePreview(snapshot,resting,{specialMode:structuredClone(mode),originalSessionIds:[...(plan.specialMode?.originalSessionIds??plan.sessionIds)]}));
   const unique=[...new Map(drafts.map(d=>[stableJSON(d.changes[0].record.changes),d])).values()];
   return {changes:unique.flatMap(d=>d.changes),result:r=>r};
  });},
  proposeModeReturn(start){return transact(async snapshot=>{
   const plan=planFor(snapshot);if(!plan.specialMode)throw new Error('No hay modo activo');
   const current=get(snapshot,'appStates','current')?.profile??{};
   const profile={...current,days:Math.min(current.days,2),equipment:current.equipment??[],restrictions:current.restrictions??[]};
   const owned=new Set(plan.specialMode.sessionIds??[]),sessions=sessionsFor(snapshot),end=addDays(start,6);
   const context=[...new Map([...sessions.filter(s=>s.date<start||s.date>end||(!owned.has(s.id)&&!s.displayPlaceholder)),...historyFor(snapshot)].map(s=>[s.id,s])).values()];
   const stamp=catalogueStamp(snapshot);const available=library.recommendable();const evidence=buildTrainingHistory({...snapshot,catalogue:available},{ownerId,asOfDate:start,resolveExerciseId:id=>library.resolveExerciseId(id)});const draft=bindContextualVideos(await calculate(profile,available,context,start,1,evidence),available,profile.place,profile);
   if(stamp!==catalogueStamp(snapshot))throw new Error('Biblioteca modificada: recalcular');
   if(!draft.changes.length)draft.changes=[{type:'replace-days',days:Array.from({length:7},(_,i)=>emptyDay(addDays(start,i))),place:profile.place}];
   draft.changes[0].days=draft.changes[0].days.filter(day=>!sessions.some(s=>s.date===day.date&&!owned.has(s.id)&&!s.displayPlaceholder));
   if(!draft.changes[0].days.length)draft.changes=[];
   const horizon=plan.specialMode.horizonEnd??plan.specialMode.end;const firstAfterWeek=addDays(start,7);
   draft.changes.push(...sessions.filter(s=>owned.has(s.id)&&s.status==='scheduled'&&s.date>=firstAfterWeek&&s.date<=horizon).map(s=>({type:'status',sessionId:s.id,status:'rest'})));
   if(!draft.changes.length)draft.changes=[{type:'mode-end'}];
   draft.reasons.push('Vuelta revisable sin recuperar sesiones perdidas; el plan original permanece en el historial. Las sesiones pendientes del modo hasta '+horizon+' se revisan como descanso.');
   return savePreview(snapshot,draft,{profile,returnFromSpecialMode:true,returnStart:start});
  });},
  suggestProgression(constraints){return transact(snapshot=>{
   const now=new Date();const localDate=[now.getFullYear(),String(now.getMonth()+1).padStart(2,'0'),String(now.getDate()).padStart(2,'0')].join('-');
   const asOfDate=constraints.asOfDate??localDate;const catalogue=library.recommendable();
   const history=buildTrainingHistory({...snapshot,catalogue},{ownerId,asOfDate,resolveExerciseId:id=>library.resolveExerciseId(id)});
   const keys=['variant','machine','equipment','unit','loadMeaning'];const same=(a,b)=>stableJSON(a??null)===stableJSON(b??null);const excluded=new Set(history.warnings.filter(w=>w.code==='DUPLICATE_SOURCE').flatMap(w=>[w.sessionId,w.otherSessionId]));
   const identities=new Map();for(const exposure of history.exposures)if(exposure.exerciseId===constraints.exerciseId&&exposure.comparable&&exposure.variant&&!excluded.has(exposure.sessionId)&&keys.every(k=>constraints[k]===undefined||same(exposure[k],constraints[k]))){const identity=Object.fromEntries(keys.map(k=>[k,exposure[k]??null]));identities.set(stableJSON(identity),identity);}
   const resolved={...constraints,...(identities.size===1?[...identities.values()][0]:{}),targetReps:constraints.targetReps??10,asOfDate};
   // A partial identity is not a wildcard when more than one historical identity exists.
   if(identities.size!==1&&keys.some(k=>constraints[k]===undefined))resolved.variant=null;
   return savePreview(snapshot,suggestProgression(history,{...resolved,historyFormat:'exposures'}),{progressionConstraints:resolved});
  });},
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
   if(!draft.inputFingerprint||draft.inputFingerprint!==fingerprint(snapshot,draft))throw new Error('Propuesta obsoleta: cambió el contexto, Vídeo o comparación; recalcular');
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
      if(day.preserved||existing.some(s=>['completed','in-progress'].includes(s.status)||s.blocked===true||s.protected===true))continue;
      const daily=draft.profile?.dayContexts?.[day.date]??{};const dayPlace=daily.place??change.place;const eligible=(draft.groupId||draft.sourceRoutineId)?eligibleExercises(recommendable,draft.profile,{date:day.date,...daily},{deferDuration:true}).eligible:null;
      for(const ex of day.exercises)if((draft.groupId||draft.sourceRoutineId)?!eligible.some(e=>e.id===ex.id&&e.videos.some(v=>v.id===ex.video?.id&&videoIdentity(v)===ex.video?.assetIdentity)):!recommendable.some(e=>e.id===ex.id&&(!draft.profile||compatible(e,{...draft.profile,...daily,restrictions:[...new Set([...(draft.profile.restrictions??[]),...(daily.restrictions??[])])]}))&&(!(draft.specialMode||draft.returnFromSpecialMode)||(()=>{const v=contextualVideo(e,dayPlace??draft.specialMode?.place??draft.profile?.place,null,ex.video?.id,{...draft.profile,...daily,restrictions:[...new Set([...(draft.profile?.restrictions??[]),...(daily.restrictions??[])])]});return v&&videoIdentity(v)===ex.video?.assetIdentity;})())))throw new Error('Vídeo o ejercicio ya no disponible: recalcular propuesta');
      const sid=`${draft.id}:session:${index}`;const clean=duplicateRoutine({id:'preview',days:[day]},sid).days[0];
      const material=projectDay({...clean,_sessionId:sid},ownerId,sid,dayPlace,'local');
      material.session.planRevision=plan.revision+1;stage('workoutSessions',material.session);
      for(const set of material.sets){const planned=day.exercises[set.exerciseIndex]?.sets[set.setIndex]?.planned;if(planned)set.planned=structuredClone(planned);stage('workoutSets',set);}
      for(const old of existing){sessionIds.delete(old.id);modeOwned.delete(old.id);}sessionIds.add(sid);if(draft.specialMode)modeOwned.add(sid);
     }
    }else if(change.type==='move'||change.type==='status'){
     const session=entities.get(`workoutSessions/${change.sessionId}`);
     if(!session||!sessionIds.has(session.id)||isFixed(session))throw new Error('Sesión realizada/en curso: recalcular');
     if(change.type==='move'){
      // Recompute against the current objective sessions before approval.
      const valid=proposeReschedule({...plan,sessions:[...sessionIds].map(sid=>entities.get(`workoutSessions/${sid}`))},{sessionId:session.id,fromDate:change.date,toDate:change.date},[]);
      if(!valid.some(p=>p.changes[0].type==='move')||!moveAvailable(snapshot,get(snapshot,'appStates','current')?.profile??{},session,change.date,recommendable))throw new Error('Solapamiento, disponibilidad o vídeo: recalcular');
      if([...sessionIds].some(sid=>sid!==session.id&&entities.get(`workoutSessions/${sid}`)?.date===change.date&&isFixed(entities.get(`workoutSessions/${sid}`))))throw new Error('Destino protegido: recalcular');
      // An empty calendar day at the destination is replaced, not overlapped.
      for(const sid of sessionIds){const other=entities.get(`workoutSessions/${sid}`);if(sid!==session.id&&other.date===change.date&&other.status==='rest')sessionIds.delete(sid);}
     }
     stage('workoutSessions',{...session,...(change.type==='move'?{date:change.date,legacyDay:{...session.legacyDay,plannedMinutes:change.plannedMinutes,reasons:[...(session.legacyDay?.reasons??[]),...draft.reasons]}}:{status:change.status,...(change.status==='rest'?{explicitRest:true}:{explicitRest:false})}),planRevision:plan.revision+1});if(draft.specialMode)modeOwned.add(session.id);else if(!draft.returnFromSpecialMode)modeOwned.delete(session.id);
    }else if(change.type==='mode-end'&&draft.returnFromSpecialMode){
     // Explicitly end the mode even when no owned sessions need changes.
    }else if(change.type==='progression'){
     if(!recommendable.some(e=>e.id===change.exerciseId))throw new Error('Ejercicio sin vídeo vigente');
     let count=0;
     for(const sid of sessionIds){const session=entities.get(`workoutSessions/${sid}`);
      for(const setId of session.setIds){const set=entities.get(`workoutSets/${setId}`);if(!progressionMatches(session,set,change,draft.progressionConstraints??{}))continue;
       stage('workoutSets',{...set,planned:change.planned});count++;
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
   for(const sibling of rows(snapshot,'planProposals'))if(draft.groupId&&sibling.groupId===draft.groupId&&sibling.id!==draft.id&&sibling.status==='pending')stage('planProposals',{...sibling,status:'rejected'});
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
   const available=library.recommendable();let excluded=0;const evidence=buildTrainingHistory({...snapshot,catalogue:available},{ownerId,asOfDate:startDate,resolveExerciseId:id=>library.resolveExerciseId(id)});const estimate=createDurationEstimator(evidence,startDate);
   const days=duplicateRoutine(routine,newId()).days.map((day,i)=>{
    const date=addDays(startDate,i),daily=profile.dayContexts?.[date]??{},context={...profile,...daily,restrictions:[...new Set([...(profile.restrictions??[]),...(daily.restrictions??[])])]};const eligible=eligibleExercises(available,profile,{date,...daily},{deferDuration:true}).eligible;
    return {...day,date,place:context.place,exercises:day.exercises.flatMap(ex=>{
     const canonical=library.resolveExerciseId(ex.id);const candidate=eligible.find(e=>e.id===canonical&&(!ex.video?.id||e.videos.some(v=>v.id===ex.video.id&&(!ex.video.assetIdentity||videoIdentity(v)===ex.video.assetIdentity))));if(!candidate){excluded++;return [];}
     const video=ex.video?.id?candidate.videos.find(v=>v.id===ex.video.id):candidate.videos[0];const planned=plannedCandidate({...candidate,videos:[video]},profile.goal);planned.video={...planned.video,assetIdentity:videoIdentity(video),context:{place:context.place,equipment:[...(context.equipment??[])],restrictions:context.restrictions}};
     return [{...planned,targetReps:ex.targetReps,rest:ex.rest,sets:ex.sets.map(()=>({reps:null,kg:null,done:false}))}];
    })};
   });
   // Copies preserve intent only when objective availability permits it.
   let used=[];const fixed=contextForRange(snapshot,startDate,days.length/7);
   const counts=new Map();
   for(const [index,day] of days.entries()){
    const week=Math.floor(index/7),budget=profile.dayContexts?.[day.date]?.minutes??profile.minutes;
    const chosen=[],estimates=[];let timeExcluded=0,limitExcluded=0;
    for(const ex of day.exercises){
     const value=estimate(ex,day.place);
     if(chosen.length>=RULE_LIMITS.maxMovements){limitExcluded++;continue;}
     if(summarizeDuration([...estimates,value]).plannedMinutes>budget){timeExcluded++;continue;}
     chosen.push(ex);estimates.push(value);
    }
    let reasons=[];
    if(!routine.days[index].exercises.length){day.exercises=[];reasons=['La rutina original no contiene ejercicios este día.'];}
    else if(!day.exercises.length){day.exercises=[];reasons=['No hay ejercicios compatibles con el vídeo, material, disponibilidad o restricciones.'];}
    else if((counts.get(week)??0)>=profile.days){day.exercises=[];reasons=['Cupo semanal de sesiones alcanzado.'];}
    else if(chosen.length&&!fitsRoutine({...day,exercises:chosen},[...fixed,...used])){day.exercises=[];reasons=['No hay recuperación o disponibilidad suficiente para esta sesión.'];}
    else {
     day.exercises=chosen;
     const duration=summarizeDuration(estimates);
     if(duration.reason)reasons.push(duration.reason);
     if(timeExcluded)reasons.push('Se han omitido ejercicios por el tiempo disponible.');
     if(limitExcluded)reasons.push('Se han omitido ejercicios por el límite de movimientos.');
     if(day.exercises.length){used.push(day);counts.set(week,(counts.get(week)??0)+1);}
    }
    day.plannedMinutes=summarizeDuration(day.exercises.length?estimates:[]).plannedMinutes;
    day.reasons=reasons;
   }
   const changes=days.some(d=>d.exercises.length)?[{type:'replace-days',days,place:profile.place}]:[];
   return savePreview(snapshot,proposal(changes,[`Copia de rutina con IDs nuevos. ${excluded} ejercicios excluidos por vídeo/material/restricciones. Recuperación, tiempo y series realizadas se conservan.`,...(!changes.length?[...new Set(days.flatMap(day=>day.reasons))]:[])]),{profile:structuredClone(profile),sourceRoutineId:id});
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
