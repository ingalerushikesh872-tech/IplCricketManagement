export const SEED_VERSION = 1;

// Phase 2 is storage-foundation only. No bulk dummy players/teams are seeded.
// Admin authentication is not migrated in this phase and plaintext passwords must
// not be stored, so no default admin record is seeded here.
export const DEFAULT_ADMIN_SEED = Object.freeze({
  email: 'darshan@gmail.com',
  name: 'Administrator',
  // Password is intentionally omitted. Phase 4 must provision this admin using a
  // secure password hash compatible with the migrated auth flow.
});

export const DEMO_PLAYERS_SEED = Object.freeze([]);
export const DEMO_TEAMS_SEED = Object.freeze([]);

export function createSeedMarker(now = new Date().toISOString()) {
  return {
    seeded: true,
    seedVersion: SEED_VERSION,
    seededAt: now,
  };
}
