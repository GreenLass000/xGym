/** Readiness is a verified reply from the worker controlling this document. */
export function createOfflineCache({navigator=globalThis.navigator,window=globalThis.window}={}){
 let ready=false,registration=null,destroyed=false;const listeners=new Set(),reloadListeners=new Set();
 const emit=()=>{for(const fn of listeners)fn();};
 const ask=(worker,type)=>new Promise(resolve=>{
  if(!worker||!window.MessageChannel){resolve(null);return;}
  const channel=new window.MessageChannel();const timeout=window.setTimeout(()=>{channel.port1.close();resolve(null);},4000);
  channel.port1.onmessage=event=>{window.clearTimeout(timeout);channel.port1.close();resolve(event.data);};worker.postMessage({type},[channel.port2]);
 });
 async function check(){const reply=await ask(navigator.serviceWorker?.controller,'OFFLINE_STATUS');if(destroyed)return;ready=reply?.ready===true;emit();}
 const changed=()=>{check();};
 return {
  getOfflineStatus:()=>({ready,pendingCount:0,lastSyncAt:null}),
  hasUpdate:()=>!!registration?.waiting,
  subscribe(fn){listeners.add(fn);return()=>listeners.delete(fn);},
  async start(){
   if(!navigator?.serviceWorker)return;
   navigator.serviceWorker.addEventListener('controllerchange',changed);window.addEventListener('online',changed);window.addEventListener('offline',changed);
   try{
    registration=await navigator.serviceWorker.register('/sw.js',{updateViaCache:'none'});
    registration.addEventListener('updatefound',()=>{const worker=registration.installing;worker?.addEventListener('statechange',()=>{emit();if(worker.state==='activated')check();});});
    await check();navigator.serviceWorker.ready.then(()=>{if(!destroyed)check();});
   }catch{ready=false;emit();}
  },
  async activateUpdate({safe=false,prepareReload=async()=>{},validateReload=()=>{},onReloadBlocked=()=>{}}={}){
   if(destroyed||!safe||!registration?.waiting)return false;
   const reload=async()=>{reloadListeners.delete(reload);try{await prepareReload();if(destroyed)return;validateReload();window.location.reload();}catch(error){if(!destroyed)onReloadBlocked(error);}};
   reloadListeners.add(reload);
   navigator.serviceWorker.addEventListener('controllerchange',reload,{once:true});
   const reply=await ask(registration.waiting,'ACTIVATE_SAFE_UPDATE');
   if(destroyed)return false;
   if(!reply?.accepted){reloadListeners.delete(reload);navigator.serviceWorker.removeEventListener('controllerchange',reload);throw new Error('Cierra las otras ventanas de XGym antes de actualizar.');}
   return true;
  },
  destroy(){destroyed=true;listeners.clear();for(const reload of reloadListeners)navigator?.serviceWorker?.removeEventListener('controllerchange',reload);reloadListeners.clear();navigator?.serviceWorker?.removeEventListener('controllerchange',changed);window.removeEventListener?.('online',changed);window.removeEventListener?.('offline',changed);},
 };
}
