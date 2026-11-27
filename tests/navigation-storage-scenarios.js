import {createAppPersistence} from '../src/data/app-persistence.js';
import {openDatabase} from '../src/data/database.js';
import {createRepository} from '../src/data/repository.js';
import {defaultLayout} from '../src/navigation.js';
import {legacyFixture} from './fixtures/legacy.js';
import {mountApp} from '../src/app.js';
const check=(ok,message)=>{if(!ok)throw new Error(message);};
const equal=(a,b,message)=>check(JSON.stringify(a)===JSON.stringify(b),message);
const wait=async predicate=>{for(let n=0;n<300;n++){if(await predicate())return;await new Promise(r=>setTimeout(r,10));}throw new Error('Navigation UI timeout');};
export async function navigationStorageScenarios(){
 const name='nav-'+crypto.randomUUID(),legacyStorage={getItem:key=>key==='xgym-prototype-v1'?JSON.stringify(legacyFixture()):null};
 let db=await openDatabase({name}),p=await createAppPersistence({db,legacyStorage}),mounted;
 const root=document.createElement('div');document.body.append(root);
 try{
  check(p.navigation,'T8 navigation service required');await p.save(p.initialState);
  const stale=p.workouts.currentState(),sid=stale.week[2]._sessionId,original=await p.workouts.load(sid),layout=defaultLayout();layout.tabs=['home','session','week','profile'];layout.widgets.reverse();layout.widgets[0].size='wide';layout.widgets[1].hidden=true;
  await p.navigation.saveLayout(p.ownerId,layout);await p.navigation.setTheme(p.ownerId,'dark');
  await p.workouts.recordSet(p.ownerId,sid,original.sets[0].id,{reps:9,kg:0},crypto.randomUUID());await p.workouts.updateRest(p.ownerId,sid,'pause',0,crypto.randomUUID());
  const saved=await p.workouts.load(sid);equal((await p.navigation.load()).layout,layout,'workout commit must preserve owner layout');
  let rejected=false;try{await p.navigation.saveLayout('different-owner',layout);}catch{rejected=true;}check(rejected,'owner layout isolated');
  rejected=false;try{await p.save(stale);}catch{rejected=true;}check(rejected,'stale snapshot after layout/workout rejected');
  p.close();db=await openDatabase({name});p=await createAppPersistence({db,legacyStorage});equal((await p.navigation.load()).layout,layout,'layout durable');check((await p.navigation.load()).theme==='dark','theme durable');
  mounted=mountApp(root,{persistence:p,now:()=>Date.parse('2026-11-14T12:00:00Z'),timeZone:'Europe/Madrid',fetch:async()=>({ok:true,json:async()=>[]})});
  const q=s=>root.querySelector(s),click=s=>{check(q(s),'Missing '+s);q(s).click();};await wait(()=>q('[data-save-status="confirmed"]'));
  click('.sidebar [data-view="session"]');click('[data-action="rest-open"]');check(q('[data-action="rest-resume"]'),'paused timer stays paused after reopening navigation');click('[data-action="close"]');
  click('[data-action="navigate"][data-view="settings"]');click('[data-theme="light"]');await wait(()=>document.documentElement.dataset.theme==='light');
  click('.sidebar [data-view="session"]');equal((await p.workouts.load(sid)).sets,saved.sets,'theme and router preserve exact sets');equal((await p.workouts.load(sid)).session.restTimer,saved.session.restTimer,'theme and router preserve paused timer');
  click('[data-action="navigate"][data-view="more"]');q('[name="query"]').value='*';q('[data-search-form]').dispatchEvent(new Event('submit',{bubbles:true,cancelable:true}));await wait(()=>q('[data-search-result]'));
  const results=await p.navigation.searchAll(p.ownerId,'*'),historical=results.findIndex(r=>r.kind==='history');check(historical>=0,'search includes historical session IDs');click(`[data-search-result="${historical}"]`);await wait(()=>q('[data-history-form]'));check(q('[data-history-form]').dataset.sessionId===results[historical].id,'search opens correct historical ID');equal((await p.workouts.load(sid)).sets,saved.sets,'historical open never rewrites active session');
  click('[data-action="close"]');await p.navigation.restoreLayout(p.ownerId);equal((await p.workouts.load(sid)).sets,saved.sets,'restore layout keeps records');
  const repo=createRepository(db),snapshot=await repo.capture(p.ownerId);check(snapshot.entities.some(r=>r.collection==='appStates'&&r.value.extensions.navigation),'layout lives in owner canonical appStates');
  const backup=JSON.parse(await (await p.exportBackup()).text()),appState=backup.entities.find(row=>row.collection==='appStates'&&row.id==='current').value;
  for(const invalid of [false,null,0,'']){appState.extensions.navigation=invalid;let error;try{await p.previewRestore(JSON.stringify(backup));}catch(e){error=e;}check(error,'malformed navigation must fail restore preview');}
  delete appState.extensions.navigation;await p.previewRestore(JSON.stringify(backup));
  appState.extensions.navigation={theme:'light',layout:defaultLayout()};appState.extensions.navigation.layout.widgets[0].id='toString';
  let error;try{await p.previewRestore(JSON.stringify(backup));}catch(e){error=e;}check(error,'inherited widget id must fail restore preview');
  appState.extensions.navigation.layout=defaultLayout();appState.extensions.navigation.layout.widgets[0].id=['today'];appState.extensions.navigation.layout.widgets[1].id='today';
  error=null;try{await p.previewRestore(JSON.stringify(backup));}catch(e){error=e;}check(error,'coercible widget id must fail restore preview');
  return ['T8 owner layout, theme, shared queue, stale guard, durable reopen, search historical identity and R09 paused workout'];
 }finally{mounted?.destroy();p.close();root.remove();}
}
