/**
 * Local password hashing using Web Crypto PBKDF2-SHA-256.
 * Stores only derived hash + salt + algorithm metadata. No plaintext.
 *
 * Demo/local-only mechanism: browser-stored credentials do not provide
 * server-side security.
 */

const PBKDF2_ALGORITHM = 'PBKDF2-SHA-256';
const PBKDF2_HASH = 'SHA-256';
const PBKDF2_ITERATIONS = 120000;
const SALT_BYTES = 16;
const HASH_BITS = 256;

function getCrypto() {
  const crypto = globalThis.crypto;
  if (!crypto?.subtle || !crypto?.getRandomValues) {
    throw new Error('Secure password hashing is not available in this environment (Web Crypto required).');
  }
  return crypto;
}

function toBase64(bytes) {
  if (typeof Buffer !== 'undefined') {
    return Buffer.from(bytes).toString('base64');
  }
  let binary = '';
  const arr = bytes instanceof Uint8Array ? bytes : new Uint8Array(bytes);
  for (let i = 0; i < arr.length; i += 1) binary += String.fromCharCode(arr[i]);
  return btoa(binary);
}

function fromBase64(base64) {
  if (typeof Buffer !== 'undefined') {
    return new Uint8Array(Buffer.from(base64, 'base64'));
  }
  const binary = atob(base64);
  const out = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i += 1) out[i] = binary.charCodeAt(i);
  return out;
}

function constantTimeEqual(aBytes, bBytes) {
  const a = aBytes instanceof Uint8Array ? aBytes : new Uint8Array(aBytes);
  const b = bBytes instanceof Uint8Array ? bBytes : new Uint8Array(bBytes);
  if (a.length !== b.length) return false;
  let diff = 0;
  for (let i = 0; i < a.length; i += 1) diff |= a[i] ^ b[i];
  return diff === 0;
}

function utf8Encode(value) {
  return new TextEncoder().encode(String(value));
}

export function isPasswordHashRecord(value) {
  return (
    value &&
    typeof value === 'object' &&
    value.algorithm === PBKDF2_ALGORITHM &&
    typeof value.hash === 'string' &&
    typeof value.salt === 'string' &&
    Number.isInteger(value.iterations) &&
    value.iterations > 0
  );
}

export async function hashPassword(password) {
  if (typeof password !== 'string' || password.length === 0) {
    throw new Error('Password is required');
  }
  const crypto = getCrypto();
  const salt = crypto.getRandomValues(new Uint8Array(SALT_BYTES));
  const keyMaterial = await crypto.subtle.importKey(
    'raw',
    utf8Encode(password),
    { name: 'PBKDF2' },
    false,
    ['deriveBits'],
  );
  const bits = await crypto.subtle.deriveBits(
    { name: 'PBKDF2', salt, iterations: PBKDF2_ITERATIONS, hash: PBKDF2_HASH },
    keyMaterial,
    HASH_BITS,
  );
  return {
    algorithm: PBKDF2_ALGORITHM,
    hash: toBase64(new Uint8Array(bits)),
    salt: toBase64(salt),
    iterations: PBKDF2_ITERATIONS,
  };
}

export async function verifyPassword(password, record) {
  if (typeof password !== 'string' || password.length === 0) return false;
  if (!isPasswordHashRecord(record)) return false;
  if (record.algorithm !== PBKDF2_ALGORITHM) return false;

  const crypto = getCrypto();
  const salt = fromBase64(record.salt);
  const expected = fromBase64(record.hash);
  const keyMaterial = await crypto.subtle.importKey(
    'raw',
    utf8Encode(password),
    { name: 'PBKDF2' },
    false,
    ['deriveBits'],
  );
  const bits = await crypto.subtle.deriveBits(
    { name: 'PBKDF2', salt, iterations: record.iterations, hash: PBKDF2_HASH },
    keyMaterial,
    expected.length * 8,
  );
  return constantTimeEqual(new Uint8Array(bits), expected);
}

export function serializePasswordRecord(record) {
  if (!isPasswordHashRecord(record)) {
    throw new Error('Invalid password hash record');
  }
  return JSON.stringify(record);
}

export function parsePasswordRecord(value) {
  if (isPasswordHashRecord(value)) return value;
  if (typeof value !== 'string' || !value.trim()) return null;
  try {
    const parsed = JSON.parse(value);
    return isPasswordHashRecord(parsed) ? parsed : null;
  } catch {
    // Legacy/non-JSON hash formats (e.g. BCrypt from backend) are not verifiable
    // by this browser PBKDF2 implementation.
    return null;
  }
}
