import { createContext, useContext, useEffect, useMemo, useState } from 'react'
import { SESSION_STORAGE_KEY } from '../api.js'
import { authService } from '../services/authService.js'

const AuthContext = createContext(null)
const STORAGE_KEY = SESSION_STORAGE_KEY

function readStoredSession() {
  // Local demo auth: session is stored as minimal data in ipl:v1:session and
  // restored by validating the referenced user/role. No JWTs or secrets.
  try {
    const restored = authService.getSession()
    if (!restored || !restored.user || !restored.role) return null
    return { token: null, role: restored.role, user: restored.user }
  } catch {
    // Do not clear unrelated storage on read errors.
    return null
  }
}

export function AuthProvider({ children }) {
  const [session, setSession] = useState(readStoredSession)

  useEffect(() => {
    // Local session is managed by authService (ipl:v1:session). Legacy token
    // wiring removed; no JWT is stored or sent.
  }, [session])

  useEffect(() => {
    // No backend 401 handler in local-auth mode.
    return undefined
  }, [])

  const value = useMemo(() => {
    function logout() {
      setSession(null)
      try {
        authService.logout()
      } catch {
        // ignore storage errors on logout; UI state is cleared.
      }
    }

    function login(payload) {
      if (!payload || (payload.role !== 'PLAYER' && payload.role !== 'ADMIN')) {
        throw new Error('Sign in response did not include a valid role')
      }
      const next = { token: null, role: payload.role, user: payload }
      authService.createSession(payload)
      setSession(next)
    }

    // Refresh the cached principal (e.g. after a profile update) without
    // touching the session identity. No token is issued in local mode.
    function updateUser(patch) {
      setSession((current) => {
        if (!current) return current
        const next = { ...current, user: { ...current.user, ...patch } }
        try {
          // Refresh session timestamp/identity from current user; no secrets stored.
          authService.createSession(next.user)
        } catch {
          // Keep UI state even if storage write fails.
        }
        return next
      })
    }

    return {
      session,
      user: session?.user ?? null,
      // Backwards-compatible name used across existing player pages.
      player: session?.role === 'PLAYER' ? session.user : null,
      admin: session?.role === 'ADMIN' ? session.user : null,
      token: session?.token ?? null,
      role: session?.role ?? null,
      isAuthenticated: Boolean(session?.user && session?.role),
      isPlayer: session?.role === 'PLAYER',
      isAdmin: session?.role === 'ADMIN',
      login,
      updateUser,
      logout,
    }
  }, [session])

  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>
}

export function useAuth() {
  return useContext(AuthContext)
}

