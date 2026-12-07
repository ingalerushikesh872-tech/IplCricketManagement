export class StorageError extends Error {
  constructor(message, code, cause) {
    super(message);
    this.name = 'StorageError';
    this.code = code;
    if (cause) this.cause = cause;
  }
}

export const STORAGE_ERROR_CODES = Object.freeze({
  UNAVAILABLE: 'STORAGE_UNAVAILABLE',
  INVALID_JSON: 'STORAGE_INVALID_JSON',
  SCHEMA_INVALID: 'STORAGE_SCHEMA_INVALID',
  WRITE_FAILED: 'STORAGE_WRITE_FAILED',
  READ_FAILED: 'STORAGE_READ_FAILED',
  COLLECTION_NOT_FOUND: 'COLLECTION_NOT_FOUND',
});

export function isStorageError(error) {
  return error instanceof StorageError;
}
