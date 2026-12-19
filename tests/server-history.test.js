import {test} from 'node:test';
import assert from 'node:assert/strict';
import {decodeServerHistory,mergeServerHistory,createServerHistory} from '../src/history/server.js';

const payload={schemaVersion:1,sessions:[{id:'one',date:'2026-11-03',title:'Entreno',exercises:[{id:'squat',name:'Sentadilla',sets:[{reps:8,kg:0},{reps:10,kg:null}]}]}]};
test('private server history becomes read-only canonical display data with unknowns and stable identity',()=>{
 const data=decodeServerHistory(payload);
 assert.equal(data.sessions[0].origin,'harbiz');assert.equal(data.sessions[0].remoteSource,true);
 assert.equal(data.sessions[0].status,'completed');assert.equal(data.sessions[0].sourceIdentity,'id:one');
 assert.deepEqual(data.sets.map(set=>set.actual),[{reps:8,kg:0},{reps:10,kg:null}]);
 assert.equal(data.sources[0].exerciseIds[0],'squat');assert.equal(data.sessions[0].presentation.exercises[0].sets[0].done,true);
 assert.throws(()=>decodeServerHistory({...payload,sessions:[...payload.sessions,...payload.sessions]}));
});
test('server history replaces matching local import only, keeps other local data',async()=>{
 const remote=decodeServerHistory(payload),local={sessions:[{id:'old',sourceIdentity:'id:one',origin:'harbiz'},{id:'own',origin:'local'}],sets:[{id:'old-set',sessionId:'old'},{id:'own-set',sessionId:'own'}],sources:[]};
 const merged=await mergeServerHistory(local,remote);assert.deepEqual(merged.sessions.map(s=>s.id),['own',remote.sessions[0].id]);assert.ok(!merged.sets.some(s=>s.id==='old-set'));assert.ok(merged.sets.some(s=>s.id==='own-set'));
});
test('server history requests never cache private payload and distinguishes unavailable and unauthorized',async()=>{
 const ok=createServerHistory(async(url,options)=>{assert.equal(url,'/api/history');assert.equal(options.cache,'no-store');assert.equal(options.credentials,'same-origin');return {ok:true,headers:{get:()=> 'application/json'},json:async()=>payload};});assert.equal((await ok.load()).status,'ready');
 assert.equal((await createServerHistory(async()=>({ok:false,status:401})).load()).status,'unauthorized');
 assert.equal((await createServerHistory(async()=>{throw Error('offline')}).load()).status,'unavailable');
});

test('Progress loads server records on an empty browser and retains local preferences',async()=>{
 const {JSDOM}=await import('jsdom'),{mountProgress}=await import('../src/views/progress.js');const dom=new JSDOM('<div id="root"></div>',{url:'https://xgym.test'}),root=dom.window.document.querySelector('#root');
 const stats={load:async()=>({sessions:[],sets:[],catalogue:[],settings:{}})},serverHistory={load:async()=>({status:'ready',data:decodeServerHistory(payload)})};
 const view=mountProgress(root,{stats,ownerId:'o',serverHistory});await new Promise(r=>setTimeout(r,0));assert.match(root.querySelector('.exercise-history').textContent,/Sentadilla/);assert.match(root.querySelector('[data-exercise-history-detail]').textContent,/8 repeticiones/);assert.match(root.querySelector('.server-history-status').textContent,/1 sesión/);view.destroy();dom.window.close();
});
test('Calendar displays remote history date and details without opening an editable local session',async()=>{
 const {JSDOM}=await import('jsdom'),{mountPlan}=await import('../src/views/plan.js'),{legacyFixture}=await import('./fixtures/legacy.js');const dom=new JSDOM('<div id="root"></div>',{url:'https://xgym.test'}),root=dom.window.document.querySelector('#root');const state=legacyFixture();
 const planning={ownerId:'o',load:async()=>({plan:{revision:0},sessions:[],routines:[],proposals:[]})},serverHistory={load:async()=>({status:'ready',data:decodeServerHistory(payload)})};const view=mountPlan(root,{planning,serverHistory,fetch:async()=>({ok:true,json:async()=>[]}),state,context:{period:'2026-11-02',selected:'2026-11-03'},onState:()=>{},onSession:()=>{}});await new Promise(r=>setTimeout(r,0));
 assert.match(root.querySelector('[data-plan-date="2026-11-03"]').textContent,/Completada/);assert.match(root.querySelector('.planning-detail').textContent,/Sentadilla/);assert.match(root.querySelector('.planning-detail').textContent,/solo lectura/);assert.equal(root.querySelector('[data-plan-action="open"]'),null);view.destroy();dom.window.close();
});

test('hashed public session identifiers deduplicate an earlier local import without publishing its ID',async()=>{
 const raw='private-harbiz-id',digest=await crypto.subtle.digest('SHA-256',new TextEncoder().encode(raw));
 const id=Array.from(new Uint8Array(digest),value=>value.toString(16).padStart(2,'0')).join('');
 const remote=decodeServerHistory({...payload,identityScheme:'sha256',sessions:[{...payload.sessions[0],id}]});
 const local={sessions:[{id:'local-import',origin:'harbiz',sourceIdentity:`id:${raw}`}],sets:[],sources:[]};
 assert.equal((await mergeServerHistory(local,remote)).sessions.length,1);
});

test('exporter emits only pseudonymous normalized performed sets with confirmed kilograms',async()=>{
 const {prepareHistory}=await import('../backend/prepare-history.mjs');
 const archive={ok:true,result:[{_id:'private-session',completed:true,date:{$date:Date.parse('2026-11-03T23:15:00Z')},note:'private note',workout:{name:'private title',exercises:[{exerciseId:'private-id',name_provisional:'Sentadilla',result:{sets:[{reps:'8',weight:'0'},{reps:'10',weight:'12,5'}]}}]}},{_id:'skipped',completed:false}]};
 const data=prepareHistory([archive],{weightsKg:true});assert.equal(data.sessions[0].date,'2026-11-04');assert.deepEqual(data.sessions[0].exercises[0].sets,[{reps:8,kg:0},{reps:10,kg:12.5}]);assert.doesNotMatch(JSON.stringify(data),/private|skipped/);assert.equal(prepareHistory([archive]).sessions[0].exercises[0].sets[1].kg,null);
});

test('server history does not count a set with no measurable performed value',()=>{
 const data=decodeServerHistory({...payload,sessions:[{...payload.sessions[0],exercises:[{id:'x',name:'Press',sets:[{reps:null,kg:null},{reps:null,kg:0}]}]}]});
 assert.equal(data.sets.length,1);assert.deepEqual(data.sets[0].actual,{reps:null,kg:0});
});

test('a slow server request does not block the local calendar or discard unsaved controls',async()=>{
 const {JSDOM}=await import('jsdom'),{mountPlan}=await import('../src/views/plan.js'),{legacyFixture}=await import('./fixtures/legacy.js');const dom=new JSDOM('<div id="root"></div>',{url:'https://xgym.test'}),root=dom.window.document.querySelector('#root');const state=legacyFixture();let release;
 const local={id:'local',date:state.week[0].date,status:'completed',origin:'local',legacyDay:{date:state.week[0].date,title:'Entreno local',exercises:[]}};
 const planning={ownerId:'o',load:async()=>({plan:{revision:0},sessions:[local],routines:[],proposals:[]})},serverHistory={load:()=>new Promise(r=>release=r)};
 const view=mountPlan(root,{planning,serverHistory,fetch:async()=>({ok:true,json:async()=>[]}),state,context:{period:local.date,selected:local.date},onState:()=>{},onSession:()=>{}});await new Promise(r=>setTimeout(r,0));
 assert.match(root.querySelector('.planning-detail').textContent,/Entreno local/);assert.equal(root.querySelector('[data-plan-action="back"]').disabled,false);const days=root.querySelector('[name="days"]');days.value='5';days.focus();
 release({status:'ready',data:decodeServerHistory(payload)});await new Promise(r=>setTimeout(r,0));assert.equal(root.querySelector('[name="days"]').value,'5');assert.equal(dom.window.document.activeElement,root.querySelector('[name="days"]'));view.destroy();dom.window.close();
});
