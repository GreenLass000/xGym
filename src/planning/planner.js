import {eligibleExercises} from './candidates.js';
import {rankWeeks,sourceMetadata} from './ranking.js';
import {suggestProgression} from './progression.js';
import {createDurationEstimator} from './duration.js';
import {validateLocalDate} from '../domain/dates.js';
import {canRecommend} from '../exercises/videos.js';
import {envelope,stableJSON} from '../data/migration.js';
export const RULE_LIMITS={version:3,minutesPerMovement:10,maxMovements:5,minRecoveryDays:2,maxMuscleSessions:4,maxBlockWeeks:12,notice:'Reglas locales orientativas y revisables; sin validación clínica. Sueño y sensaciones no modifican el plan.'};
export function addDays(date,offset){validateLocalDate(date);const d=new Date(`${date}T12:00:00Z`);d.setUTCDate(d.getUTCDate()+offset);return validateLocalDate(d.toISOString().slice(0,10));}
export const distance=(a,b)=>Math.round((Date.parse(`${a}T12:00:00Z`)-Date.parse(`${b}T12:00:00Z`))/86400000);
export function validateProfile(profile){
 if(!Number.isInteger(profile.days)||profile.days<1||profile.days>7)throw new TypeError('Disponibilidad: 1–7 días');
 if(typeof profile.minutes!=='number'||!Number.isFinite(profile.minutes)||profile.minutes<=0)throw new TypeError('Duración positiva y finita');
 if(!['home','gym','outdoor'].includes(profile.place))throw new TypeError('Lugar no válido');
 for(const key of ['equipment','restrictions'])if(profile[key]!==undefined&&(!Array.isArray(profile[key])||profile[key].some(x=>typeof x!=='string')))throw new TypeError(`Invalid ${key}`);
 return profile;
}
export function proposal(changes,reasons,{ownerId='local:proposal',baseRevision=0,id, ...extra}={}){
 // Identity is deterministic for pure previews; the persistence service assigns
 // an opaque unique ID when the user asks to retain a proposal.
 const text=stableJSON({changes,reasons,baseRevision});let hash=2166136261;for(const c of text){hash=Math.imul(hash^c.charCodeAt(0),16777619);}
 return {...envelope(ownerId,id??`preview:${hash>>>0}`),baseRevision,status:'pending',changes,reasons,ruleLimits:structuredClone(RULE_LIMITS),...extra};
}
export function emptyDay(date){return {date,title:'Recuperación',exercises:[],status:'pending',startedAt:null,elapsed:0,note:''};}
export function compatible(ex,profile){
 const restrictions=profile.restrictions??[],equipment=profile.equipment??[];
 const markers=[ex.id,ex.pattern,...(ex.primaryMuscles??[]),...(ex.secondaryMuscles??[])];
 return !restrictions.some(r=>markers.includes(r))&&(ex.equipment??[]).every(item=>item==='bodyweight'||equipment.includes(item));
}
export function plannedExercise(ex,goal='strength'){
 const targetReps=goal==='fitness'?12:goal==='muscle'?10:8;
 return {statsEvidence:{...(ex.canonical===true?{canonicalId:ex.id}:{}),equipment:[...ex.equipment],primaryMuscles:[...ex.primaryMuscles],secondaryMuscles:[...ex.secondaryMuscles]},id:ex.id,name:ex.name,group:ex.pattern||'Fuerza',equipment:ex.equipment.length?ex.equipment.join(', '):'bodyweight',zones:[],muscles:[...ex.primaryMuscles,...ex.secondaryMuscles],tags:ex.tags??[],description:ex.description??'',video:{id:ex.videos[0]?.id??`video:${ex.id}`,url:null},targetReps,rest:goal==='fitness'?60:90,effort:null,pain:null,blocked:false,sets:Array.from({length:goal==='fitness'?2:3},()=>({reps:null,kg:null,done:false}))};
}
export function sessionMuscles(session){return session.muscles??[...new Set((session.exercises??session.legacyDay?.exercises??[]).flatMap(e=>e.muscles?.length?e.muscles:['unknown']))];}
export function fits(date,muscles,sessions,limits=RULE_LIMITS){
 const active=sessions.filter(s=>!['rest','skipped'].includes(s.status)&&((s.exercises??s.legacyDay?.exercises)?.length!==0));
 if(active.some(s=>s.date===date))return false;
 for(const muscle of muscles){
  const related=active.filter(s=>{const other=sessionMuscles(s);return other.includes(muscle)||other.includes('unknown')||muscle==='unknown';});
  if(related.some(s=>Math.abs(distance(s.date,date))<limits.minRecoveryDays))return false;
  // Every rolling 7-day window containing the proposed session.
  for(let offset=-6;offset<=0;offset++)if(related.filter(s=>{const d=distance(s.date,date);return d>=offset&&d<=offset+6;}).length>=limits.maxMuscleSessions)return false;
 }
 return true;
}
export function proposeWeek(profile,exercises,history,startDate,evidence={}){return proposeBlock(profile,exercises,history,startDate,1,evidence);}
export function proposeBlock(profile,exercises,history,startDate,weeks=1,evidence={}){
 validateProfile(profile);validateLocalDate(startDate);
 evidence={exposures:[],dailyWork:[],warnings:[],...evidence};
 if(!Number.isInteger(weeks)||weeks<1||weeks>RULE_LIMITS.maxBlockWeeks)throw new TypeError('Bloque: 1–12 semanas');
 const estimateDuration=createDurationEstimator(evidence,startDate,RULE_LIMITS.minutesPerMovement);
 let paths=[{days:[],occupied:[...history],reasons:[],unfilled:0}];
 for(let week=0;week<weeks;week++){
  const start=addDays(startDate,week*7);
  const candidates=Array.from({length:7},(_,i)=>{const date=addDays(start,i);const day={date,...(profile.dayContexts?.[date]??{})};return {date,minutes:day.minutes??profile.minutes,place:day.place??profile.place,...eligibleExercises(exercises,profile,day,{deferDuration:true})};});
  const branches=[];
  for(const path of paths){
   const result=rankWeeks(candidates,evidence,{profile,startDate:start,sessions:path.occupied,estimateDuration});
   for(const option of [result.primary,...result.alternatives]){
    const nextDays=structuredClone(option.days);
    for(const day of nextDays)for(const exercise of day.exercises)if(!day.preserved){
     const source=candidates.find(c=>c.date===day.date)?.eligible.find(e=>e.id===exercise.id);
     const metadata=sourceMetadata(source??{});
     const progression=suggestProgression(evidence,{historyFormat:'exposures',exerciseId:exercise.id,variant:exercise.variant,machine:exercise.machine,equipment:exercise.sourceEquipment??source?.equipment??null,unit:exercise.unit,loadMeaning:exercise.loadMeaning,asOfDate:startDate,targetReps:exercise.targetReps,loadIncrement:source?.loadIncrement??metadata.loadIncrement});
     exercise.progression={action:progression.action,reference:progression.reference,comparedSessions:progression.comparedSessions,reasons:progression.reasons};
     if(progression.candidateKg!==null)for(const set of exercise.sets)set.planned={kg:progression.candidateKg,reps:exercise.targetReps};
    }
    branches.push({days:[...path.days,...nextDays],occupied:[...path.occupied,...nextDays.filter(d=>!d.preserved&&d.exercises.length)],reasons:[...path.reasons,...result.reasons,...option.reasons],unfilled:path.unfilled+result.unfilled});
   }
  }
  // Prefer paths that fill more requested sessions across the whole block.
  // Stable sorting preserves the weekly ranking as the tie-break.
  branches.sort((a,b)=>a.unfilled-b.unfilled);
  const seen=new Set();paths=branches.filter(path=>{const key=path.days.filter(d=>d.exercises.length).map(d=>`${d.date}:${d.exercises.map(e=>`${e.id}|${e.variant??''}`).sort().join(',')}`).join(';');if(seen.has(key))return false;seen.add(key);return true;}).slice(0,3);
 }
 const [primary,...alternatives]=paths;const days=primary.days;
 if(!days.some(d=>d.exercises.length||d.preserved))return proposal([],['No hay ejercicios compatibles con vídeo validado, tiempo o recuperación. Revisa la biblioteca y las restricciones.',...primary.reasons],{alternatives:[],unfilled:primary.unfilled});
 return proposal([{type:'replace-days',days,place:profile.place}],primary.reasons,{alternatives:alternatives.map(({days,reasons,unfilled})=>({days,reasons,unfilled})),unfilled:primary.unfilled});
}
export function proposeReschedule(plan,request,history=[]){
 const {sessionId,fromDate,toDate}=request;validateLocalDate(fromDate);validateLocalDate(toDate);
 if(distance(toDate,fromDate)<0||distance(toDate,fromDate)>366)throw new TypeError('Rango de recolocación: hasta 366 días');
 const session=plan.sessions.find(s=>s.id===sessionId);if(!session)throw new Error('Sesión desconocida');
 if(['completed','in-progress'].includes(session.status))throw new Error('Las sesiones realizadas o en curso conservan su fecha');
 const others=[...plan.sessions,...history].filter(s=>s.id!==sessionId);const dates=[];
 for(let date=fromDate;date<=toDate&&dates.length<3;date=addDays(date,1))if(date!==session.date&&fits(date,sessionMuscles(session).length?sessionMuscles(session):['unknown'],others))dates.push(date);
 if(dates.length)return dates.map(date=>proposal([{type:'move',sessionId,date}],['Recolocación sin superposición y con recuperación; no acumula sesiones perdidas.'],{baseRevision:plan.revision}));
 return ['rest','skipped'].map(status=>proposal([{type:'status',sessionId,status}],['No cabe una recolocación sin sobrecarga. Descansar u omitir no resta puntos.'],{baseRevision:plan.revision}));
}
