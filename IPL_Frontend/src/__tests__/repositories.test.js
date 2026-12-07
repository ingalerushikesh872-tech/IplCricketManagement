import test from 'node:test';
import assert from 'node:assert/strict';
import { createStorageManager } from '../storage/storageManager.js';
import { initializeStorage } from '../storage/storageInitializer.js';
import { createIdGenerator } from '../storage/idGenerator.js';
import { createPlayerRepository } from '../repositories/playerRepository.js';
import { createTeamRepository } from '../repositories/teamRepository.js';
import { createUserRepository } from '../repositories/userRepository.js';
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
  };
}

function setup() {
  const storage = createMemoryStorage();
  const manager = createStorageManager({ storage });
  initializeStorage({ storageManager: manager, now: () => '2026-01-01T00:00:00.000Z' });
  const ids = createIdGenerator({ storageManager: manager, now: () => '2026-01-01T00:00:00.000Z' });
  return {
    storage,
    manager,
    players: createPlayerRepository({ storageManager: manager, idGenerator: ids, now: () => '2026-01-01T00:00:00.000Z' }),
    teams: createTeamRepository({ storageManager: manager, idGenerator: ids, now: () => '2026-01-01T00:00:00.000Z' }),
    users: createUserRepository({ storageManager: manager, idGenerator: ids, now: () => '2026-01-01T00:00:00.000Z' }),
  };
}

test('ID generator starts at 1111 for players and does not reuse IDs after deletion', () => {
  const { players, manager } = setup();
  const p1 = players.insert({ playerName: 'A', playerRole: 'Batsman', jerseyNo: 1, age: 20, email: 'a@x.com' });
  const p2 = players.insert({ playerName: 'B', playerRole: 'Bowler', jerseyNo: 2, age: 21, email: 'b@x.com' });
  assert.equal(p1.playerId, 1111);
  assert.equal(p2.playerId, 1112);

  players.delete(p2.playerId);
  const p3 = players.insert({ playerName: 'C', playerRole: 'Bowler', jerseyNo: 3, age: 22, email: 'c@x.com' });
  assert.equal(p3.playerId, 1113);

  const meta = manager.read(STORAGE_KEYS.META);
  assert.equal(meta.counters.nextPlayerId, 1114);
});

test('team and admin IDs remain unique and monotonic', () => {
  const { teams, users } = setup();
  const t1 = teams.insert({ teamName: 'T1', teamOwner: 'O1', teamCaptain: 'C1' });
  const t2 = teams.insert({ teamName: 'T2', teamOwner: 'O2', teamCaptain: 'C2' });
  assert.equal(t1.teamId, 1);
  assert.equal(t2.teamId, 2);

  const a1 = users.insert({ name: 'Admin', email: 'admin@x.com', passwordHash: 'hash' });
  assert.equal(a1.adminId, 1);
});

test('player repository CRUD and team relationship composition', () => {
  const { players, teams } = setup();
  const team = teams.insert({ teamName: 'MI', teamOwner: 'Owner', teamCaptain: 'Cap' });
  const created = players.insert({ playerName: 'Rohit', playerRole: 'Batsman', jerseyNo: 45, age: 36, email: 'rohit@x.com', team: { teamId: team.teamId } });

  assert.equal(created.team.teamId, team.teamId);
  const found = players.findById(created.playerId);
  assert.equal(found.playerName, 'Rohit');
  assert.equal(found.team.teamName, 'MI');

  const updated = players.update({ playerId: created.playerId, age: 37, team: { teamId: team.teamId } });
  assert.equal(updated.age, 37);
  assert.equal(updated.team.teamId, team.teamId);

  const all = players.findAll();
  assert.equal(all.length, 1);
  assert.equal(players.count(), 1);

  const msg = players.delete(created.playerId);
  assert.match(msg, /Player deleted having id/);
  assert.equal(players.findById(created.playerId), null);
});

test('unique email constraint is enforced case-insensitively', () => {
  const { players } = setup();
  players.insert({ playerName: 'A', playerRole: 'Batsman', jerseyNo: 1, age: 20, email: 'User@X.com' });
  assert.throws(() => players.insert({ playerName: 'B', playerRole: 'Bowler', jerseyNo: 2, age: 21, email: 'user@x.com' }), (err) => {
    assert.equal(err.code, 'DUPLICATE_EMAIL');
    return true;
  });
});

test('team deletion unassigns players (relationship integrity)', () => {
  const { players, teams } = setup();
  const team = teams.insert({ teamName: 'CSK', teamOwner: 'Owner', teamCaptain: 'Cap' });
  const p = players.insert({ playerName: 'MSD', playerRole: 'Wicket-keeper', jerseyNo: 7, age: 42, email: 'msd@x.com', team: { teamId: team.teamId } });

  teams.delete(team.teamId);
  const after = players.findById(p.playerId);
  assert.equal(after.team, null);
});

test('deleteAll teams unassigns all players and clears teams', () => {
  const { players, teams } = setup();
  const t1 = teams.insert({ teamName: 'T1', teamOwner: 'O1', teamCaptain: 'C1' });
  const t2 = teams.insert({ teamName: 'T2', teamOwner: 'O2', teamCaptain: 'C2' });
  players.insert({ playerName: 'A', playerRole: 'Batsman', jerseyNo: 1, age: 20, email: 'a@x.com', team: { teamId: t1.teamId } });
  players.insert({ playerName: 'B', playerRole: 'Bowler', jerseyNo: 2, age: 21, email: 'b@x.com', team: { teamId: t2.teamId } });

  const msg = teams.deleteAll();
  assert.match(msg, /All teams deleted successfully/);
  assert.equal(teams.count(), 0);
  const allPlayers = players.findAll();
  assert.ok(allPlayers.every((p) => p.team === null));
});

test('user repository enforces unique admin email and required password hash', () => {
  const { users } = setup();
  users.insert({ name: 'Admin', email: 'Admin@X.com', passwordHash: 'hash1' });
  assert.throws(() => users.insert({ name: 'Admin2', email: 'admin@x.com', passwordHash: 'hash2' }), (err) => {
    assert.equal(err.code, 'DUPLICATE_EMAIL');
    return true;
  });
  assert.throws(() => users.insert({ name: 'NoPass', email: 'nopass@x.com' }), (err) => {
    assert.equal(err.code, 'STORAGE_SCHEMA_INVALID');
    return true;
  });
});
