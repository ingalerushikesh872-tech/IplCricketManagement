import test from 'node:test';
import assert from 'node:assert/strict';
import { createStorageManager } from '../storage/storageManager.js';
import { createStorageInitializer } from '../storage/storageInitializer.js';
import { STORAGE_KEYS } from '../storage/storageKeys.js';

function createMemoryStorage(seed = {}) {
  const map = new Map(Object.entries(seed));
  return {
    getItem(key) { return map.has(key) ? map.get(key) : null; },
    setItem(key, value) { map.set(String(key), String(value)); },
    removeItem(key) { map.delete(String(key)); },
    clear() { map.clear(); },
    key(index) { return Array.from(map.keys())[index] ?? null; },
    get length() { return map.size; },
    _map: map,
  };
}

test('initializer creates missing keys without touching unrelated localStorage keys', () => {
  const storage = createMemoryStorage({ 'unrelated.key': 'keep-me' });
  const manager = createStorageManager({ storage });
  const init = createStorageInitializer({ storageManager: manager, now: () => '2026-01-01T00:00:00.000Z' });

  const result = init.initialize();

  assert.equal(storage.getItem('unrelated.key'), 'keep-me');
  assert.equal(result.createdMeta, true);
  assert.equal(result.createdSeedMarker, true);
  assert.deepEqual(JSON.parse(storage.getItem(STORAGE_KEYS.ADMINS)), []);
  assert.deepEqual(JSON.parse(storage.getItem(STORAGE_KEYS.PLAYERS)), []);
  assert.deepEqual(JSON.parse(storage.getItem(STORAGE_KEYS.TEAMS)), []);
  const meta = JSON.parse(storage.getItem(STORAGE_KEYS.META));
  assert.equal(meta.schemaVersion, 1);
  assert.equal(meta.counters.nextPlayerId, 1111);
  assert.equal(meta.counters.nextTeamId, 1);
  assert.equal(meta.counters.nextAdminId, 1);
});

test('initializer does not overwrite existing collections or reset counters', () => {
  const storage = createMemoryStorage({
    [STORAGE_KEYS.PLAYERS]: JSON.stringify([{ playerId: 1200, playerName: 'A', playerRole: 'Batsman', jerseyNo: 7, age: 25, email: 'a@x.com', passwordHash: null, teamId: null, modifiedCount: 0, createdOn: null, updatedOn: null, createdBy: null, updatedBy: null }]),
    [STORAGE_KEYS.TEAMS]: JSON.stringify([{ teamId: 5, teamName: 'T', teamOwner: 'O', teamCaptain: 'C', modifiedCount: 0, createdOn: null, updatedOn: null, createdBy: null, updatedBy: null }]),
    [STORAGE_KEYS.ADMINS]: JSON.stringify([{ adminId: 9, name: 'Admin', email: 'admin@x.com', passwordHash: 'hash', createdOn: null, updatedOn: null }]),
    [STORAGE_KEYS.SEED_APPLIED]: JSON.stringify({ seeded: true, seedVersion: 1, seededAt: '2026-01-01T00:00:00.000Z' }),
  });
  const manager = createStorageManager({ storage });
  const init = createStorageInitializer({ storageManager: manager, now: () => '2026-02-01T00:00:00.000Z' });

  const result = init.initialize();

  const players = JSON.parse(storage.getItem(STORAGE_KEYS.PLAYERS));
  const teams = JSON.parse(storage.getItem(STORAGE_KEYS.TEAMS));
  const admins = JSON.parse(storage.getItem(STORAGE_KEYS.ADMINS));
  assert.equal(players.length, 1);
  assert.equal(players[0].playerId, 1200);
  assert.equal(teams[0].teamId, 5);
  assert.equal(admins[0].adminId, 9);
  assert.equal(result.createdMeta, true); // meta was missing but collections existed
  assert.equal(result.createdSeedMarker, false);
  assert.equal(result.meta.counters.nextPlayerId, 1201);
  assert.equal(result.meta.counters.nextTeamId, 6);
  assert.equal(result.meta.counters.nextAdminId, 10);
});

test('initializer is non-destructive when seed marker already exists (no reseed)', () => {
  const storage = createMemoryStorage({
    [STORAGE_KEYS.META]: JSON.stringify({ schemaVersion: 1, app: 'cricket-management-system', createdAt: '2026-01-01T00:00:00.000Z', updatedAt: '2026-01-01T00:00:00.000Z', counters: { nextPlayerId: 1111, nextTeamId: 1, nextAdminId: 1 } }),
    [STORAGE_KEYS.ADMINS]: JSON.stringify([]),
    [STORAGE_KEYS.PLAYERS]: JSON.stringify([]),
    [STORAGE_KEYS.TEAMS]: JSON.stringify([]),
    [STORAGE_KEYS.SEED_APPLIED]: JSON.stringify({ seeded: true, seedVersion: 1, seededAt: '2026-01-01T00:00:00.000Z' }),
  });
  const manager = createStorageManager({ storage });
  const init = createStorageInitializer({ storageManager: manager, now: () => '2026-03-01T00:00:00.000Z' });

  init.initialize();
  init.initialize();

  assert.deepEqual(JSON.parse(storage.getItem(STORAGE_KEYS.PLAYERS)), []);
  assert.deepEqual(JSON.parse(storage.getItem(STORAGE_KEYS.TEAMS)), []);
  assert.deepEqual(JSON.parse(storage.getItem(STORAGE_KEYS.ADMINS)), []);
  assert.equal(JSON.parse(storage.getItem(STORAGE_KEYS.SEED_APPLIED)).seededAt, '2026-01-01T00:00:00.000Z');
});

test('initializer fails on corrupted existing JSON without overwriting it', () => {
  const storage = createMemoryStorage({
    [STORAGE_KEYS.PLAYERS]: '{not-json',
  });
  const manager = createStorageManager({ storage });
  const init = createStorageInitializer({ storageManager: manager });

  assert.throws(() => init.initialize(), (err) => {
    assert.equal(err.code, 'STORAGE_INVALID_JSON');
    return true;
  });
  assert.equal(storage.getItem(STORAGE_KEYS.PLAYERS), '{not-json');
});
