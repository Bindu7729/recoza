import { useCallback, useEffect, useState } from 'react'
import { NavLink, Outlet, useOutletContext } from 'react-router'
import { Bot, Database, FlaskConical, Palette, ShieldCheck, SlidersHorizontal, TriangleAlert, User } from 'lucide-react'
import { fetchAccount, saveUserPreferences } from '../../api'
import type { AccountInfo, UserPreferences, UserProfile } from '../../types'
import { useAuth } from '../auth'
import { useShell, type ShellContext } from '../AppShell'

export type SettingsContext = {
  user: UserProfile
  account: AccountInfo | null
  reloadAccount: () => void
  /** Saves a partial preferences update and refreshes the signed-in user everywhere. */
  savePreferences: (prefs: Partial<UserPreferences>) => Promise<void>
  /** Sidebar refreshers from the app shell (chat list, saved count). */
  shell: ShellContext
}

export const useSettings = () => useOutletContext<SettingsContext>()

const SECTIONS = [
  { to: 'profile', label: 'Profile', icon: User },
  { to: 'security', label: 'Account & security', icon: ShieldCheck },
  { to: 'assistant', label: 'AI & recommendations', icon: Bot },
  { to: 'personalization', label: 'Personalization', icon: SlidersHorizontal },
  { to: 'privacy', label: 'Privacy & data', icon: Database },
  { to: 'appearance', label: 'Appearance', icon: Palette },
  { to: 'research', label: 'Research & system', icon: FlaskConical },
  { to: 'danger', label: 'Danger zone', icon: TriangleAlert },
] as const

export function SettingsLayout() {
  const { user, setUser } = useAuth()
  const shell = useShell()
  const [account, setAccount] = useState<AccountInfo | null>(null)

  const reloadAccount = useCallback(() => {
    fetchAccount().then(r => { setAccount(r.account); setUser(r.user) }).catch(() => {})
  }, [setUser])
  useEffect(() => { reloadAccount() }, [reloadAccount])

  const savePreferences = useCallback(async (prefs: Partial<UserPreferences>) => {
    if (!user) return
    const res = await saveUserPreferences(user.user_id, prefs)
    setUser(res.user)
  }, [user, setUser])

  if (!user) return null

  return (
    <div className="mx-auto max-w-6xl px-5 sm:px-8 py-8 lg:grid lg:grid-cols-[14rem_1fr] lg:gap-10">
      <nav aria-label="Settings" className="mb-6 lg:mb-0">
        <p className="hidden lg:block px-3 mb-2 text-xs font-semibold uppercase tracking-wide text-faint">Settings</p>
        <ul className="flex lg:flex-col gap-1 overflow-x-auto -mx-1 px-1 pb-1 lg:pb-0">
          {SECTIONS.map(({ to, label, icon: Icon }) => (
            <li key={to} className="shrink-0">
              <NavLink
                to={to}
                className={({ isActive }) => `flex items-center gap-2.5 whitespace-nowrap rounded-lg px-3 py-2 text-sm transition-colors ${
                  isActive ? 'bg-surface border border-line shadow-e1 font-semibold text-ink' : 'border border-transparent text-muted hover:text-ink'
                } ${to === 'danger' ? 'lg:mt-4' : ''}`}
              >
                <Icon className={`size-4 ${to === 'danger' ? 'text-rose-700' : ''}`} aria-hidden />
                {label}
              </NavLink>
            </li>
          ))}
        </ul>
      </nav>
      <div className="min-w-0 max-w-3xl">
        <Outlet context={{ user, account, reloadAccount, savePreferences, shell } satisfies SettingsContext} />
      </div>
    </div>
  )
}
