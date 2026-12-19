import {test} from 'node:test';
import assert from 'node:assert/strict';
import {JSDOM} from 'jsdom';
import {mountApp} from '../src/app.js';
import {mountPlan} from '../src/views/plan.js';
import {decodeServerHistory} from '../src/history/server.js';
import {legacyFixture} from './fixtures/legacy.js';
import {addDays} from '../src/planning/planner.js';

const data=decodeServerHistory({schemaVersion:1,sessions:[{id:'one',date:'2026-11-16',title:'Entrenamiento Harbiz',exercises:[{id:'squat',name:'Sentadilla',sets:[{reps:8,kg:20}]},{id:'row',name:'Remo',sets:[{reps:10,kg:0}]}]}]});
const serverHistory={load:async()=>({status:'ready',data})};
const settle=()=>new Promise(r=>setTimeout(r,0));
function emptyWeek(){const state=legacyFixture();state.week=Array.from({length:7},(_,i)=>({date:addDays('2026-12-14',i),title:'Sin planificación',status:'pending',displayPlaceholder:true,exercises:[],elapsed:0,startedAt:null,note:''}));state.selectedDay=0;state.history=[];return state;}

test('primary week exposes server history and defaults to last workout if no plan exists',async()=>{
 const dom=new JSDOM('<div id="root"></div>',{url:'https://xgym.test'}),w=dom.window,root=w.document.querySelector('#root');w.scrollTo=()=>{};w.localStorage.setItem('xgym-prototype-v1',JSON.stringify(emptyWeek()));
 const app=mountApp(root,{serverHistory});const before=w.localStorage.getItem('xgym-prototype-v1');await settle();
 try{assert.match(root.querySelector('.week-scene').textContent,/Historial del servidor/);assert.match(root.querySelector('.week-rows').textContent,/Sentadilla/);assert.match(root.querySelector('[data-agenda-history-detail]').textContent,/Remo/);assert.match(root.querySelector('[data-agenda-history-detail]').textContent,/20 kg/);assert.equal(root.querySelector('[data-history-date="2026-11-16"]').getAttribute('aria-pressed'),'true');assert.equal(w.localStorage.getItem('xgym-prototype-v1'),before);root.querySelector('[data-action="week-history-back"]').click();assert.match(root.querySelector('.week-range').textContent,/diciembre/);}finally{app.destroy();w.close();}
});
test('monthly calendar renders visible exercise count separately from unknown duration',async()=>{
 const dom=new JSDOM('<div id="root"></div>',{url:'https://xgym.test'}),root=dom.window.document.querySelector('#root');const state=legacyFixture();const planning={ownerId:'o',load:async()=>({plan:{revision:0},sessions:[],routines:[],proposals:[]})};
 const view=mountPlan(root,{planning,serverHistory,fetch:async()=>({ok:true,json:async()=>[]}),state,context:{period:'2026-11-16',selected:'2026-11-16',mode:'month'},onState:()=>{},onSession:()=>{}});await settle();
 try{const tile=root.querySelector('[data-plan-date="2026-11-16"]');assert.equal(tile.dataset.hasHistory,'true');assert.match(tile.querySelector('.calendar-exercise-count').textContent,/2 ej\./);assert.equal(tile.dataset.activityLevel,'unknown');assert.match(root.querySelector('.planning-detail').textContent,/Sentadilla/);assert.equal(root.querySelector('[data-plan-date="2026-11-30"]').dataset.hasHistory,undefined);}finally{view.destroy();dom.window.close();}
});
