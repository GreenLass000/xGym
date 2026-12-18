import {mountPersistentApp} from '../bootstrap.js';
import {mountAccessView} from '../views/access.js';

const emptyLegacyStorage = {getItem: () => null};

/** Each workspace owns a disposable DOM root as well as its persistence lifecycle. */
export function mountLocalAccess(root, {accounts, offline, serverHistory, secure = true, mountWorkspace = mountPersistentApp}) {
 const window = root.ownerDocument.defaultView;
 let generation = 0;
 let destroyed = false;
 let accessView;
 let workspace;
 let drain = Promise.resolve();
 let authentication = Promise.resolve();
 let teardown;
 const current = version => !destroyed && version === generation;

 function releaseWorkspace() {
  if (!workspace) return;
  const previous = workspace;
  workspace = undefined;
  previous.root.remove();
  drain = Promise.resolve(previous.handle.destroy());
 }

 function clearView() {
  window.removeEventListener('pagehide', lockOnPageHide);
  accessView?.destroy();
  accessView = undefined;
  releaseWorkspace();
 }

 function lockOnPageHide() {
  showAccess({focus: false});
 }

 async function showAccess({list, unavailable = false, message = '', focus = true} = {}) {
  const version = ++generation;
  clearView();
  delete root.ownerDocument.documentElement.dataset.theme;

  window.addEventListener('pagehide', lockOnPageHide);
  accessView = mountAccessView(root, {
   focus,
   message,
   async openDevice() {
    await drain;
    if (current(version)) await openWorkspace(null, true);
   },
   authenticate(mode, credentials) {
    const attempt = authentication.catch(() => {}).then(async () => {
     await drain;
     if (!current(version)) return;
     const session = await accounts[mode](credentials);
     if (!current(version)) {
      await session.db.close();
      return;
     }
     await openWorkspace(session, true);
    });
    authentication = attempt;
    return attempt;
   },
  });

  if (!secure || unavailable) {
   accessView.setUnavailable(secure
    ? 'No se han podido consultar las cuentas locales. Recarga para volver a intentarlo.'
    : 'Las cuentas cifradas requieren abrir XGym por HTTPS o localhost.');
   return;
  }
  try {
   const entries = list ?? await accounts.list();
   if (current(version)) accessView.setAccounts(entries);
  } catch {
   if (current(version)) accessView.setUnavailable('No se han podido consultar las cuentas locales. Recarga para volver a intentarlo.');
  }
 }

 async function openWorkspace(session = null, focus = false) {
  const version = ++generation;
  clearView();
  const workspaceRoot = root.ownerDocument.createElement('div');
  root.replaceChildren(workspaceRoot);
  const protectedWorkspace = Boolean(session);
  if (protectedWorkspace) window.addEventListener('pagehide', lockOnPageHide);
  try {
   const handle = mountWorkspace(workspaceRoot, {
    offline,
    serverHistory,
    localAccess: {protected: protectedWorkspace, name: session?.account.name},
    ...(protectedWorkspace && {db: session.db, legacyStorage: emptyLegacyStorage, requirePersistence: true}),
   });
   workspace = {root: workspaceRoot, handle, protectedWorkspace, preparingLock: false};
   await handle.ready;
   if (!current(version)) return;
   // Register after the workspace's own pagehide save handler.
   if (protectedWorkspace) {
    window.removeEventListener('pagehide', lockOnPageHide);
    window.addEventListener('pagehide', lockOnPageHide);
   }
   if (focus) workspaceRoot.querySelector('#main-content')?.focus();
  } catch {
   if (!current(version)) return;
   if (!workspace && session) await session.db.close();
   if (current(version)) await showAccess({message: 'No se ha podido abrir este espacio. Vuelve a intentarlo.'});
  }
 }

 async function openAccess(event) {
  const active = workspace;
  if (!active || active.preparingLock) return;
  if (event.target.closest('[data-discard-local-changes]')) {
   await showAccess();
   return;
  }
  if (!event.target.closest('[data-local-access]')) return;
  if (active.handle.prepareLock) {
   const version = generation;
   active.preparingLock = true;
   // Detach the private screen immediately, retaining its live form controls for recovery.
   root.innerHTML = '<main class="access-page" role="status" tabindex="-1">Comprobando los cambios pendientes…</main>';
   root.firstElementChild.focus();
   try {
    await active.handle.prepareLock();
   } catch (error) {
    if (!current(version)) return;
    active.preparingLock = false;
    root.innerHTML = `
     <section class="access-card" aria-label="Cambios pendientes">
      <p class="access-error" role="alert" tabindex="-1"></p>
      <button type="button" class="button button-outline" data-discard-local-changes>${active.protectedWorkspace ? 'Bloquear sin guardar' : 'Salir sin guardar'}</button>
     </section>`;
    const alert = root.querySelector('[role="alert"]');
    alert.textContent = error?.message || 'Hay cambios sin guardar. Revisa el espacio antes de salir.';
    root.append(active.root);
    alert.focus();
    return;
   }
   if (!current(version)) return;
  }
  await showAccess();
 }
 root.addEventListener('click', openAccess);
 root.textContent = 'Abriendo XGym…';

 async function start() {
  const version = generation;
  let list;
  try {
   list = await accounts.list();
  } catch {
   if (current(version)) await showAccess({unavailable: true, focus: false});
   return;
  }
  if (!current(version)) return;
  if (list.length) await showAccess({list, focus: false});
  else await openWorkspace();
 }

 return {
  ready: start(),
  destroy() {
   if (destroyed) return teardown;
   destroyed = true;
   root.removeEventListener('click', openAccess);
   clearView();
   root.replaceChildren();
   delete root.ownerDocument.documentElement.dataset.theme;
   teardown = Promise.all([drain, authentication.catch(() => {})]).then(() => {});
   return teardown;
  },
 };
}
