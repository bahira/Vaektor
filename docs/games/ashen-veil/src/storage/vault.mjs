// Browser-and-Node-safe progression vault (FIPS 180-4 SHA-256 tamper detection)
// and IndexedDB custom skin store with one-shot localStorage migration.

import { createComputeReceipt, sha256Hex } from '../../../../engine/exact-numerics.mjs';

export { createComputeReceipt, sha256Hex };

export const DEFAULT_VAULT_KEY = 'ashen-veil-vault-v1';
export const DEFAULT_SKIN_DB = 'ashen-veil-skins-db';
export const DEFAULT_SKIN_STORE = 'skins';
export const SKIN_SLOTS = Object.freeze(['J1', 'J2', 'J3', 'J4']);
export const SKIN_MAX_BYTES = 700 * 1024;
export const LEGACY_SKIN_PREFIX = 'ashen-veil-arena-skin-';
const VAULT_RECEIPT_KIND = 'ashen-veil-progression';

function createMemoryStorage() {
  const map = new Map();
  return {
    getItem: (k) => (map.has(k) ? map.get(k) : null),
    setItem: (k, v) => {
      map.set(String(k), String(v));
    },
    removeItem: (k) => {
      map.delete(String(k));
    },
  };
}

function resolveStorage(storage) {
  if (storage && typeof storage.getItem === 'function' && typeof storage.setItem === 'function') {
    return storage;
  }
  try {
    if (globalThis.localStorage && typeof globalThis.localStorage.getItem === 'function') {
      return globalThis.localStorage;
    }
  } catch {
    // Private browsing or blocked storage.
  }
  return createMemoryStorage();
}

export function createProgressionVault(opts = {}) {
  const key = typeof opts.key === 'string' && opts.key.trim() ? opts.key.trim() : DEFAULT_VAULT_KEY;
  const store = resolveStorage(opts.storage);

  function verify(envelope) {
    if (!envelope || typeof envelope !== 'object' || envelope.v !== 1 || !('data' in envelope) || typeof envelope.receiptSha256 !== 'string') {
      return { valid: false, tampered: true, data: null, receiptSha256: null, expectedSha256: null };
    }
    const savedAt = typeof envelope.savedAt === 'string' ? envelope.savedAt : '';
    const expected = createComputeReceipt(VAULT_RECEIPT_KIND, { v: 1, savedAt, data: envelope.data }).receiptSha256;
    const valid = expected === envelope.receiptSha256;
    return {
      valid,
      tampered: !valid,
      data: valid ? envelope.data : null,
      receiptSha256: envelope.receiptSha256,
      expectedSha256: expected,
    };
  }

  function save(data) {
    const savedAt = new Date().toISOString();
    const receipt = createComputeReceipt(VAULT_RECEIPT_KIND, { v: 1, savedAt, data });
    const envelope = {
      v: 1,
      savedAt,
      data,
      receiptSha256: receipt.receiptSha256,
    };
    try {
      store.setItem(key, JSON.stringify(envelope));
    } catch {
      return { valid: false, tampered: false, data, receiptSha256: envelope.receiptSha256, error: 'storage_write_failed' };
    }
    return {
      valid: true,
      tampered: false,
      data,
      savedAt,
      receiptSha256: envelope.receiptSha256,
    };
  }

  function load() {
    let raw = null;
    try {
      raw = store.getItem(key);
    } catch {
      return { valid: false, tampered: false, empty: true, data: null, receiptSha256: null };
    }
    if (raw === null || raw === undefined || raw === '') {
      return { valid: true, tampered: false, empty: true, data: null, receiptSha256: null };
    }
    let parsed;
    try {
      parsed = JSON.parse(raw);
    } catch {
      return { valid: false, tampered: true, empty: false, data: null, receiptSha256: null, expectedSha256: null };
    }
    const check = verify(parsed);
    return { ...check, empty: false, savedAt: parsed?.savedAt ?? null };
  }

  function clear() {
    try {
      store.removeItem?.(key);
    } catch {
      // Ignore removal failures.
    }
  }

  return { key, load, save, verify, clear };
}

function openSkinDb(dbName, storeName) {
  return new Promise((resolve, reject) => {
    const idb = globalThis.indexedDB;
    if (!idb || typeof idb.open !== 'function') {
      reject(new Error('indexedDB unavailable'));
      return;
    }
    let req;
    try {
      req = idb.open(dbName, 1);
    } catch (err) {
      reject(err);
      return;
    }
    req.onupgradeneeded = () => {
      const db = req.result;
      if (!db.objectStoreNames.contains(storeName)) {
        db.createObjectStore(storeName);
      }
    };
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error || new Error('indexedDB open failed'));
    req.onblocked = () => reject(new Error('indexedDB blocked'));
  });
}

function idbTx(db, storeName, mode, op) {
  return new Promise((resolve, reject) => {
    const tx = db.transaction(storeName, mode);
    const os = tx.objectStore(storeName);
    let req;
    try {
      req = op(os);
    } catch (err) {
      reject(err);
      return;
    }
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error || new Error('indexedDB request failed'));
  });
}

export async function migrateLegacyLocalStorageSkins(localStorageObj, skinStore = null, opts = {}) {
  const ls = localStorageObj ?? (() => {
    try {
      return globalThis.localStorage ?? null;
    } catch {
      return null;
    }
  })();
  const store = skinStore ?? createSkinStore();
  const slots = Array.isArray(opts.slots) ? opts.slots : SKIN_SLOTS;
  const prefix = typeof opts.prefix === 'string' ? opts.prefix : LEGACY_SKIN_PREFIX;
  const migrated = [];
  const skipped = [];
  const errors = [];

  if (!ls || typeof ls.getItem !== 'function') {
    return { migrated, skipped, errors };
  }

  for (const slot of slots) {
    const lsKey = `${prefix}${slot}`;
    let legacyValue = null;
    try {
      legacyValue = ls.getItem(lsKey);
    } catch (err) {
      errors.push({ slot, error: err?.message || 'read_failed' });
      continue;
    }
    if (!legacyValue) {
      skipped.push(slot);
      continue;
    }
    try {
      const existing = await store.get(slot);
      if (existing === undefined || existing === null) {
        await store.set(slot, legacyValue);
        migrated.push(slot);
      } else {
        skipped.push(slot);
      }
      ls.removeItem?.(lsKey);
    } catch (err) {
      errors.push({ slot, error: err?.message || 'migrate_failed' });
    }
  }

  return { migrated, skipped, errors };
}

export function createSkinStore(opts = {}) {
  const dbName = typeof opts.dbName === 'string' && opts.dbName.trim() ? opts.dbName.trim() : DEFAULT_SKIN_DB;
  const storeName = typeof opts.storeName === 'string' && opts.storeName.trim() ? opts.storeName.trim() : DEFAULT_SKIN_STORE;
  const memory = new Map();
  let dbPromise = null;
  let useMemory = !globalThis.indexedDB || typeof globalThis.indexedDB.open !== 'function';

  async function getDb() {
    if (useMemory) return null;
    if (!dbPromise) {
      dbPromise = openSkinDb(dbName, storeName).catch(() => {
        useMemory = true;
        return null;
      });
    }
    return dbPromise;
  }

  const store = {
    get backend() {
      return useMemory ? 'memory' : 'indexeddb';
    },
    async get(slot) {
      const db = await getDb();
      if (!db) return memory.has(slot) ? memory.get(slot) : null;
      try {
        const value = await idbTx(db, storeName, 'readonly', (os) => os.get(slot));
        return value === undefined ? null : value;
      } catch {
        useMemory = true;
        return memory.has(slot) ? memory.get(slot) : null;
      }
    },
    async set(slot, record) {
      memory.set(slot, record);
      const db = await getDb();
      if (!db) return true;
      try {
        await idbTx(db, storeName, 'readwrite', (os) => os.put(record, slot));
        return true;
      } catch {
        useMemory = true;
        return true;
      }
    },
    async delete(slot) {
      memory.delete(slot);
      const db = await getDb();
      if (!db) return true;
      try {
        await idbTx(db, storeName, 'readwrite', (os) => os.delete(slot));
        return true;
      } catch {
        useMemory = true;
        return true;
      }
    },
    async list() {
      const db = await getDb();
      if (!db) return Array.from(memory.keys());
      try {
        const keys = await idbTx(db, storeName, 'readonly', (os) => os.getAllKeys());
        return Array.isArray(keys) ? keys.map(String) : [];
      } catch {
        useMemory = true;
        return Array.from(memory.keys());
      }
    },
    async clear() {
      memory.clear();
      const db = await getDb();
      if (!db) return true;
      try {
        await idbTx(db, storeName, 'readwrite', (os) => os.clear());
        return true;
      } catch {
        useMemory = true;
        return true;
      }
    },
    async migrateLegacyLocalStorageSkins(localStorageObj, migrateOpts = {}) {
      return migrateLegacyLocalStorageSkins(localStorageObj, store, migrateOpts);
    },
  };

  return store;
}
