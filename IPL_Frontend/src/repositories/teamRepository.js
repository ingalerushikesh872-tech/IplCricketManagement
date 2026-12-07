import { STORAGE_KEYS } from '../storage/storageKeys.js';
import { createStorageManager } from '../storage/storageManager.js';
import { StorageError, STORAGE_ERROR_CODES } from '../storage/storageErrors.js';
import { validateCollection, validatePlayerRecord, validateTeamRecord } from '../storage/storageSchema.js';
import { createIdGenerator } from '../storage/idGenerator.js';
import { nowIso, toPublicTeam } from '../domain/normalization.js';
import { applyTeamUpdate, validateTeamForCreate, validateTeamForUpdate } from '../domain/teamRules.js';

export function createTeamRepository(options = {}) {
  const manager = options.storageManager || createStorageManager({ storage: options.storage });
  const ids = options.idGenerator || createIdGenerator({ storageManager: manager, now: options.now });
  const now = options.now || (() => new Date().toISOString());

  function readTeams() {
    const teams = manager.read(STORAGE_KEYS.TEAMS, { fallback: [] });
    const errors = validateCollection('teams', teams, validateTeamRecord);
    if (errors.length) throw new StorageError(errors[0], STORAGE_ERROR_CODES.SCHEMA_INVALID);
    return teams;
  }

  function readPlayers() {
    const players = manager.read(STORAGE_KEYS.PLAYERS, { fallback: [] });
    const errors = validateCollection('players', players, validatePlayerRecord);
    if (errors.length) throw new StorageError(errors[0], STORAGE_ERROR_CODES.SCHEMA_INVALID);
    return players;
  }

  function writeTeams(teams) {
    manager.write(STORAGE_KEYS.TEAMS, teams, { validator: (v) => validateCollection('teams', v, validateTeamRecord) });
    return teams;
  }

  function writePlayers(players) {
    manager.write(STORAGE_KEYS.PLAYERS, players, { validator: (v) => validateCollection('players', v, validatePlayerRecord) });
    return players;
  }

  function findAll() {
    return readTeams().slice().sort((a, b) => a.teamId - b.teamId).map(toPublicTeam);
  }

  function findById(id) {
    const teamId = Number(id);
    const team = readTeams().find((t) => t.teamId === teamId) || null;
    return toPublicTeam(team);
  }

  function findRecordById(id) {
    const teamId = Number(id);
    return readTeams().find((t) => t.teamId === teamId) || null;
  }

  function insert(input, options2 = {}) {
    const data = validateTeamForCreate(input);
    const teams = readTeams();
    const timestamp = nowIso(now());
    const record = {
      teamId: ids.nextTeamId(),
      teamName: data.teamName,
      teamOwner: data.teamOwner,
      teamCaptain: data.teamCaptain,
      modifiedCount: 0,
      createdOn: timestamp,
      updatedOn: timestamp,
      createdBy: options2.actor ?? 'system',
      updatedBy: options2.actor ?? 'system',
    };
    writeTeams([...teams, record]);
    return toPublicTeam(record);
  }

  function update(input, options2 = {}) {
    const patch = validateTeamForUpdate(input);
    const teams = readTeams();
    const index = teams.findIndex((t) => t.teamId === patch.teamId);
    if (index === -1) {
      throw new StorageError('Team not found with id : ' + patch.teamId, 'TEAM_NOT_FOUND');
    }
    const existing = teams[index];
    const updated = {
      ...applyTeamUpdate(existing, patch),
      modifiedCount: Number.isInteger(existing.modifiedCount) ? existing.modifiedCount + 1 : 1,
      updatedOn: nowIso(now()),
      updatedBy: options2.actor ?? existing.updatedBy ?? 'system',
    };
    const next = teams.slice();
    next[index] = updated;
    writeTeams(next);
    return toPublicTeam(updated);
  }

  function remove(id) {
    const teamId = Number(id);
    const teams = readTeams();
    const index = teams.findIndex((t) => t.teamId === teamId);
    if (index === -1) {
      throw new StorageError(`Team not found with id : ${teamId}`, 'TEAM_NOT_FOUND');
    }

    // Preserve backend behavior: unassign players before deleting team.
    const players = readPlayers();
    let changed = false;
    const nextPlayers = players.map((p) => {
      if (p.teamId !== teamId) return p;
      changed = true;
      return { ...p, teamId: null, updatedOn: nowIso(now()), updatedBy: 'system' };
    });
    const nextTeams = teams.slice();
    nextTeams.splice(index, 1);

    // Write players first; if teams write fails, player unassignment is still safe.
    if (changed) writePlayers(nextPlayers);
    writeTeams(nextTeams);
    return `Team deleted successfully with id : ${teamId}`;
  }

  function removeAll() {
    const players = readPlayers();
    const changed = players.some((p) => p.teamId !== null && p.teamId !== undefined);
    if (changed) {
      const timestamp = nowIso(now());
      writePlayers(players.map((p) => (p.teamId == null ? p : { ...p, teamId: null, updatedOn: timestamp, updatedBy: 'system' })));
    }
    writeTeams([]);
    return 'All teams deleted successfully.';
  }

  function count() {
    return readTeams().length;
  }

  return {
    findAll,
    findById,
    findRecordById,
    insert,
    update,
    delete: remove,
    deleteAll: removeAll,
    count,
  };
}
