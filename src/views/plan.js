import {mergeServerHistory,serverHistoryStatus} from '../history/server.js';
import {addDays,validateProfile,plannedExercise} from '../planning/planner.js';
const esc=v=>String(v??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const words=value=>String(value??'').split(',').map(x=>x.trim()).filter(Boolean);
const label=s=>({completed:'Completada','in-progress':'En curso',scheduled:'Prevista',rest:'Descanso',skipped:'Omitida'}[s]??'Sin datos');
const calendarDays = ['Lunes', 'Martes', 'Miércoles', 'Jueves', 'Viernes', 'Sábado', 'Domingo'];
const calendarMinuteText = new Intl.NumberFormat('es-ES', {maximumFractionDigits: 1});
function calendarActivity(sessions) {
 const elapsed = sessions.reduce((total, session) => {
  const duration = session.presentation?.elapsed;
  return session.status === 'completed' && Number.isFinite(duration) && duration > 0 ? total + duration : total;
 }, 0);
 if (!elapsed) return {level: 'unknown', label: 'Sin minutos registrados'};
 const minutes = elapsed / 60;
 return {level: minutes >= 20 ? 'long' : minutes >= 10 ? 'medium' : 'short',
  label: elapsed < 60 ? 'Menos de un minuto registrado' : `${calendarMinuteText.format(minutes)} min registrados`};
}

const placeLabel=value=>({home:'Casa',gym:'Gimnasio',outdoor:'Exterior'}[value]??value??'Lugar sin informar');
const prescription=(exercise,set)=>set.planned??{reps:exercise.targetReps??null,kg:null};
const measure=(value,unit)=>value===null||value===undefined?`Sin prescribir (${unit})`:`${esc(value)} ${unit}`;
const dayView=item=>item.presentation??(item.legacyDay?{...item.legacyDay,date:item.date,place:item.place,planStatus:item.status}:item);
export const summary=(items,{proposed=false}={})=>items.map(item=>{
 const d=dayView(item),kept=d.preserved||['completed','in-progress'].includes(d.planStatus)||d.status==='completed';
 return `<li><strong>${esc(d.date)} · ${esc(d.title??label(d.planStatus??d.status))}</strong>${kept?' · Trabajo conservado':proposed?(d.planStatus==='rest'||d.planStatus==='skipped'||!d.exercises?.length?' · Descanso':' · Sesión nueva'):''}<p>${esc(placeLabel(d.place))} · Duración: ${d.plannedMinutes===null||d.plannedMinutes===undefined?'sin informar':`${esc(d.plannedMinutes)} min`}</p>${d.exercises?.length&&!['rest','skipped'].includes(d.planStatus)?`<ul>${d.exercises.map(e=>`<li><strong>${esc(e.name)}</strong> · ${e.sets.length} series · Descanso: ${e.rest===null||e.rest===undefined?'sin informar':`${esc(e.rest)} s`}<ol>${e.sets.map((set,i)=>{const p=prescription(e,set);return `<li>Serie ${i+1}: ${measure(p.reps,'repeticiones')} · ${measure(p.kg,'kg')}${set.done?` · Realizada (se conserva): ${measure(set.actual?.reps??set.reps,'repeticiones')} · ${measure(set.actual?.kg??set.kg,'kg')}`:''}</li>`;}).join('')}</ol></li>`).join('')}</ul>`:'<p>Sin series previstas · descanso o día sin planificación.</p>'}</li>`;
}).join('');
export function comparison(preview,sessions){
 if(Array.isArray(preview.comparison)&&preview.comparison.length){
  return {before:preview.comparison.filter(row=>row.before).map(row=>({...row.before,date:row.date,preserved:row.preserved||row.before.preserved})),after:preview.comparison.filter(row=>row.after).map(row=>({...row.after,date:row.date,preserved:row.preserved||row.after.preserved})),messages:[]};
 }
 const affected=new Set(),after=[],messages=[];
 for(const change of preview.changes){
  if(change.type==='replace-days'){
   const dates=change.days.map(d=>d.date).sort(),start=dates[0],end=dates.at(-1);
   const changedDates=new Set(dates);sessions.filter(s=>changedDates.has(s.date)).forEach(s=>affected.add(s.id));
   after.push(...change.days.map(d=>({...d,place:d.preserved?d.place:change.place})));
   messages.push(`Rango afectado: ${start} — ${end}`);
  }else if(change.type==='move'||change.type==='status'){
   const session=sessions.find(s=>s.id===change.sessionId);if(!session)continue;affected.add(session.id);const day=dayView(session);
   messages.push(change.type==='move'?`${day.title??'Sesión'}: ${session.date} → ${change.date}`:`${day.title??'Sesión'} · ${session.date}: ${label(change.status)}`);
   after.push({...day,date:change.date??session.date,planStatus:change.status??session.status,...(Object.hasOwn(change,'plannedMinutes')?{plannedMinutes:change.plannedMinutes}:{})});
  }else if(change.type==='progression'){
   for(const session of sessions){
    const day=dayView(session);if(session.status!=='scheduled'||!day.exercises.some(e=>(e.canonicalId??e.id)===change.exerciseId))continue;
    affected.add(session.id);after.push({...day,exercises:day.exercises.map(e=>(e.canonicalId??e.id)!==change.exerciseId?e:{...e,sets:e.sets.map(set=>set.done?set:{...set,planned:change.planned})})});
   }
  }
 }
 return {before:sessions.filter(s=>affected.has(s.id)).sort((a,b)=>a.date.localeCompare(b.date)),after,messages};
}
/** P01–P07. All writes are service calls; no persistence transport in views. */
export function mountPlan(root,{planning,library,fetch:fetcher=globalThis.fetch,state,onState,onSession,context={},serverHistory}){
 const window=root.ownerDocument.defaultView;const abort=new AbortController();let destroyed=false,busy=false,error='',notice='',data={plan:{revision:0},sessions:[],routines:[],proposals:[]},previews=[],selectedPreview=0;
 let weekRequest=null,focusPlanner=false,serverResult=serverHistory?{status:'loading'}:null,calendarSessions=[],calendarGeneration=0;
 let period=context.period??state.week[0].date,mode=context.mode??'week',selected=context.selected??state.week[state.selectedDay]?.date??period,profile={...state.profile,equipment:state.profile.equipment??[],restrictions:state.profile.restrictions??[]},catalogue=[];
 const button=(action,text,attrs='')=>`<button type="button" class="button button-outline" data-plan-action="${action}" ${attrs} ${busy?'disabled':''}>${text}</button>`;
 const formProfile=()=>`<div class="form-columns"><label class="form-label">Días disponibles (1–7)<input name="days" type="number" min="1" max="7" step="1" required value="${profile.days}"></label><label class="form-label">Duración por sesión · minutos<input name="minutes" type="number" min="0" step="any" required value="${profile.minutes}"></label><label class="form-label">Lugar<select name="place">${['home','gym','outdoor'].map((v,i)=>`<option value="${v}" ${v===profile.place?'selected':''}>${['Casa','Gimnasio','Exterior'][i]}</option>`).join('')}</select></label><label class="form-label">Material disponible (separado por comas)<input name="equipment" value="${esc(profile.equipment.join(', '))}" placeholder="rack, mancuernas"></label><label class="form-label">Restricciones declaradas (ID, patrón o músculo)<input name="restrictions" value="${esc(profile.restrictions.join(', '))}" placeholder="squat, hombro"></label><label class="form-label">Desde (también fechas pasadas)<input name="startDate" type="date" required value="${esc(period)}"></label><label class="form-label">Bloque · semanas<input name="weeks" type="number" min="1" max="12" value="1" required></label></div>`;
 function render(){
  Object.assign(context,{period,mode,selected});
  if(destroyed)return;
  const start=mode==='month'?period.slice(0,7)+'-01':period;
  const count=mode==='month'?new Date(Date.UTC(Number(period.slice(0,4)),Number(period.slice(5,7)),0)).getUTCDate():7;
  const dates=Array.from({length:count},(_,i)=>addDays(start,i));
  const historyIds=new Set((data.historySessions??[]).map(s=>s.id));
  const sessions=calendarSessions.filter(s=>s.date===selected);const preview=previews[selectedPreview];const compared=preview?comparison(preview,data.sessions):null;const routineStart=mode==='week'?period:selected;
  const rows=preview?.comparison??[];
  const reasonCounts=new Map();for(const row of rows)for(const reason of new Set(row.reasons??[]))reasonCounts.set(reason,(reasonCounts.get(reason)??0)+1);
  const commonReasons=[...new Set([...(preview?.reasons??[]),...[...reasonCounts].filter(([,count])=>count>1).map(([reason])=>reason)])];
  const reasonSet=new Set(commonReasons);
  const firstDay = (new Date(`${start}T12:00:00Z`).getUTCDay()+6)%7;
  const month = mode === 'month';
  const dateLabel = date => new Intl.DateTimeFormat('es-ES',{day:'numeric',month:'long',timeZone:'UTC'}).format(new Date(`${date}T12:00:00Z`));
  const periodLabel = month
    ? new Intl.DateTimeFormat('es-ES',{month:'long',year:'numeric',timeZone:'UTC'}).format(new Date(`${start}T12:00:00Z`))
    : `${dateLabel(dates[0])} – ${dateLabel(dates.at(-1))}`;
  root.innerHTML=`<section class="planning-panel" aria-label="Planificación">
  <div class="section-title"><h2>${month?'Calendario':'Programa tu semana'}</h2>${button('back','← Volver a mi semana')}</div>
  ${serverHistoryStatus(serverResult)}
  <div class="planning-actions">${button('week','Semana',`aria-pressed="${!month}"`)}${button('month','Mes',`aria-pressed="${month}"`)}${serverResult?.status==='ready'&&serverResult.data.sessions.length?button('latest-history','Último entrenamiento'):''}</div>
  <div class="planning-period">${button('previous','‹','aria-label="Periodo anterior"')}<strong>${esc(periodLabel)}</strong>${button('next','›','aria-label="Periodo siguiente"')}</div>
  <div class="planning-calendar" data-calendar-mode="${mode}" aria-label="Calendario ${month?'mensual':'semanal'}">
    ${month ? calendarDays.map(name=>`<span aria-label="${name}">${name[0]}</span>`).join('') + '<span aria-hidden="true"></span>'.repeat(firstDay) : ''}
    ${dates.map(date=>{
     const daySessions=calendarSessions.filter(s=>s.date===date);
     const activity=calendarActivity(daySessions);
     const status=daySessions.length>1 ? `${daySessions.length} sesiones` : label(daySessions[0]?.status);
     const completed=daySessions.some(session=>session.status==='completed');
     const exerciseCount=daySessions.reduce((total,session)=>total+(dayView(session).exercises?.length??0),0);
     const exerciseLabel=exerciseCount?`${exerciseCount} ej.`:completed?'Sesión':'';
     return `<button type="button" data-plan-date="${date}" aria-pressed="${date===selected}" data-activity-level="${activity.level}" ${completed?'data-has-history="true"':''} aria-label="${dateLabel(date)} · ${status}${exerciseCount?` · ${exerciseCount} ejercicios`:''} · ${activity.label}"><strong>${date.slice(8)}</strong><small>${status}</small>${exerciseLabel?`<span class="calendar-exercise-count" aria-hidden="true">${exerciseLabel}</span>`:''}</button>`;
    }).join('')}
  </div>
  ${month ? '<p class="planning-legend">Ej. = ejercicios previstos o registrados · Borde morado: entrenamiento realizado · Sin minutos registrados · Menos de 10 min · 10–19 min · 20 min o más</p>' : ''}
  <p role="status">${busy?'Guardando o cargando…':esc(notice)}</p>${error?`<p role="alert" class="soft-note">${esc(error)}</p>`:''}
  <article class="planning-detail"><h3>${esc(selected)} · Detalle</h3>${sessions.length?sessions.map(s=>`<div><p>${esc(label(s.status))} · ${esc(s.place)} · Origen: ${esc(s.origin)} · Revisión ${s.revision} · Plan ${s.planRevision??0}</p><ul>${summary([s])}</ul>${s.remoteSource?'<p>Historial del servidor · solo lectura</p>':historyIds.has(s.id)||s.readOnlySource||s.origin==='harbiz'?`<button type="button" class="button button-outline" data-action="history-edit" data-session-id="${esc(s.id)}" ${busy?'disabled':''}>Ver historial${s.readOnlySource||s.origin==='harbiz'?' (solo lectura)':''}</button>`:`${button('open','Abrir sesión completa',`data-id="${esc(s.id)}"`)}${s.status==='scheduled'?button('move','Recolocar / omitir',`data-id="${esc(s.id)}"`):''}`}</div>`).join(''):'<p>Sin datos para esta fecha. No se interpreta como actividad cero.</p>'}</article>
  ${preview?`<section class="planning-preview"><h2>Revisar propuesta</h2>${previews.length>1?`<label class="form-label">Alternativas<select data-plan-option ${busy?'disabled':''}>${previews.map((p,i)=>`<option value="${i}" ${i===selectedPreview?'selected':''}>${p.changes[0]?.type==='replace-days'?`${i===0?'Principal':`Alternativa ${i}`} · ${p.unfilled==null?'huecos sin informar':`${esc(p.unfilled)} ${p.unfilled===1?'hueco':'huecos'}`}`:`Opción ${i+1} · ${esc(p.changes[0]?.date??label(p.changes[0]?.status))}`}</option>`).join('')}</select></label>`:''}${preview.unfilled!=null?`<p>Huecos sin cubrir: ${esc(preview.unfilled)}</p>`:''}<p>Las sesiones terminadas o en curso y sus series se conservan. La revisión anterior permanece recuperable en la copia de datos.</p>${button('approve','Aprobar propuesta explícitamente',!preview.changes.length?'disabled':'')}${button('cancel','Conservar plan actual')}<details><summary>Ver comparación, motivos y procedencia</summary><div class="planning-compare"><article><h3>Antes · plan vigente</h3><ul>${summary(compared.before)}</ul>${!compared.before.length?'<p>Sin sesiones anteriores en el rango afectado.</p>':''}</article><article><h3>Después · cambios propuestos</h3>${compared.messages.map(message=>`<p>${esc(message)}</p>`).join('')}<ul>${summary(compared.after)}</ul>${!preview.changes.length?'<p>Propuesta vacía: el plan actual se conserva.</p>':''}</article></div>${commonReasons.length?`<h3>Motivos comunes</h3><ul>${commonReasons.map(r=>`<li>${esc(r)}</li>`).join('')}</ul>`:''}${rows.length?`<h3>Detalle por fecha</h3><ul>${rows.map(row=>{const reasons=[...new Set(row.reasons??[])].filter(reason=>!reasonSet.has(reason));return `<li><strong>${esc(row.date)}</strong>${row.preserved?' · Trabajo conservado':''}${row.sourceIds?.length?`<p>Sesiones de origen: ${row.sourceIds.map(esc).join(', ')}</p>`:'<p>Sin sesiones de origen.</p>'}${reasons.length?`<ul>${reasons.map(reason=>`<li>${esc(reason)}</li>`).join('')}</ul>`:''}</li>`;}).join('')}</ul>`:''}</details></section>`:''}
  <details open><summary>Planificar semana o bloque</summary><form data-plan-form>${formProfile()}<p class="form-help">Material y restricciones deben coincidir con la ficha de biblioteca. Disponibilidad no obliga a completar todos los huecos: mínimo 2 días entre estímulos musculares y máximo 4 por 7 días; 10 minutos por movimiento, máximo 5. Reglas revisables sin validación clínica. Sueño, esfuerzo y molestias solo quedan en historial.</p><button class="button button-dark" type="submit" ${busy?'disabled':''}>Revisar propuesta</button></form></details>
  <details><summary>Mis rutinas y plantillas</summary><p>Guardar una rutina no sustituye el plan. Duplicar crea una copia con nuevos IDs; usarla siempre pasa por propuesta y revisión de vídeos.</p><form data-routine-save><p data-routine-range>${mode==='month'?'Semana desde la fecha seleccionada':'Semana visible'}: ${esc(routineStart)} — ${esc(addDays(routineStart,6))}</p><label class="form-label">Nombre<input name="name" required maxlength="100" placeholder="Mi semana"></label><button class="button button-outline" ${busy?'disabled':''}>Guardar semana visible como rutina</button></form><ul>${data.routines.map(r=>`<li data-routine-id="${esc(r.id)}"><strong>${esc(r.name)}</strong> · revisión ${r.revision}${button('use-routine','Proponer rutina',`data-id="${esc(r.id)}"`)}${button('copy-routine','Duplicar',`data-id="${esc(r.id)}"`)}${button('edit-routine','Editar',`data-id="${esc(r.id)}"`)}</li>`).join('')}</ul><form data-routine-create><h3>Crear rutina propia</h3><label class="form-label">Nombre<input name="name" required maxlength="100"></label><label class="form-label">Repeticiones objetivo<input name="reps" type="number" min="1" max="100" value="${editing?esc(editing.reps):8}" ${editing?'placeholder="Conservar por ejercicio"':'required'}></label><label class="form-label">Series por ejercicio<input name="sets" type="number" min="1" max="10" value="${editing?esc(editing.sets):3}" ${editing?'placeholder="Conservar por ejercicio"':'required'}></label><p>${editing?'Los valores en blanco conservan cada prescripción. Cambiar un valor común lo aplica explícitamente a los ejercicios seleccionados del primer día. El resto de campos y días se conserva.':''}</p><p>Se guarda una semana con sesión en el primer día; al proponerla se comprueban tiempo, material y recuperación.</p>${[...catalogue,...(editing?.days[0]?.exercises??[]).filter(e=>!catalogue.some(c=>c.id===e.id))].map(ex=>`<label class="planning-choice"><input type="checkbox" name="exerciseId" value="${esc(ex.id)}">${esc(ex.name)} · ${esc(ex.pattern)} · ${esc((ex.primaryMuscles??ex.muscles??[]).join(', '))} · ${esc(Array.isArray(ex.equipment)?ex.equipment.join(', '):ex.equipment)}</label>`).join('')||'<p>No hay ejercicios con vídeo validado. Revisa la biblioteca.</p>'}<button class="button button-outline" ${busy||(!catalogue.length&&!editing)?'disabled':''}>Guardar rutina propia</button></form></details>
  <details><summary>Revisar progresión objetiva</summary><form data-progression-form><label class="form-label">Ejercicio<select name="exerciseId">${catalogue.map(e=>`<option value="${esc(e.id)}">${esc(e.name)}</option>`).join('')}</select></label><label class="form-label">Repeticiones objetivo<input name="targetReps" type="number" min="1" max="100" value="10" required></label><button class="button button-outline" ${busy||!catalogue.length?'disabled':''}>Revisar progresión / estancamiento / descarga</button></form><p>Tres sesiones completas objetivas; aumento máximo 5 %, regresión 5 % bajo el 80 % del objetivo, descarga 10 % por frecuencia elevada. Ningún cambio automático.</p></details></section>`;
 }
 async function run(action){if(busy||destroyed)return;busy=true;error='';render();try{await action();}catch(e){if(!destroyed)error=`No se aplicó el cambio: ${e.message}. Si otra ventana cambió los datos, descarga tu trabajo y recarga para recalcular.`;}finally{busy=false;render();if(focusPlanner&&!destroyed){focusPlanner=false;root.querySelector('[data-plan-form] button[type=submit]')?.focus();}}}
 const setWeekPreviews=draft=>{previews=[draft,...(draft.alternatives??[])];selectedPreview=0;};
 async function reload(){data=await planning.load();await refreshCalendar();}
 async function refreshCalendar(){
  const generation=++calendarGeneration;
  const activeIds=new Set(data.sessions.map(s=>s.id));
  const sessions=[...data.sessions,...(data.historySessions??[]).filter(s=>!activeIds.has(s.id))];
  const merged=await mergeServerHistory({sessions},serverResult?.data);
  if(generation===calendarGeneration)calendarSessions=merged.sessions;
 }
 function redrawRemoteCalendar(){
  const controls=[...root.querySelectorAll('form input,form select,form textarea')];
  const active=controls.indexOf(root.ownerDocument.activeElement);
  const values=controls.map(control=>({name:control.name,type:control.type,value:control.value,checked:control.checked}));
  const opened=[...root.querySelectorAll('details')].map(detail=>detail.open);
  render();
  const next=[...root.querySelectorAll('form input,form select,form textarea')];
  next.forEach((control,index)=>{const saved=values[index];if(saved?.name!==control.name||saved.type!==control.type)return;if(control.type==='checkbox'||control.type==='radio')control.checked=saved.checked;else control.value=saved.value;});
  [...root.querySelectorAll('details')].forEach((detail,index)=>{if(opened[index]!==undefined)detail.open=opened[index];});
  next[active]?.focus({preventScroll:true});
 }
 const click=event=>{
  const date=event.target.closest('[data-plan-date]');if(date){selected=date.dataset.planDate;render();if(mode==='month'&&event.detail>0)root.querySelector('.planning-detail')?.scrollIntoView?.({block:'start',behavior:'smooth'});return;}
  const target=event.target.closest('[data-plan-action]');if(!target)return;const action=target.dataset.planAction;
  if(action==='week'||action==='month'){mode=action;render();return;}
  if(action==='previous'||action==='next'){const delta=action==='next'?1:-1;if(mode==='week')period=addDays(period,delta*7);else{const d=new Date(`${period.slice(0,7)}-01T12:00:00Z`);d.setUTCMonth(d.getUTCMonth()+delta);period=d.toISOString().slice(0,10);}selected=period;render();return;}
  if(action==='back'){onState(state,{close:true});return;}
  if(action==='latest-history'&&serverResult?.status==='ready'){
   const last=serverResult.data.sessions.map(s=>s.date).sort().at(-1);
   if(last){selected=last;period=mode==='week'?addDays(last,-((new Date(`${last}T12:00:00Z`).getUTCDay()+6)%7)):last;render();}
   return;
  }
  run(async()=>{
   if(action==='approve'){const preview=previews[selectedPreview];await library?.load();try{await planning.approveProposal(planning.ownerId,preview.id,preview.baseRevision);}catch(e){if(weekRequest&&String(e.message).includes('Propuesta obsoleta')){await reload();setWeekPreviews(await planning.proposeWeek(weekRequest.profile,weekRequest.startDate,weekRequest.weeks));notice='La propuesta había quedado obsoleta. Revisa la nueva comparación antes de aprobar.';return;}throw e;}previews=[];weekRequest=null;notice='Propuesta aprobada. Revisión anterior conservada.';state=planning.currentState();onState(state);if(!destroyed)await reload();}
   if(action==='cancel'){await Promise.all(previews.map(p=>planning.rejectProposal(planning.ownerId,p.id)));previews=[];weekRequest=null;notice='Plan conservado.';focusPlanner=true;}
   if(action==='move'){weekRequest=null;previews=await planning.proposeReschedule({sessionId:target.dataset.id,fromDate:addDays(selected,1),toDate:addDays(selected,14)});selectedPreview=0;}
   if(action==='open'){await planning.selectWeek(selected);state=planning.currentState();onSession(state);}
   if(action==='copy-routine'){await planning.duplicateRoutine(planning.ownerId,target.dataset.id);await reload();notice='Copia guardada con nuevos IDs.';}
   if(action==='use-routine'){weekRequest=null;previews=[await planning.proposeRoutine(planning.ownerId,target.dataset.id,period,profile)];selectedPreview=0;}
   if(action==='edit-routine'){
    const r=data.routines.find(r=>r.id===target.dataset.id),first=r.days[0]?.exercises??[];
    const uniform=values=>values.length&&values.every(value=>value===values[0])?String(values[0]):'';
    editing={id:r.id,revision:r.revision,name:r.name,ids:first.map(e=>e.id),days:structuredClone(r.days),reps:uniform(first.map(e=>e.targetReps)),sets:uniform(first.map(e=>e.sets.length))};
   }
  });
 };
 let editing=null;
 const readProfile=form=>{const f=new window.FormData(form);profile={...profile,days:Number(f.get('days')),minutes:Number(f.get('minutes')),place:f.get('place'),equipment:words(f.get('equipment')),restrictions:words(f.get('restrictions'))};validateProfile(profile);return f;};
 const submit=event=>{const form=event.target;if(!form.matches('[data-plan-form],[data-routine-save],[data-routine-create],[data-progression-form]'))return;event.preventDefault();event.stopPropagation();
  let f;try{f=form.matches('[data-plan-form]')?readProfile(form):new window.FormData(form);}catch(e){error=e.message;render();return;}
  run(async()=>{
   if(form.matches('[data-plan-form]')){period=f.get('startDate');weekRequest={profile:structuredClone(profile),startDate:period,weeks:Number(f.get('weeks'))};setWeekPreviews(await planning.proposeWeek(weekRequest.profile,period,weekRequest.weeks));}
   if(form.matches('[data-progression-form]')){weekRequest=null;previews=[await planning.suggestProgression({exerciseId:f.get('exerciseId'),targetReps:Number(f.get('targetReps'))})];selectedPreview=0;}
   if(form.matches('[data-routine-save]')){const days=await planning.readWeek(mode==='week'?period:selected);await planning.saveRoutine(planning.ownerId,{id:crypto.randomUUID(),revision:0,name:f.get('name'),days});await reload();notice='Rutina guardada. Plan conservado.';}
   if(form.matches('[data-routine-create]')){
    const ids=f.getAll('exerciseId');if(!ids.length)throw new Error('Selecciona ejercicios');
    const reps=f.get('reps'),sets=f.get('sets');
    for(const [value,max]of [[reps,100],[sets,10]])if(value!==''&&(!Number.isInteger(Number(value))||Number(value)<1||Number(value)>max))throw new Error('Prescripción no válida');
    const originals=editing?.days[0]?.exercises??[];
    const orderedIds=[...originals.filter(e=>ids.includes(e.id)).map(e=>e.id),...ids.filter(id=>!originals.some(e=>e.id===id))];
    const selectedExercises=orderedIds.map(id=>{
     const existing=originals.find(e=>e.id===id),entry=catalogue.find(e=>e.id===id);
     if(!existing&&!entry)throw new Error('Ejercicio no disponible');
     const exercise=existing?structuredClone(existing):plannedExercise(entry,profile.goal);
     const repsChanged=!existing||(reps!==''&&reps!==editing.reps);
     const setsChanged=!existing||(sets!==''&&sets!==editing.sets);
     if(repsChanged){exercise.targetReps=Number(reps||8);exercise.sets=exercise.sets.map(set=>({...set,...(set.planned?{planned:{...set.planned,reps:exercise.targetReps}}:{})}));}
     if(setsChanged){const count=Number(sets||3);exercise.sets=Array.from({length:count},(_,index)=>exercise.sets[index]??{planned:{reps:exercise.targetReps,kg:null},reps:null,kg:null,done:false});}
     return exercise;
    });
    const days=editing?editing.days.map((day,i)=>i===0?{...day,exercises:selectedExercises}:day):state.week.map((day,i)=>({date:day.date,title:i===0?'Rutina propia':'Recuperación',status:'pending',exercises:i===0?selectedExercises:[],note:'',elapsed:0,startedAt:null}));
    await planning.saveRoutine(planning.ownerId,{id:editing?.id??crypto.randomUUID(),revision:editing?.revision??0,name:f.get('name'),days});editing=null;await reload();notice='Rutina guardada sin modificar el plan.';
   }
  });
 };
 const change=e=>{if(e.target.matches('[data-plan-option]')){if(busy){e.target.value=String(selectedPreview);return;}selectedPreview=Number(e.target.value);render();root.querySelector('[data-plan-option]')?.focus();}};
 // Editing controls are reinstated after status renders; persisted routines are
 // only changed by submitting the explicit routine form.
 const plainRender=render;render=()=>{plainRender();if(context.routineId&&!destroyed){const row=[...root.querySelectorAll('[data-routine-id]')].find(el=>el.dataset.routineId===context.routineId);if(row){row.closest('details').open=true;row.querySelector('button')?.focus();row.scrollIntoView?.({block:'center'});delete context.routineId;}}if(editing&&!destroyed){const form=root.querySelector('[data-routine-create]');form.closest('details').open=true;form.querySelector('[name="name"]').value=editing.name;form.querySelectorAll('[name="exerciseId"]').forEach(i=>i.checked=editing.ids.includes(i.value));form.querySelector('h3').textContent='Editar rutina (sesión del primer día)';}};
 root.addEventListener('click',click);root.addEventListener('submit',submit);root.addEventListener('change',change);render();
 run(async()=>{await reload();if(context.rescheduleId){previews=await planning.proposeReschedule({sessionId:context.rescheduleId,fromDate:addDays(selected,1),toDate:addDays(selected,14)});delete context.rescheduleId;}if(destroyed)return;const response=await fetcher('/exercise-library.json',{signal:abort.signal,cache:'no-store'});if(!response.ok)throw new Error('No se pudo cargar la biblioteca');const entries=await response.json();if(destroyed)return;await library?.load(entries);catalogue=library?.recommendable?.()??[];await reload();});
 if(serverHistory)serverHistory.load().then(async result=>{if(destroyed)return;serverResult=result;await refreshCalendar();if(!destroyed&&!busy)redrawRemoteCalendar();}).catch(()=>{if(!destroyed){serverResult={status:'unavailable'};if(!busy)redrawRemoteCalendar();}});
 return {destroy(){destroyed=true;abort.abort();root.removeEventListener('click',click);root.removeEventListener('submit',submit);root.removeEventListener('change',change);}};
}
