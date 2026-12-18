import {validateInstant, validateLocalDate, toLocalDate} from '../../src/domain/dates.js';
import {addDays} from '../../src/planning/planner.js';
import {buildTrainingHistory} from '../../src/planning/history.js';
import {eligibleExercises} from '../../src/planning/candidates.js';
import {plannedCandidate} from '../../src/planning/ranking.js';
import {createDurationEstimator,summarizeDuration} from '../../src/planning/duration.js';
import {feedbackFeatures} from './feedback.js';

const dayNumber = date => Date.parse(`${date}T00:00:00Z`) / 86400000;
const pair = ({date, exerciseId, variant}) => JSON.stringify([date, exerciseId, variant ?? null]);
const partsAt = (ms, zone) => Object.fromEntries(new Intl.DateTimeFormat('en-CA', {timeZone:zone, year:'numeric', month:'2-digit', day:'2-digit', hour:'2-digit', minute:'2-digit', second:'2-digit', hourCycle:'h23'}).formatToParts(ms).map(p=>[p.type,p.value]));
function midnight(date, zone) {
 let ms=Date.parse(`${date}T00:00:00Z`);
 for(let i=0;i<4;i++) {
  const p=partsAt(ms,zone);
  const represented=Date.parse(`${p.year}-${p.month}-${p.day}T${p.hour}:${p.minute}:${p.second}Z`);
  const adjustment=Date.parse(`${date}T00:00:00Z`)-represented;
  if(!adjustment) return new Date(ms).toISOString();
  ms+=adjustment;
 }
 throw new RangeError('Local midnight does not exist');
}
function cutoffDetails(cutoff, zone) {
 if(typeof zone!=='string'||!zone.trim()) throw new RangeError('An explicit timezone is required');
 let date;
 if(typeof cutoff==='string' && /^\d{4}-\d{2}-\d{2}$/.test(cutoff)) date=validateLocalDate(cutoff);
 else { validateInstant(cutoff); date=toLocalDate(cutoff,zone); }
 if(new Date(`${date}T00:00:00Z`).getUTCDay()!==1) throw new RangeError('Cutoff must be a Monday');
 const cutoffAt=midnight(date,zone);
 if(cutoff!==date && Date.parse(cutoff)!==Date.parse(cutoffAt)) throw new RangeError('Cutoff must be local midnight');
 return {date,cutoffAt};
}
const coverageReasons = new Set(['INCOMPLETE_IMPORT','UNKNOWN','INACCESSIBLE','CONTRADICTORY','COVERAGE_NOT_VERIFIED']);
const strings = values => Array.isArray(values) ? values.filter(v=>typeof v==='string').sort().join('|') : '';
export function candidateKey(date,candidate) {
 const source=candidate.sources?.find(s=>s.sourceKey===candidate.videos?.[0]?.sourceKey && s.url===candidate.videos?.[0]?.url && (s.contentHash??null)===(candidate.videos?.[0]?.contentHash??null));
 const explicitVariant=candidate.variant??source?.metadata?.variant??source?.metadata?.variantId;
 return {date,exerciseId:candidate.id,variant:typeof explicitVariant==='string' && explicitVariant.trim()?explicitVariant:null};
}

/**
 * One account and one point-in-time profile/catalogue supplied by the caller.
 * Those inputs, mappings and dayContexts must already be reconstructed as known at
 * cutoff; this module cannot infer their historical revisions. `coverage` is
 * post-hoc explicit {date,evaluable,reason?}, never inferred from a session.
 * X and keys are prediction inputs; y, actuals and coverage are outcomes only.
 * y is null for unevaluable days. Prior evidence and fixed commitments contain
 * selected structured fields only, never free-text notes or raw source records.
 */
export function buildExamples(snapshot, cutoff, horizonDays=7) {
 if(!snapshot || typeof snapshot.ownerId!=='string' || !snapshot.ownerId || !snapshot.profile || !Array.isArray(snapshot.catalogue)) throw new TypeError('Invalid snapshot');
 if(!Number.isInteger(horizonDays)||horizonDays<1||horizonDays>366) throw new RangeError('Invalid horizon');
 const {date:startDate,cutoffAt}=cutoffDetails(cutoff,snapshot.timeZone);
 const end=addDays(startDate,horizonDays);
 const mappings=(snapshot.mappings??[]).filter(m=>{
  if(!m || (m.ownerId!==undefined && m.ownerId!==snapshot.ownerId) || m.deleted || m.deletedAt) return false;
  if(m.recordedAt===undefined) return true; // Caller-supplied point-in-time mapping.
  try {validateInstant(m.recordedAt);return Date.parse(m.recordedAt)<Date.parse(cutoffAt);} catch {return false;}
 });
 const canonicalIds=new Set([...snapshot.catalogue.map(e=>e.id),...mappings.map(m=>m.exerciseId)]);
 const resolveExerciseId=id=>{
  if(canonicalIds.has(id))return id;
  const matches=[...new Set(mappings.filter(m=>Array.isArray(m.legacyIds)&&m.legacyIds.includes(id)&&typeof m.exerciseId==='string').map(m=>m.exerciseId))];
  return matches.length===1?matches[0]:matches.length===0?id:null;
 };
 const prior=buildTrainingHistory(snapshot,{ownerId:snapshot.ownerId,asOfDate:startDate,cutoffAt,resolveExerciseId});
 const outcome=buildTrainingHistory(snapshot,{ownerId:snapshot.ownerId,asOfDate:end,resolveExerciseId});
 const rows=(name,collection)=>Array.isArray(snapshot[name])?snapshot[name]:(snapshot.entities??[]).filter(e=>e.collection===collection).map(e=>e.value);
 const sessions=rows('sessions','workoutSessions').filter(s=>s?.ownerId===snapshot.ownerId);
 const sets=rows('sets','workoutSets').filter(s=>s?.ownerId===snapshot.ownerId);
 const sources=rows('revisions','sourceRecords').filter(s=>s?.ownerId===snapshot.ownerId);
 // Only revisions with verified registration before cutoff may supply feedback.
 const latestKnown=(records,allowUpdatedAt=false)=>{
  const groups=new Map(), uncertain=new Set();
  for(const r of records) {
   if(!r || r.ownerId!==snapshot.ownerId || typeof r.id!=='string') continue;
   const recordedAt=r.recordedAt??(allowUpdatedAt?r.updatedAt:undefined);
   try {validateInstant(recordedAt);} catch {uncertain.add(r.id);continue;}
   if(allowUpdatedAt && r.recordedAt==null && Date.parse(recordedAt)===0) {uncertain.add(r.id);continue;}
   if(Date.parse(recordedAt)>=Date.parse(cutoffAt)) continue;
   const old=groups.get(r.id);
   if(!old || (r.revision??0)>(old.revision??0)) groups.set(r.id,r);
   else if((r.revision??0)===(old.revision??0) && JSON.stringify(r)!==JSON.stringify(old)) uncertain.add(r.id);
  }
  return [...groups.values()].filter(r=>!uncertain.has(r.id)&&!r.deleted&&!r.deletedAt);
 };
 const knownSessions=new Map(latestKnown(sessions).map(s=>[s.id,s]));
 const knownSets=new Map(latestKnown(sets).map(s=>[s.id,s]));
 const feedbackHistory=prior.exposures.flatMap(e=>{
  const session=knownSessions.get(e.sessionId);
  if(!session) return [];
  // Each legacy exercise is trusted only when both index and original ID match.
  const groups=new Map();
  for(const id of e.setIds) {
   const set=knownSets.get(id); if(!set) continue;
   const exercises=Array.isArray(session.legacyDay?.exercises)?session.legacyDay.exercises:[];
   const matches=exercises.filter(x=>x?.id===set.exerciseId);
   const candidate=set.exerciseIndex===undefined?(matches.length===1?matches[0]:null):exercises[set.exerciseIndex];
   const ex=candidate?.id===set.exerciseId?candidate:null;
   const key=ex??null;
   if(!groups.has(key)) groups.set(key,[]);
   groups.get(key).push({reps:set.actual?.reps,kg:set.actual?.kg,weight:set.actual?.weight,targetReps:set.planned?.reps??ex?.targetReps});
  }
  return [...groups].map(([ex,performed])=>({date:e.date,exerciseId:e.exerciseId,muscles:[...e.muscles,...(Array.isArray(ex?.muscles)?ex.muscles:[])],zones:ex?.zones,effort:ex?.effort,pain:ex?.pain,rating:ex?.rating,difficulty:ex?.difficulty,sessionRpe:session.sessionRpe??session.effort,sessionRating:session.sessionRating??session.rating,compliance:session.compliance,sets:performed,durationSeconds:session.durationSeconds??session.elapsed}));
 });
 const issues=latestKnown(rows('bodyIssues','bodyIssues'),true).map(i=>({...i,date:i.date??toLocalDate(i.recordedAt??i.updatedAt,snapshot.timeZone)})).filter(i=>{try {validateLocalDate(i.date);return i.date<startDate;} catch{return false;}});
 const extraNames=Object.keys(feedbackFeatures([],{},startDate));
 const conflictedDates=new Set();
 for(const warning of outcome.warnings) {
  if(['UNRESOLVED_EXERCISE','INVALID_SET_REFERENCE','DUPLICATE_SOURCE'].includes(warning.code)) {
   for(const session of sessions) if([warning.sessionId,warning.otherSessionId].includes(session.id) && session.date>=startDate && session.date<end) conflictedDates.add(session.date);
   continue;
  }
  if(warning.code!=='CONFLICTING_REVISION') continue;
  let sessionIds=[];
  if(warning.kind==='session') sessionIds=[warning.id];
  else if(warning.kind==='set') sessionIds=sets.filter(s=>s.id===warning.id).map(s=>s.sessionId);
  else if(warning.kind==='source') sessionIds=sources.filter(s=>s.id===warning.id).map(s=>s.sessionId);
  for(const session of sessions) if(sessionIds.includes(session.id) && session.date>=startDate && session.date<end) conflictedDates.add(session.date);
 }

 const actuals=[...new Map(outcome.exposures.filter(e=>e.date>=startDate&&e.exerciseId).map(e=>{const value={date:e.date,exerciseId:e.exerciseId,variant:e.variant??null};return [pair(value),value];})).values()];
 const actualKeys=new Set(actuals.map(pair));
 const coverage=[];
 for(let i=0;i<horizonDays;i++) {
  const date=addDays(startDate,i), matching=(snapshot.coverage??[]).filter(c=>c.date===date && (c.ownerId===undefined||c.ownerId===snapshot.ownerId));
  const c=matching.length===1?matching[0]:null;
  coverage.push({date,evaluable:c?.evaluable===true&&!conflictedDates.has(date),reason:conflictedDates.has(date)?'CONTRADICTORY':(c?.evaluable===true?null:(matching.length>1?'CONFLICTING_COVERAGE':(coverageReasons.has(c?.reason)?c.reason:'COVERAGE_NOT_VERIFIED')))});
 }
 const fixed=[];
 const groups=new Map();
 for(const s of sessions) {
  if(!s || s.ownerId!==snapshot.ownerId || typeof s.id!=='string') continue;
  try {validateInstant(s.recordedAt);} catch {groups.set(s.id,null);continue;}
  if(Date.parse(s.recordedAt)>=Date.parse(cutoffAt))continue;
  if(groups.has(s.id)&&groups.get(s.id)===null)continue;
  const old=groups.get(s.id);
  if(!old||(s.revision??0)>(old.revision??0))groups.set(s.id,s);
  else if((s.revision??0)===(old.revision??0)&&JSON.stringify(s)!==JSON.stringify(old))groups.set(s.id,null);
 }
 for(const s of groups.values()) if(s && !s.deleted && !s.deletedAt && s.date>=startDate && s.date<end && ['scheduled','in-progress','rest'].includes(s.status)) fixed.push({date:s.date,sessionId:s.id,status:s.status});
 fixed.sort((a,b)=>a.date.localeCompare(b.date)||a.sessionId.localeCompare(b.sessionId));
 const X=[],keys=[],y=[],excluded=[];
 const estimateDuration=createDurationEstimator(prior,startDate);
 for(const day of coverage) {
  const dayContext=(snapshot.dayContexts??[]).find(d=>d.date===day.date && (d.ownerId===undefined||d.ownerId===snapshot.ownerId))??{};
  const context={...dayContext,date:day.date};
  const candidates=eligibleExercises(snapshot.catalogue,snapshot.profile,context,{deferDuration:true});
  const budget=context.minutes??snapshot.profile.minutes,place=context.place??snapshot.profile.place;
  candidates.eligible=candidates.eligible.filter(candidate=>{
   const fits=summarizeDuration([estimateDuration(plannedCandidate(candidate,snapshot.profile.goal),place)]).plannedMinutes<=budget;
   if(!fits)candidates.excluded.push({id:candidate.id,reasons:['TIME']});
   return fits;
  });
  excluded.push({date:day.date,excluded:candidates.excluded});
  for(const candidate of [...candidates.eligible].sort((a,b)=>a.id.localeCompare(b.id))) {
   const key=candidateKey(day.date,candidate),variant=key.variant;
   const history=prior.exposures.filter(e=>e.exerciseId===candidate.id && e.variant===variant);
   const last=history.at(-1), comparable=history.filter(e=>e.comparable).at(-1);
   const latestSet=comparable?.sets.at(-1);
   const matchingComparable=history.filter(e=>e.comparable && comparable && JSON.stringify([e.machine,e.equipment,e.unit,e.loadMeaning])===JSON.stringify([comparable.machine,comparable.equipment,comparable.unit,comparable.loadMeaning]));
   const previousSet=matchingComparable.at(-2)?.sets.at(-1);
   const targets=['reps','kg'].filter(field=>latestSet?.planned[field]!=null);
   const goalMet=targets.length && targets.every(field=>latestSet.actual[field]!=null) ? Number(targets.every(field=>latestSet.actual[field]>=latestSet.planned[field])) : null;
   const repsTrend=latestSet?.actual.reps!=null && previousSet?.actual.reps!=null ? latestSet.actual.reps-previousSet.actual.reps : null;
   const kgTrend=latestSet?.actual.kg!=null && previousSet?.actual.kg!=null ? latestSet.actual.kg-previousSet.actual.kg : null;
   const count=days=>history.filter(e=>dayNumber(startDate)-dayNumber(e.date)<=days);
   const seven=count(7),twentyEight=count(28);
   const muscles=Array.isArray(candidate.primaryMuscles)?candidate.primaryMuscles:[];
   X.push([new Date(`${day.date}T00:00:00Z`).getUTCDay(),context.minutes??snapshot.profile.minutes??null,context.place??snapshot.profile.place??null,snapshot.profile.goal??null,strings(context.equipment??snapshot.profile.equipment),candidate.id,variant,candidate.pattern??null,strings(muscles),strings(candidate.equipment),last?dayNumber(startDate)-dayNumber(last.date):null,seven.length,seven.reduce((n,e)=>n+e.setIds.length,0),twentyEight.length,twentyEight.reduce((n,e)=>n+e.setIds.length,0),history.length,history.filter(e=>new Date(`${e.date}T00:00:00Z`).getUTCDay()===new Date(`${day.date}T00:00:00Z`).getUTCDay()).length,prior.exposures.filter(e=>dayNumber(startDate)-dayNumber(e.date)<=7&&e.muscles.some(m=>muscles.includes(m))).length,latestSet?.actual.reps??null,latestSet?.actual.kg??null,latestSet?.actual.reps==null?1:0,latestSet?.actual.kg==null?1:0,goalMet,repsTrend,kgTrend]);
   X.at(-1).push(...Object.values(feedbackFeatures(feedbackHistory,{...candidate,zones:snapshot.catalogue.find(e=>e.id===candidate.id)?.zones??candidate.zones??candidate.wildcardZones},startDate,issues)));
   keys.push(key);y.push(day.evaluable?Number(actualKeys.has(pair(key))):null);
  }
 }
 return {startDate,cutoffAt,timeZone:snapshot.timeZone,featureNames:['weekday','minutes','place','goal','equipment','exerciseId','variant','pattern','muscles','exerciseEquipment','daysSinceLast','sessions7','sets7','sessions28','sets28','historySessions','weekdaySessions','muscleExposures7','lastReps','lastKg','missingReps','missingKg','lastGoalMet','repsTrend','kgTrend',...extraNames],X,keys,y,actuals,coverage,fixed,prior,excluded};
}
