import { STORAGE_KEYS } from '../storage/storageKeys.js';
import { createStorageManager } from '../storage/storageManager.js';
import { initializeStorage } from '../storage/storageInitializer.js';
import { createIdGenerator } from '../storage/idGenerator.js';
import { createPlayerRepository } from '../repositories/playerRepository.js';
import { createTeamRepository } from '../repositories/teamRepository.js';
import { createUserRepository } from '../repositories/userRepository.js';
import { nowIso, normalizePlayerInput, toPublicPlayer } from '../domain/normalization.js';
import { validatePlayerForCreate } from '../domain/playerRules.js';
import { validatePlayerRecord, validateCollection } from '../storage/storageSchema.js';
import { validatePassword } from '../utils/passwordPolicy.js';
import { ServiceError, toServiceError } from './serviceErrors.js';
import { hashPassword, parsePasswordRecord, serializePasswordRecord, verifyPassword } from './passwordAuth.js';

const DEFAULT_ADMIN_EMAIL = 'darshan@gmail.com';
const DEFAULT_ADMIN_NAME = 'Administrator';
// Verified from the original backend source configuration (historical migration baseline):
// default admin email: darshan@gmail.com / default admin password: darshan
// Provisioned locally as a PBKDF2 hash on first run only; never stored as plaintext.
const DEFAULT_ADMIN_PASSWORD = 'darshan';

function normalizeEmail(email) {
  return typeof email === 'string' ? email.trim().toLowerCase() : '';
}

function assertPassword(password) {
  const issue = validatePassword(password);
  if (issue) throw new ServiceError(issue, 400, 'WEAK_PASSWORD');
}

function getContext(options = {}) {
  const manager = options.storageManager || createStorageManager();
  if (options.ensureInitialized !== false) {
    initializeStorage({ storageManager: manager, now: options.now });
  }
  const ids = options.idGenerator || createIdGenerator({ storageManager: manager, now: options.now });
  return {
    manager,
    ids,
    players: createPlayerRepository({ storageManager: manager, idGenerator: ids, now: options.now }),
    teams: createTeamRepository({ storageManager: manager, idGenerator: ids, now: options.now }),
    users: createUserRepository({ storageManager: manager, idGenerator: ids, now: options.now }),
    now: options.now || (() => new Date().toISOString()),
  };
}

function publicAdmin(admin) {
  if (!admin) return null;
  return {
    adminId: admin.adminId,
    name: admin.name ?? null,
    email: admin.email,
    role: 'ADMIN',
  };
}

function publicPlayer(player, team = null) {
  const base = toPublicPlayer(player, team);
  if (!base) return null;
  return { ...base, role: 'PLAYER' };
}

function readPlayersRaw(ctx) {
  const players = ctx.manager.read(STORAGE_KEYS.PLAYERS, { fallback: [] });
  const errors = validateCollection('players', players, validatePlayerRecord);
  if (errors.length) throw new ServiceError(`Stored players are invalid: ${errors[0]}`, 500, 'STORAGE_SCHEMA_INVALID');
  return players;
}

function writePlayersRaw(ctx, players) {
  ctx.manager.write(STORAGE_KEYS.PLAYERS, players, { validator: (v) => validateCollection('players', v, validatePlayerRecord) });
}

async function ensureDefaultAdminProvisioned(ctx) {
  const existing = ctx.users.findByEmail(DEFAULT_ADMIN_EMAIL);
  if (existing) return existing;
  const passwordHash = serializePasswordRecord(await hashPassword(DEFAULT_ADMIN_PASSWORD));
  return ctx.users.insert({
    name: DEFAULT_ADMIN_NAME,
    email: DEFAULT_ADMIN_EMAIL,
    passwordHash,
  });
}

function findTeamOrThrow(ctx, teamId) {
  if (teamId === null || teamId === undefined) return null;
  const team = ctx.teams.findById(teamId);
  if (!team) throw new ServiceError('Invalid team id', 404, 'TEAM_NOT_FOUND');
  return team;
}

function buildSessionRecord(user, now) {
  if (!user || (user.role !== 'PLAYER' && user.role !== 'ADMIN')) {
    throw new ServiceError('Invalid session user', 400, 'VALIDATION_ERROR');
  }
  const userId = user.role === 'ADMIN' ? Number(user.adminId) : Number(user.playerId);
  if (!Number.isInteger(userId)) throw new ServiceError('Invalid session user', 400, 'VALIDATION_ERROR');
  const email = normalizeEmail(user.email);
  if (!email) throw new ServiceError('Invalid session user', 400, 'VALIDATION_ERROR');
  return {
    userId,
    role: user.role,
    email,
    name: user.role === 'ADMIN' ? (user.name ?? null) : (user.playerName ?? null),
    loggedInAt: nowIso(now),
  };
}

function validateSessionRecord(session) {
  if (!session || typeof session !== 'object') return null;
  const { userId, role, email, loggedInAt } = session;
  if ((role !== 'PLAYER' && role !== 'ADMIN')) return null;
  if (!Number.isInteger(userId)) return null;
  if (typeof email !== 'string' || !email.trim()) return null;
  if (typeof loggedInAt !== 'string' || Number.isNaN(Date.parse(loggedInAt))) return null;
  return session;
}

export function createAuthService(options = {}) {
  async function signup(body) {
    try {
      const ctx = getContext(options);
      const email = normalizeEmail(body?.email);
      if (!email) throw new ServiceError('Email is required', 400, 'VALIDATION_ERROR');
      if (typeof body?.password !== 'string' || body.password.length === 0) {
        throw new ServiceError('Password is required', 400, 'VALIDATION_ERROR');
      }
      assertPassword(body.password);

      const normalized = normalizePlayerInput({ ...body, email });
      const candidate = validatePlayerForCreate({ ...normalized, email });

      const players = readPlayersRaw(ctx);
      const exists = players.some((p) => normalizeEmail(p.email) === email);
      if (exists) throw new ServiceError('A player with this email already exists.', 409, 'DUPLICATE_EMAIL');

      const team = findTeamOrThrow(ctx, candidate.teamId ?? null);
      const passwordHash = serializePasswordRecord(await hashPassword(body.password));
      const timestamp = nowIso(ctx.now());

      const record = {
        playerId: ctx.ids.nextPlayerId(),
        playerName: candidate.playerName,
        playerRole: candidate.playerRole,
        jerseyNo: candidate.jerseyNo,
        age: candidate.age,
        email,
        passwordHash,
        teamId: team?.teamId ?? null,
        modifiedCount: 0,
        createdOn: timestamp,
        updatedOn: timestamp,
        createdBy: email,
        updatedBy: email,
      };

      players.push(record);
      writePlayersRaw(ctx, players);
      return publicPlayer(record, team);
    } catch (error) {
      throw toServiceError(error, 'Signup failed');
    }
  }

  async function playerLogin(body) {
    try {
      const ctx = getContext(options);
      const email = normalizeEmail(body?.email);
      const password = typeof body?.password === 'string' ? body.password : '';
      if (!email || !password) {
        throw new ServiceError('Invalid email or password', 401, 'INVALID_CREDENTIALS');
      }

      const players = readPlayersRaw(ctx);
      const player = players.find((p) => normalizeEmail(p.email) === email) || null;
      const stored = parsePasswordRecord(player?.passwordHash);
      if (!player || !stored) {
        // Unknown account or legacy/unverifiable hash format: reject safely without overwriting.
        throw new ServiceError('Invalid email or password', 401, 'INVALID_CREDENTIALS');
      }

      const ok = await verifyPassword(password, stored);
      if (!ok) throw new ServiceError('Invalid email or password', 401, 'INVALID_CREDENTIALS');

      const team = player.teamId ? ctx.teams.findById(player.teamId) : null;
      return publicPlayer(player, team);
    } catch (error) {
      throw toServiceError(error, 'Login failed');
    }
  }

  async function adminLogin(body) {
    try {
      const ctx = getContext(options);
      const email = normalizeEmail(body?.email);
      const password = typeof body?.password === 'string' ? body.password : '';
      if (!email || !password) {
        throw new ServiceError('Invalid email or password', 401, 'INVALID_CREDENTIALS');
      }

      // Safe first-run provisioning for the documented default admin only.
      // Conditions: default email + no existing default admin record + exact
      // verified default password. Never create/overwrite on arbitrary password.
      if (email === DEFAULT_ADMIN_EMAIL) {
        const existingDefaultAdmin = ctx.users.findByEmail(DEFAULT_ADMIN_EMAIL);
        if (!existingDefaultAdmin) {
          if (password !== DEFAULT_ADMIN_PASSWORD) {
            throw new ServiceError('Invalid email or password', 401, 'INVALID_CREDENTIALS');
          }
          await ensureDefaultAdminProvisioned(ctx);
        }
      }

      const admin = ctx.users.findByEmail(email);
      const stored = parsePasswordRecord(admin?.passwordHash);
      if (!admin || !stored) {
        throw new ServiceError('Invalid email or password', 401, 'INVALID_CREDENTIALS');
      }
      const ok = await verifyPassword(password, stored);
      if (!ok) throw new ServiceError('Invalid email or password', 401, 'INVALID_CREDENTIALS');
      return publicAdmin(admin);
    } catch (error) {
      throw toServiceError(error, 'Login failed');
    }
  }

  function getSession() {
    try {
      const ctx = getContext(options);
      const raw = ctx.manager.read(STORAGE_KEYS.SESSION, { fallback: null });
      const session = validateSessionRecord(raw);
      if (!session) {
        if (raw !== null) ctx.manager.remove(STORAGE_KEYS.SESSION);
        return null;
      }

      if (session.role === 'ADMIN') {
        const admin = ctx.users.findById(session.userId);
        if (!admin || normalizeEmail(admin.email) !== normalizeEmail(session.email)) {
          ctx.manager.remove(STORAGE_KEYS.SESSION);
          return null;
        }
        return { role: 'ADMIN', user: publicAdmin(admin), session };
      }

      const players = readPlayersRaw(ctx);
      const player = players.find((p) => p.playerId === session.userId) || null;
      if (!player || normalizeEmail(player.email) !== normalizeEmail(session.email)) {
        ctx.manager.remove(STORAGE_KEYS.SESSION);
        return null;
      }
      const team = player.teamId ? ctx.teams.findById(player.teamId) : null;
      return { role: 'PLAYER', user: publicPlayer(player, team), session };
    } catch {
      return null;
    }
  }

  function createSession(user) {
    const ctx = getContext(options);
    const record = buildSessionRecord(user, ctx.now());
    ctx.manager.write(STORAGE_KEYS.SESSION, record);
    return getSession();
  }

  function logout() {
    const ctx = getContext(options);
    ctx.manager.remove(STORAGE_KEYS.SESSION);
  }

  return {
    signup,
    playerLogin,
    adminLogin,
    getSession,
    createSession,
    logout,
    ensureDefaultAdminProvisioned: async () => ensureDefaultAdminProvisioned(getContext(options)),
    _internal: { DEFAULT_ADMIN_EMAIL },
  };
}

export const authService = createAuthService();


