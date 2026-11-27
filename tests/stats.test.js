import test from 'node:test';
import assert from 'node:assert/strict';

test('metrics count only performed current referenced sets and preserve unknown load', async () => {
 const module = await import('../src/stats/metrics.js').catch(() => null);
 assert.ok(module, 'metrics service must exist');
 const sessions=[{id:'s',revision:2,date:'2026-01-02',origin:'harbiz',status:'completed',setIds:['a','b','c','d','e']}];
 const sets=['a','b','c'].map(id=>({id,sessionId:'s',exerciseId:'press',completed:true,actual:{reps:10,kg:20}}));
 sets.push({id:'d',sessionId:'s',exerciseId:'press',completed:false,actual:{reps:10,kg:20}},{id:'e',sessionId:'s',exerciseId:'body',completed:true,actual:{reps:10,kg:null}},{id:'old',sessionId:'s',exerciseId:'press',completed:true,actual:{reps:10,kg:20}});
 const result=module.computeMetrics(sessions,sets,{start:'2026-01-01',end:'2026-01-31'});
 assert.equal(result.volumeKg,600); assert.equal(result.performedSets,4); assert.equal(result.unknownLoadSets,1);
});

test('unknown, zero, corrected revisions and incomparable repetitions stay distinct', async()=>{
 const {computeMetrics}=await import('../src/stats/metrics.js');
 const sessions=[{id:'s',revision:1,date:'2026-01-01',origin:'local',status:'completed',setIds:['old']},{id:'s',revision:2,date:'2026-01-02',origin:'local',status:'completed',setIds:['new','zero']},{id:'t',revision:1,date:'2026-01-03',origin:'local',status:'completed',setIds:['other']}];
 const sets=[{id:'old',sessionId:'s',exerciseId:'a',completed:true,actual:{reps:10,kg:100}},{id:'new',sessionId:'s',exerciseId:'a',completed:true,actual:{reps:10,kg:null}},{id:'zero',sessionId:'s',exerciseId:'a',completed:true,actual:{reps:10,kg:0}},{id:'other',sessionId:'t',exerciseId:'a',completed:true,actual:{reps:8,kg:30}}];
 const m=computeMetrics(sessions,sets,{start:'2026-01-01',end:'2026-01-31'});
 assert.equal(m.volumeKg,240);assert.equal(m.unknownLoadSets,1);assert.deepEqual(m.records.map(r=>[r.reps,r.kg]),[[10,0],[8,30]]);
 assert.equal(computeMetrics([],[],{start:'2026-01-01',end:'2026-01-31'}).volumeKg,null);
});

test('CSV exports source text safely and preserves zero and null',async()=>{
 const {serializeReport}=await import('../src/stats/reports.js');
 const csv=await serializeReport({rows:[{name:'=SUM(1,1)',zero:0,unknown:null,origin:'harbiz'}]},'csv').text();
 assert.match(csv,/'=SUM\(1,1\)/);assert.match(csv,/,0,,harbiz/);
});

test('achievements respect independent settings and do not penalize a rest or a return',async()=>{
 const {computeAchievements}=await import('../src/stats/gamification.js');
 const sessions=[{date:'2026-01-01',status:'completed'},{date:'2026-01-02',status:'rest'},{date:'2026-02-01',status:'completed'}];
 assert.deepEqual(computeAchievements(sessions,{streaks:false,messages:false,points:false,rewards:false,badges:false,challenges:false}),[]);
 const a=computeAchievements(sessions,{messages:true,points:true});
 assert.ok(a.some(x=>x.kind==='points'&&x.value===2));assert.ok(a.some(x=>x.kind==='messages'&&/regreso/i.test(x.label)));
});

test('progress view presents textual data and keeps provenance and missing values visible',async()=>{
 const {progressMarkup}=await import('../src/views/progress.js');
 const html=progressMarkup({metrics:{range:{start:'2026-01-01',end:'2026-01-31'},volumeKg:null,performedSets:null,unknownLoadSets:1,daily:[],records:[],muscles:[],sessions:[],assumption:'Distribución no estimada'},settings:{},group:'week'});
 assert.match(html,/Sin datos/);assert.match(html,/origen/i);assert.match(html,/correlación no equivale a causalidad/i);assert.match(html,/Distribución no estimada/);
});

test('Progress entry point loads canonical data and preserves history navigation',async()=>{
 const {JSDOM}=await import('jsdom');const {mountApp}=await import('../src/app.js');
 const dom=new JSDOM('<div id="app"></div>',{url:'https://xgym.test'});const root=dom.window.document.querySelector('#app');
 const profile={name:'Test',days:3,minutes:45,place:'gym',goal:'strength'}; const {createWeek}=await import('./fixtures/legacy-engine.js'); const state={profile,week:createWeek(profile,'2026-01-05'),history:[],selectedDay:0}; dom.window.scrollTo=()=>{};
 const persistence={initialState:state,ownerId:'o',save:async()=>{},stats:{load:async()=>({sessions:[],sets:[],catalogue:[],settings:{}}),save:async(_o,s)=>s}};
 const app=mountApp(root,{persistence,now:()=>Date.parse('2026-01-10T12:00:00Z')});
 root.querySelector('[data-view="progress"]').click();await new Promise(resolve=>setTimeout(resolve,20));
 assert.ok(root.querySelector('[data-stats-form]'));assert.match(root.textContent,/Tu recorrido/);app.destroy();dom.window.close();
});

test('reports exclude private pain and export sourced quantitative daily data',async()=>{
 const {buildReport}=await import('../src/stats/reports.js'); const metrics={range:{start:'2026-01-01',end:'2026-01-31'},assumption:'primary only',sessions:[{date:'2026-01-01',origin:'harbiz',pain:'private'}],daily:[{date:'2026-01-01',origins:['harbiz'],sets:2,volumeKg:600}]};
 const json=await buildReport('o',metrics.range,'json',metrics).text();assert.doesNotMatch(json,/private/);assert.match(json,/600/);
 const csv=await buildReport('o',metrics.range,'csv',metrics).text();assert.match(csv,/600/);assert.match(csv,/harbiz/);assert.doesNotMatch(csv,/private/);
});

test('activity groups weekly and monthly without merging sources or unknown volume',async()=>{
 const {groupActivity}=await import('../src/stats/metrics.js');const daily=[{date:'2026-01-05',origins:['local'],sets:1,volumeKg:0},{date:'2026-01-06',origins:['harbiz'],sets:1,volumeKg:null},{date:'2026-01-07',origins:['local'],sets:1,volumeKg:200}];
 assert.deepEqual(groupActivity(daily,'week'),[{interval:'2026-01-05',origin:'local',sets:2,volumeKg:200},{interval:'2026-01-05',origin:'harbiz',sets:1,volumeKg:null}]);
 assert.equal(groupActivity(daily,'month')[0].interval,'2026-01');
});

test('muscle map shows front and back and leaves unmapped labels in text',async()=>{
 const {muscleMap}=await import('../src/views/progress.js'); const html=muscleMap([{muscle:'pecho',sets:3,frequency:2,origins:['local']},{muscle:'zona desconocida',sets:1,frequency:1,origins:['harbiz']}]);
 assert.match(html,/Frente/);assert.match(html,/Espalda/);assert.match(html,/pecho.*3 series/i);assert.match(html,/zona desconocida/);
});

test('stats preferences are owner-scoped, durable through a new service and preserve other extensions',async()=>{
 const {createStatsService}=await import('../src/stats/metrics.js');let record={id:'current',ownerId:'o',revision:1,extensions:{navigation:{theme:'dark'}}};
 const transact=async builder=>{const tx=builder({entities:[{collection:'appStates',value:record}]});if(tx.changes.length)record={...tx.changes[0].record,revision:record.revision+1};return tx.result([]);};
 const service=createStatsService({ownerId:'o',transact});assert.throws(()=>service.save('other',{}),/Owner/);await service.save('o',{group:'month',widgets:['activity']});
 const reopened=createStatsService({ownerId:'o',transact});assert.deepEqual((await reopened.load()).settings,{group:'month',widgets:['activity']});assert.equal(record.extensions.navigation.theme,'dark');
});

test('progress controls save grouping, widgets and motivation independently',async()=>{
 const {JSDOM}=await import('jsdom');const {mountProgress}=await import('../src/views/progress.js');const dom=new JSDOM('<div id="root"></div>',{url:'https://xgym.test'}),root=dom.window.document.querySelector('#root');let saved;
 const view=mountProgress(root,{ownerId:'o',stats:{load:async()=>({sessions:[],sets:[],catalogue:[],settings:{}}),save:async(_owner,s)=>{saved=s;return s;}}});await new Promise(resolve=>setTimeout(resolve,0));
 root.querySelector('[name=group]').value='month';root.querySelector('[name=points]').checked=true;root.querySelector('[name=messages]').checked=false;root.querySelector('[name=widget][value=pain]').checked=false;root.querySelector('form').dispatchEvent(new dom.window.Event('submit',{bubbles:true,cancelable:true}));await new Promise(resolve=>setTimeout(resolve,0));
 assert.equal(saved.group,'month');assert.equal(saved.motivation.points,true);assert.equal(saved.motivation.messages,false);assert.ok(!saved.widgets.includes('pain'));view.destroy();dom.window.close();
});

test('malformed restored dashboard preferences fall back safely and bad writes are rejected',async()=>{
 const {createStatsService}=await import('../src/stats/metrics.js');let record={id:'current',ownerId:'o',revision:1,extensions:{stats:{widgets:'broken',group:'<bad>'}}};const transact=async builder=>{const tx=builder({entities:[{collection:'appStates',value:record}]});return tx.result([]);};const service=createStatsService({ownerId:'o',transact});
 const loaded=await service.load();assert.deepEqual(loaded.settings,{});await assert.rejects(async()=>service.save('o',{start:'2026-02-30',end:'2026-01-01',group:'week',origin:'all',widgets:[],motivation:{}}));
});

test('bodyweight sets are identified only by explicit equipment evidence and do not fabricate load',async()=>{
 const {computeMetrics}=await import('../src/stats/metrics.js');const sessions=[{id:'s',date:'2026-01-01',status:'completed',origin:'local',setIds:['a','b']}],sets=[{id:'a',sessionId:'s',exerciseId:'body',completed:true,actual:{reps:10,kg:null}},{id:'b',sessionId:'s',exerciseId:'unknown',completed:true,actual:{reps:10,kg:null}}];
 const m=computeMetrics(sessions,{sets,catalogue:[{id:'body',equipment:['bodyweight']}]},{start:'2026-01-01',end:'2026-01-31'});assert.equal(m.bodyweightSets,1);assert.equal(m.volumeKg,null);
});

test('exports omit private owner identity by default',async()=>{const {buildReport}=await import('../src/stats/reports.js');const blob=buildReport('private-owner',{start:'2026-01-01',end:'2026-01-31'},'json',{daily:[],sessions:[],assumption:'none'});assert.doesNotMatch(await blob.text(),/private-owner/);});

test('canonical activity remains available when public catalogue fails',async()=>{const {createStatsService}=await import('../src/stats/metrics.js');const service=createStatsService({ownerId:'o',library:{load:async()=>{throw new Error('unavailable');}},transact:async builder=>builder({entities:[{collection:'workoutSessions',value:{id:'s',ownerId:'o'}}]}).result([])});const data=await service.load();assert.equal(data.sessions.length,1);assert.deepEqual(data.catalogue,[]);assert.equal(data.catalogueUnavailable,false);});

test('comparisons use same exact exercise and repetitions within selected interval',async()=>{
 const {computeMetrics}=await import('../src/stats/metrics.js');const sessions=[{id:'a',date:'2026-01-01',origin:'local',status:'completed',setIds:['1','2','3']},{id:'b',date:'2026-01-08',origin:'local',status:'completed',setIds:['4','5']}],sets=[{id:'1',sessionId:'a',exerciseId:'press',completed:true,actual:{reps:10,kg:20}},{id:'2',sessionId:'a',exerciseId:'press',completed:true,actual:{reps:8,kg:25}},{id:'3',sessionId:'a',exerciseId:'variant',completed:true,actual:{reps:10,kg:50}},{id:'4',sessionId:'b',exerciseId:'press',completed:true,actual:{reps:10,kg:22}},{id:'5',sessionId:'b',exerciseId:'press',completed:true,actual:{reps:8,kg:25}}];const m=computeMetrics(sessions,sets,{start:'2026-01-01',end:'2026-01-31'});assert.deepEqual(m.comparisons.map(c=>[c.exerciseId,c.reps,c.fromKg,c.toKg]),[['press',10,20,22],['press',8,25,25]]);
 assert.equal(computeMetrics(sessions,sets,{start:'2026-01-08',end:'2026-01-31'}).comparisons.length,0);
});

test('per-exercise pain in canonical snapshot is visible locally and excluded from reports',async()=>{
 const {computeMetrics}=await import('../src/stats/metrics.js');const {progressMarkup}=await import('../src/views/progress.js');const {buildReport}=await import('../src/stats/reports.js');
 const range={start:'2026-01-01',end:'2026-01-31'},session={id:'s',date:'2026-01-02',origin:'local',status:'completed',setIds:[],legacyDay:{exercises:[{id:'a',name:'Sentadilla',pain:'molestia privada'}]}};const m=computeMetrics([session],[],range);const html=progressMarkup({metrics:m});assert.match(html,/Sentadilla.*molestia privada/);assert.match(html,/correlación no equivale a causalidad/i);for(const format of ['json','csv'])assert.doesNotMatch(await buildReport('o',range,format,m).text(),/molestia privada|Sentadilla/);
});

test('snapshot equipment and muscles and reviewed aliases remain usable without public catalogue',async()=>{
 const {computeMetrics}=await import('../src/stats/metrics.js');const range={start:'2026-01-01',end:'2026-01-31'};const sessions=[{id:'s',date:'2026-01-01',origin:'local',status:'completed',setIds:['a','b'],legacyDay:{exercises:[{id:'old',name:'Flexión',equipment:'bodyweight',muscles:['pecho'],zones:[]},{id:'unknown',equipment:'',muscles:[],zones:[]}]}}];const sets=[{id:'a',sessionId:'s',exerciseId:'old',exerciseIndex:0,completed:true,actual:{reps:10,kg:null}},{id:'b',sessionId:'s',exerciseId:'unknown',exerciseIndex:1,completed:true,actual:{reps:10,kg:null}}];const m=computeMetrics(sessions,{sets,catalogue:[],mappings:[{exerciseId:'pushup',legacyIds:['old']}]},range);
 assert.equal(m.bodyweightSets,1);assert.equal(m.volumeKg,null);assert.equal(m.muscles[0].muscle,'pecho');assert.equal(m.attributionUnknownSets,2);
});

test('explicit rest skipped and completed without performed sets remain in grouped report',async()=>{
 const {computeMetrics,groupActivity}=await import('../src/stats/metrics.js');const {buildReport}=await import('../src/stats/reports.js');const range={start:'2026-01-01',end:'2026-01-31'},sessions=[{id:'a',date:'2026-01-05',origin:'local',status:'completed',setIds:[]},{id:'b',date:'2026-01-06',origin:'local',status:'rest',setIds:[]},{id:'c',date:'2026-01-07',origin:'harbiz',status:'skipped',setIds:[]}];const m=computeMetrics(sessions,[],range);const rows=groupActivity(m.daily,'week');assert.equal(rows.length,2);assert.deepEqual(rows[0].statuses,{completed:1,rest:1});assert.equal(rows[0].volumeKg,null);assert.deepEqual(rows[1].statuses,{skipped:1});const csv=await buildReport('o',range,'csv',m,'week').text();assert.match(csv,/completed/);assert.match(csv,/rest/);assert.match(csv,/skipped/);
});

test('empty CSV report retains fixed useful headers',async()=>{const {buildReport}=await import('../src/stats/reports.js');const csv=await buildReport('o',{start:'2026-01-01',end:'2026-01-31'},'csv',{daily:[],assumption:'none'},'month').text();assert.match(csv,/interval/);assert.match(csv,/origin/);assert.match(csv,/volumeKg/);assert.match(csv,/intervalStart/);});

test('legacy set without completed uses actual data but explicit false is not performed',async()=>{const {computeMetrics}=await import('../src/stats/metrics.js');const sessions=[{id:'s',date:'2026-01-01',origin:'local',status:'completed',setIds:['a','b','c']}],sets=[{id:'a',sessionId:'s',exerciseId:'x',actual:{reps:10,kg:20}},{id:'b',sessionId:'s',exerciseId:'x',completed:false,actual:{reps:10,kg:20}},{id:'c',sessionId:'s',exerciseId:'x',actual:{reps:null,kg:null}}];assert.equal(computeMetrics(sessions,sets,{start:'2026-01-01',end:'2026-01-31'}).volumeKg,200);});

test('local progress appears before slow catalogue and keeps edited controls and focus after enrichment',async()=>{const {JSDOM}=await import('jsdom'),{mountProgress}=await import('../src/views/progress.js');const dom=new JSDOM('<div id="root"></div>',{url:'https://xgym.test'}),root=dom.window.document.querySelector('#root');let resolveFetch;const fetcher=()=>new Promise(r=>resolveFetch=r);const stats={load:async()=>({sessions:[{id:'s',date:'2026-01-01',status:'completed',origin:'local',setIds:[]}],sets:[],catalogue:[],settings:{}}),loadCatalogue:async()=>({exercises:[]}),save:async(_o,s)=>s};const view=mountProgress(root,{stats,ownerId:'o',fetcher});await new Promise(r=>setTimeout(r,0));assert.match(root.textContent,/Sesiones completadas/);const group=root.querySelector('[name=group]');group.value='month';group.focus();resolveFetch({ok:true,json:async()=>[]});await new Promise(r=>setTimeout(r,0));assert.equal(root.querySelector('[name=group]').value,'month');assert.equal(dom.window.document.activeElement,root.querySelector('[name=group]'));view.destroy();dom.window.close();});

test('applying progress filters restores keyboard focus to Apply',async()=>{const {JSDOM}=await import('jsdom'),{mountProgress}=await import('../src/views/progress.js');const dom=new JSDOM('<div id="root"></div>',{url:'https://xgym.test'}),root=dom.window.document.querySelector('#root');const stats={load:async()=>({sessions:[],sets:[],catalogue:[],settings:{}}),save:async(_o,s)=>s};const view=mountProgress(root,{stats,ownerId:'o'});await new Promise(r=>setTimeout(r,0));const button=root.querySelector('form button');button.focus();root.querySelector('form').dispatchEvent(new dom.window.Event('submit',{bubbles:true,cancelable:true}));await new Promise(r=>setTimeout(r,0));assert.equal(dom.window.document.activeElement,root.querySelector('form button'));view.destroy();dom.window.close();});

test('muscle activity has separate week and source with session frequency',async()=>{const {computeMetrics,groupMuscles}=await import('../src/stats/metrics.js');const range={start:'2026-01-01',end:'2026-01-31'},sessions=[{id:'a',date:'2026-01-05',status:'completed',origin:'local',setIds:['1','2'],legacyDay:{exercises:[{id:'x',equipment:'bodyweight',muscles:['pecho']}]}},{id:'b',date:'2026-01-12',status:'completed',origin:'harbiz',setIds:['3'],legacyDay:{exercises:[{id:'x',equipment:'bodyweight',muscles:['pecho']}]}}],sets=[{id:'1',sessionId:'a',exerciseId:'x',exerciseIndex:0,completed:true,actual:{reps:10,kg:null}},{id:'2',sessionId:'a',exerciseId:'x',exerciseIndex:0,completed:true,actual:{reps:10,kg:null}},{id:'3',sessionId:'b',exerciseId:'x',exerciseIndex:0,completed:true,actual:{reps:10,kg:null}}];const m=computeMetrics(sessions,sets,range);assert.deepEqual(groupMuscles(m.muscleEvents,'week').map(x=>[x.interval,x.origin,x.muscle,x.sets,x.frequency]),[['2026-01-05','local','pecho',2,1],['2026-01-12','harbiz','pecho',1,1]]);});

test('reports expose clipped bucket bounds and selected range, including empty CSV',async()=>{const {buildReport}=await import('../src/stats/reports.js');const range={start:'2026-01-07',end:'2026-01-20',origin:'harbiz'},metrics={daily:[{date:'2026-01-07',origins:['harbiz'],sets:1,volumeKg:200}],assumption:'none'};const json=JSON.parse(await buildReport('o',range,'json',metrics,'week').text());assert.equal(json.rows[0].intervalStart,'2026-01-07');assert.equal(json.rows[0].intervalEnd,'2026-01-11');assert.equal(json.rows[0].selectionStart,'2026-01-07');const csv=await buildReport('o',range,'csv',{daily:[],assumption:'none'},'week').text();assert.match(csv,/2026-01-07/);assert.match(csv,/2026-01-20/);assert.match(csv,/harbiz/);});

test('achievements use latest revisions and give real challenge and reward progress',async()=>{const {computeAchievements}=await import('../src/stats/gamification.js');const sessions=[{id:'a',revision:1,date:'2026-01-01',status:'completed'},{id:'a',revision:2,date:'2026-01-01',status:'completed'},{id:'b',revision:1,date:'2026-01-03',status:'rest'}];const a=computeAchievements(sessions,{streaks:true,messages:true,rewards:true,challenges:true});assert.equal(a.find(x=>x.kind==='streaks').value,1);assert.equal(a.find(x=>x.kind==='challenges').value,1);assert.equal(a.find(x=>x.kind==='challenges').target,3);assert.equal(a.find(x=>x.kind==='rewards').achieved,false);assert.ok(!a.some(x=>x.kind==='messages'));});

test('owner-scoped stats service builds reports from its own snapshot',async()=>{const {createStatsService}=await import('../src/stats/metrics.js');const rows=[{collection:'workoutSessions',value:{id:'s',ownerId:'o',date:'2026-01-02',origin:'local',status:'completed',setIds:['a']}},{collection:'workoutSets',value:{id:'a',ownerId:'o',sessionId:'s',exerciseId:'x',completed:true,actual:{reps:10,kg:20}}}];const service=createStatsService({ownerId:'o',transact:async b=>b({entities:rows}).result([])});const blob=await service.buildReport('o',{start:'2026-01-01',end:'2026-01-31'},'json');assert.equal(JSON.parse(await blob.text()).metrics.volumeKg,200);await assert.rejects(()=>service.buildReport('other',{start:'2026-01-01',end:'2026-01-31'},'json'),/Owner/);});

test('pain history is chronological and escaped, without exporting exercise text',async()=>{const {computeMetrics}=await import('../src/stats/metrics.js'),{progressMarkup}=await import('../src/views/progress.js');const range={start:'2026-01-01',end:'2026-01-31'},sessions=[{id:'b',date:'2026-01-20',origin:'harbiz',status:'completed',setIds:[],legacyDay:{exercises:[{name:'<b>sentadilla</b>',pain:'later'}]}},{id:'a',date:'2026-01-02',origin:'local',status:'completed',setIds:[],legacyDay:{exercises:[{name:'press',pain:'earlier'}]}}];const html=progressMarkup({metrics:computeMetrics(sessions,[],range)});assert.ok(html.indexOf('earlier')<html.indexOf('later'));assert.match(html,/&lt;b&gt;sentadilla/);});

test('reviewed unique aliases compare historical exercise identities but ambiguous aliases do not',async()=>{const {computeMetrics}=await import('../src/stats/metrics.js');const range={start:'2026-01-01',end:'2026-01-31'},sessions=[{id:'a',date:'2026-01-01',origin:'local',status:'completed',setIds:['1']},{id:'b',date:'2026-01-02',origin:'local',status:'completed',setIds:['2']}],sets=[{id:'1',sessionId:'a',exerciseId:'old',completed:true,actual:{reps:10,kg:20}},{id:'2',sessionId:'b',exerciseId:'current',completed:true,actual:{reps:10,kg:22}}];const mappings=[{exerciseId:'current',legacyIds:['old']}];assert.equal(computeMetrics(sessions,{sets,mappings},range).comparisons.length,1);assert.equal(computeMetrics(sessions,{sets,mappings:[...mappings,{exerciseId:'other',legacyIds:['old']}]},range).comparisons.length,0);});

test('stats service does not await a stalled catalogue service before canonical snapshot',async()=>{const {createStatsService}=await import('../src/stats/metrics.js');const service=createStatsService({ownerId:'o',library:{load:()=>new Promise(()=>{})},transact:async b=>b({entities:[{collection:'workoutSessions',value:{id:'s',ownerId:'o'}}]}).result([])});const result=await Promise.race([service.load(),new Promise(resolve=>setTimeout(()=>resolve('timeout'),30))]);assert.notEqual(result,'timeout');assert.equal(result.sessions.length,1);});

test('older sets without exerciseIndex use a unique matching snapshot for explicit equipment',async()=>{const {computeMetrics}=await import('../src/stats/metrics.js');const sessions=[{id:'s',date:'2026-01-01',status:'completed',origin:'local',setIds:['a'],legacyDay:{exercises:[{id:'x',equipment:'bodyweight',muscles:['pecho']}]}}],sets=[{id:'a',sessionId:'s',exerciseId:'x',completed:true,actual:{reps:10,kg:null}}];const m=computeMetrics(sessions,{sets},{start:'2026-01-01',end:'2026-01-31'});assert.equal(m.bodyweightSets,1);assert.equal(m.muscles[0].muscle,'pecho');});

test('canonical catalogue identity takes precedence over a conflicting legacy alias',async()=>{const {computeMetrics}=await import('../src/stats/metrics.js');const sessions=[{id:'a',date:'2026-01-01',status:'completed',origin:'local',setIds:['a']},{id:'b',date:'2026-01-08',status:'completed',origin:'local',setIds:['b']}],sets=[{id:'a',sessionId:'a',exerciseId:'press-A',completed:true,actual:{reps:10,kg:20}},{id:'b',sessionId:'b',exerciseId:'press-B',completed:true,actual:{reps:10,kg:25}}],catalogue=[{id:'press-A',canonical:true,primaryMuscles:['pecho'],equipment:[]},{id:'press-B',canonical:true,primaryMuscles:['espalda'],equipment:[]}],mappings=[{exerciseId:'press-B',legacyIds:['press-A']}];const m=computeMetrics(sessions,{sets,catalogue,mappings},{start:'2026-01-01',end:'2026-01-31'});assert.equal(m.comparisons.length,0);assert.deepEqual(m.muscles.map(x=>[x.muscle,x.sets]),[['pecho',1],['espalda',1]]);});

test('selected grouping produces distinct source-period maps with session frequency',async()=>{const {progressMarkup}=await import('../src/views/progress.js'),{computeMetrics}=await import('../src/stats/metrics.js');const sessions=[{id:'a',date:'2026-01-05',status:'completed',origin:'local',setIds:['1'],legacyDay:{exercises:[{id:'x',equipment:'bodyweight',muscles:['pecho']}]}},{id:'b',date:'2026-01-12',status:'completed',origin:'local',setIds:['2'],legacyDay:{exercises:[{id:'x',equipment:'bodyweight',muscles:['espalda']}]}}],sets=[{id:'1',sessionId:'a',exerciseId:'x',exerciseIndex:0,completed:true,actual:{reps:10,kg:null}},{id:'2',sessionId:'b',exerciseId:'x',exerciseIndex:0,completed:true,actual:{reps:10,kg:null}}],m=computeMetrics(sessions,{sets},{start:'2026-01-01',end:'2026-01-31'});const week=progressMarkup({metrics:m,group:'week'}),month=progressMarkup({metrics:m,group:'month'});assert.equal((week.match(/data-muscle-period=/g)??[]).length,2);assert.equal((month.match(/data-muscle-period=/g)??[]).length,1);assert.match(week,/2026-01-05[\s\S]*pecho: 1 series · 1 sesiones/);assert.match(week,/2026-01-12[\s\S]*espalda: 1 series · 1 sesiones/);const {JSDOM}=await import('jsdom');const dom=new JSDOM(week);const maps=dom.window.document.querySelectorAll('[data-muscle-period]');assert.equal(maps[0].querySelector('figure:first-child rect').getAttribute('fill'),'#8065ba');assert.equal(maps[1].querySelector('figure:first-child rect').getAttribute('fill'),'#eee');assert.equal(maps[1].querySelector('figure:nth-child(2) rect').getAttribute('fill'),'#8065ba');dom.window.close();});

test('catalogue completion preserves focus on export control and announces update',async()=>{const {JSDOM}=await import('jsdom'),{mountProgress}=await import('../src/views/progress.js');const dom=new JSDOM('<div id="root"></div>',{url:'https://xgym.test'}),root=dom.window.document.querySelector('#root');let resolveFetch;const view=mountProgress(root,{ownerId:'o',stats:{load:async()=>({sessions:[],sets:[],catalogue:[],settings:{}}),loadCatalogue:async()=>({exercises:[]})},fetcher:()=>new Promise(r=>resolveFetch=r)});await new Promise(r=>setTimeout(r,0));root.querySelector('[data-stats-export=csv]').focus();resolveFetch({ok:true,json:async()=>[]});await new Promise(r=>setTimeout(r,0));assert.equal(dom.window.document.activeElement,root.querySelector('[data-stats-export=csv]'));assert.match(root.querySelector('[data-stats-status]').textContent,/catálogo/i);view.destroy();dom.window.close();});

test('planned presentation fallback is unknown while primary and secondary evidence stays separate',async()=>{const {plannedExercise}=await import('../src/planning/planner.js'),{computeMetrics}=await import('../src/stats/metrics.js');const ex=plannedExercise({id:'x',name:'x',equipment:[],primaryMuscles:['pecho'],secondaryMuscles:['tríceps'],videos:[]});const session={id:'s',date:'2026-01-01',origin:'local',planRevision:1,status:'completed',setIds:['a'],legacyDay:{exercises:[ex]}},set={id:'a',sessionId:'s',exerciseId:'x',exerciseIndex:0,completed:true,actual:{reps:10,kg:null}};const m=computeMetrics([session],{sets:[set]},{start:'2026-01-01',end:'2026-01-31'});assert.equal(m.bodyweightSets,null);assert.deepEqual(m.muscles.map(x=>x.muscle),['pecho']);assert.equal(m.attributionUnknownSets,1);assert.deepEqual(ex.statsEvidence,{equipment:[],primaryMuscles:['pecho'],secondaryMuscles:['tríceps']});});

test('old planned fallback without provenance does not establish equipment or primary muscles',async()=>{const {computeMetrics}=await import('../src/stats/metrics.js');const session={id:'s',date:'2026-01-01',origin:'local',planRevision:1,status:'completed',setIds:['a'],legacyDay:{exercises:[{id:'x',equipment:'bodyweight',muscles:['pecho','tríceps']}]}},set={id:'a',sessionId:'s',exerciseId:'x',exerciseIndex:0,completed:true,actual:{reps:10,kg:null}};const m=computeMetrics([session],{sets:[set]},{start:'2026-01-01',end:'2026-01-31'});assert.equal(m.bodyweightSets,null);assert.deepEqual(m.muscles,[]);});

test('reports disclose unknown attribution coverage alongside bodyweight count',async()=>{const {buildReport}=await import('../src/stats/reports.js');const m={daily:[],bodyweightSets:1,attributionUnknownSets:2,performedSets:3,assumption:'none'};const report=JSON.parse(await buildReport('o',{start:'2026-01-01',end:'2026-01-31'},'json',m).text());assert.equal(report.metrics.attributionUnknownSets,2);const csv=await buildReport('o',{start:'2026-01-01',end:'2026-01-31'},'csv',m).text();assert.match(csv,/attributionUnknownSets/);assert.match(csv,/,2,/);});

test('bodyweight coverage distinguishes unknown equipment from unknown muscle role',async()=>{const {computeMetrics}=await import('../src/stats/metrics.js');const s={id:'s',date:'2026-01-01',status:'completed',origin:'local',setIds:['a','b'],legacyDay:{exercises:[{id:'x',equipment:'bodyweight',muscles:['pecho']},{id:'y',equipment:'',muscles:[]}]}};const sets=[{id:'a',sessionId:'s',exerciseIndex:0,exerciseId:'x',completed:true,actual:{reps:10,kg:null}},{id:'b',sessionId:'s',exerciseIndex:1,exerciseId:'y',completed:true,actual:{reps:10,kg:null}}];const m=computeMetrics([s],{sets},{start:'2026-01-01',end:'2026-01-31'});assert.equal(m.bodyweightSets,1);assert.equal(m.unknownEquipmentSets,1);assert.equal(m.attributionUnknownSets,2);assert.equal(m.muscles[0].role,'sin clasificar');});

test('reviewed canonical mapping targets take precedence over overlapping aliases offline',async()=>{const {computeMetrics}=await import('../src/stats/metrics.js');const sessions=[{id:'a',date:'2026-01-01',status:'completed',origin:'local',setIds:['a']},{id:'b',date:'2026-01-02',status:'completed',origin:'local',setIds:['b']}],sets=[{id:'a',sessionId:'a',exerciseId:'press-A',completed:true,actual:{reps:10,kg:20}},{id:'b',sessionId:'b',exerciseId:'press-B',completed:true,actual:{reps:10,kg:25}}],mappings=[{exerciseId:'press-A',legacyIds:['older']},{exerciseId:'press-B',legacyIds:['press-A']}];const m=computeMetrics(sessions,{sets,mappings},{start:'2026-01-01',end:'2026-01-31'});assert.equal(m.comparisons.length,0);});
