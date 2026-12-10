/** Route-level wrappers: read the URL, wire existing components to navigation and the app shell. */
import { Link, useLocation, useNavigate, useParams } from 'react-router'
import { Dashboard } from '../components/dashboard/Dashboard'
import { CatalogExplorer } from '../components/CatalogExplorer'
import { ItemDetail } from '../components/ItemDetail'
import { SavedItemsView } from '../components/saved/SavedItemsView'
import { PreferenceSetup } from '../components/onboarding/PreferenceSetup'
import { AuthPage } from '../components/auth/AuthPage'
import { recordInteraction, saveUserPreferences, submitFeedback, toggleSavedItem } from '../api'
import { useEffect } from 'react'
import type { Item } from '../types'
import { useAuth } from './auth'
import { useShell } from './AppShell'
import { btnPrimary } from '../landing/ui'

const itemPath = (item: Item | string) => `/app/items/${encodeURIComponent(typeof item === 'string' ? item : item.item_id)}`

export function ChatPage() {
  const { sessionId } = useParams()
  const { user } = useAuth()
  const shell = useShell()
  const navigate = useNavigate()
  const location = useLocation()
  const prompt = (location.state as { prompt?: string } | null)?.prompt
  if (!user) return null
  return (
    <Dashboard
      user={user}
      sessionId={sessionId}
      initialPrompt={prompt}
      onClearInitialPrompt={() => navigate(location.pathname, { replace: true, state: null })}
      onSessionCreated={id => navigate(`/app/chat/${id}`, { replace: true })}
      onNewChat={() => navigate('/app/chat')}
      onSavedChanged={shell.refreshSaved}
      onOpenItemDetail={item => navigate(itemPath(item))}
      onOpenMobileNav={shell.openMobileNav}
    />
  )
}

export function DiscoverPage() {
  const navigate = useNavigate()
  return <CatalogExplorer onOpenItemDetail={item => navigate(itemPath(item))} />
}

export function ItemPage() {
  const { itemId = '' } = useParams()
  const { user } = useAuth()
  const shell = useShell()
  const navigate = useNavigate()
  // Opening a product counts as an interaction in long-term memory (shown on the Insights page).
  useEffect(() => { if (itemId) recordInteraction(itemId) }, [itemId])
  if (!user) return null
  return (
    <ItemDetail
      itemId={itemId}
      isSaved={shell.savedIds.has(itemId)}
      onToggleSave={item => toggleSavedItem(user.user_id, item.item_id).then(shell.refreshSaved).catch(() => {})}
      onFeedback={(id, type) => { submitFeedback({ user_id: user.user_id, item_id: id, feedback_type: type }).catch(() => {}) }}
      onAskChat={query => navigate('/app/chat', { state: { prompt: query } })}
    />
  )
}

export function SavedPage({ tab }: { tab: 'saved' | 'history' | 'feedback' }) {
  const { user } = useAuth()
  const navigate = useNavigate()
  if (!user) return null
  return (
    <SavedItemsView
      user={user}
      tab={tab}
      onTabChange={t => navigate(`/app/${t}`)} // 'history' opens the dedicated History page
      onResumeChat={id => navigate(`/app/chat/${id}`)}
      onStartChat={() => navigate('/app/chat')}
      onOpenItemDetail={item => navigate(itemPath(item))}
    />
  )
}

export function OnboardingPage() {
  const { user, setUser } = useAuth()
  const navigate = useNavigate()
  if (!user) return null
  return (
    <PreferenceSetup
      user={user}
      onComplete={u => { setUser(u); navigate('/app/chat', { replace: true }) }}
      // Skipping still marks onboarding as done, so the guard stops sending the user back here.
      onSkip={() => saveUserPreferences(user.user_id, {})
        .then(r => { setUser(r.user); navigate('/app/chat', { replace: true }) })
        .catch(() => navigate('/app/chat'))}
    />
  )
}

export function AuthRoute({ mode }: { mode: 'login' | 'register' }) {
  const { setUser } = useAuth()
  const navigate = useNavigate()
  const location = useLocation()
  const state = location.state as { from?: string; prompt?: string } | null
  return (
    <AuthPage
      key={mode}
      initialMode={mode}
      onModeChange={m => navigate(m === 'login' ? '/login' : '/signup', { replace: true, state })}
      onBackToHome={() => navigate('/')}
      onAuthSuccess={u => {
        setUser(u)
        if (u.is_first_time) navigate('/onboarding', { replace: true })
        else navigate(state?.from || '/app/chat', { replace: true, state: state?.prompt ? { prompt: state.prompt } : null })
      }}
    />
  )
}

export function NotFoundPage() {
  // Inside the app, stay in the app: no link out to the public landing page.
  const inApp = useLocation().pathname.startsWith('/app')
  return (
    <div className="min-h-[70vh] grid place-items-center px-5 text-center">
      <div>
        <p className="font-mono text-sm text-faint">404</p>
        <h1 className="display mt-2 text-[44px] md:text-[64px]">This page does not exist</h1>
        <p className="mt-3 text-muted">The link may be old, or the address has a typo.</p>
        <div className="mt-6 flex justify-center gap-3">
          {inApp
            ? <Link to="/app/chat" className={btnPrimary}>Back to the assistant</Link>
            : <>
                <Link to="/" className={btnPrimary}>Go to home</Link>
                <Link to="/app/chat" className="inline-flex items-center rounded-md border border-line bg-surface px-4 py-2.5 text-sm font-semibold hover:bg-surface-muted">Open the app</Link>
              </>}
        </div>
      </div>
    </div>
  )
}
