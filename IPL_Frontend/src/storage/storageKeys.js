export const STORAGE_NAMESPACE = 'ipl';
export const STORAGE_SCHEMA_VERSION = 1;

const key = (name) => `${STORAGE_NAMESPACE}:v${STORAGE_SCHEMA_VERSION}:${name}`;

export const STORAGE_KEYS = Object.freeze({
  META: key('meta'),
  ADMINS: key('admins'),
  PLAYERS: key('players'),
  TEAMS: key('teams'),
  SESSION: key('session'),
  SEED_APPLIED: key('seed-applied'),
});

export const COLLECTION_KEYS = Object.freeze({
  admins: STORAGE_KEYS.ADMINS,
  players: STORAGE_KEYS.PLAYERS,
  teams: STORAGE_KEYS.TEAMS,
});

export const ALL_STORAGE_KEYS = Object.freeze(Object.values(STORAGE_KEYS));
