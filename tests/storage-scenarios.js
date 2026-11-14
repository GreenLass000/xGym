import {navigationStorageScenarios} from './navigation-storage-scenarios.js';
import {workoutStorageScenarios} from './workout-storage-scenarios.js';
import {planningStorageScenarios} from './planning-storage-scenarios.js';
import {libraryStorageScenarios} from './library-storage-scenarios.js';
import {mountApp} from '../src/app.js';
import {malformedRestores} from './fixtures/canonical.js';
import {openDatabase,localOwner} from '../src/data/database.js';
import {createRepository} from '../src/data/repository.js';
import {createBackupService} from '../src/data/backup.js';
import {migrateV1} from '../src/data/migration.js';
import {createAppPersistence} from '../src/data/app-persistence.js';
import {legacyFixture} from './fixtures/legacy.js';
const check=(ok,message)=>{if(!ok)throw new Error(message);};
const equal=(a,b,message)=>check(JSON.stringify(a)===JSON.stringify(b),`${message}: ${JSON.stringify(a)} != ${JSON.stringify(b)}`);
const rejects=async(fn,pattern)=>{try{await fn();}catch(e){check(pattern.test(`${e.name} ${e.message}`),`wrong rejection: ${e}`);return;}throw new Error('Expected rejection');};
const record=(owner,id='s')=>({schemaVersion:1,ownerId:owner,id,revision:0,updatedAt:'2026-11-13T00:00:00.000Z',origin:'local',date:'2026-11-13',place:'gym',status:'scheduled',planRevision:0,setIds:[]});

export async function storageScenarios() {
 const navigationPassed=await navigationStorageScenarios();
 const workoutPassed=await workoutStorageScenarios();
 const planningPassed=await planningStorageScenarios();
 const libraryPassed=await libraryStorageScenarios();
 const name=`storage-test-${crypto.randomUUID()}`;let db=await openDatabase({name});
 const owner=await localOwner(db);const repo=createRepository(db);const passed=[];
 try {
  const first=await repo.save(owner,'workoutSessions',record(owner),{operationId:'one',expectedRevision:0});
  equal((await repo.list(owner,'workoutSessions')).length,1,'write committed before return');
  equal(first.revision,1,'first committed revision');
  const retry=await repo.save(owner,'workoutSessions',record(owner),{operationId:'one',expectedRevision:0});
  equal(retry,first,'idempotent result');equal((await repo.list(owner,'changeEvents')).length,1,'one event');
  await rejects(()=>repo.save(owner,'workoutSessions',{...record(owner),place:'home'},{operationId:'one',expectedRevision:0}),/operation/i);
  await rejects(()=>repo.save(owner,'workoutSessions',record('foreign'),{operationId:'foreign',expectedRevision:1}),/owner/i);
  await rejects(()=>repo.save(owner,'workoutSessions',record(owner),{operationId:'stale',expectedRevision:0}),/revision/i);
  equal(await repo.get('foreign','workoutSessions','s'),null,'owner isolation');
  equal((await repo.list(owner,'syncOperations')).length,0,'no implicit cloud queue');passed.push('atomic save / idempotency / owner / revision / local policy');

  // Abort a real browser transaction after entity.put has been enqueued.
  const nativeTransaction=db.transaction.bind(db);
  db.transaction=(...args)=>{
   const tx=nativeTransaction(...args);
   if(args[1]==='readwrite'){
    const objectStore=tx.objectStore.bind(tx);tx.objectStore=name=>{
     const store=objectStore(name);
     if(name==='events')store.put=()=>{tx.abort();throw new DOMException('Injected quota exhaustion','QuotaExceededError');};
     return store;
    };
   }
   return tx;
  };
  await rejects(()=>repo.save(owner,'workoutSessions',record(owner,'rollback'),{operationId:'quota',expectedRevision:0}),/Quota|Abort/);
  db.transaction=nativeTransaction;
  equal(await repo.get(owner,'workoutSessions','rollback'),null,'aborted entity rolled back');
  equal((await repo.list(owner,'changeEvents')).length,1,'aborted event rolled back');passed.push('mid-transaction quota injection rollback (real IndexedDB)');

  const raw=JSON.stringify(legacyFixture(),null,2)+'\n';const recoveryRaw='{bad recovery';
  const migration=migrateV1(raw,recoveryRaw,owner);
  await repo.importMigration(owner,migration);
  await repo.importMigration(owner,migration);
  equal((await repo.list(owner,'workoutSessions')).length,8,'deduplicated repeat migration');
  const capture=await repo.metadata(owner,'migration-v1');equal(capture.sources[0].raw,raw,'primary exact bytes');equal(capture.sources[1].raw,recoveryRaw,'recovery exact bytes');
  passed.push('migration deduplication / raw preservation');

  const backup=createBackupService(repo);const blob=await backup.exportBackup(owner);
  const preview=await backup.restoreBackup(owner,blob);
  equal((await repo.list(owner,'workoutSessions')).length,8,'preview does not write');
  await rejects(()=>backup.restoreBackup('foreign',blob),/owner/i);
  await rejects(()=>backup.confirmRestore(owner,preview.token,{approved:false}),/approval/i);
  await repo.remove(owner,'workoutSessions','s',{operationId:'remove',expectedRevision:1});
  equal(await repo.get(owner,'workoutSessions','s'),null,'tombstone hidden');
  check((await repo.list(owner,'workoutSessions',{includeDeleted:true})).some(r=>r.id==='s'&&r.deletedAt),'tombstone retained');
  await rejects(()=>backup.confirmRestore(owner,preview.token,{approved:true}),/changed|revision/i);
  const fresh=await backup.restoreBackup(owner,blob);await backup.confirmRestore(owner,fresh.token,{approved:true});
  check(await repo.get(owner,'workoutSessions','s'),'restore applied');
  check((await repo.snapshots(owner)).length===1,'pre-restore snapshot retained');
  passed.push('backup validation / explicit preview approval / stale preview / tombstones / retained pre-restore copy');
  db.close();db=await openDatabase({name});
  equal(await localOwner(db),owner,'owner persists');check(await createRepository(db).get(owner,'workoutSessions','s'),'records persist reopen');
  passed.push('database reopen');
  const uiName=`ui-${crypto.randomUUID()}`;const uiDb=await openDatabase({name:uiName});
  const original=JSON.stringify(legacyFixture());const originals=new Map([['xgym-prototype-v1',original],['xgym-prototype-v1-recovery',' {broken recovery']]);
  const legacyStorage={getItem:key=>originals.get(key)??null,setItem:()=>{throw new Error('Never write originals');}};
  const nativeUi=uiDb.transaction.bind(uiDb);
  uiDb.transaction=(...args)=>{
   const tx=nativeUi(...args);const get=tx.objectStore.bind(tx);
   if(args[1]==='readwrite')tx.objectStore=name=>{const store=get(name);if(name==='events')store.put=()=>{tx.abort();throw new DOMException('Quota','QuotaExceededError');};return store;};return tx;
  };
  const failed=await createAppPersistence({db:uiDb,legacyStorage});
  check(failed.initialError,'migration quota must surface');
  const uiOwner=failed.ownerId;const uiRepo=createRepository(uiDb);
  uiDb.transaction=nativeUi;
  equal(await uiRepo.metadata(uiOwner,'migration-v1'),null,'aborted migration has no completion marker');
  equal((await uiRepo.list(uiOwner,'workoutSessions')).length,0,'aborted migration has no entities');
  equal(failed.originals.map(x=>x.raw),[original,' {broken recovery'],'failed migration export retains both strings');
  const service=await createAppPersistence({db:uiDb,legacyStorage});
  const state=service.initialState;await service.save(state);
  const baseline=await service.load();const setId=baseline.week[0].exercises[0].sets[0]._setId;
  const canonical=await uiRepo.get(uiOwner,'workoutSets',setId);
  await uiRepo.save(uiOwner,'workoutSets',{...canonical,actual:{reps:12,kg:65}},{operationId:'direct-series-change',expectedRevision:canonical.revision});
  baseline.week[2].exercises[0].sets[0].kg=30;
  await rejects(()=>service.save(baseline),/revision/i);
  equal((await uiRepo.get(uiOwner,'workoutSets',setId)).actual.kg,65,'stale UI never overwrites external series');
  const freshService=await createAppPersistence({db:uiDb,legacyStorage});
  equal(freshService.initialState.week[0].exercises[0].sets[0].kg,65,'rehydration uses canonical actual');
  await freshService.save(freshService.initialState);
  equal((await uiRepo.get(uiOwner,'workoutSets',setId)).actual.kg,65,'saving after hydration preserves direct update');
  equal([...originals.values()],[original,' {broken recovery'],'legacy keys untouched');
  const changedSet=await uiRepo.get(uiOwner,'workoutSets',setId);
  await uiRepo.save(uiOwner,'workoutSets',{...changedSet,planned:{reps:12,kg:25},actual:{reps:null,kg:65}},{operationId:'partial-measurement',expectedRevision:changedSet.revision});
  const changedSession=await uiRepo.get(uiOwner,'workoutSessions',changedSet.sessionId);
  await uiRepo.save(uiOwner,'workoutSessions',{...changedSession,planRevision:4,place:'home'},{operationId:'session-metadata',expectedRevision:changedSession.revision});
  const metadataService=await createAppPersistence({db:uiDb,legacyStorage});
  metadataService.initialState.profile.name='Preference change only';
  await metadataService.save(metadataService.initialState);
  const preserved=await uiRepo.get(uiOwner,'workoutSets',setId);
  equal(preserved.actual.reps,null,'unreported reps are never invented by projection');
  equal(preserved.planned.kg,25,'canonical planned weight survives UI save');
  equal((await uiRepo.get(uiOwner,'workoutSessions',changedSet.sessionId)).planRevision,4,'plan revision survives UI save');
  equal((await uiRepo.get(uiOwner,'workoutSessions',changedSet.sessionId)).place,'home','profile does not rewrite historical place');
  // I1: a render/mount and a preference edit never prescribe reps per series.
  const prescriptionIds=(await uiRepo.get(uiOwner,'workoutSessions',changedSet.sessionId)).setIds.slice(0,3);
  for(const [i,id] of prescriptionIds.entries()){
   const set=await uiRepo.get(uiOwner,'workoutSets',id);
   await uiRepo.save(uiOwner,'workoutSets',{...set,planned:{...set.planned,reps:[null,5,13][i]}},{operationId:`prescription-${i}`,expectedRevision:set.revision});
  }
  const prescriptionService=await createAppPersistence({db:uiDb,legacyStorage});
  const mount=document.createElement('div');document.body.append(mount);
  const app=mountApp(mount,{persistence:prescriptionService});
  for(let i=0;i<100&&mount.querySelector('[data-save-status]')?.dataset.saveStatus==='pending';i++)await new Promise(r=>setTimeout(r,10));
  equal(mount.querySelector('[data-save-status]').dataset.saveStatus,'confirmed','initial mount commits');
  equal(await Promise.all(prescriptionIds.map(async id=>(await uiRepo.get(uiOwner,'workoutSets',id)).planned.reps)),[null,5,13],'mount must preserve per-set prescribed reps');
  mount.querySelector('[data-view="profile"]').click();mount.querySelector('[name="name"]').value='Preferences only';
  mount.querySelector('#profile-form').dispatchEvent(new Event('submit',{bubbles:true,cancelable:true}));
  for(let i=0;i<100&&mount.querySelector('[data-save-status]')?.dataset.saveStatus==='pending';i++)await new Promise(r=>setTimeout(r,10));
  equal(await Promise.all(prescriptionIds.map(async id=>(await uiRepo.get(uiOwner,'workoutSets',id)).planned.reps)),[null,5,13],'preferences must preserve per-set prescribed reps');
  app.destroy();mount.remove();
  const reloaded=await createAppPersistence({db:uiDb,legacyStorage});await reloaded.save(reloaded.initialState);
  equal(await Promise.all(prescriptionIds.map(async id=>(await uiRepo.get(uiOwner,'workoutSets',id)).planned.reps)),[null,5,13],'reload and initial save preserve per-set prescribed reps');
  passed.push('I1 null and mixed prescribed reps survive mount / preferences / reload');
  // I2: both public preview and the repository confirmation boundary reject
  // unmountable state before changing entities, meta, events or snapshots.
  const beforeInvalid=await uiRepo.capture(uiOwner);const beforeCopies=await uiRepo.snapshots(uiOwner);
  const recoveryService=createBackupService(uiRepo);
  for(const invalid of malformedRestores(uiOwner)){
   await rejects(()=>recoveryService.restoreBackup(uiOwner,JSON.stringify(invalid)),/profile|locales|migration|projection/i);
   await rejects(()=>uiRepo.restore(uiOwner,invalid,beforeInvalid.storeVersion),/profile|locales|migration|projection/i);
   equal(await uiRepo.capture(uiOwner),beforeInvalid,'invalid restore leaves all live stores intact');
   equal(await uiRepo.snapshots(uiOwner),beforeCopies,'invalid restore never commits a prior-copy transaction');
  }
  const validBackup=await recoveryService.exportBackup(uiOwner);const validPreview=await recoveryService.restoreBackup(uiOwner,validBackup);
  await recoveryService.confirmRestore(uiOwner,validPreview.token,{approved:true});
  const reopened=await createAppPersistence({db:uiDb,legacyStorage});check(reopened.initialState?.profile.name==='Preferences only','bootstrap still mounts after valid restore');
  check((await recoveryService.exportPrevious(uiOwner)).size>0,'previous copy remains accessible');
  passed.push('I2 invalid profile / internal migration rejected before preview and commit; unchanged stores / valid restore / bootstrap / previous-copy recovery');
  metadataService.close();indexedDB.deleteDatabase(uiName);
  passed.push('migration quota rollback / retry / exact originals / canonical hydration / stale writer rejection');
  passed.push(navigationPassed,workoutPassed,libraryPassed,planningPassed);
  return {passed,owner};
 } finally {db.close();indexedDB.deleteDatabase(name);}
}
