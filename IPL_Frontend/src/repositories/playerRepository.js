import { STORAGE_KEYS } from '../storage/storageKeys.js';
import { createStorageManager } from '../storage/storageManager.js';
import { StorageError, STORAGE_ERROR_CODES } from '../storage/storageErrors.js';
import { validateCollection, validateMeta, validatePlayerRecord, validateTeamRecord } from '../storage/storageSchema.js';
import { createIdGenerator } from '../storage/idGenerator.js';
import { nowIso, toPublicPlayer, toPublicTeam } from '../domain/normalization.js';
import { applyPlayerUpdate, validatePlayerForCreate, validatePlayerForUpdate } from '../domain/playerRules.js';

function normalizeEmail(email) {
  return typeof email === 'string' ? email.trim().toLowerCase() : null;
}

function assertUniqueEmail(players, email, ignorePlayerId = null) {
  const normalized = normalizeEmail(email);
  if (!normalized) return;
  const conflict = players.find((p) => normalizeEmail(p.email) === normalized && p.playerId !== ignorePlayerId);
  if (conflict) {
    throw new StorageError('A player with this email already exists.', 'DUPLICATE_EMAIL');
  }
}

function requireTeamIfPresent(teams, teamId) {
  if (teamId === null || teamId === undefined) return null;
  const team = teams.find((t) => t.teamId === teamId) || null;
  if (!team) {
    throw new StorageError(`Team not found with id: ${teamId}`, 'TEAM_NOT_FOUND');
  }
  return team;
}

export function createPlayerRepository(options = {}) {
  const manager = options.storageManager || createStorageManager({ storage: options.storage });
  const ids = options.idGenerator || createIdGenerator({ storageManager: manager, now: options.now });
  const now = options.now || (() => new Date().toISOString());

  function readPlayers() {
    const players = manager.read(STORAGE_KEYS.PLAYERS, { fallback: [] });
    const errors = validateCollection('players', players, validatePlayerRecord);
    if (errors.length) throw new StorageError(errors[0], STORAGE_ERROR_CODES.SCHEMA_INVALID);
    return players;
  }

  function readTeams() {
    const teams = manager.read(STORAGE_KEYS.TEAMS, { fallback: [] });
    const errors = validateCollection('teams', teams, validateTeamRecord);
    if (errors.length) throw new StorageError(errors[0], STORAGE_ERROR_CODES.SCHEMA_INVALID);
    return teams;
  }

  function writePlayers(players) {
    manager.write(STORAGE_KEYS.PLAYERS, players, { validator: (v) => validateCollection('players', v, validatePlayerRecord) });
    return players;
  }

  function compose(player) {
    if (!player) return null;
    const teams = readTeams();
    const team = player.teamId ? teams.find((t) => t.teamId === player.teamId) || null : null;
    return toPublicPlayer(player, team);
  }

  function findAll() {
    const players = readPlayers().slice().sort((a, b) => a.playerId - b.playerId);
    const teams = readTeams();
    return players.map((p) => toPublicPlayer(p, p.teamId ? teams.find((t) => t.teamId === p.teamId) || null : null));
  }

  function findById(id) {
    const playerId = Number(id);
    const player = readPlayers().find((p) => p.playerId === playerId) || null;
    return compose(player);
  }

  function findRecordById(id) {
    const playerId = Number(id);
    return readPlayers().find((p) => p.playerId === playerId) || null;
  }

  function findByEmail(email) {
    const normalized = normalizeEmail(email);
    if (!normalized) return null;
    const player = readPlayers().find((p) => normalizeEmail(p.email) === normalized) || null;
    return compose(player);
  }

  function existsByEmail(email, ignorePlayerId = null) {
    const normalized = normalizeEmail(email);
    if (!normalized) return false;
    return readPlayers().some((p) => normalizeEmail(p.email) === normalized && p.playerId !== ignorePlayerId);
  }

  function insert(input, options2 = {}) {
    const data = validatePlayerForCreate(input);
    const players = readPlayers();
    const teams = readTeams();
    assertUniqueEmail(players, data.email);
    const team = requireTeamIfPresent(teams, data.teamId ?? null);
    const timestamp = nowIso(now());
    const record = {
      playerId: ids.nextPlayerId(),
      playerName: data.playerName,
      playerRole: data.playerRole,
      jerseyNo: data.jerseyNo,
      age: data.age,
      email: data.email ?? null,
      passwordHash: options2.passwordHash ?? null,
      teamId: team ? team.teamId : null,
      modifiedCount: 0,
      createdOn: timestamp,
      updatedOn: timestamp,
      createdBy: options2.actor ?? data.email ?? 'system',
      updatedBy: options2.actor ?? data.email ?? 'system',
    };
    const next = [...players, record];
    writePlayers(next);
    return toPublicPlayer(record, team);
  }

  function update(input, options2 = {}) {
    const patch = validatePlayerForUpdate(input);
    const players = readPlayers();
    const teams = readTeams();
    const index = players.findIndex((p) => p.playerId === patch.playerId);
    if (index === -1) {
      throw new StorageError('Invalid player id', 'PLAYER_NOT_FOUND');
    }
    if (Object.prototype.hasOwnProperty.call(patch, 'email') && patch.email) {
      assertUniqueEmail(players, patch.email, patch.playerId);
    }
    const existing = players[index];
    const nextTeamId = Object.prototype.hasOwnProperty.call(patch, 'teamId') ? (patch.teamId ?? null) : existing.teamId;
    const team = requireTeamIfPresent(teams, nextTeamId);
    const updated = {
      ...applyPlayerUpdate(existing, patch),
      teamId: nextTeamId,
      modifiedCount: Number.isInteger(existing.modifiedCount) ? existing.modifiedCount + 1 : 1,
      updatedOn: nowIso(now()),
      updatedBy: options2.actor ?? existing.updatedBy ?? 'system',
    };
    if (Object.prototype.hasOwnProperty.call(options2, 'passwordHash')) {
      updated.passwordHash = options2.passwordHash;
    }
    const nextPlayers = players.slice();
    nextPlayers[index] = updated;
    writePlayers(nextPlayers);
    return toPublicPlayer(updated, team);
  }

  function remove(id) {
    const playerId = Number(id);
    const players = readPlayers();
    const index = players.findIndex((p) => p.playerId === playerId);
    if (index === -1) {
      throw new StorageError('Player not exist or wrong id', 'PLAYER_NOT_FOUND');
    }
    const next = players.slice();
    next.splice(index, 1);
    writePlayers(next);
    return `Player deleted having id: ${playerId}`;
  }

  function removeAll() {
    writePlayers([]);
    return 'All Players are deleted';
  }

  function count() {
    return readPlayers().length;
  }

  return {
    findAll,
    findById,
    findRecordById,
    findByEmail,
    existsByEmail,
    insert,
    update,
    delete: remove,
    deleteAll: removeAll,
    count,
  };
}
