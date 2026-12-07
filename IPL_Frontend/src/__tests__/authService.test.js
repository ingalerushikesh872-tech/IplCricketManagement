import test from 'node:test';
import assert from 'node:assert/strict';
import { createStorageManager } from '../storage/storageManager.js';
import { initializeStorage } from '../storage/storageInitializer.js';
import { createAuthService } from '../services/authService.js';
import { STORAGE_KEYS } from '../storage/storageKeys.js';

function createMemoryStorage() {
  const map = new Map();
  return {
    getItem(key) { return map.has(key) ? map.get(key) : null; },
    setItem(key, value) { map.set(String(key), String(value)); },
    removeItem(key) { map.delete(String(key)); },
    clear() { map.clear(); },
    key(index) { return Array.from(map.keys())[index] ?? null; },
    get length() { return map.size; },
    dump() { return new Map(map); },
  };
}

async function setup() {
  const storage = createMemoryStorage();
  const storageManager = createStorageManager({ storage });
  initializeStorage({ storageManager, now: () => '2026-01-01T00:00:00.000Z' });
  const auth = createAuthService({ storageManager, now: () => '2026-01-01T00:00:00.000Z' });
  return { storage, storageManager, auth };
}

test('password hashing uses salt and verifies correctly without exposing plaintext', async () => {
  const { hashPassword, verifyPassword, serializePasswordRecord } = await import('../services/passwordAuth.js');
  const a = await hashPassword('Secret123!');
  const b = await hashPassword('Secret123!');
  assert.notEqual(a.salt, b.salt);
  assert.notEqual(a.hash, b.hash);
  assert.equal(await verifyPassword('Secret123!', a), true);
  assert.equal(await verifyPassword('wrong', a), false);
  const serialized = serializePasswordRecord(a);
  assert.equal(serialized.includes('Secret123!'), false);
});

test('player signup stores PBKDF2 hash, enforces unique email, and returns safe response', async () => {
  const { storage, auth } = await setup();
  const user = await auth.signup({
    playerName: 'Rohit',
    email: 'Rohit@X.com',
    password: 'Secret123!',
    playerRole: 'Batsman',
    jerseyNo: 45,
    age: 36,
  });

  assert.equal(user.role, 'PLAYER');
  assert.equal(user.email, 'rohit@x.com');
  assert.equal('passwordHash' in user, false);
  assert.equal('password' in user, false);

  const players = JSON.parse(storage.getItem(STORAGE_KEYS.PLAYERS));
  assert.equal(players.length, 1);
  assert.match(players[0].passwordHash, /"algorithm":"PBKDF2-SHA-256"/);
  assert.equal(players[0].passwordHash.includes('Secret123!'), false);

  await assert.rejects(
    () => auth.signup({ playerName: 'R2', email: 'rohit@x.com', password: 'Secret123!', playerRole: 'Bowler', jerseyNo: 1, age: 20 }),
    (err) => err.status === 409,
  );
});

test('player login succeeds for valid credentials and rejects invalid password', async () => {
  const { auth } = await setup();
  await auth.signup({ playerName: 'A', email: 'a@x.com', password: 'Secret123!', playerRole: 'Batsman', jerseyNo: 1, age: 20 });

  const loggedIn = await auth.playerLogin({ email: 'A@X.COM', password: 'Secret123!' });
  assert.equal(loggedIn.role, 'PLAYER');
  assert.equal(loggedIn.email, 'a@x.com');

  await assert.rejects(() => auth.playerLogin({ email: 'a@x.com', password: 'bad' }), (err) => err.status === 401);
});

test('admin login provisions default admin on first run only with verified default credentials', async () => {
  const { storage, auth } = await setup();

  // Wrong password + default email must NOT create an admin record.
  await assert.rejects(() => auth.adminLogin({ email: 'darshan@gmail.com', password: 'wrong-password' }), (err) => err.status === 401);
  assert.equal(JSON.parse(storage.getItem(STORAGE_KEYS.ADMINS)).length, 0);

  const admin = await auth.adminLogin({ email: 'darshan@gmail.com', password: 'darshan' });
  assert.equal(admin.role, 'ADMIN');
  assert.equal(admin.email, 'darshan@gmail.com');

  const admins = JSON.parse(storage.getItem(STORAGE_KEYS.ADMINS));
  assert.equal(admins.length, 1);
  assert.match(admins[0].passwordHash, /PBKDF2-SHA-256/);
  assert.equal(admins[0].passwordHash.includes('darshan'), false);

  await auth.adminLogin({ email: 'DARSHAN@GMAIL.COM', password: 'darshan' });
  const adminsAfter = JSON.parse(storage.getItem(STORAGE_KEYS.ADMINS));
  assert.equal(adminsAfter.length, 1);
});

test('existing admin is not overwritten and wrong password is rejected after provisioning', async () => {
  const { storage, auth } = await setup();
  await auth.adminLogin({ email: 'darshan@gmail.com', password: 'darshan' });
  const before = JSON.parse(storage.getItem(STORAGE_KEYS.ADMINS))[0];

  await assert.rejects(() => auth.adminLogin({ email: 'darshan@gmail.com', password: 'darshanx' }), (err) => err.status === 401);
  const after = JSON.parse(storage.getItem(STORAGE_KEYS.ADMINS))[0];
  assert.deepEqual(after, before);
});

test('invalid role/session is rejected and logout clears session', async () => {
  const { storage, auth } = await setup();
  const admin = await auth.adminLogin({ email: 'darshan@gmail.com', password: 'darshan' });
  const session = auth.createSession(admin);
  assert.equal(session.role, 'ADMIN');
  assert.equal(session.user.email, 'darshan@gmail.com');

  const raw = JSON.parse(storage.getItem(STORAGE_KEYS.SESSION));
  assert.deepEqual(Object.keys(raw).sort(), ['email', 'loggedInAt', 'name', 'role', 'userId']);
  assert.equal('token' in raw, false);
  assert.equal('passwordHash' in raw, false);

  auth.logout();
  assert.equal(storage.getItem(STORAGE_KEYS.SESSION), null);
  assert.equal(auth.getSession(), null);
});

test('session restoration validates referenced user and clears invalid session', async () => {
  const { storage, auth } = await setup();
  await auth.signup({ playerName: 'A', email: 'a@x.com', password: 'Secret123!', playerRole: 'Batsman', jerseyNo: 1, age: 20 });
  const player = await auth.playerLogin({ email: 'a@x.com', password: 'Secret123!' });
  auth.createSession(player);

  const restored = auth.getSession();
  assert.equal(restored.role, 'PLAYER');
  assert.equal(restored.user.playerId, 1111);

  // Tamper session to invalid role/user mismatch.
  storage.setItem(STORAGE_KEYS.SESSION, JSON.stringify({ userId: 1111, role: 'ADMIN', email: 'a@x.com', name: 'A', loggedInAt: '2026-01-01T00:00:00.000Z' }));
  assert.equal(auth.getSession(), null);
  assert.equal(storage.getItem(STORAGE_KEYS.SESSION), null);
});

test('ordinary player account cannot obtain admin login or admin session role', async () => {
  const { storage, auth } = await setup();
  await auth.signup({ playerName: 'P', email: 'p@x.com', password: 'Secret123!', playerRole: 'Batsman', jerseyNo: 1, age: 20 });

  // Admin login must not accept player credentials.
  await assert.rejects(() => auth.adminLogin({ email: 'p@x.com', password: 'Secret123!' }), (err) => err.status === 401);

  // A player session remains PLAYER role.
  const player = await auth.playerLogin({ email: 'p@x.com', password: 'Secret123!' });
  const session = auth.createSession(player);
  assert.equal(session.role, 'PLAYER');
  assert.equal(session.user.role, 'PLAYER');
  assert.equal('adminId' in session.user, false);
  assert.equal(JSON.parse(storage.getItem(STORAGE_KEYS.ADMINS)).length, 0);
});

test('legacy non-PBKDF2 password hash is not overwritten or accepted as PBKDF2', async () => {
  const { storage, storageManager, auth } = await setup();
  // Simulate legacy backend bcrypt hash record.
  const players = [{
    playerId: 1111, playerName: 'Legacy', playerRole: 'Batsman', jerseyNo: 1, age: 20,
    email: 'legacy@x.com', passwordHash: '$2a$10$not-a-browser-pbkdf2-hash', teamId: null,
    modifiedCount: 0, createdOn: null, updatedOn: null, createdBy: null, updatedBy: null
  }];
  storage.setItem(STORAGE_KEYS.PLAYERS, JSON.stringify(players));
  storageManager.read(STORAGE_KEYS.PLAYERS); // ensure readable

  await assert.rejects(() => auth.playerLogin({ email: 'legacy@x.com', password: 'anything' }), (err) => err.status === 401);
  const after = JSON.parse(storage.getItem(STORAGE_KEYS.PLAYERS))[0];
  assert.equal(after.passwordHash, '$2a$10$not-a-browser-pbkdf2-hash');
});


