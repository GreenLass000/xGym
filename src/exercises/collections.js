import {normalizeLibrary,resolveExerciseId} from './catalogue.js';
import {canRecommend,reviewVideo as decideVideo,validateReviewedVideo,videoIdentity} from './videos.js';
import {validateRecord} from '../domain/model.js';
import {envelope} from '../data/migration.js';
const mappingId=sourceKey=>`mapping:${encodeURIComponent(sourceKey)}`;
/** All private state goes through the owner-scoped revision-aware repository.
 * write is supplied by app-persistence to serialize against its UI baseline. */
export function createLibraryService({repository,ownerId,write,isWritable,now=()=>new Date().toISOString()}={}) {
 let loadVersion=0,publicationVersion=0;
 let entries=[],current={exercises:[],videos:[],collections:[],mappings:[]};
 const persist=async(collection,record)=>{
  if(!repository)throw new Error('No se pueden guardar cambios: almacenamiento local no disponible');
  const candidate=validateRecord(collection,record);
  if(write)return (await write([{collection,record:candidate,expectedRevision:candidate.revision}]))[0];
  return repository.save(ownerId,collection,candidate,{operationId:crypto.randomUUID(),expectedRevision:candidate.revision});
 };
 const checkOwner=owner=>{if(owner!==ownerId)throw new Error('Owner mismatch');};
 const service={
  ownerId,
  get writable(){return Boolean(repository)&&(isWritable?.()??true);},
  publicationStamp(){return `${loadVersion}:${publicationVersion}`;},
  async inspect(input=entries){
   const inputEntries=structuredClone(input);
   const [mappings,reviews,collections]=repository?await Promise.all(['exerciseMappings','exerciseReviews','exerciseCollections'].map(collection=>repository.list(ownerId,collection))):[[],[],[]];
   const exercises=normalizeLibrary(inputEntries,mappings);
   for(const exercise of exercises)exercise.videos=exercise.videos.map(candidate=>{
    const record=reviews.find(r=>r.id===candidate.id),review=record?.video;
    let valid=false;
    try{if(review&&record.ownerId===ownerId){validateReviewedVideo(review);valid=videoIdentity(review)===videoIdentity(candidate);}}catch{/* Invalid stored evidence cannot confer validation. */}
    return {...(valid?review:candidate),reviewRevision:record?.revision??0};
   });
   return structuredClone({exercises,videos:exercises.flatMap(exercise=>exercise.videos),collections,mappings});
  },
  async load(input=entries,{commitIf=()=>true}={}){
   const version=++loadVersion;const inputEntries=structuredClone(input);
   const result=await service.inspect(inputEntries);
   if(version===loadVersion&&commitIf()){entries=inputEntries;current=result;publicationVersion++;}
   return structuredClone(result);
  },
  async reviewVideo(videoId,decision,evidence){
   checkOwner(evidence?.reviewerId);
   const currentVideo=current.videos.find(video=>video.id===videoId);
   if(!currentVideo||videoIdentity(currentVideo)!==videoIdentity(evidence?.video??{}))throw new Error('Video candidate changed: reload before review');
   const {reviewRevision, ...candidate}=currentVideo;
   const video=decideVideo(videoId,decision,{...evidence,video:candidate});
   const record={...envelope(ownerId,videoId,'manual'),revision:evidence.expectedRevision,updatedAt:now(),video};
   const saved=await persist('exerciseReviews',record);await service.load();
   return {...saved.video,reviewRevision:saved.revision};
  },
  async saveCollection(owner,collection){
   checkOwner(owner);if(collection.ownerId!==undefined)checkOwner(collection.ownerId);
   const record={...envelope(ownerId,collection.id),...structuredClone(collection),ownerId,updatedAt:now()};
   const saved=await persist('exerciseCollections',record);await service.load();return saved;
  },
  async saveMapping(owner,mapping){
   checkOwner(owner);if(mapping.ownerId!==undefined)checkOwner(mapping.ownerId);
   const record={...envelope(ownerId,mappingId(mapping.sourceKey),'manual'),...structuredClone(mapping),id:mappingId(mapping.sourceKey),ownerId,updatedAt:now()};
   const saved=await persist('exerciseMappings',record);await service.load();return saved;
  },
  resolveExerciseId(id){return resolveExerciseId(id,current.exercises,current.mappings);},
  recommendable(){return structuredClone(current.exercises.filter(exercise=>canRecommend(exercise,exercise.videos)));},
 };
 return service;
}
