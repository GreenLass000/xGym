import {validateInstant,validateLocalDate,toLocalDate} from '../domain/dates.js';
import {validateJSON} from '../domain/model.js';

/** Proposed exchange v1, or a structurally observed envelope with explicit metadata. */
export function normalizeSource(input){
 const file=validateJSON(input);
 if(file.schemaVersion!==1||file.sourceSystem!=='harbiz'||!['xgym-exchange','observed-envelope'].includes(file.sourceFormat))throw new Error('Formato o versión de intercambio desconocido');
 if(file.captureKind!==undefined&&!['unknown','synthetic','owner-attested-real'].includes(file.captureKind))throw new Error('Tipo de captura inválido');
 for(const key of ['batchId','timezone'])if(typeof file[key]!=='string'||!file[key].trim())throw new Error('Falta '+key);
 validateInstant(file.capturedAt);validateLocalDate(file.rangeStart);validateLocalDate(file.rangeEnd);
 if(file.rangeStart>file.rangeEnd)throw new Error('Rango inválido');
 new Intl.DateTimeFormat('en',{timeZone:file.timezone});
 let records;
 if(file.sourceFormat==='observed-envelope'){
  if(file.payload?.ok!==true||!Array.isArray(file.payload.result))throw new Error('Sobre de origen inválido');
  const numeric=(value,integer=false)=>{if(typeof value==='string'&&/^\d+(?:[.,]\d+)?$/.test(value.trim()))value=Number(value.replace(',','.'));return typeof value==='number'&&Number.isFinite(value)&&value>=0&&(!integer||Number.isInteger(value))?value:null;};
  records=file.payload.result.map((raw,i)=>{
   let instant=null,date=null;if(Number.isFinite(raw.date?.$date)){instant=new Date(raw.date.$date).toISOString();date=toLocalDate(instant,file.timezone);}
   return {sourceRecordId:typeof raw._id==='string'?raw._id:null,sourceLocator:`result/${i}`,sessionDate:date,dateProvenance:{instant,timezone:file.timezone,assumption:'configured-source-zone'},coverage:raw.completed===true?'activity':'observed',kind:raw.workout?'workout':raw.resultCardio?'cardio':'unknown',completed:raw.completed===true,title:typeof raw.workout?.name==='string'?raw.workout.name:'Sesión importada',exercises:(Array.isArray(raw.workout?.exercises)?raw.workout.exercises:[]).map(e=>({name:typeof e.name_provisional==='string'?e.name_provisional:'Ejercicio sin nombre',videoUrl:typeof e.url==='string'&&e.url.trim()?e.url:typeof e.url_provisional==='string'&&e.url_provisional.trim()?e.url_provisional:null,sets:Array.from({length:Math.max(Math.min(numeric(e.sets,true)??0,100),Array.isArray(e.result?.sets)?e.result.sets.length:0)},(_,index)=>{const set=e.result?.sets?.[index];return {prescribed:{reps:numeric(e.target,true),kg:null},performed:{reps:numeric(set?.reps,true),kg:null}};}),rawExercise:e})),sourceSnapshot:raw,warnings:['Adaptador estructural: ejercicios, unidades y zona requieren revisión; peso original conservado sin asumir unidad.']};
  });
 }else{
  if(!Array.isArray(file.records))throw new Error('Registros inválidos');
  records=file.records.map((raw,i)=>{if(!raw||typeof raw!=='object'||Array.isArray(raw))throw new Error('Registro inválido');
   if(raw.sessionDate!==null&&raw.sessionDate!==undefined)validateLocalDate(raw.sessionDate);
   if(raw.dateProvenance!==undefined){const provenance=raw.dateProvenance;if(!provenance||typeof provenance!=='object'||Array.isArray(provenance)||provenance.timezone!==file.timezone||typeof provenance.assumption!=='string')throw new Error('Zona o procedencia de fecha inválida');if(provenance.instant!==null){validateInstant(provenance.instant);if(provenance.assumption==='configured-source-zone'&&raw.sessionDate&&toLocalDate(provenance.instant,file.timezone)!==raw.sessionDate)throw new Error('Fecha civil contradice la zona declarada');}}
   if(!['activity','observed','rest','no-activity','inaccessible'].includes(raw.coverage))throw new Error('Cobertura inválida');
   if(raw.sourceRecordId!=null&&(typeof raw.sourceRecordId!=='string'||!raw.sourceRecordId.trim()))throw new Error('Identidad inválida');
   if(typeof raw.sourceLocator!=='string'||!raw.sourceLocator.trim())throw new Error('Ubicación de fuente obligatoria');
   return {...raw,sessionDate:raw.sessionDate??null,sourceRecordId:raw.sourceRecordId??null,sourceSnapshot:raw.sourceSnapshot??raw,dateProvenance:raw.dateProvenance??{instant:null,timezone:file.timezone,assumption:'declared-civil-date'},warnings:raw.warnings??[]};
  });
 }
 return {metadata:{captureKind:file.captureKind??'unknown',batchId:file.batchId,sourceSystem:file.sourceSystem,sourceFormat:file.sourceFormat,capturedAt:file.capturedAt,timezone:file.timezone,rangeStart:file.rangeStart,rangeEnd:file.rangeEnd},records,original:file};
}

/** Batch header fields must be the fields derived from its immutable input. */
export function batchMetadataMatches(batch){
 try{
  const expected=normalizeSource(batch.original).metadata,actual=batch.metadata;
  const keys=Object.keys(expected).sort();
  return actual&&Object.keys(actual).sort().join('\0')===keys.join('\0')&&keys.every(key=>actual[key]===expected[key]);
 }catch{return false;}
}
