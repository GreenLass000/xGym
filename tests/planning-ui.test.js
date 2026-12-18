import {test} from 'node:test';
import assert from 'node:assert/strict';
import {JSDOM} from 'jsdom';
import * as view from '../src/views/plan.js';
import {mountApp} from '../src/app.js';
import {legacyFixture} from './fixtures/legacy.js';
const settle=()=>new Promise(r=>setImmediate(r));
test('planning renders preview before explicit approval, cancellation and calendar detail with provenance',async()=>{
 assert.equal(typeof view.mountPlan,'function');
 const dom=new JSDOM('<div id="plan"></div>',{url:'https://xgym.test'}),root=dom.window.document.querySelector('#plan');
 const state=legacyFixture();let approved=0,cancelled=0;
 const preview={id:'proposal',baseRevision:0,changes:[{type:'replace-days',days:state.week,place:'gym'}],reasons:['Regla explícita'],status:'pending'};
 const sessions=state.week.map((day,i)=>({id:'s'+i,date:day.date,status:i===0?'completed':'scheduled',origin:'legacy-demo',revision:1,legacyDay:day}));
 const planning={ownerId:'owner',load:async()=>({plan:{revision:0},sessions,routines:[],proposals:[]}),proposeWeek:async()=>preview,rejectProposal:async()=>{cancelled++;},approveProposal:async()=>{approved++;return {revision:1};},currentState:()=>state};
 const mounted=view.mountPlan(root,{planning,library:{load:async()=>{}},fetch:async url=>{assert.equal(url,'/exercise-library.json');return {ok:true,json:async()=>[]};},state,onState:()=>{},onSession:()=>{}});
 try{
  await settle();assert.equal(root.querySelector('[role="alert"]'),null,'planner must load the published catalogue path');assert.ok(root.querySelector('[data-plan-form]'));root.querySelector('[data-plan-form]').dispatchEvent(new dom.window.Event('submit',{bubbles:true,cancelable:true}));await settle();
  assert.equal(approved,0);assert.match(root.textContent,/Antes/);assert.match(root.textContent,/Después/);
  root.querySelector('[data-plan-action="cancel"]').click();await settle();assert.equal(cancelled,1);assert.equal(approved,0);
  root.querySelector('[data-plan-form]').dispatchEvent(new dom.window.Event('submit',{bubbles:true,cancelable:true}));await settle();root.querySelector('[data-plan-action="approve"]').click();await settle();assert.equal(approved,1);
  root.querySelector('[data-plan-date]').click();assert.match(root.textContent,/legacy-demo/);assert.match(root.textContent,/Revisión/);
 }finally{mounted.destroy();dom.window.close();}
});
test('profile saves all seven days and arbitrary positive minutes without replacing active training',()=>{
 const dom=new JSDOM('<div id="app"></div>',{url:'https://xgym.test'});dom.window.scrollTo=()=>{};
 dom.window.localStorage.setItem('xgym-prototype-v1',JSON.stringify(legacyFixture()));const app=mountApp(dom.window.document.querySelector('#app'));const q=s=>dom.window.document.querySelector(s);
 try{q('[data-view="profile"]').click();q('[name="days"]').value='7';q('[name="minutes"]').value='137.5';q('[name="place"]').value='outdoor';q('#profile-form').dispatchEvent(new dom.window.Event('submit',{bubbles:true,cancelable:true}));const result=JSON.parse(dom.window.localStorage.getItem('xgym-prototype-v1'));assert.equal(result.profile.days,7);assert.equal(result.profile.minutes,137.5);assert.equal(result.profile.place,'outdoor');assert.equal(result.week[0].exercises[0].sets[0].kg,40);}finally{app.destroy();dom.window.close();}
});

test('approved rest or omitted sessions cannot start training or count as missed workouts',()=>{
 const dom=new JSDOM('<div id="app"></div>',{url:'https://xgym.test'});dom.window.scrollTo=()=>{};
 const saved=legacyFixture();saved.selectedDay=2;saved.week[2].planStatus='skipped';
 const app=mountApp(dom.window.document.querySelector('#app'),{persistence:{initialState:saved,ownerId:'test',originals:[],save:async()=>{}}});
 try{dom.window.document.querySelector('[data-view="session"]').click();assert.equal(dom.window.document.querySelector('[data-action="timer"]'),null);assert.match(dom.window.document.body.textContent,/omitida|Omitida/);}finally{app.destroy();dom.window.close();}
});

import {addDays,emptyDay} from '../src/planning/planner.js';
import {exercises as reviewedExercises} from './fixtures/planning.js';
const dose=(id,name,reps,count,kg=null,rest=90)=>({id,name,equipment:'rack',zones:[],targetReps:reps,rest,muscles:[id],sets:Array.from({length:count},()=>({planned:{reps,kg},done:false,reps:null,kg:null}))});
async function planningUI({sessions=[],routines=[],preview,readWeek,overrides={}}={}){
 const dom=new JSDOM('<div id="plan"></div>',{url:'https://xgym.test'}),root=dom.window.document.querySelector('#plan'),saved=[],ranges=[];
 const state=legacyFixture();
 const planning={ownerId:'owner',load:async()=>({plan:{revision:0},sessions,routines,proposals:[]}),proposeWeek:async()=>preview,suggestProgression:async()=>preview,proposeReschedule:async()=>[preview],saveRoutine:async(_owner,routine)=>{saved.push(structuredClone(routine));return routine;},readWeek:async start=>{ranges.push(start);return readWeek?readWeek(start):Array.from({length:7},(_,i)=>emptyDay(addDays(start,i)));}};
 Object.assign(planning,overrides);
 const mounted=view.mountPlan(root,{planning,library:{load:async()=>{},recommendable:reviewedExercises},fetch:async()=>({ok:true,json:async()=>[]}),state,onState:()=>{},onSession:()=>{}});
 await settle();
 return {root,dom,saved,ranges,click:async selector=>{root.querySelector(selector).click();await settle();},submit:async selector=>{root.querySelector(selector).dispatchEvent(new dom.window.Event('submit',{bubbles:true,cancelable:true}));await settle();},close:()=>{mounted.destroy();dom.window.close();}};
}
test('I2 compares the full 84-day range and exact prescriptions, place, duration, rest, null versus zero',async()=>{
 const start='2026-10-26',last=addDays(start,83),before=dose('squat','Sentadilla',6,2,40,120);before.sets[1].planned={reps:null,kg:0};
 const sessions=[{id:'first',date:start,status:'scheduled',place:'gym',legacyDay:{date:start,title:'Anterior',plannedMinutes:35,exercises:[before]}},{id:'last',date:last,status:'scheduled',place:'home',legacyDay:{date:last,title:'Última sesión afectada',plannedMinutes:20,exercises:[dose('row','Remo final',15,2,20)]}}];
 const days=Array.from({length:84},(_,i)=>({...emptyDay(addDays(start,i)),plannedMinutes:55,exercises:i===0?[dose('squat','Sentadilla',12,5,null,60)]:[]}));
 const a=await planningUI({sessions,preview:{id:'p',baseRevision:0,changes:[{type:'replace-days',days,place:'outdoor'}],reasons:[]}});
 try{await a.submit('[data-plan-form]');const [old,next]=a.root.querySelectorAll('.planning-compare article');
  assert.match(old.textContent,/Remo final/);assert.match(old.textContent,new RegExp(last));assert.match(old.textContent,/35 min/);assert.match(old.textContent,/Gimnasio/);assert.match(old.textContent,/120 s/);assert.match(old.textContent,/40 kg/);assert.match(old.textContent,/0 kg/);assert.match(old.textContent,/Sin prescribir/);
  assert.match(next.textContent,/5 series/);assert.match(next.textContent,/12 repeticiones/);assert.match(next.textContent,/60 s/);assert.match(next.textContent,/55 min/);assert.match(next.textContent,/Exterior/);assert.match(next.textContent,/Sin prescribir/);
 }finally{a.close();}
});
test('I2 progression and relocation show readable identity and both old and new prescriptions/dates',async()=>{
 const day={date:'2026-10-27',title:'Fuerza de piernas',plannedMinutes:30,exercises:[dose('squat','Sentadilla',8,3,40)]};
 const sessions=[{id:'opaque-session',date:day.date,place:'gym',status:'scheduled',legacyDay:day}];
 const progression=await planningUI({sessions,preview:{id:'p',changes:[{type:'progression',exerciseId:'squat',planned:{reps:10,kg:42}}],reasons:[]}});
 try{await progression.submit('[data-progression-form]');const [before,after]=progression.root.querySelectorAll('.planning-compare article');assert.match(before.textContent,/Sentadilla/);assert.match(before.textContent,/40 kg/);assert.match(after.textContent,/Sentadilla/);assert.match(after.textContent,/42 kg/);assert.match(after.textContent,/10 repeticiones/);}finally{progression.close();}
 const move=await planningUI({sessions,preview:{id:'m',changes:[{type:'move',sessionId:'opaque-session',date:'2026-11-02'}],reasons:[]}});
 try{await move.click('[data-plan-date="2026-10-27"]');await move.click('[data-plan-action="move"]');const [before,after]=move.root.querySelectorAll('.planning-compare article');assert.match(before.textContent,/2026-10-27/);assert.match(after.textContent,/Fuerza de piernas/);assert.match(after.textContent,/2026-10-27.*2026-11-02/s);}finally{move.close();}
});
for(const mixed of [false,true])test(`I3 renaming a ${mixed?'mixed':'5×12'} routine preserves every untouched prescription`,async()=>{
 const original={id:'routine',revision:3,name:'Original',days:[{date:'2026-10-26',title:'Rutina',status:'pending',exercises:[dose('squat','Sentadilla',12,5,25,120),...(mixed?[dose('row','Remo',7,2,15,75)]:[])]}]};
 const a=await planningUI({routines:[original]});try{await a.click('[data-plan-action="edit-routine"]');const form=a.root.querySelector('[data-routine-create]');
  if(!mixed){assert.equal(form.querySelector('[name="reps"]').value,'12');assert.equal(form.querySelector('[name="sets"]').value,'5');}
  form.querySelector('[name="name"]').value='Renamed';await a.submit('[data-routine-create]');assert.equal(a.saved[0].name,'Renamed');assert.deepEqual(a.saved[0].days,original.days);
 }finally{a.close();}
});
test('I4 saving a navigated week reads exactly the displayed range and its prescriptions from the service',async()=>{
 const a=await planningUI({readWeek:start=>Array.from({length:7},(_,i)=>({...emptyDay(addDays(start,i)),exercises:i===0?[dose('squat','Semana nueva',11,4,22)]:[]}))});
 try{await a.click('[data-plan-action="next"]');assert.equal(a.root.querySelector('[data-plan-date]').dataset.planDate,'2026-11-02');const form=a.root.querySelector('[data-routine-save]');assert.match(form.textContent,/2026-11-02.*2026-11-08/s);form.querySelector('[name="name"]').value='Visible';await a.submit('[data-routine-save]');assert.deepEqual(a.ranges,['2026-11-02']);assert.equal(a.saved[0].days[0].date,'2026-11-02');assert.equal(a.saved[0].days[0].exercises[0].sets[0].planned.kg,22);
  await a.click('[data-plan-action="month"]');await a.click('[data-plan-date="2026-11-12"]');const monthForm=a.root.querySelector('[data-routine-save]');assert.match(monthForm.textContent,/2026-11-12.*2026-11-18/s);monthForm.querySelector('[name="name"]').value='Selected in month';await a.submit('[data-routine-save]');assert.equal(a.saved[1].days[0].date,'2026-11-12');
 }finally{a.close();}
});

test('I3 rename preserves custom exercise order and unavailable references; explicit reps change preserves loads, sets and other days',async()=>{
 const day={date:'2026-10-26',title:'Custom order',status:'pending',exercises:[dose('row','Remo',7,2,15,75),dose('squat','Sentadilla',12,5,25,120),dose('absent','Ausente',9,4,10,30)]};
 const original={id:'r',revision:1,name:'Original',days:[day,{...emptyDay('2026-10-27'),title:'Untouched'}]};
 const a=await planningUI({routines:[original]});
 try{await a.click('[data-plan-action="edit-routine"]');a.root.querySelector('[data-routine-create] [name="name"]').value='Rename';await a.submit('[data-routine-create]');assert.deepEqual(a.saved[0].days,original.days);
  await a.click('[data-plan-action="edit-routine"]');const form=a.root.querySelector('[data-routine-create]');form.querySelector('[name="reps"]').value='10';await a.submit('[data-routine-create]');
  assert.deepEqual(a.saved[1].days[1],original.days[1]);assert.deepEqual(a.saved[1].days[0].exercises.map(e=>[e.id,e.sets.length,e.rest,e.sets[0].planned.kg,e.targetReps]),[['row',2,75,15,10],['squat',5,120,25,10],['absent',4,30,10,10]]);
 }finally{a.close();}
});


test('R5b alternative comparison shows its prescriptions, reasons and gaps; rejection restores focus and preserves the plan',async()=>{
 const old={date:'2026-10-26',title:'Anterior',exercises:[dose('squat','Sentadilla anterior',6,2,40)]};
 const next={date:'2026-10-26',title:'Nueva',exercises:[dose('row','Remo alternativo',10,3,20)]};
 const option={id:'alternative',baseRevision:0,changes:[{type:'replace-days',days:[next],place:'gym'}],reasons:['Recuperación suficiente'],unfilled:2,comparison:[{date:old.date,before:old,after:next,reasons:['Material disponible'],sourceIds:['source'],preserved:false}]};
 const primary={id:'primary',baseRevision:0,changes:[{type:'replace-days',days:[old],place:'gym'}],reasons:[],comparison:[],alternatives:[option]};
 const rejected=[],approved=[];const a=await planningUI({preview:primary,overrides:{rejectProposal:async(_owner,id)=>rejected.push(id),approveProposal:async(_owner,id)=>approved.push(id)}});
 try{await a.submit('[data-plan-form]');const select=a.root.querySelector('[data-plan-option]');assert.ok(select);select.value='1';select.dispatchEvent(new a.dom.window.Event('change',{bubbles:true}));
  assert.equal(a.dom.window.document.activeElement,a.root.querySelector('[data-plan-option]'));assert.match(a.root.textContent,/Sentadilla anterior/);assert.match(a.root.textContent,/Remo alternativo/);assert.match(a.root.textContent,/Material disponible/);assert.match(a.root.textContent,/Recuperación suficiente/);assert.match(a.root.textContent,/2.*huecos|huecos.*2/i);assert.deepEqual(approved,[]);
  await a.click('[data-plan-action="cancel"]');assert.deepEqual(rejected.sort(),['alternative','primary']);assert.deepEqual(approved,[]);assert.equal(a.dom.window.document.activeElement,a.root.querySelector('[data-plan-form] button[type="submit"]'));assert.equal(a.root.querySelector('.planning-preview'),null);
  await a.click('[data-plan-action="next"]');assert.ok(a.root.querySelector('[data-plan-date]'));
 }finally{a.close();}
});

test('R5b approves the selected alternative and recalculates a stale week without approving it',async()=>{
 const day={date:'2026-10-26',title:'Alternativa',exercises:[dose('row','Remo',8,2,10)]};
 const make=(id)=>({id,baseRevision:0,changes:[{type:'replace-days',days:[day],place:'gym'}],reasons:[],comparison:[{date:day.date,before:null,after:day,reasons:[],sourceIds:[],preserved:false}]});
 const first=make('primary');first.alternatives=[make('alternative')];const fresh=make('fresh');let generated=0;const attempted=[];
 const a=await planningUI({overrides:{proposeWeek:async()=>++generated===1?first:fresh,approveProposal:async(_owner,id)=>{attempted.push(id);throw new Error('Propuesta obsoleta: recalcular');}}});
 try{await a.submit('[data-plan-form]');const select=a.root.querySelector('[data-plan-option]');assert.ok(select);select.value='1';select.dispatchEvent(new a.dom.window.Event('change',{bubbles:true}));await a.click('[data-plan-action="approve"]');assert.deepEqual(attempted,['alternative']);assert.equal(generated,2);assert.ok(a.root.querySelector('.planning-preview'));assert.match(a.root.textContent,/revis/i);assert.deepEqual(attempted,['alternative']);
 }finally{a.close();}
});


test('R5b confirmation applies only the selected alternative',async()=>{
 const day={date:'2026-10-26',title:'Remo',exercises:[dose('row','Remo',8,2,10)]};
 const make=id=>({id,baseRevision:4,changes:[{type:'replace-days',days:[day],place:'gym'}],reasons:[]});const primary=make('primary');primary.alternatives=[make('alternative')];const calls=[];
 const a=await planningUI({preview:primary,overrides:{approveProposal:async(owner,id,revision)=>calls.push({owner,id,revision}),currentState:()=>legacyFixture()}});
 try{await a.submit('[data-plan-form]');const select=a.root.querySelector('[data-plan-option]');select.value='1';select.dispatchEvent(new a.dom.window.Event('change',{bubbles:true}));await a.click('[data-plan-action="approve"]');assert.deepEqual(calls,[{owner:'owner',id:'alternative',revision:4}]);assert.equal(a.root.querySelector('.planning-preview'),null);}
 finally{a.close();}
});

test('R5b presents common reasons once and dated sources safely inside a compact expandable breakdown',async()=>{
 const day={date:'2026-10-26',title:'Día',exercises:[dose('row','Remo',8,2,10)]};
 const preview={id:'p',baseRevision:0,changes:[{type:'replace-days',days:[day],place:'gym'}],unfilled:1,reasons:['Motivo común','Motivo común'],comparison:[{date:'2026-10-26',before:day,after:day,reasons:['Motivo común','Motivo lunes'],sourceIds:['<origen>'],preserved:true},{date:'2026-10-27',before:null,after:{...day,date:'2026-10-27'},reasons:['Motivo común'],sourceIds:['fuente-dos'],preserved:false}]};
 const alternative={...preview,id:'alt',unfilled:0};preview.alternatives=[alternative];
 const a=await planningUI({preview});try{await a.submit('[data-plan-form]');const panel=a.root.querySelector('.planning-preview'),details=panel.querySelector('details');assert.ok(details);assert.equal(details.open,false);assert.equal((panel.textContent.match(/Motivo común/g)||[]).length,1);assert.match(details.textContent,/2026-10-26[\s\S]*<origen>/);assert.match(details.textContent,/2026-10-27[\s\S]*fuente-dos/);assert.equal(details.querySelector('origen'),null);assert.match(details.textContent,/Motivo lunes/);const options=panel.querySelector('[data-plan-option]').textContent;assert.match(options,/Principal/);assert.match(options,/Alternativa/);assert.match(options,/Principal · 1 huecoAlternativa 1 · 0 huecos/);assert.doesNotMatch(options,/sin cubrir|Sin datos/);assert.ok(panel.querySelector('[data-plan-action="approve"]').compareDocumentPosition(details)&a.dom.window.Node.DOCUMENT_POSITION_FOLLOWING);
 }finally{a.close();}
});

test('R5b locks alternative selection throughout an asynchronous approval',async()=>{
 const day={date:'2026-10-26',title:'Día',exercises:[dose('row','Remo',8,2,10)]},make=id=>({id,baseRevision:0,changes:[{type:'replace-days',days:[day],place:'gym'}],reasons:[]});const preview=make('a');preview.alternatives=[make('b')];let resolveApproval;const attempted=[];
 const a=await planningUI({preview,overrides:{approveProposal:async(_owner,id)=>{attempted.push(id);await new Promise(resolve=>{resolveApproval=resolve;});},currentState:()=>legacyFixture()}});
 try{await a.submit('[data-plan-form]');a.root.querySelector('[data-plan-action="approve"]').click();await settle();const select=a.root.querySelector('[data-plan-option]');assert.equal(select.disabled,true);select.value='1';select.dispatchEvent(new a.dom.window.Event('change',{bubbles:true}));assert.equal(a.root.querySelector('[data-plan-option]').value,'0');assert.deepEqual(attempted,['a']);resolveApproval();await settle();assert.equal(a.root.querySelector('.planning-preview'),null);
 }finally{a.close();}
});

test('move comparison shows the revised duration only in the proposed day and keeps legacy behavior',()=>{
 const session={id:'move-me',date:'2026-10-26',status:'scheduled',plannedMinutes:60,title:'Sesión original',exercises:[]};
 const preview={changes:[{type:'move',sessionId:session.id,date:'2026-10-28',plannedMinutes:45}]};
 const compared=view.comparison(preview,[session]);
 assert.equal(compared.before[0].date,session.date);
 assert.equal(compared.before[0].plannedMinutes,60);
 assert.equal(compared.after[0].date,'2026-10-28');
 assert.equal(compared.after[0].plannedMinutes,45);
 const legacy=view.comparison({changes:[{type:'move',sessionId:session.id,date:'2026-10-28'}]},[session]);
 assert.equal(legacy.after[0].plannedMinutes,60);
});

test('calendar shows Harbiz history on date tiles, with read-only detail and unknown duration',async()=>{
 const state=legacyFixture(),date=state.week[0].date,history={id:'harbiz-s',date,status:'completed',origin:'harbiz',readOnlySource:true,revision:1,place:'unknown',legacyDay:{date,title:'Entreno importado',exercises:[]}};
 const a=await planningUI({overrides:{load:async()=>({plan:{revision:0},sessions:[],historySessions:[history],routines:[],proposals:[]})}});
 try{await a.click(`[data-plan-date="${date}"]`);assert.match(a.root.querySelector(`[data-plan-date="${date}"]`).textContent,/Completada/);assert.match(a.root.querySelector('.planning-detail').textContent,/Entreno importado/);assert.match(a.root.querySelector('.planning-detail').textContent,/solo lectura/i);assert.ok(!a.root.querySelector('[data-plan-action="open"]'));assert.ok(a.root.querySelector('[data-action="history-edit"][data-session-id="harbiz-s"]'));assert.equal(a.root.querySelector(`[data-plan-date="${date}"]`).dataset.activityLevel,'unknown');}finally{a.close();}
});
