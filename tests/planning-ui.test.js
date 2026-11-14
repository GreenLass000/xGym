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
