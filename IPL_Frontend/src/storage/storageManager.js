import { isStorageError, StorageError, STORAGE_ERROR_CODES } from './storageErrors.js';

function getStorage(storage) {
  if (storage) return storage;
  if (typeof globalThis !== 'undefined' && globalThis.localStorage) return globalThis.localStorage;
  return null;
}

function ensureAvailable(storage) {
  const store = getStorage(storage);
  if (!store) {
    throw new StorageError('LocalStorage is not available in this environment.', STORAGE_ERROR_CODES.UNAVAILABLE);
  }
  // Probe to detect disabled/quota/security restrictions.
  const probeKey = '__ipl_storage_probe__';
  try {
    store.setItem(probeKey, '1');
    store.removeItem(probeKey);
  } catch (error) {
    throw new StorageError('LocalStorage is not available or not writable.', STORAGE_ERROR_CODES.UNAVAILABLE, error);
  }
  return store;
}

function parseJson(raw, key) {
  try {
    return JSON.parse(raw);
  } catch (error) {
    throw new StorageError(
      `Stored JSON for "${key}" is invalid. Existing data was not overwritten.`,
      STORAGE_ERROR_CODES.INVALID_JSON,
      error,
    );
  }
}

function assertValid(key, value, validator) {
  if (typeof validator !== 'function') return value;
  const errors = validator(value);
  if (Array.isArray(errors) && errors.length > 0) {
    throw new StorageError(
      `Stored data for "${key}" failed schema validation: ${errors[0]}`,
      STORAGE_ERROR_CODES.SCHEMA_INVALID,
    );
  }
  if (errors === false) {
    throw new StorageError(`Stored data for "${key}" failed schema validation.`, STORAGE_ERROR_CODES.SCHEMA_INVALID);
  }
  return value;
}

export function createStorageManager(options = {}) {
  const storage = getStorage(options.storage);

  function available() {
    try {
      ensureAvailable(storage);
      return true;
    } catch {
      return false;
    }
  }

  function has(key) {
    const store = ensureAvailable(storage);
    try {
      return store.getItem(key) !== null;
    } catch (error) {
      throw new StorageError(`Failed to read key "${key}".`, STORAGE_ERROR_CODES.READ_FAILED, error);
    }
  }

  function getRaw(key) {
    const store = ensureAvailable(storage);
    try {
      return store.getItem(key);
    } catch (error) {
      throw new StorageError(`Failed to read key "${key}".`, STORAGE_ERROR_CODES.READ_FAILED, error);
    }
  }

  function read(key, { validator, fallback } = {}) {
    const store = ensureAvailable(storage);
    let raw;
    try {
      raw = store.getItem(key);
    } catch (error) {
      throw new StorageError(`Failed to read key "${key}".`, STORAGE_ERROR_CODES.READ_FAILED, error);
    }
    if (raw === null) {
      if (fallback === undefined) return null;
      return typeof fallback === 'function' ? fallback() : fallback;
    }
    const parsed = parseJson(raw, key);
    return assertValid(key, parsed, validator);
  }

  function write(key, value, { validator } = {}) {
    const store = ensureAvailable(storage);
    assertValid(key, value, validator);
    let serialized;
    try {
      serialized = JSON.stringify(value);
    } catch (error) {
      throw new StorageError(`Failed to serialize value for "${key}".`, STORAGE_ERROR_CODES.WRITE_FAILED, error);
    }
    try {
      store.setItem(key, serialized);
    } catch (error) {
      throw new StorageError(`Failed to write key "${key}". Existing data was left unchanged where possible.`, STORAGE_ERROR_CODES.WRITE_FAILED, error);
    }
    return value;
  }

  function remove(key) {
    const store = ensureAvailable(storage);
    try {
      store.removeItem(key);
    } catch (error) {
      throw new StorageError(`Failed to remove key "${key}".`, STORAGE_ERROR_CODES.WRITE_FAILED, error);
    }
  }

  // Applies multiple writes after validating all entries. Rolls back keys that
  // existed before this transaction if a later write fails. Does not clear
  // unrelated keys and does not delete pre-existing keys unless explicitly set.
  function transact(entries) {
    const store = ensureAvailable(storage);
    if (!Array.isArray(entries) || entries.length === 0) return [];

    const prepared = entries.map((entry) => {
      if (!entry || typeof entry.key !== 'string') {
        throw new StorageError('Transaction entry must have a string key.', STORAGE_ERROR_CODES.WRITE_FAILED);
      }
      assertValid(entry.key, entry.value, entry.validator);
      let serialized;
      try {
        serialized = JSON.stringify(entry.value);
      } catch (error) {
        throw new StorageError(`Failed to serialize value for "${entry.key}".`, STORAGE_ERROR_CODES.WRITE_FAILED, error);
      }
      return { ...entry, serialized };
    });

    const snapshots = new Map();
    for (const entry of prepared) {
      if (snapshots.has(entry.key)) continue;
      try {
        snapshots.set(entry.key, { existed: store.getItem(entry.key) !== null, raw: store.getItem(entry.key) });
      } catch (error) {
        throw new StorageError(`Failed to read key "${entry.key}" before transaction.`, STORAGE_ERROR_CODES.READ_FAILED, error);
      }
    }

    const written = [];
    try {
      for (const entry of prepared) {
        store.setItem(entry.key, entry.serialized);
        written.push(entry.key);
      }
    } catch (error) {
      // Best-effort rollback for keys touched in this transaction.
      for (let i = written.length - 1; i >= 0; i -= 1) {
        const key = written[i];
        const snapshot = snapshots.get(key);
        try {
          if (!snapshot || !snapshot.existed) {
            store.removeItem(key);
          } else {
            store.setItem(key, snapshot.raw);
          }
        } catch {
          // Rollback is best effort; original write error is surfaced below.
        }
      }
      throw new StorageError('Failed to write storage transaction. Existing data was not intentionally cleared.', STORAGE_ERROR_CODES.WRITE_FAILED, error);
    }

    return prepared.map((entry) => entry.value);
  }

  return {
    available,
    has,
    getRaw,
    read,
    write,
    remove,
    transact,
  };
}

export const storageManager = createStorageManager();

export function isStorageAvailable(storage) {
  return createStorageManager({ storage }).available();
}
