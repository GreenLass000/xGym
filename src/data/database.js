export const DATABASE_NAME='xgym-local-v2';
export const STORES=['entities','events','queue','meta'];
export function openDatabase({name=DATABASE_NAME,indexedDB=globalThis.indexedDB}={}) {
 return new Promise((resolve,reject)=>{
  if(!indexedDB)return reject(new Error('IndexedDB unavailable'));
  const request=indexedDB.open(name,1);let settled=false;
  request.onupgradeneeded=()=>{
   const db=request.result;
   db.createObjectStore('entities',{keyPath:['ownerId','collection','id']});
   db.createObjectStore('events',{keyPath:['ownerId','id']});
   db.createObjectStore('queue',{keyPath:['ownerId','id']});
   db.createObjectStore('meta',{keyPath:['ownerId','key']});
  };
  request.onerror=()=>{settled=true;reject(request.error);};
  request.onblocked=()=>{settled=true;reject(new Error('Database upgrade blocked by another tab'));};
  request.onsuccess=()=>{
   if(settled){request.result.close();return;}
   const db=request.result;db.onversionchange=()=>db.close();resolve(db);
  };
 });
}
export const requestResult=request=>typeof request.then==='function'?request:new Promise((resolve,reject)=>{
 request.onsuccess=()=>resolve(request.result);request.onerror=()=>reject(request.error);
});
/** Work must await only IDB requests, never external IO. Request success does
 * not mean commit: resolve only after the whole transaction completes. */
export function transaction(db,mode,work,stores=STORES) {
 if(db.runTransaction)return db.runTransaction(mode,work,stores);
 return new Promise((resolve,reject)=>{
  let tx;try{tx=db.transaction(stores,mode);}catch(error){reject(error);return;}
  let result,cause;
  tx.oncomplete=()=>resolve(result);
  tx.onabort=()=>reject(cause??tx.error??new DOMException('Transaction aborted','AbortError'));
  tx.onerror=()=>{cause??=tx.error;};
  Promise.resolve().then(()=>work(tx)).then(value=>{result=value;},error=>{
   cause=error;try{tx.abort();}catch{reject(error);}
  });
 });
}
export async function localOwner(db) {
 return transaction(db,'readwrite',async tx=>{
  const store=tx.objectStore('meta');const existing=await requestResult(store.get(['__device__','identity']));
  if(existing)return existing.value.ownerId;
  const ownerId=`local:${crypto.randomUUID()}`;
  store.put({ownerId:'__device__',key:'identity',value:{ownerId,type:'local',accountId:null}});
  return ownerId;
 });
}
