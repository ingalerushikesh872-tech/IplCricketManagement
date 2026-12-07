import { STORAGE_KEYS } from './storageKeys.js';
import { createStorageManager } from './storageManager.js';
import { StorageError, STORAGE_ERROR_CODES } from './storageErrors.js';
import {
  ADMIN_ID_START,
  createDefaultMeta,
  PLAYER_ID_START,
  TEAM_ID_START,
  validateAdminRecord,
  validateCollection,
  validateMeta,
  validatePlayerRecord,
  validateSeedMarker,
  validateTeamRecord,
} from './storageSchema.js';
import { createSeedMarker, SEED_VERSION } from './seedData.js';

function maxId(records, idField) {
  return records.reduce((max, record) => {
    const value = record?.[idField];
    return Number.isInteger(value) && value > max ? value : max;
  }, 0);
}

function ensureCounterFloor(meta) {
  const next = { ...createDefaultMeta(meta?.createdAt), ...meta, counters: { ...(meta?.counters || {}) } };
  next.counters.nextPlayerId = Math.max(PLAYER_ID_START, Number(next.counters.nextPlayerId) || PLAYER_ID_START);
  next.counters.nextTeamId = Math.max(TEAM_ID_START, Number(next.counters.nextTeamId) || TEAM_ID_START);
  next.counters.nextAdminId = Math.max(ADMIN_ID_START, Number(next.counters.nextAdminId) || ADMIN_ID_START);
  return next;
}

export function createStorageInitializer(options = {}) {
  const manager = options.storageManager || createStorageManager({ storage: options.storage });
  const now = options.now || (() => new Date().toISOString());

  function readCollection(key, validator, name) {
    const value = manager.read(key, { fallback: [] });
    const errors = validateCollection(name, value, validator);
    if (errors.length > 0) {
      throw new StorageError(`Stored ${name} collection is invalid: ${errors[0]}`, STORAGE_ERROR_CODES.SCHEMA_INVALID);
    }
    return value;
  }

  function ensureMeta() {
    const admins = readCollection(STORAGE_KEYS.ADMINS, validateAdminRecord, 'admins');
    const players = readCollection(STORAGE_KEYS.PLAYERS, validatePlayerRecord, 'players');
    const teams = readCollection(STORAGE_KEYS.TEAMS, validateTeamRecord, 'teams');

    const existingMeta = manager.read(STORAGE_KEYS.META);
    if (existingMeta !== null) {
      const errors = validateMeta(existingMeta);
      if (errors.length > 0) {
        throw new StorageError(`Stored meta is invalid: ${errors[0]}`, STORAGE_ERROR_CODES.SCHEMA_INVALID);
      }
      const floor = ensureCounterFloor(existingMeta);
      // Preserve counters above existing records; never reset below known IDs.
      floor.counters.nextPlayerId = Math.max(floor.counters.nextPlayerId, maxId(players, 'playerId') + 1, PLAYER_ID_START);
      floor.counters.nextTeamId = Math.max(floor.counters.nextTeamId, maxId(teams, 'teamId') + 1, TEAM_ID_START);
      floor.counters.nextAdminId = Math.max(floor.counters.nextAdminId, maxId(admins, 'adminId') + 1, ADMIN_ID_START);
      if (JSON.stringify(floor) !== JSON.stringify(existingMeta)) {
        floor.updatedAt = now();
        manager.write(STORAGE_KEYS.META, floor, { validator: validateMeta });
      }
      return { meta: floor, admins, players, teams, created: false };
    }

    const timestamp = now();
    const meta = createDefaultMeta(timestamp);
    meta.counters.nextPlayerId = Math.max(PLAYER_ID_START, maxId(players, 'playerId') + 1);
    meta.counters.nextTeamId = Math.max(TEAM_ID_START, maxId(teams, 'teamId') + 1);
    meta.counters.nextAdminId = Math.max(ADMIN_ID_START, maxId(admins, 'adminId') + 1);

    // Only create missing keys. Never overwrite existing collections.
    const entries = [];
    if (!manager.has(STORAGE_KEYS.META)) entries.push({ key: STORAGE_KEYS.META, value: meta, validator: validateMeta });
    if (!manager.has(STORAGE_KEYS.ADMINS)) entries.push({ key: STORAGE_KEYS.ADMINS, value: [], validator: (v) => validateCollection('admins', v, validateAdminRecord) });
    if (!manager.has(STORAGE_KEYS.PLAYERS)) entries.push({ key: STORAGE_KEYS.PLAYERS, value: [], validator: (v) => validateCollection('players', v, validatePlayerRecord) });
    if (!manager.has(STORAGE_KEYS.TEAMS)) entries.push({ key: STORAGE_KEYS.TEAMS, value: [], validator: (v) => validateCollection('teams', v, validateTeamRecord) });
    if (entries.length > 0) manager.transact(entries);

    return { meta: manager.read(STORAGE_KEYS.META, { validator: validateMeta }), admins, players, teams, created: true };
  }

  function ensureSeedMarker() {
    const existing = manager.read(STORAGE_KEYS.SEED_APPLIED);
    if (existing !== null) {
      const errors = validateSeedMarker(existing);
      if (errors.length > 0) {
        throw new StorageError(`Stored seed marker is invalid: ${errors[0]}`, STORAGE_ERROR_CODES.SCHEMA_INVALID);
      }
      return { seedMarker: existing, created: false };
    }

    const marker = createSeedMarker(now());
    // Marker means "seed evaluation ran for this schema version". It does not
    // imply dummy data was inserted. This prevents re-seeding after user deletions.
    manager.write(STORAGE_KEYS.SEED_APPLIED, marker, { validator: validateSeedMarker });
    return { seedMarker: marker, created: true };
  }

  function initialize() {
    const metaResult = ensureMeta();
    const seedResult = ensureSeedMarker();
    return {
      schemaVersion: metaResult.meta.schemaVersion,
      meta: metaResult.meta,
      seedMarker: seedResult.seedMarker,
      createdMeta: metaResult.created,
      createdSeedMarker: seedResult.created,
      seedVersion: SEED_VERSION,
    };
  }

  return {
    initialize,
    ensureMeta,
    ensureSeedMarker,
  };
}

export function initializeStorage(options = {}) {
  return createStorageInitializer(options).initialize();
}
