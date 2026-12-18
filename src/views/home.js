import {xgymAssets} from '../assets/xgym/manifest.js';
import {toLocalDate} from '../domain/dates.js';
import {registerCloud} from '../ui/ambient-motion.js';
registerCloud(globalThis.window);
const esc=value=>String(value??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
export function homeModel({sessions=[],now,timeZone}){
 sessions=sessions.filter(s=>!s.deletedAt&&!s.displayPlaceholder&&!(s.origin==='local'&&s.planRevision===0&&s.status==='rest'&&!s.setIds?.length));
 const date=toLocalDate(new Date(now()),timeZone);
 return {date,today:sessions.find(s=>s.date===date)??null,upcoming:sessions.filter(s=>s.date>date).sort((a,b)=>a.date.localeCompare(b.date)).slice(0,5),completed:sessions.filter(s=>s.status==='completed').length};
}
export function homeView({sessions,now,timeZone,layout,name,loading=false}){
 const model=homeModel({sessions,now,timeZone}),today=model.today;
 const open=(s,primary=false)=>`<button class="button ${primary?'button-dark':'button-outline'}" data-shell-action="open-session" data-id="${esc(s.id)}" data-date="${esc(s.date)}" data-status="${esc(s.status)}">Abrir ${esc(s.date)}</button>`;
 const avatar=xgymAssets['avatar-guia'].find(asset=>asset.name==='avatar-patri-inicio-casa').files.png;
 const icon=name=>xgymAssets.iconos.find(asset=>asset.name===`icono-${name}`).files.svg;
 const menu=(view,iconName,title,detail,tone)=>`<button class="home-menu ${tone}" data-action="navigate" data-view="${view}"><img src="${esc(icon(iconName))}" alt=""><span><strong>${title}</strong><small>${detail}</small></span></button>`;
 const shortcuts=`<div class="home-shortcuts">${menu('week','calendario','Mi semana','Programa tus sesiones','home-lavanda')}${menu('emotions','favorito','Cómo estoy','Registra cómo te sientes','home-melocoton')}${menu('body','comodines','Comodines','Encuentra una pausa breve','home-salvia')}${menu('progress','progreso','Mi progreso','Consulta tu actividad','home-malva')}</div>`;
 const support=`<section class="home-needs"><h2>¿Qué necesitas hoy?</h2><div class="shell-actions home-support"><button data-shell-action="unexpected" data-kind="cannot" ${today?'':'disabled'}>No puedo</button><button data-shell-action="unexpected" data-kind="pain">Molestias</button><button data-shell-action="unexpected" data-kind="special">Situación especial</button></div><button class="home-library-link" data-action="navigate" data-view="library">Biblioteca</button></section>`;
 const content={
  today:`<div class="home-hero-copy"><div class="eyebrow">Movimiento para hoy</div><h2>${loading?'Cargando tus datos…':today?esc(today.legacyDay?.title??today.title??'Tu día'):'Hoy no hay sesión planificada'}</h2><p>${today?.status==='rest'?'Descansar forma parte de tu plan.':today?`Origen: ${esc(today.origin??'local')} · ${today.status==='completed'?'Completada':'Tu plan guardado'}`:'Puedes consultar tu calendario o revisar una propuesta. No hemos creado un entrenamiento por ti.'}</p><div class="shell-actions">${today?open(today,true):''}<button class="button ${today?'button-outline':'button-dark'}" data-action="plan-open">Planificar · calendario, bloques y rutinas</button></div></div><div class="home-hero-art"><xgym-cloud></xgym-cloud><img class="home-avatar" src="${esc(avatar)}" alt="" aria-hidden="true"></div>`,
  upcoming:`<h2>Próximos días</h2>${model.upcoming.length?model.upcoming.map(s=>`<div class="home-next"><div><strong>${esc(s.date)}</strong><p>${s.status==='rest'?'Descanso':esc(s.legacyDay?.title??'Entrenamiento')}</p></div>${open(s)}</div>`).join(''):'<p>No hay próximos entrenos o descansos guardados.</p>'}`,
  history:`<h2>Tu recorrido</h2>${model.completed?`<p class="home-metric">${model.completed}</p><p>Sesiones completadas en tus registros.</p>`:'<p>Todavía no hay sesiones completadas. Aquí aparecerán tus propios registros.</p>'}<button class="button button-outline" data-action="navigate" data-view="progress">Ver historial</button>`,
 };
 const dateLabel=new Intl.DateTimeFormat('es-ES',{weekday:'long',day:'numeric',month:'long',timeZone:'UTC'}).format(new Date(`${model.date}T12:00:00Z`));
 const visible=layout.widgets.filter(w=>!w.hidden);
 const widgets=visible.map(w=>`<section class="home-widget ${w.size==='wide'?'wide':''}" data-widget="${w.id}">${content[w.id]}</section>${w.id==='today'?shortcuts+support:''}`).join('');
 return `<div class="home-dashboard"><header class="home-greeting"><div><div class="eyebrow">${esc(dateLabel)}</div><h1>Hola, ${esc(name||'equipo')}.</h1></div><button class="button button-outline home-personalize" data-action="navigate" data-view="settings">Personalizar Inicio</button></header><div class="home-grid">${widgets||'<p>Has ocultado los widgets. Puedes mostrarlos en Personalizar Inicio.</p>'}${visible.some(w=>w.id==='today')?'':shortcuts+support}</div></div>`;
}
