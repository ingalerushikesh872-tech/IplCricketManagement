import { normalizePlayerInput } from './normalization.js';
import { ValidationError, assertPositiveInteger, validateEmailFormat } from './validation.js';

function assertRequiredTrimmedString(value, field, maxLength) {
  if (typeof value !== 'string' || value.trim().length === 0) {
    throw new ValidationError(`${field} is required`, field);
  }
  if (value.length > maxLength) {
    throw new ValidationError(`${field} must be at most ${maxLength} characters`, field);
  }
}

export function validatePlayerForCreate(input) {
  const player = normalizePlayerInput(input);
  assertRequiredTrimmedString(player.playerName, 'Player name', 30);
  assertRequiredTrimmedString(player.playerRole, 'Player role', 30);
  if (!Number.isInteger(player.jerseyNo)) throw new ValidationError('Jersey number must be an integer', 'jerseyNo');
  if (!Number.isInteger(player.age)) throw new ValidationError('Age must be an integer', 'age');

  // Baseline did not define explicit min/max for jersey/age in backend; keep light
  // validation aligned with UI integer-only behavior and avoid inventing constraints.
  if (player.age < 0) throw new ValidationError('Age must not be negative', 'age');
  if (player.jerseyNo < 0) throw new ValidationError('Jersey number must not be negative', 'jerseyNo');

  const emailError = validateEmailFormat(player.email);
  if (emailError) throw new ValidationError(emailError, 'email');

  if (player.teamId !== undefined && player.teamId !== null) {
    assertPositiveInteger(player.teamId, 'Team ID');
  }

  return player;
}

export function validatePlayerForUpdate(input) {
  const player = normalizePlayerInput(input);
  if (!Number.isInteger(player.playerId) || player.playerId <= 0) {
    throw new ValidationError('Player ID must be a positive integer', 'playerId');
  }

  // Update copies only non-null fields (backend behavior). Validate only provided fields.
  if (player.playerName !== null && player.playerName !== undefined) {
    assertRequiredTrimmedString(player.playerName, 'Player name', 30);
  }
  if (player.playerRole !== null && player.playerRole !== undefined) {
    assertRequiredTrimmedString(player.playerRole, 'Player role', 30);
  }
  if (player.jerseyNo !== null && player.jerseyNo !== undefined) {
    if (!Number.isInteger(player.jerseyNo)) throw new ValidationError('Jersey number must be an integer', 'jerseyNo');
    if (player.jerseyNo < 0) throw new ValidationError('Jersey number must not be negative', 'jerseyNo');
  }
  if (player.age !== null && player.age !== undefined) {
    if (!Number.isInteger(player.age)) throw new ValidationError('Age must be an integer', 'age');
    if (player.age < 0) throw new ValidationError('Age must not be negative', 'age');
  }
  if (player.email !== null && player.email !== undefined) {
    const emailError = validateEmailFormat(player.email);
    if (emailError) throw new ValidationError(emailError, 'email');
  }
  if (Object.prototype.hasOwnProperty.call(player, 'teamId') && player.teamId !== null && player.teamId !== undefined) {
    assertPositiveInteger(player.teamId, 'Team ID');
  }

  return player;
}

export function applyPlayerUpdate(existing, patch) {
  const next = { ...existing };
  if (patch.playerName !== null && patch.playerName !== undefined) next.playerName = patch.playerName;
  if (patch.playerRole !== null && patch.playerRole !== undefined) next.playerRole = patch.playerRole;
  if (patch.jerseyNo !== null && patch.jerseyNo !== undefined) next.jerseyNo = patch.jerseyNo;
  if (patch.age !== null && patch.age !== undefined) next.age = patch.age;
  if (patch.email !== null && patch.email !== undefined) next.email = patch.email;
  // Omitted team means leave unchanged; explicit null means unassigned.
  if (Object.prototype.hasOwnProperty.call(patch, 'teamId')) next.teamId = patch.teamId ?? null;
  if (Object.prototype.hasOwnProperty.call(patch, 'passwordHash')) next.passwordHash = patch.passwordHash;
  return next;
}
