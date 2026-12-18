import {validateLocalDate} from '../domain/dates.js';
import {proposal,distance,RULE_LIMITS} from './planner.js';
/** Objective, explicit suggestion. Consumers must obtain approval before any
 * prescription changes. History is already joined by exact ID/explicit alias. */
export function suggestProgression(history,constraints={}){
 if(!Array.isArray(history)&&Array.isArray(history?.exposures)){
  const duplicates=new Set((history.warnings??[]).filter(w=>w.code==='DUPLICATE_SOURCE').flatMap(w=>[w.sessionId,w.otherSessionId]));
  return exposureProgression(history.exposures.map(r=>duplicates.has(r.sessionId)?{...r,duplicateUnresolved:true}:r),constraints);
 }
 if(constraints.historyFormat==='exposures'||history.some(r=>Array.isArray(r.sets)&&r.sets.some(s=>'actual' in s)))return exposureProgression(history,constraints);
 const {exerciseId,targetReps=10,baseRevision=0,asOfDate,maxMuscleSessions=RULE_LIMITS.maxMuscleSessions}=constraints;
 if(!Number.isInteger(targetReps)||targetReps<1||!Number.isInteger(maxMuscleSessions)||maxMuscleSessions<1)throw new TypeError('Invalid progression limits');
 const records=history.filter(r=>r.exerciseId===exerciseId&&r.sets?.length&&r.sets.every(s=>s.done&&Number.isFinite(s.kg)&&s.kg>=0&&Number.isFinite(s.reps)&&s.reps>=0)).sort((a,b)=>a.date.localeCompare(b.date));
 const recent=records.slice(-3);const options={baseRevision};
 if(recent.length<3)return proposal([],['Faltan tres sesiones completas con carga y repeticiones objetivas.'],options);
 const latest=recent.at(-1),kg=latest.sets.at(-1).kg;
 const date=asOfDate??latest.date;const muscles=latest.muscles??[];
 const frequency=new Set(history.filter(r=>distance(date,r.date)>=0&&distance(date,r.date)<7&&(r.exerciseId===exerciseId||(r.muscles??[]).some(m=>muscles.includes(m)))).map(r=>r.date)).size;
 let next=kg,reason='Estancamiento orientativo: mantener carga y revisar objetivos.';
 if(frequency>maxMuscleSessions){next=Math.floor(kg*90)/100;reason='Descarga orientativa del 10 % por frecuencia muscular objetiva superior al límite.';}
 else if(recent.every(r=>r.sets.every(s=>s.reps<targetReps*.8))){next=Math.floor(kg*95)/100;reason='Regresión orientativa del 5 %: tres sesiones por debajo del 80 % de las repeticiones objetivo.';}
 else if(kg>0&&recent.every(r=>r.sets.every(s=>s.reps>=targetReps&&s.kg===kg))){next=Math.floor(kg*105)/100;reason='Progresión orientativa máxima del 5 %: tres sesiones con objetivo completado a igual carga.';}
 return proposal([{type:'progression',exerciseId,planned:{kg:next,reps:targetReps}}],[reason,RULE_LIMITS.notice],options);
}

// R1 exposes identity components separately; absence never acts as a wildcard.
export function comparableReference(history, constraints = {}) {
 const {exerciseId,variant,asOfDate}=constraints;
 const keys=['machine','equipment','unit','loadMeaning'];
 const same=(a,b)=>JSON.stringify(a??null)===JSON.stringify(b??null);
 const records=variant ? history.filter(r=>r.exerciseId===exerciseId&&r.variant===variant&&r.comparable===true&&r.status==='completed'&&(!asOfDate||r.date<asOfDate)&&keys.every(key=>same(r[key],constraints[key])))
  .slice().sort((a,b)=>a.date.localeCompare(b.date)||String(a.sessionId).localeCompare(String(b.sessionId))).slice(-3) : [];
 const comparedSessions=records.map(r=>({date:r.date,sessionId:r.sessionId,revision:r.revision??null,setIds:r.sets.map(s=>s.id),sets:r.sets.map(s=>({planned:{...s.planned},actual:{...s.actual}}))}));
 const latest=records.at(-1);
 const kg=latest && latest.sets.length && latest.sets.every(s=>Number.isFinite(s.actual?.kg)&&s.actual.kg>=0&&s.actual.kg===latest.sets[0].actual.kg) ? latest.sets[0].actual.kg : null;
 return {records,comparedSessions,reference:latest?{date:latest.date,sessionId:latest.sessionId,kg,sets:comparedSessions.at(-1).sets}:null};
}
function exposureProgression(history,constraints){
 const {exerciseId,targetReps=10,baseRevision=0,asOfDate,maxMuscleSessions=RULE_LIMITS.maxMuscleSessions,loadIncrement}=constraints;
 if(!Number.isInteger(targetReps)||targetReps<1||!Number.isInteger(maxMuscleSessions)||maxMuscleSessions<1|| (loadIncrement!==undefined&&(!Number.isFinite(loadIncrement)||loadIncrement<=0)))throw new TypeError('Invalid progression limits');
 validateLocalDate(asOfDate);
 const {records,comparedSessions,reference}=comparableReference(history,constraints);
 const result=(changes,reasons,action,candidateKg=null)=>proposal(changes,reasons,{baseRevision,action,previousKg:reference?.kg??null,candidateKg,objectives:{reps:targetReps},reference,comparedSessions});
 if(!reference)return result([],['No hay exposición completa comparable con variante y carga identificadas.'],'review');
 if(records.length<3)return result([],['Faltan tres sesiones completas comparables para proponer una progresión.'],'review');
 if(asOfDate&&distance(asOfDate,reference.date)>28)return result([],['La última referencia tiene más de 28 días; revisar antes de incrementar.'],'review');
 const kg=reference.kg;
 const equivalent=kg!==null&&records.every(r=>r.sets.length&&r.sets.every(s=>s.completed===true&&s.actual?.kg===kg&&Number.isFinite(s.actual?.reps)&&s.planned?.reps===targetReps&&(s.planned?.kg??null)===(records[0].sets[0].planned?.kg??null)));
 if(!equivalent)return result([],['Las series, cargas u objetivos no permiten una comparación equivalente.'],'review');
 const muscles=records.at(-1).muscles??[];
 const frequency=new Set(history.filter(r=>!r.duplicateUnresolved&&r.sets?.some(s=>s.completed===true)&&(!asOfDate||r.date<asOfDate)&&distance(asOfDate??reference.date,r.date)>=0&&distance(asOfDate??reference.date,r.date)<7&&(r.exerciseId===exerciseId||(r.muscles??[]).some(m=>muscles.includes(m)))).map(r=>r.date)).size;
 let candidate=kg,action='maintain',reason='Mantener carga y revisar objetivos.';
 if(frequency>maxMuscleSessions){candidate=Math.floor(kg*90)/100;action='deload';reason='Descarga orientativa del 10 % por frecuencia muscular superior al límite.';}
 else if(records.every(r=>r.sets.every(s=>s.actual.reps<targetReps*.8))){candidate=Math.floor(kg*95)/100;action='review';reason='Regresión orientativa del 5 % por repeticiones inferiores al objetivo.';}
 else if(kg>0&&records.every(r=>r.sets.every(s=>s.actual.reps>=targetReps))){
  const maximum=Math.floor(kg*105)/100;
  if(loadIncrement!==undefined){const steps=Math.floor((maximum-kg+1e-9)/loadIncrement);candidate=steps>0?Math.round((kg+steps*loadIncrement)*1000000)/1000000:kg;}
  else candidate=maximum;
  if(candidate>kg){action='progress';reason='Progresión orientativa máxima del 5 % con tres objetivos completados.';}
  else reason='Mantener la referencia: el incremento disponible del material supera el límite.';
 }
 return result([{type:'progression',exerciseId,planned:{kg:candidate,reps:targetReps}}],[reason,RULE_LIMITS.notice],action,candidate);
}
