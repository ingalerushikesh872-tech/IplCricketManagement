import { STORAGE_KEYS } from './storageKeys.js';
import { createStorageManager } from './storageManager.js';
import { STORAGE_ERROR_CODES, StorageError } from './storageErrors.js';
import {
  ADMIN_ID_START,
  PLAYER_ID_START,
  TEAM_ID_START,
  isPlainObject,
  validateMeta,
} from './storageSchema.js';

function normalizeCounter(value, floor) {
  const n = Number(value);
  if (!Number.isInteger(n) || n < floor) return floor;
  return n;
}

export function createIdGenerator(options = {}) {
  const manager = options.storageManager || createStorageManager({ storage: options.storage });
  const now = options.now || (() => new Date().toISOString());

  function reserveNext(counterName, floor) {
    const meta = manager.read(STORAGE_KEYS.META, { validator: validateMeta });
    if (!isPlainObject(meta) || !isPlainObject(meta.counters)) {
      throw new StorageError('Storage meta is missing or invalid. Initialize storage before generating IDs.', STORAGE_ERROR_CODES.SCHEMA_INVALID);
    }
    const current = normalizeCounter(meta.counters[counterName], floor);
    const nextMeta = {
      ...meta,
      updatedAt: now(),
      counters: {
        ...meta.counters,
        [counterName]: current + 1,
      },
    };
    // Persist increment before returning the ID so a crash cannot reuse it.
    manager.write(STORAGE_KEYS.META, nextMeta, { validator: validateMeta });
    return current;
  }

  return {
    nextPlayerId() {
      return reserveNext('nextPlayerId', PLAYER_ID_START);
    },
    nextTeamId() {
      return reserveNext('nextTeamId', TEAM_ID_START);
    },
    nextAdminId() {
      return reserveNext('nextAdminId', ADMIN_ID_START);
    },
    peekCounters() {
      const meta = manager.read(STORAGE_KEYS.META, { validator: validateMeta });
      return { ...(meta?.counters || {}) };
    },
  };
}
