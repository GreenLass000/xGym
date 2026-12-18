import {addDays, fits, RULE_LIMITS} from '../../src/planning/planner.js';

/** Complete Monday–Sunday periods; incomplete bounds are rejected. */
export function splitWeeks(start,end) {
 const day = date => Date.parse(`${date}T00:00:00Z`);
 const startMs=day(start), endMs=day(end);
 if (!Number.isFinite(startMs)||!Number.isFinite(endMs)||new Date(startMs).toISOString().slice(0,10)!==start||new Date(endMs).toISOString().slice(0,10)!==end||new Date(startMs).getUTCDay()!==1||new Date(endMs).getUTCDay()!==0||endMs<startMs) throw new RangeError('Expected complete Monday–Sunday weeks');
 const weeks=(endMs-startMs+86400000)/604800000;
 if(weeks<4)return null;
 const reserved=weeks>=16?4:1;
 const testStart=addDays(end,1-reserved*7);
 const validationStart=addDays(testStart,-reserved*7);
 return {train:{start,end:addDays(validationStart,-1)},validation:{start:validationStart,end:addDays(testStart,-1)},test:{start:testStart,end},exploratory:weeks<16};
}

import {createHash} from 'node:crypto';
import {buildExamples,candidateKey} from './dataset.js';
import {fitNetwork,scoreCandidates,NETWORK_CONFIG} from './network.js';
import {evaluateWeek,aggregateMetrics} from './metrics.js';
import {baselineWeek} from './baseline.js';
import {rankWeeks} from '../../src/planning/ranking.js';
import {eligibleExercises} from '../../src/planning/candidates.js';
import {validateInstant} from '../../src/domain/dates.js';
import {exercises} from '../../tests/fixtures/planning.js';

const hash=value=>createHash('sha256').update(JSON.stringify(value)).digest('hex');
const pair=p=>JSON.stringify([p.date,p.exerciseId,p.variant??null]);
const dates=(start,end)=>{const a=[];for(let d=start;d<=end;d=addDays(d,7))a.push(d);return a;};
/** Same variant normalization as candidateKey: non-blank text, otherwise null. */
const variantOf=value=>typeof value==='string'&&value.trim()?value:null;
const isInstant=value=>{try {validateInstant(value);return true;} catch {return false;}};

/** A run whose recommendations break a hard limit is invalid; only method, week and a stable code are reported. */
export class InvalidRunError extends Error {
 constructor(code,method,week){super(`Invalid run ${code} (${method}, ${week})`);this.code=code;this.method=method;this.week=week;}
}
const coded=(code,message)=>Object.assign(new Error(message),{code});

export function syntheticFixture(){
 const ownerId='synthetic-owner',start='2026-01-05',end='2026-04-26';
 const snapshot={ownerId,timeZone:'UTC',profile:{ownerId,days:2,minutes:20,place:'gym',goal:'strength',equipment:['rack'],restrictions:[]},catalogue:exercises(),sessions:[],sets:[],revisions:[],coverage:[]};
 for(let i=0;i<112;i++){
  const date=addDays(start,i);snapshot.coverage.push({date,evaluable:true});
  if(i%7!==0&&i%7!==3)continue;
  const id=`s${i}`,setId=`set${i}`,exerciseId=i%7===0?'squat':'row';
  const recordedAt=`${date}T18:00:00.000Z`;
  snapshot.sessions.push({id,ownerId,revision:1,recordedAt,updatedAt:recordedAt,date,status:'completed',setIds:[setId]});
  snapshot.sets.push({id:setId,ownerId,revision:1,recordedAt,updatedAt:recordedAt,sessionId:id,exerciseId,completed:true,actual:{reps:8,kg:20}});
 }
 return {snapshot,start,end};
}
function rows(example){return example.X.map((x,i)=>({x,y:example.y[i]})).filter(r=>r.y!==null);}
function candidates(snapshot,example,reference=false){
 return Array.from({length:7},(_,i)=>({date:addDays(example.startDate,i)})).map(c=>{
  const context=(snapshot.dayContexts??[]).find(d=>d.date===c.date&&(d.ownerId===undefined||d.ownerId===snapshot.ownerId))??{};
  const eligible=eligibleExercises(snapshot.catalogue,snapshot.profile,{...context,date:c.date},{deferDuration:!reference});
  const keys=new Set(example.keys.filter(k=>k.date===c.date).map(k=>k.exerciseId));
  return {...context,date:c.date,minutes:context.minutes??snapshot.profile.minutes,...eligible,eligible:reference?eligible.eligible:eligible.eligible.filter(e=>keys.has(e.id))};
 });
}
/** The account as it was registered before an instant: one cut (recordedAt) for every method. */
function knownAt(snapshot,cutoffAt){
 const registered=r=>r?.ownerId===snapshot.ownerId&&isInstant(r.recordedAt)&&Date.parse(r.recordedAt)<Date.parse(cutoffAt);
 const known={...snapshot};
 for(const name of ['sessions','sets','revisions'])if(Array.isArray(snapshot[name]))known[name]=snapshot[name].filter(registered);
 if(Array.isArray(snapshot.entities))known.entities=snapshot.entities.filter(e=>!['workoutSessions','workoutSets','sourceRecords'].includes(e?.collection)||registered(e.value));
 return known;
}
function snapshotAt(snapshot,example){
 const known=knownAt(snapshot,example.cutoffAt);
 return {ownerId:snapshot.ownerId,profile:snapshot.profile,catalogue:snapshot.catalogue,dayContexts:snapshot.dayContexts??[],sessions:known.sessions.filter(s=>s.date<example.startDate||['scheduled','in-progress','rest'].includes(s.status)),sets:known.sets,revisions:[]};
}
/** Prediction inputs only: outcomes (y, actuals, coverage) are left out. */
const inputsOf=({X,keys,fixed,prior,excluded,startDate,cutoffAt})=>({X,keys,fixed,prior,excluded,startDate,cutoffAt});
/** Recovery evidence of the week: the same occupancy for the audit and for the references. */
const priorOccupancy=example=>(example.prior.dailyWork??[]).map(d=>({date:d.date,status:'completed',muscles:d.muscles?.length?d.muscles:['unknown'],exercises:[{id:'history'}]}));
/** Everything a weekly prediction needs that does not depend on network scores. */
function prepareWeek(snapshot,example){
 const known=snapshotAt(snapshot,example),inputs=inputsOf(example);
 return {snapshot:known,example:inputs,available:{rules:candidates(known,inputs,false),reference:candidates(known,inputs,true)}};
}
/** Score of a candidate by its normalized (date, exercise, variant) key; a missing score is an error, never 0. */
export function scoreLookup(keys,scores){
 const options=new Map();
 keys.forEach((k,i)=>{const id=JSON.stringify([k.date,k.exerciseId]);if(!options.has(id))options.set(id,[]);options.get(id).push({variant:variantOf(k.variant),score:scores?.[i]});});
 return (exercise,date)=>{
  const found=options.get(JSON.stringify([date,exercise.id]))??[];
  const variant=variantOf(exercise.variant)??(exercise.sources?candidateKey(date,exercise).variant:null);
  const match=found.find(o=>o.variant===variant)??(found.length===1?found[0]:undefined);
  if(!match||!Number.isFinite(match.score))throw coded('MISSING_SCORE','Missing network score');
  return match.score;
 };
}
function predict(week,method,scores,rank=rankWeeks){
 const {snapshot,example}=week, fail=code=>new InvalidRunError(code,method,example.startDate);
 const reference=method==='catalogue-order'||method==='weekday-frequency';
 const available=reference?week.available.reference:week.available.rules, fixed=example.fixed.map(f=>({...f,blocked:true,exercises:[]}));
 let days;
 if(reference){
  const pastSessions=snapshot.sessions.filter(s=>s.date<example.startDate);
  const pastIds=new Set(pastSessions.map(s=>s.id));
  const proposal=baselineWeek({...snapshot,sessions:pastSessions,sets:snapshot.sets.filter(s=>pastIds.has(s.sessionId)),startDate:example.startDate,cutoffAt:example.cutoffAt,occupancy:priorOccupancy(example),exposures:example.prior.exposures},method);
  days=proposal.changes[0]?.days??[];
 }else{
  try {days=rank(available,example.prior,{profile:snapshot.profile,startDate:example.startDate,sessions:fixed,...(scores?{scoreCandidate:scoreLookup(example.keys,scores)}:{})}).primary.days;}
  catch(error){if(error?.code==='MISSING_SCORE')throw fail('MISSING_SCORE');throw error;}
 }
 const fixedDates=new Set(example.fixed.map(f=>f.date));
 const predictions=[];
 const occupied=priorOccupancy(example);
 for(const day of days){
  if(fixedDates.has(day.date))continue;
  const row=available.find(a=>a.date===day.date);
  const count=(day.exercises??[]).length;
  const minutes=reference?count*RULE_LIMITS.minutesPerMovement:day.plannedMinutes;
  if(count&&(count>RULE_LIMITS.maxMovements||!Number.isFinite(minutes)||minutes<0||minutes>(row?.minutes??snapshot.profile.minutes)))throw fail('CAPACITY_EXCEEDED');
  const allowed=new Map((row?.eligible??[]).map(e=>[e.id,e]));
  const muscles=[...new Set((day.exercises??[]).flatMap(e=>e.muscles??[]))];
  if(day.exercises?.length&&!fits(day.date,muscles.length?muscles:['unknown'],occupied))throw fail('RECOVERY_LIMIT');
  if(day.exercises?.length)occupied.push({...day,muscles});
  for(const exercise of day.exercises??[]){
   if(!allowed.has(exercise.id))throw fail('INELIGIBLE_RECOMMENDATION');
   let key;
   if(reference)key=candidateKey(day.date,allowed.get(exercise.id));
   else{
    const matching=example.keys.filter(k=>k.date===day.date&&k.exerciseId===exercise.id);
    key=matching.find(k=>variantOf(k.variant)===variantOf(exercise.variant))??(matching.length===1?matching[0]:undefined);
   }
   if(!key)throw fail('MISSING_CANDIDATE');
   predictions.push(key);
  }
 }
 return predictions;
}
function measures(example,predictions,eligibleKeys=example.keys){
 const coverage=example.coverage.map(c=>({...c,unavailableExerciseIds:example.actuals.filter(a=>a.date===c.date&&!eligibleKeys.some(k=>k.date===a.date&&k.exerciseId===a.exerciseId)).map(a=>a.exerciseId)}));
 return evaluateWeek(predictions,example.actuals,coverage,example.fixed);
}
function dayReport(example,predictions){
 const show=p=>`${p.exerciseId}${p.variant?` (${p.variant})`:''}`;
 return example.coverage.map(c=>{
  const p=predictions.filter(x=>x.date===c.date),a=example.actuals.filter(x=>x.date===c.date),keys=new Set(a.map(pair)),pkeys=new Set(p.map(pair));
  return {date:c.date,predicted:p.map(show),actual:a.map(show),matches:p.filter(x=>keys.has(pair(x))).map(show),omissions:a.filter(x=>!pkeys.has(pair(x))).map(show),reasons:[...(c.reason?[c.reason]:[]),...(example.fixed.some(f=>f.date===c.date)?['FIXED']:[])]};
 });
}
function methodResult(name,examples,predictions,knownIds,eligibleKeys){
 const weeks=examples.map((e,i)=>({start:e.startDate,cutoffAt:e.cutoffAt,fingerprint:hash({X:e.X,keys:e.keys,fixed:e.fixed}),metrics:measures(e,predictions[i],eligibleKeys[i])}));
 const subset=known=>aggregateMetrics(examples.map((e,i)=>measures({...e,actuals:e.actuals.filter(a=>knownIds.has(a.exerciseId)===known)},predictions[i].filter(p=>knownIds.has(p.exerciseId)===known),eligibleKeys[i])));
 return {name,metrics:aggregateMetrics(weeks.map(w=>w.metrics)),known:subset(true),novel:subset(false),weeks,days:examples.flatMap((e,i)=>dayReport(e,predictions[i]))};
}
const delta=(a,b)=>a==null||b==null?null:(a-b)*100;
function compare(method,reference){
 let won=0,tied=0,lost=0;
 method.weeks.forEach((w,i)=>{const a=w.metrics.f1.value,b=reference.weeks[i].metrics.f1.value;if(a===null||b===null)return;if(a>b)won++;else if(a<b)lost++;else tied++;});
 return {method:method.name,reference:reference.name,hitRateDeltaPP:delta(method.metrics.hitRate.value,reference.metrics.hitRate.value),coverageDeltaPP:delta(method.metrics.coverage.value,reference.metrics.coverage.value),f1DeltaPP:delta(method.metrics.f1.value,reference.metrics.f1.value),won,tied,lost};
}
/**
 * §8.2.6: whether the network really changed the proposal of rules. Days are
 * compared as sets of normalized candidate keys; a different order of the same
 * set is only recorded as networkReordered.
 */
export function proposalChange(network,rules){
 const key=k=>JSON.stringify([k.exerciseId,variantOf(k.variant)]);
 const byDate=weeks=>{const days=new Map();for(const k of weeks.flat()){if(!days.has(k.date))days.set(k.date,[]);days.get(k.date).push(key(k));}return days;};
 const a=byDate(network),b=byDate(rules),dates=[...new Set([...a.keys(),...b.keys()])];
 const same=(x,y)=>JSON.stringify(x)===JSON.stringify(y);
 const networkChanged=dates.some(d=>!same([...new Set(a.get(d)??[])].sort(),[...new Set(b.get(d)??[])].sort()));
 return {networkChanged,networkReordered:!networkChanged&&dates.some(d=>!same(a.get(d)??[],b.get(d)??[]))};
}
export const VERDICTS=Object.freeze({none:'Sin mejora demostrada',unstable:'Sin mejora demostrada: la ventaja de la red depende de una sola semana (mejora inestable)',observed:'Mejora observada frente a la mejor referencia; solo justifica estudiar el modelo, nunca activarlo'});
/**
 * §7.4 decision: the network must beat the best of the other three methods in
 * global F1 with no violations (violations invalidate the run before this point).
 * The advantage is unstable when removing any single week erases it.
 */
export function decide(methods,violations=0){
 const network=methods.find(m=>m.name==='network'), references=methods.filter(m=>m!==network);
 const f1=(method,skip)=>aggregateMetrics(method.weeks.filter((_,i)=>i!==skip).map(w=>w.metrics)).f1.value;
 const best=skip=>references.map(m=>({name:m.name,f1:f1(m,skip)})).reduce((a,b)=>(b.f1??0)>(a.f1??0)?b:a);
 const overall=best(-1), networkF1=f1(network,-1);
 const improves=violations===0&&networkF1!=null&&networkF1>(overall.f1??0);
 const unstable=improves&&network.weeks.some((_,i)=>{const n=f1(network,i);return n==null||n<=(best(i).f1??0);});
 return {bestReference:overall.name,f1DeltaPP:delta(networkF1,overall.f1),unstable,violations,verdict:!improves?VERDICTS.none:unstable?VERDICTS.unstable:VERDICTS.observed};
}
export function methodLimitations(origin){
 return [
  'Las referencias catalogue-order y weekday-frequency proponen un número fijo de movimientos por día de sesión (minutos disponibles / 10, redondeado hacia abajo, con un tope de 5); cuando la persona hace menos, su acierto tiene un techo estructural. rules y network no están obligados a llenar el día.',
  `En rules y network la cobertura de patrones del catálogo va por delante de la puntuación (§8.2.3 y §8.2.6): ni una red perfecta puede reproducir exactamente un hábito que deje patrones sin cubrir${origin==='synthetic'?' (techo medido en el caso sintético: F1 80 %)':''}.`,
  'Las referencias usan la regla fija de 10 minutos por movimiento en lugar de la duración personalizada y se evalúan sobre candidatos sin el filtro de duración; rules y network usan la duración personalizada y ese filtro, por lo que el universo de candidatos puede diferir.',
 ];
}
export const PRIVATE_LIMITATION='Resultado exploratorio: la copia privada aporta el perfil y el catálogo actuales; no hay reconstrucción histórica del perfil ni del catálogo tal como eran en cada corte.';
/** Effective network configuration and a summary of its training curve. */
function networkTrace(model){
 const curve=model.lossCurve, chosen=curve.find(entry=>entry.epoch===model.bestEpoch);
 return {version:model.version,seed:model.seed,config:model.config,bestEpoch:model.bestEpoch,epochsRun:curve.length,initialLoss:curve[0]?.loss??null,finalLoss:curve.at(-1)?.loss??null,selectedValidationF1:chosen?.validationF1??null,selectedValidationLoss:chosen?.validationLoss??null};
}
/**
 * epochs is optional: when omitted, the network's own NETWORK_CONFIG applies.
 * Training and validation examples use only records registered before the
 * local midnight that opens the reserved test. deps replaces fit, score and
 * rank (defaults: fitNetwork, scoreCandidates, rankWeeks) for audits.
 */
export function runExperiment({snapshot,start,end,origin='private',seed=42,epochs,exploratory=false,deps={}}){
 const {fit=fitNetwork,score=scoreCandidates,rank=rankWeeks}=deps;
 const periods=splitWeeks(start,end);
 const extraLimitations=origin==='private'?[PRIVATE_LIMITATION]:[];
 const base={origin,status:'insufficient-data',exploratory:true,periods:periods??{},seed,ruleVersion:String(RULE_LIMITS.version),examples:{train:0,validation:0,test:0},methods:[],comparisons:[],limitations:['Datos insuficientes para la comparación.',...extraLimitations],reproducibility:{seed,epochs:epochs??null,timeZone:snapshot.timeZone,engine:process.version,dataFingerprint:hash(snapshot)}};
 if(!periods)return base;
 base.periods={train:periods.train,validation:periods.validation,test:periods.test};base.exploratory=periods.exploratory||exploratory||origin!=='synthetic';
 const examples=dates(periods.test.start,periods.test.end).map(d=>buildExamples(snapshot,d));
 const known=knownAt(snapshot,examples[0].cutoffAt);
 const byPeriod=Object.fromEntries(['train','validation'].map(p=>[p,dates(periods[p].start,periods[p].end).map(d=>buildExamples(known,d))]));
 const train=byPeriod.train.flatMap(rows),validation=byPeriod.validation.flatMap(rows),test=examples.flatMap(rows);
 base.examples={train:train.length,validation:validation.length,test:test.length};
 const testPositive=examples.some(e=>{const fixedDates=new Set(e.fixed.map(f=>f.date));return e.y.some((y,i)=>y===1&&!fixedDates.has(e.keys[i].date));});
 if(train.filter(r=>r.y===1).length<10||train.filter(r=>r.y===0).length<10||!validation.some(r=>r.y===1)||!testPositive)return base;
 const validationX=byPeriod.validation.flatMap(e=>e.X), validationY=byPeriod.validation.flatMap(e=>e.y);
 const validationWeeks=byPeriod.validation.map(e=>({example:e,week:prepareWeek(known,e),length:e.X.length}));
 const validationF1=scores=>{
  let offset=0;
  const metrics=validationWeeks.map(({example,week,length})=>{const s=scores.slice(offset,offset+length);offset+=length;return measures(example,predict(week,'network',s,rank));});
  return aggregateMetrics(metrics).f1.value??0;
 };
 const model=fit(train.map(r=>r.x),train.map(r=>r.y),{seed,...(epochs===undefined?{}:{epochs}),validation:{X:validationX,y:validationY,score:validationF1}});
 const combined=[...train,...validation];
 const frozen=fit(combined.map(r=>r.x),combined.map(r=>r.y),{seed,epochs:model.bestEpoch});
 const names=['catalogue-order','weekday-frequency','rules','network'];
 const weeks=examples.map(e=>prepareWeek(snapshot,e));
 const predictions=names.map(name=>weeks.map(w=>predict(w,name,name==='network'?score(frozen,w.example.X):null,rank)));
 const knownIds=new Set([...byPeriod.train,...byPeriod.validation].flatMap(e=>e.actuals.filter(a=>e.coverage.some(c=>c.date===a.date&&c.evaluable)).map(a=>a.exerciseId)));
 const referenceKeys=weeks.map(w=>w.available.reference.flatMap(row=>row.eligible.map(candidate=>candidateKey(row.date,candidate))));
 const methods=names.map((name,i)=>methodResult(name,examples,predictions[i],knownIds,i<2?referenceKeys:examples.map(e=>e.keys)));
 return {...base,status:'ok',methods,comparisons:methods.slice(0,3).map(reference=>compare(methods[3],reference)),decision:decide(methods),limitations:['Simulación experimental; no demuestra validez clínica ni autoriza activar el modelo.',...(origin==='synthetic'?['Todos los datos y métricas son sintéticos.']:[]),...extraLimitations,...methodLimitations(origin)],reproducibility:{...base.reproducibility,bestEpoch:model.bestEpoch,network:networkTrace(model),retrainEpochs:frozen.config.epochs,trainingCutoffAt:examples[0].cutoffAt,exclusionPolicy:'Cobertura explícita, compromisos fijados y datos posteriores al corte excluidos; entrenamiento y validación solo con registros anteriores al corte de la prueba (recordedAt)',...proposalChange(predictions[3],predictions[2])}};
}
export function runSynthetic(options={}){return runExperiment({...syntheticFixture(),origin:'synthetic',...options});}

import {renderReport} from './report.js';
import {realpath, mkdir, writeFile, readFile, stat, lstat} from 'node:fs/promises';
import {resolve,dirname,join,relative,isAbsolute,sep} from 'node:path';
import {fileURLToPath} from 'node:url';
const repository=resolve(dirname(fileURLToPath(import.meta.url)),'../..');
/** Errors whose text is safe to show: only field names and counts, never snapshot values. */
class UsageError extends Error {}
const ancestors=path=>{const list=[];for(let current=resolve(path);;){list.push(current);const up=dirname(current);if(up===current)return list;current=up;}};
/** True when the path or any ancestor is the repository directory (by identity, also through links). */
export async function insideRepository(path){
 const repo=await stat(repository,{bigint:true}),realRepo=await realpath(repository);
 let existing=resolve(path);
 while(true){try {await stat(existing);break;} catch {const up=dirname(existing);if(up===existing)return false;existing=up;}}
 const real=await realpath(existing);
 for(const directory of [...ancestors(existing),...ancestors(real)]){
  let id;try {id=await stat(directory,{bigint:true});} catch {continue;}
  if(repo.ino!==0n&&id.dev===repo.dev&&id.ino===repo.ino)return true;
 }
 const rel=relative(realRepo,real);
 return !rel||(!isAbsolute(rel)&&rel!=='..'&&!rel.startsWith(`..${sep}`));
}
/** Private paths: local, outside the repository, without links; --out must be new under an existing folder. */
export async function privatePath(path,{exists}){
 if(typeof path!=='string'||/^[\\/]{2}/.test(path)||/^[\\/]{2}/.test(resolve(path)))throw new UsageError('No se admiten rutas UNC ni de red (prefijo \\\\ o //)');
 const target=resolve(path),parent=dirname(target);
 if(exists){try {if(!(await stat(target)).isFile())throw 0;} catch {throw new UsageError('No se encuentra el archivo de --input o --config');}}
 else{
  try {if(!(await stat(parent)).isDirectory())throw 0;} catch {throw new UsageError('La carpeta padre de --out no existe');}
  let taken=true;try {await lstat(target);} catch {taken=false;}
  if(taken)throw new UsageError('--out ya existe; indique una carpeta nueva');
 }
 for(const directory of ancestors(exists?target:parent))if((await lstat(directory)).isSymbolicLink())throw new UsageError('No se permiten enlaces en las rutas del experimento');
 if(await insideRepository(target))throw new UsageError('Las rutas --input, --config y --out deben estar fuera del repositorio');
 return target;
}
const CONFIG_KEYS=['start','end','seed','epochs'];
function parseJson(bytes,flag){
 try {return JSON.parse(bytes.toString('utf8').replace(/^﻿/,''));} catch {throw new UsageError(`${flag} no contiene JSON válido`);}
}
export function validateConfig(config){
 if(!config||typeof config!=='object'||Array.isArray(config))throw new UsageError('La configuración debe ser un objeto JSON');
 const unknown=Object.keys(config).filter(key=>!CONFIG_KEYS.includes(key)).length;
 if(unknown)throw new UsageError(`La configuración contiene ${unknown} clave(s) desconocida(s); solo se admiten ${CONFIG_KEYS.join(', ')}`);
 for(const key of ['start','end','seed'])if(config[key]===undefined)throw new UsageError(`Falta la clave de configuración: ${key}`);
 if(typeof config.start!=='string'||typeof config.end!=='string')throw new UsageError('start y end deben ser fechas AAAA-MM-DD');
 try {splitWeeks(config.start,config.end);} catch {throw new UsageError('start debe ser lunes y end domingo, en semanas completas');}
 if(!Number.isSafeInteger(config.seed))throw new UsageError('seed debe ser un entero');
 if(config.epochs!==undefined&&(!Number.isInteger(config.epochs)||config.epochs<1||config.epochs>NETWORK_CONFIG.maxEpochs))throw new UsageError(`epochs debe ser un entero entre 1 y ${NETWORK_CONFIG.maxEpochs}`);
 return {start:config.start,end:config.end,seed:config.seed,...(config.epochs===undefined?{}:{epochs:config.epochs})};
}
const SNAPSHOT_KEYS=['ownerId','timeZone','profile','catalogue','sessions','sets','revisions','coverage','dayContexts','mappings','bodyIssues','entities'];
const OWNED_ROWS=['sessions','sets','revisions','bodyIssues'], OPTIONAL_OWNER_ROWS=['coverage','dayContexts','mappings','catalogue'];
/** Closed shape, single account, registration instants, timezone, catalogue and coverage checks before training. */
export function validateSnapshot(snapshot,{start,end}){
 if(!snapshot||typeof snapshot!=='object'||Array.isArray(snapshot))throw new UsageError('El snapshot debe ser un objeto JSON');
 const undeclared=Object.keys(snapshot).filter(key=>!SNAPSHOT_KEYS.includes(key));
 if(undeclared.length)throw new UsageError(`El snapshot contiene ${undeclared.length} clave(s) no declarada(s) en el primer nivel; solo se admiten ${SNAPSHOT_KEYS.join(', ')}`);
 if(typeof snapshot.ownerId!=='string'||!snapshot.ownerId.trim())throw new UsageError('Falta ownerId en el snapshot');
 if(typeof snapshot.timeZone!=='string'||!snapshot.timeZone.trim())throw new UsageError('Falta una zona horaria explícita (timeZone)');
 try {new Intl.DateTimeFormat('en',{timeZone:snapshot.timeZone});} catch {throw new UsageError('timeZone no es una zona horaria válida');}
 if(!snapshot.profile||typeof snapshot.profile!=='object'||Array.isArray(snapshot.profile))throw new UsageError('Falta profile en el snapshot');
 if(snapshot.profile.ownerId!==undefined&&snapshot.profile.ownerId!==snapshot.ownerId)throw new UsageError('profile pertenece a otra cuenta');
 if(!Array.isArray(snapshot.catalogue)||!snapshot.catalogue.length)throw new UsageError('catalogue debe ser una lista no vacía');
 if(!Array.isArray(snapshot.coverage)||!snapshot.coverage.length)throw new UsageError('Falta coverage explícita en el snapshot');
 for(const name of ['sessions','sets'])if(!Array.isArray(snapshot[name]))throw new UsageError(`${name} debe ser una lista`);
 const foreign=(name,rows,owned)=>{const count=rows.filter(row=>!row||typeof row!=='object'||!owned(row)).length;if(count)throw new UsageError(`${name} contiene ${count} filas sin la cuenta del snapshot; solo se admite una cuenta`);};
 for(const name of [...OWNED_ROWS,...OPTIONAL_OWNER_ROWS,'entities']){
  if(snapshot[name]===undefined)continue;
  if(!Array.isArray(snapshot[name]))throw new UsageError(`${name} debe ser una lista`);
  if(name==='entities')foreign(name,snapshot[name],e=>(e.ownerId===undefined||e.ownerId===snapshot.ownerId)&&e.value?.ownerId===snapshot.ownerId);
  else foreign(name,snapshot[name],row=>row.ownerId===snapshot.ownerId||(OPTIONAL_OWNER_ROWS.includes(name)&&row.ownerId===undefined));
 }
 // Rows that the temporal cut would silently drop are rejected up front.
 const unregistered=rows=>(rows??[]).filter(row=>!isInstant(row?.recordedAt)).length;
 const missing={sessions:unregistered(snapshot.sessions),sets:unregistered(snapshot.sets),revisions:unregistered(snapshot.revisions),entities:unregistered((snapshot.entities??[]).filter(e=>['workoutSessions','workoutSets','sourceRecords'].includes(e?.collection)).map(e=>e.value))};
 if(Object.values(missing).some(Boolean))throw new UsageError(`Filas sin recordedAt válido · ${Object.entries(missing).map(([name,count])=>`${name}: ${count}`).join(', ')}. Sin instante de registro no se puede garantizar el corte temporal`);
 const byDate=new Map();
 for(const row of snapshot.coverage)if(typeof row.date==='string'&&row.date>=start&&row.date<=end)byDate.set(row.date,[...(byDate.get(row.date)??[]),row]);
 const evaluable=new Set([...byDate].filter(([,list])=>list.length===1&&list[0].evaluable===true).map(([date])=>date));
 const periods=splitWeeks(start,end),days=(from,to)=>(Date.parse(`${to}T00:00:00Z`)-Date.parse(`${from}T00:00:00Z`))/86400000+1;
 return {catalogue:snapshot.catalogue.length,sessions:snapshot.sessions.length,sets:snapshot.sets.length,revisions:snapshot.revisions?.length??0,coverage:{evaluableDays:evaluable.size,periodDays:days(start,end),declaredDays:byDate.size,duplicatedDays:[...byDate.values()].filter(list=>list.length>1).length,testEvaluableDays:periods?[...evaluable].filter(d=>d>=periods.test.start).length:0,testReservedDays:periods?days(periods.test.start,periods.test.end):0}};
}
/** Repository-relative files of the experiment and everything it imports, in discovery order. */
export async function codeSources(){
 const seen=[];
 const visit=async file=>{
  if(seen.includes(file))return;seen.push(file);
  const text=await readFile(join(repository,file),'utf8');
  for(const match of text.matchAll(/(?:import|export)\s[^'"`;]*?from\s*['"](\.{1,2}\/[^'"]+)['"]|import\s*['"](\.{1,2}\/[^'"]+)['"]/g))await visit(relative(repository,resolve(repository,dirname(file),match[1]??match[2])).split(sep).join('/'));
 };
 await visit('experiments/planning/run.mjs');
 return seen;
}
function parseArgs(args){
 const options={};
 for(let i=0;i<args.length;i+=2){
  const key=args[i],value=args[i+1];
  if(!['--fixture','--seed','--out','--input','--config'].includes(key)||!value||options[key]!==undefined)throw new UsageError('Argumentos inválidos');
  options[key]=value;
 }
 if(!options['--out'])throw new UsageError('Falta --out');
 if(options['--fixture']!==undefined&&options['--input']!==undefined)throw new UsageError('--fixture y --input son excluyentes');
 if(options['--fixture']!==undefined){
  if(options['--fixture']!=='synthetic')throw new UsageError('Solo existe el caso sintético «synthetic»');
  if(options['--config']!==undefined)throw new UsageError('--config solo se usa con --input');
 }else{
  if(options['--input']===undefined)throw new UsageError('Indique --fixture synthetic o --input con --config');
  if(options['--config']===undefined)throw new UsageError('--input requiere --config');
  if(options['--seed']!==undefined)throw new UsageError('Con --input la semilla se fija en --config');
 }
 return options;
}
const fingerprint=bytes=>createHash('sha256').update(bytes).digest('hex');
async function cli(args){
 const options=parseArgs(args), log=line=>process.stdout.write(`${line}\n`);
 const output=await privatePath(options['--out'],{exists:false});
 let result,provenance={};
 if(options['--fixture']){
  const seed=options['--seed']===undefined?42:Number(options['--seed']);
  if(!Number.isSafeInteger(seed))throw new UsageError('Semilla inválida');
  log('Simulación con datos sintéticos');
  result=runSynthetic({seed});
 }else{
  const input=await privatePath(options['--input'],{exists:true}), configPath=await privatePath(options['--config'],{exists:true});
  const configBytes=await readFile(configPath,{flag:'r'});
  const config=validateConfig(parseJson(configBytes,'--config'));
  const sourceBytes=await readFile(input,{flag:'r'}), sourceFingerprint=fingerprint(sourceBytes);
  const snapshot=parseJson(sourceBytes,'--input');
  const summary=validateSnapshot(snapshot,config), c=summary.coverage;
  log('Experimento con datos privados (exploratorio)');
  log(`Recuentos · catálogo: ${summary.catalogue}, sesiones: ${summary.sessions}, series: ${summary.sets}, revisiones: ${summary.revisions}`);
  log(`Cobertura · periodo completo: ${c.evaluableDays} de ${c.periodDays} días evaluables (declarados: ${c.declaredDays}, duplicados: ${c.duplicatedDays}); prueba reservada: ${c.testEvaluableDays} de ${c.testReservedDays} días evaluables`);
  result=runExperiment({snapshot,start:config.start,end:config.end,seed:config.seed,epochs:config.epochs,origin:'private',exploratory:true});
  if(fingerprint(await readFile(input,{flag:'r'}))!==sourceFingerprint)throw new UsageError('La fuente cambió durante la ejecución; resultado descartado');
  provenance={sourceFingerprint,configFingerprint:fingerprint(configBytes),config};
 }
 if(result.status!=='ok')log(`Datos insuficientes · ejemplos de entrenamiento: ${result.examples.train}, validación: ${result.examples.validation}, prueba: ${result.examples.test}`);
 else log(`Veredicto: ${result.decision.verdict}`);
 const sources=await codeSources(),codeHash=createHash('sha256');
 for(const source of sources)codeHash.update(await readFile(join(repository,source)));
 result.reproducibility={...result.reproducibility,...provenance,codeSources:sources,codeFingerprint:codeHash.digest('hex')};
 const report=renderReport(result),projected=JSON.parse(report.json);
 projected.reproducibility=result.reproducibility;
 await mkdir(output,{mode:0o700});
 await writeFile(join(output,'informe.html'),report.html,{mode:0o600,flag:'wx'});
 await writeFile(join(output,'resultados.json'),JSON.stringify(projected,null,2),{mode:0o600,flag:'wx'});
 log(`Estado: ${result.status}. Informe privado escrito.`);
}
if(process.argv[1]&&resolve(process.argv[1])===fileURLToPath(import.meta.url)){
 cli(process.argv.slice(2)).catch(error=>{
  const message=error instanceof UsageError?`No se pudo ejecutar el experimento: ${error.message}`:error instanceof InvalidRunError?`Ejecución invalidada · método: ${error.method}, semana: ${error.week}, código: ${error.code}`:'No se pudo ejecutar el experimento; revise los argumentos y la ruta privada.';
  process.stderr.write(`${message}\n`);process.exitCode=1;
 });
}
