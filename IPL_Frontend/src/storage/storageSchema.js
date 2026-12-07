export const STORAGE_SCHEMA_VERSION = 1;

export const PLAYER_ID_START = 1111;
export const TEAM_ID_START = 1;
export const ADMIN_ID_START = 1;

export function createDefaultMeta(now = new Date().toISOString()) {
  return {
    schemaVersion: STORAGE_SCHEMA_VERSION,
    app: 'cricket-management-system',
    createdAt: now,
    updatedAt: now,
    counters: {
      nextPlayerId: PLAYER_ID_START,
      nextTeamId: TEAM_ID_START,
      nextAdminId: ADMIN_ID_START,
    },
  };
}

export function isPlainObject(value) {
  return value !== null && typeof value === 'object' && !Array.isArray(value);
}

export function isIsoDateString(value) {
  return typeof value === 'string' && !Number.isNaN(Date.parse(value));
}

function isNullableString(value, maxLength) {
  if (value === null || value === undefined) return true;
  return typeof value === 'string' && value.length <= maxLength;
}

function isRequiredString(value, maxLength) {
  return typeof value === 'string' && value.length > 0 && value.length <= maxLength;
}

function isInteger(value) {
  return Number.isInteger(value);
}

function isNullableInteger(value) {
  return value === null || value === undefined || isInteger(value);
}

export function validateMeta(meta) {
  const errors = [];
  if (!isPlainObject(meta)) return ['meta must be an object'];
  if (meta.schemaVersion !== STORAGE_SCHEMA_VERSION) errors.push('meta.schemaVersion is invalid');
  if (meta.app !== 'cricket-management-system') errors.push('meta.app is invalid');
  if (!isIsoDateString(meta.createdAt)) errors.push('meta.createdAt must be an ISO date string');
  if (!isIsoDateString(meta.updatedAt)) errors.push('meta.updatedAt must be an ISO date string');
  if (!isPlainObject(meta.counters)) {
    errors.push('meta.counters must be an object');
  } else {
    const { nextPlayerId, nextTeamId, nextAdminId } = meta.counters;
    if (!isInteger(nextPlayerId) || nextPlayerId < PLAYER_ID_START) errors.push('meta.counters.nextPlayerId is invalid');
    if (!isInteger(nextTeamId) || nextTeamId < TEAM_ID_START) errors.push('meta.counters.nextTeamId is invalid');
    if (!isInteger(nextAdminId) || nextAdminId < ADMIN_ID_START) errors.push('meta.counters.nextAdminId is invalid');
  }
  return errors;
}

export function validateTeamRecord(team) {
  const errors = [];
  if (!isPlainObject(team)) return ['team must be an object'];
  if (!isInteger(team.teamId) || team.teamId <= 0) errors.push('team.teamId must be a positive integer');
  // Existing backend uses Lombok @NonNull but not JPA nullable=false; keep required at app level.
  if (!isRequiredString(team.teamName, 30)) errors.push('team.teamName is required (max 30)');
  if (!isRequiredString(team.teamOwner, 30)) errors.push('team.teamOwner is required (max 30)');
  if (!isRequiredString(team.teamCaptain, 30)) errors.push('team.teamCaptain is required (max 30)');
  if (!isNullableInteger(team.modifiedCount) || (isInteger(team.modifiedCount) && team.modifiedCount < 0)) {
    errors.push('team.modifiedCount must be a non-negative integer or null');
  }
  if (!(team.createdOn === null || team.createdOn === undefined || isIsoDateString(team.createdOn))) errors.push('team.createdOn must be an ISO date string or null');
  if (!(team.updatedOn === null || team.updatedOn === undefined || isIsoDateString(team.updatedOn))) errors.push('team.updatedOn must be an ISO date string or null');
  if (!isNullableString(team.createdBy, 30)) errors.push('team.createdBy must be a string (max 30) or null');
  if (!isNullableString(team.updatedBy, 30)) errors.push('team.updatedBy must be a string (max 30) or null');
  return errors;
}

export function validatePlayerRecord(player) {
  const errors = [];
  if (!isPlainObject(player)) return ['player must be an object'];
  if (!isInteger(player.playerId) || player.playerId <= 0) errors.push('player.playerId must be a positive integer');
  if (!isRequiredString(player.playerName, 30)) errors.push('player.playerName is required (max 30)');
  if (!isRequiredString(player.playerRole, 30)) errors.push('player.playerRole is required (max 30)');
  if (!isInteger(player.jerseyNo)) errors.push('player.jerseyNo must be an integer');
  if (!isInteger(player.age)) errors.push('player.age must be an integer');
  if (!isNullableString(player.email, 80)) errors.push('player.email must be a string (max 80) or null');
  if (!isNullableString(player.passwordHash, 512)) errors.push('player.passwordHash must be a string (max 512) or null');
  if (!isNullableInteger(player.teamId) || (isInteger(player.teamId) && player.teamId <= 0)) {
    errors.push('player.teamId must be a positive integer or null');
  }
  if (!isNullableInteger(player.modifiedCount) || (isInteger(player.modifiedCount) && player.modifiedCount < 0)) {
    errors.push('player.modifiedCount must be a non-negative integer or null');
  }
  if (!(player.createdOn === null || player.createdOn === undefined || isIsoDateString(player.createdOn))) errors.push('player.createdOn must be an ISO date string or null');
  if (!(player.updatedOn === null || player.updatedOn === undefined || isIsoDateString(player.updatedOn))) errors.push('player.updatedOn must be an ISO date string or null');
  if (!isNullableString(player.createdBy, 30)) errors.push('player.createdBy must be a string (max 30) or null');
  if (!isNullableString(player.updatedBy, 30)) errors.push('player.updatedBy must be a string (max 30) or null');
  return errors;
}

export function validateAdminRecord(admin) {
  const errors = [];
  if (!isPlainObject(admin)) return ['admin must be an object'];
  if (!isInteger(admin.adminId) || admin.adminId <= 0) errors.push('admin.adminId must be a positive integer');
  if (!isNullableString(admin.name, 60)) errors.push('admin.name must be a string (max 60) or null');
  if (!isRequiredString(admin.email, 80)) errors.push('admin.email is required (max 80)');
  if (!isRequiredString(admin.passwordHash, 512)) errors.push('admin.passwordHash is required (max 512)');
  if (!(admin.createdOn === null || admin.createdOn === undefined || isIsoDateString(admin.createdOn))) errors.push('admin.createdOn must be an ISO date string or null');
  if (!(admin.updatedOn === null || admin.updatedOn === undefined || isIsoDateString(admin.updatedOn))) errors.push('admin.updatedOn must be an ISO date string or null');
  return errors;
}

export function validateCollection(name, value, itemValidator) {
  if (!Array.isArray(value)) return [`${name} must be an array`];
  const errors = [];
  value.forEach((item, index) => {
    const itemErrors = itemValidator(item);
    itemErrors.forEach((err) => errors.push(`${name}[${index}]: ${err}`));
  });
  return errors;
}

export function validateSeedMarker(marker) {
  if (!isPlainObject(marker)) return ['seed marker must be an object'];
  const errors = [];
  if (marker.seeded !== true) errors.push('seed marker.seeded must be true');
  if (!isInteger(marker.seedVersion) || marker.seedVersion < 1) errors.push('seed marker.seedVersion must be a positive integer');
  if (!isIsoDateString(marker.seededAt)) errors.push('seed marker.seededAt must be an ISO date string');
  return errors;
}

