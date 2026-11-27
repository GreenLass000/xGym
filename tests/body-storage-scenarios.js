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
  root.querySelector('[data-action="home"]').click();root.querySelector('[data-kind="special"]').click();form=root.querySelector('[data-mode-form]');form.elements.start.value='2026-11-16';form.elements.end.value='2026-11-22';form.elements.place.value='gym';form.elements.equipment.value='rack';form.elements.days.value='2';form.dispatchEvent(new Event('submit',{bubbles:true,cancelable:true}));
  await wait(()=>root.querySelector('[data-mode-approve]')||root.querySelector('[data-body-status]')?.textContent.includes('No se pudo completar'),'mode preview');check(root.querySelector('[data-mode-approve]'),root.querySelector('[data-body-status]')?.textContent);check(JSON.stringify(await repo.list(owner,'workoutSessions'))===before,'preview changed plan');check(root.querySelector('[data-mode-cancel]'),'missing preserve plan action');root.querySelector('[data-mode-cancel]').click();await wait(()=>!root.querySelector('[data-mode-approve]'),'cancel proposal');check(!(await repo.get(owner,'plans','current')),'cancel changed plan');form=root.querySelector('[data-mode-form]');form.elements.start.value='2026-11-16';form.elements.end.value='2026-11-22';form.elements.place.value='gym';form.elements.equipment.value='rack';form.elements.days.value='2';form.dispatchEvent(new Event('submit',{bubbles:true,cancelable:true}));await wait(()=>root.querySelector('[data-mode-approve]'),'second mode preview');root.querySelector('[data-mode-approve]').click();await wait(async()=> (await repo.get(owner,'plans','current'))?.revision===1,'mode approval');
  check((await repo.get(owner,'plans','current')).specialMode.name==='viaje','active mode not recorded');
  await wait(()=>root.querySelector('[data-mode-return]'),'return form');const returning=root.querySelector('[data-mode-return]');returning.elements.start.value='2026-11-23';returning.dispatchEvent(new Event('submit',{bubbles:true,cancelable:true}));
  await wait(()=>root.querySelector('[data-mode-approve]')&&root.textContent.includes('Vuelta revisable'),'return preview');check((await repo.get(owner,'plans','current')).revision===1,'return preview changed plan');root.querySelector('[data-mode-approve]').click();await wait(async()=> (await repo.get(owner,'plans','current')).revision===2,'return approval');check(!(await repo.get(owner,'plans','current')).specialMode,'mode remains active');
  const blob=await service.exportBackup();const preview=await service.previewRestore(blob);await service.confirmRestore(preview.token);check((await repo.list(owner,'bodyIssues')).length===2,'backup lost issues');check((await repo.list(owner,'wildcardOutcomes')).length===1,'backup lost outcome');
  return 'body: real UI / IndexedDB / alarm / outcome / mode preview and approval / backup';
 }finally{app?.destroy();service.close();root.remove();db.close();indexedDB.deleteDatabase(name);}
}
