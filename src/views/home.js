import {toLocalDate} from '../domain/dates.js';
const esc=value=>String(value??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
export function homeModel({sessions=[],now,timeZone}){
 sessions=sessions.filter(s=>!s.deletedAt&&!(s.origin==='local'&&s.planRevision===0&&s.status==='rest'&&!s.setIds?.length));
 const date=toLocalDate(new Date(now()),timeZone);
 return {date,today:sessions.find(s=>s.date===date)??null,upcoming:sessions.filter(s=>s.date>date).sort((a,b)=>a.date.localeCompare(b.date)).slice(0,5),completed:sessions.filter(s=>s.status==='completed').length};
}
export function homeView({sessions,now,timeZone,layout,name,loading=false}){
 const model=homeModel({sessions,now,timeZone}),today=model.today;
 const open=s=>`<button class="button button-outline" data-shell-action="open-session" data-id="${esc(s.id)}" data-date="${esc(s.date)}" data-status="${esc(s.status)}">Abrir ${esc(s.date)}</button>`;
 const content={
  today:`<div class="eyebrow">${esc(model.date)} · HOY</div><h2>${loading?'Cargando tus datos…':today?esc(today.legacyDay?.title??today.title??'Tu día'):'Hoy no hay sesión planificada'}</h2><p>${today?.status==='rest'?'Descansar forma parte de tu plan.':today?`Origen: ${esc(today.origin??'local')} · ${today.status==='completed'?'Completada':'Tu plan guardado'}`:'Puedes consultar tu calendario o revisar una propuesta. No hemos creado un entrenamiento por ti.'}</p><div class="shell-actions">${today?open(today):''}<button class="button button-dark" data-action="plan-open">Planificar · calendario, bloques y rutinas</button></div><div class="shell-actions"><button data-shell-action="unexpected" data-kind="cannot" ${today?'':'disabled'}>No puedo</button><button data-shell-action="unexpected" data-kind="pain" ${today?'':'disabled'}>Molestias</button><button data-shell-action="unexpected" data-kind="special" ${today?'':'disabled'}>Situación especial</button></div>`,
  upcoming:`<h2>Próximos días</h2>${model.upcoming.length?model.upcoming.map(s=>`<div class="home-next"><div><strong>${esc(s.date)}</strong><p>${s.status==='rest'?'Descanso':esc(s.legacyDay?.title??'Entrenamiento')}</p></div>${open(s)}</div>`).join(''):'<p>No hay próximos entrenos o descansos guardados.</p>'}`,
  history:`<h2>Tu recorrido</h2>${model.completed?`<p class="home-metric">${model.completed}</p><p>Sesiones completadas en tus registros.</p>`:'<p>Todavía no hay sesiones completadas. Aquí aparecerán tus propios registros.</p>'}<button class="button button-outline" data-action="navigate" data-view="progress">Ver historial</button>`,
 };
 return `<div class="page-heading"><div><div class="eyebrow">TU RITMO. TU ESPACIO.</div><h1>Hola, ${esc(name||'equipo')}.</h1><p>Un día a la vez.</p></div><button class="button button-outline" data-action="navigate" data-view="settings">Personalizar Inicio</button></div><div class="home-grid">${layout.widgets.filter(w=>!w.hidden).map(w=>`<section class="home-widget ${w.size==='wide'?'wide':''}" data-widget="${w.id}">${content[w.id]}</section>`).join('')||'<p>Has ocultado los widgets. Puedes mostrarlos en Personalizar Inicio.</p>'}</div>`;
}
