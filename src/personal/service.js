import {envelope} from '../data/migration.js';
import {validateLocalDate} from '../domain/dates.js';

export const DEFAULT_ATTACHMENT_LIMIT=10*1024*1024;
const text=(v,name)=>{if(typeof v!=='string'||!v.trim())throw new TypeError(`${name} obligatorio`);return v;};
const optional=v=>typeof v==='string'?v:'';
const date=v=>{validateLocalDate(v);return v;};
const types={'image/png':[137,80,78,71,13,10,26,10],'image/jpeg':[255,216,255],'application/pdf':[37,80,68,70,45]};
export function validateAttachment(file,limit=DEFAULT_ATTACHMENT_LIMIT){
 if(!Number.isSafeInteger(limit)||limit<1)throw new TypeError('Límite no válido');
 const bytes=file?.bytes;if(!(bytes instanceof Uint8Array)||!bytes.length||bytes.length>limit)throw new TypeError('Adjunto vacío o superior al límite');
 const signature=types[file.type];if(!signature||!signature.every((v,i)=>bytes[i]===v))throw new TypeError('Tipo o contenido de adjunto no válido');
 text(file.name,'Nombre');return bytes;
}
const encode=bytes=>{let binary='';for(let i=0;i<bytes.length;i+=8192)binary+=String.fromCharCode(...bytes.subarray(i,i+8192));return btoa(binary);};
export function decodeAttachment(record){const binary=atob(record.data);return Uint8Array.from(binary,c=>c.charCodeAt(0));}
export function personalMetrics(records,area=''){
 const selected=records.filter(r=>!r.deletedAt&&(!area||(r.area??r.category)===area));
 return {visions:selected.filter(r=>r.kind==='vision').length,goals:selected.filter(r=>r.kind==='goal').length,victories:selected.filter(r=>r.kind==='victory').length,journal:selected.filter(r=>r.kind==='journal').length,completedMilestones:selected.filter(r=>r.kind==='goal'&&r.done).length};
}
export function personalCalendar(records){return records.filter(r=>!r.deletedAt&&((r.kind==='goal'&&r.due)||(['victory','journal','event'].includes(r.kind)&&r.date))).map(r=>({id:r.id,kind:r.kind,date:r.kind==='goal'?r.due:r.date,label:r.result??r.note??r.title??r.text})).sort((a,b)=>a.date.localeCompare(b.date));}
export function createPersonalService({ownerId,transact,newId=()=>crypto.randomUUID(),attachmentLimit=DEFAULT_ATTACHMENT_LIMIT}){
 const check=owner=>{if(owner!==ownerId)throw new Error('Owner mismatch');};
 const rows=(snapshot,collection='personalRecords')=>snapshot.entities.filter(r=>r.collection===collection&&r.value.ownerId===ownerId).map(r=>r.value);
 const save=(owner,kind,data)=>{check(owner);return transact(snapshot=>{const existing=data.id?rows(snapshot).find(r=>r.id===data.id&&!r.deletedAt):null;if(data.id&&!existing)throw new Error('Registro no disponible');if(existing&&existing.kind!==kind)throw new Error('Tipo no válido');const record={...(existing??envelope(owner,newId())),...data,kind};return {changes:[{collection:'personalRecords',record,expectedRevision:record.revision}],result:r=>r[0]};});};
 const fresh=(owner,kind,data)=>save(owner,kind,data);
 // Versions are separate immutable records; no automatic conversion to goals or victories.
 return {
  attachmentLimit,
  saveIdealSelf(owner,draft){return fresh(owner,'vision',{area:text(draft.area,'Área'),horizon:text(draft.horizon,'Horizonte'),statement:text(draft.statement,'Visión'),reference:optional(draft.reference)});},
  saveGoal(owner,g){return save(owner,'goal',{...(g.id?{id:g.id}:{}),area:text(g.area,'Área'),result:text(g.result,'Resultado'),measure:text(g.measure,'Medida'),due:date(g.due),milestone:optional(g.milestone),microaction:optional(g.microaction),priority:optional(g.priority),done:!!g.done});},
  addVictory(owner,v){return fresh(owner,'victory',{note:text(v.note,'Nota'),date:date(v.date),category:text(v.category,'Categoría'),goalId:optional(v.goalId)});},
  saveJournalEntry(owner,e){return save(owner,'journal',{...(e.id?{id:e.id}:{}),date:date(e.date),text:text(e.text,'Texto'),learning:optional(e.learning),area:optional(e.area)});},
  saveEvent(owner,e){return fresh(owner,'event',{date:date(e.date),title:text(e.title,'Título'),area:optional(e.area)});},
  buildWeeklyReview(owner,range,templateId,answers={}){date(range.start);date(range.end);if(range.end<range.start)throw new TypeError('Rango no válido');return fresh(owner,'review',{start:range.start,end:range.end,templateId:text(templateId,'Plantilla'),good:optional(answers.good),care:optional(answers.care),step:optional(answers.step)});},
  async addAttachment(owner,recordId,file){check(owner);const bytes=validateAttachment(file,attachmentLimit);return transact(snapshot=>{if(!rows(snapshot).some(r=>r.id===recordId&&!r.deletedAt))throw new Error('Registro no disponible');const record={...envelope(owner,newId()),recordId,name:file.name,type:file.type,size:bytes.length,data:encode(bytes)};return {changes:[{collection:'personalAttachments',record,expectedRevision:0}],result:r=>r[0]};});},
  list(owner,{includeDeleted=false}={}){check(owner);return transact(snapshot=>({changes:[],result:()=>rows(snapshot).filter(r=>includeDeleted||!r.deletedAt)}));},
  attachments(owner,recordId){check(owner);return transact(snapshot=>({changes:[],result:()=>rows(snapshot,'personalAttachments').filter(r=>r.recordId===recordId&&!r.deletedAt)}));},
  async setDeleted(owner,id,deleted){check(owner);return transact(snapshot=>{const record=rows(snapshot).find(r=>r.id===id);if(!record)throw new Error('Registro no disponible');if(deleted){if(record.deletedAt)throw new Error('Ya eliminado');return {changes:[{collection:'personalRecords',id:record.id,remove:true,expectedRevision:record.revision}],result:r=>r[0]};}const updated={...record};delete updated.deletedAt;return {changes:[{collection:'personalRecords',record:updated,expectedRevision:record.revision}],result:r=>r[0]};});},
  async metrics(owner,area=''){return personalMetrics(await this.list(owner),area);},
  async calendar(owner){return personalCalendar(await this.list(owner));},
 };
}
