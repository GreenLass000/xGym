import {test} from 'node:test';
import assert from 'node:assert/strict';
import {JSDOM} from 'jsdom';
import {mountApp} from '../src/app.js';
import {workoutUIFixture} from './fixtures/workout-ui.js';
import {exercises} from './fixtures/planning.js';
const settle=async(fn=()=>true)=>{for(let i=0;i<100;i++){await new Promise(r=>setTimeout(r,0));if(fn())return;}throw new Error('UI did not settle');};
function fixture(options={}){
 const dom=new JSDOM('<div id="app"></div>',{url:'https://xgym.test'}),w=dom.window;let now=100000;
 w.scrollTo=()=>{};w.HTMLDialogElement.prototype.showModal=function(){this.open=true;};
 const p=workoutUIFixture(()=>now,options);
 let tick=()=>{};const root=w.document.querySelector('#app');const mount=()=>mountApp(root,{persistence:p,now:()=>now,fetch:async()=>({ok:true,json:async()=>[]}),timers:{setInterval:fn=>{tick=fn;return 1;},clearInterval:()=>{},setTimeout:w.setTimeout.bind(w),clearTimeout:w.clearTimeout.bind(w)}});let mounted=mount();
 const q=s=>root.querySelector(s),click=s=>{assert.ok(q(s),'Missing '+s);q(s).click();},saved=()=>q('[data-save-status]')?.dataset.saveStatus==='confirmed';
 return {w,p,q,click,saved,root,reload:()=>{mounted.destroy();mounted=mount();},tick:()=>tick(),setNow:t=>now=t,close:()=>{mounted.destroy();w.close();}};
}
test('rest is a focusable recoverable modal over the same exercise and Escape returns focus',async()=>{
 const a=fixture();try{
  await settle(a.saved);a.click('.sidebar [data-view="session"]');a.click('[data-action="set-done"]');await settle(()=>a.q('dialog')&&a.saved());
  assert.equal(a.q('dialog').getAttribute('aria-label'),'Descanso');assert.ok(a.q('dialog').contains(a.w.document.activeElement));
  a.setNow(110000);a.click('[data-action="rest-pause"]');await settle(a.saved);a.click('[data-action="rest-adjust"][data-seconds="30"]');await settle(a.saved);
  const time=a.q('[data-rest-remaining]').textContent;
  a.q('dialog').dispatchEvent(new a.w.Event('cancel',{bubbles:false,cancelable:true}));assert.equal(a.q('dialog'),null);assert.equal(a.w.document.activeElement.dataset.action,'set-done');
  assert.ok(a.q('.session-toolbar [data-action="rest-open"]'));assert.equal(a.root.querySelectorAll('[data-action="rest-open"]').length,1);a.click('[data-action="rest-open"]');assert.equal(a.q('[data-rest-remaining]').textContent,time);assert.ok(a.q('[data-exercise-card="0"]'));
 }finally{a.close();}
});
test('historical editor corrects the chosen completed session and restores its previous values without changing active session',async()=>{
 const a=fixture();try{
  await settle(a.saved);const active=await a.p.workouts.load(a.p.workouts.currentState().week[2]._sessionId);
  a.click('.sidebar [data-view="progress"]');a.click('[data-action="history"]');a.click('[data-action="history-edit"]');await settle(()=>a.q('[data-history-form]'));
  const kg=a.q('[data-history-field="kg"]');assert.equal(kg.value,'40');kg.value='0';a.q('[name="history-note"]').value='Correction';a.q('[data-history-form]').dispatchEvent(new a.w.Event('submit',{bubbles:true,cancelable:true}));await settle(()=>a.saved()&&a.q('[data-history-form]'));
  assert.equal(a.q('[data-history-field="kg"]').value,'0');a.click('[data-action="history-restore"]');await settle(()=>a.saved()&&a.q('[data-history-field="kg"]')?.value==='40');
  assert.deepEqual(await a.p.workouts.load(active.session.id),active);
 }finally{a.close();}
});
test('validated video opens inside the workout and playback failure leaves set editing available',async()=>{
 const a=fixture();try{
  await settle(a.saved);a.click('.sidebar [data-view="session"]');a.click('[data-action="detail"]');
  const video=a.q('[data-session-video]');assert.ok(video,'a canonical manually validated video can open in-session');
  const before=await a.p.workouts.load(a.p.workouts.currentState().week[2]._sessionId);video.dispatchEvent(new a.w.Event('error'));
  assert.match(a.q('[data-session-video-error]').textContent,/registro.*conserva|guardar/i);a.click('[data-action="close"]');assert.equal(a.q('[data-field="kg"]').disabled,false);
  assert.deepEqual(await a.p.workouts.load(before.session.id),before);
 }finally{a.close();}
});

test('return from daily registration restores the monthly calendar and its selected date',async()=>{
 const a=fixture();try{
  await settle(a.saved);a.click('[data-action="plan-open"]');await settle(()=>a.q('[data-plan-action="month"]'));
  a.click('[data-plan-action="month"]');a.click('[data-plan-date="2026-10-28"]');a.click('[data-plan-action="open"]');await settle(()=>a.q('[data-action="workout-back"]'));
  assert.match(a.q('[data-workout-context]').textContent,/calendario mensual/);
  a.click('[data-action="workout-back"]');await settle(()=>a.q('.planning-calendar'));
  assert.equal(a.q('.planning-calendar').getAttribute('aria-label'),'Calendario mensual');assert.equal(a.q('[data-plan-date][aria-pressed="true"]').dataset.planDate,'2026-10-28');
 }finally{a.close();}
});
test('daily rows distinguish the prescribed dose from draft and performed entry, including unknown load',async()=>{
 const a=fixture();try{await settle(a.saved);a.click('.sidebar [data-view="session"]');assert.match(a.q('[data-set-plan]').textContent,/8 rep/);assert.match(a.q('[data-set-plan]').textContent,/sin prescribir/i);}finally{a.close();}
});

test('closing the rest modal keeps an overdue visual signal available on the daily register',async()=>{
 const a=fixture();try{await settle(a.saved);a.click('.sidebar [data-view="session"]');a.click('[data-action="set-done"]');await settle(()=>a.q('dialog')&&a.saved());a.click('[data-action="close"]');a.setNow(400000);a.tick();assert.match(a.q('[data-action="rest-open"]').textContent,/terminado/i);}finally{a.close();}
});

test('I1 cleared drafts stay unknown through view changes and remount before completion; explicit zero remains zero',async()=>{
 const a=fixture({planned:{reps:8,kg:30}});
 const change=async(field,index,value)=>{const input=a.q(`[data-field="${field}"][data-exercise="0"][data-set="${index}"]`);input.value=value;input.dispatchEvent(new a.w.Event('change',{bubbles:true}));await settle(a.saved);};
 try{
  await settle(a.saved);a.click('.sidebar [data-view="session"]');const id=a.p.workouts.currentState().week[2]._sessionId;
  await change('reps',0,'');await change('kg',0,'');
  assert.deepEqual((await a.p.workouts.load(id)).sets[0].draft,{reps:null,kg:null});
  assert.equal(a.p.workouts.currentState().week[2].exercises[0].sets[0].reps,null,'blank input cannot silently become planned reps in state');
  a.click('[data-action="workout-view"][data-mode="focus"]');await settle(a.saved);assert.equal(a.q('[data-field="reps"]').value,'');assert.equal(a.q('[data-field="kg"]').value,'');
  a.click('[data-action="workout-view"][data-mode="list"]');await settle(a.saved);a.reload();await settle(a.saved);a.click('.sidebar [data-view="session"]');
  assert.equal(a.q('[data-field="reps"]').value,'');assert.equal(a.q('[data-field="kg"]').value,'');a.click('[data-action="set-done"]');await settle(()=>a.saved()&&a.q('dialog'));assert.deepEqual((await a.p.workouts.load(id)).sets[0].actual,{reps:null,kg:null});a.click('[data-action="close"]');
  await change('reps',1,'');await change('kg',1,'0');a.reload();await settle(a.saved);a.click('.sidebar [data-view="session"]');
  assert.equal(a.q('[data-field="kg"][data-exercise="0"][data-set="1"]').value,'0');a.click('[data-action="set-done"][data-exercise="0"][data-set="1"]');await settle(()=>a.saved()&&a.q('dialog'));assert.deepEqual((await a.p.workouts.load(id)).sets[1].actual,{reps:null,kg:0});
 }finally{a.close();}
});
test('I2 a rollback after recent forward ticks pauses once, preserves shown time and survives modal close/reopen and remount',async()=>{
 const a=fixture();try{
  await settle(a.saved);a.click('.sidebar [data-view="session"]');a.click('[data-action="set-done"]');await settle(()=>a.saved()&&a.q('dialog'));
  const id=a.p.workouts.currentState().week[2]._sessionId,before=await a.p.workouts.load(id);
  a.setNow(120000);a.tick();a.setNow(130000);a.tick();assert.equal(a.q('[data-rest-remaining]').textContent,'01:30');assert.equal((await a.p.workouts.load(id)).session.revision,before.session.revision,'forward repaints cause no writes');
  a.setNow(120000);a.tick();assert.equal(a.q('[data-rest-remaining]').textContent,'01:30','rollback cannot silently add ten seconds');await settle(()=>a.saved()&&a.q('[data-action="rest-resume"]'));
  assert.match(a.q('[data-rest-state]').textContent,/reloj.*cambiado|revisa/i);const saved=await a.p.workouts.load(id);assert.equal(saved.session.restTimer.paused,true);assert.equal(saved.session.restTimer.needsReview,true);assert.equal(saved.session.revision,before.session.revision+1);assert.deepEqual(saved.sets,before.sets);
  a.tick();a.tick();await settle(a.saved);assert.equal((await a.p.workouts.load(id)).session.revision,saved.session.revision,'one discontinuity causes one commit');
  a.click('[data-action="close"]');a.tick();assert.match(a.q('[data-action="rest-open"]').textContent,/revisar descanso/i);a.click('[data-action="rest-open"]');assert.ok(a.q('[data-action="rest-resume"]'));assert.match(a.q('[data-rest-state]').textContent,/reloj.*cambiado|revisa/i);
  a.reload();await settle(a.saved);a.click('.sidebar [data-view="session"]');a.click('[data-action="rest-open"]');assert.equal(a.q('[data-rest-remaining]').textContent,'01:30');assert.ok(a.q('[data-action="rest-resume"]'));assert.match(a.q('[data-rest-state]').textContent,/reloj.*cambiado|revisa/i);
 }finally{a.close();}
});

test('R09 navigation and explicit theme preserve paused rest, cleared draft, modal focus and historical identity',async()=>{
 const a=fixture({planned:{reps:8,kg:30}});try{
  await settle(a.saved);a.click('.sidebar [data-view="session"]');
  for(const field of ['reps','kg']){const input=a.q(`[data-field="${field}"]`);input.value='';input.dispatchEvent(new a.w.Event('change',{bubbles:true}));await settle(a.saved);}
  a.click('[data-action="set-done"]');await settle(()=>a.q('dialog')&&a.saved());a.click('[data-action="rest-pause"]');await settle(a.saved);
  const id=a.p.workouts.currentState().week[2]._sessionId,before=await a.p.workouts.load(id);
  a.q('dialog').dispatchEvent(new a.w.Event('cancel',{cancelable:true}));assert.equal(a.w.document.activeElement.dataset.action,'set-done');
  a.q('[data-action="navigate"][data-view="settings"]').focus();a.click('[data-action="navigate"][data-view="settings"]');assert.equal(a.w.document.activeElement.dataset.view,'settings','navigation retains keyboard focus');a.q('button[data-theme="dark"]').focus();a.click('button[data-theme="dark"]');await settle(()=>a.w.document.documentElement.dataset.theme==='dark');assert.equal(a.w.document.activeElement.dataset.theme,'dark','theme retains keyboard focus');
  a.click('.sidebar [data-view="session"]');a.click('[data-action="rest-open"]');assert.ok(a.q('[data-action="rest-resume"]'));assert.ok(a.q('dialog').contains(a.w.document.activeElement));
  assert.deepEqual((await a.p.workouts.load(id)).sets,before.sets);assert.deepEqual((await a.p.workouts.load(id)).session.restTimer,before.session.restTimer);
 }finally{a.close();}
});

test('home historical modal restores focus for opaque IDs and falls back when its opener disappears',async()=>{
 for(const removeOpener of [false,true]){
  const dom=new JSDOM('<div id="app"></div>',{url:'https://xgym.test'}),w=dom.window;w.scrollTo=()=>{};w.HTMLDialogElement.prototype.showModal=function(){this.open=true;};
  const p=workoutUIFixture(()=>Date.parse('2026-11-14T12:00:00Z')),historyId=p.workouts.currentState().history[0]._sessionId,id='legacy\\path\nrecord';
  const load=p.workouts.load;p.workouts.load=async value=>load(value===id?historyId:value);
  const sessions=[{id,date:'2026-11-14',status:'completed',origin:'legacy-demo'}];
  p.navigation={readSessions:async()=>sessions,load:async()=>({layout:(await import('../src/navigation.js')).defaultLayout(),theme:'light'})};
  const root=w.document.querySelector('#app'),app=mountApp(root,{persistence:p,now:()=>Date.parse('2026-11-14T12:00:00Z'),timeZone:'UTC',fetch:async()=>({ok:true,json:async()=>[]})});
  try{
   await settle(()=>root.querySelector('[data-shell-action="open-session"]'));const opener=root.querySelector('[data-shell-action="open-session"]');assert.equal(opener.dataset.id,id);opener.focus();opener.click();await settle(()=>root.querySelector('dialog'));
   if(removeOpener)sessions.splice(0);root.querySelector('dialog').dispatchEvent(new w.Event('cancel',{cancelable:true}));
   assert.equal(w.document.activeElement,removeOpener?root.querySelector('#main-content'):root.querySelector('[data-shell-action="open-session"]'));
  }finally{app.destroy();w.close();}
 }
});

test('imported historical details are read-only in progress and search presentation',async()=>{
 const {historicalEditor}=await import('../src/views/workout.js');const html=historicalEditor({session:{id:'import',origin:'harbiz',readOnlySource:true,date:'2025-10-01',revision:1,legacyDay:{note:'original',exercises:[{name:'Ejemplo'}]}},sets:[{id:'set',exerciseIndex:0,order:0,actual:{reps:null,kg:0},planned:{reps:null,kg:null},completed:true}]});const doc=new JSDOM(html).window.document;assert.equal(doc.querySelector('[data-history-form]'),null);assert.match(doc.body.textContent,/solo lectura/i);assert.match(doc.body.textContent,/sin informar/i);assert.match(doc.body.textContent,/0/);
});

test('read-only imported history exposes its preserved source fields',async()=>{
 const {historicalEditor}=await import('../src/views/workout.js');const html=historicalEditor({session:{id:'import',origin:'harbiz',readOnlySource:true,date:'2025-10-01',revision:1,sourceRecordId:'source:one',legacyDay:{note:'',exercises:[]}},sets:[],source:{snapshot:{instructions:'Synthetic source instruction',weight:'12'}}});const text=new JSDOM(html).window.document.body.textContent;assert.match(text,/Synthetic source instruction/);assert.match(text,/12/);
});

test('week arrows browse adjacent dates while keeping the workout history', async () => {
 const a = fixture();
 try {
  await settle(a.saved);
  const oldHistory = a.p.workouts.currentState().history;
  a.click('[data-action="week-shift"][data-step="1"]');
  await settle(() => a.saved() && a.p.workouts.currentState().week[0].date === '2026-11-02');
  assert.match(a.q('.week-range').textContent, /2 de noviembre/);
  assert.deepEqual(a.p.workouts.currentState().history, oldHistory);
  a.click('[data-action="week-shift"][data-step="-1"]');
  await settle(() => a.saved() && a.p.workouts.currentState().week[0].date === '2026-10-26');
 } finally { a.close(); }
});
test('direct entry into Entrenar loads a comparable historical reference before library publication',async()=>{
 const {createPlanningService}=await import('../src/planning/proposals.js');
 const dom=new JSDOM('<div id="app"></div>',{url:'https://xgym.test'}),w=dom.window;w.scrollTo=()=>{};w.HTMLDialogElement.prototype.showModal=function(){this.open=true;};
 const p=workoutUIFixture(()=>Date.parse('2026-11-02T12:00:00Z'));const current=p.workouts.currentState.bind(p.workouts);
 p.workouts.currentState=()=>{const state=current();Object.assign(state.week[state.selectedDay].exercises[0],{id:'row',variant:'cable',equipment:'cable'});return state;};
 const session={id:'old',ownerId:p.ownerId,date:'2026-10-20',status:'completed',setIds:['one']};const set={id:'one',ownerId:p.ownerId,sessionId:'old',exerciseId:'row',variant:'cable',equipment:'cable',completed:true,planned:{kg:20,reps:10},actual:{kg:20,reps:10}};
 const snapshot={entities:[{collection:'workoutSessions',value:session},{collection:'workoutSets',value:set}]};const transact=async build=>(await build(snapshot)).result([]);
 let loads=0;const inspected={exercises:[{id:'row',canonical:true,primaryMuscles:['back']}],mappings:[]};p.library={resolveExerciseId:()=>null,recommendable:()=>[],publicationStamp:()=>0,inspect:async()=>inspected};p.planning=createPlanningService({ownerId:p.ownerId,transact,library:p.library});
 const root=w.document.querySelector('#app');const mounted=mountApp(root,{persistence:p,now:()=>Date.parse('2026-11-02T12:00:00Z'),fetch:async()=>{loads++;return {ok:true,json:async()=>[]};},timers:{setInterval:()=>1,clearInterval:()=>{},setTimeout:w.setTimeout.bind(w),clearTimeout:w.clearTimeout.bind(w)}});
 try{root.querySelector('.sidebar [data-view="session"]').click();await settle(()=>root.querySelector('[data-exercise-card="0"] [data-exercise-reference]')?.textContent.includes('20 kg'));assert.match(root.querySelector('[data-exercise-reference]').textContent,/2026-10-20/);assert.equal(loads,1);}
 finally{mounted.destroy();w.close();}
});
test('returning to Entrenar retries a failed library inspection',async()=>{
 const a=fixture();try{
  let calls=0;a.p.library.publicationStamp=()=>0;a.p.library.inspect=async()=>{if(++calls===1)throw new Error('offline');return {exercises:[],mappings:[]};};
  a.click('.sidebar [data-view="session"]');await settle(()=>calls===1&&a.q('[data-exercise-reference]')?.textContent!=='Buscando ejecución comparable…');
  a.click('.sidebar [data-view="week"]');a.click('.sidebar [data-view="session"]');await settle(()=>calls===2);
 }finally{a.close();}
});
test('an older failed inspection cannot evict a newer cached catalogue',async()=>{
 const a=fixture();try{
  let stamp=0,calls=0,rejectOld;a.p.library.publicationStamp=()=>stamp;a.p.library.inspect=()=>{calls++;return calls===1?new Promise((_,reject)=>{rejectOld=reject;}):Promise.resolve({exercises:[],mappings:[]});};
  a.click('.sidebar [data-view="session"]');await settle(()=>calls===1);stamp=1;
  a.click('.sidebar [data-view="week"]');a.click('.sidebar [data-view="session"]');await settle(()=>calls===2&&a.q('[data-exercise-reference]')?.textContent!=='Buscando ejecución comparable…');
  rejectOld(new Error('old request failed'));await new Promise(r=>setTimeout(r,0));
  a.click('.sidebar [data-view="week"]');a.click('.sidebar [data-view="session"]');await settle(()=>a.q('[data-exercise-reference]')?.textContent!=='Buscando ejecución comparable…');assert.equal(calls,2);
 }finally{a.close();}
});
test('approved home video uses its own source equipment and current restrictions',async()=>{
 const {normalizeLibrary}=await import('../src/exercises/catalogue.js');const {reviewVideo,videoIdentity}=await import('../src/exercises/videos.js');const {evidence}=await import('./fixtures/planning.js');
 const entry=(id,equipment,place)=>({id,sourceKey:`local:/exercises/${id}.mp4`,url:`/exercises/${id}.mp4`,contentHash:id,metadata:{exerciseId:'row',name:'Row',pattern:'pull',primaryMuscles:['back'],equipment:[equipment],places:[place]}});
 const [exercise]=normalizeLibrary([entry('gym-row','rack','gym'),entry('home-row','bodyweight','home')]);exercise.videos=exercise.videos.map(v=>reviewVideo(v.id,'validated',evidence(v)));const home=exercise.videos.find(v=>v.sourceKey.includes('home-row'));
 for(const restricted of [false,true]){
  const dom=new JSDOM('<div id="app"></div>',{url:'https://xgym.test'}),w=dom.window;w.scrollTo=()=>{};w.HTMLDialogElement.prototype.showModal=function(){this.open=true;};
  const p=workoutUIFixture(()=>Date.parse('2026-11-02T12:00:00Z'));const current=p.workouts.currentState.bind(p.workouts);
  p.workouts.currentState=()=>{const state=current();state.profile.restrictions=restricted?['back']:[];Object.assign(state.week[state.selectedDay].exercises[0],{id:'row',video:{id:home.id,url:null,assetIdentity:videoIdentity(home),context:{place:'home',equipment:[],restrictions:[]}}});return state;};
  p.library.inspect=async()=>({exercises:[exercise],mappings:[]});p.library.publicationStamp=()=>0;
  const root=w.document.querySelector('#app');const mounted=mountApp(root,{persistence:p,now:()=>Date.parse('2026-11-02T12:00:00Z'),fetch:async()=>({ok:true,json:async()=>[]}),timers:{setInterval:()=>1,clearInterval:()=>{},setTimeout:w.setTimeout.bind(w),clearTimeout:w.clearTimeout.bind(w)}});
  try{root.querySelector('.sidebar [data-view="session"]').click();root.querySelector('[data-action="detail"]').click();await settle(()=>!root.querySelector('[data-detail-video-slot]')?.textContent.includes('Consultando'));const video=root.querySelector('[data-session-video]');if(restricted)assert.equal(video,null);else assert.equal(video?.getAttribute('src'),home.url);}
  finally{mounted.destroy();w.close();}
 }
});
test('opening exercise video does not start a competing reference catalogue read',async()=>{
 const dom=new JSDOM('<div id="app"></div>',{url:'https://xgym.test'}),w=dom.window;w.scrollTo=()=>{};w.HTMLDialogElement.prototype.showModal=function(){this.open=true;};
 const p=workoutUIFixture(()=>Date.parse('2026-11-02T12:00:00Z'));const current=p.workouts.currentState.bind(p.workouts);
 p.workouts.currentState=()=>{const state=current();Object.assign(state.week[state.selectedDay].exercises[0].video,{context:{place:'gym',equipment:[],restrictions:[]},assetIdentity:'synthetic'});return state;};
 let stamp=0,calls=0;p.library.publicationStamp=()=>stamp;p.library.inspect=async()=>({exercises:[],mappings:[]});const root=w.document.querySelector('#app');
 const mounted=mountApp(root,{persistence:p,now:()=>Date.parse('2026-11-02T12:00:00Z'),fetch:async()=>({ok:true,json:async()=>[]}),timers:{setInterval:()=>1,clearInterval:()=>{},setTimeout:w.setTimeout.bind(w),clearTimeout:w.clearTimeout.bind(w)}});
 try{root.querySelector('.sidebar [data-view="session"]').click();await settle(()=>root.querySelector('[data-exercise-reference]')?.textContent!=='Buscando ejecución comparable…');
  stamp=1;p.library.inspect=async()=>{calls++;return new Promise(()=>{});};root.querySelector('[data-action="detail"]').click();await settle(()=>calls>=1);await new Promise(r=>setTimeout(r,0));assert.equal(calls,1);
 }finally{mounted.destroy();w.close();}
});
