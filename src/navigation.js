export const destinations = [
 ['home','Inicio'],['week','Mi semana'],['session','Entrenar'],['library','Biblioteca'],
 ['progress','Progreso'],['profile','Mi perfil'],['settings','Ajustes'],['more','Más y buscar'],
 ['emotions','Emociones'],['personal','Espacio personal'],['health','Salud'],['modes','Modos'],['body','Comodines'],
];
export const widgetNames={today:'Hoy',upcoming:'Próximos días',history:'Tu recorrido'};
export const defaultLayout=()=>({tabs:['home','week','session','body','progress'],widgets:Object.keys(widgetNames).map(id=>({id,size:id==='today'?'wide':'normal',hidden:false}))});
export function validateLayout(value){
 if(!value||!Array.isArray(value.tabs)||value.tabs.length<4||value.tabs.length>5)throw new Error('Elige 4 o 5 favoritos');
 if(new Set(value.tabs).size!==value.tabs.length)throw new Error('Los favoritos deben ser únicos (unique)');
 if(value.tabs.some(id=>!destinations.some(d=>d[0]===id)))throw new Error('Destino desconocido');
 if(!Array.isArray(value.widgets)||value.widgets.length!==3||value.widgets.some(w=>typeof w?.id!=='string'||!Object.hasOwn(widgetNames,w.id)||!['normal','wide'].includes(w.size)||typeof w.hidden!=='boolean')||new Set(value.widgets.map(w=>w.id)).size!==3)throw new Error('Diseño de widgets no válido');
 return structuredClone({tabs:value.tabs,widgets:value.widgets});
}
const fold=value=>String(value??'').normalize('NFD').replace(/[\u0300-\u036f]/g,'').toLowerCase();
export function searchRecords(ownerId,query,{sessions=[],routines=[],exercises=[]}={}){
 if(!query.trim())return [];
 const pattern=new RegExp(fold(query.trim()).split('*').map(s=>s.replace(/[.*+?^${}()|[\]\\]/g,'\\$&')).join('.*'));
 const results=[...sessions.filter(s=>s.ownerId===ownerId).map(s=>({kind:s.status==='completed'?'history':'session',id:s.id,date:s.date,origin:s.origin,label:s.legacyDay?.title??s.title??'Sesión'})),...routines.filter(r=>r.ownerId===ownerId).map(r=>({kind:'routine',id:r.id,label:r.name,origin:r.origin})),...exercises.filter(e=>!e.ownerId||e.ownerId===ownerId).map(e=>({kind:'exercise',id:e.id,label:e.name,origin:e.origin}))];
 return results.filter(r=>pattern.test(fold(`${r.label} ${r.date??''} ${r.origin??''} ${r.id}`)));
}
/** Preferences use the same revision/owner queue as workouts, never a second writer. */
export function createNavigationService({ownerId,transact,library}){
 const check=owner=>{if(owner!==ownerId)throw new Error('Owner mismatch');};
 const rows=(snapshot,collection)=>snapshot.entities.filter(r=>r.collection===collection&&!r.value.deletedAt&&(!r.value.ownerId||r.value.ownerId===ownerId)).map(r=>r.value);
 const visibleSessions=snapshot=>{const sessions=rows(snapshot,'workoutSessions').filter(s=>!s.displayPlaceholder),plan=rows(snapshot,'plans').find(p=>p.id==='current');if(!plan)return sessions;const ids=new Set(plan.sessionIds);return sessions.filter(s=>!s.displayPlaceholder&&(ids.has(s.id)||['completed','in-progress'].includes(s.status)||s.readOnlySource||s.origin==='harbiz'));};
 const read=record=>{const saved=record?.extensions?.navigation;const theme=saved?.theme??'light';if(!['light','dark'].includes(theme))throw new Error('Tema no válido');return {layout:validateLayout(saved?.layout??defaultLayout()),theme};};
 const update=async(owner,patch)=>{check(owner);return transact(snapshot=>{
  const record=rows(snapshot,'appStates').find(r=>r.id==='current');if(!record)throw new Error('Vista local no disponible');
  const navigation={...read(record),...patch};
  return {changes:[{collection:'appStates',record:{...record,extensions:{...record.extensions,navigation}},expectedRevision:record.revision}],refreshDisplay:true,result:()=>structuredClone(navigation)};
 });};
 return {
  load:()=>transact(snapshot=>({changes:[],result:()=>structuredClone(read(rows(snapshot,'appStates').find(r=>r.id==='current')))})),
  saveLayout:async(owner,layout)=>{check(owner);return update(owner,{layout:validateLayout(layout)});},
  restoreLayout:owner=>update(owner,{layout:defaultLayout()}),
  setTheme:async(owner,theme)=>{if(!['light','dark'].includes(theme))throw new Error('Tema no válido');return update(owner,{theme});},
  async selectSession(owner,id){check(owner);return transact(snapshot=>{
   const session=visibleSessions(snapshot).find(s=>s.id===id);if(!session)throw new Error('Sesión no disponible');if(session.origin==='harbiz'||session.readOnlySource)throw new Error('El historial importado es de solo lectura');
   const record=rows(snapshot,'appStates').find(r=>r.id==='current'),weekIds=[...record.weekIds];
   let selectedDay=weekIds.indexOf(id);
   if(selectedDay<0){selectedDay=0;weekIds[0]=id;}
   return {changes:[{collection:'appStates',record:{...record,weekIds,selectedDay},expectedRevision:record.revision}],refreshDisplay:true,result:()=>true};
  });},
  readSessions:()=>transact(snapshot=>({changes:[],result:()=>structuredClone(visibleSessions(snapshot))})),
  async searchAll(owner,query,{includeCatalogue=true}={}){check(owner);const catalogue=includeCatalogue?await library?.load():null;return transact(snapshot=>({changes:[],result:()=>searchRecords(owner,query,{sessions:visibleSessions(snapshot),routines:rows(snapshot,'routines'),exercises:catalogue?.exercises??[]})}));},
 };
}
