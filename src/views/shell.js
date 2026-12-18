import {importView} from './imports.js';
import {defaultLayout,validateLayout,destinations} from '../navigation.js';
import {homeView,homeModel} from './home.js';
import {settingsView,moreView} from './settings.js';
const toolbarIcons = {
 more: new URL('../assets/xgym/iconos/icono-buscar.svg', import.meta.url).href,
 settings: new URL('../assets/xgym/iconos/icono-ajustes.svg', import.meta.url).href,
 account: new URL('../assets/xgym/iconos/icono-perfil.svg', import.meta.url).href,
};
const toolbarIcon = key => `<img class="toolbar-icon" alt="" src="${toolbarIcons[key].replaceAll('&', '&amp;').replaceAll('"', '&quot;')}">`;
/** Owns only shell preferences and search UI; workout context stays in mountApp. */
export function createShell({root,persistence,now,timeZone,getState,getView=()=> 'home',onState,render,navigate,openSession,showHistory,showExercise,notice,offline,fetcher,localAccess,hasUnsavedChanges=()=>false}){
 const window=root.ownerDocument.defaultView,document=root.ownerDocument;
 let preferences=getState().navigation??{layout:defaultLayout(),theme:'light'},sessions=[],loading=!!persistence?.navigation,destroyed=false,search={query:'',results:[],searched:false};
 let layoutDraft=null,searchGeneration=0,refreshGeneration=0,importPreview=null,importReport=null,importBatches=[];
 let shownDate=homeModel({now,timeZone}).date;
 const applyTheme=()=>{document.documentElement.dataset.theme=preferences.theme;};
 applyTheme();
 const refresh=async({reset=false}={})=>{const generation=++refreshGeneration;if(reset){layoutDraft=null;searchGeneration++;search={query:'',results:[],searched:false};importPreview=null;importReport=null;importBatches=[];sessions=[];preferences=getState().navigation??{layout:defaultLayout(),theme:'light'};}if(!persistence?.navigation){applyTheme();return true;}try{const nextSessions=await persistence.navigation.readSessions(),nextPreferences=await persistence.navigation.load(),nextBatches=await persistence.imports?.listBatches(persistence.ownerId)??[];if(destroyed||generation!==refreshGeneration)return false;sessions=nextSessions;preferences=nextPreferences;importBatches=nextBatches;loading=false;applyTheme();if(getView()==='home')render();return true;}catch(error){if(destroyed||generation!==refreshGeneration)return false;loading=false;notice(error.message);return false;}};
 const save=async(change)=>{try{if(persistence?.navigation){preferences=await change(persistence.navigation);if(destroyed)return;onState(persistence.workouts.currentState());}else{preferences=await change({saveLayout:async(owner,layout)=>({...preferences,layout:validateLayout(layout)}),setTheme:async(owner,theme)=>({...preferences,theme}),restoreLayout:async()=>({...preferences,layout:defaultLayout()})});getState().navigation=preferences;await persistence?.save(getState());}layoutDraft=null;applyTheme();render();notice('Diseño guardado en este dispositivo.');}catch(error){notice(`No se pudo guardar: ${error.message}`);}};
 const readLayout=form=>({tabs:[...form.querySelectorAll('[name=tab]:checked')].map(i=>i.value),widgets:(layoutDraft??preferences.layout).widgets.map(w=>({...w,hidden:!form.querySelector(`[name="visible-${w.id}"]`).checked,size:form.querySelector(`[name="size-${w.id}"]`).value}))});
 const click=async event=>{
  const commit=event.target.closest('[data-import-commit]');if(commit){commit.disabled=true;try{importReport=await persistence.imports.commitImport(persistence.ownerId,importPreview.id,crypto.randomUUID());importPreview=null;onState(persistence.workouts.currentState());await refresh();render();}catch(error){notice(`No se pudo guardar: ${error.message}`);commit.disabled=false;}return;}
  const theme=event.target.closest('button[data-theme]');if(theme){await save(nav=>nav.setTheme(persistence?.ownerId,theme.dataset.theme));return;}
  const move=event.target.closest('[data-widget-move]');if(move){const draft=readLayout(move.closest('form')),index=draft.widgets.findIndex(w=>w.id===move.dataset.widgetMove),to=index+Number(move.dataset.direction);[draft.widgets[index],draft.widgets[to]]=[draft.widgets[to],draft.widgets[index]];layoutDraft=draft;render();root.querySelector(`[data-widget-move="${move.dataset.widgetMove}"][data-direction="${move.dataset.direction}"]`)?.focus();return;}
  const result=event.target.closest('[data-search-result]');if(result){const r=search.results[Number(result.dataset.searchResult)];if(r.kind==='exercise')showExercise(r.id);else if(r.kind==='history')showHistory(r.id,result);else if(r.kind==='session')openSession(r.id,r.date);else navigate('week',{plan:true,routineId:r.id});return;}
  const button=event.target.closest('[data-shell-action]');if(!button)return;
  if(button.dataset.shellAction==='restore-layout')await save(nav=>nav.restoreLayout(persistence?.ownerId));
  if(button.dataset.shellAction==='open-session'){if(button.dataset.status==='completed')showHistory(button.dataset.id,button);else openSession(button.dataset.id,button.dataset.date);}
  if(button.dataset.shellAction==='unexpected'){
   if(button.dataset.kind==='pain'){navigate('body');return;}
   if(button.dataset.kind==='special'){navigate('modes');return;}
   const today=homeModel({sessions,now,timeZone}).today;if(!today)return;
   navigate('week',{plan:true,date:today.date,request:today.id});
  }
  if(button.dataset.shellAction==='activate-update'){
   let allSessions=[];
   const validate=()=>{
    if(destroyed)throw new Error('La vista ya no está activa.');
    const busy=allSessions.some(s=>s.status==='in-progress')||getState().week.some(d=>d.startedAt||d.timerStarted&&d.status!=='completed'||d.restTimer&&!d.restTimer.paused);
    if(busy)throw new Error('Hay un entrenamiento en curso. Finalízalo antes de activar la actualización.');
    if(hasUnsavedChanges())throw new Error('Hay cambios sin guardar. Guárdalos antes de actualizar.');
   };
   const prepare=async()=>{
    if(destroyed)throw new Error('La vista ya no está activa.');
    await persistence?.flush?.();
    allSessions=await persistence?.navigation?.readSessions()??[];
    await persistence?.flush?.();
    validate();
   };
   try{await prepare();validate();await offline?.activateUpdate({safe:true,prepareReload:prepare,validateReload:validate,onReloadBlocked:error=>{if(!destroyed)notice(error.message);}});}catch(error){if(!destroyed)notice(error.message);}
  }
 };
 const submit=async event=>{
  if(event.target.matches('[data-pilot-form]')){event.preventDefault();event.stopPropagation();const form=event.target,data=new window.FormData(form);try{await persistence.imports.acceptPilot(persistence.ownerId,form.dataset.batchId,{ownerConfirmed:data.has('ownerConfirmed'),sourceConfirmed:data.has('sourceConfirmed'),zoneConfirmed:data.has('zoneConfirmed'),visibleCount:Number(data.get('visibleCount')),capturedCount:Number(data.get('capturedCount')),notes:String(data.get('notes')??'')});notice('Piloto aceptado en este dispositivo.');await refresh();}catch(error){notice(`No se pudo aceptar: ${error.message}`);}return;}
  if(event.target.matches('[data-import-form]')){event.preventDefault();event.stopPropagation();try{const data=new window.FormData(event.target),file=data.get('file');importPreview=await persistence.imports.previewImport(persistence.ownerId,JSON.parse(await file.text()),{start:data.get('start'),end:data.get('end')});importReport=null;render();}catch(error){importPreview=null;notice(`No se pudo revisar: ${error.message}`);}return;}
  if(event.target.matches('[data-layout-form]')){event.preventDefault();event.stopPropagation();const layout=readLayout(event.target);await save(nav=>nav.saveLayout(persistence?.ownerId,layout));}
  if(event.target.matches('[data-search-form]')){event.preventDefault();event.stopPropagation();const query=new window.FormData(event.target).get('query'),generation=++searchGeneration;let catalogueUnavailable=false;search={query,results:[],searched:false,searching:true};render();
   try{if(fetcher&&persistence?.library){try{const response=await fetcher('/exercise-library.json');if(!response.ok)throw new Error('Catálogo no disponible');await persistence.library.load(await response.json());}catch{catalogueUnavailable=true;}}
    let results=await persistence?.navigation?.searchAll(persistence.ownerId,query,{includeCatalogue:!catalogueUnavailable})??[];
    if(catalogueUnavailable)results=results.filter(result=>result.kind!=='exercise');
    if(!destroyed&&generation===searchGeneration){search={query,results,searched:true,catalogueUnavailable};render();}
   }catch(error){if(!destroyed&&generation===searchGeneration){search={query,results:[],searched:true,catalogueUnavailable};render();notice(error.message);}}
  }
 };
 root.addEventListener('click',click);root.addEventListener('submit',submit,true);
 const unsubscribe=offline?.subscribe(()=>{if(destroyed)return;paintOffline();});
 function paintOffline(){const el=root.querySelector('[data-offline-status]');if(!el)return;const status=offline?.getOfflineStatus()??{ready:false};el.dataset.offlineReady=String(status.ready);el.textContent=`${window.navigator.onLine?'':'Sin conexión · '}${status.ready?'App preparada sin conexión':'Acceso sin conexión no preparado'}`;const update=root.querySelector('[data-shell-action="activate-update"]');if(update)update.hidden=!offline?.hasUpdate();}
 return {
  get tabs(){return preferences.layout.tabs;},
  toolbar:()=>`<div class="shell-toolbar"><button data-action="navigate" data-view="more" aria-label="Más y buscar" title="Más y buscar">${toolbarIcon('more')}</button><span role="status" data-offline-status data-offline-ready="false">Acceso sin conexión no preparado</span><button data-action="navigate" data-view="settings" aria-label="Ajustes" title="Ajustes">${toolbarIcon('settings')}</button>${localAccess ? `<button id="local-access-control" data-local-access aria-label="${localAccess.protected ? 'Bloquear cuenta' : 'Cuentas locales'}" title="${localAccess.protected ? 'Bloquear en esta pestaña' : 'Cuentas locales'}">${toolbarIcon('account')}</button>` : ''}<button hidden data-shell-action="activate-update">Activar actualización</button></div>`,
  view:(view)=>view==='imports'?importView(importPreview,importReport,importBatches):view==='home'?homeView({sessions,now,timeZone,layout:preferences.layout,name:getState().profile.name,loading}):view==='settings'?settingsView({...preferences,layout:layoutDraft??preferences.layout}):view==='more'?moreView(search):`<section class="empty-state"><h1>${destinations.find(d=>d[0]===view)?.[1]??'Destino'}</h1><p>Esta sección está prevista para una fase posterior. Aún no registra ni analiza datos.</p><button class="button button-outline" data-action="navigate" data-view="home">Volver a Inicio</button></section>`,
  refresh,paintOffline,
  tick(view){if(view!=='home')return;const date=homeModel({now,timeZone}).date;if(date!==shownDate){shownDate=date;render();}},
  destroy(){destroyed=true;refreshGeneration++;unsubscribe?.();root.removeEventListener('click',click);root.removeEventListener('submit',submit,true);},
 };
}
