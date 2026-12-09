import { createContext, useCallback, useContext, useEffect, useState, type ReactNode } from 'react'
import { Navigate, useLocation } from 'react-router'
import { fetchCurrentUser, logoutSession, TOKEN_KEY } from '../api'
import type { UserProfile } from '../types'

type AuthState = {
  user: UserProfile | null
  loading: boolean
  setUser: (u: UserProfile | null) => void
  signOut: () => Promise<void>
}

const AuthContext = createContext<AuthState | null>(null)

const clearLocal = () => {
  localStorage.removeItem(TOKEN_KEY)
  localStorage.removeItem('recoza_user_id')
}

export function AuthProvider({ children }: { children: ReactNode }) {
  const [user, setUser] = useState<UserProfile | null>(null)
  const [loading, setLoading] = useState(true)

  // Restore the session from the stored token.
  useEffect(() => {
    const uid = localStorage.getItem('recoza_user_id')
    if (!localStorage.getItem(TOKEN_KEY) || !uid) { setLoading(false); return }
    fetchCurrentUser(uid)
      .then(setUser)
      .catch(() => clearLocal())
      .finally(() => setLoading(false))
  }, [])

  // Any 401 on an authenticated request means the session ended (expired or logged out elsewhere).
  useEffect(() => {
    const onUnauthorized = () => { clearLocal(); setUser(null) }
    window.addEventListener('recoza:unauthorized', onUnauthorized)
    return () => window.removeEventListener('recoza:unauthorized', onUnauthorized)
  }, [])

  const signOut = useCallback(async () => {
    await logoutSession()
    clearLocal()
    setUser(null)
  }, [])

  return <AuthContext.Provider value={{ user, loading, setUser, signOut }}>{children}</AuthContext.Provider>
}

export function useAuth() {
  const ctx = useContext(AuthContext)
  if (!ctx) throw new Error('useAuth must be used inside <AuthProvider>')
  return ctx
}

export function FullPageLoader() {
  return (
    <div className="min-h-screen grid place-items-center bg-app" aria-busy="true">
      <div className="size-8 rounded-full border-2 border-line border-t-brand animate-spin" aria-label="Loading" />
    </div>
  )
}

/** Signed-in users only; first-time users are sent to onboarding first. */
export function RequireAuth({ children, allowFirstTime = false }: { children: ReactNode; allowFirstTime?: boolean }) {
  const { user, loading } = useAuth()
  const location = useLocation()
  if (loading) return <FullPageLoader />
  if (!user) return <Navigate to="/login" replace state={{ from: location.pathname + location.search }} />
  if (user.is_first_time && !allowFirstTime) return <Navigate to="/onboarding" replace />
  return <>{children}</>
}

/** Login and signup pages bounce signed-in users into the app. */
export function GuestOnly({ children }: { children: ReactNode }) {
  const { user, loading } = useAuth()
  const state = useLocation().state as { from?: string; prompt?: string } | null
  if (loading) return <FullPageLoader />
  // Send them where they were heading before being asked to sign in (and keep any handed-over prompt).
  if (user) return <Navigate to={state?.from || '/app/chat'} replace state={state?.prompt ? { prompt: state.prompt } : null} />
  return <>{children}</>
}
