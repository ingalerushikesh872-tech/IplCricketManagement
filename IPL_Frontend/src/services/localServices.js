import { createStorageManager } from '../storage/storageManager.js';
import { initializeStorage } from '../storage/storageInitializer.js';
import { createIdGenerator } from '../storage/idGenerator.js';
import { createPlayerRepository } from '../repositories/playerRepository.js';
import { createTeamRepository } from '../repositories/teamRepository.js';
import { createUserRepository } from '../repositories/userRepository.js';
import { toServiceError } from './serviceErrors.js';
import { normalizePlayerInput } from '../domain/normalization.js';
import { normalizeTeamInput } from '../domain/normalization.js';
import { hashPassword, serializePasswordRecord } from './passwordAuth.js';
import { validatePassword } from '../utils/passwordPolicy.js';

// Shared singleton services for the browser app. Tests should create their own
// instances by passing an in-memory storage manager.
let browserManager;

function getManager() {
  if (!browserManager) browserManager = createStorageManager();
  return browserManager;
}

export function initializeLocalServices(options = {}) {
  const manager = options.storageManager || getManager();
  return initializeStorage({ storageManager: manager, now: options.now });
}

function getRepos(options = {}) {
  const manager = options.storageManager || getManager();
  if (options.ensureInitialized !== false) {
    initializeStorage({ storageManager: manager, now: options.now });
  }
  const ids = options.idGenerator || createIdGenerator({ storageManager: manager, now: options.now });
  return {
    manager,
    players: createPlayerRepository({ storageManager: manager, idGenerator: ids, now: options.now }),
    teams: createTeamRepository({ storageManager: manager, idGenerator: ids, now: options.now }),
    users: createUserRepository({ storageManager: manager, idGenerator: ids, now: options.now }),
  };
}

function withErrors(fn, fallbackMessage) {
  try {
    return fn();
  } catch (error) {
    throw toServiceError(error, fallbackMessage);
  }
}

async function withErrorsAsync(fn, fallbackMessage) {
  try {
    return await fn();
  } catch (error) {
    throw toServiceError(error, fallbackMessage);
  }
}

function assertTeamExists(teamsRepo, teamId) {
  if (teamId === null || teamId === undefined) return null;
  const team = teamsRepo.findById(teamId);
  if (!team) {
    const err = new Error(`Invalid team id`);
    err.code = 'TEAM_NOT_FOUND';
    throw err;
  }
  return team;
}

export function createPlayerService(options = {}) {
  function repos() {
    return getRepos(options);
  }

  return {
    findAll() {
      return withErrors(() => repos().players.findAll(), 'Failed to load players');
    },

    find(id) {
      return withErrors(() => {
        const player = repos().players.findById(id);
        if (!player) {
          const err = new Error('Invalid player id');
          err.code = 'PLAYER_NOT_FOUND';
          throw err;
        }
        return player;
      }, 'Failed to load player');
    },

    async register(body) {
      return await withErrorsAsync(async () => {
        const { players, teams } = repos();
        const normalized = normalizePlayerInput(body || {});
        if (normalized.teamId !== null && normalized.teamId !== undefined) {
          assertTeamExists(teams, normalized.teamId);
        }
        let passwordHash;
        if (Object.prototype.hasOwnProperty.call(body || {}, 'password') && body.password) {
          const issue = validatePassword(body.password);
          if (issue) {
            const err = new Error(issue);
            err.name = 'ValidationError';
            err.status = 400;
            throw err;
          }
          passwordHash = serializePasswordRecord(await hashPassword(body.password));
        }
        return players.insert(
          { ...body, team: normalized.teamId ? { teamId: normalized.teamId } : undefined },
          { actor: body?.email || 'system', passwordHash },
        );
      }, 'Failed to register player');
    },

    async registerAll(body) {
      return await withErrorsAsync(async () => {
        const list = Array.isArray(body) ? body : [];
        // Validate all first for atomic-ish behavior (no partial writes).
        const { players, teams } = repos();
        const normalizedList = list.map((item) => normalizePlayerInput(item || {}));
        normalizedList.forEach((n) => {
          if (n.teamId !== null && n.teamId !== undefined) assertTeamExists(teams, n.teamId);
        });
        const emails = new Set();
        for (const n of normalizedList) {
          if (n.email) {
            const key = n.email.toLowerCase();
            if (emails.has(key)) {
              const err = new Error('A player with this email already exists.');
              err.code = 'DUPLICATE_EMAIL';
              throw err;
            }
            emails.add(key);
          }
        }
        const result = [];
        for (const item of list) {
          const n = normalizePlayerInput(item || {});
          let passwordHash;
          if (Object.prototype.hasOwnProperty.call(item || {}, 'password') && item.password) {
            const issue = validatePassword(item.password);
            if (issue) {
              const err = new Error(issue);
              err.name = 'ValidationError';
              err.status = 400;
              throw err;
            }
            passwordHash = serializePasswordRecord(await hashPassword(item.password));
          }
          result.push(players.insert({ ...item, team: n.teamId ? { teamId: n.teamId } : undefined }, { actor: item?.email || 'system', passwordHash }));
        }
        return result;
      }, 'Failed to register players');
    },

    async update(body) {
      return await withErrorsAsync(async () => {
        const { players, teams } = repos();
        const normalized = normalizePlayerInput(body || {});
        if (Object.prototype.hasOwnProperty.call(normalized, 'teamId') && normalized.teamId !== null && normalized.teamId !== undefined) {
          assertTeamExists(teams, normalized.teamId);
        }
        const payload = { ...body, playerId: normalized.playerId };
        if (Object.prototype.hasOwnProperty.call(normalized, 'teamId')) {
          payload.team = normalized.teamId ? { teamId: normalized.teamId } : null;
        }
        const options2 = { actor: body?.email || 'system' };
        if (Object.prototype.hasOwnProperty.call(body || {}, 'password') && body.password) {
          const issue = validatePassword(body.password);
          if (issue) {
            const err = new Error(issue);
            err.name = 'ValidationError';
            err.status = 400;
            throw err;
          }
          options2.passwordHash = serializePasswordRecord(await hashPassword(body.password));
        }
        return players.update(payload, options2);
      }, 'Failed to update player');
    },

    remove(id) {
      return withErrors(() => repos().players.delete(id), 'Failed to delete player');
    },

    removeAll() {
      return withErrors(() => repos().players.deleteAll(), 'Failed to delete players');
    },
  };
}

export function createTeamService(options = {}) {
  function repos() {
    return getRepos(options);
  }

  return {
    findAll() {
      return withErrors(() => repos().teams.findAll(), 'Failed to load teams');
    },

    find(id) {
      return withErrors(() => {
        const team = repos().teams.findById(id);
        if (!team) {
          const err = new Error(`Team not found with id : ${id}`);
          err.code = 'TEAM_NOT_FOUND';
          throw err;
        }
        return team;
      }, 'Failed to load team');
    },

    register(body) {
      return withErrors(() => {
        const normalized = normalizeTeamInput(body || {});
        return repos().teams.insert(normalized, { actor: 'system' });
      }, 'Failed to register team');
    },

    registerAll(body) {
      return withErrors(() => {
        const list = Array.isArray(body) ? body : [];
        // Validate all before writing.
        list.forEach((item) => normalizeTeamInput(item || {}));
        const { teams } = repos();
        return list.map((item) => teams.insert(normalizeTeamInput(item || {}), { actor: 'system' }));
      }, 'Failed to register teams');
    },

    update(body) {
      return withErrors(() => {
        const normalized = normalizeTeamInput(body || {});
        return repos().teams.update(normalized, { actor: 'system' });
      }, 'Failed to update team');
    },

    remove(id) {
      return withErrors(() => repos().teams.delete(id), 'Failed to delete team');
    },

    removeAll() {
      return withErrors(() => repos().teams.deleteAll(), 'Failed to delete teams');
    },
  };
}

export function createDashboardService(options = {}) {
  const players = options.playerService || createPlayerService(options);
  const teams = options.teamService || createTeamService(options);

  return {
    async getSummary() {
      const [playerList, teamList] = await Promise.all([players.findAll(), teams.findAll()]);
      const safePlayers = Array.isArray(playerList) ? playerList : [];
      const safeTeams = Array.isArray(teamList) ? teamList : [];
      const unassigned = safePlayers.filter((p) => !p?.team?.teamId).length;
      // Preserve shape compatible with existing dashboard consumers.
      return {
        players: safePlayers,
        teams: safeTeams,
        counts: {
          players: safePlayers.length,
          teams: safeTeams.length,
          unassigned,
        },
        unassigned,
      };
    },
  };
}

export const playerService = createPlayerService();
export const teamService = createTeamService();
export const dashboardService = createDashboardService({ playerService, teamService });





