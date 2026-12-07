import test from 'node:test';
import assert from 'node:assert/strict';
import { createStorageManager } from '../storage/storageManager.js';
import { STORAGE_KEYS } from '../storage/storageKeys.js';
import { createDefaultMeta, validateMeta } from '../storage/storageSchema.js';

function createMemoryStorage() {
  const map = new Map();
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

test('storageManager read/write round trip', () => {
  const storage = createMemoryStorage();
  const manager = createStorageManager({ storage });
  const meta = createDefaultMeta('2026-01-01T00:00:00.000Z');
  manager.write(STORAGE_KEYS.META, meta, { validator: validateMeta });
  const read = manager.read(STORAGE_KEYS.META, { validator: validateMeta });
  assert.deepEqual(read, meta);
});

test('storageManager returns null/fallback for missing key', () => {
  const storage = createMemoryStorage();
  const manager = createStorageManager({ storage });
  assert.equal(manager.read('missing'), null);
  assert.deepEqual(manager.read('missing', { fallback: [] }), []);
  assert.equal(manager.read('missing', { fallback: () => ({ ok: true }) }).ok, true);
});

test('storageManager does not overwrite invalid JSON and reports error', () => {
  const storage = createMemoryStorage();
  storage.setItem(STORAGE_KEYS.META, '{broken json');
  const manager = createStorageManager({ storage });
  assert.throws(() => manager.read(STORAGE_KEYS.META, { validator: validateMeta }), (err) => {
    assert.equal(err.name, 'StorageError');
    assert.equal(err.code, 'STORAGE_INVALID_JSON');
    return true;
  });
  // Original corrupted value remains untouched.
  assert.equal(storage.getItem(STORAGE_KEYS.META), '{broken json');
});

test('storageManager schema validation failure', () => {
  const storage = createMemoryStorage();
  const manager = createStorageManager({ storage });
  storage.setItem(STORAGE_KEYS.META, JSON.stringify({ schemaVersion: 999 }));
  assert.throws(() => manager.read(STORAGE_KEYS.META, { validator: validateMeta }), (err) => {
    assert.equal(err.code, 'STORAGE_SCHEMA_INVALID');
    return true;
  });
});

test('storageManager transact writes multiple keys atomically and rolls back on failure', () => {
  const storage = createMemoryStorage();
  const manager = createStorageManager({ storage });
  const original = createDefaultMeta('2026-01-01T00:00:00.000Z');
  manager.write(STORAGE_KEYS.META, original, { validator: validateMeta });

  const badStorage = createMemoryStorage();
  // Pre-seed existing key.
  badStorage.setItem(STORAGE_KEYS.META, JSON.stringify(original));
  let setCount = 0;
  const flaky = {
    getItem: (k) => badStorage.getItem(k),
    removeItem: (k) => badStorage.removeItem(k),
    setItem: (k, v) => {
      setCount += 1;
      if (setCount === 2) throw new Error('disk full');
      return badStorage.setItem(k, v);
    },
  };
  const flakyManager = createStorageManager({ storage: flaky });
  assert.throws(() => flakyManager.transact([
    { key: STORAGE_KEYS.TEAMS, value: [] },
    { key: STORAGE_KEYS.META, value: { ...original, updatedAt: '2026-02-01T00:00:00.000Z' }, validator: validateMeta },
  ]));

  // META should be rolled back to original; TEAMS should not exist.
  assert.equal(badStorage.getItem(STORAGE_KEYS.TEAMS), null);
  assert.deepEqual(JSON.parse(badStorage.getItem(STORAGE_KEYS.META)), original);
});

test('storageManager reports unavailable storage', () => {
  const manager = createStorageManager({ storage: null });
  assert.equal(manager.available(), false);
  assert.throws(() => manager.read('x'), (err) => {
    assert.equal(err.code, 'STORAGE_UNAVAILABLE');
    return true;
  });
});
