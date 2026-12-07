/**
 * Local service error compatible with existing frontend error handling.
 * Pages/components catch errors and read `err.message`; some code may also
 * inspect `status`.
 */
export class ServiceError extends Error {
  constructor(message, status = 400, code) {
    super(message);
    this.name = 'ApiError'; // preserve existing name checks/semantics
    this.status = status;
    if (code) this.code = code;
  }
}

export function toServiceError(error, fallbackMessage = 'Request failed') {
  if (!error) return new ServiceError(fallbackMessage, 500);
  if (error.name === 'ApiError' && typeof error.status === 'number') return error;

  const code = error.code;
  const message = error.message || fallbackMessage;

  switch (code) {
    case 'DUPLICATE_EMAIL':
      return new ServiceError(message, 409, code);
    case 'PLAYER_NOT_FOUND':
      return new ServiceError(message || 'Invalid player id', 404, code);
    case 'TEAM_NOT_FOUND':
      return new ServiceError(message || 'Invalid team id', 404, code);
    case 'ADMIN_NOT_FOUND':
      return new ServiceError(message || 'Invalid admin id', 404, code);
    case 'STORAGE_INVALID_JSON':
    case 'STORAGE_SCHEMA_INVALID':
    case 'STORAGE_UNAVAILABLE':
    case 'STORAGE_READ_FAILED':
    case 'STORAGE_WRITE_FAILED':
      return new ServiceError(message, 500, code);
    default:
      if (error.name === 'ValidationError') {
        return new ServiceError(message, 400, code || 'VALIDATION_ERROR');
      }
      if (error.status === 400 || error.status === 404 || error.status === 409 || error.status === 403 || error.status === 401) {
        return new ServiceError(message, error.status, code);
      }
      return new ServiceError(message, 500, code);
  }
}
