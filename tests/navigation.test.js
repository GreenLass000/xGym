import test from 'node:test';
import assert from 'node:assert/strict';
import {existsSync} from 'node:fs';

test('T8 owner layout accepts 4–5 unique tabs and keeps widget order/size without mutating sessions',async()=>{
 assert.ok(existsSync('src/navigation.js'),'navigation service is missing');
 const {createNavigationService,defaultLayout}=await import('../src/navigation.js');
 const ownerId='local:a';let record={id:'current',ownerId,revision:3,extensions:{},weekIds:['session:1']};
 const transact=async build=>{const tx=build({entities:[{collection:'appStates',value:structuredClone(record)}]});if(tx.changes.length)record={...tx.changes[0].record,revision:record.revision+1};return tx.result([record]);};
 const nav=createNavigationService({ownerId,transact});
 await assert.rejects(nav.saveLayout('local:b',defaultLayout()),/owner/i);
 await assert.rejects(nav.saveLayout(ownerId,{...defaultLayout(),tabs:['home','home','week','session']}),/unique/i);
 await assert.rejects(nav.saveLayout(ownerId,{...defaultLayout(),tabs:['home','week','session']}),/4|5/);
 const layout=defaultLayout();layout.tabs=['home','week','session','profile'];layout.widgets.reverse();layout.widgets[0].size='wide';layout.widgets[1].hidden=true;
 await nav.saveLayout(ownerId,layout);assert.deepEqual(await nav.load(),{layout,theme:'light'});assert.deepEqual(record.weekIds,['session:1']);
 await nav.setTheme(ownerId,'dark');assert.equal((await nav.load()).theme,'dark');await nav.restoreLayout(ownerId);assert.equal((await nav.load()).theme,'dark');assert.deepEqual(record.weekIds,['session:1']);
});
test('T8 Home uses injected civil today across TZ and shows missing session honestly',async()=>{
 assert.ok(existsSync('src/views/home.js'),'home module is missing');
 const {homeModel}=await import('../src/views/home.js');const sessions=[{id:'monday',date:'2026-11-09',status:'scheduled'},{id:'today',date:'2026-11-14',status:'rest'}];
 assert.equal(homeModel({sessions,now:()=>Date.parse('2026-11-13T23:30:00Z'),timeZone:'Europe/Madrid'}).today.id,'today');
 assert.equal(homeModel({sessions,now:()=>Date.parse('2026-11-13T23:30:00Z'),timeZone:'America/New_York'}).today,null);
});
test('T8 search returns stable IDs, dates, origins, routines and wildcard matches without another owner',async()=>{
 assert.ok(existsSync('src/navigation.js'),'search service is missing');const {searchRecords}=await import('../src/navigation.js');
 const data={sessions:[{id:'h:1',ownerId:'a',date:'2026-11-14',status:'completed',origin:'harbiz',legacyDay:{title:'Fuerza'}},{id:'private',ownerId:'b',date:'2026-11-14'}],routines:[{id:'r:1',ownerId:'a',name:'Rutina fuerza'}],exercises:[{id:'e:1',name:'Sentadilla'}]};
 assert.equal(searchRecords('a','2026-11*',data)[0].id,'h:1');assert.equal(searchRecords('a','sent*',data)[0].id,'e:1');assert.equal(searchRecords('a','rutina',data)[0].id,'r:1');assert.equal(searchRecords('a','harbiz',data)[0].origin,'harbiz');assert.equal(searchRecords('a','*',data).length,3);
});
test('T8 offline readiness requires verified worker reply, has no fictitious remote queue',async()=>{
 assert.ok(existsSync('src/offline/cache.js'),'offline service is missing');const {createOfflineCache}=await import('../src/offline/cache.js');
 const offline=createOfflineCache({navigator:{onLine:false},window:{}});assert.deepEqual(offline.getOfflineStatus(),{ready:false,pendingCount:0,lastSyncAt:null});await offline.start();assert.equal(offline.getOfflineStatus().ready,false);
});

test('T8 Home excludes bootstrap placeholders and deleted data, but keeps approved rest',async()=>{
 const {homeModel}=await import('../src/views/home.js');
 const data={now:()=>Date.parse('2026-11-14T12:00:00Z'),timeZone:'Europe/Madrid'};
 assert.equal(homeModel({...data,sessions:[{id:'placeholder',date:'2026-11-14',origin:'local',planRevision:0,status:'rest',setIds:[]}]}).today,null);
 assert.equal(homeModel({...data,sessions:[{id:'approved',date:'2026-11-14',origin:'local',planRevision:1,status:'rest',setIds:[]}]}).today.id,'approved');
});

test('T8 navigation opens exact requested session ID even with duplicate dates, without changing the records',async()=>{
 const {createNavigationService}=await import('../src/navigation.js');let view={ownerId:'a',id:'current',revision:1,extensions:{},weekIds:['s1','s2','s3','s4','s5','s6','s7'],selectedDay:0};
 const session={ownerId:'a',id:'another-same-date',date:'2026-11-14',status:'scheduled'};
 const transact=async build=>{const tx=build({entities:[{collection:'appStates',value:view},{collection:'workoutSessions',value:session}]});if(tx.changes.length){assert.equal(tx.changes.length,1);assert.equal(tx.changes[0].collection,'appStates');view=tx.changes[0].record;}return tx.result([]);};
 const nav=createNavigationService({ownerId:'a',transact});assert.equal(typeof nav.selectSession,'function');await nav.selectSession('a',session.id);assert.equal(view.weekIds[view.selectedDay],session.id);assert.equal(view.weekIds.length,7);
});

test('T8 malformed persisted layout is rejected instead of rendering untrusted destinations',async()=>{
 const {createNavigationService}=await import('../src/navigation.js');
 const nav=createNavigationService({ownerId:'a',transact:async build=>build({entities:[{collection:'appStates',value:{id:'current',ownerId:'a',extensions:{navigation:{theme:'system',layout:{tabs:['bad'],widgets:[]}}}}}]}).result([])});
 await assert.rejects(nav.load(),/4|5|Tema/);
});

test('navigation excludes superseded pending sessions while retaining completed history',async()=>{
 const {createNavigationService}=await import('../src/navigation.js');const ownerId='a';
 const sessions=[{id:'old',ownerId,date:'2026-11-16',status:'scheduled',legacyDay:{title:'Fuerza'}},{id:'new',ownerId,date:'2026-11-16',status:'scheduled',legacyDay:{title:'Fuerza'}},{id:'done',ownerId,date:'2026-11-15',status:'completed',legacyDay:{title:'Fuerza'}},{id:'fill',ownerId,date:'2026-11-17',status:'rest',displayPlaceholder:true,legacyDay:{title:'Fuerza'}}];
 const entities=[{collection:'plans',value:{id:'current',ownerId,sessionIds:['new','fill']}},{collection:'appStates',value:{id:'current',ownerId,extensions:{},weekIds:['new'],revision:1}},...sessions.map(value=>({collection:'workoutSessions',value}))];
 const nav=createNavigationService({ownerId,transact:async build=>{const tx=build({entities});return tx.result([]);}});
 assert.deepEqual((await nav.readSessions()).map(s=>s.id),['new','done']);assert.deepEqual((await nav.searchAll(ownerId,'Fuerza')).map(s=>s.id),['new','done']);await assert.rejects(nav.selectSession(ownerId,'old'),/no disponible/i);
});

test('without a current plan, navigation excludes display placeholders but preserves approved rest and history',async()=>{
 const {createNavigationService}=await import('../src/navigation.js');const ownerId='a';const rows=[{id:'fill',ownerId,date:'2026-11-17',status:'rest',displayPlaceholder:true,legacyDay:{title:'Sin planificación'}},{id:'rest',ownerId,date:'2026-11-18',status:'rest',legacyDay:{title:'Descanso'}},{id:'done',ownerId,date:'2026-11-15',status:'completed',legacyDay:{title:'Historial'}}];
 const entities=[{collection:'appStates',value:{id:'current',ownerId,extensions:{},weekIds:['fill'],revision:1}},...rows.map(value=>({collection:'workoutSessions',value}))];const nav=createNavigationService({ownerId,transact:async build=>build({entities}).result([])});
 assert.deepEqual((await nav.readSessions()).map(s=>s.id),['rest','done']);assert.deepEqual(await nav.searchAll(ownerId,'Sin planificación'),[]);await assert.rejects(nav.selectSession(ownerId,'fill'),/no disponible/i);assert.equal((await nav.searchAll(ownerId,'Descanso'))[0].id,'rest');
});
