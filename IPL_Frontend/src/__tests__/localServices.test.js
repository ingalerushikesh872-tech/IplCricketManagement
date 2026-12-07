import test from 'node:test';
import assert from 'node:assert/strict';
import { createStorageManager } from '../storage/storageManager.js';
import { initializeStorage } from '../storage/storageInitializer.js';
import { createPlayerService, createTeamService, createDashboardService } from '../services/localServices.js';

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
  const storageManager = createStorageManager({ storage });
  initializeStorage({ storageManager, now: () => '2026-01-01T00:00:00.000Z' });
  const playerService = createPlayerService({ storageManager, now: () => '2026-01-01T00:00:00.000Z' });
  const teamService = createTeamService({ storageManager, now: () => '2026-01-01T00:00:00.000Z' });
  const dashboardService = createDashboardService({ playerService, teamService });
  return { storage, storageManager, playerService, teamService, dashboardService };
}

test('team service CRUD returns UI-compatible shapes', async () => {
  const { teamService } = setup();
  const created = await teamService.register({ teamName: 'MI', teamOwner: 'Owner', teamCaptain: 'Cap' });
  assert.deepEqual(Object.keys(created).sort(), ['teamCaptain', 'teamId', 'teamName', 'teamOwner']);
  assert.equal(created.teamId, 1);

  const found = await teamService.find(1);
  assert.equal(found.teamName, 'MI');
  const all = await teamService.findAll();
  assert.equal(all.length, 1);

  const updated = await teamService.update({ teamId: 1, teamName: 'MI2', teamOwner: 'O2', teamCaptain: 'C2' });
  assert.equal(updated.teamName, 'MI2');

  const msg = await teamService.remove(1);
  assert.match(msg, /Team deleted successfully/);
});

test('player service CRUD preserves response shape and team relationship', async () => {
  const { playerService, teamService } = setup();
  const team = await teamService.register({ teamName: 'CSK', teamOwner: 'Owner', teamCaptain: 'Cap' });
  const player = await playerService.register({
    playerName: 'Rohit',
    playerRole: 'Batsman',
    jerseyNo: 45,
    age: 36,
    email: 'rohit@x.com',
    team: { teamId: team.teamId },
  });

  assert.equal(player.playerId, 1111);
  assert.equal(player.team.teamId, team.teamId);
  assert.equal(player.team.teamName, 'CSK');
  assert.equal('passwordHash' in player, false);

  const all = await playerService.findAll();
  assert.equal(all.length, 1);
  assert.equal(all[0].team.teamName, 'CSK');

  const updated = await playerService.update({ playerId: 1111, age: 37, team: { teamId: team.teamId } });
  assert.equal(updated.age, 37);
  assert.equal(updated.team.teamId, team.teamId);
});

test('player update keeps existing team when team omitted (profile/admin update compatibility)', async () => {
  const { playerService, teamService } = setup();
  const team = await teamService.register({ teamName: 'RCB', teamOwner: 'O', teamCaptain: 'C' });
  await playerService.register({ playerName: 'A', playerRole: 'Batsman', jerseyNo: 1, age: 20, team: { teamId: team.teamId } });

  const updated = await playerService.update({ playerId: 1111, playerName: 'A2', playerRole: 'Batsman', jerseyNo: 1, age: 21 });
  assert.equal(updated.team.teamId, team.teamId);
  assert.equal(updated.playerName, 'A2');
});

test('registerAll and duplicate email validation', async () => {
  const { playerService } = setup();
  const saved = await playerService.registerAll([
    { playerName: 'A', playerRole: 'Batsman', jerseyNo: 1, age: 20, email: 'a@x.com' },
    { playerName: 'B', playerRole: 'Bowler', jerseyNo: 2, age: 21 },
  ]);
  assert.equal(saved.length, 2);
  assert.equal(saved[0].playerId, 1111);
  assert.equal(saved[1].playerId, 1112);

  await assert.rejects(
    () => playerService.register({ playerName: 'C', playerRole: 'Bowler', jerseyNo: 3, age: 22, email: 'A@X.COM' }),
    (err) => err.status === 409 && /email/i.test(err.message),
  );
});

test('delete team unassigns players; deleteAll teams clears teams', async () => {
  const { playerService, teamService } = setup();
  const t1 = await teamService.register({ teamName: 'T1', teamOwner: 'O1', teamCaptain: 'C1' });
  await playerService.register({ playerName: 'A', playerRole: 'Batsman', jerseyNo: 1, age: 20, team: { teamId: t1.teamId } });

  await teamService.remove(t1.teamId);
  const player = await playerService.find(1111);
  assert.equal(player.team, null);

  const t2 = await teamService.register({ teamName: 'T2', teamOwner: 'O2', teamCaptain: 'C2' });
  await playerService.update({ playerId: 1111, team: { teamId: t2.teamId } });
  const msg = await teamService.removeAll();
  assert.match(msg, /All teams deleted successfully/);
  const after = await playerService.find(1111);
  assert.equal(after.team, null);
});

test('deleteAll players returns expected message and clears records', async () => {
  const { playerService } = setup();
  await playerService.register({ playerName: 'A', playerRole: 'Batsman', jerseyNo: 1, age: 20 });
  const msg = await playerService.removeAll();
  assert.equal(msg, 'All Players are deleted');
  assert.deepEqual(await playerService.findAll(), []);
});

test('dashboard summary returns counts and lists compatible with existing pages', async () => {
  const { playerService, teamService, dashboardService } = setup();
  const t = await teamService.register({ teamName: 'MI', teamOwner: 'O', teamCaptain: 'C' });
  await playerService.register({ playerName: 'A', playerRole: 'Batsman', jerseyNo: 1, age: 20, team: { teamId: t.teamId } });
  await playerService.register({ playerName: 'B', playerRole: 'Bowler', jerseyNo: 2, age: 21 });

  const summary = await dashboardService.getSummary();
  assert.equal(summary.counts.players, 2);
  assert.equal(summary.counts.teams, 1);
  assert.equal(summary.counts.unassigned, 1);
  assert.equal(summary.unassigned, 1);
  assert.equal(Array.isArray(summary.players), true);
  assert.equal(Array.isArray(summary.teams), true);
});


