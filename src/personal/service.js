import {envelope} from '../data/migration.js';
import {validateLocalDate} from '../domain/dates.js';

export {DEFAULT_ATTACHMENT_LIMIT,validateAttachment} from './media.js';
import {DEFAULT_ATTACHMENT_LIMIT,ABSOLUTE_ATTACHMENT_LIMIT,validateAttachment} from './media.js';
export const reviewTemplates={
 calma:{label:'Una semana con calma',questions:['¿Qué te dio calma esta semana?','¿Qué necesitas cuidar?','¿Qué pequeño paso quieres dar?']},
 aprendizajes:{label:'Aprendizajes',questions:['¿Qué experiencia te enseñó algo?','¿Qué aprendiste de ella?','¿Cómo aplicarás lo aprendido?']},
 areas:{label:'Balance por áreas',questions:['¿Qué área recibió atención?','¿Qué área necesita más espacio?','¿Qué harás por esa área?']},
};
const text=(v,name)=>{if(typeof v!=='string'||!v.trim())throw new TypeError(`${name} obligatorio`);return v;};
const optional=v=>typeof v==='string'?v:'';
const date=v=>{validateLocalDate(v);return v;};
const encode=bytes=>{let binary='';for(let i=0;i<bytes.length;i+=8192)binary+=String.fromCharCode(...bytes.subarray(i,i+8192));return btoa(binary);};
export function decodeAttachment(record){const binary=atob(record.data);return Uint8Array.from(binary,c=>c.charCodeAt(0));}
export function personalMetrics(records,area=''){
 const selected=records.filter(r=>!r.deletedAt&&(!area||(r.area??r.category)===area));
 return {visions:selected.filter(r=>r.kind==='vision').length,goals:selected.filter(r=>r.kind==='goal').length,victories:selected.filter(r=>r.kind==='victory').length,journal:selected.filter(r=>r.kind==='journal').length,completedMilestones:selected.filter(r=>r.kind==='goal'&&r.done).length};
}
export function personalCalendar(records){
 const events=[];
 for(const r of records){if(r.deletedAt)continue;
  if(r.kind==='goal'){
   if(r.due)events.push({id:r.id,kind:'goal',date:r.due,label:r.result});
   if(r.milestone&&r.milestoneDate)events.push({id:r.id,kind:'milestone',date:r.milestoneDate,label:r.milestone});
   if(r.microaction&&r.microactionDate)events.push({id:r.id,kind:'microaction',date:r.microactionDate,label:r.microaction});
  }else if(['victory','journal','event'].includes(r.kind)&&r.date)events.push({id:r.id,kind:r.kind,date:r.date,label:r.note??r.title??r.text});
 }
 return events.sort((a,b)=>a.date.localeCompare(b.date));
}
export function personalEvolution(records,area=''){
 return records.filter(r=>!r.deletedAt&&(!area||(r.area??r.category)===area)).sort((a,b)=>{
  return (a.date??a.end??a.updatedAt??'').localeCompare(b.date??b.end??b.updatedAt??'')||(a.visionOrder??0)-(b.visionOrder??0);
 });
}
export function createPersonalService({ownerId,transact,newId=()=>crypto.randomUUID(),attachmentLimit=DEFAULT_ATTACHMENT_LIMIT}){
 if(!Number.isSafeInteger(attachmentLimit)||attachmentLimit<1||attachmentLimit>ABSOLUTE_ATTACHMENT_LIMIT)throw new TypeError('Límite no válido');
 const check=owner=>{if(owner!==ownerId)throw new Error('Owner mismatch');};
 const rows=(snapshot,collection='personalRecords')=>snapshot.entities.filter(r=>r.collection===collection&&r.value.ownerId===ownerId).map(r=>r.value);
 const save=(owner,kind,data)=>{check(owner);return transact(snapshot=>{const existing=data.id?rows(snapshot).find(r=>r.id===data.id&&!r.deletedAt):null;if(data.id&&!existing)throw new Error('Registro no disponible');if(existing&&existing.kind!==kind)throw new Error('Tipo no válido');const record={...(existing??envelope(owner,newId())),...data,kind};return {changes:[{collection:'personalRecords',record,expectedRevision:record.revision}],result:r=>r[0]};});};
 const fresh=(owner,kind,data)=>save(owner,kind,data);
 // Versions are separate immutable records; no automatic conversion to goals or victories.
 return {
  attachmentLimit,
  saveIdealSelf(owner,draft){check(owner);const data={area:text(draft.area,'Área'),horizon:text(draft.horizon,'Horizonte'),statement:text(draft.statement,'Visión'),reference:optional(draft.reference)};return transact(snapshot=>{const visions=rows(snapshot).filter(r=>r.kind==='vision');if(draft.id&&!visions.some(r=>r.id===draft.id&&!r.deletedAt&&r.area===data.area))throw new Error('Visión o área no disponible');const record={...envelope(owner,newId()),...data,kind:'vision',visionOrder:Math.max(0,...visions.map(v=>v.visionOrder??0))+1,...(draft.id?{previousVisionId:draft.id}:{})};return {changes:[{collection:'personalRecords',record,expectedRevision:0}],result:r=>r[0]};});},
  saveGoal(owner,g){return save(owner,'goal',{...(g.id?{id:g.id}:{}),area:text(g.area,'Área'),result:text(g.result,'Resultado'),measure:text(g.measure,'Medida'),due:date(g.due),milestone:optional(g.milestone),milestoneDate:g.milestoneDate?date(g.milestoneDate):'',microaction:optional(g.microaction),microactionDate:g.microactionDate?date(g.microactionDate):'',priority:optional(g.priority),done:!!g.done,microactionDone:!!g.microactionDone});},
  addVictory(owner,v){return fresh(owner,'victory',{note:text(v.note,'Nota'),date:date(v.date),category:text(v.category,'Categoría'),goalId:optional(v.goalId)});},
  saveJournalEntry(owner,e){return save(owner,'journal',{...(e.id?{id:e.id}:{}),date:date(e.date),text:text(e.text,'Texto'),learning:optional(e.learning),area:optional(e.area)});},
  saveEvent(owner,e){return fresh(owner,'event',{date:date(e.date),title:text(e.title,'Título'),area:optional(e.area)});},
  buildWeeklyReview(owner,range,templateId,answers={}){date(range.start);date(range.end);if(range.end<range.start||Date.parse(range.end)-Date.parse(range.start)>6*86400000)throw new TypeError('Rango semanal no válido');if(!Object.hasOwn(reviewTemplates,templateId))throw new TypeError('Plantilla no válida');const values=Array.isArray(answers.answers)?answers.answers:[optional(answers.good),optional(answers.care),optional(answers.step)];if(values.length!==3||!values.every(v=>typeof v==='string'))throw new TypeError('Respuestas no válidas');return fresh(owner,'review',{start:range.start,end:range.end,templateId,answers:values,area:optional(answers.area)});},
  async addAttachment(owner,recordId,file){check(owner);const bytes=validateAttachment(file,attachmentLimit);return transact(snapshot=>{if(!rows(snapshot).some(r=>r.id===recordId&&!r.deletedAt))throw new Error('Registro no disponible');const record={...envelope(owner,newId()),recordId,name:file.name,type:file.type,size:bytes.length,data:encode(bytes)};return {changes:[{collection:'personalAttachments',record,expectedRevision:0}],result:r=>r[0]};});},
  list(owner,{includeDeleted=false}={}){check(owner);return transact(snapshot=>({changes:[],result:()=>rows(snapshot).filter(r=>includeDeleted||!r.deletedAt)}));},
  attachments(owner,recordId){check(owner);return transact(snapshot=>({changes:[],result:()=>rows(snapshot,'personalAttachments').filter(r=>r.recordId===recordId&&!r.deletedAt)}));},
  async setDeleted(owner,id,deleted){check(owner);return transact(snapshot=>{const record=rows(snapshot).find(r=>r.id===id);if(!record)throw new Error('Registro no disponible');if(deleted){if(record.deletedAt)throw new Error('Ya eliminado');return {changes:[{collection:'personalRecords',id:record.id,remove:true,expectedRevision:record.revision}],result:r=>r[0]};}const updated={...record};delete updated.deletedAt;return {changes:[{collection:'personalRecords',record:updated,expectedRevision:record.revision}],result:r=>r[0]};});},
  async metrics(owner,area=''){return personalMetrics(await this.list(owner),area);},
  async calendar(owner){return personalCalendar(await this.list(owner));},
 };
}
