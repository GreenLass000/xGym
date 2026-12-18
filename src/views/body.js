import {comparison,summary} from './plan.js';
import {suggestWildcards,specialModes} from '../body/wildcards.js';
const esc=v=>String(v??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
// The app records eight zones. Both limbs share one control per zone, with
// separate portions of the leg above and below the knee in the 114 × 210 art.
const zoneShapes={
 cuello:'M49 31 Q57 35 65 31 L65 38 Q57 48 49 38Z',
 hombro:'M48 38 Q40 40 35 42 Q29 44 27 51 L26 56 Q31 59 37 57 L40 51 Q44 47 51 44Z M66 38 Q74 40 79 42 Q85 44 87 51 L88 56 Q83 59 77 57 L74 51 Q70 47 63 44Z',
 espalda:{
  front:'M38 57 Q42 60 43 65 L43 85 Q41 89 36 91 Q38 76 37 66Z M76 57 Q72 60 71 65 L71 85 Q73 89 78 91 Q76 76 77 66Z',
  back:'M40 50 Q48 46 57 47 Q66 46 74 50 L76 75 Q76 82 74 90 Q57 95 40 90 Q38 82 38 75Z',
 },
 brazo:'M26 56 Q31 59 37 57 L37 63 L33 76 Q31 84 29 88 L24 101 Q26 112 22 110 Q21 117 17 117 L12 116 Q9 115 10 111 L13 100 L17 85 L20 72Z M88 56 Q83 59 77 57 L77 63 L81 76 Q83 84 85 88 L90 101 Q88 112 92 110 Q93 117 97 117 L102 116 Q105 115 104 111 L101 100 L97 85 L94 72Z',
 cadera:'M35 90 Q41 89 45 93 L44 106 Q40 110 34 109 Q33 99 35 90Z M79 90 Q73 89 69 93 L70 106 Q74 110 80 109 Q81 99 79 90Z',
 pierna:'M34 111 Q43 117 57 115 L55 143 Q47 146 39 143Z M80 111 Q71 117 57 115 L59 143 Q67 146 75 143Z M40 158 Q47 161 55 158 L54 169 L51 190 H41 L39 170Z M74 158 Q67 161 59 158 L60 169 L63 190 H73 L75 170Z',
 rodilla:'M39 143 Q47 146 55 143 V158 Q47 161 40 158 Q41 151 39 143Z M75 143 Q67 146 59 143 V158 Q67 161 74 158 Q73 151 75 143Z',
 pie:'M41 190 H51 L50 200 Q50 204 46 204 H36 Q31 204 34 200 L38 197 Q41 194 41 190Z M73 190 H63 L64 200 Q64 204 68 204 H78 Q83 204 80 200 L76 197 Q73 194 73 190Z',
};
const zones=Object.keys(zoneShapes);
const front=new URL('../assets/xgym/mapas-corporales/mapa-corporal-frente-base.svg',import.meta.url).href;
const back=new URL('../assets/xgym/mapas-corporales/mapa-corporal-espalda-base.svg',import.meta.url).href;
const shortcuts=[
 ['cuello','cuello','lobulos','Seleccionar cuello'],['coche','coche','diagonal','Indicar coche como lugar'],['cadera','cadera','valle','Seleccionar cadera'],
 ['respirar','respirar','lobulos','Añadir pausa y respiración al contexto'],['cinco','cinco','diagonal','Indicar cinco minutos'],['espalda','espalda','valle','Seleccionar espalda'],
].map(([id,asset,variant,label])=>({id,label,image:new URL(`../assets/xgym/comodines/comodin-${asset}-${variant}.png`,import.meta.url).href}));
const support=new URL('../assets/xgym/bocadillos/bocadillo-apoyo.png',import.meta.url).href;
const warning=new URL('../assets/xgym/bocadillos/bocadillo-advertencia.png',import.meta.url).href;
const alarmMarkup=()=>`<div class="body-warning"><img src="${warning}" alt=""><p role="alert">Busca evaluación profesional. No se sugieren ejercicios mientras esté marcada esta alarma.</p></div>`;
function map(side,url){
 const isFront=side==='front',label=isFront?'Frente':'Espalda';
 const controls=zones.map(zone=>{
  const shape=zoneShapes[zone];
  return `<g role="button" tabindex="0" aria-label="${zone} · ${label.toLowerCase()}"
    aria-pressed="${isFront&&zone===zones[0]}" data-body-zone="${zone}" data-side="${side}">
    <title>${zone}</title><path d="${shape[side]??shape}"/>
   </g>`;
 }).join('');
 return `<figure class="body-map-card">
  <svg viewBox="0 0 114 210" role="group" aria-label="Mapa ${isFront?'frontal':'posterior'}" class="body-map">
   <image href="${url}" width="114" height="210" aria-hidden="true"/>${controls}
  </svg>
  <figcaption>${label}</figcaption>
 </figure>`;
}
export function bodyView(profile={}){return `<section class="body-page"><header class="body-intro"><span>UN MOMENTO PARA TI</span><h1>Comodines</h1><p>Cuéntanos cómo te encuentras y revisa las opciones disponibles a tu ritmo.</p></header><div class="body-shortcuts" aria-label="Accesos para completar tu registro">${shortcuts.map(({id,label,image})=>`<button type="button" class="body-shortcut" data-body-shortcut="${id}" aria-label="${label}"><img src="${image}" alt=""><span>${label}</span></button>`).join('')}</div><div class="body-support"><img src="${support}" alt="Cinco minutos también cuentan."><p>Escucha a tu cuerpo. El descanso también es una opción.</p></div><h2>¿Dónde sientes la molestia?</h2><p>Selecciona una zona en el mapa o en la lista. Este registro no modifica tu plan.</p><div class="body-maps">${map('front',front)}${map('back',back)}</div><form data-body-form><label class="form-label">Vista<select name="side"><option value="front">Frente</option><option value="back">Espalda</option></select></label><label class="form-label">Zona<select name="zone">${zones.map(z=>`<option>${z}</option>`).join('')}</select></label><label class="form-label">Subzona<input name="subzone" required maxlength="100" placeholder="Por ejemplo, lumbar"></label><label class="form-label">Tipo<input name="type" required maxlength="100" placeholder="Por ejemplo, tensión"></label><label class="form-label">Intensidad (1–10)<input name="intensity" type="number" min="1" max="10" required value="1"></label><label class="form-label">Contexto<textarea name="context" maxlength="500"></textarea></label><label class="form-label">Lugar<input name="place" value="home" required placeholder="Casa, coche, hotel…"></label><label class="form-label">Material disponible<input name="equipment" value="${esc((profile.equipment??[]).join(', '))}"></label><label class="form-label">Tiempo disponible (minutos)<input name="minutes" type="number" min="1" required value="${esc(profile.minutes??30)}"></label><label><input name="alarm" type="checkbox"> Quiero marcar una señal de alarma y consultar a un profesional</label><p>No hay clasificación clínica validada. Si marcas alarma, no se ofrecen ejercicios: busca evaluación profesional.</p><button class="button button-dark">Guardar y revisar opciones</button></form><div data-body-result></div><details><summary>Historial de molestias y resultados</summary><div data-body-history>Cargando…</div></details></section>`;}

const words=v=>String(v??'').split(',').map(x=>x.trim()).filter(Boolean);
export function mountBody(root,{body,ownerId,profile,library,planning,onState=()=>{},mode=false,fetch:fetcher=globalThis.fetch}){
 const win=root.ownerDocument.defaultView;let destroyed=false,previews=[],activePlan=null,currentIssue=null,modeBusy=false,issueGeneration=0;
 const status=message=>{const el=root.querySelector('[data-body-status]');if(el)el.textContent=message;};
 function modesView(){return `<section><h1>Situación especial</h1><p>Revisa el antes y después. Tu plan sigue vigente hasta aprobar una opción.</p><div data-body-status role="status"></div><form data-mode-form><label class="form-label">Situación<select name="name">${specialModes.map(m=>`<option value="${esc(m)}">${esc(m)}</option>`).join('')}</select></label><label class="form-label">Desde<input name="start" type="date" required></label><label class="form-label">Hasta<input name="end" type="date" required></label><label class="form-label">Lugar<input name="place" value="home" required placeholder="Casa, gimnasio, hotel…"></label><label class="form-label">Material disponible<input name="equipment" value="${esc((profile.equipment??[]).join(', '))}"></label><label class="form-label">Tiempo disponible (minutos)<input name="minutes" type="number" min="1" required value="${esc(profile.minutes)}"></label><label class="form-label">Días disponibles por semana<input name="days" type="number" min="1" max="7" required value="${esc(profile.days)}"></label><p>Se mantienen las restricciones declaradas en tu perfil.</p><button class="button button-dark">Revisar alternativas</button></form><div data-mode-active></div><div data-mode-previews></div></section>`;}
 root.innerHTML=mode?modesView():bodyView(profile).replace('<div data-body-result>', '<div data-body-status role="status"></div><div data-body-result>');
 function showPreviews(){const el=root.querySelector('[data-mode-previews]');if(!el)return;el.innerHTML=previews.map((p,i)=>{const compared=comparison(p,activePlan?.sessions??[]);return `<article class="planning-preview"><h2>Alternativa ${i+1}</h2><h3>Antes · plan vigente</h3><ul>${summary(compared.before)}</ul>${compared.before.length?'':'<p>Sin sesión en el rango.</p>'}<h3>Después · propuesta</h3>${compared.messages.map(message=>`<p>${esc(message)}</p>`).join('')}<ul>${summary(compared.after,{proposed:true})}</ul><p>${p.reasons.map(esc).join(' ')}</p><button type="button" class="button button-dark" data-mode-approve="${esc(p.id)}" ${p.changes.length?'':'disabled'}>Aprobar esta alternativa</button></article>`;}).join('')+(previews.length?'<button type="button" class="button button-outline" data-mode-cancel>Conservar plan actual</button>':'');}

 async function reload(){if(!planning)return;activePlan=await planning.load();const el=root.querySelector('[data-mode-active]');if(el)el.innerHTML=activePlan.plan.specialMode?`<p>Modo activo: ${esc(activePlan.plan.specialMode.name)}. El plan anterior permanece recuperable.</p><form data-mode-return><label class="form-label">Inicio de vuelta<input type="date" name="start" required></label><button class="button button-outline">Revisar vuelta progresiva</button></form>`:'';}
 async function history(){if(!body||mode)return;const records=await body.list(ownerId);if(destroyed)return;const el=root.querySelector('[data-body-history]');if(el)el.innerHTML=records.length?`<ul>${records.map(r=>r.executionId?`<li>Resultado: ${esc(({helped:'Ayudó',unchanged:'Sin cambio',worse:'Empeoró'})[r.outcome])}${r.choice?` · ${esc(r.choice)}`:''}</li>`:`<li>${esc(r.side==='front'?'Frente':'Espalda')} · ${esc(r.zone)} · ${esc(r.subzone)} · ${esc(r.type)} · ${esc(r.intensity)}/10${r.alarm?' · alarma marcada':''}</li>`).join('')}</ul>`:'<p>Aún no hay registros.</p>';}
 const issueForm=root.querySelector('[data-body-form]');
 function syncMap(){
  const {side,zone}=issueForm.elements;
  for(const button of root.querySelectorAll('[data-body-zone]')){
   button.setAttribute('aria-pressed',String(button.dataset.side===side.value&&button.dataset.bodyZone===zone.value));
  }
 }
 const click=async event=>{const shortcut=event.target.closest('[data-body-shortcut]');if(shortcut){const form=issueForm;const id=shortcut.dataset.bodyShortcut;if(['cuello','espalda','cadera'].includes(id)){form.elements.zone.value=id;syncMap();form.elements.subzone.focus();}else if(id==='coche'){form.elements.place.value='coche';form.elements.place.focus();}else if(id==='cinco'){form.elements.minutes.value='5';form.elements.minutes.focus();}else{const field=form.elements.context,phrase='Pausa y respiración',value=field.value;if(!value.split(' · ').includes(phrase)){const next=value+(value?' · ':'')+phrase;if(next.length<=field.maxLength){field.value=next;status('Contexto actualizado.');}else status('No hay espacio para añadir el contexto; tu nota permanece intacta.');}field.focus();}return;}const node=event.target.closest('[data-body-zone]');if(node){
   issueForm.elements.zone.value=node.dataset.bodyZone;
   issueForm.elements.side.value=node.dataset.side;
   syncMap();
   return;
  }
  const cancel=event.target.closest('[data-mode-cancel]');if(cancel){if(modeBusy)return;modeBusy=true;cancel.disabled=true;try{for(const p of previews)await planning.rejectProposal(ownerId,p.id);previews=[];showPreviews();status('Plan conservado.');}catch(error){status(`No se pudo cancelar: ${error.message}`);cancel.disabled=false;}finally{modeBusy=false;}return;}
  const approve=event.target.closest('[data-mode-approve]');if(approve){if(modeBusy||!root.contains(approve))return;const p=previews.find(item=>item.id===approve.dataset.modeApprove);if(!p)return;modeBusy=true;root.querySelectorAll('[data-mode-approve],[data-mode-cancel]').forEach(b=>b.disabled=true);try{await library?.load();await planning.approveProposal(ownerId,p.id,p.baseRevision);previews=[];await reload();showPreviews();status('Propuesta aprobada. La versión anterior se conserva.');onState(planning.currentState());}catch(error){status(`No se aprobó: ${error.message}`);root.querySelectorAll('[data-mode-approve],[data-mode-cancel]').forEach(b=>b.disabled=false);}finally{modeBusy=false;}}
 };
 const keydown=event=>{if((event.key==='Enter'||event.key===' ')&&event.target.matches('[data-body-zone]')){event.preventDefault();event.target.dispatchEvent(new win.MouseEvent('click',{bubbles:true}));}};
 const submit=async event=>{const form=event.target;if(!form.matches('[data-body-form],[data-outcome-form],[data-mode-form],[data-mode-return]'))return;event.preventDefault();event.stopPropagation();const isMode=form.matches('[data-mode-form],[data-mode-return]');if(isMode&&modeBusy)return;if(isMode){modeBusy=true;previews=[];showPreviews();}const f=new win.FormData(form);let issueToken;if(form.matches('[data-body-form]')){issueToken=++issueGeneration;currentIssue=null;root.querySelector('[data-body-result]').innerHTML=f.has('alarm')?alarmMarkup():'';}const button=form.querySelector('button[type=submit],button:not([type])');if(button)button.disabled=true;
  try{
   if(form.matches('[data-body-form]')){
    if(!body)throw new Error('Almacenamiento local no disponible');
    const issue=await body.recordIssue(ownerId,{side:f.get('side'),zone:f.get('zone'),subzone:String(f.get('subzone')).trim(),type:String(f.get('type')).trim(),intensity:Number(f.get('intensity')),context:String(f.get('context')),alarm:f.has('alarm')});
    if(issueToken!==issueGeneration||destroyed)return;currentIssue=issue;await history();if(issueToken!==issueGeneration||destroyed)return;const result=root.querySelector('[data-body-result]');
    if(issue.alarm){result.innerHTML=alarmMarkup();}
    else{const constraints={place:String(f.get('place')).trim(),equipment:words(f.get('equipment')),minutes:Number(f.get('minutes')),restrictions:profile.restrictions??[]},exercises=library?.recommendable?.()??[];let suggestions=suggestWildcards(issue,constraints,exercises);if(!suggestions.length&&constraints.place.toLowerCase()==='coche')suggestions=suggestWildcards(issue,{...constraints,place:'car'},exercises);result.innerHTML=`<h2>Opciones</h2><p>El descanso es una opción válida. ${suggestions.length?'Revisa si alguna opción encaja contigo.':'No hay alternativa con vídeo validado y contexto disponible; pendiente de revisión.'}</p>${suggestions.map(({exercise,video})=>`<p data-wildcard-exercise>${esc(exercise.name)} · <a href="${esc(video.url)}" target="_blank" rel="noopener noreferrer">Ver vídeo validado</a></p>`).join('')}<form data-outcome-form><label class="form-label">Qué realizaste<select name="execution"><option value="rest">Descanso</option>${suggestions.map(({exercise})=>`<option value="${esc(exercise.id)}">${esc(exercise.name)}</option>`).join('')}</select></label><label class="form-label">Resultado<select name="outcome"><option value="helped">Ayudó</option><option value="unchanged">Sin cambio</option><option value="worse">Empeoró</option></select></label><button class="button button-outline">Guardar resultado</button></form>`;}
    status('Molestia guardada localmente. El plan no ha cambiado.');
   }
   if(form.matches('[data-outcome-form]')){await body.recordWildcardOutcome(ownerId,`${crypto.randomUUID()}:${f.get('execution')}`,f.get('outcome'),{issueId:currentIssue?.id,choice:f.get('execution')});await history();status('Resultado guardado en historial. El plan no ha cambiado.');form.remove();}
   if(form.matches('[data-mode-form]')){if(!planning)throw new Error('Planificación no disponible');previews=await planning.proposeSpecialModes({name:f.get('name'),start:f.get('start'),end:f.get('end'),place:f.get('place'),equipment:words(f.get('equipment')),minutes:Number(f.get('minutes')),days:Number(f.get('days'))});await reload();showPreviews();status(previews.length?'Elige una alternativa o conserva tu plan.':'No hay sesiones ni alternativas disponibles; tu plan se conserva.');}
   if(form.matches('[data-mode-return]')){previews=[await planning.proposeModeReturn(f.get('start'))];await reload();showPreviews();status('Revisa la vuelta antes de aprobar.');}
  }catch(error){status(`No se pudo completar: ${error.message}`);}finally{if(button)button.disabled=false;if(isMode)modeBusy=false;}
 };
 const change=event=>{
  if(event.target.matches('[data-body-form] select[name=side],[data-body-form] select[name=zone]'))syncMap();
  if(event.target.matches('[name=alarm]')&&event.target.checked){issueGeneration++;currentIssue=null;const result=root.querySelector('[data-body-result]');if(result)result.innerHTML=alarmMarkup();}};
 root.addEventListener('click',click);root.addEventListener('keydown',keydown);root.addEventListener('change',change);root.addEventListener('submit',submit);
 if(mode)reload().catch(error=>status(error.message));else history().catch(error=>status(error.message));if(fetcher&&library)fetcher('/exercise-library.json').then(r=>{if(!r.ok)throw new Error('Biblioteca no disponible');return r.json();}).then(data=>library.load(data)).catch(()=>status('Biblioteca no disponible; las opciones pueden quedar pendientes.'));
 return {destroy(){destroyed=true;root.removeEventListener('click',click);root.removeEventListener('keydown',keydown);root.removeEventListener('change',change);root.removeEventListener('submit',submit);}};
}
