import {mountApp} from './app.js';
import {createAppPersistence} from './data/app-persistence.js';
const mounts=new WeakMap();
/** Immediate lifecycle handle, explicit asynchronous ready. Destroy never lets a
 * late database open mount a zombie view or overwrite a newer root instance. */
export function mountPersistentApp(root,{createPersistence=createAppPersistence,...options}={}) {
 mounts.get(root)?.destroy();let destroyed=false,mounted,persistence;
 root.textContent='Abriendo tus datos locales…';
 const ready=createPersistence({legacyStorage:{getItem:key=>root.ownerDocument.defaultView.localStorage.getItem(key)},...options}).then(service=>{
  persistence=service;if(destroyed){service.close();return;}
  mounted=mountApp(root,{...options,persistence:service});return service;
 }).catch(()=>{if(!destroyed)root.textContent='No se han podido abrir tus datos. Los originales no se han sustituido. Recarga para volver a intentarlo.';});
 const handle={ready,destroy(){if(destroyed)return;destroyed=true;mounted?.destroy();persistence?.close();if(mounts.get(root)===handle){mounts.delete(root);root.replaceChildren();}}};
 mounts.set(root,handle);return handle;
}
