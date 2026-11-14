/* Build replaces this metadata with the exact production shell. */
const PRECACHE = /* XGYM_PRECACHE */ null;
const cacheName = PRECACHE ? `xgym-shell-${PRECACHE.version}` : null;
self.addEventListener('install',event=>{
 if(!PRECACHE)return;
 event.waitUntil((async()=>{
  const cache=await caches.open(cacheName);
  try{await cache.addAll(PRECACHE.urls.map(url=>new Request(url,{cache:'reload'})));}
  catch(error){await caches.delete(cacheName);throw error;}
 })());
});
self.addEventListener('activate',event=>{
 // Never erase IndexedDB or caches still used by another open app version.
 event.waitUntil(self.clients.claim());
});
self.addEventListener('message',event=>{
 const reply=data=>event.ports[0]?.postMessage(data);
 if(event.data?.type==='OFFLINE_STATUS')event.waitUntil((async()=>{
  if(!PRECACHE){reply({ready:false});return;}
  const cache=await caches.open(cacheName);const found=await Promise.all(PRECACHE.urls.map(url=>cache.match(url)));
  reply({ready:found.every(Boolean),version:PRECACHE.version});
 })());
 if(event.data?.type==='ACTIVATE_SAFE_UPDATE')event.waitUntil((async()=>{
  const windows=await self.clients.matchAll({type:'window',includeUncontrolled:true});
  if(windows.length>1){reply({accepted:false});return;}
  reply({accepted:true});await self.skipWaiting();
 })());
});
self.addEventListener('fetch',event=>{
 if(!PRECACHE||event.request.method!=='GET')return;
 const url=new URL(event.request.url);if(url.origin!==self.location.origin)return;
 const path=url.pathname;
 // Exact public shell whitelist only: no videos, private requests or arbitrary URLs.
 if(!PRECACHE.urls.includes(path))return;
 event.respondWith((async()=>{
  const cache=await caches.open(cacheName);const cached=await cache.match(path);
  return cached??fetch(event.request);
 })());
});
