import {proposal,distance,RULE_LIMITS} from './planner.js';
/** Objective, explicit suggestion. Consumers must obtain approval before any
 * prescription changes. History is already joined by exact ID/explicit alias. */
export function suggestProgression(history,constraints={}){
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
