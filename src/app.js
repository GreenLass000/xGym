import {mountEmotions} from './views/emotions.js';
import {coverArtwork} from './exercises/covers.js';
import {serverHistoryStatus} from './history/server.js';
const esc = value => String(value ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
import {xgymAssets} from './assets/xgym/manifest.js';
const guidePoses = [
  [/^sentadilla(?: sin carga)?$/i, 'avatar-guia-gimnasio-sentadilla'],
  [/^bird[ -]dog$/i, 'avatar-guia-casa-bird-dog'],
  [/^respiraci[oó]n sentada$/i, 'avatar-guia-casa-respiracion-sentada'],
  [/^de pie$/i, 'avatar-guia-casa-de-pie'],
];
export function exerciseGuide(name) {
 const label=String(name??'').trim();
 const pose=guidePoses.find(([pattern])=>pattern.test(label))?.[1];
 const src=xgymAssets['avatar-guia'].find(asset=>asset.name===pose)?.files.svg;
 return src ? `<img class="exercise-guide" src="${src}" alt="Ilustración de ${esc(label)}">` : '';
}
export const navIconMarkup = url => `<span class="icon icon-mask" style="--icon-url:url('${esc(url.replaceAll("'", '%27'))}')" aria-hidden="true"></span>`;
import {mountHealth} from './views/health.js';
import {mountPersonal} from './views/personal.js';
import {mountBody} from './views/body.js';
import {mountProgress} from './views/progress.js';
import {createShell} from './views/shell.js';
import {destinations} from './navigation.js';
import {authorizedMediaUrl,validateReviewedVideo,videoIdentity} from './exercises/videos.js';
import {contextualVideo} from './body/wildcards.js';
import {resolveExerciseId as resolveLibraryExerciseId} from './exercises/catalogue.js';
import {addDays} from './planning/planner.js';
import {workoutControls,restModal,historicalEditor} from './views/workout.js';
import {remainingRest,reviewRest} from './workouts/timers.js';
import {mountPlan} from './views/plan.js';
import {validateProfile} from './planning/planner.js';
import { RETENTION_POLICY } from './data/backup.js';
import { DEFAULT_PROFILE_NAME, normalizeLegacyState } from './data/legacy-state.js';
import { mountLibrary } from './library.js';
import * as legacyEngine from './engine.js';

const mounts = new WeakMap();

/** Mount one UI with instance-owned state/resources and no import-time DOM.
 * Optional services: storage {getItem,setItem} (legacy synchronous adapter),
 * now () => epoch milliseconds, timers {set/clearTimeout,set/clearInterval},
 * fetch (library transport), engine {createWeek,adaptWeek,recommend,catalogue}.
 * Production supplies persistence {initialState,save,...} from bootstrap.js;
 * save resolves only after commit. storage is the old synchronous compatibility
 * path, retained for isolated legacy consumers/tests, never used by main.js.
 */
export function mountApp(root, services = {}) {
  if (!root?.ownerDocument?.defaultView) throw new TypeError('A browser root element is required');
  mounts.get(root)?.destroy();
  const document = root.ownerDocument;
  const window = document.defaultView;
  // Access localStorage lazily inside existing recovery try/catch blocks: even
  // the browser's localStorage getter can throw (e.g. a restricted origin).
  const persistence = services.persistence;
  const storage = services.storage ?? {
    getItem: key => window.localStorage.getItem(key),
    setItem: (key, value) => window.localStorage.setItem(key, value),
  };
  const now = services.now ?? (() => window.Date.now());
  const timers = services.timers ?? {
    setTimeout: window.setTimeout.bind(window), clearTimeout: window.clearTimeout.bind(window),
    setInterval: window.setInterval.bind(window), clearInterval: window.clearInterval.bind(window),
  };
  const {createWeek, adaptWeek, recommend, catalogue} = services.engine ?? legacyEngine;
  const listeners = [];
  const timeouts = new Set();
  const objectUrls = new Set();
  let destroyed = false;
  let library = null;
  let planningView = null;
  let bodyView = null;
  let healthView = null;
  let personalView = null;
  const personalDrafts = new Map(), personalBusy = new Map(), personalDraftVersions = new Map();
  const personalUnsaved = new Set();
  const healthDraftState = {};
  let statsView = null;
  let showPlan = false;
  const planningContext={};
  let agendaHistory=null, historyBrowse=null;
  const historySessionsFor=date=>(agendaHistory?.data?.sessions??[]).filter(session=>session.date===date);
  const historyExercises=sessions=>sessions.flatMap(session=>session.presentation?.exercises??session.legacyDay?.exercises??[]);
  const historyNames=sessions=>{const exercises=historyExercises(sessions);return exercises.slice(0,3).map(exercise=>exercise.name).join(' · ')+(exercises.length>3?` · +${exercises.length-3} más`:'');};
  const latestHistoryDate=()=>agendaHistory?.data?.sessions.map(session=>session.date).sort().at(-1);
  const weekStart=date=>addDays(date,-((new Date(`${date}T12:00:00Z`).getUTCDay()+6)%7));
  function browseHistory(date){historyBrowse={start:weekStart(date),selected:date};}
  function loadAgendaHistory(){
    if(!services.serverHistory||agendaHistory)return;
    agendaHistory={status:'loading'};
    const originalWeek=state.week[0]?.date;
    services.serverHistory.load().then(result=>{
      if(destroyed)return;
      agendaHistory=result;
      if(view==='week'&&!showPlan){
        const last=latestHistoryDate();
        const noLocalPlan=state.week.every(day=>day.displayPlaceholder||!day.exercises.length);
        const noHistoryThisWeek=state.week.every(day=>!historySessionsFor(day.date).length);
        if(last&&state.week[0]?.date===originalWeek&&noLocalPlan&&noHistoryThisWeek&&!historyBrowse)browseHistory(last);
        render();
      }
    }).catch(()=>{if(!destroyed){agendaHistory={status:'unavailable'};if(view==='week'&&!showPlan)render();}});
  }
  let referenceCataloguePromise=null,referenceCatalogueStamp=null;
  function referenceCatalogue(){
    const stamp=persistence?.library?.publicationStamp?.();
    if(referenceCataloguePromise&&stamp===referenceCatalogueStamp)return referenceCataloguePromise;
    referenceCatalogueStamp=stamp;
    const fetcher=services.fetch??window.fetch?.bind(window);
    const request=Promise.resolve().then(()=>{if(!fetcher||!persistence?.library?.inspect)throw new Error('Biblioteca no disponible');return fetcher('/exercise-library.json');}).then(response=>{if(!response.ok)throw new Error('Biblioteca no disponible');return response.json();}).then(entries=>persistence.library.inspect(entries)).catch(()=>{if(referenceCataloguePromise===request)referenceCataloguePromise=null;return null;});
    referenceCataloguePromise=request;
    return request;
  }
  let libraryExerciseId = null;
  let toastElement = null;
  function listen(target, type, handler, options) {
    target.addEventListener(type, handler, options);
    listeners.push(() => target.removeEventListener(type, handler, options));
  }
  function scheduleTimeout(callback, delay) {
    const id = timers.setTimeout(() => { timeouts.delete(id); if (!destroyed) callback(); }, delay);
    timeouts.add(id);
    return id;
  }
  function cancelTimeout(id) { if (id !== undefined) { timers.clearTimeout(id); timeouts.delete(id); } }
  function revokeUrl(url) { window.URL.revokeObjectURL(url); objectUrls.delete(url); }
  const KEY = 'xgym-prototype-v1';
  const RECOVERY_KEY = `${KEY}-recovery`;
  const defaults = { name: services.localAccess?.name?.slice(0,40) || DEFAULT_PROFILE_NAME, days: 3, minutes: 45, place: 'gym', goal: 'strength' };
  function normalizeState(saved) {
    return normalizeLegacyState(saved);
  }
  const monday = (offset = 0) => { const d = new Date(now()); d.setDate(d.getDate() - ((d.getDay() + 6) % 7) + offset * 7); return dateISO(d); };
  const dateISO = d => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
  const clone = value => JSON.parse(JSON.stringify(value));
  function initialState() { return { profile: { ...defaults }, week: createWeek(defaults, monday()), history: [], selectedDay: 0 }; }
  const displayedState=persistence?.workouts?.currentState()??persistence?.initialState;
  let state = displayedState ? normalizeState(structuredClone(displayedState)) : initialState();
  const existingProtectedView=Boolean(services.localAccess?.protected&&displayedState&&!persistence?.initialError);
  let saveStatus = persistence&&!existingProtectedView ? 'pending' : 'confirmed';
  let saveSequence = 0;
  let restorePreview = null;
  let recoveryOnly = false;
  let storageError = false;
  let recoveryRaw = null;
  let writesBlocked = false;
  let savedRaw;
  if (persistence) { storageError = Boolean(persistence.initialError); }
  else try { savedRaw = storage.getItem(KEY); } catch { storageError = true; writesBlocked = true; }
  if (savedRaw !== undefined) {
    try { recoveryRaw = storage.getItem(RECOVERY_KEY); } catch { storageError = true; writesBlocked = true; }
    if (savedRaw !== null) {
      try { state = normalizeState(JSON.parse(savedRaw)); }
      catch {
        const previousBackup = recoveryRaw;
        recoveryRaw = savedRaw;
        // Never replace the original until its exact bytes have a durable backup.
        if (!writesBlocked) {
          try {
            if (previousBackup !== null && previousBackup !== savedRaw) writesBlocked = true;
            else storage.setItem(RECOVERY_KEY, savedRaw);
          } catch { storageError = true; writesBlocked = true; }
        }
      }
    }
  }
  let view = persistence?.navigation ? 'home' : 'week';
  let shell;
  let modal = null;
  let toastTimer;
  let sessionOrigin='week';
  let modalReturnFocus=null;
  let modalScroll=0;
  let restAlertedFor=null;
  const restObservations=new Map();
  let audioContext=null;
  const workouts=persistence?.workouts;
  const operationId=()=>window.crypto.randomUUID();
  function workoutRun(operation,after,{redraw=true}={}) {
    const sequence=++saveSequence;saveStatus='pending';refreshSaveStatus();
    return Promise.resolve(operation).then(()=>{
      if(destroyed||sequence!==saveSequence)return;
      state=normalizeState(workouts.currentState());saveStatus='confirmed';storageError=false;
      after?.();if(redraw)render();else refreshSaveStatus();
    },error=>{if(destroyed||sequence!==saveSequence)return;saveStatus='error';storageError=true;refreshSaveStatus();toast('No se pudo guardar: '+error.message);});
  }
  function updateWorkoutView(patch){
    const d=day();Object.assign(d,patch);
    if(workouts)return workoutRun(workouts.load(d._sessionId).then(({session})=>workouts.reviseSession(persistence.ownerId,d._sessionId,patch,session.revision)));
    persist();render();
  }
  const icons = {
    library: '<rect x="3" y="3" width="18" height="18" rx="3"/><path d="m10 8 6 4-6 4z"/>',
    week: '<rect x="3" y="5" width="18" height="16" rx="3"/><path d="M16 3v4M8 3v4M3 11h18m-12 4h.01M12 15h.01M16 15h.01"/>',
    session: '<path d="m6 8 10 10M4 10l6-6m4 16 6-6M2 8l6-6m8 20 6-6"/>',
    progress: '<path d="M4 20V10m8 10V4m8 16v-7M2 21h20"/>',
    profile: '<circle cx="12" cy="8" r="4"/><path d="M4 22v-3a8 8 0 0 1 16 0v3"/>',
    arrow: '<path d="M4 12h16m-6-6 6 6-6 6"/>',
    check: '<path d="m5 12 4 4L19 6"/>',
    clock: '<circle cx="12" cy="12" r="9"/><path d="M12 7v5l3 2"/>',
    tune: '<path d="M4 7h16M4 17h16"/><circle cx="9" cy="7" r="3"/><circle cx="15" cy="17" r="3"/>',
    close: '<path d="m6 6 12 12M6 18 18 6"/>',
    plus: '<path d="M12 5v14M5 12h14"/>',
    play: '<path d="m9 5 11 7-11 7z"/>',
  };
  // Navigation icons use the original Uicons artwork as masks so they inherit the current theme.
  const navIcons = {
    home: new URL('./assets/xgym/iconos/icono-inicio.svg', import.meta.url).href,
    week: new URL('./assets/xgym/iconos/icono-calendario.svg', import.meta.url).href,
    session: new URL('./assets/xgym/iconos/icono-play.svg', import.meta.url).href,
    library: new URL('./assets/xgym/iconos/icono-rutinas.svg', import.meta.url).href,
    progress: new URL('./assets/xgym/iconos/icono-progreso.svg', import.meta.url).href,
    profile: new URL('./assets/xgym/iconos/icono-perfil.svg', import.meta.url).href,
    settings: new URL('./assets/xgym/iconos/icono-ajustes.svg', import.meta.url).href,
    more: new URL('./assets/xgym/iconos/icono-menu.svg', import.meta.url).href,
    personal: new URL('./assets/xgym/iconos/icono-nota.svg', import.meta.url).href,
    health: new URL('./assets/xgym/iconos/icono-favorito.svg', import.meta.url).href,
    emotions: new URL('./assets/xgym/iconos/icono-favorito.svg', import.meta.url).href,
    modes: new URL('./assets/xgym/iconos/icono-comodines.svg', import.meta.url).href,
  };
  icons.comodines = '<path d="m12 2.8 2.8 5.7 6.3.9-4.5 4.4 1.1 6.2-5.7-3-5.7 3 1.1-6.2-4.5-4.4 6.3-.9z"/>';
  const icon = (name, cls = '') => `<svg class="icon ${cls}" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${icons[name] || icons.session}</svg>`;
  const navIcon = name => navIcons[name]
    ? navIconMarkup(navIcons[name])
    : icon(name === 'body' ? 'comodines' : name);

  const num = (value, min, max) => Math.min(max, Math.max(min, Number(value) || 0));
  const day = () => state.week[state.selectedDay] || state.week[0];
  const trainingDays = () => state.week.filter(d => d.exercises.length&&!['rest','skipped'].includes(d.planStatus));
  const nextMonday = () => { const start = state.week[0]?.date; const d = start ? new Date(`${start}T12:00:00`) : new Date(now()); d.setDate(d.getDate() + 7); return dateISO(d) > monday(1) ? dateISO(d) : monday(1); };
  const doneCount = d => d?.exercises.reduce((n, e) => n + e.sets.filter(s => s.done).length, 0) || 0;
  const totalSets = d => d?.exercises.reduce((n, e) => n + e.sets.length, 0) || 0;
  const progress = d => totalSets(d) ? Math.round(doneCount(d) / totalSets(d) * 100) : 0;
  const fmtDate = (date, opts = { day: 'numeric', month: 'long' }) => new Date(`${date}T12:00:00`).toLocaleDateString('es-ES', opts);
  const clock = seconds => `${String(Math.floor(seconds / 60)).padStart(2, '0')}:${String(Math.floor(seconds % 60)).padStart(2, '0')}`;
  const elapsed = d => (d?.elapsed || 0) + (d?.startedAt ? Math.max(0, Math.floor((now() - d.startedAt) / 1000)) : 0);
  const sessionStarted = d => Boolean(doneCount(d) || d?.timerStarted || d?.startedAt || elapsed(d));
  const saveLabel = () => saveStatus === 'pending' ? 'Guardando…' : saveStatus === 'error' ? 'Sin guardar · descarga una copia' : 'Guardado en este dispositivo';
  function refreshSaveStatus() {
    if (destroyed) return;
    for (const el of root.querySelectorAll('[data-save-status]')) { el.textContent = saveLabel(); el.dataset.saveStatus = saveStatus; }
    for (const el of root.querySelectorAll('[data-persisted-copy]')) el.textContent = saveStatus === 'confirmed' ? 'Tu trabajo queda guardado en este dispositivo.' : 'La sesión está en pantalla. ' + saveLabel();
    const warning = root.querySelector('[data-storage-warning]');
    if (warning) { warning.hidden = !storageError; warning.textContent = 'No se han podido guardar los cambios. Conserva esta ventana y descarga el trabajo actual antes de salir. Si hubo cambios desde otra ventana, recarga solo después de descargar tu trabajo.'; }
  }
  function persist() {
    if (persistence && recoveryOnly) { saveStatus = 'error'; storageError = true; refreshSaveStatus(); return Promise.resolve(); }
    if (persistence) {
      const sequence = ++saveSequence; saveStatus = 'pending'; refreshSaveStatus();
      return persistence.save(state).then(() => {
        if (destroyed || sequence !== saveSequence) return;
        saveStatus = 'confirmed'; storageError = false; refreshSaveStatus();
      }, () => {
        if (destroyed || sequence !== saveSequence) return;
        saveStatus = 'error'; storageError = true; refreshSaveStatus();
      });
    }
    if (writesBlocked) return;
    try { storage.setItem(KEY, JSON.stringify(state)); } catch { storageError = true; }
  }
  function recoveryNotice() {
    if (persistence) return `<section class="soft-note recovery-notice" data-storage-warning role="alert" ${storageError ? '' : 'hidden'}>No se han podido guardar los cambios. Descarga el trabajo actual antes de salir.</section>${persistence.attention ? '<section class="soft-note recovery-notice" role="alert">Hay datos heredados corruptos o versiones diferentes. Conservamos ambas fuentes y todas las variantes recuperables. Revisa y descarga los originales en Mi perfil antes de tomar decisiones.</section>' : ''}`;

    if (recoveryRaw !== null) return `<section class="soft-note recovery-notice" role="alert"><strong>Hay datos locales que no hemos podido recuperar.</strong><p>Tu plan actual está disponible. Conservamos los datos originales para que puedas descargarlos.${writesBlocked ? ' No sustituiremos los datos guardados; los cambios de esta visita solo están en memoria.' : storageError ? ' La copia original está guardada, pero no se han podido guardar los últimos cambios.' : ' La copia original sigue guardada en este navegador.'}</p><button class="text-button" data-action="export-recovery">Descargar datos originales ${icon('arrow')}</button></section>`;
    return storageError ? '<section class="soft-note recovery-notice" role="alert">No se puede acceder al almacenamiento local o guardar tus cambios. Descarga tus datos desde Mi perfil antes de salir.</section>' : '';
  }
  function download(raw, filename) {
    try {
      const url = window.URL.createObjectURL(new window.Blob([raw], { type: 'application/json' }));
      objectUrls.add(url);
      const a = document.createElement('a'); a.href = url; a.download = filename; a.click();
      scheduleTimeout(() => revokeUrl(url), 1000); toast('Tus datos se han descargado.');
    } catch { toast('No se ha podido descargar. Vuelve a intentarlo antes de salir.'); }
  }
  function toast(message) { cancelTimeout(toastTimer); toastElement?.remove(); const el = document.createElement('div'); toastElement = el; el.className = 'toast'; el.setAttribute('role', 'status'); el.textContent = message; root.append(el); toastTimer = scheduleTimeout(() => { el.remove(); if (toastElement === el) toastElement = null; }, 4200); }
  function heading(kicker, title, description = '') { return `<div class="page-heading"><div><div class="eyebrow">${kicker}</div><h1>${title}</h1>${description ? `<p>${description}</p>` : ''}</div><span class="today-label">${new Date(now()).toLocaleDateString('es-ES', { weekday: 'long', day: 'numeric', month: 'short' })}</span></div>`; }
  function nav(explore=false) {
    const entries=explore
      ? destinations.filter(([id])=>!shell.tabs.includes(id))
      : shell.tabs.map(id=>destinations.find(destination=>destination[0]===id));
    return entries.map(([key,label])=>`<button class="nav-item ${view===key?'active':''}" data-action="navigate" data-view="${key}" ${view===key?'aria-current="page"':''}>${navIcon(key)}<span>${label}</span></button>`).join('');
  }
  function captureFocus() {
    const active=document.activeElement;
    if(!root.contains(active)||active.closest('dialog'))return null;
    const names=['id','name','data-action','data-view','data-theme','data-mode','data-index','data-history-date','data-step','data-field','data-exercise','data-set','data-widget-move','data-direction'];
    const attributes=names.filter(name=>active.hasAttribute(name)).map(name=>[name,active.getAttribute(name)]);
    const region=['.sidebar','.bottom-nav','.shell-toolbar','.week-days','.week-rows'].find(selector=>active.closest(selector));
    return {tag:active.tagName.toLowerCase(),attributes,region,scrollTop:region?active.closest(region).scrollTop:0, emotionElement:active.closest('#emotion-view')?active:null, selection:typeof active.selectionStart==='number'?[active.selectionStart,active.selectionEnd,active.selectionDirection]:null};
  }
  function restoreFocus(saved) {
    if(!saved||modal)return;
    if(saved.emotionElement && root.contains(saved.emotionElement)){saved.emotionElement.focus({preventScroll:true});if(saved.selection)saved.emotionElement.setSelectionRange(...saved.selection);return;}
    const container=saved.region?root.querySelector(saved.region):root;
    const candidate=saved.attributes.length?[...container?.querySelectorAll(saved.tag)??[]].find(element=>saved.attributes.every(([name,value])=>element.getAttribute(name)===value)):null;
    if(saved.region&&container)container.scrollTop=saved.scrollTop;
    candidate?.focus({preventScroll:true});
    if(!candidate||document.activeElement!==candidate)root.querySelector('#main-content')?.focus({preventScroll:true});
  }
  let emotionView=null, emotionTarget=null;
  const emotionDraftState={};
  const clearEmotionDraft=()=>{emotionDraftState.version=(emotionDraftState.version??0)+1;emotionDraftState.dirty=false;emotionDraftState.draft=null;};
  function render() {
    const focused=captureFocus();
    library?.destroy(); library = null;
    planningView?.destroy(); planningView = null;
    bodyView?.destroy(); bodyView = null;
    healthView?.destroy({preserveDrafts: true}); healthView = null;
    personalView?.destroy(); personalView = null;
    statsView?.destroy(); statsView = null;
    if(view==='emotions' && emotionTarget) {emotionView?.prepareDetach();emotionTarget.remove();}
    else {emotionView?.destroy(); emotionView=null; emotionTarget=null;}
    root.innerHTML = `<aside class="sidebar"><a href="#" class="brand" data-action="home" aria-label="XGym inicio">xGym</a><nav aria-label="Favoritos" data-favorite-tabs>${nav()}</nav><div class="sidebar-explore-label">EXPLORAR</div><nav aria-label="Otros destinos">${nav(true)}</nav><div class="sidebar-bottom"><div class="account"><span class="avatar">${esc(state.profile.name?.slice(0, 1) || 'T')}</span><div><strong>${esc(state.profile.name || 'Tu perfil')}</strong><small data-save-status="${saveStatus}">${saveLabel()}</small></div></div></div></aside><main class="main" id="main-content" tabindex="-1" data-screen="${view}"><div class="app-chrome"><div class="mobile-header"><a href="#" class="brand" data-action="home">xGym</a>${shell.tabs.includes('body')?'':`<button class="mobile-comodines" data-action="navigate" data-view="body">${navIcon('body')} Comodines</button>`}<span class="local-badge"><i></i> <span data-save-status="${saveStatus}">${saveLabel()}</span></span></div>${view === 'emotions' ? '' : shell.toolbar()}</div>${recoveryNotice()}${view === 'week' ? (showPlan && persistence?.planning ? '<section id="planning-view"></section>' : weekView()) : view === 'session' ? sessionView() : view === 'progress' ? progressView() : view === 'library' ? `<div class="page-heading"><h1>Biblioteca de ejercicios</h1></div><section id="video-library" aria-label="Biblioteca de ejercicios"></section>` : view === 'profile' ? profileView() : view === 'emotions' ? (persistence?.emotions ? '<section id="emotion-view"></section>' : '<section class="empty-state"><h1>Emociones</h1><p>No se pueden cargar tus emociones porque el almacenamiento no está disponible.</p></section>') : view === 'personal' ? '<section id="personal-view"></section>' : view === 'health' && persistence?.health ? '<div id="health-view"></div>' : ['body','modes'].includes(view) ? '<section id="body-view"></section>' : shell.view(view)}${view === 'emotions' ? shell.toolbar() : ''}<footer class="footnote">XGYM · PLANIFICACIÓN LOCAL <span>${services.localAccess?.protected?'Cuenta local cifrada · Sin sincronización':'Datos locales · Sin cuenta ni sincronización'}${storageError ? ' · No se ha podido guardar' : ''}</span></footer></main><nav class="bottom-nav" aria-label="Navegación móvil">${nav()}</nav><div id="modal-root">${modalMarkup()}</div>`;
    if (view === 'session' && modal?.type !== 'detail' && persistence?.planning?.trainingHistory && workouts && day()?.exercises.length) {
      const selected=day(), cutoff=[selected.date,dateISO(new Date(now()))].sort()[0];
      const selectedId=selected._sessionId, referenceSequence=saveSequence;
      referenceCatalogue().then(source=>persistence.planning.trainingHistory(cutoff,source).then(exposures=>({source,exposures}))).then(({source,exposures})=>{
        if(destroyed||saveSequence!==referenceSequence||view!=='session'||day()?._sessionId!==selectedId)return;
        selected.exercises.forEach((exercise,index)=>{
          const slot=root.querySelector(`[data-exercise-card="${index}"] [data-exercise-reference]`);
          if(slot)slot.textContent=legacyEngine.recommend(exercise,{exposures,asOfDate:cutoff,exerciseId:source?resolveLibraryExerciseId(exercise.id,source.exercises,source.mappings??[]):persistence.library?.resolveExerciseId(exercise.id)??null}).message;
        });
      }).catch(()=>{if(!destroyed&&view==='session'&&day()?._sessionId===selectedId)root.querySelectorAll('[data-exercise-reference]').forEach(slot=>{slot.textContent='No se pudo consultar la referencia comparable.';});});
    }
    if (toastElement) root.append(toastElement);
    if (view === 'week' && showPlan && persistence?.planning) planningView=mountPlan(root.querySelector('#planning-view'),{
      context:planningContext,planning:persistence.planning,serverHistory:services.serverHistory,library:persistence.library,fetch:services.fetch,state,
      onState:(updated,options={})=>{if(destroyed)return;state=normalizeState(updated);if(options.close)showPlan=false;saveStatus='confirmed';render();},
      onSession:updated=>{if(destroyed)return;sessionOrigin='plan';state=normalizeState(updated);view='session';showPlan=false;saveStatus='confirmed';render();},
    });
    if (view === 'emotions' && persistence?.emotions) {
      const slot=root.querySelector('#emotion-view');
      if(emotionTarget) slot.replaceWith(emotionTarget);
      else {emotionTarget=slot;emotionView=mountEmotions(slot,{emotions:persistence.emotions,ownerId:persistence.ownerId,now,timeZone:services.timeZone??Intl.DateTimeFormat().resolvedOptions().timeZone,draftState:emotionDraftState});}
    }
    if (view === 'personal' && persistence?.personal) personalView=mountPersonal(root.querySelector('#personal-view'),{personal:persistence.personal,ownerId:persistence.ownerId,persistence,draftStore:personalDrafts,busyStore:personalBusy,draftVersions:personalDraftVersions,onDraftChange:(key,dirty)=>{if(!destroyed){if(dirty)personalUnsaved.add(key);else personalUnsaved.delete(key);}},onWriteSettled:result=>{if(!destroyed)personalView?.settle(result);},onRestore:async updated=>{if(destroyed)return;clearEmotionDraft();if(!updated){saveSequence++;recoveryOnly=true;saveStatus='error';storageError=true;view='profile';render();personalDrafts.clear();personalDraftVersions.clear();personalBusy.clear();personalUnsaved.clear();toast('La copia se restauró, pero no se pudo mostrar. Descarga la copia anterior desde Mi perfil para recuperarla. No sobrescribiremos los datos restaurados con esta vista.');return;}state=normalizeState(updated);recoveryOnly=false;saveStatus='confirmed';storageError=false;const refreshed=await shell.refresh({reset:true});if(destroyed)return;render();personalDrafts.clear();personalDraftVersions.clear();personalBusy.clear();personalUnsaved.clear();toast(refreshed?'Copia restaurada. Conservamos una copia anterior.':'Copia restaurada, pero no se pudo actualizar la navegación.');}});
    if (view === 'health' && persistence?.health) healthView=mountHealth(root.querySelector('#health-view'),{health:persistence.health,ownerId:persistence.ownerId,now,timeZone:services.timeZone,draftState:healthDraftState});
    if (['body','modes'].includes(view)) bodyView=mountBody(root.querySelector('#body-view'),{body:persistence?.body,ownerId:persistence?.ownerId,profile:state.profile,library:persistence?.library,planning:persistence?.planning,mode:view==='modes',fetch:services.fetch??window.fetch?.bind(window),onState:updated=>{if(!destroyed&&updated){state=normalizeState(updated);saveStatus='confirmed';}}});
    if (view === 'progress' && persistence?.stats) statsView=mountProgress(root.querySelector('#stats-view'),{stats:persistence.stats,ownerId:persistence.ownerId,serverHistory:services.serverHistory,fetcher:services.fetch ?? window.fetch?.bind(window),onSaved:()=>{if(workouts)state=normalizeState(workouts.currentState());}});
    if (view === 'library') library = mountLibrary(root.querySelector('#video-library'), {fetch: services.fetch, library:services.library ?? persistence?.library, exerciseId:libraryExerciseId});
    if (modal) { const dialog = root.querySelector('dialog'); dialog.showModal(); dialog.querySelector('button, input, select')?.focus(); }
    restoreFocus(focused);repaintClock();shell.paintOffline();
    if(view==='week'&&!showPlan)loadAgendaHistory();
  }
  function historyControls(){
    if(!services.serverHistory)return '';
    const last=latestHistoryDate();
    return `<section class="agenda-history-controls" aria-label="Historial del servidor"><div class="agenda-history-copy">${serverHistoryStatus(agendaHistory??{status:'loading'})}${last?`<p class="agenda-history-last">Último: ${fmtDate(last,{day:'numeric',month:'short',year:'numeric'})}</p>`:''}</div>${last?`<div class="week-actions"><button class="button button-dark" data-action="week-history-latest">Último entrenamiento</button>${persistence?.planning?'<button class="button button-outline" data-action="week-history-calendar">Calendario histórico</button>':''}</div>`:''}</section>`;
  }
  function historyMeasure(value,unit){
    return value===null||value===undefined?'Sin datos':`${esc(value)} ${unit}`;
  }
  function historyVolume(sets){
    let total=0,known=false;
    for(const set of sets){
      const reps=set.actual?.reps??set.reps,kg=set.actual?.kg??set.kg;
      if(typeof reps==='number'&&Number.isFinite(reps)&&typeof kg==='number'&&Number.isFinite(kg)){total+=reps*kg;known=true;}
    }
    return known?total:null;
  }
  function historyExerciseSets(exercise){
    return Array.isArray(exercise?.sets)?exercise.sets:[];
  }
  function historyDetail(sessions){
    if(!sessions.length)return '';
    return `<section class="agenda-history-detail" data-agenda-history-detail aria-label="Ejercicios realizados">${sessions.map(session=>{
      const exercises=historyExercises([session]);
      const sets=exercises.flatMap(historyExerciseSets);
      const volume=historyVolume(sets);
      const title=session.presentation?.title??session.legacyDay?.title??'Entrenamiento Harbiz';
      const date=fmtDate(session.date,{weekday:'long',day:'numeric',month:'long'});
      return `<article class="agenda-history-session">
        <header class="agenda-history-session-head">
          <div class="agenda-history-session-title">
            <p class="agenda-history-date">${esc(date)}</p>
            <h2>${esc(title)}</h2>
            <p class="agenda-history-meta">Harbiz · Historial del servidor · Solo lectura</p>
          </div>
          <dl class="agenda-history-summary">
            <div><dt>Ejercicios</dt><dd>${exercises.length}</dd></div>
            <div><dt>Series</dt><dd>${sets.length}</dd></div>
            ${volume!==null?`<div><dt>Volumen parcial</dt><dd>${esc(volume)} kg</dd></div>`:''}
          </dl>
        </header>
        <div class="agenda-history-exercises">
          ${exercises.map(exercise=>{
            const exerciseSets=historyExerciseSets(exercise);
            return `<article class="agenda-history-exercise">
              <figure class="agenda-history-cover">${coverArtwork(exercise.name)}</figure>
              <div class="agenda-history-exercise-body">
                <header><h3>${esc(exercise.name)}</h3><span>${exerciseSets.length} ${exerciseSets.length===1?'serie':'series'}</span></header>
                <ol class="agenda-history-set-list">${exerciseSets.map((set,index)=>`<li><span class="set-index">S${index+1}</span><span>${historyMeasure(set.actual?.reps??set.reps,'repeticiones')}</span><span>${historyMeasure(set.actual?.kg??set.kg,'kg')}</span></li>`).join('')}</ol>
              </div>
            </article>`;
          }).join('')||'<p class="history-empty-inline">Sin series informadas.</p>'}
        </div>
      </article>`;
    }).join('')}</section>`;
  }
  function historyWeekView(){
    const dates=Array.from({length:7},(_,i)=>addDays(historyBrowse.start,i));
    const tiles=dates.map(date=>{
      const completed=historySessionsFor(date).length>0;
      return `<button class="day-tile ${date===historyBrowse.selected?'selected':''} ${completed?'complete':''}" data-action="history-select-day" data-history-date="${date}" aria-pressed="${date===historyBrowse.selected}" aria-label="${fmtDate(date,{weekday:'long',day:'numeric',month:'long'})} · ${completed?'Entrenamiento realizado':'Sin registros'}"><span>${fmtDate(date,{weekday:'short'}).replace('.','')}</span><strong>${fmtDate(date,{day:'2-digit'})}</strong><small>${completed?icon('check'):'—'}</small></button>`;
    }).join('');
    const rows=dates.map(date=>{
      const sessions=historySessionsFor(date),names=historyNames(sessions);
      return `<button class="${sessions.length?'has-history':''}" data-action="history-select-day" data-history-date="${date}" aria-pressed="${date===historyBrowse.selected}"><span><strong>${fmtDate(date,{weekday:'long'})}</strong><small>${fmtDate(date,{day:'numeric',month:'short'})}</small></span><span class="week-row-session"><strong>${sessions.length?'Completada · Harbiz':'Sin registros'}</strong>${names?`<small>${esc(names)}</small>`:''}</span>${icon('arrow')}</button>`;
    }).join('');
    const selected=historySessionsFor(historyBrowse.selected);
    const empty=`<section class="agenda-history-empty"><span class="agenda-history-empty-icon" aria-hidden="true">${icon('clock')}</span><h2>Sin entrenamientos este día</h2><p>Sin registros del servidor en esta fecha. Elige otro día de la semana o cambia de semana.</p></section>`;
    return `<section class="week-scene week-history-mode"><header class="week-greeting agenda-history-heading"><div><p class="eyebrow">Mi agenda</p><h1>Historial de entrenamientos</h1></div><button class="text-button" data-action="week-history-back">Volver al plan</button></header>${historyControls()}<div class="week-period"><button class="button button-light" data-action="history-week-shift" data-step="-1" aria-label="Semana anterior">‹</button><strong class="week-range">${fmtDate(dates[0])} – ${fmtDate(dates.at(-1),{day:'numeric',month:'long',year:'numeric'})}</strong><button class="button button-light" data-action="history-week-shift" data-step="1" aria-label="Semana siguiente">›</button></div><div class="week-days">${tiles}</div>${selected.length?historyDetail(selected):empty}<div class="week-rows" aria-label="Días de la semana">${rows}</div></section>`;
  }
  function weekView() {
    if(historyBrowse)return historyWeekView();
    const completed = state.week.filter(d => d.status === 'completed').length;
    const selected = day();
    const days = state.week.map((d, i) => `<button data-action="select-day" data-index="${i}" class="day-tile ${i === state.selectedDay ? 'selected' : ''} ${d.status === 'completed'||historySessionsFor(d.date).length ? 'complete' : ''}" aria-pressed="${i === state.selectedDay}"><span>${fmtDate(d.date, { weekday: 'short' }).replace('.', '')}</span><strong>${fmtDate(d.date, { day: '2-digit' })}</strong><small>${d.status === 'completed'||historySessionsFor(d.date).length ? icon('check') : d.exercises.length ? `<i class="day-dot"></i>` : `<span class="rest-dash">—</span>`}</small></button>`).join('');
    const dateOptions = {day: 'numeric', month: 'long'};
    const range = selected ? `${fmtDate(state.week[0].date, dateOptions)} – ${fmtDate(state.week.at(-1).date, dateOptions)}` : '';
    const status = d => d.displayPlaceholder ? 'Sin datos'
      : d.status === 'completed' ? 'Completada'
      : d.planStatus === 'rest' ? 'Descanso'
      : d.planStatus === 'skipped' ? 'Omitida'
      : d.exercises.length ? 'Entrenamiento' : 'Recuperación';
    const rows = state.week.map((d, i) => `<button data-action="select-day" data-index="${i}" aria-pressed="${i === state.selectedDay}">
      <span><strong>${fmtDate(d.date, {weekday: 'long'})}</strong><small>${fmtDate(d.date, {day: 'numeric', month: 'short'})}</small></span>
      <span class="week-row-session"><strong>${esc(d.displayPlaceholder&&historySessionsFor(d.date).length?'Completada · Harbiz':d.displayPlaceholder ? 'Sin planificación' : d.title)}</strong><small>${status(d)}${d.exercises.length?` · ${esc(d.exercises.slice(0,3).map(e=>e.name).join(' · '))}${d.exercises.length>3?` · +${d.exercises.length-3} más`:''}`:''}${historySessionsFor(d.date).length?` · Harbiz: ${esc(historyNames(historySessionsFor(d.date)))}`:''}</small></span>
      ${icon('arrow')}</button>`).join('');
    const action = !selected ? '' : selected.displayPlaceholder ? 'Ver día sin planificación'
      : !selected.exercises.length ? 'Ver día de recuperación'
      : selected.status === 'completed' ? 'Ver mi sesión'
      : doneCount(selected) ? 'Continuar sesión' : 'Empezar a entrenar';
    return `<section class="week-scene">
      <header class="week-greeting"><p class="eyebrow">Mi agenda</p><h1>Programa tu semana</h1></header>
      ${historyControls()}
      <div class="week-period">${selected && workouts && persistence?.planning ? '<button class="button button-light" data-action="week-shift" data-step="-1" aria-label="Semana anterior">‹</button>' : ''}
      <strong class="week-range">${range}</strong>
      ${selected && workouts && persistence?.planning ? '<button class="button button-light" data-action="week-shift" data-step="1" aria-label="Semana siguiente">›</button>' : ''}</div>
      <div class="week-days">${days}</div>
      <div class="week-rows" aria-label="Días de la semana">${rows}</div>
      ${selected ? `<article class="featured-session">
        <h2>${esc(selected.title)}</h2>
        <p>${status(selected)}${selected.exercises.length ? ` · ${selected.plannedMinutes ?? state.profile.minutes} min · ${selected.exercises.length} ejercicios` : ''}</p>
        ${selected.exercises.length?`<ul class="agenda-planned-exercises">${selected.exercises.map(exercise=>`<li>${esc(exercise.name)}</li>`).join('')}</ul>`:''}
        <div class="week-actions">
          <button class="button button-dark" data-action="navigate" data-view="session">${action}</button>
          <button class="button button-outline" data-action="adapt">Adaptar mi sesión</button>
        </div></article>` : '<div class="empty-state">Configura tu perfil para crear una semana.</div>'}
      ${selected?historyDetail(historySessionsFor(selected.date)):""}
      <div class="week-summary"><span>${completed} de ${trainingDays().length} sesiones completadas</span>
      <div class="week-progress" aria-label="Progreso semanal"><div style="width:${trainingDays().length ? completed / trainingDays().length * 100 : 0}%"></div></div></div>
      ${persistence?.planning ? '<button class="button button-outline" data-action="plan-open">Planificar · calendario, bloques y rutinas</button>' : ''}
    </section>`;
  }
  function sessionView() {
    const d = day();
    if (!d) return heading('TU ESPACIO', 'Todavía no hay sesión.');
    if (d.displayPlaceholder) return `${heading('TU ESPACIO', 'Sin planificación.', fmtDate(d.date))}<section class="empty-state"><h2>No hay sesión planificada.</h2><p>Puedes revisar tu calendario para esta fecha.</p><button class="button button-dark" data-action="navigate" data-view="week">Ver mi semana ${icon('arrow')}</button></section>`;
    if (!d.exercises.length || ['rest','skipped'].includes(d.planStatus)) return `${heading('RECUPERAR TAMBIÉN CUENTA', 'Baja el ritmo.<br><span>Sigue sumando.</span>', fmtDate(d.date))}<section class="empty-state"><div class="empty-icon">${icon('clock')}</div><h2>${d.planStatus === 'skipped' ? 'Sesión omitida.' : 'Hoy toca recuperación.'}</h2><p>Reserva espacio para descansar. Vuelve a tu semana para elegir tu próxima sesión.</p><button class="button button-dark" data-action="navigate" data-view="week">Ver mi semana ${icon('arrow')}</button></section>`;
    const activeExercise = d.workoutView === 'focus' ? d.exerciseIndex ?? 0 : 0;
    return `<h1 class="sr-only">${esc(d.title)}</h1><div class="session-toolbar">
      <strong class="session-focus-name">${esc(d.exercises[activeExercise]?.name ?? '')} · ${activeExercise + 1} de ${d.exercises.length}</strong>
      ${exerciseGuide(d.exercises[activeExercise]?.name)}
      <div class="timer-display"><span data-timer>${clock(elapsed(d))}</span><small>Tiempo de sesión</small></div>
      <div class="session-toolbar-actions">
        ${d.restTimer ? '<button class="button button-small button-light" data-action="rest-open">Reabrir descanso</button>' : ''}
        ${d.status !== 'completed' ? `<button class="button button-small button-light" data-action="timer">${d.startedAt ? 'Pausar' : elapsed(d) ? 'Reanudar' : 'Iniciar tiempo'}</button><button class="button button-small button-light" data-action="adapt">${icon('tune')} Adaptar</button>` : `<span class="completed-label" data-save-status="${saveStatus}">${saveLabel()}</span>`}
      </div></div>${workoutControls(d,state.selectedDay,state.week.length,{origin:sessionOrigin==='plan'?`calendario ${planningContext.mode==='month'?'mensual':'semanal'}`:sessionOrigin==='home'?'Inicio':'Mi semana',previousDate:state.week[state.selectedDay-1]?.date,nextDate:state.week[state.selectedDay+1]?.date})}<div class="session-progress"><span>${doneCount(d)} de ${totalSets(d)} series registradas</span><strong>${progress(d)}%</strong><div><i style="width:${progress(d)}%"></i></div></div><div class="exercise-list">${d.exercises.map((e, i) => (d.workoutView==='focus'&&i!==(d.exerciseIndex??0))?'':exerciseCard(e, i, d.status === 'completed')).join('')}</div><div class="session-bottom"><p ${d.status === 'completed' ? 'data-persisted-copy' : ''}>${d.status === 'completed' ? (saveStatus === 'confirmed' ? 'Tu trabajo queda guardado en este dispositivo.' : 'La sesión está en pantalla. ' + saveLabel()) : 'Escucha a tu cuerpo. Puedes registrar molestias y adaptar el plan.'}</p>${d.status !== 'completed' ? '<button class="button button-dark" data-action="finish">Terminar sesión '+icon('check')+'</button>' : '<button class="button button-dark" data-action="navigate" data-view="progress">Ver mi progreso '+icon('arrow')+'</button>'}</div>`;
  }
  function exerciseCard(e, i, locked) {
    const rec = persistence?.planning?.trainingHistory && workouts ? {message:'Buscando ejecución comparable…'} : recommend(e);
    return `<article data-exercise-card="${i}" class="exercise-card ${e.blocked ? 'blocked' : ''}"><div class="exercise-heading"><span class="exercise-number">${String(i + 1).padStart(2, '0')}</span><div><div class="mini-label">${esc(e.group || 'FUERZA')} · ${e.rest} S DESCANSO</div><h2>${esc(e.name)}</h2></div><button class="exercise-detail" data-action="detail" data-index="${i}" aria-label="Ver detalles de ${esc(e.name)}">${icon('play')}<span>Ejercicio</span></button></div>${e.blocked ? '<div class="blocked-notice">Movimiento pausado por molestias. Conservamos las series ya registradas.</div>' : ''}<div class="sets-table"><div class="set-row set-header"><span>SERIE</span><span>REPETICIONES</span><span>PESO / KG</span><span>HECHA</span></div>${e.sets.map((s, j) => `${s.planned?`<div class="set-prescription" data-set-plan>Serie ${j+1} · Objetivo: ${s.planned.reps===null?'repeticiones sin prescribir':`${s.planned.reps} rep.`} · ${s.planned.kg===null?'carga sin prescribir':`${s.planned.kg} kg`}</div>`:''}<div class="set-row ${s.done ? 'set-done' : ''}"><span class="set-index">${j + 1}</span><label><span class="sr-only">Repeticiones, ${esc(e.name)}, serie ${j + 1}</span><input type="number" min="0" max="100" step="1" value="${s.reps === null ? '' : num(s.reps, 0, 100)}" data-field="reps" data-exercise="${i}" data-set="${j}" ${locked || e.blocked && !s.done ? 'disabled' : ''}></label><label><span class="sr-only">Peso en kg, ${esc(e.name)}, serie ${j + 1}</span><input type="number" min="0" max="500" step="0.5" value="${s.kg === null ? '' : num(s.kg, 0, 500)}" data-field="kg" data-exercise="${i}" data-set="${j}" ${locked || e.blocked && !s.done ? 'disabled' : ''}></label><button class="set-check ${s.done ? 'checked' : ''}" data-action="set-done" data-exercise="${i}" data-set="${j}" aria-label="Marcar serie ${j + 1} de ${esc(e.name)}" aria-pressed="${s.done}" ${locked || e.blocked && !s.done ? 'disabled' : ''}>${icon('check')}</button></div>`).join('')}</div><div class="exercise-footer"><span>${e.equipment === 'bodyweight' ? 'Peso corporal · 0 kg = sin carga añadida' : 'Registra tu carga · 0 kg = sin carga'}</span>${!locked && !e.blocked ? `<button data-action="add-set" data-index="${i}" class="text-button">${icon('plus')} Añadir serie</button>` : ''}</div>${rec.message ? `<p class="recommendation" data-exercise-reference>${esc(rec.message)}</p>` : ''}</article>`;
  }
  function progressView() {
    const history = state.history;
    const series = history.reduce((n, d) => n + doneCount(d), 0);
    const minutes = Math.round(history.reduce((n, d) => n + (d.elapsed || 0), 0) / 60);
    return `<div class="page-heading"><h1>Progreso</h1></div>${persistence?.stats ? '<div id="stats-view"></div>' : `<section class="stat-grid"><article><span class="mini-label">SESIONES COMPLETADAS</span><strong>${history.length}<i>↗</i></strong><p>Cada una cuenta.</p></article><article><span class="mini-label">SERIES REGISTRADAS</span><strong>${series}</strong><p>Trabajo que se queda contigo.</p></article><article><span class="mini-label">MINUTOS ENTRENANDO</span><strong>${minutes}</strong><p>Tiempo que te dedicas.${history.some(d=>d.origin==='harbiz')?' Hay sesiones importadas sin duración informada.':''}</p></article></section>`}<div class="section-title history-heading"><h2>Tu recorrido</h2></div>${history.length ? `<section class="history-list">${[...history].reverse().map((d, i) => `<button class="history-row" data-action="history" data-index="${history.length - 1 - i}"><span class="history-check">${icon('check')}</span><div><strong>${esc(d.title)}</strong><small>${fmtDate(d.date, { weekday: 'long', day: 'numeric', month: 'long' })} · ${esc(d.origin??'local')}</small></div><span>${doneCount(d)} series <small>${d.origin==='harbiz'?'duración sin informar':clock(d.elapsed || 0)+' min'}</small></span>${icon('arrow')}</button>`).join('')}</section>` : `<section class="empty-state"><div class="empty-icon">${icon('progress')}</div><h2>Tu primera marca está por llegar.</h2><p>Termina una sesión para empezar a ver tu recorrido aquí.</p><button class="button button-dark" data-action="navigate" data-view="week">Ir a mi semana ${icon('arrow')}</button></section>`}<div class="soft-note">Las sugerencias locales usan carga, repeticiones y frecuencia muscular objetivas. Requieren aprobación; no usan sueño, esfuerzo ni molestias y no cuentan con validación clínica.</div>`;
  }
  function profileView() {
    const p = state.profile;
    return `${heading('UN PLAN QUE ENCAJA CONTIGO', 'A tu medida.', 'Tus preferencias dan forma a las próximas semanas.')}<div class="profile-layout"><form id="profile-form" class="profile-form"><div class="section-title"><h2>Tu punto de partida</h2><span class="avatar">${esc(p.name?.slice(0, 1) || 'T')}</span></div><label class="form-label">¿Cómo te llamas?<input name="name" maxlength="40" value="${esc(p.name)}" placeholder="Tu nombre" required></label><div class="form-columns"><label class="form-label">Días por semana<select name="days">${[1, 2, 3, 4, 5, 6, 7].map(n => `<option value="${n}" ${p.days === n ? 'selected' : ''}>${n} días</option>`).join('')}</select></label><label class="form-label">Tiempo por sesión<input name="minutes" type="number" min="0" step="any" required value="${p.minutes}"></label></div><label class="form-label">¿Dónde entrenas?<select name="place"><option value="gym" ${p.place === 'gym' ? 'selected' : ''}>En el gimnasio</option><option value="home" ${p.place === 'home' ? 'selected' : ''}>En casa · sin material</option><option value="outdoor" ${p.place === 'outdoor' ? 'selected' : ''}>Exterior</option></select></label><label class="form-label">Material (separado por comas)<input name="equipment" value="${esc((p.equipment ?? []).join(', '))}"></label><label class="form-label">Restricciones declaradas (ID, patrón o músculo)<input name="restrictions" value="${esc((p.restrictions ?? []).join(', '))}"></label><label class="form-label">Tu objetivo<select name="goal"><option value="strength" ${p.goal === 'strength' ? 'selected' : ''}>Ganar fuerza</option><option value="muscle" ${p.goal === 'muscle' ? 'selected' : ''}>Desarrollar músculo</option><option value="fitness" ${p.goal === 'fitness' ? 'selected' : ''}>Moverme y sentirme mejor</option></select></label><p class="form-help">Guardar preferencias conserva tu semana actual y todas las sesiones registradas.</p><button class="button button-dark" type="submit">Guardar preferencias ${icon('check')}</button></form><aside><section class="privacy-card"><div class="eyebrow">TUS DATOS, AQUÍ</div><h2>Este espacio<br>es tuyo.</h2><p>${services.localAccess?.protected?'Esta cuenta guarda sus registros cifrados en este navegador. Desbloquéalos con su contraseña.':'Este espacio del dispositivo guarda sus registros en este navegador.'} Las copias descargadas son archivos JSON sin cifrar.</p><button class="text-button" data-action="export">Descargar mis datos ${icon('arrow')}</button>${persistence ? `<button class="text-button" data-action="export-memory">Descargar trabajo actual en pantalla ${icon('arrow')}</button><button class="text-button" data-action="export-previous">Descargar copia anterior a la última restauración</button><label class="form-label">Restaurar una copia<input type="file" accept="application/json,.json" data-restore-file></label><p class="form-help">Propietario local: ${esc(persistence.ownerId)}. Una copia de otro propietario se rechaza. Nunca se vincula a una cuenta automáticamente.</p><p class="form-help">${esc(RETENTION_POLICY)}</p>${persistence.originals.filter(s => s.raw !== null).map((s,i) => `<button class="text-button" data-action="export-original" data-index="${i}">Descargar original ${esc(s.key)}</button>`).join('')}` : ''}</section><section class="new-week-card"><h3>Un nuevo comienzo</h3><p>Crea la próxima semana con tus preferencias actuales. Las sesiones terminadas permanecen en el historial.</p><button class="button button-outline" data-action="new-week">Crear próxima semana ${icon('arrow')}</button></section></aside></div>`;
  }
  function detailVideoMarkup(exercise,request){
    if(request.videoStatus==='loading')return '<p role="status">Consultando el vídeo revisado…</p>';
    if(request.videoStatus==='unavailable')return '<div class="video-placeholder" role="status"><strong>Vídeo pendiente</strong><span>No se pudo consultar la biblioteca. El registro sigue disponible.</span></div>';
    const source=request.loadedLibrary;
    const canonicalId=source?resolveLibraryExerciseId(exercise.id,source.exercises,source.mappings??[]):persistence?.library?.resolveExerciseId(exercise.id);
    const current=(source?source.exercises:persistence?.library?.recommendable())?.find(ex=>ex.id===canonicalId);
    const context=exercise.video?.context;
    const limits=context?{equipment:context.equipment??[],restrictions:[...new Set([...(context.restrictions??[]),...(state.profile.restrictions??[])])]}:null;
    const exact=context&&current?contextualVideo(current,context.place,null,exercise.video.id,limits):null;
    const playable=context?(exact&&videoIdentity(exact)===exercise.video.assetIdentity?exact:null):current?.videos.find(video=>{try{return video.reviewStatus==='validated'&&authorizedMediaUrl(video.url)&&!!validateReviewedVideo(video);}catch{return false;}});
    return playable?`<video data-session-video controls playsinline preload="none" src="${esc(playable.url)}" aria-label="${esc(exercise.name)}"></video><p data-session-video-error role="status" hidden></p><p>Vídeo validado manualmente · ${esc(playable.source)}</p>`:`<div class="video-placeholder">${icon('play')}<strong>Vídeo pendiente</strong><span>El registro sigue disponible. Consulta la revisión actual en la biblioteca.</span></div>`;
  }
  function loadDetailVideo(request,sessionId,originView){
    const active=()=>!destroyed&&modal===request&&view===originView&&day()?._sessionId===sessionId;
    const fetcher=services.fetch??window.fetch?.bind(window);const stamp=persistence?.library?.publicationStamp?.();
    Promise.resolve().then(()=>{if(!fetcher||!persistence?.library)throw new Error('Biblioteca no disponible');return fetcher('/exercise-library.json');}).then(response=>{if(!response.ok)throw new Error('Biblioteca no disponible');return response.json();}).then(entries=>{if(!active())return null;return persistence.library.inspect(entries);}).then(result=>{
      if(!active()||!result)return;if(stamp!==persistence?.library?.publicationStamp?.())throw new Error('La biblioteca cambió');request.loadedLibrary=result;request.videoStatus='ready';const slot=root.querySelector('[data-detail-video-slot]');if(slot)slot.innerHTML=detailVideoMarkup(day().exercises[request.index],request);
    }).catch(()=>{if(!active())return;request.videoStatus='unavailable';const slot=root.querySelector('[data-detail-video-slot]');if(slot)slot.innerHTML=detailVideoMarkup(day().exercises[request.index],request);});
  }
  function modalMarkup() {
    if (!modal) return '';
    let content = '';
    if (modal.type === 'history-edit') content=historicalEditor(modal.record);
    if (modal.type === 'rest') content=restModal(day(),now());
    if (modal.type === 'summary') {const result=modal.summary;content=`<div class="eyebrow">SESIÓN GUARDADA</div><h2>Tu resumen</h2><p>${result.completedSets} de ${result.totalSets} series registradas.</p>${result.comparableRecords.length?`<p>${result.comparableRecords.length} marca(s) de carga frente a sesiones anteriores del mismo ejercicio y repeticiones.</p>`:'<p>No hay nuevas marcas con datos comparables. Las mediciones desconocidas siguen sin informar.</p>'}<p>Esfuerzo, sensaciones y notas se guardan solo en tu historial.</p><button class="button button-dark" data-action="close">Volver a mi sesión</button>`;}
    if (modal.type === 'restore') {
      content = `<h2>Revisar restauración</h2><p>La copia contiene ${restorePreview.records} registros y ${restorePreview.deleted} eliminaciones. Sustituirá los ${restorePreview.currentRecords} registros actuales de este propietario local.</p><p>Antes de sustituirlos se guardará una copia de los datos actuales. Los originales heredados se conservan.</p><button class="button button-dark" data-action="confirm-restore">Confirmar restauración</button>`;
    }
    else if (modal.type === 'adapt') content = `<div class="eyebrow">EL PLAN SE ADAPTA A TI</div><h2>¿Cómo es tu día?</h2><p class="modal-intro">Ajustamos las series pendientes de esta sesión. Lo que ya has hecho se conserva.</p><form id="adapt-form"><label class="form-label">Dónde vas a entrenar<select name="place"><option value="">Mantener ubicación actual</option><option value="home">En casa · sin material</option><option value="gym">En el gimnasio</option></select></label><label class="form-label">Tiempo disponible<select name="minutes">${[15, 20, 30, 45, 60].map(n => `<option value="${n}" ${n === state.profile.minutes ? 'selected' : ''}>${n} minutos</option>`).join('')}</select></label><label class="form-label">¿Alguna molestia?<select name="pain"><option value="">Ninguna</option>${['rodilla', 'hombro', 'espalda', 'cadera', 'codo'].map(z => `<option value="${z}">${z[0].toUpperCase() + z.slice(1)}</option>`).join('')}</select></label><p class="form-help">Los cambios requieren una propuesta aprobada desde Mi semana. Este formulario heredado no modifica el plan.</p><button class="button button-dark" type="submit">Ajustar mi sesión ${icon('tune')}</button></form>`;
    if (modal.type === 'finish') content = `<div class="eyebrow">CADA SESIÓN TE ENSEÑA ALGO</div><h2>Terminar sesión</h2><p>Notas y sensaciones opcionales. Puedes guardar directamente.</p><p class="modal-intro">Has registrado ${doneCount(day())} de ${totalSets(day())} series. Las series pendientes quedarán sin realizar.</p><form id="finish-form">${day().exercises.map((e, i) => `<fieldset class="review-exercise"><legend>${esc(e.name)}</legend><div class="form-columns"><label class="form-label">Esfuerzo<select name="effort-${i}"><option value="">Sin valorar</option>${[1,2,3,4,5,6,7,8,9,10].map(n => `<option value="${n}" ${e.effort === n ? 'selected' : ''}>${n}${n === 1 ? ' · Muy suave' : n === 10 ? ' · Máximo' : ''}</option>`).join('')}</select></label><label class="form-label">Molestias<select name="pain-${i}"><option value="">Ninguna</option>${(e.zones || []).map(z => `<option value="${esc(z)}" ${e.pain === z ? 'selected' : ''}>${esc(z)}</option>`).join('')}</select></label></div></fieldset>`).join('')}<label class="form-label">Sensaciones finales (opcional)<input name="sensations" maxlength="200" value="${esc(day().sensations)}"></label><label class="form-label">Una nota para ti<textarea name="note" rows="2" maxlength="400" placeholder="¿Qué te gustaría recordar?">${esc(day().note)}</textarea></label><p class="form-help">Esfuerzo y molestias se conservan solo en el historial; no modifican el plan.</p><button class="button button-orange" type="submit">Guardar y terminar ${icon('check')}</button></form>`;
    if (modal.type === 'detail') {
      const e = day().exercises[modal.index]; const info = catalogue.find?.(c => c.id === e.id) || e;
      const sessionVideo=detailVideoMarkup(e,modal);
      const tags = info.tags || e.tags || []; const muscles = info.muscles || e.muscles || [];
      // Legacy snapshot URLs carry no review evidence. Open the canonical
      // library by ID instead of bypassing its manual review boundary.
      content = `<div class="eyebrow">EJERCICIO DE TU SESIÓN</div><h2>${esc(e.name)}</h2><div data-detail-video-slot>${sessionVideo}</div><p>${esc(info.description || e.description || 'Movimiento de ejemplo para probar el registro de entrenamiento.')}</p><h3>Músculos</h3><div class="tag-list">${muscles.length ? muscles.map(m => `<span>${esc(m)}</span>`).join('') : '<span>Por definir</span>'}</div><h3>Etiquetas</h3><div class="tag-list">${tags.length ? tags.map(t => `<span>${esc(t)}</span>`).join('') : '<span>Catálogo de ejemplo</span>'}</div><p class="form-help">ID del ejercicio: ${esc(e.id)} · Vídeo: ${esc(info.video?.id || e.video?.id || 'pendiente')}</p><button class="button button-outline" data-action="library-exercise" data-exercise-id="${esc(e.id)}">Abrir ficha y vídeos en biblioteca</button>`;
    }
    if (modal.type === 'history') {
      const d = state.history[modal.index];
      content = `<div class="eyebrow">${fmtDate(d.date)}</div><h2>${esc(d.title)}</h2><p class="modal-intro">${doneCount(d)} series registradas · ${d.origin==='harbiz'?'duración sin informar':clock(d.elapsed || 0)+' de sesión'}</p>${d.exercises.map(e => `<div class="history-exercise"><h3>${esc(e.name)}</h3><p>${e.sets.filter(s => s.done).map(s => `${s.reps ?? '—'} rep. × ${s.kg ?? '—'} kg`).join(' · ') || 'Sin series realizadas'}</p><small>Esfuerzo: ${e.effort ?? 'sin valorar'} / 10 · Molestias: ${esc(e.pain ?? 'sin informar')}</small></div>`).join('')}${d.note ? `<div class="soft-note">${esc(d.note)}</div>` : ''}${workouts?`<p>Origen: ${esc(d.origin??'local')} · ID: ${esc(d._sessionId)}</p><button class="button button-outline" data-action="history-edit" data-session-id="${esc(d._sessionId)}">${d.origin==='harbiz'?'Ver datos de origen (solo lectura)':'Corregir este registro'}</button>`:''}`;
    }
    if (modal.type === 'new-week') content = `<div class="eyebrow">SIGUIENTE CAPÍTULO</div><h2>Una semana nueva.</h2><p>Se generará la semana del ${fmtDate(nextMonday())} con tus preferencias. Las sesiones completadas ya están en tu historial.</p><p class="soft-note">${state.week.some(d => d.status !== 'completed' && sessionStarted(d)) ? 'Tienes sesiones en curso. Termínalas antes de crear una semana nueva para conservar sus registros.' : 'La planificación pendiente de la semana actual se sustituirá.'}</p><button class="button button-dark" data-action="confirm-week" ${state.week.some(d => d.status !== 'completed' && sessionStarted(d)) ? 'disabled' : ''}>Crear próxima semana ${icon('arrow')}</button>`;
    return `<dialog class="modal" aria-label="${modal.type === 'rest'?'Descanso':modal.type==='summary'?'Resumen de sesión':modal.type==='history-edit'?(modal.record.session.readOnlySource||modal.record.session.origin==='harbiz'?'Historial de origen de solo lectura':'Corregir registro histórico'):modal.type === 'detail' ? 'Detalle de ejercicio' : modal.type === 'finish' ? 'Terminar sesión' : modal.type === 'adapt' ? 'Adaptar sesión' : 'Detalle'}"><button class="modal-close" data-action="close" aria-label="Cerrar">${icon('close')}</button>${content}</dialog>`;
  }
  function closeModal() { const restore=modalReturnFocus,scroll=modalScroll;modal=null;render();const target=typeof restore==='function'?restore():restore?root.querySelector(restore):null;(target??root.querySelector('#main-content'))?.focus({preventScroll:true});window.scrollTo({top:scroll,behavior:'instant'});modalReturnFocus=null; }
  function openRest(button){modalReturnFocus=button?.dataset.exercise!==undefined?`[data-action="set-done"][data-exercise="${button.dataset.exercise}"][data-set="${button.dataset.set}"]`:'[data-action="rest-open"]';modalScroll=window.scrollY;modal={type:'rest'};render();}
  function pauseTimer(d) { if (d.startedAt) { d.elapsed = elapsed(d); d.startedAt = null; } }
  listen(root, 'click', event => {
    const button = event.target.closest('[data-action]');
    if (!button || button.disabled) return;
    const action = button.dataset.action;
    const d = day();
    if (action === 'home') { event.preventDefault(); if(modal?.type==='detail')modal=null;view = 'home';shell.refresh(); }
    else if (action === 'navigate') { if(modal?.type==='detail')modal=null;if(button.dataset.view==='session')sessionOrigin=showPlan?'plan':'week';libraryExerciseId=null; view = button.dataset.view;if(view==='home')shell.refresh(); window.scrollTo({ top: 0, behavior: 'smooth' }); }
    else if (action === 'library-exercise') { libraryExerciseId=button.dataset.exerciseId;modal=null;view='library'; }
    else if (action === 'workout-view') return updateWorkoutView({workoutView:button.dataset.mode,exerciseIndex:Math.min(d.exerciseIndex??0,d.exercises.length-1)});
    else if (action === 'exercise-prev'||action==='exercise-next') return updateWorkoutView({exerciseIndex:Math.max(0,Math.min(d.exercises.length-1,(d.exerciseIndex??0)+(action==='exercise-next'?1:-1)))});
    else if (action === 'workout-back') {view=sessionOrigin==='home'?'home':'week';showPlan=sessionOrigin==='plan';if(view==='home')shell.refresh();}
    else if (action==='week-history-latest') { const latest=latestHistoryDate();if(latest)browseHistory(latest); }
    else if (action==='week-history-back') { historyBrowse=null;showPlan=false; }
    else if (action==='history-select-day'&&historyBrowse) { historyBrowse.selected=button.dataset.historyDate; }
    else if (action==='history-week-shift'&&historyBrowse) {const start=addDays(historyBrowse.start,Number(button.dataset.step)*7);historyBrowse={start,selected:start};}
    else if (action==='week-history-calendar'&&persistence?.planning) {const latest=historyBrowse?.selected??latestHistoryDate();if(latest){Object.assign(planningContext,{period:latest,selected:latest,mode:'month'});showPlan=true;}}
    else if (action === 'week-shift' && workouts && persistence?.planning && state.week[0]) {
      if (saveStatus === 'pending') return;
      const start = addDays(state.week[0].date, Number(button.dataset.step) * 7);
      return workoutRun(persistence.planning.selectWeek(start), () => {
        planningContext.period = start;
        planningContext.selected = start;
        planningContext.mode = 'week';
      });
    }
    else if (action === 'day-prev'||action==='day-next') {state.selectedDay=Math.max(0,Math.min(state.week.length-1,state.selectedDay+(action==='day-next'?1:-1)));persist();}
    else if (action === 'history-edit'&&workouts) return workoutRun(workouts.load(button.dataset.sessionId).then(record=>{modal={type:'history-edit',record};}));
    else if (action === 'history-restore'&&workouts) {
      button.disabled=true;
      const {sessionId,restoreRevision,restoreSet,revision}=button.dataset;
      const patch={restoreRevision:Number(restoreRevision),...(restoreSet?{restoreOnlySet:restoreSet}:{})};
      return workoutRun(workouts.reviseSession(persistence.ownerId,sessionId,patch,Number(revision))
        .then(()=>workouts.load(sessionId)).then(record=>{modal={type:'history-edit',record};}));
    }
    else if (action === 'rest-open') return openRest(button);
    else if (action.startsWith('rest-')&&workouts) {const op=action==='rest-adjust'?'adjust':action==='rest-resume'?'resume':'pause';return workoutRun(workouts.updateRest(persistence.ownerId,d._sessionId,op,Number(button.dataset.seconds??0),operationId()));}
    else if (action === 'select-day') { state.selectedDay = Number(button.dataset.index); persist(); }
    else if (action === 'adapt' && persistence?.planning) {showPlan=true;view='week';modal=null;}
    else if (action === 'adapt') { if (!d?.exercises.length) return toast('Hoy es un día de recuperación. Elige una sesión de entrenamiento.'); if (d?.status === 'completed') return toast('Esta sesión ya está terminada. Elige otra sesión de tu semana.'); modal = { type: 'adapt' }; }
    else if (action === 'detail' || action === 'history') {modalScroll=window.scrollY;modalReturnFocus=`[data-action="${action}"][data-index="${button.dataset.index}"]`;modal = { type: action, index: Number(button.dataset.index) };if(action==='detail'&&d.exercises[modal.index]?.video?.context){modal.videoStatus='loading';loadDetailVideo(modal,d._sessionId,view);}}
    else if (action === 'close') return closeModal();
    else if (action === 'timer'&&workouts) return workoutRun(workouts.sessionClock(persistence.ownerId,d._sessionId,d.startedAt?'pause':'resume',operationId()));
    else if (action === 'timer') { if (d.startedAt) pauseTimer(d); else { d.startedAt = now(); d.timerStarted = true; } persist(); }
    else if (action === 'set-done') {
      const e = d.exercises[Number(button.dataset.exercise)]; const s = e.sets[Number(button.dataset.set)];
      if (d.status === 'completed' || e.blocked && !s.done) return;
      if(workouts){const completed=!s.done;button.disabled=true;return workoutRun(workouts.recordSet(persistence.ownerId,d._sessionId,s._setId,{reps:s.reps,kg:s.kg,completed},operationId()),()=>{if(completed){modalReturnFocus=`[data-action="set-done"][data-exercise="${button.dataset.exercise}"][data-set="${button.dataset.set}"]`;modalScroll=window.scrollY;modal={type:'rest'};}});}
      s.done = !s.done; if (s.done && !d.startedAt) { d.startedAt = now(); d.timerStarted = true; } persist();
    }
    else if (action === 'add-set'&&workouts) return workoutRun(workouts.addSet(persistence.ownerId,d._sessionId,Number(button.dataset.index),operationId()));
    else if (action === 'add-set') { const e = d.exercises[Number(button.dataset.index)]; if (e.sets.length >= 10) return toast('Puedes registrar hasta 10 series por ejercicio.'); e.sets.push({ reps: e.targetReps, kg: e.sets.at(-1)?.kg ?? null, done: false }); persist(); }
    else if (action === 'finish') { if (!sessionStarted(d)) return toast('Inicia el tiempo o registra una serie para terminar la sesión.'); modalScroll=window.scrollY;modalReturnFocus='[data-action="finish"]';modal = { type: 'finish' }; }
    else if (action === 'export' && persistence) {
      persistence.exportBackup().then(blob => { if (!destroyed) download(blob, `xgym-backup-${dateISO(new Date(now()))}.json`); }, () => { if (!destroyed) toast('No se pudo crear la copia guardada. Descarga el trabajo actual en pantalla.'); }); return;
    }
    else if (action === 'export-previous' && persistence) {
      persistence.exportPrevious().then(blob => { if (!destroyed) download(blob, 'xgym-antes-de-restaurar.json'); }, () => { if (!destroyed) toast('Todavía no hay una copia anterior disponible.'); }); return;
    }
    else if (action === 'export-memory') return download(JSON.stringify(state, null, 2), 'xgym-trabajo-sin-guardar-v1.json');
    else if (action === 'export-original' && persistence) { const original = persistence.originals.filter(s => s.raw !== null)[Number(button.dataset.index)]; return download(original.raw, `${original.key}-original.json`); }
    else if (action === 'confirm-restore' && persistence && restorePreview) {
      button.disabled = true;
      let restoreCommitted = false;
      persistence.confirmRestore(restorePreview.token).then(restored => {
        if (destroyed) return;
        restoreCommitted = true;
        clearEmotionDraft();
        if (!restored) throw new Error('Restored copy has no visible week');
        state = normalizeState(restored); recoveryOnly = false; saveStatus = 'confirmed'; storageError = false; restorePreview = null; closeModal();shell.refresh(); toast('Copia restaurada. Conservamos una copia anterior.');
      }).catch(error => {
        if (destroyed) return;
        restorePreview = null;
        if (restoreCommitted || error.restoreCommitted) {
          clearEmotionDraft();
          recoveryOnly = true; saveStatus = 'error'; storageError = true; view = 'profile'; closeModal();
          toast('La copia se restauró, pero no se pudo mostrar. Descarga la copia anterior desde Mi perfil para recuperarla. No sobrescribiremos los datos restaurados con esta vista.');
        } else { closeModal(); toast('No se restauró: la copia o los datos han cambiado. Vuelve a revisar una vista previa.'); }
      }); return;
    }
    else if (action === 'export') return download(JSON.stringify(state, null, 2), `xgym-${dateISO(new Date(now()))}.json`);
    else if (action === 'export-recovery' && recoveryRaw !== null) return download(recoveryRaw, `xgym-datos-originales-${dateISO(new Date(now()))}.json`);
    else if (action === 'plan-open' || (persistence?.planning && ['new-week','adapt','confirm-week'].includes(action))) {showPlan=true;modal=null;view='week';}
    else if (action === 'new-week') modal = { type: 'new-week' };
    else if (action === 'confirm-week') { if (state.week.some(s => s.status !== 'completed' && sessionStarted(s))) return; state.week = createWeek(state.profile, nextMonday()); state.selectedDay = 0; modal = null; view = 'week'; persist(); toast('Tu próxima semana está lista.'); }
    render();
  });
  listen(root, 'change', event => {
    const input = event.target;
    if (input.matches('[data-restore-file]') && input.files?.[0] && persistence) {
      persistence.previewRestore(input.files[0]).then(preview => { if (!destroyed) { restorePreview = preview; modal = {type:'restore'}; render(); } }, () => { if (!destroyed) toast('Copia no válida, de otra versión o de otro propietario. No se ha cambiado nada.'); }); return;
    }
    if(input.matches('[data-rest-alerts]')) {if(workouts)updateWorkoutView({restAlerts:input.checked});return;}
    if (!input.dataset.field) return;
    const d = day(); const e = d.exercises[Number(input.dataset.exercise)];
    if (d.status === 'completed') return;
    const field = input.dataset.field; const value = input.value.trim() === '' ? null : field === 'reps' ? Math.round(num(input.value, 0, 100)) : num(input.value, 0, 500);
    e.sets[Number(input.dataset.set)][field] = value; input.value = value ?? '';
    if(workouts){const s=e.sets[Number(input.dataset.set)];workoutRun(workouts.editSet(persistence.ownerId,d._sessionId,s._setId,{reps:s.reps,kg:s.kg},operationId()),null,{redraw:false});}else persist();
  });
  listen(root, 'submit', event => {
    event.preventDefault(); const form = event.target; const data = new window.FormData(form);
    if(form.matches('[data-history-form]')&&workouts){const id=form.dataset.sessionId;const corrections=[...form.querySelectorAll('[data-history-set]')].map(row=>{const value=field=>{const raw=row.querySelector(`[data-history-field="${field}"]`).value;return raw.trim()===''?null:Number(raw);};const completed=row.querySelector('[data-history-completed]').checked;return {setId:row.dataset.historySet,actual:completed?{reps:value('reps'),kg:value('kg')}:{reps:null,kg:null},draft:{reps:value('reps'),kg:value('kg')},completed};});form.querySelector('button[type="submit"]').disabled=true;return workoutRun(workouts.reviseSession(persistence.ownerId,id,{note:String(data.get('history-note')??''),setCorrections:corrections},Number(form.dataset.revision)).then(()=>workouts.load(id)).then(record=>{modal={type:'history-edit',record};}));}
    if (form.id === 'profile-form') { const profile = { ...state.profile, name: String(data.get('name')).trim().slice(0, 40) || 'Tu perfil', days: Number(data.get('days')), minutes: Number(data.get('minutes')), place: data.get('place'), goal: data.get('goal'), equipment:String(data.get('equipment') ?? '').split(',').map(x=>x.trim()).filter(Boolean), restrictions:String(data.get('restrictions') ?? '').split(',').map(x=>x.trim()).filter(Boolean) }; try{validateProfile(profile);}catch(error){toast(error.message);return;} state.profile=profile; persist(); render(); toast(persistence ? 'Preferencias actualizadas. ' + saveLabel() : 'Preferencias guardadas. Tu semana actual se conserva.'); }
    if (form.id === 'adapt-form') { state.week = adaptWeek(state.week, state.selectedDay, { ...(data.get('place') ? { place: data.get('place') } : {}), minutes: Number(data.get('minutes')), ...(data.get('pain') ? { pain: data.get('pain') } : {}) }); persist(); closeModal(); toast('El plan se conserva. Revisa una propuesta desde Mi semana.'); }
    if (form.id === 'finish-form') {
      const d = day();
      if(workouts){const feedback={note:String(data.get('note')??''),sensations:String(data.get('sensations')??''),exerciseFeedback:d.exercises.map((e,i)=>({effort:data.get(`effort-${i}`)?Number(data.get(`effort-${i}`)):null,pain:data.get(`pain-${i}`)||null}))};form.querySelector('button[type="submit"]').disabled=true;return workoutRun(workouts.finishSession(persistence.ownerId,d._sessionId,feedback,operationId()).then(()=>workouts.summary(d._sessionId)).then(summary=>{modal={type:'summary',summary};}));}
      if(d.status==='completed')return;pauseTimer(d);
      d.exercises.forEach((e, i) => { e.effort = data.get(`effort-${i}`) ? Number(data.get(`effort-${i}`)) : null; e.pain = data.get(`pain-${i}`) || null; });
      d.note = String(data.get('note') || '').slice(0, 400); d.status = 'completed'; if(!state.history.some(h=>h._sessionId&&h._sessionId===d._sessionId||h.date===d.date&&h.title===d.title))state.history.push(clone(d));
      persist(); closeModal(); toast(persistence ? 'Sesión completada. ' + saveLabel() : 'Sesión guardada. Un paso más para ti.');
    }
  });
  listen(root,'error',event=>{if(event.target.matches('[data-session-video]')){const warning=root.querySelector('[data-session-video-error]');if(warning){warning.hidden=false;warning.textContent='El vídeo no se pudo reproducir. Tu registro se conserva y puedes seguir guardando las series.';}}},true);
  listen(root, 'cancel', event => { if (event.target.matches('dialog')) { event.preventDefault(); closeModal(); } }, true);
  listen(root, 'click', event => { if (event.target.matches('dialog')) { const r = event.target.getBoundingClientRect(); if (event.clientX < r.left || event.clientX > r.right || event.clientY < r.top || event.clientY > r.bottom) closeModal(); } });
  function repaintClock(){
    if(destroyed)return;shell?.tick(view);emotionView?.tick();const d=day();const el=root.querySelector('[data-timer]');if(el)el.textContent=clock(elapsed(d));
    if(d?.restTimer){
      const at=now(),canonical=d.restTimer,source=JSON.stringify(canonical);
      const previous=restObservations.get(canonical.sessionId);
      const observed=previous?.source===source?previous.timer:canonical;
      const checked=reviewRest(observed,at);
      restObservations.set(canonical.sessionId,{source,timer:checked});
      if(checked.needsReview&&!observed.needsReview){
        // Keep the detected pause visible immediately, then commit it exactly
        // once through workouts. Normal ticks retain observations only in memory.
        d.restTimer=checked;
        if(workouts)workoutRun(workouts.updateRest(persistence.ownerId,d._sessionId,'review',{timer:canonical,observedAt:observed.observedAt,detectedAt:at},operationId()));
      }
      const remaining=remainingRest(checked,at),rest=root.querySelector('[data-rest-remaining]'),opener=root.querySelector('[data-action="rest-open"]');
      if(rest)rest.textContent=clock(remaining);
      if(opener)opener.textContent=checked.needsReview?'Revisar descanso · cambió el reloj':remaining===0?'Descanso terminado · Reabrir descanso':`${clock(remaining)} · Reabrir descanso`;
      if(checked.needsReview){const label=root.querySelector('[data-rest-state]');if(label)label.textContent='El reloj ha cambiado. Revisa la duración y reanuda cuando quieras.';const resume=root.querySelector('[data-action="rest-pause"]');if(resume){resume.dataset.action='rest-resume';resume.textContent='Reanudar descanso';}}
      const alertId=`${checked.sessionId}:${checked.setId}:${checked.startedAt}`;
      if(remaining===0&&d.restAlerts&&!checked.needsReview&&restAlertedFor!==alertId){restAlertedFor=alertId;try{const Audio=window.AudioContext??window.webkitAudioContext;if(Audio){audioContext??=new Audio();const oscillator=audioContext.createOscillator();oscillator.connect(audioContext.destination);oscillator.start();oscillator.stop(audioContext.currentTime+.15);}}catch{/* Visual fallback stays visible. */}}
    }
  }
  const hasUnsavedChanges=()=>storageError||saveStatus!=='confirmed'||personalBusy.size>0||personalUnsaved.size>0||Boolean(healthDraftState.dirtyDrafts?.size)||Boolean(healthView?.hasUnsavedChanges?.())||Boolean(emotionDraftState.dirty);
  shell=createShell({root,persistence,now,localAccess:services.localAccess,timeZone:services.timeZone??Intl.DateTimeFormat().resolvedOptions().timeZone,
    hasUnsavedChanges,
    getState:()=>state,getView:()=>view,onState:updated=>{state=normalizeState(updated);saveStatus='confirmed';},render,notice:toast,offline:services.offline,fetcher:services.fetch??window.fetch?.bind(window),
    navigate:(destination,options={})=>{if(modal?.type==='detail')modal=null;view=destination;if(options.plan)showPlan=true;if(options.date){planningContext.selected=options.date;planningContext.period=options.date;}if(options.request)planningContext.rescheduleId=options.request;if(options.routineId)planningContext.routineId=options.routineId;render();},
    openSession:async(id,date)=>{try{if(workouts&&persistence.planning){await persistence.planning.selectWeek(date);await persistence.navigation.selectSession(persistence.ownerId,id);state=normalizeState(workouts.currentState());const index=state.week.findIndex(d=>d._sessionId===id);if(index<0)throw new Error('Sesión no disponible');state.selectedDay=index;await persist();}sessionOrigin='home';view='session';render();}catch(error){toast(error.message);}},
    showHistory:async (id,button)=>{if(!workouts)return;const focus=button?.hasAttribute('data-search-result')?`[data-search-result="${button.dataset.searchResult}"]`:button?.hasAttribute('data-shell-action')?()=>[...root.querySelectorAll('[data-shell-action="open-session"]')].find(candidate=>candidate.dataset.id===id):null;const scroll=window.scrollY;try{const record=await workouts.load(id);modal={type:'history-edit',record};modalReturnFocus=focus;modalScroll=scroll;render();}catch(error){toast(error.message);}},
    showExercise:id=>{libraryExerciseId=id;view='library';render();},
  });
  const interval=timers.setInterval(repaintClock,1000);
  listen(document,'visibilitychange',repaintClock);
  listen(root,'keydown',event=>{if(event.key!=='Tab'||!modal)return;const controls=[...root.querySelectorAll('dialog button:not(:disabled),dialog input:not(:disabled),dialog select,dialog textarea')];if(!controls.length)return;const first=controls[0],last=controls.at(-1);if(event.shiftKey&&document.activeElement===first){event.preventDefault();last.focus();}else if(!event.shiftKey&&document.activeElement===last){event.preventDefault();first.focus();}});
  if(!services.localAccess?.protected)listen(window, 'pagehide', persist);
  if(!existingProtectedView)persist();
  render();shell.refresh();

  function destroy() {
    if (destroyed) return;
    destroyed = true;
    emotionView?.destroy(); emotionView=null;
    shell?.destroy();
    statsView?.destroy(); statsView = null;
    library?.destroy(); library = null;
    planningView?.destroy(); planningView = null;
    bodyView?.destroy(); bodyView = null;
    healthView?.destroy(); healthView = null;
    healthDraftState.drafts?.clear();
    healthDraftState.dirtyDrafts?.clear();
    healthDraftState.editing?.clear();
    personalView?.destroy(); personalView = null;
    for (const remove of listeners) remove();
    timers.clearInterval(interval);restObservations.clear();audioContext?.close().catch(()=>{});
    for (const id of timeouts) timers.clearTimeout(id);
    timeouts.clear();
    for (const url of objectUrls) revokeUrl(url);
    toastElement?.remove(); toastElement = null;
    root.replaceChildren();
    mounts.delete(root);
  }
  const mounted = {destroy,hasUnsavedChanges};
  mounts.set(root, mounted);
  return mounted;
}
