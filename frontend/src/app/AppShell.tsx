import { useCallback, useEffect, useState, type ReactNode } from 'react'
import { Link, NavLink, Outlet, useLocation, useNavigate, useOutletContext } from 'react-router'
import {
  Bookmark, Brain, ChevronsUpDown, Compass, History, LogOut, Menu, MessageSquare,
  PanelLeftClose, PanelLeftOpen, Plus, Settings, SlidersHorizontal, UserRound, X,
} from 'lucide-react'
import { AnimatePresence, MotionConfig, motion } from 'motion/react'
import { Logo } from '../landing/Nav'
import { fetchSavedItems, fetchStats } from '../api'
import { useAuth } from './auth'
import { MenuDivider, MenuItem, Popover, useDismiss } from './menu'

export type ShellContext = {
  refreshSaved: () => void
  savedIds: Set<string>
  openMobileNav: () => void
}

export const useShell = () => useOutletContext<ShellContext>()

// Past chats live on the History page; the sidebar is navigation only.
const NAV = [
  { to: '/app/chat', label: 'Assistant', icon: MessageSquare },
  { to: '/app/discover', label: 'Discover', icon: Compass },
  { to: '/app/saved', label: 'Saved', icon: Bookmark },
  { to: '/app/history', label: 'History', icon: History },
  { to: '/app/insights', label: 'Insights', icon: Brain },
  { to: '/app/settings', label: 'Settings', icon: Settings },
] as const

const isMac = typeof navigator !== 'undefined' && /Mac|iPhone|iPad/.test(navigator.platform)
const NEW_CHAT_KEYS = isMac ? '⇧⌘O' : 'Ctrl+Shift+O'

/** Label shown beside an icon when the sidebar is folded to its icon rail. */
function RailTip({ show, children }: { show: boolean; children: ReactNode }) {
  if (!show) return null
  return (
    <span className="pointer-events-none absolute left-full top-1/2 z-50 ml-3 -translate-y-1/2 whitespace-nowrap rounded-md bg-ink px-2.5 py-1 text-[13px] font-medium text-paper opacity-0 transition-opacity duration-150 group-hover:opacity-100 group-focus-visible:opacity-100 max-md:hidden">
      {children}
    </span>
  )
}

export function AppShell() {
  const { user, signOut } = useAuth()
  const navigate = useNavigate()
  const location = useLocation()
  const [mobileOpen, setMobileOpen] = useState(false)
  // Desktop only: the sidebar folds to an icon rail. Phones keep the slide-out drawer.
  const [collapsed, setCollapsed] = useState(() => localStorage.getItem('recoza:sidebar') === 'collapsed')
  const toggleCollapsed = () => setCollapsed(c => {
    localStorage.setItem('recoza:sidebar', c ? 'open' : 'collapsed')
    return !c
  })
  const [savedIds, setSavedIds] = useState<Set<string>>(new Set())
  const [catalogSize, setCatalogSize] = useState<number | null>(null)
  const [profileOpen, setProfileOpen] = useState(false)
  const closeProfile = useCallback(() => setProfileOpen(false), [])
  const profileRef = useDismiss<HTMLDivElement>(profileOpen, closeProfile)

  const refreshSaved = useCallback(() => {
    if (user) fetchSavedItems(user.user_id).then(r => setSavedIds(new Set(r.items.map(i => i.item_id)))).catch(() => {})
  }, [user])

  useEffect(() => { refreshSaved() }, [refreshSaved])
  useEffect(() => { fetchStats().then(s => setCatalogSize(s.total_items)).catch(() => {}) }, [])
  useEffect(() => { setMobileOpen(false); setProfileOpen(false) }, [location.pathname])

  // Ctrl/⌘ + Shift + O starts a new chat; Escape closes the phone drawer.
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if ((e.ctrlKey || e.metaKey) && e.shiftKey && e.key.toLowerCase() === 'o') { e.preventDefault(); navigate('/app/chat') }
      if (e.key === 'Escape') setMobileOpen(false)
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [navigate])

  if (!user) return null

  const hide = collapsed ? 'md:hidden' : '' // parts of the full sidebar the rail leaves out
  const firstName = (user.name || user.email || 'You').split(' ')[0]

  return (
    <MotionConfig reducedMotion="user">
      <div className="h-dvh flex text-ink overflow-hidden">
        <aside
          className={`fixed inset-y-0 left-0 z-40 flex h-dvh w-72 flex-col border-r-[2.4px] border-ink bg-app transition-[transform,width] duration-[250ms] ease-out md:static md:translate-x-0 ${
            collapsed ? 'md:w-[84px]' : ''} ${mobileOpen ? 'translate-x-0' : '-translate-x-full'}`}
          aria-label="App navigation"
        >
          {/* Brand + collapse */}
          <div className={`flex h-[72px] shrink-0 items-center justify-between gap-2 px-5 ${collapsed ? 'md:justify-center md:px-0' : ''}`}>
            <span className={hide}><Logo /></span>
            <button onClick={() => setMobileOpen(false)} className="grid size-10 place-items-center rounded-lg text-muted hover:bg-surface-muted hover:text-ink md:hidden" aria-label="Close navigation">
              <X className="size-5" />
            </button>
            <button
              onClick={toggleCollapsed} aria-expanded={!collapsed}
              aria-label={collapsed ? 'Expand sidebar' : 'Collapse sidebar'} title={collapsed ? 'Expand sidebar' : 'Collapse sidebar'}
              className="grid size-10 place-items-center rounded-lg text-muted transition-colors duration-150 hover:bg-surface-muted hover:text-ink active:scale-95 cursor-pointer max-md:hidden"
            >
              {collapsed ? <PanelLeftOpen className="size-5" /> : <PanelLeftClose className="size-5" />}
            </button>
          </div>

          {/* New chat: the one rust sticker in the sidebar, so it reads as the primary action */}
          <div className={`shrink-0 px-4 pt-2 pb-5 ${collapsed ? 'md:flex md:justify-center md:px-0' : ''}`}>
            <Link
              to="/app/chat" title={`New chat (${NEW_CHAT_KEYS})`} aria-keyshortcuts={isMac ? 'Meta+Shift+O' : 'Control+Shift+O'}
              className={`group relative flex h-12 items-center justify-center gap-2.5 rounded-xl border-[2.4px] border-ink bg-accent text-paper shadow-[3px_4px_0_var(--hard)] transition-[transform,box-shadow] duration-150 hover:-translate-x-px hover:-translate-y-px hover:shadow-[4px_5px_0_var(--hard)] active:translate-x-0.5 active:translate-y-0.5 active:shadow-[1px_1px_0_var(--hard)] ${
                collapsed ? 'md:size-12' : 'w-full'}`}
            >
              <Plus className="size-5 shrink-0 transition-transform duration-200 group-hover:rotate-90" strokeWidth={2.5} aria-hidden />
              <span className={`label-cond text-[18px] leading-none ${hide}`}>New chat</span>
              <RailTip show={collapsed}>New chat</RailTip>
            </Link>
          </div>

          <p className={`eyebrow px-7 pb-2 ${hide}`}>Menu</p>
          {/* Main navigation */}
          <nav className={`min-h-0 flex-1 space-y-1.5 overflow-y-auto px-4 pb-4 ${collapsed ? 'md:px-3' : ''}`} aria-label="Main">
            {NAV.map(({ to, label, icon: Icon }) => (
              <NavLink
                key={to} to={to} end={to !== '/app/chat' && to !== '/app/history'} aria-label={collapsed ? label : undefined}
                className={({ isActive }) =>
                  `group relative flex h-12 items-center gap-3.5 rounded-xl px-4 transition-colors duration-150 ${
                    isActive ? 'bg-surface-muted text-ink' : 'text-muted hover:bg-surface-muted/60 hover:text-ink'
                  } ${collapsed ? 'md:justify-center md:px-0' : ''}`}
              >
                {({ isActive }) => (
                  <>
                    {isActive && (
                      // One indicator that slides between items instead of a block that jumps.
                      <motion.span layoutId="nav-active" transition={{ duration: 0.2, ease: 'easeOut' }}
                        className="absolute inset-y-2.5 left-0 w-1 rounded-full bg-accent" aria-hidden />
                    )}
                    <Icon className={`size-5 shrink-0 transition-colors duration-150 ${isActive ? 'text-accent' : 'group-hover:text-accent'}`} aria-hidden />
                    <span className={`label-cond flex-1 text-[17px] ${hide}`}>{label}</span>
                    {to === '/app/discover' && catalogSize !== null && (
                      <span className={`rounded-full bg-surface-muted px-2 py-0.5 font-mono text-[11px] text-faint group-hover:bg-paper ${hide}`}>{catalogSize.toLocaleString()}</span>
                    )}
                    {to === '/app/saved' && savedIds.size > 0 && (
                      <span className={`rounded-full bg-accent px-2 py-0.5 font-mono text-[11px] text-paper ${hide}`}>{savedIds.size}</span>
                    )}
                    <RailTip show={collapsed}>{label}</RailTip>
                  </>
                )}
              </NavLink>
            ))}
          </nav>

          {/* Account */}
          <div ref={profileRef} className={`relative shrink-0 border-t-[1.5px] border-line p-3 ${collapsed ? 'md:flex md:justify-center' : ''}`}>
            <button
              type="button" onClick={() => setProfileOpen(o => !o)} aria-haspopup="menu" aria-expanded={profileOpen}
              aria-label={`Account menu for ${user.name || user.email}`}
              className={`group relative flex w-full items-center gap-3 rounded-xl p-2 text-left transition-colors duration-150 hover:bg-surface-muted cursor-pointer ${
                profileOpen ? 'bg-surface-muted' : ''} ${collapsed ? 'md:w-auto' : ''}`}
            >
              <span className="display grid size-10 shrink-0 place-items-center rounded-full border-2 border-ink bg-accent text-[18px] text-paper" aria-hidden>
                {firstName[0]?.toUpperCase()}
              </span>
              <span className={`min-w-0 flex-1 ${hide}`}>
                <span className="block truncate text-[14px] font-semibold">{user.name}</span>
                <span className="block truncate text-[12px] text-faint">{user.email}</span>
              </span>
              <ChevronsUpDown className={`size-4 shrink-0 text-faint transition-colors group-hover:text-ink ${hide}`} aria-hidden />
              <RailTip show={collapsed && !profileOpen}>Account</RailTip>
            </button>
            <Popover open={profileOpen} className={`bottom-full mb-2 origin-bottom-left ${collapsed ? 'md:left-3 md:w-60' : 'inset-x-3'}`}>
              <div className="px-3 pb-2 pt-1.5">
                <p className="truncate text-[14px] font-semibold">{user.name}</p>
                <p className="truncate text-[12px] text-faint">{user.email}</p>
              </div>
              <MenuDivider />
              <MenuItem icon={UserRound} onClick={() => navigate('/app/settings/profile')}>Account</MenuItem>
              <MenuItem icon={SlidersHorizontal} onClick={() => navigate('/app/settings/personalization')}>Personalization</MenuItem>
              <MenuItem icon={Settings} onClick={() => navigate('/app/settings')}>All settings</MenuItem>
              <MenuDivider />
              <MenuItem icon={LogOut} danger onClick={() => { setProfileOpen(false); signOut() }}>Sign out</MenuItem>
            </Popover>
          </div>
        </aside>

        <AnimatePresence>
          {mobileOpen && (
            <motion.div
              initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }} transition={{ duration: 0.2 }}
              className="fixed inset-0 z-30 bg-ink/40 md:hidden" onClick={() => setMobileOpen(false)} aria-hidden
            />
          )}
        </AnimatePresence>

        <main className="flex-1 min-w-0 overflow-y-auto">
          {!location.pathname.startsWith('/app/chat') && (
            <div className="md:hidden sticky top-0 z-20 h-14 px-4 flex items-center gap-3 border-b-[2.4px] border-ink bg-app/95 backdrop-blur-sm">
              <button onClick={() => setMobileOpen(true)} className="p-1.5 -ml-1.5 text-ink cursor-pointer" aria-label="Open navigation">
                <Menu className="size-5" />
              </button>
              <Logo />
            </div>
          )}
          <Outlet context={{ refreshSaved, savedIds, openMobileNav: () => setMobileOpen(true) } satisfies ShellContext} />
        </main>
      </div>
    </MotionConfig>
  )
}
