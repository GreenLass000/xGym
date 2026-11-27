export const flatten=value=>typeof value==='string'?[value]:Array.isArray(value)?value.flatMap(flatten):value&&typeof value==='object'?Object.values(value).flatMap(flatten):[];
const text=(...values)=>values.find(value=>typeof value==='string'&&value.trim())??'';
const values=(...items)=>[...new Set(items.flatMap(flatten))];
export const sourceIdentity=entry=>entry.sourceKey??`local:${entry.url??entry.filename??entry.id}`;
/** Explicit source mappings are retained outside the catalogue, including absent
 * sources. Neither homonyms nor a shared filename stem constitute identity. */
export function normalizeLibrary(entries,existingMappings=[]) {
 if(!Array.isArray(entries)||!Array.isArray(existingMappings))throw new TypeError('Invalid library or mappings');
 const mappings=new Map();
 for(const mapping of existingMappings){
  if(mapping.deletedAt)continue;
  if(mappings.has(mapping.sourceKey)&&mappings.get(mapping.sourceKey)!==mapping.exerciseId)throw new Error('Identity mapping conflict');
  mappings.set(mapping.sourceKey,mapping.exerciseId);
 }
 const exercises=new Map();
 for(const entry of entries){
  if(!entry||typeof entry!=='object')continue;
  const m=entry.metadata&&typeof entry.metadata==='object'&&!Array.isArray(entry.metadata)?entry.metadata:{};
  const sourceKey=sourceIdentity(entry),explicit=text(m.exerciseId,m.canonicalId),mapped=mappings.get(sourceKey);
  const conflict=!!(explicit&&mapped&&explicit!==mapped);
  const id=conflict?`candidate:${encodeURIComponent(sourceKey)}`:mapped||explicit||`candidate:${encodeURIComponent(sourceKey)}`;
  const canonical=!!(mapped||explicit)&&!conflict;
  let exercise=exercises.get(id);
  if(!exercise){
   exercise={id,canonical,name:text(m.name,m.nombre,m.title,m.titulo,entry.filename,entry.id),description:text(m.description,m.descripcion),tags:values(m.tags,m.etiquetas,m.muscles,m.musculos),primaryMuscles:values(m.primaryMuscles,m.muscles?.primary,m.musculos?.principales),secondaryMuscles:values(m.secondaryMuscles,m.muscles?.secondary,m.musculos?.secundarios),pattern:text(m.pattern,m.patron),equipment:values(m.equipment,m.material),difficulty:text(m.difficulty,m.dificultad),execution:values(m.execution,m.ejecucion),errors:values(m.errors,m.errores),precautions:values(m.precautions,m.precauciones),variants:values(m.variants,m.variantes),progressions:values(m.progressions,m.progresiones),regressions:values(m.regressions,m.regresiones),sources:[],videos:[],identityIssue:conflict?'Conflicto de identidad: requiere revisión explícita':canonical?null:'Identidad pendiente de revisión'};
   exercises.set(id,exercise);
  }
  exercise.sources.push(structuredClone({...entry,sourceKey}));exercise.tags=values(exercise.tags,m.tags,m.etiquetas,m.muscles,m.musculos);exercise.wildcardZones=values(exercise.wildcardZones,Array.isArray(m.wildcardZones)?m.wildcardZones:[]);exercise.places=values(exercise.places,Array.isArray(m.places)?m.places:[]);
  if(typeof entry.url==='string')exercise.videos.push({schemaVersion:1,id:entry.videoId??`video:${encodeURIComponent(sourceKey)}`,exerciseId:id,url:entry.url,source:entry.source??'local-library',sourceKey,contentHash:entry.contentHash??null,language:text(m.language,m.idioma)||null,rightsStatus:'unknown',reviewStatus:'pending',reviewedAt:null});
 }
 return [...exercises.values()];
}
/** A read-only join for task6 and historical exercise IDs. No snapshot rewrite. */
export function resolveExerciseId(id,exercises,mappings=[]) {
 if(exercises.some(exercise=>exercise.canonical&&exercise.id===id))return id;
 const matches=[...new Set(mappings.filter(mapping=>!mapping.deletedAt&&mapping.legacyIds?.includes(id)).map(mapping=>mapping.exerciseId))];
 return matches.length===1&&exercises.some(exercise=>exercise.canonical&&exercise.id===matches[0])?matches[0]:null;
}
