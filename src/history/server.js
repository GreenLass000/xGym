import {validateLocalDate} from '../domain/dates.js';

const validText=value=>typeof value==='string'&&value.trim().length>0;
const measurement=(value,integer=false)=>{
 if(value===null)return null;
 if(typeof value!=='number'||!Number.isFinite(value)||value<0||(integer&&!Number.isInteger(value)))throw new Error('Medición del servidor no válida');
 return value;
};

/** The private endpoint returns only the performed exercise history needed by the UI. */
export function decodeServerHistory(payload){
 if(payload?.schemaVersion!==1||!Array.isArray(payload.sessions))throw new Error('Historial del servidor no válido');
 if(payload.identityScheme!==undefined&&payload.identityScheme!=='sha256')throw new Error('Identidad del historial no válida');
 const sessions=[],sets=[],sources=[],ids=new Set();
 for(const row of payload.sessions){
  if(!validText(row?.id)||ids.has(row.id)||!validText(row.title)||!Array.isArray(row.exercises))throw new Error('Sesión del servidor no válida');
  ids.add(row.id);validateLocalDate(row.date);
  const id=`harbiz-server:${row.id}`,sourceRecordId=`harbiz-server-source:${row.id}`,setIds=[],exerciseIds=[];
  const exercises=row.exercises.map((exercise,index)=>{
   if(!validText(exercise?.name)||(exercise.id!==null&&!validText(exercise.id))||!Array.isArray(exercise.sets))throw new Error('Ejercicio del servidor no válido');
   const exerciseId=`harbiz-unresolved:${id}:${index}`;
   exerciseIds.push(exercise.id);
   const performed=exercise.sets.flatMap((set,setIndex)=>{
    const actual={reps:measurement(set?.reps,true),kg:measurement(set?.kg)};
    if(actual.reps===null&&actual.kg===null)return [];
    const setId=`${id}:${index}:${setIndex}`;
    const planned={reps:null,kg:null};
    setIds.push(setId);sets.push({id:setId,sessionId:id,exerciseId,exerciseIndex:index,setIndex,revision:1,completed:true,planned,actual});
    return [{done:true,planned,actual,reps:actual.reps,kg:actual.kg}];
   });
   return {id:exerciseId,name:exercise.name,sets:performed};
  });
  const presentation={date:row.date,title:row.title,exercises,place:'unknown',status:'completed',planStatus:'completed',elapsed:null};
  sessions.push({id,date:row.date,status:'completed',origin:'harbiz',remoteSource:true,readOnlySource:true,revision:1,place:'unknown',setIds,legacyDay:presentation,presentation,sourceIdentity:`${payload.identityScheme==='sha256'?'sha256':'id'}:${row.id}`,sourceRecordId});
  sources.push({id:sourceRecordId,sessionId:id,sourceSessionRevision:1,sourceSystem:'harbiz',exerciseIds});
 }
 return {sessions,sets,sources,identityScheme:payload.identityScheme??'raw'};
}

/** Remote records are authoritative for the same Harbiz source, while local work is kept. */
export async function mergeServerHistory(local,remote){
 if(!remote)return local;
 const remoteIdentities=new Set(remote.sessions.map(session=>session.sourceIdentity));
 const replaced=new Set();
 for(const session of local.sessions.filter(session=>session.origin==='harbiz'&&session.sourceIdentity)){
  let identity=session.sourceIdentity;
  if(remote.identityScheme==='sha256'&&identity.startsWith('id:')){
   const digest=await crypto.subtle.digest('SHA-256',new TextEncoder().encode(identity.slice(3)));
   identity=`sha256:${Array.from(new Uint8Array(digest),byte=>byte.toString(16).padStart(2,'0')).join('')}`;
  }
  if(remoteIdentities.has(identity))replaced.add(session.id);
 }
 return {...local,sessions:[...local.sessions.filter(session=>!replaced.has(session.id)),...remote.sessions],
  sets:[...(local.sets??[]).filter(set=>!replaced.has(set.sessionId)),...remote.sets],
  sources:[...(local.sources??[]).filter(source=>!replaced.has(source.sessionId)),...remote.sources]};
}

export function createServerHistory(fetcher){
 return {async load(){
  try{
   const response=await fetcher('/api/history',{credentials:'same-origin',cache:'no-store',redirect:'manual',signal:AbortSignal.timeout(8000),headers:{Accept:'application/json'}});
   if(response.type==='opaqueredirect'||[401,403].includes(response.status))return {status:'unauthorized'};
   if(!response.ok||!response.headers.get('content-type')?.includes('application/json'))return {status:'unavailable'};
   return {status:'ready',data:decodeServerHistory(await response.json())};
  }catch{return {status:'unavailable'};}
 }};
}

export function serverHistoryStatus(result){
 if(!result)return '';
 if(result.status==='ready')return `<p class="server-history-status" role="status">Historial del servidor · ${result.data.sessions.length} ${result.data.sessions.length===1?'sesión':'sesiones'} de Harbiz</p>`;
 if(result.status==='loading')return '<p class="server-history-status" role="status">Cargando historial del servidor…</p>';
 if(result.status==='unauthorized')return '<p class="server-history-status" role="status">El servidor no permite consultar el historial.</p>';
 return '<p class="server-history-status" role="status">Historial del servidor no disponible. Los registros locales siguen visibles.</p>';
}
