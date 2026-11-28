import assert from 'node:assert/strict';
import {test, before, after} from 'node:test';
import {chromium} from 'playwright-core';
import {createServer} from 'vite';

let server, browser, base;
before(async () => {
  server = await createServer({server: {host: '127.0.0.1', port: 0}, logLevel: 'error'});
  await server.listen();
  base = `http://127.0.0.1:${server.httpServer.address().port}`;
  browser = await chromium.launch({args: ['--no-sandbox'], executablePath: process.env.CHROME_PATH});
});
after(async () => { await browser?.close(); await server?.close(); });
async function openTab(context) {
  const page = await context.newPage();
  await page.goto(`${base}/tests/storage.html`);
  const available = await page.evaluate(async () => {
    const auth = await import('/src/accounts/auth.js').catch(() => ({}));
    if (!auth.createLocalAccounts) return false;
    window.accounts = auth.createLocalAccounts();
    Object.assign(window, await import('/src/data/database.js'), await import('/src/data/repository.js'));
    return true;
  });
  assert.equal(available, true, 'the local account storage entry point must be available');
  return page;
}
const alice = {name: 'Ágata', password: 'synthetic-alice-pw'};
const bob = {name: 'Luis', password: 'synthetic-bob-pw'};
const privateNote = 'private synthetic training note';
test('two accounts isolate repository data, close locks handles, cold login authenticates ciphertext', async t => {
  const context = await browser.newContext(); t.after(() => context.close());
  let page = await openTab(context);
  const account = await page.evaluate(async ({alice, privateNote}) => {
    const {db, account} = await accounts.register(alice);
    if (await localOwner(db) !== account.id) throw Error('Account owner mismatch');
    const repo = createRepository(db);
    await repo.batch(account.id, [], {operationId: 'a-only', metadata: {note: privateNote}});
    db.close();
    try { await repo.metadata(account.id, 'note'); } catch { return account; }
    throw Error('Closed handle disclosed metadata');
  }, {alice, privateNote});
  await page.close();
  page = await openTab(context);
  assert.deepEqual(await page.evaluate(() => accounts.list()), [account]);
  await assert.rejects(page.evaluate(a => accounts.signIn({...a, password: 'incorrect-password'}), alice));
  await assert.rejects(page.evaluate(a => accounts.register({...a, name: a.name.toLowerCase()}), alice));
  assert.equal(await page.evaluate(async ({bob, account}) => {
    const {db} = await accounts.register(bob);
    const repo = createRepository(db);
    if (await repo.metadata(account.id, 'note') !== null) throw Error('Foreign account read');
    try { await repo.batch(account.id, [], {operationId: 'foreign'}); } catch { db.close(); return true; }
    return false;
  }, {bob, account}), true);
  assert.deepEqual(await page.evaluate(async a => {
    const {account, db} = await accounts.signIn({...a, name: ` ${a.name.toUpperCase()} `});
    const note = await createRepository(db).metadata(account.id, 'note');
    db.close(); return {account, note};
  }, alice), {account, note: privateNote});
  const raw = await page.evaluate(async () => {
    const contents = [];
    for (const {name} of await indexedDB.databases()) {
      const db = await requestResult(indexedDB.open(name));
      for (const store of db.objectStoreNames) {
        contents.push(...await requestResult(db.transaction(store).objectStore(store).getAll()));
      }
      db.close();
    }
    return JSON.stringify(contents, (_, value) => {
      if (value instanceof CryptoKey) return 'PERSISTED_KEY';
      if (value instanceof ArrayBuffer || ArrayBuffer.isView(value)) return new TextDecoder().decode(value);
      return value;
    });
  });
  for (const secret of [alice.password, bob.password, privateNote, 'a-only', 'PERSISTED_KEY']) assert.equal(raw.includes(secret), false);
});

test('concurrent tabs read fresh commits and reject stale writes without leaking partial changes', async t => {
  const context = await browser.newContext(); t.after(() => context.close());
  const a = await openTab(context), b = await openTab(context);
  const first = await a.evaluate(async credentials => {
    const {db, account} = await accounts.register(credentials); window.db = db; return account.id;
  }, alice);
  await b.evaluate(async credentials => { window.db = (await accounts.signIn(credentials)).db; }, alice);
  const paused = a.evaluate(async ownerId => {
    return transaction(db, 'readwrite', async tx => {
      const meta = tx.objectStore('meta');
      meta.put({ownerId, key: 'stale', value: 'partial'});
      await new Promise(resolve => { window.finishWrite = resolve; });
    });
  }, first);
  const conflict = assert.rejects(paused, /cambi|conflict|stale/i);
  await a.waitForFunction(() => window.finishWrite !== undefined);
  await b.evaluate(ownerId => createRepository(db).batch(ownerId, [], {operationId: 'b', metadata: {fresh: 'committed'}}), first);
  await a.evaluate(() => finishWrite()); await conflict;
  assert.deepEqual(await a.evaluate(async owner => {
    const repo = createRepository(db);
    return [await repo.metadata(owner, 'fresh'), await repo.metadata(owner, 'stale')];
  }, first), ['committed', null]);
  await assert.rejects(a.evaluate(ownerId => transaction(db, 'readwrite', async tx => {
    tx.objectStore('meta').put({ownerId, key: 'cancelled', value: 'partial'}); db.close();
  }), first));
  assert.equal(await b.evaluate(owner => createRepository(db).metadata(owner, 'cancelled'), first), null);
});

test('the adapter preserves repository key order, readonly and scoped access, transaction rollback and owner identity', async t => {
  const context = await browser.newContext(); t.after(() => context.close());
  const page = await openTab(context);
  const result = await page.evaluate(async credentials => {
    const {account, db} = await accounts.register(credentials), ownerId = account.id;
    const put = (store, key) => store.put({ownerId, key, value: key});
    await transaction(db, 'readwrite', tx => {
      const meta = tx.objectStore('meta'); put(meta, 'z'); put(meta, 'aa'); put(meta, 'a');
    });
    const rejected = async (mode, work, stores) => {
      try { await transaction(db, mode, work, stores); return false; } catch { return true; }
    };
    const rolledBack = await rejected('readwrite', tx => {
      put(tx.objectStore('meta'), 'partial'); throw Error('rollback');
    });
    const readonly = await rejected('readonly', tx => put(tx.objectStore('meta'), 'readonly'));
    const scoped = await rejected('readwrite', tx => put(tx.objectStore('meta'), 'scoped'), ['entities']);
    const foreign = await rejected('readwrite', tx => tx.objectStore('meta').put({ownerId: 'elsewhere', key: 'wrong', value: 1}));
    const identity = await rejected('readwrite', tx => tx.objectStore('meta').delete(['__device__', 'identity']));
    const keys = await transaction(db, 'readonly', async tx => (await requestResult(tx.objectStore('meta').getAll())).filter(row => row.ownerId === ownerId).map(row => row.key));
    db.close(); return {rolledBack, readonly, scoped, foreign, identity, keys};
  }, alice);
  assert.deepEqual(result, {rolledBack: true, readonly: true, scoped: true, foreign: true, identity: true, keys: ['a', 'aa', 'z']});
});

test('queued app saves survive closing and reopening an encrypted account', async t => {
  const context = await browser.newContext(); t.after(() => context.close());
  let page = await openTab(context);
  await page.evaluate(async credentials => {
    const {createAppPersistence} = await import('/src/data/app-persistence.js');
    const {legacyFixture} = await import('/tests/fixtures/legacy.js');
    const {db} = await accounts.register(credentials);
    const service = await createAppPersistence({db, legacyStorage: {getItem: key => key.endsWith('recovery') ? null : JSON.stringify(legacyFixture())}});
    if (service.initialError) throw service.initialError;
    const state = service.initialState;
    state.profile.name = 'Pending synthetic save';
    const saved = service.save(state); service.close(); await saved;
  }, alice);
  await page.close(); page = await openTab(context);
  const name = await page.evaluate(async credentials => {
    const {createAppPersistence} = await import('/src/data/app-persistence.js');
    const {db} = await accounts.signIn(credentials);
    const service = await createAppPersistence({db, legacyStorage: null});
    if (service.initialError) throw service.initialError;
    const name = service.initialState.profile.name; service.close(); return name;
  }, alice);
  assert.equal(name, 'Pending synthetic save');
});

test('a locked handle immediately rejects new reads while an earlier callback is still draining', async t => {
  const context = await browser.newContext(); t.after(() => context.close());
  const page = await openTab(context);
  assert.equal(await page.evaluate(async credentials => {
    const {db} = await accounts.register(credentials);
    let begin, finish;
    const started = new Promise(resolve => { begin = resolve; });
    const resume = new Promise(resolve => { finish = resolve; });
    const pending = transaction(db, 'readwrite', async () => { begin(); await resume; }).catch(() => {});
    await started; db.close();
    let rejected = false;
    const read = localOwner(db).catch(() => { rejected = true; });
    await new Promise(resolve => setTimeout(resolve, 0));
    const rejectedWhileDraining = rejected;
    finish(); await Promise.all([pending, read]); return rejectedWhileDraining;
  }, alice), true);
});

test('health reads and exports honor a permission revoked from another unlocked tab', async t => {
  const context = await browser.newContext(); t.after(() => context.close());
  const a = await openTab(context), b = await openTab(context);
  await a.evaluate(async credentials => {
    const {createAppPersistence} = await import('/src/data/app-persistence.js');
    const {db} = await accounts.register(credentials);
    window.service = await createAppPersistence({db, legacyStorage: null});
    await service.health.saveSleep(service.ownerId, {date: '2026-10-17', totalMinutes: 397});
  }, alice);
  const countBefore = await b.evaluate(async credentials => {
    const {createAppPersistence} = await import('/src/data/app-persistence.js');
    const {db} = await accounts.signIn(credentials);
    window.service = await createAppPersistence({db, legacyStorage: null});
    return (await service.health.exportPrivate(service.ownerId, ['sleep'])).records.length;
  }, alice);
  assert.equal(countBefore, 1);
  await a.evaluate(() => service.health.setPermission(service.ownerId, 'sleep', false));
  const current = await b.evaluate(() => service.health.read(service.ownerId));
  assert.equal(current.permissions.sleep, false);
  assert.deepEqual(current.records, []);
  await assert.rejects(b.evaluate(() => service.health.exportPrivate(service.ownerId, ['sleep'])), /sueño/i);
  await assert.rejects(b.evaluate(() => service.health.setPermission(service.ownerId, 'sleep', true)), /revision changed/i);
  assert.equal(await a.evaluate(async () => (await service.health.read(service.ownerId)).permissions.sleep), false);
});

test('locking waits for a pending health permission change', async t => {
  const context = await browser.newContext(); t.after(() => context.close());
  const page = await openTab(context);
  const enabled = await page.evaluate(async credentials => {
    const {createAppPersistence} = await import('/src/data/app-persistence.js');
    const {db} = await accounts.register(credentials);
    const service = await createAppPersistence({db, legacyStorage: null});
    const changing = service.health.setPermission(service.ownerId, 'sleep', false);
    await service.flush();
    await service.close();
    await changing;
    const reopened = await accounts.signIn(credentials);
    const restored = await createAppPersistence({db: reopened.db, legacyStorage: null});
    const {permissions} = await restored.health.read(restored.ownerId);
    await restored.close();
    return permissions.sleep;
  }, alice);
  assert.equal(enabled, false);
});

test('a changed ciphertext fails authentication before a repository handle is issued', async t => {
  const context = await browser.newContext(); t.after(() => context.close());
  const page = await openTab(context);
  await page.evaluate(async credentials => {
    const {db, account} = await accounts.register(credentials); db.close();
    const registry = await requestResult(indexedDB.open('xgym-local-accounts-v1'));
    await transaction(registry, 'readwrite', async tx => {
      const store = tx.objectStore('vaults');
      const sealed = await requestResult(store.get(account.id));
      new Uint8Array(sealed.ciphertext)[0] ^= 1;
      await requestResult(store.put(sealed));
    }, ['vaults']);
    registry.close();
  }, alice);
  await assert.rejects(page.evaluate(credentials => accounts.signIn(credentials), alice), /contraseña/);
});
