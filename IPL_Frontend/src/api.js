import { initializeLocalServices, playerService, teamService } from './services/index.js';
import { authService } from './services/authService.js';
import { STORAGE_KEYS } from './storage/storageKeys.js';

// Session storage key (versioned local session key).
// Kept as the same exported name for compatibility with existing imports.
export const SESSION_STORAGE_KEY = STORAGE_KEYS.SESSION

export class ApiError extends Error {
  constructor(message, status) {
    super(message)
    this.name = 'ApiError'
    this.status = status
  }
}

function ensureLocalReady() {
  initializeLocalServices();
}

async function localCall(fn) {
  ensureLocalReady();
  return fn();
}

// Authentication and data operations use local LocalStorage services (no backend).
export const playerApi = {
  signup: (body) => localCall(() => authService.signup(body)),
  login: (body) => localCall(() => authService.playerLogin(body)),

  register: (body) => localCall(() => playerService.register(body)),
  registerAll: (body) => localCall(() => playerService.registerAll(body)),
  find: (id) => localCall(() => playerService.find(id)),
  findAll: () => localCall(() => playerService.findAll()),
  update: (body) => localCall(() => playerService.update(body)),
  remove: (id) => localCall(() => playerService.remove(id)),
  removeAll: () => localCall(() => playerService.removeAll()),
}

export const adminApi = {
  login: (body) => localCall(() => authService.adminLogin(body)),
}

export const teamApi = {
  register: (body) => localCall(() => teamService.register(body)),
  registerAll: (body) => localCall(() => teamService.registerAll(body)),
  find: (id) => localCall(() => teamService.find(id)),
  findAll: () => localCall(() => teamService.findAll()),
  update: (body) => localCall(() => teamService.update(body)),
  remove: (id) => localCall(() => teamService.remove(id)),
  removeAll: () => localCall(() => teamService.removeAll()),
}
