import {mergeServerHistory,serverHistoryStatus} from '../history/server.js';
import {computeMetrics,groupActivity,groupMuscles,exerciseHistory} from '../stats/metrics.js';
import {computeAchievements} from '../stats/gamification.js';
import {buildReport} from '../stats/reports.js';
import {coverArtwork} from '../exercises/covers.js';
const esc=v=>String(v??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const origins={local:'Este dispositivo','legacy-demo':'Historial anterior',harbiz:'Harbiz',manual:'Manual','health-connect':'Health Connect'};
const states={scheduled:'Planificadas','in-progress':'En curso',completed:'Completadas',skipped:'Omitidas',rest:'Descansos'};
const originLabel=value=>Object.hasOwn(origins,value)?origins[value]:value;
const firstDate='0001-01-01',lastDate='9999-12-31';
const emptyActivity=new URL('../assets/xgym/graficos/grafico-barras-actividad-sin-registros.svg',import.meta.url).href;
const options=[['streaks','Rachas'],['messages','Mensajes'],['points','Puntos'],['rewards','Recompensas'],['badges','Insignias'],['challenges','Retos']];
const show=v=>v===null||v===undefined?'Sin datos':esc(v);
// A single marker summarizes each internal run of unobserved intervals per origin.
function adjacentInterval(interval,group,step){
 if(group==='month'){
  const [year,month]=interval.split('-').map(Number),index=year*12+month-1+step;
  return `${String(Math.floor(index/12)).padStart(4,'0')}-${String(index%12+1).padStart(2,'0')}`;
 }
 const date=new Date(`${interval}T00:00:00Z`);
 date.setUTCDate(date.getUTCDate()+step*(group==='week'?7:1));
 return date.toISOString().slice(0,10);
}
// The kit's cloud column is scaled from its 22-unit-wide path around the shared baseline.
function columnPath(percent){
 const h=Math.max(5,percent*.81),y=118-h/2;
 return `M0 ${y}c0 ${-h*.35} 22 ${-h*.63} 22 0s-1 ${h*.5} -11 ${h*.5} -11 ${-h*.15} -11 ${-h*.5}Z`;
}
export function activityChart(activity,group='day'){
 if(!activity.length)return `<div class="activity-empty"><img src="${emptyActivity}" alt=""><p>Sin actividad registrada en este intervalo.</p></div>`;
 const max=Math.max(0,...activity.map(row=>typeof row.volumeKg==='number'&&Number.isFinite(row.volumeKg)?row.volumeKg:0));
 const previous=new Map();
 return `<div class="activity-chart" role="region" tabindex="0" aria-label="Volumen conocido por intervalo y origen">${activity.map((row,index)=>{const before=previous.get(row.origin),firstMissing=before&&adjacentInterval(before,group,1),lastMissing=before&&adjacentInterval(row.interval,group,-1);previous.set(row.origin,row.interval);const gap=firstMissing&&firstMissing<row.interval?`<div class="activity-gap" data-chart-gap><span aria-hidden="true">⋯</span> Sin registros · ${esc(originLabel(row.origin))} · ${esc(firstMissing)}${lastMissing!==firstMissing?` – ${esc(lastMissing)}`:''}</div>`:'';const value=row.volumeKg,known=typeof value==='number'&&Number.isFinite(value)&&value>=0,kind=!known?'missing':value===0?'zero':'known',height=known&&max?Math.min(100,value/max*100):0;return `${gap}<div class="activity-chart-row" data-chart-value="${kind}"><div class="activity-chart-label"><span>${esc(row.interval)} · ${esc(originLabel(row.origin))}</span><strong>${known?`${esc(value)} kg`:'Sin datos'}</strong></div><div class="activity-track" aria-hidden="true"><svg viewBox="0 0 22 118" preserveAspectRatio="none"><defs><linearGradient id="activity-column-gradient-${index}" x2="1" y2="1" gradientTransform="rotate(90 .5 .5)"><stop stop-color="#E6D7F1"/><stop offset="1" stop-color="#9972C0"/></linearGradient></defs><path fill="url(#activity-column-gradient-${index})" d="${columnPath(height)}"/></svg></div></div>`;}).join('')}</div>`;
}
export function muscleMap(muscles){
 const zones=[{name:'Pecho',side:'Frente',terms:['pecho','pectorales','chest']},{name:'Abdomen',side:'Frente',terms:['abdomen','abdominales','abdominals']},{name:'Cuádriceps',side:'Frente',terms:['cuadriceps','quadriceps']},{name:'Espalda',side:'Espalda',terms:['espalda','dorsales','back']},{name:'Glúteos',side:'Espalda',terms:['gluteos','glutes']},{name:'Isquiotibiales',side:'Espalda',terms:['isquiotibiales','hamstrings']}];
 const fold=x=>(typeof x==='string'?x:'').normalize('NFD').replace(/[\u0300-\u036f]/g,'').toLowerCase().trim();
 const view=side=>`<figure><figcaption>${side}</figcaption><svg viewBox="0 0 160 220" width="160" height="220" role="img" aria-label="Mapa esquemático ${side.toLowerCase()}, detalle en la lista"><circle cx="80" cy="18" r="14" fill="#ddd"/><path d="M51 38 L109 38 L120 115 L104 125 L100 200 L82 200 L80 135 L78 135 L60 200 L42 200 L56 125 L40 115 Z" fill="#ddd"/>${zones.filter(z=>z.side===side).map((z,i)=>{const n=muscles.filter(m=>z.terms.includes(fold(m.muscle))).reduce((sum,m)=>sum+m.sets,0);return `<rect x="53" y="${45+i*48}" width="54" height="36" rx="12" fill="${n?'#8065ba':'#eee'}" opacity="${n?Math.min(1,.45+n*.08):1}"/>`;}).join('')}</svg></figure>`;
 return `<div style="display:flex;gap:1rem;flex-wrap:wrap">${view('Frente')}${view('Espalda')}</div><p>Morado: series registradas en zonas reconocidas; gris: sin correspondencia o datos, no cero. La intensidad no mide recuperación.</p><ul>${muscles.map(x=>`<li>${esc(x.muscle)}: ${x.sets} series · ${x.frequency} sesiones · ${esc(x.role??'sin clasificar')} · origen ${esc(x.origins.join(', '))}</li>`).join('')||'<li>Sin datos musculares declarados</li>'}</ul>`;
}
export function progressMarkup({metrics:m,settings={},group='week'}){
 const activity=groupActivity(m.daily,group);
 const start=m.range.start===firstDate?'':m.range.start;
 const end=m.range.end===lastDate?'':m.range.end;
 const period=start&&end?`${start} – ${end}`:start?`Desde ${start}`:end?`Hasta ${end}`:'Todo el historial';
 const motivation=computeAchievements(m.sessions,settings.motivation??{}),musclePeriods=groupMuscles(m.muscleEvents??[],group);const periodMaps=new Map();for(const row of musclePeriods){const key=JSON.stringify([row.interval,row.origin]),period=periodMaps.get(key)??{interval:row.interval,origin:row.origin,muscles:[]};period.muscles.push({...row,origins:[row.origin]});periodMaps.set(key,period);}
 return `<section aria-label="Estadísticas"><h2>Estadísticas e informes</h2><p>${esc(period)} · Origen: ${esc(({all:'Todos, separados en el detalle',own:'Propios',harbiz:'Harbiz'})[settings.origin??'all'])}</p>${(settings.widgets??['activity','muscles','records','motivation','pain']).includes('activity')?`<section class="progress-activity"><h3>Actividad por ${group==='day'?'día':group==='month'?'mes':'semana'}</h3><p>Volumen parcial conocido; no representa registros sin datos.</p>${activityChart(activity,group)}<table><thead><tr><th>Intervalo</th><th>Series</th><th>Volumen kg</th><th>Estado observado</th><th>Origen</th></tr></thead><tbody>${activity.map(a=>`<tr><td>${esc(a.interval)}</td><td>${show(a.sets)}</td><td>${show(a.volumeKg)}</td><td>${esc(Object.entries(a.statuses??{}).map(([k,v])=>`${Object.hasOwn(states,k)?states[k]:k}: ${v}`).join(', ')||'Sin datos')}</td><td>${esc(originLabel(a.origin))}</td></tr>`).join('')||'<tr><td colspan="5">Sin datos</td></tr>'}</tbody></table></section>`:''}<div class="stat-grid"><article><h3>Volumen conocido</h3><strong>${show(m.volumeKg)}${m.volumeKg===null?'':' kg'}</strong><p>${!m.performedSets?'Aparece al registrar repeticiones y carga.':`kg × repeticiones. Series con datos incompletos: ${m.unknownLoadSets}. Peso corporal: ${show(m.bodyweightSets)}. Material sin identificar: ${show(m.unknownEquipmentSets)}. Atribución incompleta: ${show(m.attributionUnknownSets)}.`}</p></article><article><h3>Series realizadas</h3><strong>${show(m.performedSets)}</strong></article><article><h3>Sesiones completadas</h3><strong>${show(m.completedSessions)}</strong></article></div><form data-stats-form><label class="form-label">Desde <input type="date" name="start" value="${esc(start)}"></label><label class="form-label">Hasta <input type="date" name="end" value="${esc(end)}"></label><label class="form-label">Origen <select name="origin"><option value="all" ${settings.origin==='all'?'selected':''}>Todos</option><option value="harbiz" ${settings.origin==='harbiz'?'selected':''}>Harbiz</option><option value="own" ${settings.origin==='own'?'selected':''}>Propios</option></select></label><label class="form-label">Agrupar por <select name="group">${[['day','Día'],['week','Semana (desde lunes)'],['month','Mes']].map(([v,l])=>`<option value="${v}" ${v===group?'selected':''}>${l}</option>`).join('')}</select></label><fieldset><legend>Widgets visibles</legend>${[['activity','Actividad'],['muscles','Mapa muscular'],['records','Marcas'],['motivation','Motivación'],['pain','Molestias']].map(([v,l])=>`<label><input type="checkbox" name="widget" value="${v}" ${(settings.widgets??['activity','muscles','records','motivation','pain']).includes(v)?'checked':''}> ${l}</label> `).join('')}</fieldset><fieldset><legend>Motivación opcional</legend>${options.map(([v,l])=>`<label><input type="checkbox" name="${v}" ${settings.motivation?.[v]?'checked':''}> ${l}</label> `).join('')}</fieldset><button class="button button-dark">Aplicar y guardar preferencias</button></form><p role="status" data-stats-status></p>
 ${(settings.widgets??['activity','muscles','records','motivation','pain']).includes('muscles')?`<section><h3>Mapa muscular · frente y espalda</h3><p>${esc(m.assumption)} Lista accesible de zonas declaradas; no se deduce una vista corporal sin correspondencia fiable.</p>${[...periodMaps.values()].map(period=>`<div data-muscle-period="${esc(period.interval)}" data-muscle-origin="${esc(period.origin)}"><h4>${esc(period.interval)} · ${esc(originLabel(period.origin))}</h4>${muscleMap(period.muscles)}</div>`).join('')||muscleMap([])}</section>`:''}
 ${(settings.widgets??['activity','muscles','records','motivation','pain']).includes('records')?`<section><h3>Marcas comparables</h3><p>Solo se comparan el mismo ejercicio y número de repeticiones; las variantes permanecen separadas.</p><ul>${m.records.map(r=>`<li>${esc(r.exerciseId)} · ${r.reps} repeticiones · ${r.kg} kg · ${esc(r.date)} · ${esc(originLabel(r.origin))}</li>`).join('')||'<li>Sin marcas con carga informada</li>'}</ul><h4>Comparativas dentro del intervalo</h4><ul>${(m.comparisons??[]).map(c=>`<li>${esc(c.exerciseId)} · ${c.reps} repeticiones: ${c.fromKg} kg (${esc(c.fromDate)}, ${esc(originLabel(c.fromOrigin))}) → ${c.toKg} kg (${esc(c.toDate)}, ${esc(originLabel(c.toOrigin))})</li>`).join('')||'<li>Sin dos fechas comparables</li>'}</ul></section>`:''}
 ${(settings.widgets??['activity','muscles','records','motivation','pain']).includes('motivation')?`<section><h3>Constancia y motivación</h3><p>Descanso y pausas no restan logros.</p><ul>${motivation.map(a=>`<li>${esc(a.label)}${a.value!==undefined?`: ${a.value}${a.target!==undefined?` / ${a.target}`:''}${a.achieved!==undefined?` · ${a.achieved?'conseguido':'en curso'}`:''}`:''}</li>`).join('')||'<li>Motivación opcional desactivada o sin sesiones.</li>'}</ul></section>`:''}
 ${(settings.widgets??['activity','muscles','records','motivation','pain']).includes('pain')?`<section><h3>Molestias en el tiempo</h3><p>Correlación no equivale a causalidad. Solo historial, sin cambios automáticos del plan.</p><ul>${m.sessions.flatMap(s=>[...(s.pain?[`<li>${esc(s.date)} · ${esc(s.pain)} · ${esc(originLabel(s.origin))}</li>`]:[]),...(s.exercisePain??[]).map(e=>`<li>${esc(s.date)} · ${esc(e.name)} · ${esc(e.pain)} · ${esc(originLabel(s.origin))}</li>`)]).join('')||'<li>Sin datos</li>'}</ul></section>`:''}<div><button type="button" data-stats-export="json">Descargar JSON</button> <button type="button" data-stats-export="csv">Descargar CSV</button><p>El informe usa el intervalo y origen elegidos. No incluye molestias ni datos personales.</p></div></section>`;
}
const foldHistory=value=>String(value??'').normalize('NFD').replace(/[\u0300-\u036f]/g,'').toLowerCase();
function matchingHistory(groups,query){
 const term=foldHistory(query.trim());
 return groups.filter(group=>[group.name,...group.names].some(name=>foldHistory(name).includes(term)));
}
function historyOptions(groups,selected){
 const counts=new Map();
 for(const group of groups)counts.set(group.name,(counts.get(group.name)??0)+1);
 return groups.map(group=>{
  const suffix=counts.get(group.name)>1?` · ${group.sessions[0].date} · ${group.id.slice(-12)}`:'';
  return `<option value="${esc(group.id)}" ${group.id===selected?'selected':''}>${esc(group.name+suffix)}</option>`;
 }).join('');
}
function historyDate(value){
 const date=String(value??'');
 if(!/^\d{4}-\d{2}-\d{2}$/.test(date))return date;
 return new Intl.DateTimeFormat('es-ES',{weekday:'long',day:'numeric',month:'long',year:'numeric',timeZone:'UTC'}).format(new Date(`${date}T12:00:00Z`));
}
function historyDetail(group){
 if(!group)return `<div class="exercise-history-empty"><figure class="exercise-history-cover">${coverArtwork()}</figure><p>No se encontraron ejercicios con ese nombre.</p></div>`;
 const totalSets=group.sessions.reduce((total,session)=>total+session.sets.length,0);
 return `<article class="exercise-history-hero"><figure class="exercise-history-cover">${coverArtwork(group.name,...group.names)}</figure><div class="exercise-history-hero-copy"><h3>${esc(group.name)}</h3><p>${group.sessions.length} ${group.sessions.length===1?'sesión':'sesiones'} · ${totalSets} ${totalSets===1?'serie registrada':'series registradas'}</p></div></article>${group.sessions.map(session=>`<article class="exercise-history-session"><h3><span>${esc(historyDate(session.date))}</span> <small>${esc(originLabel(session.origin))}</small></h3><ul class="exercise-history-sets">${session.sets.map((set,index)=>`<li><strong>Serie ${index+1}</strong><span>${set.reps===null?'Repeticiones: Sin datos':`${esc(set.reps)} repeticiones`}</span><span>${set.kg===null?'Carga: Sin datos':`${esc(set.kg)} kg`}</span>${set.variant||set.machine?`<small>${esc([set.variant,set.machine].filter(Boolean).join(' · '))}</small>`:''}</li>`).join('')}</ul></article>`).join('')}`;
}
function historyMarkup(groups,selected,query){
 if(!groups.length)return '<section class="exercise-history" aria-label="Historial de ejercicios"><div class="exercise-history-empty"><figure class="exercise-history-cover">'+coverArtwork()+'</figure><h2>Historial de ejercicios</h2><p>Aún no hay series realizadas registradas.</p></div></section>';
 const filtered=matchingHistory(groups,query),group=filtered.find(item=>item.id===selected);
 return `<section class="exercise-history" aria-label="Historial de ejercicios"><header class="exercise-history-head"><div><h2>Historial de ejercicios</h2><p>Consulta todas tus series realizadas.</p></div></header><div class="exercise-history-controls"><label class="form-label">Buscar ejercicio <input type="search" data-exercise-history-search value="${esc(query)}" placeholder="Nombre del ejercicio"></label><label class="form-label">Ejercicio <select data-exercise-history-select ${filtered.length?'':'disabled'}>${historyOptions(filtered,selected)}</select></label></div><p class="exercise-history-count" role="status" data-exercise-history-count>${group?`${group.sessions.length} ${group.sessions.length===1?'sesión':'sesiones'}`:''}</p><div class="exercise-history-detail" data-exercise-history-detail tabindex="0" role="region" aria-label="Series por fecha">${historyDetail(group)}</div></section>`;
}
export function mountProgress(root,{stats,ownerId,fetcher,onSaved,serverHistory}){
 let alive=true,data,settings,metrics,selectedExercise,historyQuery='',histories=[],serverResult=serverHistory?{status:'loading'}:null;const window=root.ownerDocument.defaultView,activeUrls=new Map();
 const revoke=url=>{const timer=activeUrls.get(url);if(timer===undefined)return;activeUrls.delete(url);window.clearTimeout(timer);window.URL.revokeObjectURL(url);};
 const draw=(preserve=false,update='')=>{
  const active=root.ownerDocument.activeElement;
  const historyFocused=preserve?['search','select','detail'].find(type=>active?.hasAttribute(`data-exercise-history-${type}`)):null;
  const caret=historyFocused==='search'?[active.selectionStart,active.selectionEnd]:null;
  const oldHistory=histories.find(item=>item.id===selectedExercise);
  const priorHistoryScroll=preserve?root.querySelector('[data-exercise-history-detail]')?.scrollTop??0:0;
  const focusedExport=preserve?active?.dataset.statsExport:null;
  const announcement=preserve?root.querySelector('[data-stats-status]')?.textContent:'';
  const old=[...root.querySelectorAll('form input, form select, form button')];
  const saved=preserve?old.map(e=>({name:e.name,value:e.value,checked:e.checked,type:e.type})):[];
  const focused=preserve?old.indexOf(active):-1;
  const range={start:settings.start??firstDate,end:settings.end??lastDate};
  const sessions=data.sessions.filter(s=>settings.origin==='harbiz'?s.origin==='harbiz':settings.origin==='own'?s.origin!=='harbiz':true);
  const evidence={sets:data.sets,catalogue:data.catalogue,mappings:data.mappings??[]};
  metrics=computeMetrics(sessions,evidence,range);
  histories=exerciseHistory(data.sessions,{...evidence,sources:data.sources??[]});
  const matching=matchingHistory(histories,historyQuery);
  const selectedGroup=matching.find(g=>g.id===selectedExercise)??matching.find(g=>oldHistory?.setIds.some(id=>g.setIds.includes(id)));
  selectedExercise=selectedGroup?.id??matching[0]?.id;
  root.innerHTML=serverHistoryStatus(serverResult)+historyMarkup(histories,selectedExercise,historyQuery)+(data.catalogueUnavailable?'<p role="status">Catálogo no disponible: se usan los datos de ejercicios guardados cuando existen; las demás atribuciones quedan sin identificar.</p>':'')+progressMarkup({metrics,settings,group:settings.group??'week'});
  if(!preserve)return;
  root.querySelector('[data-stats-status]').textContent=[announcement,update].filter(Boolean).join(' ');
  const inputs=[...root.querySelectorAll('form input, form select, form button')];
  for(let i=0;i<inputs.length;i++){
   const before=saved[i],input=inputs[i];
   if(!before||before.name!==input.name||before.type!==input.type)continue;
   if(input.type==='checkbox')input.checked=before.checked;else input.value=before.value;
  }
  if(selectedGroup&&oldHistory){
   const detail=root.querySelector('[data-exercise-history-detail]');
   if(detail)detail.scrollTop=priorHistoryScroll;
  }
  if(historyFocused){
   const control=root.querySelector(`[data-exercise-history-${historyFocused}]`);
   control?.focus({preventScroll:true});
   if(caret)control?.setSelectionRange(...caret);
  }else if(focused>=0)inputs[focused]?.focus();
  else if(focusedExport)root.querySelector(`[data-stats-export="${focusedExport}"]`)?.focus();
 };
 const submit=async e=>{if(!e.target.matches('[data-stats-form]'))return;e.preventDefault();e.stopPropagation();const f=new window.FormData(e.target),start=f.get('start')||firstDate,end=f.get('end')||lastDate;if(start>end){root.querySelector('[data-stats-status]').textContent='El inicio debe preceder al final.';return;}const next={start,end,origin:f.get('origin'),group:f.get('group'),widgets:f.getAll('widget'),motivation:Object.fromEntries(options.map(([v])=>[v,f.has(v)]))};try{settings=await stats.save(ownerId,next);onSaved?.();if(alive){draw();root.querySelector('[data-stats-status]').textContent='Preferencias guardadas en este dispositivo.';root.querySelector('[data-stats-form] button')?.focus();}}catch(error){root.querySelector('[data-stats-status]').textContent=`No se pudieron guardar las preferencias: ${error.message}`;}};
 const click=async e=>{const button=e.target.closest('[data-stats-export]');if(!button)return;let blob;try{blob=stats.buildReport&&serverResult?.status!=='ready'?await stats.buildReport(ownerId,{...metrics.range,origin:settings.origin??'all',group:settings.group??'week'},button.dataset.statsExport):buildReport(ownerId,metrics.range,button.dataset.statsExport,metrics,settings.group??'week');}catch(error){if(alive)root.querySelector('[data-stats-status]').textContent=`No se pudo generar el informe: ${error.message}`;return;}if(!alive)return;const url=window.URL.createObjectURL(blob),a=root.ownerDocument.createElement('a');activeUrls.set(url,window.setTimeout(()=>revoke(url),1000));a.href=url;a.download=`xgym-informe.${button.dataset.statsExport}`;a.click();};
 const updateHistory=(updateOptions=false)=>{
  const filtered=matchingHistory(histories,historyQuery);
  const group=filtered.find(item=>item.id===selectedExercise)??filtered[0];
  selectedExercise=group?.id;
  if(updateOptions){
   const select=root.querySelector('[data-exercise-history-select]');
   select.innerHTML=historyOptions(filtered,selectedExercise);
   select.disabled=!filtered.length;
  }
  const detail=root.querySelector('[data-exercise-history-detail]');
  detail.innerHTML=historyDetail(group);
  detail.scrollTop=0;
  root.querySelector('[data-exercise-history-count]').textContent=group?`${group.sessions.length} ${group.sessions.length===1?'sesión':'sesiones'}`:'';
 };
 const change=event=>{if(event.target.matches('[data-exercise-history-select]')){selectedExercise=event.target.value;updateHistory();}};
 const input=event=>{if(event.target.matches('[data-exercise-history-search]')){historyQuery=event.target.value;updateHistory(true);}};
 root.addEventListener('input',input);root.addEventListener('change',change);root.addEventListener('submit',submit);root.addEventListener('click',click);root.textContent='Cargando estadísticas locales…';
 (async()=>{try{data=await stats.load();if(!alive)return;settings=data.settings;draw();if(serverHistory){
    serverHistory.load().then(async result=>{
     if(!alive)return;
     if(result.status==='ready'){
      const merged=await mergeServerHistory(data,result.data);
      if(!alive)return;
      data={...data,sessions:merged.sessions,sets:merged.sets,sources:merged.sources};
     }
     serverResult=result;draw(true);
    }).catch(()=>{if(alive){serverResult={status:'unavailable'};draw(true);}});
   }if(fetcher){try{const response=await fetcher('/exercise-library.json');if(!response.ok)throw new Error('Catálogo no disponible');const loaded=await stats.loadCatalogue?.(await response.json());if(!alive)return;data.catalogue=loaded?.exercises??data.catalogue;data.catalogueUnavailable=false;draw(true,'Catálogo actualizado.');}catch{if(!alive)return;data.catalogueUnavailable=true;draw(true,'Catálogo no disponible.');}}}catch(error){if(alive)root.textContent=`No se pudieron cargar las estadísticas: ${error.message}`;}})();
 return {destroy(){alive=false;root.removeEventListener('input',input);root.removeEventListener('change',change);root.removeEventListener('submit',submit);root.removeEventListener('click',click);for(const url of activeUrls.keys())revoke(url);}};
}
