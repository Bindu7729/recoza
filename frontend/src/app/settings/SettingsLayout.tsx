import { useCallback, useEffect, useState } from 'react'
import { NavLink, Outlet, useOutletContext } from 'react-router'
import { motion } from 'motion/react'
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
  /** Refreshers from the app shell (saved count in the sidebar). */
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
    <div className="mx-auto max-w-6xl px-4 md:px-8 pt-6 pb-12 md:pt-10 lg:grid lg:grid-cols-[16rem_1fr] lg:gap-12">
      <nav aria-label="Settings" className="mb-6 lg:mb-0 lg:sticky lg:top-10 lg:max-h-[calc(100dvh-5rem)] lg:self-start lg:overflow-y-auto lg:overscroll-contain">
        <p className="eyebrow hidden lg:block px-4 mb-3">Settings</p>
        {/* Same language as the app sidebar: soft background and a sliding rust bar for the current section.
            Phones: a scrolling row of pills. */}
        <ul className="no-scrollbar flex lg:flex-col gap-2 lg:gap-1.5 overflow-x-auto -mx-1 px-1 pb-1 lg:pb-0">
          {SECTIONS.map(({ to, label, icon: Icon }) => (
            <li key={to} className={`shrink-0 ${to === 'danger' ? 'lg:mt-4 lg:border-t-[1.5px] lg:border-line lg:pt-4' : ''}`}>
              <NavLink
                to={to}
                className={({ isActive }) => `group relative flex h-11 lg:h-12 items-center gap-3 whitespace-nowrap rounded-xl px-4 transition-colors duration-150 max-lg:border-[1.5px] ${
                  isActive ? 'bg-surface-muted text-ink max-lg:border-ink' : 'text-muted hover:bg-surface-muted/60 hover:text-ink max-lg:border-line'}`}
              >
                {({ isActive }) => (
                  <>
                    {isActive && (
                      <motion.span layoutId="settings-active" transition={{ duration: 0.2, ease: 'easeOut' }}
                        className="absolute inset-y-2.5 left-0 hidden w-1 rounded-full bg-accent lg:block" aria-hidden />
                    )}
                    <Icon className={`size-5 shrink-0 transition-colors duration-150 ${
                      to === 'danger' ? 'text-danger' : isActive ? 'text-accent' : 'group-hover:text-accent'}`} aria-hidden />
                    <span className={`label-cond text-[17px] ${to === 'danger' && !isActive ? 'group-hover:text-danger' : ''}`}>{label}</span>
                  </>
                )}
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
