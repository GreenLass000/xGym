import {test} from 'node:test';
import assert from 'node:assert/strict';
import {JSDOM} from 'jsdom';
import {mountApp} from '../src/app.js';
import {workoutUIFixture} from './fixtures/workout-ui.js';
import {exercises} from './fixtures/planning.js';
const settle=async(fn=()=>true)=>{for(let i=0;i<100;i++){await new Promise(r=>setTimeout(r,0));if(fn())return;}throw new Error('UI did not settle');};
function fixture(){
 const dom=new JSDOM('<div id="app"></div>',{url:'https://xgym.test'}),w=dom.window;let now=100000;
 w.scrollTo=()=>{};w.HTMLDialogElement.prototype.showModal=function(){this.open=true;};
 const p=workoutUIFixture(()=>now);
 let tick=()=>{};const root=w.document.querySelector('#app'),mounted=mountApp(root,{persistence:p,now:()=>now,fetch:async()=>({ok:true,json:async()=>[]}),timers:{setInterval:fn=>{tick=fn;return 1;},clearInterval:()=>{},setTimeout:w.setTimeout.bind(w),clearTimeout:w.clearTimeout.bind(w)}});
 const q=s=>root.querySelector(s),click=s=>{assert.ok(q(s),'Missing '+s);q(s).click();},saved=()=>q('[data-save-status]')?.dataset.saveStatus==='confirmed';
 return {w,p,q,click,saved,root,tick:()=>tick(),setNow:t=>now=t,close:()=>{mounted.destroy();w.close();}};
}
test('rest is a focusable recoverable modal over the same exercise and Escape returns focus',async()=>{
 const a=fixture();try{
  await settle(a.saved);a.click('.sidebar [data-view="session"]');a.click('[data-action="set-done"]');await settle(()=>a.q('dialog')&&a.saved());
  assert.equal(a.q('dialog').getAttribute('aria-label'),'Descanso');assert.ok(a.q('dialog').contains(a.w.document.activeElement));
  a.setNow(110000);a.click('[data-action="rest-pause"]');await settle(a.saved);a.click('[data-action="rest-adjust"][data-seconds="30"]');await settle(a.saved);
  const time=a.q('[data-rest-remaining]').textContent;
  a.q('dialog').dispatchEvent(new a.w.Event('cancel',{bubbles:false,cancelable:true}));assert.equal(a.q('dialog'),null);assert.equal(a.w.document.activeElement.dataset.action,'set-done');
  a.click('[data-action="rest-open"]');assert.equal(a.q('[data-rest-remaining]').textContent,time);assert.ok(a.q('[data-exercise-card="0"]'));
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
