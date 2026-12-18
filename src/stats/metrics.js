import {buildReport as serializeMetricsReport} from './reports.js';
import {validateLocalDate} from '../domain/dates.js';
import {validateRecord} from '../domain/model.js';
// Canonical sets are joined exclusively through the current session's setIds.
const latest=rows=>{const result=new Map();for(const r of rows){const old=result.get(r.id);if(!old||(r.revision??0)>(old.revision??0))result.set(r.id,r);}return [...result.values()].filter(r=>!r.deletedAt);};
const validNumber=n=>typeof n==='number'&&Number.isFinite(n)&&n>=0;
const stringList=value=>Array.isArray(value)&&value.every(v=>typeof v==='string'&&v.trim())?value:null;
function readEvidence(snapshot){const e=snapshot?.statsEvidence;if(!e||typeof e!=='object'||Array.isArray(e))return null;if(!stringList(e.equipment)||!stringList(e.primaryMuscles)||!stringList(e.secondaryMuscles))return null;if(e.canonicalId!==undefined&&(typeof e.canonicalId!=='string'||e.canonicalId!==snapshot.id))return null;return e;}
export function exerciseHistory(sessions,{sets=[],catalogue=[],mappings=[],sources=[]}={}){
 const byId=new Map(latest(sets).map(set=>[set.id,set]));
 const sourceById=new Map(sources.map(source=>[source.id,source]));
 const catalogueById=new Map(catalogue.map(exercise=>[exercise.id,exercise]));
 const seen=new Set(),groups=new Map();
 const text=value=>typeof value==='string'&&value.trim()?value:null;
 const canonicalId=(id,session)=>{
  if(session.origin==='local'&&(session.planRevision??0)>0)return id;
  if(catalogueById.get(id)?.canonical||mappings.some(mapping=>mapping.exerciseId===id))return id;
  const targets=[...new Set(mappings.filter(mapping=>!mapping.deletedAt&&Array.isArray(mapping.legacyIds)&&mapping.legacyIds.includes(id)).map(mapping=>mapping.exerciseId))];
  return targets.length===1?targets[0]:id;
 };
 for(const session of latest(sessions).sort((a,b)=>b.date.localeCompare(a.date))){
  if(session.displayPlaceholder||['scheduled','rest','skipped'].includes(session.status))continue;
  const snapshots=session.legacyDay?.exercises??[];
  const source=sourceById.get(session.sourceRecordId);
  const linkedSource=session.origin==='harbiz'&&source?.sessionId===session.id&&source.sourceSessionRevision===session.revision;
  for(const id of session.setIds??[]){
   const set=byId.get(id);
   if(!set||seen.has(id)||set.sessionId!==session.id||(session.ownerId&&set.ownerId&&session.ownerId!==set.ownerId))continue;
   if(!(set.completed??(set.actual?.reps!=null||set.actual?.kg!=null)))continue;
   seen.add(id);
   const raw=set.exerciseId;
   const matches=snapshots.filter(exercise=>exercise?.id===raw);
   const candidate=set.exerciseIndex===undefined?(matches.length===1?matches[0]:null):snapshots[set.exerciseIndex];
   const snapshot=candidate?.id===raw?candidate:null;
   let canonical=canonicalId(text(set.canonicalExerciseId)??raw,session);
   const sourceId=linkedSource&&snapshot?text(source.exerciseIds?.[set.exerciseIndex]):null;
   if(raw.startsWith('harbiz-unresolved:')&&canonical===raw&&sourceId){
    const resolved=canonicalId(sourceId,session);
    if(resolved!==sourceId||catalogueById.get(sourceId)?.canonical||mappings.some(mapping=>!mapping.deletedAt&&mapping.exerciseId===sourceId))canonical=resolved;
   }
   const identity=raw.startsWith('harbiz-unresolved:')&&canonical===raw&&sourceId
    ?`harbiz-source:${JSON.stringify([source.sourceSystem,sourceId])}`:canonical;
   const exercise=catalogueById.get(canonical);
   const group=groups.get(identity)??{id:identity,name:text(exercise?.name)??text(snapshot?.name)??canonical,names:[],setIds:[],sessions:[]};
   const historicalName=text(snapshot?.name);
   if(historicalName&&!group.names.includes(historicalName))group.names.push(historicalName);
   group.setIds.push(id);
   let entry=group.sessions.at(-1);
   if(entry?.id!==session.id){
    entry={id:session.id,date:session.date,origin:session.origin,sets:[]};
    group.sessions.push(entry);
   }
   entry.sets.push({
    reps:validNumber(set.actual?.reps)?set.actual.reps:null,
    kg:validNumber(set.actual?.kg)?set.actual.kg:null,
    variant:text(set.variant)??text(set.variantId)??text(snapshot?.variant)??text(snapshot?.variantId),
    machine:text(set.machine)??text(snapshot?.machine),
   });
   groups.set(identity,group);
  }
 }
 return [...groups.values()];
}
export function computeMetrics(sessions, exercises, range){
 const sets=Array.isArray(exercises)?exercises:exercises.sets??[], catalogue=Array.isArray(exercises)?[]:exercises.catalogue??[], mappings=Array.isArray(exercises)?[]:exercises.mappings??[];
 // Approved local plans preserve their stored IDs; without the original catalogue
 // a reviewed legacy alias alone cannot prove that an older plan ID is not canonical.
 const canonicalId=(id,snapshot,session)=>{if(session?.origin==='local'&&(session.planRevision??0)>0)return id;if(catalogue.some(e=>e.canonical&&e.id===id)||mappings.some(m=>m.exerciseId===id))return id;const targets=[...new Set(mappings.filter(m=>m.legacyIds?.includes(id)).map(m=>m.exerciseId))];return targets.length===1?targets[0]:id;};
 const all=latest(sessions).filter(s=>s.date>=range.start&&s.date<=range.end).sort((a,b)=>a.date.localeCompare(b.date)), byId=new Map(latest(sets).map(s=>[s.id,s]));
 const performed=[], seen=new Set();
 for(const session of all)for(const id of session.setIds??[]){const set=byId.get(id);if(!set||seen.has(id)||set.sessionId!==session.id||!(set.completed??(set.actual.reps!==null||set.actual.kg!==null)))continue;seen.add(id);performed.push({session,set});}
 let volume=0,known=0,unknownLoadSets=0,bodyweightSets=0,knownEquipmentSets=0,attributionUnknownSets=0;const records=new Map(), comparisonsData=new Map(), muscles=new Map(),muscleEvents=[],daily=new Map();
 for(const session of all){if(!['completed','rest','skipped'].includes(session.status))continue;const key=JSON.stringify([session.date,session.origin]),d=daily.get(key)??{date:session.date,sets:null,volumeKg:null,origins:new Set(),statuses:{}};d.origins.add(session.origin);d.statuses[session.status]=(d.statuses[session.status]??0)+1;daily.set(key,d);}
 for(const {session,set} of performed){const snapshots=session.legacyDay?.exercises??[];const matches=snapshots.filter(e=>e.id===set.exerciseId);const snapshot=set.exerciseIndex===undefined?(matches.length===1?matches[0]:null):snapshots[set.exerciseIndex];const trustedSnapshot=snapshot?.id===set.exerciseId?snapshot:null;const {reps,kg}=set.actual??{};const d=daily.get(JSON.stringify([session.date,session.origin]))??{date:session.date,sets:0,volumeKg:null,origins:new Set()};d.sets=(d.sets??0)+1;d.origins.add(session.origin);if(validNumber(kg)&&validNumber(reps)){volume+=kg*reps;known++;d.volumeKg=(d.volumeKg??0)+kg*reps;const exerciseId=canonicalId(set.exerciseId,trustedSnapshot,session);const key=JSON.stringify([exerciseId,reps]);const points=comparisonsData.get(key)??new Map();const old=points.get(session.date);if(!old||kg>old.kg)points.set(session.date,{date:session.date,kg,origin:session.origin,exerciseId,reps});comparisonsData.set(key,points);const previous=records.get(key);if(!previous||kg>previous.kg)records.set(key,{exerciseId,reps,kg,date:session.date,origin:session.origin});}else unknownLoadSets++;daily.set(JSON.stringify([session.date,session.origin]),d);
  const exercise=catalogue.find(e=>e.id===canonicalId(set.exerciseId,trustedSnapshot,session));const evidence=readEvidence(trustedSnapshot);const hasPlannedProvenance=(session.planRevision??0)>0;const badEvidence=trustedSnapshot?.statsEvidence!==undefined&&!evidence;const catalogueEquipment=stringList(exercise?.equipment),cataloguePrimary=stringList(exercise?.primaryMuscles);const legacyEquipment=typeof trustedSnapshot?.equipment==='string'&&trustedSnapshot.equipment.trim()?[trustedSnapshot.equipment]:[];const legacyMuscles=stringList(trustedSnapshot?.muscles)??[];const equipment=catalogueEquipment?.length?catalogueEquipment:evidence?evidence.equipment:(!hasPlannedProvenance&&!badEvidence?legacyEquipment:[]);const hasPrimary=!!cataloguePrimary?.length||!!evidence;const primary=cataloguePrimary?.length?cataloguePrimary:evidence?evidence.primaryMuscles:(!hasPlannedProvenance&&!badEvidence?legacyMuscles:[]);const role=hasPrimary?'principal':'sin clasificar';const bodyweight=equipment.some(v=>['bodyweight','peso corporal'].includes(String(v).toLowerCase().trim()));const unknownAttribution=!equipment.length||!primary.length||role==='sin clasificar';if(equipment.length){knownEquipmentSets++;d.bodyweightSets=(d.bodyweightSets??0)+(bodyweight?1:0);}if(bodyweight)bodyweightSets++;d.unknownEquipmentSets=(d.unknownEquipmentSets??0)+(equipment.length?0:1);d.attributionUnknownSets=(d.attributionUnknownSets??0)+(unknownAttribution?1:0);if(unknownAttribution)attributionUnknownSets++;for(const muscle of primary){muscleEvents.push({date:session.date,origin:session.origin,sessionId:session.id,muscle,role});const muscleKey=JSON.stringify([muscle,role]);const m=muscles.get(muscleKey)??{muscle,role,sets:0,days:new Set(),origins:new Set()};m.sets++;m.days.add(session.date);m.origins.add(session.origin);muscles.set(muscleKey,m);}
 }
 return {range:{...range},unit:'kg',volumeKg:known?volume:null,knownVolumeSets:known,unknownLoadSets,bodyweightSets:knownEquipmentSets?bodyweightSets:null,unknownEquipmentSets:performed.length?performed.length-knownEquipmentSets:null,attributionUnknownSets:performed.length?attributionUnknownSets:null,performedSets:performed.length||null,completedSessions:all.filter(s=>s.status==='completed').length||null, sessions:all.map(s=>({id:s.id,date:s.date,status:s.status,origin:s.origin,pain:s.pain??null,exercisePain:(s.legacyDay?.exercises??[]).filter(e=>typeof e.pain==='string'&&e.pain.trim()).map(e=>({name:e.name??'Ejercicio',pain:e.pain}))})),daily:[...daily.values()].sort((a,b)=>a.date.localeCompare(b.date)).map(d=>({...d,origins:[...d.origins]})),records:[...records.values()],comparisons:[...comparisonsData.values()].map(points=>[...points.values()].sort((a,b)=>a.date.localeCompare(b.date))).filter(points=>points.length>1).map(points=>({exerciseId:points[0].exerciseId,reps:points[0].reps,fromDate:points[0].date,fromKg:points[0].kg,fromOrigin:points[0].origin,toDate:points.at(-1).date,toKg:points.at(-1).kg,toOrigin:points.at(-1).origin})),muscleEvents,muscles:[...muscles.values()].map(m=>({...m,frequency:m.days.size,days:[...m.days],origins:[...m.origins]})),assumption:'Cada serie cuenta para los músculos principales explícitos o los históricos sin clasificar; no se estima reparto ni recuperación.'};
}

export function validateStatsSettings(value){
 if(!value||typeof value!=='object'||Array.isArray(value))throw new Error('Preferencias no válidas');
 const allowed=['start','end','origin','group','widgets','motivation'];if(Object.keys(value).some(k=>!allowed.includes(k)))throw new Error('Preferencias no válidas');
 for(const k of ['start','end'])if(value[k]!==undefined)validateLocalDate(value[k]);if(value.start&&value.end&&value.start>value.end)throw new Error('Intervalo no válido');
 if(value.origin!==undefined&&!['all','harbiz','own'].includes(value.origin))throw new Error('Origen no válido');if(value.group!==undefined&&!['day','week','month'].includes(value.group))throw new Error('Agrupación no válida');
 if(value.widgets!==undefined&&(!Array.isArray(value.widgets)||new Set(value.widgets).size!==value.widgets.length||value.widgets.some(x=>!['activity','muscles','records','motivation','pain'].includes(x))))throw new Error('Widgets no válidos');
 if(value.motivation!==undefined&&(!value.motivation||typeof value.motivation!=='object'||Array.isArray(value.motivation)||Object.entries(value.motivation).some(([k,v])=>!['streaks','messages','points','rewards','badges','challenges'].includes(k)||typeof v!=='boolean')))throw new Error('Motivación no válida');return structuredClone(value);
}
export function createStatsService({ownerId,transact,library}){
 let currentCatalogue=[];
 const rows=(snapshot,collection)=>snapshot.entities.filter(r=>r.collection===collection&&!r.value.deletedAt&&r.value.ownerId===ownerId).map(r=>r.value);
 return {
  loadCatalogue: async input=>{const loaded=await library.load(input);currentCatalogue=structuredClone(loaded.exercises??[]);return loaded;},
  async load(){const catalogue=structuredClone(currentCatalogue),catalogueUnavailable=false;return transact(snapshot=>{let settings={};try{settings=validateStatsSettings(rows(snapshot,'appStates').find(r=>r.id==='current')?.extensions?.stats??{});}catch{}const mappings=rows(snapshot,'exerciseMappings').filter(m=>{try{validateRecord('exerciseMappings',m);return m.evidence.reviewerId===ownerId;}catch{return false;}});const sources=rows(snapshot,'sourceRecords').map(s=>({id:s.id,sessionId:s.sessionId,sourceSessionRevision:s.sourceSessionRevision,sourceSystem:s.sourceSystem,exerciseIds:Array.isArray(s.normalized?.mappingDecisions)?s.normalized.mappingDecisions.map(d=>typeof d?.input==='string'?d.input:null):[]}));return {changes:[],result:()=>({sessions:rows(snapshot,'workoutSessions'),sets:rows(snapshot,'workoutSets'),sources,catalogue,mappings,catalogueUnavailable,settings})};});},
  async buildReport(owner,range,format){if(owner!==ownerId)throw new Error('Owner mismatch');validateLocalDate(range.start);validateLocalDate(range.end);if(range.start>range.end)throw new Error('Intervalo no válido');const data=await this.load();const sessions=data.sessions.filter(s=>range.origin==='harbiz'?s.origin==='harbiz':range.origin==='own'?s.origin!=='harbiz':true);const metrics=computeMetrics(sessions,{sets:data.sets,catalogue:data.catalogue,mappings:data.mappings},range);return serializeMetricsReport(owner,range,format,metrics,range.group??'week');},
  save(owner,settings){if(owner!==ownerId)throw new Error('Owner mismatch');settings=validateStatsSettings(settings);return transact(snapshot=>{const record=rows(snapshot,'appStates').find(r=>r.id==='current');if(!record)throw new Error('Vista local no disponible');return {changes:[{collection:'appStates',record:{...record,extensions:{...record.extensions,stats:structuredClone(settings)}},expectedRevision:record.revision}],refreshDisplay:true,result:()=>structuredClone(settings)};});}
 };
}

export function groupActivity(daily,group){
 if(!['day','week','month'].includes(group))throw new Error('Agrupación no válida');
 const rows=new Map();for(const d of daily){let interval=d.date;if(group==='month')interval=d.date.slice(0,7);if(group==='week'){const date=new Date(d.date+'T00:00:00Z');date.setUTCDate(date.getUTCDate()-(date.getUTCDay()+6)%7);interval=date.toISOString().slice(0,10);}for(const origin of d.origins){const key=JSON.stringify([interval,origin]),row=rows.get(key)??{interval,origin,sets:null,volumeKg:null};if(d.sets!==null)row.sets=(row.sets??0)+d.sets;if(d.statuses){row.statuses??={};for(const [status,count] of Object.entries(d.statuses))row.statuses[status]=(row.statuses[status]??0)+count;}if(d.volumeKg!==null)row.volumeKg=(row.volumeKg??0)+d.volumeKg;for(const field of ['bodyweightSets','unknownEquipmentSets','attributionUnknownSets'])if(Object.hasOwn(d,field)){if(d[field]!==null)row[field]=(row[field]??0)+d[field];else row[field]??=null;}rows.set(key,row);}}
 return [...rows.values()];
}

export function groupMuscles(events,group){
 const rows=new Map();for(const e of events){const interval=groupActivity([{date:e.date,origins:[e.origin],sets:1,volumeKg:null}],group)[0].interval,key=JSON.stringify([interval,e.origin,e.muscle,e.role]);const row=rows.get(key)??{interval,origin:e.origin,muscle:e.muscle,role:e.role,sets:0,sessions:new Set()};row.sets++;row.sessions.add(e.sessionId);rows.set(key,row);}return [...rows.values()].map(({sessions,...row})=>({...row,frequency:sessions.size}));
}
