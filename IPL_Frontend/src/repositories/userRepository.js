import { STORAGE_KEYS } from '../storage/storageKeys.js';
import { createStorageManager } from '../storage/storageManager.js';
import { StorageError, STORAGE_ERROR_CODES } from '../storage/storageErrors.js';
import { validateAdminRecord, validateCollection } from '../storage/storageSchema.js';
import { createIdGenerator } from '../storage/idGenerator.js';
import { nowIso } from '../domain/normalization.js';

function normalizeEmail(email) {
  return typeof email === 'string' ? email.trim().toLowerCase() : null;
}

function toPublicAdmin(admin) {
  if (!admin) return null;
  return {
    adminId: admin.adminId,
    name: admin.name ?? null,
    email: admin.email,
    role: 'ADMIN',
  };
}

export function createUserRepository(options = {}) {
  const manager = options.storageManager || createStorageManager({ storage: options.storage });
  const ids = options.idGenerator || createIdGenerator({ storageManager: manager, now: options.now });
  const now = options.now || (() => new Date().toISOString());

  function readAdmins() {
    const admins = manager.read(STORAGE_KEYS.ADMINS, { fallback: [] });
    const errors = validateCollection('admins', admins, validateAdminRecord);
    if (errors.length) throw new StorageError(errors[0], STORAGE_ERROR_CODES.SCHEMA_INVALID);
    return admins;
  }

  function writeAdmins(admins) {
    manager.write(STORAGE_KEYS.ADMINS, admins, { validator: (v) => validateCollection('admins', v, validateAdminRecord) });
    return admins;
  }

  function findAll() {
    return readAdmins().slice().sort((a, b) => a.adminId - b.adminId).map(toPublicAdmin);
  }

  function findById(id) {
    const adminId = Number(id);
    return toPublicAdmin(readAdmins().find((a) => a.adminId === adminId) || null);
  }

  function findByEmail(email) {
    const normalized = normalizeEmail(email);
    if (!normalized) return null;
    return readAdmins().find((a) => normalizeEmail(a.email) === normalized) || null;
  }

  function existsByEmail(email, ignoreAdminId = null) {
    const normalized = normalizeEmail(email);
    if (!normalized) return false;
    return readAdmins().some((a) => normalizeEmail(a.email) === normalized && a.adminId !== ignoreAdminId);
  }

  function insert(input) {
    const admins = readAdmins();
    const email = normalizeEmail(input?.email);
    if (!email) throw new StorageError('Admin email is required.', STORAGE_ERROR_CODES.SCHEMA_INVALID);
    if (existsByEmail(email)) throw new StorageError('An admin with this email already exists.', 'DUPLICATE_EMAIL');
    if (typeof input?.passwordHash !== 'string' || input.passwordHash.length === 0) {
      throw new StorageError('Admin passwordHash is required.', STORAGE_ERROR_CODES.SCHEMA_INVALID);
    }
    const timestamp = nowIso(now());
    const record = {
      adminId: ids.nextAdminId(),
      name: input?.name ?? null,
      email,
      passwordHash: input.passwordHash,
      createdOn: timestamp,
      updatedOn: timestamp,
    };
    const errors = validateAdminRecord(record);
    if (errors.length) throw new StorageError(errors[0], STORAGE_ERROR_CODES.SCHEMA_INVALID);
    writeAdmins([...admins, record]);
    return toPublicAdmin(record);
  }

  function update(input) {
    const adminId = Number(input?.adminId);
    const admins = readAdmins();
    const index = admins.findIndex((a) => a.adminId === adminId);
    if (index === -1) throw new StorageError('Invalid admin id', 'ADMIN_NOT_FOUND');
    const existing = admins[index];
    const email = input.email !== undefined ? normalizeEmail(input.email) : existing.email;
    if (!email) throw new StorageError('Admin email is required.', STORAGE_ERROR_CODES.SCHEMA_INVALID);
    if (existsByEmail(email, adminId)) throw new StorageError('An admin with this email already exists.', 'DUPLICATE_EMAIL');
    const updated = {
      ...existing,
      name: input.name !== undefined ? input.name : existing.name,
      email,
      passwordHash: input.passwordHash !== undefined ? input.passwordHash : existing.passwordHash,
      updatedOn: nowIso(now()),
    };
    const errors = validateAdminRecord(updated);
    if (errors.length) throw new StorageError(errors[0], STORAGE_ERROR_CODES.SCHEMA_INVALID);
    const next = admins.slice();
    next[index] = updated;
    writeAdmins(next);
    return toPublicAdmin(updated);
  }

  function remove(id) {
    const adminId = Number(id);
    const admins = readAdmins();
    const index = admins.findIndex((a) => a.adminId === adminId);
    if (index === -1) throw new StorageError('Invalid admin id', 'ADMIN_NOT_FOUND');
    const next = admins.slice();
    next.splice(index, 1);
    writeAdmins(next);
    return { deleted: true, adminId };
  }

  return {
    findAll,
    findById,
    findByEmail,
    existsByEmail,
    insert,
    update,
    delete: remove,
    count: () => readAdmins().length,
  };
}
