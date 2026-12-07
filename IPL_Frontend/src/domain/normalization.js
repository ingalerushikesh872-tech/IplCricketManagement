export function asTrimmedString(value) {
  if (value === null || value === undefined) return null;
  const str = String(value).trim();
  return str;
}

export function asNullableString(value) {
  const str = asTrimmedString(value);
  if (str === null || str === '') return null;
  return str;
}

export function asNullableEmail(value) {
  const email = asNullableString(value);
  return email ? email.toLowerCase() : null;
}

export function asInteger(value) {
  if (value === null || value === undefined || value === '') return null;
  if (typeof value === 'number') return Number.isInteger(value) ? value : NaN;
  const str = String(value).trim();
  if (str === '') return null;
  if (!/^-?\d+$/.test(str)) return NaN;
  return Number(str);
}

export function asNullableId(value) {
  const id = asInteger(value);
  if (id === null) return null;
  return id;
}

export function nowIso(now = new Date()) {
  return now instanceof Date ? now.toISOString() : new Date(now).toISOString();
}

export function normalizeTeamInput(input = {}) {
  const team = {
    teamName: asTrimmedString(input.teamName),
    teamOwner: asTrimmedString(input.teamOwner),
    teamCaptain: asTrimmedString(input.teamCaptain),
  };
  if (input.teamId !== undefined) team.teamId = asInteger(input.teamId);
  return team;
}

export function normalizePlayerInput(input = {}) {
  const player = {
    playerName: asTrimmedString(input.playerName),
    playerRole: asTrimmedString(input.playerRole),
    jerseyNo: asInteger(input.jerseyNo),
    age: asInteger(input.age),
    email: asNullableEmail(input.email),
  };

  if (input.playerId !== undefined) player.playerId = asInteger(input.playerId);

  // Preserve existing behavior: password is only considered when present.
  if (input.password !== undefined) {
    const password = input.password === null ? null : String(input.password);
    player.password = password;
  }

  // Preserve existing behavior: omitted team means "leave unchanged" for updates.
  if (Object.prototype.hasOwnProperty.call(input, 'team')) {
    if (input.team === null || input.team === undefined || input.team === '') {
      player.teamId = null;
    } else if (typeof input.team === 'object') {
      player.teamId = asInteger(input.team.teamId);
    } else {
      player.teamId = asInteger(input.team);
    }
  } else if (Object.prototype.hasOwnProperty.call(input, 'teamId')) {
    player.teamId = input.teamId === null || input.teamId === '' ? null : asInteger(input.teamId);
  }

  return player;
}

export function toPublicTeam(team) {
  if (!team) return null;
  return {
    teamId: team.teamId,
    teamName: team.teamName,
    teamOwner: team.teamOwner,
    teamCaptain: team.teamCaptain,
  };
}

export function toPublicPlayer(player, team = null) {
  if (!player) return null;
  return {
    playerId: player.playerId,
    playerName: player.playerName,
    playerRole: player.playerRole,
    jerseyNo: player.jerseyNo,
    age: player.age,
    email: player.email ?? null,
    team: team ? toPublicTeam(team) : null,
  };
}
