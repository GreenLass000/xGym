import {mountApp} from '../src/app.js';
import {createAppPersistence} from '../src/data/app-persistence.js';
import {openDatabase} from '../src/data/database.js';
import {createRepository} from '../src/data/repository.js';
import {legacyFixture} from './fixtures/legacy.js';
import {entries,evidence} from './fixtures/planning.js';
const check=(v,m)=>{if(!v)throw new Error(m);};
const wait=async(fn,m)=>{for(let i=0;i<300;i++){if(await fn())return;await new Promise(r=>setTimeout(r,10));}throw new Error(m);};
export async function bodyStorageScenario(){
 const name='body-'+crypto.randomUUID(),db=await openDatabase({name});const service=await createAppPersistence({db,legacyStorage:{getItem:k=>k==='xgym-prototype-v1'?JSON.stringify(legacyFixture()):null}});const repo=createRepository(db),owner=service.ownerId;const root=document.createElement('div');document.body.append(root);let app;
 try{
  const videos=(await service.library.load(entries)).videos;for(const video of videos)await service.library.reviewVideo(video.id,'validated',evidence(video,owner));
  app=mountApp(root,{persistence:service,now:()=>Date.parse('2026-11-14T12:00:00Z'),fetch:async()=>({ok:true,json:async()=>entries})});
  await wait(()=>root.querySelector('[data-save-status]')?.dataset.saveStatus==='confirmed','initial save');
  root.querySelector('[data-kind="pain"]').click();let form=root.querySelector('[data-body-form]');form.elements.subzone.value='lumbar';form.elements.type.value='tensión';form.elements.side.value='back';form.elements.alarm.checked=true;
  const before=JSON.stringify(await repo.list(owner,'workoutSessions'));form.dispatchEvent(new Event('submit',{bubbles:true,cancelable:true}));
  await wait(async()=> (await repo.list(owner,'bodyIssues')).length===1,'issue saved');check(root.textContent.includes('Busca evaluación profesional'),'alarm evaluation');check(!root.querySelector('[data-wildcard-exercise]'),'alarm blocked');check(JSON.stringify(await repo.list(owner,'workoutSessions'))===before,'issue changed plan');
  form.elements.alarm.checked=false;form.dispatchEvent(new Event('submit',{bubbles:true,cancelable:true}));await wait(()=>root.querySelector('[data-outcome-form]'),'outcome form');
  root.querySelector('[data-outcome-form] [name="outcome"]').value='worse';root.querySelector('[data-outcome-form]').dispatchEvent(new Event('submit',{bubbles:true,cancelable:true}));await wait(async()=> (await repo.list(owner,'wildcardOutcomes')).length===1,'outcome saved');check(JSON.stringify(await repo.list(owner,'workoutSessions'))===before,'outcome changed plan');
  root.querySelector('[data-action="home"]').click();root.querySelector('[data-kind="special"]').click();form=root.querySelector('[data-mode-form]');form.elements.start.value='2026-11-16';form.elements.end.value='2026-12-06';form.elements.place.value='gym';form.elements.equipment.value='rack';form.elements.days.value='2';form.dispatchEvent(new Event('submit',{bubbles:true,cancelable:true}));
  await wait(()=>root.querySelector('[data-mode-approve]')||root.querySelector('[data-body-status]')?.textContent.includes('No se pudo completar'),'mode preview');check(root.querySelector('[data-mode-approve]'),root.querySelector('[data-body-status]')?.textContent);check(JSON.stringify(await repo.list(owner,'workoutSessions'))===before,'preview changed plan');check(root.querySelector('[data-mode-cancel]'),'missing preserve plan action');root.querySelector('[data-mode-cancel]').click();await wait(()=>!root.querySelector('[data-mode-approve]'),'cancel proposal');check(!(await repo.get(owner,'plans','current')),'cancel changed plan');form=root.querySelector('[data-mode-form]');form.elements.start.value='2026-11-16';form.elements.end.value='2026-12-06';form.elements.place.value='gym';form.elements.equipment.value='rack';form.elements.days.value='2';form.dispatchEvent(new Event('submit',{bubbles:true,cancelable:true}));await wait(()=>root.querySelector('[data-mode-approve]'),'second mode preview');root.querySelector('[data-mode-approve]').click();await wait(async()=> (await repo.get(owner,'plans','current'))?.revision===1,'mode approval');
  check((await repo.get(owner,'plans','current')).specialMode.name==='viaje','active mode not recorded');
  await wait(()=>root.querySelector('[data-mode-return]'),'return form');const returning=root.querySelector('[data-mode-return]');returning.elements.start.value='2026-11-23';returning.dispatchEvent(new Event('submit',{bubbles:true,cancelable:true}));
  await wait(()=>root.querySelector('[data-mode-approve]')&&root.textContent.includes('Vuelta revisable'),'return preview');check((await repo.get(owner,'plans','current')).revision===1,'return preview changed plan');root.querySelector('[data-mode-approve]').click();await wait(async()=> (await repo.get(owner,'plans','current')).revision===2,'return approval');check(!(await repo.get(owner,'plans','current')).specialMode,'mode remains active');const active=await service.planning.load();check(active.sessions.filter(s=>s.date>='2026-11-30'&&s.date<='2026-12-06').every(s=>s.status!=='scheduled'),'later mode sessions still scheduled');const live=await service.navigation.readSessions();check(live.filter(s=>s.status==='scheduled').every(s=>active.plan.sessionIds.includes(s.id)),'navigation exposes superseded session');
  const blob=await service.exportBackup();const preview=await service.previewRestore(blob);await service.confirmRestore(preview.token);check((await repo.list(owner,'bodyIssues')).length===2,'backup lost issues');check((await repo.list(owner,'wildcardOutcomes')).length===1,'backup lost outcome');
  return 'body: real UI / IndexedDB / alarm / outcome / mode preview and approval / backup';
 }finally{app?.destroy();service.close();root.remove();db.close();indexedDB.deleteDatabase(name);}
}

export async function contextualPlaybackScenario(){
 const name='body-video-'+crypto.randomUUID();let db=await openDatabase({name});let service=await createAppPersistence({db,legacyStorage:{getItem:k=>k==='xgym-prototype-v1'?JSON.stringify(legacyFixture()):null}});const owner=service.ownerId;const root=document.createElement('div');document.body.append(root);let app;
 const candidates=['gym','hotel'].map(place=>({id:place,sourceKey:`local:/exercises/${place}.mp4`,url:`/exercises/${place}.mp4`,contentHash:`synthetic-${place}`,metadata:{exerciseId:'shared',name:'Demo',pattern:'demo',primaryMuscles:['demo'],equipment:[],places:[place]}}));
 try{
  await service.save(service.initialState);const {videos}=await service.library.load(candidates);for(const video of videos)await service.library.reviewVideo(video.id,'validated',evidence(video,owner));
  const proposals=await service.planning.proposeSpecialModes({name:'viaje',start:'2026-11-16',end:'2026-11-22',place:'hotel',equipment:[],minutes:30,days:2});const p=proposals.find(x=>x.changes.some(c=>c.days?.some(d=>d.exercises.length)));check(p,'hotel proposal missing');await service.planning.approveProposal(owner,p.id,p.baseRevision);
  service.close();db=await openDatabase({name});service=await createAppPersistence({db,legacyStorage:{getItem:()=>null}});await service.library.load(candidates);
  app=mountApp(root,{persistence:service,now:()=>Date.parse('2026-11-16T12:00:00Z'),fetch:async()=>({ok:true,json:async()=>candidates})});await wait(()=>root.querySelector('[data-save-status]')?.dataset.saveStatus==='confirmed','saved startup');
  root.querySelector('.sidebar [data-view="session"]').click();await wait(()=>root.querySelector('[data-action="detail"]'),'exercise detail button');root.querySelector('[data-action="detail"]').click();
  check(root.querySelector('[data-session-video]')?.getAttribute('src')==='/exercises/hotel.mp4','session did not open reviewed hotel asset');
  root.querySelector('[data-action="close"]').click();const hotel=(await service.library.load(candidates)).videos.find(v=>v.sourceKey==='local:/exercises/hotel.mp4');await service.library.reviewVideo(hotel.id,'unavailable',{...evidence(hotel,owner),expectedRevision:hotel.reviewRevision});
  root.querySelector('[data-action="detail"]').click();check(!root.querySelector('[data-session-video]'),'session substituted another reviewed video after hotel became unavailable');check(root.textContent.includes('Vídeo pendiente'),'missing honest unavailable message');
  return 'contextual playback exact hotel asset / unavailable without substitution';
 }finally{app?.destroy();service.close();root.remove();db.close();indexedDB.deleteDatabase(name);}
}

export async function disjointModeScenario(){
 const name='body-disjoint-'+crypto.randomUUID(),db=await openDatabase({name});const service=await createAppPersistence({db,legacyStorage:{getItem:k=>k==='xgym-prototype-v1'?JSON.stringify(legacyFixture()):null}});
 try{await service.save(service.initialState);const {videos}=await service.library.load(entries);for(const video of videos)await service.library.reviewVideo(video.id,'validated',evidence(video,service.ownerId));
  const mode={name:'viaje',place:'gym',equipment:['rack'],minutes:30,days:3};const [first]=await service.planning.proposeSpecialModes({...mode,start:'2026-11-01',end:'2026-11-07'});await service.planning.approveProposal(service.ownerId,first.id,0);
  const current=service.planning.currentState().profile;const normal=await service.planning.proposeWeek({...current,place:'gym',equipment:['rack'],restrictions:[],days:3,minutes:30},'2026-11-23');await service.planning.approveProposal(service.ownerId,normal.id,1);
  const before=(await service.planning.load()).sessions.filter(s=>s.date>='2026-11-23'&&s.date<='2026-11-29'&&s.status==='scheduled');check(before.length>0,'no ordinary gap session');
  const [second]=await service.planning.proposeSpecialModes({...mode,start:'2026-12-01',end:'2026-12-12'});await service.planning.approveProposal(service.ownerId,second.id,2);const back=await service.planning.proposeModeReturn('2026-11-10');await service.planning.approveProposal(service.ownerId,back.id,3);
  const after=await service.planning.load();for(const s of before)check(after.sessions.some(x=>x.id===s.id&&x.status==='scheduled'),'ordinary gap session changed');return 'disjoint modes preserve unrelated approved gap sessions in real IndexedDB';
 }finally{service.close();db.close();indexedDB.deleteDatabase(name);}
}
