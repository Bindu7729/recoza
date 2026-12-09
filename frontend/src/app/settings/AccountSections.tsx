import { useState, type FormEvent } from 'react'
import { useNavigate } from 'react-router'
import { changePassword, deleteAccount, logoutEverywhere, updateProfile } from '../../api'
import { useAuth } from '../auth'
import { useSettings } from './SettingsLayout'
import { ConfirmDialog, Row, SectionHeader, SettingsCard, Status, btnDanger, btnDark, btnLine, inputCls } from './ui'

type St = { kind: 'idle' | 'ok' | 'error'; text?: string }
const idle: St = { kind: 'idle' }
const errText = (e: unknown) => (e instanceof Error ? e.message : 'Something went wrong.')

const ACCOUNT_LABEL = {
  supabase: { text: 'Supabase account', cls: 'border-brand/30 bg-brand-soft text-brand-strong' },
  demo: { text: 'Demo profile', cls: 'border-stamp-line bg-stamp-soft text-stamp' },
  local: { text: 'Local account', cls: 'border-line bg-app text-muted' },
} as const

export function ProfileSection() {
  const { user, account } = useSettings()
  const { setUser } = useAuth()
  const [name, setName] = useState(user.name)
  const [role, setRole] = useState(user.role || '')
  const [bio, setBio] = useState(user.bio || '')
  const [saving, setSaving] = useState(false)
  const [st, setSt] = useState<St>(idle)
  const dirty = name !== user.name || role !== (user.role || '') || bio !== (user.bio || '')

  const save = async (e: FormEvent) => {
    e.preventDefault()
    if (!name.trim()) return setSt({ kind: 'error', text: 'Name cannot be empty.' })
    setSaving(true); setSt(idle)
    try { const r = await updateProfile({ name, role, bio }); setUser(r.user); setSt({ kind: 'ok', text: 'Profile saved' }) }
    catch (e) { setSt({ kind: 'error', text: errText(e) }) }
    finally { setSaving(false) }
  }

  const badge = account ? ACCOUNT_LABEL[account.type] : null
  return (
    <>
      <SectionHeader title="Profile" description="How you appear in Recoza." />
      <form onSubmit={save}>
        <SettingsCard
          title="Your details"
          footer={<><Status state={st} /><button type="submit" disabled={!dirty || saving} className={btnDark}>{saving ? 'Saving…' : 'Save changes'}</button></>}
        >
          <div className="flex items-center gap-4 mb-6">
            <div className="size-14 rounded-full bg-brand text-white grid place-items-center text-xl font-semibold" aria-hidden>
              {(name || 'U')[0].toUpperCase()}
            </div>
            <div className="min-w-0">
              <p className="font-medium truncate">{user.email}</p>
              {badge && <span className={`mt-1 inline-block rounded-md border px-2 py-0.5 text-xs font-medium ${badge.cls}`}>{badge.text}</span>}
            </div>
          </div>
          <div className="grid gap-4 sm:grid-cols-2">
            <label className="text-sm font-medium">Display name
              <input value={name} onChange={e => setName(e.target.value)} maxLength={60} className={`${inputCls} mt-1.5`} autoComplete="name" />
            </label>
            <label className="text-sm font-medium">Role
              <input value={role} onChange={e => setRole(e.target.value)} maxLength={40} placeholder="e.g. Collector, Parent, Student" className={`${inputCls} mt-1.5`} />
            </label>
            <label className="text-sm font-medium sm:col-span-2">Bio
              <textarea value={bio} onChange={e => setBio(e.target.value)} maxLength={280} rows={3} placeholder="A line about what you usually look for" className={`${inputCls} mt-1.5 resize-y`} />
              <span className="mt-1 block text-xs text-faint text-right">{bio.length}/280</span>
            </label>
          </div>
        </SettingsCard>
      </form>
    </>
  )
}

export function SecuritySection() {
  const { user, account, reloadAccount } = useSettings()
  const { signOut } = useAuth()
  const navigate = useNavigate()
  const [cur, setCur] = useState('')
  const [next, setNext] = useState('')
  const [confirm, setConfirm] = useState('')
  const [busy, setBusy] = useState(false)
  const [st, setSt] = useState<St>(idle)
  const [askAll, setAskAll] = useState(false)
  const isDemo = account?.type === 'demo'

  const submit = async (e: FormEvent) => {
    e.preventDefault()
    if (next.length < 8) return setSt({ kind: 'error', text: 'New password must be at least 8 characters.' })
    if (next !== confirm) return setSt({ kind: 'error', text: 'The new passwords do not match.' })
    setBusy(true); setSt(idle)
    try { await changePassword(cur, next); setCur(''); setNext(''); setConfirm(''); setSt({ kind: 'ok', text: 'Password updated' }) }
    catch (e) { setSt({ kind: 'error', text: errText(e) }) }
    finally { setBusy(false) }
  }

  return (
    <>
      <SectionHeader title="Account & security" description="Sign-in details and active sessions." />
      <div className="space-y-6">
        <form onSubmit={submit} noValidate>
          <SettingsCard
            title="Change password"
            description={isDemo
              ? 'Demo profiles are shared by everyone testing the app, so their password stays fixed.'
              : account?.type === 'supabase' ? 'Your password is managed by Supabase Auth. We check your current password before changing it.' : undefined}
            footer={<><Status state={st} /><button type="submit" disabled={isDemo || busy || !cur || !next} className={btnDark}>{busy ? 'Updating…' : 'Update password'}</button></>}
          >
            <input type="email" value={user.email} autoComplete="username" readOnly hidden />
            <div className="grid gap-4 sm:grid-cols-3">
              {([['Current password', cur, setCur, 'current-password'], ['New password', next, setNext, 'new-password'], ['Confirm new password', confirm, setConfirm, 'new-password']] as const).map(([label, v, set, ac]) => (
                <label key={label} className="text-sm font-medium">{label}
                  <input type="password" value={v} onChange={e => set(e.target.value)} disabled={isDemo} autoComplete={ac} className={`${inputCls} mt-1.5`} />
                </label>
              ))}
            </div>
          </SettingsCard>
        </form>

        <SettingsCard
          title="Sessions"
          description="Signing in on a browser creates a session that lasts 7 days. It is stored in a secure cookie that page scripts cannot read."
          footer={<>
            <button onClick={() => { navigate('/'); signOut() }} className={btnLine}>Sign out</button>
            <button onClick={() => setAskAll(true)} className={btnDanger}>Sign out everywhere</button>
          </>}
        >
          <Row label="Sign-in method" hint={user.email}>
            <span className="text-sm text-muted">{account ? ACCOUNT_LABEL[account.type].text : '…'}</span>
          </Row>
          <Row label="Active sessions" hint="Browsers currently signed in to this account">
            <span className="font-mono text-sm">{account?.active_sessions ?? '…'}</span>
          </Row>
        </SettingsCard>
      </div>

      <ConfirmDialog
        open={askAll} onClose={() => setAskAll(false)}
        title="Sign out everywhere?" confirmLabel="Sign out everywhere"
        body="Every browser signed in to this account, including this one, will be signed out."
        onConfirm={async () => { await logoutEverywhere(); reloadAccount(); navigate('/'); await signOut() }}
      />
    </>
  )
}

export function DangerSection() {
  const { account } = useSettings()
  const { signOut } = useAuth()
  const navigate = useNavigate()
  const [ask, setAsk] = useState(false)
  const isDemo = account?.type === 'demo'
  return (
    <>
      <SectionHeader title="Danger zone" description="Actions here cannot be undone." />
      <SettingsCard
        tone="danger" title="Delete account"
        description={<>
          Permanently deletes your profile, preferences, saved items, chats, feedback and learned memory from Recoza.
          {account?.type === 'supabase' && !account.supabase_admin_delete && ' Your Supabase login itself is not removed, because the server has no admin key configured; ask the project owner to remove it.'}
          {isDemo && ' Demo profiles cannot be deleted.'}
        </>}
        footer={<button onClick={() => setAsk(true)} disabled={isDemo} className={btnDanger}>Delete my account</button>}
      />
      <ConfirmDialog
        open={ask} onClose={() => setAsk(false)}
        title="Delete your account?" confirmLabel="Delete permanently" requireText="DELETE"
        body="This removes all of your Recoza data immediately. It cannot be undone. Export your data first if you want a copy."
        onConfirm={async () => { await deleteAccount(); navigate('/'); await signOut() }}
      />
    </>
  )
}
