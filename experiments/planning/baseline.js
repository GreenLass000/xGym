import {canRecommend} from '../../src/exercises/videos.js';
import {RULE_LIMITS,addDays,compatible,emptyDay,fits,plannedExercise,proposal,sessionMuscles,validateProfile} from '../../src/planning/planner.js';

// Frozen experimental selector. It reuses stable planning primitives for proposal
// shape and recovery checks, but does not call the planner's candidate selector.
const LIMITS=RULE_LIMITS;
const weekday=date=>new Date(`${date}T12:00:00Z`).getUTCDay();
// N1 should pass a snapshot cut off at local midnight. When it cannot provide
// an instant, this module uses 00:00 UTC on startDate as the documented fallback.
// The registration instant (recordedAt) decides availability, as in the dataset;
// updatedAt is only the fallback for legacy records without recordedAt.
const registeredAt=record=>record.recordedAt??record.updatedAt;
const beforeCutoff=(record,cutoffAt)=>!registeredAt(record)||Date.parse(registeredAt(record))<Date.parse(cutoffAt);
function latestById(records,ownerId,cutoffAt){
 const latest=new Map();
 for(const record of records){
  if(ownerId!==undefined&&record.ownerId!==ownerId)continue;
  if(cutoffAt&&!beforeCutoff(record,cutoffAt))continue;
  if(!record.id){latest.set(Symbol(),record);continue;}
  const key=`${record.ownerId??''}\u0000${record.id}`;
  const prior=latest.get(key);
  if(!prior||(record.revision??0)>(prior.revision??0)||((record.revision??0)===(prior.revision??0)&&(record.updatedAt??'')>(prior.updatedAt??'')))latest.set(key,record);
 }
 return [...latest.values()];
}
function rankForDate(candidates,sessions,sets,date,ownerId,cutoffDate,cutoffAt){
 const uniqueSessions=latestById(sessions,ownerId,cutoffAt).filter(session=>session.status==='completed'&&session.date&&session.date<cutoffDate);
 const uniqueSets=latestById(sets,ownerId,cutoffAt).filter(set=>set.completed===true);
 const counts=new Map();
 for(const session of uniqueSessions.values()){
  if(weekday(session.date)!==weekday(date))continue;
  const sessionSetIds=new Set(session.setIds??[]);
  const seenExerciseIds=new Set();
  for(const set of uniqueSets.values()){
   if(set.sessionId!==session.id||!sessionSetIds.has(set.id))continue;
   const id=set.canonicalExerciseId??set.exerciseId;
   if(id&&candidates.some(candidate=>candidate.id===id))seenExerciseIds.add(id);
  }
  for(const id of seenExerciseIds)counts.set(id,(counts.get(id)??0)+1);
 }
 return [...candidates].sort((a,b)=>(counts.get(b.id)??0)-(counts.get(a.id)??0)||a.id.localeCompare(b.id));
}
/** Same-weekday counts from caller exposures ({date,sessionId,exerciseId}); one count per session. */
function rankByExposures(candidates,exposures,date,cutoffDate){
 const sessions=new Map();
 for(const e of exposures){
  if(!e?.exerciseId||typeof e.date!=='string'||e.date>=cutoffDate||weekday(e.date)!==weekday(date))continue;
  const key=e.sessionId??e.date;
  if(!sessions.has(key))sessions.set(key,new Set());
  sessions.get(key).add(e.exerciseId);
 }
 const counts=new Map();
 for(const ids of sessions.values())for(const id of ids)if(candidates.some(candidate=>candidate.id===id))counts.set(id,(counts.get(id)??0)+1);
 return [...candidates].sort((a,b)=>(counts.get(b.id)??0)-(counts.get(a.id)??0)||a.id.localeCompare(b.id));
}

/**
 * Reproduces the pre-R4 catalogue-order week, or scores by same-weekday
 * exercise frequency. Input follows the P1 fixture contract; available revisions
 * use the greatest revision recorded before `cutoffAt`, defaulting to 00:00 UTC
 * on `startDate` when no instant is supplied. Optional, used by the experiment:
 * `occupancy` ({date,status,muscles,exercises}) replaces the recovery evidence
 * derived from past sessions (future commitments still come from sessions), and
 * `exposures` replaces sessions/sets as the weekday-frequency history.
 */
export function baselineWeek(input,method='catalogue-order'){
 if(!['catalogue-order','weekday-frequency'].includes(method))throw new TypeError(`Unknown baseline method: ${method}`);
 const {ownerId='local:proposal',profile,catalogue,sessions=[],sets=[],revisions=[],startDate}=input??{};
 if(!profile||!Array.isArray(catalogue)||!Array.isArray(sessions)||!Array.isArray(sets)||!Array.isArray(revisions)||typeof startDate!=='string')throw new TypeError('Invalid baseline input');
 const cutoffAt=input.cutoffAt??`${startDate}T00:00:00.000Z`;
 if(!Number.isFinite(Date.parse(cutoffAt)))throw new TypeError('Invalid baseline cutoffAt');
 validateProfile(profile);
 const available=catalogue.filter(e=>canRecommend(e,e.videos)&&compatible(e,profile));
 if(!available.length)return proposal([],['No hay ejercicios compatibles con vídeo validado. Revisa la biblioteca, el material y las restricciones declaradas.']);
 const count=Math.min(LIMITS.maxMovements,Math.floor(profile.minutes/LIMITS.minutesPerMovement));
 if(count===0)return proposal([],['El tiempo disponible no permite un movimiento según la regla de 10 minutos. Descanso u omisión, sin acumular carga.']);
 const distribution=Array.from({length:profile.days},(_,j)=>Math.floor(j*7/profile.days));
 const supplied=Array.isArray(input.occupancy)?input.occupancy:null;
 const commitment=s=>['scheduled','in-progress'].includes(s.status);
 const occupancySource=latestById(sessions,ownerId,cutoffAt).filter(s=>supplied?s.date>=startDate&&commitment(s):s.date<startDate||commitment(s));
 const days=[],occupied=[...occupancySource.map(s=>({...s,muscles:sessionMuscles(s)})),...(supplied??[])];let rested=0;
 for(let i=0;i<7;i++){
  const date=addDays(startDate,i),day={...emptyDay(date),plannedMinutes:profile.minutes};
  if(distribution.includes(i)){
   const ordered=method!=='weekday-frequency'?available:Array.isArray(input.exposures)?rankByExposures(available,input.exposures,date,startDate):rankForDate(available,sessions,sets,date,ownerId,startDate,cutoffAt);
   const selected=ordered.slice(0,count).map(e=>plannedExercise(e,profile.goal));
   const muscles=sessionMuscles({exercises:selected});
   if(fits(date,muscles,occupied)){
    day.title='Sesión · Cuerpo completo';day.exercises=structuredClone(selected);occupied.push({...day,muscles});
   }else rested++;
  }
  days.push(day);
 }
 return proposal([{type:'replace-days',days,place:profile.place}],['Distribución por disponibilidad, material, restricciones declaradas y frecuencia muscular.',...(rested?[`${rested} huecos reservados para descanso para respetar recuperación y frecuencia.`]:[]),LIMITS.notice]);
}
