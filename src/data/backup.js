import {validateRecord,validateJSON} from '../domain/model.js';
export const RETENTION_POLICY='Las eliminaciones, versiones anteriores y copias previas a restaurar se conservan en este dispositivo sin borrado automático. No hay nube. Borrar los datos del navegador elimina también estas copias; descarga una copia externa.';
export function validateBackup(owner,snapshot) {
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
    const value=validateRecord(row.collection,row.value);
    if(value.ownerId!==owner||value.id!==row.id)throw new Error('Backup owner or identity mismatch');
   }else if(store!=='meta')validateRecord(store==='events'?'changeEvents':'syncOperations',row);
   else if(row.key.startsWith('snapshot:'))throw new Error('Nested snapshots are not importable');
  }
 }
 const entities=new Map(snapshot.entities.map(r=>[`${r.collection}/${r.id}`,r.value]));
 for(const row of snapshot.entities){
  const r=row.value;if(r.deletedAt)continue;
  if(row.collection==='workoutSessions')for(const id of r.setIds){const set=entities.get(`workoutSets/${id}`);if(!set||set.sessionId!==r.id)throw new Error('Broken set reference');}
  if(row.collection==='workoutSets'&&!entities.has(`workoutSessions/${r.sessionId}`))throw new Error('Broken session reference');
  if(row.collection==='appStates')for(const id of [...r.weekIds,...r.historyIds])if(!entities.has(`workoutSessions/${id}`))throw new Error('Broken view reference');
 }
 return structuredClone(snapshot);
}
export function createBackupService(repository) {
 const previews=new Map();
 return {
  async exportPrevious(owner){
   const copies=await repository.snapshots(owner);
   copies.sort((a,b)=>b.value.snapshot.storeVersion-a.value.snapshot.storeVersion);
   if(!copies.length)throw new Error('No previous snapshot');
   return new Blob([JSON.stringify(validateBackup(owner,copies[0].value.snapshot),null,2)],{type:'application/json'});
  },
  async exportBackup(owner){const snapshot=validateBackup(owner,await repository.capture(owner));return new Blob([JSON.stringify(snapshot,null,2)],{type:'application/json'});},
  async restoreBackup(owner,backup){
   const raw=typeof backup==='string'?backup:await backup.text();
   const snapshot=validateBackup(owner,JSON.parse(raw));
   const current=await repository.capture(owner);const token=crypto.randomUUID();
   previews.set(token,{owner,snapshot,expectedVersion:current.storeVersion});
   return {token,ownerId:owner,records:snapshot.entities.length,currentRecords:current.entities.length,deleted:snapshot.entities.filter(r=>r.value.deletedAt).length,retention:RETENTION_POLICY};
  },
  async confirmRestore(owner,token,{approved=false}={}){
   if(!approved)throw new Error('Explicit approval required');
   const preview=previews.get(token);if(!preview||preview.owner!==owner)throw new Error('Preview owner or token mismatch');
   const result=await repository.restore(owner,preview.snapshot,preview.expectedVersion);previews.delete(token);return result;
  },
 };
}
