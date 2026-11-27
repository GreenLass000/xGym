import {DEFAULT_ATTACHMENT_LIMIT} from '../personal/media.js';
import {validateBackup,validateImportIntegrity} from './backup.js';
import {transaction,requestResult} from './database.js';
import {validateRecord,validateJSON} from '../domain/model.js';
import {envelope,stableJSON} from './migration.js';

const key=(owner,collection,id)=>[owner,collection,id];
const validId=value=>{if(typeof value!=='string'||!value.trim())throw new TypeError('Invalid identity');};
const getMeta=async(tx,owner,k)=>(await requestResult(tx.objectStore('meta').get([owner,k])))?.value??null;
const putMeta=(tx,owner,k,value)=>tx.objectStore('meta').put({ownerId:owner,key:k,value});
const entry=async(tx,owner,collection,id)=>(await requestResult(tx.objectStore('entities').get(key(owner,collection,id))))?.value??null;
const rows=async(tx,store,owner)=>(await requestResult(tx.objectStore(store).getAll())).filter(r=>r.ownerId===owner);
async function assertOwner(tx,owner){validId(owner);const identity=await getMeta(tx,'__device__','identity');if(identity?.ownerId!==owner)throw new Error('Owner mismatch');}
async function bump(tx,owner){const version=(await getMeta(tx,owner,'version')??0)+1;putMeta(tx,owner,'version',version);return version;}

export function createRepository(db,{now=()=>new Date().toISOString(),attachmentLimit=DEFAULT_ATTACHMENT_LIMIT}={}) {
 async function captureIn(tx,owner){
  return {version:1,ownerId:owner,storeVersion:await getMeta(tx,owner,'version')??0,
   entities:await rows(tx,'entities',owner),events:await rows(tx,'events',owner),queue:await rows(tx,'queue',owner),
   meta:(await rows(tx,'meta',owner)).filter(r=>!r.key.startsWith('snapshot:'))};
 }
 async function batch(owner,changes,{operationId,metadata={},expectedVersion}={}) {
  validId(operationId);metadata=validateJSON(metadata);
  const prepared=changes.map(change=>{
   if(['sourceRecords','importBatches','importApprovals'].includes(change.collection)&&(change.remove||change.expectedRevision!==0))throw new Error('La procedencia de importación es inmutable');
   if(['changeEvents','syncOperations','exerciseVideos'].includes(change.collection))throw new Error('Collection is not a private writable entity');
   if(!Number.isSafeInteger(change.expectedRevision)||change.expectedRevision<0)throw new Error('Invalid expected revision');
   if(change.remove){validId(change.id);return structuredClone(change);}
   const record=validateRecord(change.collection,change.record);
   if(record.ownerId!==owner)throw new Error('Owner mismatch');
   if(record.revision!==change.expectedRevision)throw new Error('Record revision mismatch');
   return {...change,record};
  });
  const signature=stableJSON({changes:prepared,metadata});
  return transaction(db,'readwrite',async tx=>{
   await assertOwner(tx,owner);
   const receipt=await getMeta(tx,owner,`operation:${operationId}`);
   if(receipt){if(receipt.signature!==signature)throw new Error('Operation ID reused with different payload');return receipt.results;}
   if(expectedVersion!==undefined&&(await getMeta(tx,owner,'version')??0)!==expectedVersion)throw new Error('Store revision changed');
   const results=[];
   for(const [i,change] of prepared.entries()){
    const id=change.remove?change.id:change.record.id;
    const previous=await entry(tx,owner,change.collection,id);
    if((previous?.revision??0)!==change.expectedRevision)throw new Error('Revision conflict');
    if(change.remove&&!previous)throw new Error('Record does not exist');
    const updatedAt=now();
    const saved=validateRecord(change.collection,{...(change.remove?previous:change.record),revision:change.expectedRevision+1,updatedAt,...(change.remove?{deletedAt:updatedAt}: {})});
    const event=validateRecord('changeEvents',{...envelope(owner,`${operationId}:${i}`),revision:1,updatedAt,entity:change.collection,recordId:id,operation:change.remove?'remove':'save',operationId,previousVersion:previous,baseRevision:change.expectedRevision,authorId:owner,deviceId:owner});
    tx.objectStore('entities').put({ownerId:owner,collection:change.collection,id,value:saved});
    tx.objectStore('events').put(event);
    results.push(change.remove?event:saved);
   }
   for(const [k,value]of Object.entries(metadata))putMeta(tx,owner,k,value);
   putMeta(tx,owner,`operation:${operationId}`,{signature,results});await bump(tx,owner);
   // No remote provider is configured. Even cloud consent alone cannot enqueue.
   return results;
  });
 }
 return {
  batch,
  async get(owner,collection,id){validId(owner);validId(id);return transaction(db,'readonly',async tx=>{
   const value=collection==='changeEvents'||collection==='syncOperations'?await requestResult(tx.objectStore(collection==='changeEvents'?'events':'queue').get([owner,id])):await entry(tx,owner,collection,id);
   return value&&!value.deletedAt?value:null;
  });},
  async list(owner,collection,{includeDeleted=false}={}){validId(owner);return transaction(db,'readonly',async tx=>{
   if(collection==='changeEvents'||collection==='syncOperations')return rows(tx,collection==='changeEvents'?'events':'queue',owner);
   return (await rows(tx,'entities',owner)).filter(r=>r.collection===collection).map(r=>r.value).filter(r=>includeDeleted||!r.deletedAt);
  });},
  async save(owner,collection,record,options){return (await batch(owner,[{collection,record,expectedRevision:options.expectedRevision}],options))[0];},
  async remove(owner,collection,id,options){return (await batch(owner,[{collection,id,remove:true,expectedRevision:options.expectedRevision}],options))[0];},
  metadata(owner,k){return transaction(db,'readonly',tx=>getMeta(tx,owner,k));},
  capture(owner){return transaction(db,'readonly',tx=>captureIn(tx,owner));},
  snapshots(owner){return transaction(db,'readonly',async tx=>(await rows(tx,'meta',owner)).filter(r=>r.key.startsWith('snapshot:')));},
  async importMigration(owner,migration){
   const existing=await this.metadata(owner,'migration-v1');if(existing)return existing;
   const changes=Object.entries(migration.records).flatMap(([collection,records])=>records.map(record=>({collection,record,expectedRevision:0})));
   await batch(owner,changes,{operationId:'migration-v1',metadata:{'migration-v1':migration}});
   return migration;
  },
  async restore(owner,snapshot,expectedVersion){
   snapshot=validateBackup(owner,snapshot,{attachmentLimit});await validateImportIntegrity(snapshot);
   return transaction(db,'readwrite',async tx=>{
    await assertOwner(tx,owner);const before=await captureIn(tx,owner);
    if(before.storeVersion!==expectedVersion)throw new Error('Store changed since preview');
    putMeta(tx,owner,`snapshot:${crypto.randomUUID()}`,{createdAt:now(),reason:'before-restore',snapshot:before});
    for(const row of before.entities)tx.objectStore('entities').delete(key(owner,row.collection,row.id));
    for(const store of ['events','queue'])for(const row of before[store])tx.objectStore(store).delete([owner,row.id]);
    for(const row of before.meta)tx.objectStore('meta').delete([owner,row.key]);
    for(const row of snapshot.entities)tx.objectStore('entities').put(row);
    for(const row of snapshot.events)tx.objectStore('events').put(row);
    for(const row of snapshot.queue)tx.objectStore('queue').put(row);
    for(const row of snapshot.meta)tx.objectStore('meta').put(row);
    putMeta(tx,owner,'version',before.storeVersion+1);
    return {restored:snapshot.entities.length};
   });
  },
 };
}
