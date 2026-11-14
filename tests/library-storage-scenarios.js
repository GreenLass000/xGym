import {openDatabase,localOwner} from '../src/data/database.js';
import {createRepository} from '../src/data/repository.js';
import {createAppPersistence} from '../src/data/app-persistence.js';
import {canRecommend} from '../src/exercises/videos.js';
import {legacyFixture} from './fixtures/legacy.js';
const check=(ok,message)=>{if(!ok)throw new Error(message);};
const equal=(a,b,message)=>check(JSON.stringify(a)===JSON.stringify(b),`${message}: ${JSON.stringify(a)} != ${JSON.stringify(b)}`);
const rejects=async(fn,pattern)=>{try{await fn();}catch(error){check(pattern.test(error.message),'wrong rejection: '+error.message);return;}throw new Error('Expected rejection');};
export async function libraryStorageScenarios(){
 const name='library-'+crypto.randomUUID();let db=await openDatabase({name});
 const legacyStorage={getItem:key=>key==='xgym-prototype-v1'?JSON.stringify(legacyFixture()):null};
 let service=await createAppPersistence({db,legacyStorage});const owner=service.ownerId;
 const entries=[{id:'synthetic',sourceKey:'local:/exercises/synthetic.mp4',filename:'synthetic.mp4',url:'/exercises/synthetic.mp4',contentHash:'synthetic-only',metadata:{exerciseId:'squat',name:'Fixture sintético'}}];
 try{
  check(service.library,'task5 library service must be injected into async persistence');
  await service.save(service.initialState);
  const repository=createRepository(db);
  const previousSets=await repository.list(owner,'workoutSets');const previousSessions=await repository.list(owner,'workoutSessions');
  const loaded=await service.library.load(entries),video=loaded.videos[0];
  check(!canRecommend(loaded.exercises[0],loaded.videos),'synthetic candidate is initially pending');
  await service.library.reviewVideo(video.id,'validated',{video,expectedRevision:0,reviewerId:owner,reviewedAt:'2026-11-14T10:00:00.000Z',authorizedUrl:video.url,rightsConfirmed:true,playbackConfirmed:true,notes:'Synthetic test attestation only; no real media reviewed'});
  const favorite=await service.library.saveCollection(owner,{id:'favorites',revision:0,name:'Favoritos',exerciseIds:['squat']});
  await service.library.saveCollection(owner,{id:'legs',revision:0,name:'Piernas',exerciseIds:['squat']});
  await service.library.saveMapping(owner,{sourceKey:entries[0].sourceKey,exerciseId:'squat',legacyIds:['legacy-squat'],revision:0,evidence:{notes:'Synthetic mapping',reviewerId:owner,reviewedAt:'2026-11-14T10:00:00.000Z'}});
  await rejects(()=>service.library.saveCollection('foreign',{...favorite,exerciseIds:[]}),/owner/i);
  await rejects(()=>repository.save('foreign','exerciseCollections',{...favorite,ownerId:'foreign'},{operationId:'wrong-owner',expectedRevision:1}),/owner/i);
  await rejects(()=>service.library.saveCollection(owner,{...favorite,revision:0}),/revision/i);
  const preference=structuredClone(service.initialState);preference.profile.name='Library baseline preserved';
  await service.save(preference);
  equal(await repository.list(owner,'workoutSets'),previousSets,'library and preferences preserve all canonical sets');
  equal(await repository.list(owner,'workoutSessions'),previousSessions,'library and preferences preserve historical/session snapshots');
  const backup=await service.exportBackup();
  const parsed=JSON.parse(await backup.text());for(const collection of ['exerciseReviews','exerciseCollections','exerciseMappings'])check(parsed.entities.some(row=>row.collection===collection),'backup includes '+collection);
  await service.library.saveCollection(owner,{...favorite,exerciseIds:[]});
  const preview=await service.previewRestore(backup);await service.confirmRestore(preview.token);
  equal((await service.library.load(entries)).collections.find(c=>c.id==='favorites').exerciseIds,['squat'],'explicit restore recovers favorites');
  check((await service.exportPrevious()).size>0,'previous copy retained');
  service.close();db=await openDatabase({name});equal(await localOwner(db),owner,'library local owner persists');
  service=await createAppPersistence({db,legacyStorage});const reopened=await service.library.load(entries);
  check(canRecommend(reopened.exercises[0],reopened.videos),'manual review persists after reopen');
  equal(reopened.collections.map(c=>c.name).sort(),['Favoritos','Piernas'],'collections persist after reopen');
  equal(service.library.resolveExerciseId('legacy-squat'),'squat','explicit alias persists after reopen');
  const changed=await service.library.load([{...entries[0],contentHash:'replaced'}]);check(!canRecommend(changed.exercises[0],changed.videos),'changed local bytes invalidate old review');
  const other=await createAppPersistence({db,legacyStorage});await other.library.load(entries);await other.library.saveCollection(owner,{id:'other',revision:0,name:'Other tab',exerciseIds:[]});
  const stale=structuredClone(service.initialState);stale.profile.name='stale preference';await rejects(()=>service.save(stale),/revision/i);
  return 'task5 real IndexedDB / manual review / private favorites and collections / mappings / owner and stale revision / app baseline / untouched canonical snapshots / backup restore / reopen / changed media';
 }finally{service.close();db.close();indexedDB.deleteDatabase(name);}
}
