import test from 'node:test';
import assert from 'node:assert/strict';
import {JSDOM} from 'jsdom';
import {mountLocalAccess} from '../src/accounts/access.js';
import {mountPersistentApp} from '../src/bootstrap.js';

function fixture({accounts, mountWorkspace, secure}) {
 const dom = new JSDOM('<div id="app"></div>', {url:'https://xgym.test'});
 const root = dom.window.document.querySelector('#app');
 const access = mountLocalAccess(root,{accounts,mountWorkspace,secure});
 return {dom,root,access, async destroy() { await access.destroy(); dom.window.close(); }};
}

const tick = () => new Promise(resolve => setImmediate(resolve));
function submit(root, password, values = {}) {
 const form = root.querySelector('form');
 form.elements.password.value = password;
 for(const [name,value] of Object.entries(values)) form.elements[name].value = value;
 form.requestSubmit();
}

test('a device without accounts opens the original workspace and gives access to local account creation', async () => {
 const device = fixture({
  accounts:{list:async () => []},
  mountWorkspace(root, options) {
   assert.equal(options.db,undefined);
   assert.equal(options.legacyStorage,undefined);
   root.innerHTML = '<p>Original data</p><button data-local-access>Cuentas locales</button>';
   return {ready:Promise.resolve(),destroy(){}};
  },
 });
 try {
  await device.access.ready;
  assert.match(device.root.textContent,/Original data/);
  device.root.querySelector('button').click();
  await tick();
  assert.doesNotMatch(device.root.textContent,/Original data/);
  assert.ok(device.root.querySelector('input[autocomplete="new-password"]'));
  assert.ok(device.root.querySelector('button[data-open-device]'));
 } finally { await device.destroy(); }
});

test('a protected workspace starts locked, ignores the device migration and detaches at lock before saves settle', async () => {
 let finishClose;
 const closing = new Promise(resolve => { finishClose = resolve; });
 const db = {close() {}};
 let exposedRoot;
 let deviceOpened = false;
 const device = fixture({
  accounts:{
   list:async () => [{id:'a',name:'A'}],
   signIn:async ({name,password}) => {
    assert.deepEqual([name,password],['A','password']);
    return {account:{id:'a',name},db};
   },
  },
  mountWorkspace(root, options) {
   if (options.db === db) {
    assert.equal(options.legacyStorage.getItem('xgym-prototype-v1'),null);
    exposedRoot = root;
    root.innerHTML = '<p>Private account data</p><button data-local-access>Bloquear cuenta</button>';
    return {ready:Promise.resolve(),destroy:() => closing};
   }
   deviceOpened = true;
   root.textContent = 'Original data';
   return {ready:Promise.resolve(),destroy(){}};
  },
 });
 try {
  await device.access.ready;
  assert.ok(device.root.querySelector('input[autocomplete="current-password"]'));
  assert.doesNotMatch(device.root.textContent,/Private account data/);
  submit(device.root,'password');
  await tick();
  assert.match(device.root.textContent,/Private account data/);
  device.root.querySelector('[data-local-access]').click();
  assert.doesNotMatch(device.root.textContent,/Private account data/);
  exposedRoot.textContent = 'Late private rendering';
  assert.doesNotMatch(device.root.textContent,/Late private rendering/);
  device.root.querySelector('[data-open-device]').click();
  await tick();
  assert.equal(deviceOpened,false);
  finishClose();
  await tick();
  assert.match(device.root.textContent,/Original data/);
 } finally { finishClose(); await device.destroy(); }
});

test('a session returned after the access controller is destroyed is closed without mounting', async () => {
 let finishSignIn;
 let closed = false;
 let mounted = false;
 const signIn = new Promise(resolve => { finishSignIn = resolve; });
 const device = fixture({
  accounts:{list:async () => [{id:'a',name:'A'}],signIn:() => signIn},
  mountWorkspace(){ mounted = true; throw new Error('A destroyed access controller mounted a workspace'); },
 });
 await device.access.ready;
 submit(device.root,'password');
 await tick();
 const destroyed = device.access.destroy();
 finishSignIn({account:{id:'a',name:'A'},db:{close(){closed = true;}}});
 try {
  await destroyed;
  await tick();
  assert.equal(closed,true);
  assert.equal(mounted,false);
  assert.equal(device.root.childElementCount,0);
 } finally { device.dom.window.close(); }
});

test('bootstrap closes a protected persistence service that reports an initialization error', async () => {
 const dom = new JSDOM('<div id="app"></div>', {url:'https://xgym.test'});
 const root = dom.window.document.querySelector('#app');
 let closed = false;
 const handle = mountPersistentApp(root,{
  requirePersistence:true,
  createPersistence:async () => ({
   initialError:new Error('Unable to open vault'),
   close:async () => { closed = true; },
  }),
 });
 try {
  await assert.rejects(handle.ready,/Unable to open vault/);
  await handle.destroy();
  assert.equal(closed,true);
 } finally { dom.window.close(); }
});

test('an insecure origin explains how to use protected access and still opens the device workspace', async () => {
 const device = fixture({
  secure:false,
  accounts:{list:async () => [{id:'a',name:'A'}]},
  mountWorkspace(root, options) {
   assert.equal(options.db,undefined);
   root.textContent = 'Original data';
   return {ready:Promise.resolve(),destroy(){}};
  },
 });
 try {
  await device.access.ready;
  assert.match(device.root.querySelector('[role="alert"]').textContent,/HTTPS o localhost/);
  assert.equal(device.root.querySelector('form'),null);
  device.root.querySelector('[data-open-device]').click();
  await tick();
  assert.match(device.root.textContent,/Original data/);
 } finally { await device.destroy(); }
});

test('leaving the page during authentication closes a late session before it can reach the restored page', async () => {
 let finishSignIn;
 let closed = false;
 let mounted = false;
 const signIn = new Promise(resolve => { finishSignIn = resolve; });
 const device = fixture({
  accounts:{list:async () => [{id:'a',name:'A'}],signIn:() => signIn},
  mountWorkspace(){ mounted = true; throw new Error('Unexpected workspace'); },
 });
 try {
  await device.access.ready;
  submit(device.root,'password');
  await tick();
  device.dom.window.dispatchEvent(new device.dom.window.PageTransitionEvent('pagehide',{persisted:true}));
  finishSignIn({account:{id:'a',name:'A'},db:{close(){closed = true;}}});
  await tick();
  assert.equal(closed,true);
  assert.equal(mounted,false);
  assert.ok(device.root.querySelector('input[autocomplete="current-password"]'));
 } finally { await device.destroy(); }
});
