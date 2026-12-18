import {DEFAULT_ATTACHMENT_LIMIT,ABSOLUTE_ATTACHMENT_LIMIT} from '../personal/media.js';
import {normalizeSource,batchMetadataMatches} from '../imports/normalization.js';
import {calculateCoverage} from '../imports/coverage.js';
import {semanticNormalization} from '../imports/semantic.js';
import {MASTER_START,IMPORT_END,validApproval,nonSyntheticPilotSources} from '../imports/phase.js';
import {validateAppProjection} from './app-projection.js';
import {validateMigration,stableJSON} from './migration.js';
import {validateRecord,validateJSON} from '../domain/model.js';
export const RETENTION_POLICY='Las eliminaciones, versiones anteriores y copias previas a restaurar se conservan en este dispositivo sin borrado automático. No hay nube. Borrar los datos del navegador elimina también estas copias; descarga una copia externa.';
export function validateBackup(owner,snapshot,{attachmentLimit=DEFAULT_ATTACHMENT_LIMIT}={}) {
 if(!Number.isSafeInteger(attachmentLimit)||attachmentLimit<1||attachmentLimit>ABSOLUTE_ATTACHMENT_LIMIT)throw new TypeError('Invalid attachment limit');
 validateJSON(snapshot);
 if(!snapshot||snapshot.version!==1)throw new Error('Unsupported backup version');
 if(snapshot.ownerId!==owner)throw new Error('Backup owner mismatch');
 if(!Number.isSafeInteger(snapshot.storeVersion)||snapshot.storeVersion<0)throw new Error('Invalid store revision');
 for(const store of ['entities','events','queue','meta']){
  if(!Array.isArray(snapshot[store]))throw new TypeError(`Invalid ${store}`);
  const seen=new Set();
  for(const row of snapshot[store]){
   if(row?.ownerId!==owner)throw new Error('Backup owner mismatch');
   const key=store==='entities'?JSON.stringify([row.collection,row.id]):store==='meta'?row.key:row.id;
   if(typeof key!=='string'||!key||seen.has(key))throw new Error('Invalid or duplicate backup key');seen.add(key);
   if(store==='entities'){
    if(['changeEvents','syncOperations','exerciseVideos'].includes(row.collection))throw new Error('Invalid private collection');
    if(row.collection==='personalAttachments'&&(!Number.isSafeInteger(row.value?.size)||row.value.size>ABSOLUTE_ATTACHMENT_LIMIT))throw new Error('Invalid attachment limit');
    const value=validateRecord(row.collection,row.value);
    if(value.ownerId!==owner||value.id!==row.id)throw new Error('Backup owner or identity mismatch');
   }else if(store!=='meta')validateRecord(store==='events'?'changeEvents':'syncOperations',row);
   else {
    if(row.key.startsWith('snapshot:'))throw new Error('Nested snapshots are not importable');
    if(row.key==='version'&&row.value!==snapshot.storeVersion)throw new Error('Invalid metadata revision');
    if(row.key==='migration-v1')validateMigration(row.value,owner);
    if(row.key.startsWith('operation:')){
     const receipt=row.value;
     if(!receipt||typeof receipt.signature!=='string'||!Array.isArray(receipt.results))throw new Error('Invalid operation metadata');
     let signature;try{signature=JSON.parse(receipt.signature);}catch{throw new Error('Invalid operation metadata signature');}
     if(!Array.isArray(signature?.changes)||receipt.results.length!==signature.changes.length)throw new Error('Invalid operation metadata results');
     for(const [index,result]of receipt.results.entries()){
      validateRecord(signature.changes[index].remove?'changeEvents':signature.changes[index].collection,result);
      if(result.ownerId!==owner)throw new Error('Operation metadata owner mismatch');
     }
    }
   }
  }
 }
 const entities=new Map(snapshot.entities.map(r=>[`${r.collection}/${r.id}`,r.value]));
 const visionOrders=new Set();for(const row of snapshot.entities)if(row.collection==='personalRecords'&&row.value.kind==='vision'&&row.value.visionOrder!==undefined){if(visionOrders.has(row.value.visionOrder))throw new Error('Duplicate vision order');visionOrders.add(row.value.visionOrder);}
 const hasImportedHistory=snapshot.entities.some(row=>row.collection==='workoutSessions'&&!row.value.deletedAt&&(row.value.origin==='harbiz'||row.value.readOnlySource));
 const currentView=entities.get('appStates/current');if(hasImportedHistory&&(!currentView||currentView.deletedAt))throw new Error('Imported history projection missing');
 for(const row of snapshot.entities){
  const r=row.value;if(row.collection==='personalRecords'&&r.kind==='vision'&&r.previousVisionId){const parent=entities.get(`personalRecords/${r.previousVisionId}`);if(!parent||parent.ownerId!==owner||parent.kind!=='vision'||parent.area!==r.area||!Number.isSafeInteger(r.visionOrder)||(parent.visionOrder??0)>=r.visionOrder)throw new Error('Invalid vision lineage');}if(row.collection==='personalAttachments'&&(r.size>ABSOLUTE_ATTACHMENT_LIMIT||!entities.has(`personalRecords/${r.recordId}`)))throw new Error('Invalid attachment limit or record reference');if(r.deletedAt)continue;
  if(row.collection==='importApprovals'&&(!validApproval(r,entities.get(`importBatches/${r.batchId}`),owner)||!nonSyntheticPilotSources(entities.get(`importBatches/${r.batchId}`),snapshot.entities)))throw new Error('Invalid pilot approval or batch reference');
  if(row.collection==='sourceRecords'){const batch=entities.get(`importBatches/${r.batchId}`);if(!batch||!batch.sourceRefs?.some(ref=>ref.sourceId===r.id&&ref.identity===r.identity&&ref.contentHash===r.contentHash&&ref.normalizedHash===r.normalizedHash))throw new Error('Broken source batch reference');if(!/^[a-f0-9]{64}$/.test(r.contentHash??'')||!/^[a-f0-9]{64}$/.test(r.normalizedHash??''))throw new Error('Invalid source digest');}
  if(row.collection==='importBatches'){const counts={created:0,updated:0,duplicates:0};for(const ref of r.sourceRefs??[]){if(ref.review?.identity!==ref.identity)throw new Error('Invalid import review identity');if(ref.review.status==='new')counts.created++;else if(ref.review.status==='changed')counts.updated++;else if(ref.review.status==='duplicate')counts.duplicates++;else throw new Error('Invalid import review status');}if(stableJSON(counts)!==stableJSON(r.report))throw new Error('Import report differs from reviewed rows');if(!batchMetadataMatches(r))throw new Error('Batch metadata differs from original');const decoded=normalizeSource(r.original);if(r.range.start<MASTER_START||r.range.end>IMPORT_END||r.range.start<decoded.metadata.rangeStart||r.range.end>decoded.metadata.rangeEnd||decoded.records.some(record=>record.sessionDate&&(record.sessionDate<r.range.start||record.sessionDate>r.range.end))||stableJSON(calculateCoverage(decoded.records,r.range))!==stableJSON(r.coverage)||r.unknownDateCount!==decoded.records.filter(record=>!record.sessionDate).length)throw new Error('Invalid batch range or coverage');if(!/^[a-f0-9]{64}$/.test(r.contentHash??'')||!Array.isArray(r.sourceRefs))throw new Error('Invalid batch provenance');const originals=r.metadata.sourceFormat==='observed-envelope'?r.original.payload?.result:r.original.records;if(!Array.isArray(originals)||originals.length!==r.sourceRefs.length||new Set(r.sourceRefs.map(ref=>ref.identity)).size!==r.sourceRefs.length)throw new Error('Invalid batch source rows');for(const [index,ref] of r.sourceRefs.entries()){const source=entities.get(`sourceRecords/${ref.sourceId}`),raw=originals[index],sourceSnapshot=r.metadata.sourceFormat==='observed-envelope'?raw:raw.sourceSnapshot??raw;if(ref.sourceLocator!==(r.metadata.sourceFormat==='observed-envelope'?`result/${index}`:raw.sourceLocator))throw new Error('Broken batch source locator');if(!source||source.identity!==ref.identity||source.contentHash!==ref.contentHash||source.normalizedHash!==ref.normalizedHash||stableJSON(source.snapshot)!==stableJSON(sourceSnapshot))throw new Error('Broken batch source reference');}}
  if(row.collection==='workoutSessions'&&r.sourceRecordId&&r.origin!=='harbiz')throw new Error('Invalid imported history origin');
  if(row.collection==='workoutSessions'&&r.origin==='harbiz'){const source=entities.get(`sourceRecords/${r.sourceRecordId}`);if(!r.readOnlySource||!source||source.sessionId!==r.id)throw new Error('Broken imported history provenance');}
  if(row.collection==='workoutSessions')for(const id of r.setIds){const set=entities.get(`workoutSets/${id}`);if(!set||set.sessionId!==r.id)throw new Error('Broken set reference');}
  if(row.collection==='workoutSets'&&!entities.has(`workoutSessions/${r.sessionId}`))throw new Error('Broken session reference');
  if(row.collection==='appStates'&&r.id==='current'){if(r.weekIds.some(id=>{const s=entities.get(`workoutSessions/${id}`);return s&&(s.origin==='harbiz'||s.readOnlySource);}))throw new Error('Imported history in active week');for(const [key,session]of entities)if(key.startsWith('workoutSessions/')&&!session.deletedAt&&(session.origin==='harbiz'||session.readOnlySource)&&r.historyIds.filter(id=>id===session.id).length!==1)throw new Error('Imported history missing from projection');}
  if(row.collection==='appStates')for(const id of [...r.weekIds,...r.historyIds])if(!entities.has(`workoutSessions/${id}`))throw new Error('Broken view reference');
 }
 validateAppProjection(snapshot);
 return structuredClone(snapshot);
}

async function digest(value){const bytes=await crypto.subtle.digest('SHA-256',new TextEncoder().encode(stableJSON(value)));return Array.from(new Uint8Array(bytes),x=>x.toString(16).padStart(2,'0')).join('');}
export async function validateImportIntegrity(snapshot){
 for(const row of snapshot.entities){const r=row.value;
  if(row.collection==='importBatches'&&await digest(r.original)!==r.contentHash)throw new Error('Batch content digest mismatch');
  if(row.collection==='sourceRecords'){
   if(stableJSON(r.normalized.sourceSnapshot)!==stableJSON(r.snapshot)||r.normalized.identity!==r.identity||r.normalized.contentHash!==r.contentHash||r.normalized.normalizedHash!==r.normalizedHash)throw new Error('Source normalization reference mismatch');
   if(await digest(r.snapshot)!==r.contentHash)throw new Error('Source content digest mismatch');
   if(await digest(semanticNormalization(r.normalized))!==r.normalizedHash)throw new Error('Source normalization digest mismatch');
  }
 }
 return snapshot;
}

export function createBackupService(repository,{attachmentLimit=DEFAULT_ATTACHMENT_LIMIT}={}) {
 const previews=new Map();
 return {
  async exportPrevious(owner){
   const copies=await repository.snapshots(owner);
   copies.sort((a,b)=>b.value.snapshot.storeVersion-a.value.snapshot.storeVersion);
   if(!copies.length)throw new Error('No previous snapshot');
   const snapshot=validateBackup(owner,copies[0].value.snapshot,{attachmentLimit});await validateImportIntegrity(snapshot);return new Blob([JSON.stringify(snapshot,null,2)],{type:'application/json'});
  },
  async exportBackup(owner){const snapshot=validateBackup(owner,await repository.capture(owner),{attachmentLimit});await validateImportIntegrity(snapshot);return new Blob([JSON.stringify(snapshot,null,2)],{type:'application/json'});},
  async restoreBackup(owner,backup){
   const raw=typeof backup==='string'?backup:await backup.text();
   const snapshot=validateBackup(owner,JSON.parse(raw),{attachmentLimit});await validateImportIntegrity(snapshot);
   const current=await repository.capture(owner);const token=crypto.randomUUID();
   previews.set(token,{owner,snapshot,expectedVersion:current.storeVersion});
   return {token,ownerId:owner,records:snapshot.entities.length,currentRecords:current.entities.length,deleted:snapshot.entities.filter(r=>r.value.deletedAt).length,retention:RETENTION_POLICY};
  },
  async confirmRestore(owner,token,{approved=false}={}){
   if(!approved)throw new Error('Explicit approval required');
   const preview=previews.get(token);if(!preview||preview.owner!==owner)throw new Error('Preview owner or token mismatch');
   const snapshot=validateBackup(owner,preview.snapshot,{attachmentLimit});await validateImportIntegrity(snapshot);
   const result=await repository.restore(owner,snapshot,preview.expectedVersion);previews.delete(token);return result;
  },
 };
}
