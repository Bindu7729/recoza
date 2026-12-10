import { useCallback, useEffect, useState } from 'react'
import { Link, NavLink, Outlet, useLocation, useNavigate, useOutletContext } from 'react-router'
import { Bookmark, Brain, Compass, History, LogOut, Menu, MessageSquare, Plus, Search, Settings, Trash2, X } from 'lucide-react'
import { Logo } from '../landing/Nav'
import { deleteChatSession, fetchChatSessions, fetchSavedItems, fetchStats } from '../api'
import type { ChatSessionSummary } from '../types'
import { useAuth } from './auth'
import { ConfirmDialog } from './settings/ui'

export type ShellContext = {
  refreshSessions: () => void
  refreshSaved: () => void
  savedIds: Set<string>
  openMobileNav: () => void
}

export const useShell = () => useOutletContext<ShellContext>()

const NAV = [
  { to: '/app/chat', label: 'Assistant', icon: MessageSquare },
  { to: '/app/discover', label: 'Discover', icon: Compass },
  { to: '/app/saved', label: 'Saved', icon: Bookmark },
  { to: '/app/history', label: 'History', icon: History },
  { to: '/app/insights', label: 'Insights', icon: Brain },
  { to: '/app/settings', label: 'Settings', icon: Settings },
] as const

const navClass = ({ isActive }: { isActive: boolean }) =>
  `flex items-center gap-2.5 rounded-lg px-3 py-2 text-sm transition-colors ${
    isActive ? 'bg-brand-soft text-brand-strong font-semibold' : 'text-muted hover:text-ink hover:bg-surface-muted/70'
  }`

export function AppShell() {
  const { user, signOut } = useAuth()
  const navigate = useNavigate()
  const location = useLocation()
  const [mobileOpen, setMobileOpen] = useState(false)
  const [sessions, setSessions] = useState<ChatSessionSummary[]>([])
  const [savedIds, setSavedIds] = useState<Set<string>>(new Set())
  const [catalogSize, setCatalogSize] = useState<number | null>(null)
  const [query, setQuery] = useState('')
  const [pendingDelete, setPendingDelete] = useState<ChatSessionSummary | null>(null)

  const refreshSessions = useCallback(() => {
    if (user) fetchChatSessions(user.user_id).then(setSessions).catch(() => {})
  }, [user])
  const refreshSaved = useCallback(() => {
    if (user) fetchSavedItems(user.user_id).then(r => setSavedIds(new Set(r.items.map(i => i.item_id)))).catch(() => {})
  }, [user])

  useEffect(() => { refreshSessions(); refreshSaved() }, [refreshSessions, refreshSaved])
  useEffect(() => { fetchStats().then(s => setCatalogSize(s.total_items)).catch(() => {}) }, [])
  useEffect(() => { setMobileOpen(false) }, [location.pathname])

  if (!user) return null

  const deleteSession = async (id: string) => {
    await deleteChatSession(user.user_id, id)
    setSessions(s => s.filter(x => x.session_id !== id))
    if (location.pathname === `/app/chat/${id}`) navigate('/app/chat')
  }

  const visible = sessions.filter(s => s.title.toLowerCase().includes(query.toLowerCase()))

  return (
    <div className="h-screen flex bg-app text-ink font-sans overflow-hidden">
      <aside
        className={`fixed inset-y-0 left-0 z-40 w-72 bg-surface border-r border-line flex flex-col transition-transform duration-200 md:static md:translate-x-0 ${mobileOpen ? 'translate-x-0' : '-translate-x-full'}`}
        aria-label="App navigation"
      >
        <div className="h-14 px-4 flex items-center justify-between border-b border-line">
          <Link to="/" aria-label="Recoza home"><Logo /></Link>
          <button onClick={() => setMobileOpen(false)} className="md:hidden p-1.5 text-muted hover:text-ink" aria-label="Close navigation">
            <X className="size-5" />
          </button>
        </div>

        <div className="p-3">
          <Link to="/app/chat" className="aurora-btn-glow w-full rounded-lg py-2.5 text-sm font-semibold flex items-center justify-center gap-2">
            <Plus className="size-4" aria-hidden /> New chat
          </Link>
        </div>

        <nav className="px-3 space-y-0.5" aria-label="Main">
          {NAV.map(({ to, label, icon: Icon }) => (
            <NavLink key={to} to={to} end={to !== '/app/chat' && to !== '/app/history'} className={navClass}>
              <Icon className="size-4" aria-hidden />
              <span className="flex-1">{label}</span>
              {to === '/app/discover' && catalogSize !== null && <span className="font-mono text-xs text-faint">{catalogSize.toLocaleString()}</span>}
              {to === '/app/saved' && savedIds.size > 0 && <span className="font-mono text-xs text-faint">{savedIds.size}</span>}
            </NavLink>
          ))}
        </nav>

        <div className="mt-4 flex-1 min-h-0 flex flex-col border-t border-line">
          <div className="px-3 pt-3">
            <p className="px-3 text-xs font-semibold uppercase tracking-wide text-faint mb-2">Recent chats</p>
            <label className="relative block">
              <span className="sr-only">Search chats</span>
              <Search className="size-3.5 text-faint absolute left-3 top-1/2 -translate-y-1/2" aria-hidden />
              <input
                value={query} onChange={e => setQuery(e.target.value)} placeholder="Search chats"
                className="w-full rounded-lg border border-line bg-app pl-8 pr-3 py-1.5 text-sm placeholder:text-faint focus:outline-2 focus:outline-brand"
              />
            </label>
          </div>
          <ul className="flex-1 overflow-y-auto px-3 py-2 space-y-0.5">
            {visible.length === 0 && <li className="px-3 py-2 text-sm text-faint">{sessions.length ? 'No matching chats.' : 'No chats yet.'}</li>}
            {visible.map(s => (
              <li key={s.session_id} className="group relative">
                <NavLink to={`/app/chat/${s.session_id}`} className={({ isActive }) => `${navClass({ isActive })} pr-8`}>
                  <span className="truncate">{s.title}</span>
                </NavLink>
                <button
                  onClick={() => setPendingDelete(s)}
                  className="absolute right-1.5 top-1/2 -translate-y-1/2 p-1 rounded text-faint opacity-0 group-hover:opacity-100 focus:opacity-100 hover:text-rose-700 cursor-pointer"
                  aria-label={`Delete chat ${s.title}`}
                >
                  <Trash2 className="size-3.5" />
                </button>
              </li>
            ))}
          </ul>
        </div>

        <div className="p-3 border-t border-line flex items-center gap-2.5">
          <div className="size-8 shrink-0 rounded-full bg-brand text-white grid place-items-center text-sm font-semibold" aria-hidden>
            {(user.name || 'U')[0].toUpperCase()}
          </div>
          <Link to="/app/settings" className="min-w-0 flex-1">
            <span className="block truncate text-sm font-semibold">{user.name}</span>
            <span className="block truncate text-xs text-faint">{user.email}</span>
          </Link>
          <button
            onClick={() => { navigate('/'); signOut() }}
            className="p-1.5 rounded-lg text-muted hover:text-rose-700 hover:bg-rose-50 cursor-pointer" aria-label="Sign out"
          >
            <LogOut className="size-4" />
          </button>
        </div>
      </aside>

      <ConfirmDialog
        open={!!pendingDelete}
        title="Delete this chat?"
        body={<>“{pendingDelete?.title}” and all its messages will be permanently deleted. This cannot be undone.</>}
        confirmLabel="Delete"
        onConfirm={async () => { if (pendingDelete) await deleteSession(pendingDelete.session_id) }}
        onClose={() => setPendingDelete(null)}
      />

      {mobileOpen && <div className="fixed inset-0 z-30 bg-ink/40 md:hidden" onClick={() => setMobileOpen(false)} aria-hidden />}

      <main className="flex-1 min-w-0 overflow-y-auto">
        {!location.pathname.startsWith('/app/chat') && (
          <div className="md:hidden sticky top-0 z-20 h-14 px-4 flex items-center gap-3 border-b border-line bg-app/95 backdrop-blur-sm">
            <button onClick={() => setMobileOpen(true)} className="p-1.5 -ml-1.5 text-ink cursor-pointer" aria-label="Open navigation">
              <Menu className="size-5" />
            </button>
            <Logo />
          </div>
        )}
        <Outlet context={{ refreshSessions, refreshSaved, savedIds, openMobileNav: () => setMobileOpen(true) } satisfies ShellContext} />
      </main>
    </div>
  )
}
