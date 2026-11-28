import {requestResult, transaction} from '../data/database.js';
import {initialSnapshot, sealSnapshot, unlockVault} from './vault.js';

const databaseName = 'xgym-local-accounts-v1';
const encoder = new TextEncoder();
const credentialsError = () => new Error('Nombre de cuenta o contraseña incorrectos.');

function openRegistry(indexedDB) {
  return new Promise((resolve, reject) => {
    if (!indexedDB) throw new Error('Este navegador no dispone de IndexedDB.');
    const request = indexedDB.open(databaseName, 1);
    request.onupgradeneeded = () => {
      request.result.createObjectStore('accounts', {keyPath: 'lookup'});
      request.result.createObjectStore('vaults', {keyPath: 'id'});
    };
    request.onerror = () => reject(request.error);
    request.onblocked = () => {
      request.onsuccess = () => request.result.close();
      reject(new Error('Cierra las otras pestañas de xGym para actualizar las cuentas.'));
    };
    request.onsuccess = () => {
      const db = request.result;
      db.onversionchange = () => db.close();
      resolve(db);
    };
  });
}

async function deriveKey(crypto, password, salt) {
  if (!crypto?.subtle) throw new Error('El acceso a cuentas locales requiere HTTPS o localhost.');
  const passwordKey = await crypto.subtle.importKey('raw', encoder.encode(password), 'PBKDF2', false, ['deriveKey']);
  return crypto.subtle.deriveKey({name: 'PBKDF2', hash: 'SHA-256', salt, iterations: 600_000},
    passwordKey, {name: 'AES-GCM', length: 256}, false, ['encrypt', 'decrypt']);
}

function normalizeName(value) {
  if (typeof value !== 'string' || !value.normalize('NFKC').trim()) throw new Error('Escribe un nombre de cuenta.');
  return value.normalize('NFKC').trim();
}

export function createLocalAccounts({indexedDB = globalThis.indexedDB, crypto = globalThis.crypto} = {}) {
  return {
    async list() {
      const db = await openRegistry(indexedDB);
      try {
        const rows = await transaction(db, 'readonly', tx => requestResult(tx.objectStore('accounts').getAll()), ['accounts']);
        return rows.map(({id, name}) => ({id, name}));
      } finally { db.close(); }
    },
    async register({name, password}) {
      name = normalizeName(name);
      if (typeof password !== 'string' || password.length < 8) throw new Error('Usa una contraseña de al menos 8 caracteres.');
      if (!crypto?.subtle) throw new Error('El acceso a cuentas locales requiere HTTPS o localhost.');
      const salt = crypto.getRandomValues(new Uint8Array(16));
      const key = await deriveKey(crypto, password, salt);
      const account = {id: `local:${crypto.randomUUID()}`, name};
      const sealed = await sealSnapshot(crypto, key, account, 0, initialSnapshot(account.id));
      const db = await openRegistry(indexedDB);
      try {
        await transaction(db, 'readwrite', async tx => {
          await requestResult(tx.objectStore('accounts').add({...account, lookup: name.toLowerCase(), salt}));
          await requestResult(tx.objectStore('vaults').add(sealed));
        }, ['accounts', 'vaults']);
        return {account, db: await unlockVault(db, crypto, key, account, sealed)};
      } catch (error) {
        db.close();
        if (error.name === 'ConstraintError') throw new Error('Ya existe una cuenta con ese nombre.');
        throw error;
      }
    },
    async signIn({name, password}) {
      const lookup = normalizeName(name).toLowerCase();
      if (typeof password !== 'string' || !password.length) throw credentialsError();
      const db = await openRegistry(indexedDB);
      try {
        const row = await transaction(db, 'readonly', tx => requestResult(tx.objectStore('accounts').get(lookup)), ['accounts']);
        if (!row) throw credentialsError();
        const account = {id: row.id, name: row.name};
        const key = await deriveKey(crypto, password, row.salt);
        const sealed = await transaction(db, 'readonly', tx => requestResult(tx.objectStore('vaults').get(row.id)), ['vaults']);
        return {account, db: await unlockVault(db, crypto, key, account, sealed)};
      } catch (error) {
        db.close();
        if (error.name === 'OperationError') throw credentialsError();
        throw error;
      }
    },
  };
}
