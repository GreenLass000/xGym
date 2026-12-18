import {test} from 'node:test';
import assert from 'node:assert/strict';
import {JSDOM} from 'jsdom';
import {mountProgress} from '../src/views/progress.js';

test('exercise history shows performed current sets across origins independently of statistics filters and preserves focus on enrichment',async()=>{
 const dom=new JSDOM('<div id="root"></div>',{url:'https://xgym.test'}),root=dom.window.document.querySelector('#root');let resolveFetch;
 const sessions=[{id:'s',date:'2025-01-01',origin:'harbiz',status:'completed',setIds:['a','b','planned'],legacyDay:{exercises:[{id:'x',name:'Sentadilla'}]}},{id:'t',date:'2026-01-01',origin:'local',status:'completed',setIds:['c'],legacyDay:{exercises:[{id:'x',name:'Sentadilla'}]}}];
 const sets=[{id:'a',sessionId:'s',exerciseId:'x',completed:true,actual:{reps:0,kg:0}},{id:'b',sessionId:'s',exerciseId:'x',completed:true,actual:{reps:null,kg:null}},{id:'planned',sessionId:'s',exerciseId:'x',completed:false,actual:{reps:null,kg:null}},{id:'c',sessionId:'t',exerciseId:'x',completed:true,actual:{reps:8,kg:10}},{id:'orphan',sessionId:'s',exerciseId:'x',completed:true,actual:{reps:999,kg:999}}];
 const stats={load:async()=>({sessions,sets,catalogue:[],settings:{start:'2026-01-01',origin:'own'}}),loadCatalogue:async()=>({exercises:[{id:'x',name:'Sentadilla mejorada',canonical:true}]})};
 const view=mountProgress(root,{stats,ownerId:'o',fetcher:()=>new Promise(r=>resolveFetch=r)});await new Promise(r=>setTimeout(r,0));
 const select=root.querySelector('[data-exercise-history-select]');assert.ok(select);select.focus();assert.match(root.textContent,/Harbiz/);assert.match(root.textContent,/0 repeticiones/);assert.match(root.textContent,/0 kg/);assert.match(root.textContent,/Sin datos/);assert.doesNotMatch(root.textContent,/999/);
 resolveFetch({ok:true,json:async()=>[]});await new Promise(r=>setTimeout(r,0));assert.equal(dom.window.document.activeElement,root.querySelector('[data-exercise-history-select]'));assert.equal(root.querySelector('[data-exercise-history-select]').value,'x');view.destroy();dom.window.close();
});

test('stable Harbiz source IDs join unresolved exercises without joining equal names',async()=>{
 const {exerciseHistory}=await import('../src/stats/metrics.js');
 const sessions=['a','b','c'].map((id,i)=>({id,date:`2026-01-0${i+1}`,origin:'harbiz',sourceRecordId:`source-${id}`,revision:1,setIds:[id],legacyDay:{exercises:[{id:`harbiz-unresolved:${id}:0`,name:'Press'}]}}));
 const sets=sessions.map(s=>({id:s.id,sessionId:s.id,exerciseId:s.legacyDay.exercises[0].id,exerciseIndex:0,completed:true,actual:{reps:8,kg:null}}));
 const sources=sessions.map((s,i)=>({id:s.sourceRecordId,sessionId:s.id,sourceSessionRevision:1,sourceSystem:'harbiz',exerciseIds:[i===2?'other':'same']}));
 const result=exerciseHistory(sessions,{sets,sources});assert.equal(result.length,2);assert.equal(result.find(g=>g.sessions.length===2).sessions.length,2);
});
