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

test('search narrows separate exercise identities without redrawing statistics and preserves input on enrichment',async()=>{
 const dom=new JSDOM('<div id="root"></div>',{url:'https://xgym.test'}),root=dom.window.document.querySelector('#root');let resolveFetch;
 const sessions=[{id:'a',date:'2026-01-01',origin:'local',setIds:['a','b','c'],legacyDay:{exercises:[{id:'x',name:'Press'},{id:'y',name:'Press'},{id:'z',name:'Sentadilla'}]}}];
 const sets=['x','y','z'].map((id,i)=>({id:['a','b','c'][i],sessionId:'a',exerciseId:id,exerciseIndex:i,completed:true,actual:{reps:8,kg:null}}));
 const view=mountProgress(root,{ownerId:'o',stats:{load:async()=>({sessions,sets,catalogue:[],settings:{}}),loadCatalogue:async()=>({exercises:[]})},fetcher:()=>new Promise(r=>resolveFetch=r)});await new Promise(r=>setTimeout(r,0));
 const search=root.querySelector('[data-exercise-history-search]'),form=root.querySelector('[data-stats-form]');assert.ok(search);search.value='press';search.focus();search.dispatchEvent(new dom.window.Event('input',{bubbles:true}));assert.equal(root.querySelectorAll('[data-exercise-history-select] option').length,2);assert.equal(root.querySelector('[data-stats-form]'),form);
 const select=root.querySelector('[data-exercise-history-select]');select.value='y';select.dispatchEvent(new dom.window.Event('change',{bubbles:true}));assert.equal(root.querySelector('[data-stats-form]'),form);search.focus();resolveFetch({ok:true,json:async()=>[]});await new Promise(r=>setTimeout(r,0));assert.equal(root.querySelector('[data-exercise-history-search]').value,'press');assert.equal(root.querySelector('[data-exercise-history-select]').value,'y');assert.equal(dom.window.document.activeElement,root.querySelector('[data-exercise-history-search]'));view.destroy();dom.window.close();
});

test('history excludes non workout statuses and invalid actuals while preserving variant and machine',async()=>{
 const {exerciseHistory}=await import('../src/stats/metrics.js');const sessions=[{id:'a',date:'2026-01-01',status:'completed',origin:'local',setIds:['a'],legacyDay:{exercises:[{id:'x',name:'Press',variant:'Inclinado',machine:'Polea'}]}},{id:'b',date:'2026-01-02',status:'scheduled',origin:'local',setIds:['b']}];const sets=[{id:'a',sessionId:'a',exerciseId:'x',exerciseIndex:0,completed:true,actual:{reps:-1,kg:NaN}},{id:'b',sessionId:'b',exerciseId:'x',completed:true,actual:{reps:8,kg:10}}];const result=exerciseHistory(sessions,{sets});assert.equal(result[0].sessions.length,1);assert.deepEqual(result[0].sessions[0].sets[0],{reps:null,kg:null,variant:'Inclinado',machine:'Polea'});
});

test('catalogue renaming keeps a selected exercise and its historical search match',async()=>{
 const dom=new JSDOM('<div id="root"></div>',{url:'https://xgym.test'}),root=dom.window.document.querySelector('#root');let resolveFetch;
 const sessions=[{id:'a',date:'2026-01-01',origin:'local',setIds:['a'],legacyDay:{exercises:[{id:'x',name:'Sentadilla'}]}}];
 const sets=[{id:'a',sessionId:'a',exerciseId:'x',completed:true,actual:{reps:8,kg:20}}];
 const stats={load:async()=>({sessions,sets,catalogue:[],settings:{}}),loadCatalogue:async()=>({exercises:[{id:'x',name:'Squat',canonical:true}]})};
 const view=mountProgress(root,{stats,ownerId:'o',fetcher:()=>new Promise(r=>resolveFetch=r)});await new Promise(r=>setTimeout(r,0));
 const search=root.querySelector('[data-exercise-history-search]');search.value='sentadilla';search.dispatchEvent(new dom.window.Event('input',{bubbles:true}));
 resolveFetch({ok:true,json:async()=>[]});await new Promise(r=>setTimeout(r,0));
 assert.equal(root.querySelector('[data-exercise-history-select]').value,'x');assert.match(root.querySelector('[data-exercise-history-detail]').textContent,/20 kg/);view.destroy();dom.window.close();
});

test('linked unresolved Harbiz source IDs join a confirmed canonical exercise',async()=>{
 const {exerciseHistory}=await import('../src/stats/metrics.js');
 const sessions=['a','b'].map((id,i)=>({id,date:`2026-01-0${i+1}`,origin:'harbiz',sourceRecordId:`source-${id}`,revision:1,setIds:[id],legacyDay:{exercises:[{id:i?'x':`harbiz-unresolved:${id}:0`,name:'Press'}]}}));
 const sets=sessions.map(s=>({id:s.id,sessionId:s.id,exerciseId:s.legacyDay.exercises[0].id,exerciseIndex:0,completed:true,actual:{reps:8,kg:null}}));
 const sources=sessions.map(s=>({id:s.sourceRecordId,sessionId:s.id,sourceSessionRevision:1,sourceSystem:'harbiz',exerciseIds:['x']}));
 const result=exerciseHistory(sessions,{sets,sources,catalogue:[{id:'x',name:'Press',canonical:true}]});assert.equal(result.length,1);assert.equal(result[0].sessions.length,2);
});

test('enrichment retains selected imported history and focused scroll region when identity becomes canonical',async()=>{
 const dom=new JSDOM('<div id="root"></div>',{url:'https://xgym.test'}),root=dom.window.document.querySelector('#root');let resolveFetch;
 const raw='harbiz-unresolved:a:0';
 const sessions=[{id:'a',date:'2026-01-01',origin:'harbiz',sourceRecordId:'source-a',revision:1,setIds:['a'],legacyDay:{exercises:[{id:raw,name:'Press antiguo'}]}}];
 const sets=[{id:'a',sessionId:'a',exerciseId:raw,exerciseIndex:0,completed:true,actual:{reps:8,kg:20}}];
 const sources=[{id:'source-a',sessionId:'a',sourceSessionRevision:1,sourceSystem:'harbiz',exerciseIds:['x']}];
 const stats={load:async()=>({sessions,sets,sources,catalogue:[],settings:{}}),loadCatalogue:async()=>({exercises:[{id:'x',name:'Press nuevo',canonical:true}]})};
 const view=mountProgress(root,{stats,ownerId:'o',fetcher:()=>new Promise(r=>resolveFetch=r)});await new Promise(r=>setTimeout(r,0));
 const detail=root.querySelector('[data-exercise-history-detail]');detail.scrollTop=42;detail.focus();
 resolveFetch({ok:true,json:async()=>[]});await new Promise(r=>setTimeout(r,0));
 assert.equal(root.querySelector('[data-exercise-history-select]').value,'x');assert.equal(root.querySelector('[data-exercise-history-detail]').scrollTop,42);assert.equal(dom.window.document.activeElement,root.querySelector('[data-exercise-history-detail]'));view.destroy();dom.window.close();
});
