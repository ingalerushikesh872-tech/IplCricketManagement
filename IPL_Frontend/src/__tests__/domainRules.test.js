import test from 'node:test';
import assert from 'node:assert/strict';
import { validatePlayerForCreate, validatePlayerForUpdate, applyPlayerUpdate } from '../domain/playerRules.js';
import { validateTeamForCreate, validateTeamForUpdate, applyTeamUpdate } from '../domain/teamRules.js';
import { normalizePlayerInput } from '../domain/normalization.js';

test('normalizePlayerInput trims and normalizes fields', () => {
  const normalized = normalizePlayerInput({
    playerName: '  Rohit  ',
    playerRole: '  Batsman ',
    jerseyNo: '45',
    age: '36',
    email: '  ROHIT@X.COM ',
    team: { teamId: '2' },
  });
  assert.equal(normalized.playerName, 'Rohit');
  assert.equal(normalized.playerRole, 'Batsman');
  assert.equal(normalized.jerseyNo, 45);
  assert.equal(normalized.age, 36);
  assert.equal(normalized.email, 'rohit@x.com');
  assert.equal(normalized.teamId, 2);
});

test('validatePlayerForCreate enforces required fields and formats', () => {
  assert.throws(() => validatePlayerForCreate({ playerRole: 'Batsman', jerseyNo: 1, age: 20 }), /Player name is required/);
  assert.throws(() => validatePlayerForCreate({ playerName: 'A', playerRole: 'Batsman', jerseyNo: 1, age: 20, email: 'bad' }), /valid email/);
  const ok = validatePlayerForCreate({ playerName: 'A', playerRole: 'Batsman', jerseyNo: 1, age: 20, email: 'a@x.com' });
  assert.equal(ok.playerName, 'A');
});

test('validatePlayerForUpdate allows partial updates and preserves omitted team semantics', () => {
  const patch = validatePlayerForUpdate({ playerId: 1111, age: 30 });
  assert.equal(patch.playerId, 1111);
  assert.equal(patch.age, 30);
  assert.equal(Object.prototype.hasOwnProperty.call(patch, 'teamId'), false);

  const existing = { playerId: 1111, playerName: 'A', playerRole: 'Batsman', jerseyNo: 1, age: 20, email: 'a@x.com', teamId: 5 };
  const merged = applyPlayerUpdate(existing, patch);
  assert.equal(merged.teamId, 5);
  assert.equal(merged.age, 30);
});

test('applyPlayerUpdate can explicitly unassign team when teamId is provided as null', () => {
  const existing = { playerId: 1111, playerName: 'A', playerRole: 'Batsman', jerseyNo: 1, age: 20, email: 'a@x.com', teamId: 5 };
  const patch = normalizePlayerInput({ playerId: 1111, team: null });
  const merged = applyPlayerUpdate(existing, patch);
  assert.equal(merged.teamId, null);
});

test('team validation enforces required fields and max lengths', () => {
  assert.throws(() => validateTeamForCreate({ teamName: 'MI', teamOwner: 'O' }), /Team captain is required/);
  assert.throws(() => validateTeamForCreate({ teamName: 'X'.repeat(31), teamOwner: 'O', teamCaptain: 'C' }), /at most 30/);
  const ok = validateTeamForCreate({ teamName: 'MI', teamOwner: 'Owner', teamCaptain: 'Cap' });
  assert.equal(ok.teamName, 'MI');
});

test('team update applies only provided fields', () => {
  const patch = validateTeamForUpdate({ teamId: 1, teamCaptain: 'New Cap' });
  const merged = applyTeamUpdate({ teamId: 1, teamName: 'MI', teamOwner: 'O', teamCaptain: 'Old' }, patch);
  assert.equal(merged.teamName, 'MI');
  assert.equal(merged.teamCaptain, 'New Cap');
});
