import {test} from 'node:test';
import assert from 'node:assert/strict';
import {normalizeLibrary,resolveExerciseId} from '../src/exercises/catalogue.js';
import {canRecommend,reviewVideo,validatedAlternative} from '../src/exercises/videos.js';
import {validateRecord} from '../src/domain/model.js';
import {validateBackup} from '../src/data/backup.js';

const entry=(url='/exercises/a.mp4',metadata={exerciseId:'squat',name:'Sentadilla'})=>({id:'a',sourceKey:'local:'+url,filename:'a.mp4',url,metadata});
const evidence=video=>({video,reviewerId:'local:test',reviewedAt:'2026-11-14T10:00:00.000Z',notes:'Fixture sintético: autorización y reproducción revisadas solo en prueba.',authorizedUrl:video.url,rightsConfirmed:true,playbackConfirmed:true});

test('canonical identities distinguish homonyms and extensions and retain explicit source mappings on moves',()=>{
 const a=entry('/exercises/a.mp4',{name:'Press'}),b=entry('/exercises/a.webm',{name:'Press'}),c=entry('/exercises/nested/a.mp4',{name:'Press'});
 const pending=normalizeLibrary([a,b,c],[]);
 assert.equal(pending.length,3);assert.equal(new Set(pending.map(x=>x.id)).size,3);
 assert.ok(pending.every(x=>!x.canonical));
 const mappings=[{sourceKey:a.sourceKey,exerciseId:'press-A',legacyIds:['old-press']},{sourceKey:'local:/exercises/moved.mp4',exerciseId:'press-A',legacyIds:[]}];
 const known=normalizeLibrary([a,{...a,sourceKey:mappings[1].sourceKey,url:'/exercises/moved.mp4'}],mappings);
 assert.equal(known.length,1);assert.equal(known[0].id,'press-A');assert.equal(known[0].videos.length,2);
 assert.equal(resolveExerciseId('old-press',known,mappings),'press-A');
 assert.equal(resolveExerciseId('Press',known,mappings),null);
 assert.throws(()=>normalizeLibrary([a],[...mappings,{sourceKey:a.sourceKey,exerciseId:'other'}]),/conflict/i);
});

test('full original cards and arbitrary tags survive normalization, unreviewed JSON never validates',()=>{
 const metadata={exerciseId:'squat',name:'Sentadilla',muscles:{primary:['cuádriceps'],secondary:['glúteos']},pattern:'squat',equipment:['rack'],difficulty:'intermedia',execution:['Control'],errors:['Rebote'],precautions:['Sin dolor'],variants:['frontal'],progressions:['pausa'],regressions:['caja'],tags:{custom:['fuerza']},reviewStatus:'validated',rightsStatus:'authorized'};
 const [exercise]=normalizeLibrary([entry(undefined,metadata)],[]);
 assert.deepEqual(exercise.sources[0].metadata,metadata);
 assert.deepEqual(exercise.primaryMuscles,['cuádriceps']);assert.deepEqual(exercise.secondaryMuscles,['glúteos']);
 for(const key of ['execution','errors','precautions','variants','progressions','regressions'])assert.equal(exercise[key].length,1);
 assert.ok(exercise.tags.includes('fuerza'));assert.equal(exercise.videos[0].reviewStatus,'pending');
 assert.equal(canRecommend(exercise,exercise.videos),false);
 assert.deepEqual(normalizeLibrary([],[]),[]);
});

test('manual review needs exact asset, rights and playback evidence; retired or unsafe media cannot be recommended',()=>{
 const [exercise]=normalizeLibrary([entry()],[]),video=exercise.videos[0];
 assert.throws(()=>reviewVideo(video.id,'validated',{...evidence(video),playbackConfirmed:false}),/playback/i);
 assert.throws(()=>reviewVideo(video.id,'validated',{...evidence(video),rightsConfirmed:false}),/rights/i);
 assert.throws(()=>reviewVideo(video.id,'validated',{...evidence(video),authorizedUrl:'https://evil.example/a.mp4'}),/url/i);
 for(const url of ['javascript:alert(1)','data:video/mp4,a','http://example.org/a.mp4','//example.org/a.mp4','/exercises/../private.mp4','/exercises/%2e%2e/private.mp4']){
  const unsafe={...video,url};assert.throws(()=>reviewVideo(video.id,'validated',evidence(unsafe)),/url/i);
 }
 const validated=reviewVideo(video.id,'validated',evidence(video));
 assert.equal(validated.reviewedAt,'2026-11-14T10:00:00.000Z');assert.equal(canRecommend(exercise,[validated]),true);
 assert.equal(canRecommend({...exercise,canonical:false},[validated]),false);
 assert.equal(canRecommend(exercise,[{...validated,url:'/exercises/changed.mp4'}]),false);
 const retired=reviewVideo(video.id,'unavailable',evidence(video));
 assert.equal(canRecommend(exercise,[retired]),false);assert.equal(validatedAlternative(video.id,exercise.id,[retired,validated]),null);
 const alt={...video,id:'alternative',url:'/exercises/alternative.webm'};
 const reviewedAlt=reviewVideo(alt.id,'validated',evidence(alt));
 assert.equal(validatedAlternative(video.id,exercise.id,[retired,reviewedAlt]).id,'alternative');
 assert.equal(reviewVideo(video.id,'rejected',evidence(video)).reviewStatus,'rejected');
});

test('private library records require owner revisions and complete evidence and survive backup validation',()=>{
 const [exercise]=normalizeLibrary([entry()],[]),video=exercise.videos[0];
 const reviewed=reviewVideo(video.id,'validated',evidence(video));
 const envelope={schemaVersion:1,ownerId:'local:test',id:'review',revision:0,updatedAt:'2026-11-14T10:00:00.000Z',origin:'manual'};
 const records=[['exerciseReviews',{...envelope,id:reviewed.id,video:reviewed}],['exerciseCollections',{...envelope,id:'favorites',name:'Favoritos',exerciseIds:['squat']}],['exerciseMappings',{...envelope,id:'mapping',sourceKey:video.sourceKey,exerciseId:'squat',legacyIds:['old'],evidence:{notes:'Correspondencia revisada',reviewerId:'local:test',reviewedAt:envelope.updatedAt}}]];
 for(const [collection,value]of records){assert.deepEqual(validateRecord(collection,value),value);assert.throws(()=>validateRecord(collection,{...value,ownerId:''}),TypeError);}
 assert.throws(()=>validateRecord('exerciseReviews',{...records[0][1],video:{...reviewed,evidence:{}}}),TypeError);
 const snapshot={version:1,ownerId:'local:test',storeVersion:0,entities:records.map(([collection,value])=>({ownerId:value.ownerId,collection,id:value.id,value})),events:[],queue:[],meta:[]};
 assert.deepEqual(validateBackup('local:test',snapshot),snapshot);
});

import {createLibraryService} from '../src/exercises/collections.js';
const owner='local:test';
// In-memory repository adapter for pure service tests. Native transactions are
// exercised by tests/storage-scenarios.js in Chromium, never claimed here.
function memoryRepository(){
 const rows=new Map();return {
  async list(who,collection){return [...rows.values()].filter(r=>r.ownerId===who&&r.collection===collection).map(r=>structuredClone(r.value));},
  async save(who,collection,record,{expectedRevision}){
   assert.equal(who,owner);const key=collection+'/'+record.id,old=rows.get(key)?.value;
   if((old?.revision??0)!==expectedRevision)throw new Error('Revision conflict');
   const saved=validateRecord(collection,{...record,revision:expectedRevision+1});rows.set(key,{ownerId:who,collection,value:saved});return structuredClone(saved);
  },
 };
}
test('library service persists private reviews and collections, rejects stale decisions and never carries review to changed assets',async()=>{
 const repo=memoryRepository();
 const service=createLibraryService({repository:repo,ownerId:owner,now:()=> '2026-11-14T10:00:00.000Z'});
 let loaded=await service.load([entry()]);const video=loaded.exercises[0].videos[0];
 assert.equal(video.reviewRevision,0);
 const decision={...evidence(video),expectedRevision:0};
 await service.reviewVideo(video.id,'validated',decision);
 assert.equal(canRecommend((await service.load([entry()])).exercises[0],(await service.load([entry()])).videos),true);
 await assert.rejects(()=>service.reviewVideo(video.id,'rejected',decision),/revision/i);
 const collection=await service.saveCollection(owner,{id:'favorites',revision:0,name:'Favoritos',exerciseIds:['squat']});
 assert.equal(collection.revision,1);assert.deepEqual((await service.load([entry()])).collections[0].exerciseIds,['squat']);
 await assert.rejects(()=>service.saveCollection('foreign',{...collection,exerciseIds:[]}),/owner/i);
 await assert.rejects(()=>service.saveCollection(owner,{...collection,revision:0}),/revision/i);
 const changed=await service.load([{...entry(),contentHash:'different-bytes'}]);
 assert.equal(changed.videos[0].reviewStatus,'pending');assert.equal(changed.videos[0].reviewRevision,1);
 await service.reviewVideo(changed.videos[0].id,'unavailable',{...evidence(changed.videos[0]),expectedRevision:1});
 assert.equal((await service.load([{...entry(),contentHash:'different-bytes'}])).videos[0].reviewStatus,'unavailable');
 assert.deepEqual(await repo.list('foreign','exerciseReviews'),[]);
});

test('manual mappings persist absent sources and legacy aliases without rewriting supplied historical data',async()=>{
 const service=createLibraryService({repository:memoryRepository(),ownerId:owner,now:()=> '2026-11-14T10:00:00.000Z'});
 const original=entry(undefined,{name:'Homónimo'});const historical={exerciseId:'old-id',name:'Instantánea antigua'};
 await service.load([original]);
 const mapping=await service.saveMapping(owner,{sourceKey:original.sourceKey,exerciseId:'explicit',legacyIds:['old-id'],revision:0,evidence:{notes:'Correspondencia comprobada',reviewerId:owner,reviewedAt:'2026-11-14T10:00:00.000Z'}});
 assert.equal(mapping.revision,1);
 assert.equal((await service.load([original])).exercises[0].id,'explicit');
 const loaded=await service.load([]);assert.equal(loaded.mappings.length,1);
 assert.deepEqual(historical,{exerciseId:'old-id',name:'Instantánea antigua'});
 await assert.rejects(()=>service.saveMapping(owner,{...mapping,exerciseId:'replacement',revision:0}),/revision/i);
});

test('reviewed video contracts reject incomplete media and mismatched private identity; old evidence cannot authorize a replacement catalogue asset',()=>{
 const [exercise]=normalizeLibrary([entry()],[]),video=exercise.videos[0],reviewed=reviewVideo(video.id,'validated',evidence(video));
 assert.throws(()=>reviewVideo(video.id,'validated',evidence({...video,source:undefined})),/source/i);
 assert.throws(()=>reviewVideo(video.id,'validated',evidence({...video,language:42})),/language/i);
 const replaced={...exercise,videos:[{...video,contentHash:'new-bytes'}]};assert.equal(canRecommend(replaced,[reviewed]),false);
 const privateReview={schemaVersion:1,ownerId:'local:test',id:'wrong',revision:0,updatedAt:'2026-11-14T10:00:00.000Z',origin:'manual',video:reviewed};
 assert.throws(()=>validateRecord('exerciseReviews',privateReview),/identity/i);
});

test('private services reject a foreign envelope even when the explicit caller owner is local',async()=>{
 const service=createLibraryService({repository:memoryRepository(),ownerId:owner});
 await service.load([]);
 await assert.rejects(()=>service.saveCollection(owner,{ownerId:'foreign',id:'x',revision:0,name:'No',exerciseIds:[]}),/owner/i);
 await assert.rejects(()=>service.saveMapping(owner,{ownerId:'foreign',sourceKey:'x',exerciseId:'a',legacyIds:[],revision:0,evidence:{notes:'x',reviewerId:owner,reviewedAt:'2026-11-14T10:00:00.000Z'}}),/owner/i);
});

test('discarded catalogue refresh does not replace the shared library snapshot',async()=>{
 const service=createLibraryService({repository:memoryRepository(),ownerId:'local:test'});await service.load([entry('/exercises/a.mp4',{exerciseId:'a',name:'A'})]);
 await service.load([entry('/exercises/b.mp4',{exerciseId:'b',name:'B'})],{commitIf:()=>false});
 const retained=await service.load();assert.equal(retained.exercises[0].id,'a');
});

test('a cancelled detail lookup cannot suppress a concurrent catalogue withdrawal or keep a movement recommendable',async()=>{
 const {proposeWeek}=await import('../src/planning/planner.js');const base=memoryRepository();let gate=false;const waiters=[];
 const repo={...base,list:async(...args)=>{if(gate)await new Promise(resolve=>waiters.push(resolve));return base.list(...args);}};const service=createLibraryService({repository:repo,ownerId:owner});const input=entry();const initial=await service.load([input]);const video=initial.videos[0];await service.reviewVideo(video.id,'validated',{...evidence(video),expectedRevision:0});assert.equal(service.recommendable().length,1);
 gate=true;const withdrawal=service.load([]);const cancelled=service.inspect([input]);assert.equal(waiters.length,6);waiters.splice(0,3).forEach(resolve=>resolve());await withdrawal;waiters.splice(0).forEach(resolve=>resolve());await cancelled;
 assert.deepEqual(service.recommendable(),[]);const draft=proposeWeek({days:1,minutes:30,place:'home',equipment:[],restrictions:[]},service.recommendable(),[],'2026-11-16');assert.deepEqual(draft.changes,[]);
});

test('candidate eligibility rejects withdrawn media and requires video for the requested place',async()=>{
 const {eligibleExercises}=await import('../src/planning/candidates.js');
 const metadata={exerciseId:'squat',name:'Sentadilla',equipment:['bodyweight'],places:['gym']};
 const [raw]=normalizeLibrary([entry(undefined,metadata)],[]),video=raw.videos[0];
 const reviewed=reviewVideo(video.id,'validated',evidence(video));
 const exercise={...raw,videos:[reviewed]};
 const profile={place:'gym',equipment:[],restrictions:[],minutes:30};
 assert.deepEqual(eligibleExercises([exercise],profile,{}).eligible.map(e=>e.id),['squat']);
 assert.deepEqual(eligibleExercises([exercise],profile,{place:'home'}).excluded,[{id:'squat',reasons:['PLACE']}]);
 const retired={...exercise,videos:[reviewVideo(video.id,'unavailable',evidence(video))]};
 assert.deepEqual(eligibleExercises([retired],{...profile,preferredExerciseIds:['squat']},{}).excluded,[{id:'squat',reasons:['VIDEO_UNAVAILABLE']}]);
});

test('offline candidate uses only a known locally available contextual video',async()=>{
 const {eligibleExercises}=await import('../src/planning/candidates.js');
 const [raw]=normalizeLibrary([entry(undefined,{exerciseId:'squat',name:'Sentadilla',equipment:['bodyweight'],places:['gym']})],[]),video=raw.videos[0];
 const exercise={...raw,videos:[reviewVideo(video.id,'validated',evidence(video))]};
 const profile={place:'gym',equipment:[],minutes:30};
 assert.equal(eligibleExercises([exercise],profile,{offline:true,offlineVideoIds:[video.id]}).eligible.length,1);
 assert.deepEqual(eligibleExercises([exercise],profile,{offline:true,offlineVideoIds:[]}).excluded,[{id:'squat',reasons:['VIDEO_UNAVAILABLE']}]);
 assert.equal(eligibleExercises([exercise],profile,{}).eligible.length,1);
});

test('candidate metadata follows the validated contextual source regardless of catalogue order',async()=>{
 const {eligibleExercises}=await import('../src/planning/candidates.js');
 const gym=entry('/exercises/gym.mp4',{exerciseId:'squat',name:'Gym squat',equipment:['rack'],places:['gym'],pattern:'gym-squat',primaryMuscles:['gym-leg']});
 const home=entry('/exercises/home.mp4',{exerciseId:'squat',name:'Home squat',equipment:['bodyweight'],places:['home'],pattern:'home-squat',primaryMuscles:['home-leg']});
 for(const entries of [[gym,home],[home,gym]]){
  const [raw]=normalizeLibrary(entries,[]);
  const exercise={...raw,videos:raw.videos.map(v=>reviewVideo(v.id,'validated',evidence(v)))};
  const result=eligibleExercises([exercise],{place:'home',equipment:[],minutes:30},{});
  assert.deepEqual(result.excluded,[]);
  assert.equal(result.eligible[0].videos[0].url,'/exercises/home.mp4');
  assert.deepEqual(result.eligible[0].equipment,['bodyweight']);
  assert.equal(result.eligible[0].pattern,'home-squat');
  assert.deepEqual(result.eligible[0].primaryMuscles,['home-leg']);
 }
});

test('offline availability checks the cache for the contextual video, not another place',async()=>{
 const {eligibleExercises}=await import('../src/planning/candidates.js');
 const gym=entry('/exercises/gym.mp4',{exerciseId:'squat',name:'Squat',equipment:['bodyweight'],places:['gym']});
 const home=entry('/exercises/home.mp4',{exerciseId:'squat',name:'Squat',equipment:['bodyweight'],places:['home']});
 const [raw]=normalizeLibrary([gym,home],[]);
 const exercise={...raw,videos:raw.videos.map(v=>reviewVideo(v.id,'validated',evidence(v)))};
 const profile={place:'home',equipment:[],minutes:30};
 assert.equal(eligibleExercises([exercise],profile,{}).eligible.length,1);
 assert.deepEqual(eligibleExercises([exercise],profile,{offline:true,offlineVideoIds:[exercise.videos[0].id]}).excluded,[{id:'squat',reasons:['VIDEO_UNAVAILABLE']}]);
});
