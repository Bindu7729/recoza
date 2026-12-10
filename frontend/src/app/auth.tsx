import { createContext, useCallback, useContext, useEffect, useState, type ReactNode } from 'react'
import { Navigate, useLocation, useNavigate } from 'react-router'
import { SignedInCard } from '../components/auth/AuthPage'
import { fetchCurrentUser, logoutSession } from '../api'
import type { UserProfile } from '../types'

type AuthState = {
  user: UserProfile | null
  loading: boolean
  exitTo: string | null
  setUser: (u: UserProfile | null) => void
  /** Ends the session and leaves the app: to the sign-in page unless `to` says otherwise. */
  signOut: (to?: string) => Promise<void>
}

const AuthContext = createContext<AuthState | null>(null)

// Older builds kept the session token in localStorage; remove any leftovers.
const clearLegacyStorage = () => {
  localStorage.removeItem('recoza_token')
  localStorage.removeItem('recoza_user_id')
}

export function AuthProvider({ children }: { children: ReactNode }) {
  const [user, setUserState] = useState<UserProfile | null>(null)
  const [loading, setLoading] = useState(true)
  // Where a deliberate sign-out sends the visitor; null while signed in or when a session simply expired.
  const [exitTo, setExitTo] = useState<string | null>(null)
  const setUser = useCallback((u: UserProfile | null) => {
    if (u) setExitTo(null)
    setUserState(u)
  }, [])

  // Ask the server who we are: the HttpOnly session cookie is the only proof of sign-in.
  useEffect(() => {
    clearLegacyStorage()
    fetchCurrentUser()
      .then(setUser)
      .catch(() => setUser(null))
      .finally(() => setLoading(false))
  }, [])

  // Any 401 on an authenticated request means the session ended (expired or logged out elsewhere).
  useEffect(() => {
    const onUnauthorized = () => setUser(null)
    window.addEventListener('recoza:unauthorized', onUnauthorized)
    return () => window.removeEventListener('recoza:unauthorized', onUnauthorized)
  }, [])

  // RequireAuth does the leaving (see there), so there is no navigation here to race the guard.
  const signOut = useCallback(async (to = '/login') => {
    await logoutSession()
    setExitTo(to)
    setUserState(null)
  }, [])

  return <AuthContext.Provider value={{ user, loading, exitTo, setUser, signOut }}>{children}</AuthContext.Provider>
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
  const { user, loading, exitTo } = useAuth()
  const location = useLocation()
  if (loading) return <FullPageLoader />
  // Signed out on purpose: go where sign-out said, with no "return to" path. Session expired or not signed
  // in yet: sign in, then come back here. replace: Back must not reopen the app page that was just left.
  if (!user) return exitTo
    ? <Navigate to={exitTo} replace />
    : <Navigate to="/login" replace state={{ from: location.pathname + location.search }} />
  if (user.is_first_time && !allowFirstTime) return <Navigate to="/onboarding" replace />
  return <>{children}</>
}

/** Sign-in, sign-up and forgot-password pages. A signed-in visitor sees who they are signed in as, with
 *  Continue and Sign out, instead of being sent into the app without a word. */
export function GuestOnly({ children }: { children: ReactNode }) {
  const { user, loading, signOut } = useAuth()
  const navigate = useNavigate()
  const state = useLocation().state as { from?: string; prompt?: string } | null
  if (loading) return <FullPageLoader />
  if (user) {
    // Sent here mid-flow (e.g. by RequireAuth, or just after signing in): carry on where they were heading.
    if (state?.from) return <Navigate to={state.from} replace state={state.prompt ? { prompt: state.prompt } : null} />
    return <SignedInCard user={user} onContinue={() => navigate(user.is_first_time ? '/onboarding' : '/app/chat')} onSignOut={() => signOut()} />
  }
  return <>{children}</>
}
