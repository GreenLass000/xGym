import {mountApp} from './app.js';
import {createAppPersistence} from './data/app-persistence.js';
const mounts = new WeakMap();

/** Destroy detaches immediately and resolves after the persistence service closes. */
export function mountPersistentApp(root, {createPersistence = createAppPersistence, requirePersistence = false, ...options} = {}) {
 const previous = mounts.get(root)?.destroy();
 let destroyed = false;
 let mounted;
 let persistence;
 let closing;
 root.textContent = 'Abriendo tus datos locales…';

 const ready = Promise.resolve(previous)
  .then(() => createPersistence({legacyStorage: {getItem: key => root.ownerDocument.defaultView.localStorage.getItem(key)}, ...options}))
  .then(service => {
   persistence = service;
   if (destroyed) return;
   if (requirePersistence && service.initialError) throw service.initialError;
   mounted = mountApp(root, {...options, persistence: service});
   return service;
  })
  .catch(error => {
   if (!destroyed) root.textContent = 'No se han podido abrir tus datos. Los originales no se han sustituido. Recarga para volver a intentarlo.';
   if (requirePersistence) throw error;
  });

 const handle = {
  ready,
  async prepareLock() {
   await ready;
   try {
    await persistence?.flush?.();
   } catch {
    throw new Error('No se han podido guardar los cambios. Revisa el espacio antes de salir.');
   }
   if (mounted?.hasUnsavedChanges?.()) {
    throw new Error('Hay cambios sin guardar. Puedes volver al espacio para revisarlos.');
   }
  },
  destroy() {
   if (closing) return closing;
   destroyed = true;
   mounted?.destroy();
   if (mounts.get(root) === handle) {
    mounts.delete(root);
    root.replaceChildren();
   }
   closing = ready.catch(() => {}).then(() => persistence ? persistence.close() : options.db?.close());
   return closing;
  },
 };
 mounts.set(root, handle);
 return handle;
}
