import {addDays, distance, emptyDay, fits, plannedExercise, sessionMuscles, RULE_LIMITS} from './planner.js';
import {createDurationEstimator,estimatedMinutes,summarizeDuration} from './duration.js';

export const sourceMetadata=e=>e.sources?.find(s=>s.sourceKey===e.videos?.[0]?.sourceKey&&s.url===e.videos?.[0]?.url&&(s.contentHash??null)===(e.videos?.[0]?.contentHash??null))?.metadata??{};
export const plannedCandidate=(e,goal)=>{const m=sourceMetadata(e);return {...plannedExercise(e,goal),pattern:e.pattern,variant:e.variant??e.variantId??m.variant??m.variantId??null,machine:e.machine??m.machine??null,unit:e.unit??e.loadUnit??m.unit??m.loadUnit??null,loadMeaning:e.loadMeaning??m.loadMeaning??null,sourceEquipment:e.equipment};};
const fitsDuration=(estimates,budget)=>estimatedMinutes(estimates)<=budget;
const identity=e=>`${e.id}|${e.variant??e.variantId??''}`;
const muscles=e=>[...(e.primaryMuscles??e.muscles??[]),...(e.secondaryMuscles??[])];
const active=s=>!['rest','skipped'].includes(s.status)&&((s.exercises??s.legacyDay?.exercises??[]).length>0||(s.setIds??[]).length>0);
const safeFixed=s=>({date:s.date,title:s.legacyDay?.title??s.title??'Sesión conservada',exercises:(s.legacyDay?.exercises??s.exercises??[]).map(e=>({id:e.id,name:e.name??e.id,pattern:e.pattern??e.group??null,muscles:[...(e.muscles??[])],variant:e.variant??null})),plannedMinutes:s.plannedMinutes??s.legacyDay?.plannedMinutes??0,preserved:true,reasons:['Sesión existente conservada.']});
const label=e=>e.pattern??e.group;
const related=(a,b)=>a.includes('unknown')||b.includes('unknown')||a.some(muscle=>b.includes(muscle));
// Los desempates por identidad comparan unidades de código: el orden no depende del idioma del
// sistema, que cambia de sitio «ch», «aa», mayúsculas y acentos.
const byCodeUnit=(a,b)=>a<b?-1:a>b?1:0;

// Límites de la búsqueda (§4.B.5 y §8.2.4). Las semanas parciales solo se comparan entre sí dentro
// de una misma cubeta, donde tienen por delante las mismas opciones; solo la mejor de cada cubeta
// sigue adelante y las dos siguientes se guardan como rivales para construir alternativas.
// Siempre se expanden al menos ocho semanas parciales por fecha, como fijaba el plan. Una lista
// única de ocho no puede contener ni las cubetas de un catálogo de dos ejercicios, así que el
// tope real es un presupuesto de combinaciones evaluadas por fecha: con 256 combinaciones por
// semana parcial equivale a ocho, y en catálogos pequeños deja sitio a todas las cubetas.
const KEPT_PER_BUCKET=3, MIN_PARTIAL_WEEKS=8, EVALUATIONS_PER_DATE=2048, MAX_CANDIDATES=32, MAX_COMBINATIONS=256;
// Un movimiento es habitual en un día de la semana si se entrenó ese día en al menos estas fechas
// distintas de los RECENT_DAYS anteriores al inicio; una sola vez no es un hábito.
const RECENT_DAYS=28, HABIT_MIN_EXPOSURES=2;

/**
 * Búsqueda semanal acotada. Recorre las siete fechas y, tras cada una, agrupa las semanas
 * parciales en cubetas: sesiones generadas, patrones cubiertos, movimientos elegidos (solo con
 * scoreCandidate, porque la media depende de cuántos son) y sesiones generadas que todavía
 * condicionan las fechas siguientes. Dentro de una cubeta todos los criterios son sumas, de modo
 * que la mejor semana parcial lo sigue siendo con cualquier continuación y descartar el resto no
 * pierde nada. La validez no depende de las cubetas: cada movimiento se comprueba con `fits`
 * contra todas las sesiones de su semana parcial.
 *
 * La poda puede eliminar una opción mejor únicamente cuando actúa un tope (§8.2.4):
 * - más de EVALUATIONS_PER_DATE combinaciones en una fecha: se expanden primero las mejores
 *   cubetas de cada número de sesiones y el resto se descarta. Ocurre a partir de unos cinco
 *   movimientos válidos con tres o más días, o con menos si el historial reciente está tan
 *   agrupado que el límite semanal por músculo multiplica las cubetas;
 * - más de MAX_CANDIDATES movimientos válidos o MAX_COMBINATIONS combinaciones en una fecha.
 * Sin topes el vector de criterios coincide con el de la búsqueda exhaustiva
 * (tests/weekly-ranking.test.js). Con ellos no se puede afirmar un óptimo global. Las
 * alternativas son las mejores semanas distintas que la búsqueda conserva, no necesariamente
 * la segunda y la tercera de todas las posibles.
 */
export function rankWeeks(candidatesByDate, history={}, constraints={}) {
 const {profile,startDate,scoreCandidate}=constraints;
 const estimate=constraints.estimateDuration??createDurationEstimator(history,startDate,RULE_LIMITS.minutesPerMovement);
 const sessions=(constraints.sessions??[]).map(s=>{const known=sessionMuscles(s);return active(s)&&!known.length?{...s,muscles:(history.dailyWork??[]).find(d=>d.date===s.date)?.muscles?.length?(history.dailyWork??[]).find(d=>d.date===s.date).muscles:['unknown']}:s;});
 const dates=Array.from({length:7},(_,i)=>addDays(startDate,i));
 const fixed=sessions.filter(s=>dates.includes(s.date)&&active(s));
 const blocked=new Set(sessions.filter(s=>dates.includes(s.date)&&(active(s)||s.status==='rest'||s.protected===true||s.blocked===true)).map(s=>s.date));
 const fixedDates=new Set(fixed.map(s=>s.date));
 const target=Math.max(0,profile.days-fixedDates.size);
 const preferences=new Set(profile.preferredExerciseIds??[]);
 const preferredDates=new Set(Array.from({length:profile.days},(_,j)=>addDays(startDate,Math.floor(j*7/profile.days))));
 const recentExposures=(history.exposures??[]).filter(e=>e.date<startDate&&distance(startDate,e.date)<=RECENT_DAYS);
 const evidence=recentExposures.filter(e=>e.comparable===true);
 const comparable=(x,e)=>!!e.variant&&x.exerciseId===e.id&&x.variant===e.variant&&['machine','equipment','unit','loadMeaning'].every(k=>JSON.stringify((k==='unit'?x.unit??x.loadUnit:x[k])??null)===JSON.stringify((k==='unit'?e.unit??e.loadUnit??sourceMetadata(e).unit??sourceMetadata(e).loadUnit:e[k]??sourceMetadata(e)[k])??null));
 // Hábito (§4.A.4): el mismo ejercicio el mismo día de la semana, repetido en los días recientes.
 // Mide regularidad y no carga, así que no exige una exposición comparable. Es el último
 // desempate: no puede hacer ganar a una semana con más movimientos, duplicados, cambios de
 // material o tiempo (§8.2.3). Con scoreCandidate se sustituye junto con la continuidad (§8.2.6).
 const habitDates=new Map();
 if(!scoreCandidate)for(const e of recentExposures){const id=`${(7-distance(startDate,e.date)%7)%7}|${e.exerciseId}`;habitDates.set(id,(habitDates.get(id)??new Set()).add(e.date));}
 const habits=new Set([...habitDates].filter(([,days])=>days.size>=HABIT_MIN_EXPOSURES).map(([id])=>id));
 const activeDates=new Set(sessions.filter(active).map(s=>s.date));
 const recent=(history.dailyWork??[]).filter(d=>d.date<startDate&&!activeDates.has(d.date)).map(d=>({date:d.date,status:'completed',muscles:d.muscles?.length?d.muscles:['unknown'],exercises:[{id:'history'}]}));
 // `fits` solo mira las sesiones a seis días o menos de la fecha que valora (ventanas de siete
 // días y recuperación); las demás no cambian su resultado y no hace falta pasárselas.
 const reach=Math.max(6,RULE_LIMITS.minRecoveryDays-1);
 const occupied=[...sessions,...recent].filter(s=>{const offset=distance(s.date,startDate);return offset>=-reach&&offset<=6+reach;});
 // El límite de sesiones por músculo en siete días solo puede depender de las sesiones generadas
 // cuando lo ya ocupado está agrupado (días seguidos del mismo músculo o de músculo desconocido).
 // Para cada músculo se cuenta cuántas sesiones generadas caben como mucho, respetando la
 // recuperación, junto a las ocupadas de cada ventana; si no alcanzan el límite, no influye.
 const busy=occupied.filter(s=>!['rest','skipped'].includes(s.status)&&(s.exercises??s.legacyDay?.exercises)?.length!==0).map(s=>({offset:distance(s.date,startDate),muscles:sessionMuscles(s)}));
 const gap=RULE_LIMITS.minRecoveryDays;
 const limited=[...new Set(candidatesByDate.flatMap(row=>(row.eligible??[]).flatMap(e=>muscles(e).length?muscles(e):['unknown'])))].filter(muscle=>{
  const taken=busy.filter(s=>related(s.muscles,[muscle])).map(s=>s.offset);
  return dates.some((date,at)=>{
   if(blocked.has(date))return false;
   for(let from=at-6;from<=at;from++){
    const inside=taken.filter(offset=>offset>=from&&offset<=from+6);
    let room=0,last=-Infinity;
    for(let day=Math.max(0,from);day<=at-gap;day++){
     if(blocked.has(dates[day]))continue;
     // Un movimiento de músculo desconocido cuenta todas las sesiones, estén como estén repartidas.
     if(muscle==='unknown'||(day-last>=gap&&inside.every(offset=>Math.abs(offset-day)>=gap))){room++;last=day;}
    }
    if(inside.length+Math.min(room,target-1)>=RULE_LIMITS.maxMuscleSessions)return true;
   }
   return false;
  });
 });
 const compare=(a,b)=>{for(let i=0;i<a.metrics.length;i++){const diff=b.metrics[i]-a.metrics[i];if(diff)return diff;}return byCodeUnit(a.key,b.key);};
 const covers=new Map();
 const cover=labels=>{const sorted=[...new Set(labels)].sort(),id=JSON.stringify(sorted);if(!covers.has(id))covers.set(id,{id:covers.size,labels:new Set(sorted),unions:new Map()});return covers.get(id);};
 const union=(covered,day)=>{if(!covered.unions.has(day))covered.unions.set(day,day.patterns.every(p=>covered.labels.has(p))?covered:cover([...covered.labels,...day.patterns]));return covered.unions.get(day);};
 // Los patrones de las sesiones conservadas cuentan desde el principio, estén antes o después.
 const root={parent:null,day:null,count:0,selected:0,score:0,covered:cover(dates.flatMap(date=>fixed.find(s=>s.date===date)?safeFixed(fixed.find(s=>s.date===date)).exercises.map(label).filter(Boolean):[])),frequency:'',key:''};
 // [días, patrones, preferencias, continuidad o media de puntuaciones, −duplicados, −cambios de material, −tiempo, −movimientos, fechas preferidas, hábito]
 root.metrics=[0,root.covered.labels.size,0,0,0,0,0,0,0,0];
 const extend=(state,day)=>{
  const key=day.key?`${state.key}${state.key?';':''}${day.key}`:state.key;
  if(!day.generated)return {...state,parent:state,day,key};
  const covered=union(state.covered,day),selected=state.selected+day.items.length,score=state.score+day.score,m=state.metrics;
  return {parent:state,day,count:state.count+1,selected,score,covered,frequency:state.frequency+day.frequency,key,
   metrics:[m[0]+1,covered.labels.size,m[2]+day.preferred,scoreCandidate?score/selected:m[3]+day.continuity,m[4]-day.duplicates,m[5]-day.changes,m[6]-day.seconds,m[7]-day.items.length,m[8]+day.preferredDate,m[9]+day.habit]};
 };
 // Cubeta: lo que decide qué puede añadirse después y cuánto vale. La media de puntuaciones solo
 // es comparable entre semanas con el mismo número de movimientos.
 const level=state=>(state.covered.id*8+state.count)*64+(scoreCandidate?state.selected:0);
 // Sesiones generadas que todavía condicionan las fechas siguientes: las de las vísperas, por la
 // recuperación, y las que cuentan para un músculo cuyo límite semanal puede llegar a actuar.
 const carry=state=>{let id=state.day?.layout??'';for(let s=state.parent,i=2;s?.day&&i<gap;s=s.parent,i++)id+=`/${s.day.layout??''}`;return state.frequency?`${state.frequency}\n${id}`:id;};
 // El hábito decide una comparación cuando las dos semanas empatan en todos los demás criterios.
 // Solo se anota entre semanas con las mismas continuaciones (misma cubeta, o completas), que es
 // cuando existe de verdad una semana igualada que pierde por el hábito. La razón legible aparece
 // por tanto solo si el hábito decidió; puede faltar en algún caso en que sí decidió, por ejemplo
 // cuando la rival se descartó porque otra semana que descansa ese día ya la dominaba.
 const wonByHabit=(winner,loser)=>winner.metrics[9]>loser.metrics[9]&&winner.metrics.every((value,i)=>i===9||value===loser.metrics[i]);
 const path=state=>{const days=[];for(let s=state;s.day;s=s.parent)days.unshift(s.day);return days;};
 let states=[root];
 let hasTimeBlocked=false,hasTimeFit=false,hasTimeExcluded=false;
 for(const [index,date] of dates.entries()){
  const row=candidatesByDate.find(c=>c.date===date)??{eligible:[],excluded:[]};
  const kept=fixed.find(s=>s.date===date);
  const keptRest=sessions.find(s=>s.date===date&&s.status==='rest'&&!s.displayPlaceholder);
  const budget=row.minutes??profile.minutes;
  const place=row.place??profile.place;
  const pool=row.eligible.map(e=>{const m=sourceMetadata(e);e={...e,variant:e.variant??e.variantId??m.variant??m.variantId??null};return {candidate:e,preferred:preferences.has(e.id),score:Number(scoreCandidate?.(e,date))||0,continuity:evidence.some(x=>comparable(x,e)),habit:habits.has(`${index}|${e.id}`)};})
   .sort((a,b)=>(Number(b.preferred)-Number(a.preferred))||(b.score-a.score)||(Number(b.continuity)-Number(a.continuity))||byCodeUnit(identity(a.candidate),identity(b.candidate)));
  const modeMuscles=[...new Set(pool.flatMap(item=>muscles(item.candidate)))];
  for(const [position,item] of pool.entries()){
   const e=item.candidate,planned=plannedCandidate(e,profile.goal);
   const fitMuscles=profile.specialModeRecovery?(modeMuscles.length?modeMuscles:['unknown']):(muscles(e).length?muscles(e):['unknown']);
   Object.assign(item,{position,planned,estimate:estimate(planned,place),pattern:e.pattern??e.id,fitMuscles,fitKey:JSON.stringify(fitMuscles)});
  }
  const fitting=pool.filter(item=>fitsDuration([item.estimate],budget));
  const durationBlocked=pool.length>0&&fitting.length===0;
  if(!blocked.has(date)){hasTimeBlocked ||= durationBlocked;hasTimeFit ||= fitting.length>0;hasTimeExcluded ||= fitting.length<pool.length;}
  const empty={generated:false,build:()=>({...emptyDay(date),plannedMinutes:0,preserved:false,reasons:[durationBlocked?'Sin sesión propuesta: ningún movimiento cabe en el tiempo disponible.':'Sin sesión propuesta.']})};
  const preserved=kept?{generated:false,key:safeFixed(kept).exercises.length?`${date}:${safeFixed(kept).exercises.map(identity).sort().join(',')}`:'',build:()=>safeFixed(kept)}
   :keptRest?{generated:false,build:()=>({...emptyDay(date),plannedMinutes:0,status:'rest',preserved:true,reasons:['Descanso protegido conservado.']})}:null;
  const sessionsByItems=new Map();
  const session=combination=>{
   const items=[...combination].sort((a,b)=>a.position-b.position),id=items.map(item=>item.position).join(',');
   if(sessionsByItems.has(id))return sessionsByItems.get(id);
   const labels=items.map(item=>label(item.planned)).filter(Boolean);
   const worked=[...new Set(items.flatMap(item=>item.planned.muscles?.length?item.planned.muscles:['unknown']))];
   const habitual=items.filter(item=>item.habit).length,layout=JSON.stringify([index,[...worked].sort()]);
   const build=habitDecided=>{
    const planned=items.map(item=>({...item.planned,continuity:item.continuity,date}));
    const duration=summarizeDuration(items.map(item=>item.estimate));
    return {...emptyDay(date),title:'Sesión · Cuerpo completo',plannedMinutes:duration.plannedMinutes,exercises:planned,preserved:false,reasons:['Patrones y preferencias compatibles con el calendario y la recuperación.',...(planned.some(e=>e.continuity)?['Continuidad con exposiciones comparables recientes.']:['Sin continuidad comparable reciente para esta selección.']),...(habitDecided&&habitual?[`Mantiene ${habitual===1?'un movimiento':`${habitual} movimientos`} en su día habitual de la semana.`]:[]),duration.reason]};
   };
   const day={generated:true,items,build,patterns:[...new Set(labels)],duplicates:labels.length-new Set(labels).size,
    changes:Math.max(0,new Set(items.map(item=>JSON.stringify(item.planned.sourceEquipment??item.planned.equipment))).size-1),
    // En millonésimas enteras: la suma es exacta y no depende de cómo se agrupen los movimientos.
    seconds:items.reduce((sum,item)=>sum+Math.round(item.estimate.seconds*1e6),0),score:items.reduce((sum,item)=>sum+item.score,0),
    preferred:items.filter(item=>item.preferred).length,continuity:items.filter(item=>item.continuity).length,habit:habitual,preferredDate:Number(preferredDates.has(date)),
    key:`${date}:${items.map(item=>identity(item.planned)).sort().join(',')}`,layout,frequency:limited.length&&related(worked,limited)?layout:'',session:{date,status:'pending',muscles:worked,exercises:items}};
   sessionsByItems.set(id,day);return day;
  };
  // `fits` decide músculo a músculo: una sesión generada solo cambia su respuesta si comparte
  // algún músculo con el movimiento o si alguno de los dos es desconocido. Cada grupo de músculos
  // lo consulta una vez por cada conjunto distinto de sesiones relacionadas.
  const nearby=occupied.filter(s=>Math.abs(distance(s.date,date))<=reach);
  const groups=new Map();
  for(const item of fitting){if(!groups.has(item.fitKey))groups.set(item.fitKey,{muscles:item.fitMuscles,answers:new Map()});item.group=groups.get(item.fitKey);}
  // Las combinaciones dependen de la semana parcial solo por los movimientos que caben y por
  // los patrones ya cubiertos; se calculan una vez por cada caso distinto.
  const combinationsByCase=new Map();
  const combinations=state=>{
   const worked=path(state).filter(day=>day.generated),covered=state.covered.labels,allowed=new Map();
   for(const group of groups.values()){
    const id=worked.filter(day=>related(day.session.muscles,group.muscles)).map(day=>day.layout).join('');
    if(!group.answers.has(id))group.answers.set(id,fits(date,group.muscles,[...nearby,...worked.map(day=>day.session)]));
    allowed.set(group,group.answers.get(id));
   }
   const feasible=fitting.filter(item=>allowed.get(item.group));
   const id=feasible.map(item=>`${item.position}${covered.has(item.candidate.pattern)?'*':''}`).join(',');
   if(combinationsByCase.has(id))return combinationsByCase.get(id);
   const ordered=[...feasible].sort((a,b)=>Number(covered.has(a.candidate.pattern))-Number(covered.has(b.candidate.pattern)));
   const firstByPattern=new Map();for(const item of ordered)if(!firstByPattern.has(item.pattern))firstByPattern.set(item.pattern,item);
   const valid=[...new Set([...firstByPattern.values(),...ordered])].slice(0,MAX_CANDIDATES);
   let found=[[]];
   for(const item of valid){const additions=found.filter(c=>c.length<RULE_LIMITS.maxMovements&&!c.some(x=>x.pattern===item.pattern)&&fitsDuration([...c,item].map(x=>x.estimate),budget)).map(c=>[...c,item]);found=[...found,...additions].slice(0,MAX_COMBINATIONS);}
   const result=found.slice(1).map(session);combinationsByCase.set(id,result);return result;
  };
  const buckets=new Map();
  const keep=state=>{
   const id=level(state);if(!buckets.has(id))buckets.set(id,new Map());
   const byCarry=buckets.get(id),recovering=carry(state);if(!byCarry.has(recovering))byCarry.set(recovering,[]);
   const best=byCarry.get(recovering);
   let at=best.length;while(at>0&&compare(state,best[at-1])<0)at--;
   if(at>0&&compare(state,best[at-1])===0)return;
   if(at<KEPT_PER_BUCKET){best.splice(at,0,state);if(best.length>KEPT_PER_BUCKET)best.pop();}
   const beaten=at?state:best[1];
   if(beaten&&wonByHabit(best[0],beaten))best[0].habitDecided=true;
  };
  let evaluations=0;
  for(const [position,state] of states.entries()){
   if(position>=MIN_PARTIAL_WEEKS&&evaluations>=EVALUATIONS_PER_DATE)break;
   if(preserved){keep(extend(state,preserved));continue;}
   keep(extend(state,empty));
   if(blocked.has(date)||state.count>=target)continue;
   const options=combinations(state);evaluations+=options.length;
   for(const day of options)keep(extend(state,day));
  }
  // Orden de expansión para la fecha siguiente: la mejor semana de cada cubeta, por turnos entre
  // números de sesiones generadas para que el presupuesto no se agote en un solo nivel.
  // Una semana que hoy descansa admite cualquier continuación de otra de su mismo nivel que
  // hoy entrena; si además es mejor, la segunda no puede acabar ganando y no se expande.
  const levels=new Map();
  for(const byCarry of buckets.values()){
   for(const [leader,...rivals] of byCarry.values()){
    const rested=byCarry.get(leader.frequency?`${leader.frequency}\n`:'')?.[0];
    if(rested&&rested!==leader&&compare(rested,leader)<0)continue;
    leader.rivals=rivals;if(!levels.has(leader.count))levels.set(leader.count,[]);levels.get(leader.count).push(leader);
   }
  }
  const queues=[...levels.entries()].sort((a,b)=>b[0]-a[0]).map(([,queue])=>queue.sort(compare));
  states=[];
  for(let turn=0;queues.some(queue=>turn<queue.length);turn++)for(const queue of queues)if(turn<queue.length)states.push(queue[turn]);
 }
 const [best,...others]=states.sort(compare);
 if(best&&others.some(other=>wonByHabit(best,other)))best.habitDecided=true;
 // Alternativas: las mejores semanas de las demás cubetas finales y las que se separan de la
 // preferente en una sola fecha, es decir, un rival de su cubeta seguido de los mismos días
 // posteriores. Un rival comparte cubeta pero no fechas exactas, así que su continuación se
 // vuelve a validar con `fits` antes de ofrecerla.
 const candidates=others.filter(state=>state.count===best.count);
 for(let s=best,later=[];s.day;later.unshift(s.day),s=s.parent)for(const rival of s.rivals)candidates.push(later.reduce(extend,rival));
 const respectsRecovery=state=>{const prior=[...occupied];return path(state).every(day=>{if(!day.generated)return true;const allowed=day.items.every(item=>fits(day.session.date,item.fitMuscles,prior));prior.push(day.session);return allowed;});};
 const seen=new Set([best.key]),alternatives=[];
 for(const state of candidates.sort(compare)){if(alternatives.length===2)break;if(seen.has(state.key)||!respectsRecovery(state))continue;seen.add(state.key);alternatives.push(state);}
 const decidedByHabit=state=>{for(let s=state;s.day;s=s.parent)if(s.habitDecided)return true;return false;};
 const options=[best,...alternatives].map(state=>{const habitDecided=decidedByHabit(state);return {days:path(state).map(day=>day.build(habitDecided)),reasons:['Selección por cobertura, preferencias y continuidad con recuperación respetada.',...(habitDecided?[`Entre semanas igualadas en todos los demás criterios se prefiere la que mantiene más movimientos en su día habitual de la semana (entrenados ese día al menos ${HABIT_MIN_EXPOSURES} veces en los ${RECENT_DAYS} días anteriores).`]:[])]};});
 const primary=options[0]??{days:[],reasons:[]};const count=fixedDates.size+primary.days.filter(d=>!d.preserved&&d.exercises.length).length;
 const unfilled=Math.max(0,profile.days-count);
 const excluded=[...new Set(candidatesByDate.flatMap(row=>(row.excluded??[]).flatMap(item=>item.reasons??[])))].sort();
 const reasons=[...(hasTimeBlocked&&!hasTimeFit?['Ningún movimiento cabe en el tiempo disponible.']:hasTimeExcluded?['Algunos movimientos se descartaron por superar el tiempo disponible.']:[]),...(excluded.length?[`Filtros aplicados: ${excluded.join(', ')}.`]:[]),...(unfilled?[`Quedan ${unfilled} sesiones sin asignar por tiempo, disponibilidad o recuperación.`]:[]),...(fixedDates.size>profile.days?['Las sesiones conservadas superan el cupo solicitado.']:[]),RULE_LIMITS.notice];
 return {primary,alternatives:options.slice(1),unfilled,reasons};
}
