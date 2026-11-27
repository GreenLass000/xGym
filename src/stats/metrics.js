import {validateLocalDate} from '../domain/dates.js';
// Canonical sets are joined exclusively through the current session's setIds.
const latest=rows=>{const result=new Map();for(const r of rows){const old=result.get(r.id);if(!old||(r.revision??0)>(old.revision??0))result.set(r.id,r);}return [...result.values()].filter(r=>!r.deletedAt);};
const validNumber=n=>typeof n==='number'&&Number.isFinite(n)&&n>=0;
export function computeMetrics(sessions, exercises, range){
 const sets=Array.isArray(exercises)?exercises:exercises.sets??[], catalogue=Array.isArray(exercises)?[]:exercises.catalogue??[];
 const all=latest(sessions).filter(s=>s.date>=range.start&&s.date<=range.end), byId=new Map(latest(sets).map(s=>[s.id,s]));
 const performed=[], seen=new Set();
 for(const session of all)for(const id of session.setIds??[]){const set=byId.get(id);if(!set||seen.has(id)||set.sessionId!==session.id||!set.completed)continue;seen.add(id);performed.push({session,set});}
 let volume=0,known=0,unknownLoadSets=0,bodyweightSets=0;const records=new Map(), comparisonsData=new Map(), muscles=new Map(),daily=new Map();
 for(const {session,set} of performed){const {reps,kg}=set.actual??{};const d=daily.get(JSON.stringify([session.date,session.origin]))??{date:session.date,sets:0,volumeKg:null,origins:new Set()};d.sets++;d.origins.add(session.origin);if(validNumber(kg)&&validNumber(reps)){volume+=kg*reps;known++;d.volumeKg=(d.volumeKg??0)+kg*reps;const key=JSON.stringify([set.exerciseId,reps]);const points=comparisonsData.get(key)??new Map();const old=points.get(session.date);if(!old||kg>old.kg)points.set(session.date,{date:session.date,kg,origin:session.origin,exerciseId:set.exerciseId,reps});comparisonsData.set(key,points);const previous=records.get(key);if(!previous||kg>previous.kg)records.set(key,{exerciseId:set.exerciseId,reps,kg,date:session.date,origin:session.origin});}else unknownLoadSets++;daily.set(JSON.stringify([session.date,session.origin]),d);
  const exercise=catalogue.find(e=>e.id===set.exerciseId);if((exercise?.equipment??[]).some(v=>['bodyweight','peso corporal'].includes(String(v).toLowerCase())))bodyweightSets++;for(const muscle of exercise?.primaryMuscles??[]){const m=muscles.get(muscle)??{muscle,sets:0,days:new Set(),origins:new Set()};m.sets++;m.days.add(session.date);m.origins.add(session.origin);muscles.set(muscle,m);}
 }
 return {range:{...range},unit:'kg',volumeKg:known?volume:null,knownVolumeSets:known,unknownLoadSets,bodyweightSets,performedSets:performed.length||null,completedSessions:all.filter(s=>s.status==='completed').length||null, sessions:all.map(s=>({id:s.id,date:s.date,status:s.status,origin:s.origin,pain:s.pain??null})),daily:[...daily.values()].sort((a,b)=>a.date.localeCompare(b.date)).map(d=>({...d,origins:[...d.origins]})),records:[...records.values()],comparisons:[...comparisonsData.values()].map(points=>[...points.values()].sort((a,b)=>a.date.localeCompare(b.date))).filter(points=>points.length>1).map(points=>({exerciseId:points[0].exerciseId,reps:points[0].reps,fromDate:points[0].date,fromKg:points[0].kg,fromOrigin:points[0].origin,toDate:points.at(-1).date,toKg:points.at(-1).kg,toOrigin:points.at(-1).origin})),muscles:[...muscles.values()].map(m=>({...m,frequency:m.days.size,days:[...m.days],origins:[...m.origins]})),assumption:'Cada serie cuenta una vez para cada músculo principal declarado; no se estima reparto ni recuperación.'};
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
 const rows=(snapshot,collection)=>snapshot.entities.filter(r=>r.collection===collection&&!r.value.deletedAt&&r.value.ownerId===ownerId).map(r=>r.value);
 return {
  loadCatalogue: input=>library.load(input),
  async load(){let catalogue=[],catalogueUnavailable=false;try{catalogue=(await library?.load())?.exercises??[];}catch{catalogueUnavailable=true;}return transact(snapshot=>{let settings={};try{settings=validateStatsSettings(rows(snapshot,'appStates').find(r=>r.id==='current')?.extensions?.stats??{});}catch{}return {changes:[],result:()=>({sessions:rows(snapshot,'workoutSessions'),sets:rows(snapshot,'workoutSets'),catalogue,catalogueUnavailable,settings})};});},
  save(owner,settings){if(owner!==ownerId)throw new Error('Owner mismatch');settings=validateStatsSettings(settings);return transact(snapshot=>{const record=rows(snapshot,'appStates').find(r=>r.id==='current');if(!record)throw new Error('Vista local no disponible');return {changes:[{collection:'appStates',record:{...record,extensions:{...record.extensions,stats:structuredClone(settings)}},expectedRevision:record.revision}],refreshDisplay:true,result:()=>structuredClone(settings)};});}
 };
}

export function groupActivity(daily,group){
 if(!['day','week','month'].includes(group))throw new Error('Agrupación no válida');
 const rows=new Map();for(const d of daily){let interval=d.date;if(group==='month')interval=d.date.slice(0,7);if(group==='week'){const date=new Date(d.date+'T00:00:00Z');date.setUTCDate(date.getUTCDate()-(date.getUTCDay()+6)%7);interval=date.toISOString().slice(0,10);}for(const origin of d.origins){const key=JSON.stringify([interval,origin]),row=rows.get(key)??{interval,origin,sets:0,volumeKg:null};row.sets+=d.sets;if(d.volumeKg!==null)row.volumeKg=(row.volumeKg??0)+d.volumeKg;rows.set(key,row);}}
 return [...rows.values()];
}
