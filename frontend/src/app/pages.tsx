/** Route-level wrappers: read the URL, wire existing components to navigation and the app shell. */
import { Link, Navigate, useLocation, useNavigate, useParams } from 'react-router'
import { Dashboard, STARTERS } from '../components/dashboard/Dashboard'
import { buttonClass } from '../landing/motion'
import { CatalogExplorer } from '../components/CatalogExplorer'
import { ItemDetail } from '../components/ItemDetail'
import { SavedItemsView, type SavedTab } from '../components/saved/SavedItemsView'
import { PreferenceSetup } from '../components/onboarding/PreferenceSetup'
import { AuthPage } from '../components/auth/AuthPage'
import { recordInteraction, saveUserPreferences, submitFeedback, toggleSavedItem } from '../api'
import { useEffect } from 'react'
import type { Item } from '../types'
import { useAuth } from './auth'
import { useShell } from './AppShell'
import { btnPrimary } from '../landing/ui'
import { toast, toastError } from './toast'

/** Save or unsave, then tell the user how it went (Undo on remove). */
function toggleSave(userId: string, item: Item, setSaved: (itemId: string, saved: boolean) => void) {
  toggleSavedItem(userId, item.item_id)
    .then(r => {
      setSaved(item.item_id, r.is_saved)
      if (r.is_saved) toast('Saved')
      else toast('Removed from saved', { action: { label: 'Undo', run: () => toggleSave(userId, item, setSaved) } })
    })
    .catch(() => toastError('Could not update your saved items. Try again.'))
}

const itemPath = (item: Item | string) => `/app/items/${encodeURIComponent(typeof item === 'string' ? item : item.item_id)}`

export function ChatPage() {
  const { sessionId } = useParams()
  const { user } = useAuth()
  const shell = useShell()
  const navigate = useNavigate()
  const location = useLocation()
  const handoff = location.state as { prompt?: string; aboutItemId?: string } | null
  const prompt = handoff?.prompt
  if (!user) return null
  return (
    <Dashboard
      user={user}
      sessionId={sessionId}
      initialPrompt={prompt}
      initialAboutItemId={handoff?.aboutItemId}
      returning={shell.returning}
      onClearInitialPrompt={() => navigate(location.pathname, { replace: true, state: null })}
      onSessionCreated={id => navigate(`/app/chat/${id}`, { replace: true })}
      onNewChat={() => navigate('/app/chat')}
      savedItemIds={shell.savedIds}
      onSavedChange={shell.setSaved}
      onOpenItemDetail={item => navigate(itemPath(item))}
      onOpenMobileNav={shell.openMobileNav}
    />
  )
}

export function DiscoverPage() {
  const { user } = useAuth()
  const shell = useShell()
  const navigate = useNavigate()
  if (!user) return null
  return (
    <CatalogExplorer
      onOpenItemDetail={item => navigate(itemPath(item))}
      savedIds={shell.savedIds}
      onToggleSave={item => toggleSave(user.user_id, item, shell.setSaved)}
    />
  )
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
      onToggleSave={item => toggleSave(user.user_id, item, shell.setSaved)}
      onFeedback={(id, type) => { submitFeedback({ user_id: user.user_id, item_id: id, feedback_type: type })
        .then(() => toast(type === 'like' ? 'Got it. More picks like this.' : 'Got it. Fewer picks like this.'))
        .catch(() => toastError('Could not record that. Try again.')) }}
      onAskChat={(query, id) => navigate('/app/chat', { state: { prompt: query, aboutItemId: id } })}
    />
  )
}

export function SavedPage({ tab }: { tab: SavedTab }) {
  const { user } = useAuth()
  const shell = useShell()
  const navigate = useNavigate()
  if (!user) return null
  return (
    <SavedItemsView
      user={user}
      tab={tab}
      onTabChange={t => navigate(`/app/${t}`)}
      onStartChat={() => navigate('/app/chat')}
      onOpenItemDetail={item => navigate(itemPath(item))}
      onSavedChanged={shell.refreshSaved}
    />
  )
}

export function OnboardingPage() {
  const { user, setUser } = useAuth()
  const navigate = useNavigate()
  if (!user) return null
  // Only for the first visit; later changes happen in Settings → Personalization.
  if (!user.is_first_time) return <Navigate to="/app/chat" replace />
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
  const navigate = useNavigate()
  return (
    <div className="min-h-[70vh] grid place-items-center px-5 py-12 text-center">
      <div className="max-w-2xl">
        <p className="eyebrow">Error 404</p>
        <h1 className="display mt-2 text-[44px] md:text-[64px]">This page does not <span className="hl">exist</span></h1>
        <p className="mt-3 text-muted">The link may be old, or the address has a typo.</p>
        {inApp && (
          <>
            <p className="mt-8 text-[14px] font-medium">Or ask the assistant something:</p>
            <ul className="mt-3 grid gap-2 text-left sm:grid-cols-2">
              {STARTERS.map(({ icon: Icon, label, prompt }) => (
                <li key={label}>
                  <button type="button" onClick={() => navigate('/app/chat', { state: { prompt } })}
                    className="flex w-full items-center gap-3 rounded-xl border-[1.5px] border-line bg-surface p-3 text-left transition-colors hover:border-ink cursor-pointer">
                    <span className="grid size-9 shrink-0 place-items-center rounded-lg border-2 border-ink bg-accent text-paper"><Icon className="size-4" aria-hidden /></span>
                    <span className="min-w-0"><span className="label-cond block text-[16px]">{label}</span><span className="block truncate text-[12.5px] text-muted">{prompt}</span></span>
                  </button>
                </li>
              ))}
            </ul>
          </>
        )}
        <div className="mt-8 flex justify-center gap-3">
          {inApp
            ? <Link to="/app/chat" className={btnPrimary}>Back to the assistant</Link>
            : <>
                <Link to="/" className={btnPrimary}>Go to home</Link>
                <Link to="/app/chat" className={buttonClass('secondary')}>Open the app</Link>
              </>}
        </div>
      </div>
    </div>
  )
}
