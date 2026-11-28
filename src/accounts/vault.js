import {requestResult, transaction} from '../data/database.js';
import {validateJSON} from '../domain/model.js';

const encoder = new TextEncoder();
const decoder = new TextDecoder();
const keyPaths = {
  entities: ['ownerId', 'collection', 'id'],
  events: ['ownerId', 'id'],
  queue: ['ownerId', 'id'],
  meta: ['ownerId', 'key'],
};

export function initialSnapshot(ownerId) {
  const identity = {ownerId: '__device__', key: 'identity', value: {ownerId, type: 'local', accountId: ownerId}};
  return {entities: {}, events: {}, queue: {}, meta: {[JSON.stringify(['__device__', 'identity'])]: identity}};
}

function algorithm(account, generation, iv) {
  const additionalData = encoder.encode(JSON.stringify(['xgym-vault-v1', account.id, account.name, generation]));
  return {name: 'AES-GCM', iv, additionalData};
}

export async function sealSnapshot(crypto, key, account, generation, snapshot) {
  const iv = crypto.getRandomValues(new Uint8Array(12));
  const ciphertext = await crypto.subtle.encrypt(algorithm(account, generation, iv), key, encoder.encode(JSON.stringify(snapshot)));
  return {id: account.id, generation, iv, ciphertext};
}

async function openSnapshot(crypto, key, account, sealed) {
  if (!sealed || sealed.id !== account.id) throw new Error('No se ha encontrado el almacén de la cuenta.');
  const plain = await crypto.subtle.decrypt(algorithm(account, sealed.generation, sealed.iv), key, sealed.ciphertext);
  return JSON.parse(decoder.decode(plain));
}

// Private repository records are JSON and use compound string keys. Expose only
// the four store operations used by the repository, detaching all return values.
async function runWork(snapshot, owner, mode, stores, work, assertUnlocked) {
  let active = true, dirty = false;
  function assertActive() {
    assertUnlocked();
    if (!active) throw new Error('La transacción ya ha terminado.');
  }
  function assertWrite(key) {
    assertActive();
    if (mode !== 'readwrite') throw new Error('La transacción es de solo lectura.');
    if (key[0] !== owner) throw new Error('Owner mismatch');
    dirty = true;
  }
  function objectStore(name) {
    assertActive();
    if (!Object.hasOwn(keyPaths, name) || !stores.includes(name)) throw new Error('Almacén fuera de la transacción.');
    const fields = keyPaths[name];
    function encodeKey(key) {
      if (!Array.isArray(key) || key.length !== fields.length || !key.every(part => typeof part === 'string')) throw new TypeError('Invalid record key');
      return JSON.stringify(key);
    }
    return {
      get(key) { assertActive(); return Promise.resolve(structuredClone(snapshot[name][encodeKey(key)])); },
      getAll() {
        assertActive();
        const ordered = Object.values(snapshot[name]).sort((left, right) => {
          for (const field of fields) {
            if (left[field] < right[field]) return -1;
            if (left[field] > right[field]) return 1;
          }
          return 0;
        });
        return Promise.resolve(structuredClone(ordered));
      },
      put(record) {
        const key = fields.map(field => record[field]);
        assertWrite(key); snapshot[name][encodeKey(key)] = validateJSON(record);
        return Promise.resolve(key);
      },
      delete(key) { assertWrite(key); delete snapshot[name][encodeKey(key)]; return Promise.resolve(); },
    };
  }
  try {
    const result = await work({objectStore});
    assertActive();
    return {result, dirty};
  } finally { active = false; snapshot = null; }
}

export async function unlockVault(registry, crypto, key, account, sealed) {
  account = {...account};
  // Authenticate before the caller can receive a repository handle.
  await openSnapshot(crypto, key, account, sealed);
  let pending = Promise.resolve();
  function assertUnlocked() {
    if (!key) throw new Error('La cuenta está bloqueada.');
  }
  function close() { key = null; registry.close(); }
  registry.onversionchange = close;

  async function execute(mode, work, stores) {
    assertUnlocked();
    if (mode !== 'readwrite' && mode !== 'readonly') throw new TypeError('Invalid transaction mode');
    const current = await transaction(registry, 'readonly', tx => requestResult(tx.objectStore('vaults').get(account.id)), ['vaults']);
    assertUnlocked();
    const snapshot = await openSnapshot(crypto, key, account, current);
    const {result, dirty} = await runWork(snapshot, account.id, mode, stores, work, assertUnlocked);
    if (dirty) {
      const next = await sealSnapshot(crypto, key, account, current.generation + 1, snapshot);
      // Crypto must finish outside native IDB transactions. Comparing and
      // replacing inside one transaction also protects independent browser tabs.
      assertUnlocked();
      await transaction(registry, 'readwrite', async tx => {
        const store = tx.objectStore('vaults');
        const latest = await requestResult(store.get(account.id));
        assertUnlocked();
        if (latest?.generation !== current.generation) throw new Error('La cuenta ha cambiado en otra pestaña.');
        await requestResult(store.put(next));
      }, ['vaults']);
    }
    return result;
  }
  return {
    close,
    async runTransaction(mode, work, stores) {
      assertUnlocked();
      const result = pending.then(() => execute(mode, work, stores));
      pending = result.then(() => {}, () => {});
      return result;
    },
  };
}
