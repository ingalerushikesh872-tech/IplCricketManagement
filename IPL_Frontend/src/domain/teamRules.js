import { normalizeTeamInput } from './normalization.js';
import { ValidationError } from './validation.js';

function assertRequiredTrimmedString(value, field, maxLength) {
  if (typeof value !== 'string' || value.trim().length === 0) {
    throw new ValidationError(`${field} is required`, field);
  }
  if (value.length > maxLength) {
    throw new ValidationError(`${field} must be at most ${maxLength} characters`, field);
  }
}

export function validateTeamForCreate(input) {
  const team = normalizeTeamInput(input);
  assertRequiredTrimmedString(team.teamName, 'Team name', 30);
  assertRequiredTrimmedString(team.teamOwner, 'Team owner', 30);
  assertRequiredTrimmedString(team.teamCaptain, 'Team captain', 30);
  return team;
}

export function validateTeamForUpdate(input) {
  const team = normalizeTeamInput(input);
  if (!Number.isInteger(team.teamId) || team.teamId <= 0) {
    throw new ValidationError('Team ID must be a positive integer', 'teamId');
  }
  if (team.teamName !== null && team.teamName !== undefined) {
    assertRequiredTrimmedString(team.teamName, 'Team name', 30);
  }
  if (team.teamOwner !== null && team.teamOwner !== undefined) {
    assertRequiredTrimmedString(team.teamOwner, 'Team owner', 30);
  }
  if (team.teamCaptain !== null && team.teamCaptain !== undefined) {
    assertRequiredTrimmedString(team.teamCaptain, 'Team captain', 30);
  }
  return team;
}

export function applyTeamUpdate(existing, patch) {
  const next = { ...existing };
  if (patch.teamName !== null && patch.teamName !== undefined) next.teamName = patch.teamName;
  if (patch.teamOwner !== null && patch.teamOwner !== undefined) next.teamOwner = patch.teamOwner;
  if (patch.teamCaptain !== null && patch.teamCaptain !== undefined) next.teamCaptain = patch.teamCaptain;
  return next;
}
