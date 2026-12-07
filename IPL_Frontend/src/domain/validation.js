export class ValidationError extends Error {
  constructor(message, field) {
    super(message);
    this.name = 'ValidationError';
    this.field = field || null;
    this.status = 400;
  }
}

export function assertRequiredString(value, field, maxLength) {
  if (typeof value !== 'string' || value.trim().length === 0) {
    throw new ValidationError(`${field} is required`, field);
  }
  if (typeof maxLength === 'number' && value.length > maxLength) {
    throw new ValidationError(`${field} must be at most ${maxLength} characters`, field);
  }
  return value;
}

export function assertOptionalString(value, field, maxLength) {
  if (value === null || value === undefined) return null;
  if (typeof value !== 'string') {
    throw new ValidationError(`${field} must be a string`, field);
  }
  if (typeof maxLength === 'number' && value.length > maxLength) {
    throw new ValidationError(`${field} must be at most ${maxLength} characters`, field);
  }
  return value;
}

export function assertInteger(value, field) {
  if (!Number.isInteger(value)) {
    throw new ValidationError(`${field} must be an integer`, field);
  }
  return value;
}

export function assertPositiveInteger(value, field) {
  assertInteger(value, field);
  if (value <= 0) {
    throw new ValidationError(`${field} must be a positive integer`, field);
  }
  return value;
}

export function validateEmailFormat(email) {
  if (email === null || email === undefined || email === '') return null;
  // Conservative check; backend only checked presence/uniqueness.
  const ok = /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email);
  return ok ? null : 'Email must be a valid email address';
}

export function isNonEmptyString(value) {
  return typeof value === 'string' && value.trim().length > 0;
}
