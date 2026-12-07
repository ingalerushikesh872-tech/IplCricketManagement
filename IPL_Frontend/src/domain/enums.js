export const ROLES = Object.freeze({
  PLAYER: 'PLAYER',
  ADMIN: 'ADMIN',
});

export const PLAYER_ROLES = Object.freeze([
  'Batsman',
  'Bowler',
  'All-rounder',
  'Wicket-keeper',
]);

export function normalizeRole(role) {
  if (role === null || role === undefined) return null;
  const normalized = String(role).trim().toUpperCase();
  return normalized || null;
}

export function isAdminRole(role) {
  return normalizeRole(role) === ROLES.ADMIN;
}

export function isPlayerRole(role) {
  return normalizeRole(role) === ROLES.PLAYER;
}
