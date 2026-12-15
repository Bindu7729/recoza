/**
 * Auth screens in Paper & Ink (StudyHub's auth layout): brand panel on the left (desktop), form on the right.
 * This file: the shared layout and fields, sign in / create account, and the "already signed in" card.
 * Forgot / reset password live in RecoverPages.tsx.
 */
import { useEffect, useId, useState, type FormEvent, type InputHTMLAttributes, type ReactNode } from 'react'
import { Link } from 'react-router'
import { AlertCircle, ArrowLeft, ArrowRight, Check, Eye, EyeOff, LogOut } from 'lucide-react'
import { registerUser, loginUserWithEmail, fetchAuthConfig } from '../../api'
import type { UserProfile } from '../../types'
import { PaperMark } from '../../landing/Nav'
import { buttonClass } from '../../landing/motion'

/* ---------- layout ---------- */

const POINTS = [
  ['Your taste shapes every ranking', 'Interests, budget and the communities you like decide what comes first.'],
  ['It remembers, then lets go', 'Likes and dislikes update your long-term memory; older ones count a little less.'],
  ['Everything in one place', 'Saved products, feedback and past conversations, ready when you come back.'],
] as const

function BrandPanel() {
  return (
    <section className="hidden flex-col justify-between border-r-[2.4px] border-line p-12 lg:flex xl:p-16">
      <header className="flex items-center justify-between gap-3">
        <Link to="/" aria-label="Recoza home"><PaperMark /></Link>
        <HomeLink />
      </header>
      <div className="my-12">
        <p className="note -rotate-2">recommendations that explain themselves ↓</p>
        <h1 className="display mt-3 text-[64px] xl:text-[80px]">
          Pick up <br />
          <span className="hl my-1">where you</span>
          <br />
          left off.
        </h1>
      </div>
      <ol className="border-t-[2.4px] border-line">
        {POINTS.map(([title, body], i) => (
          <li key={title} className="flex gap-5 border-b-[1.5px] border-hair py-4">
            <span className="display text-[32px] leading-none text-accent">0{i + 1}</span>
            <span>
              <span className="label-cond block text-[19px]">{title}</span>
              <span className="text-[14px] text-body">{body}</span>
            </span>
          </li>
        ))}
      </ol>
    </section>
  )
}

function HomeLink() {
  return (
    <Link to="/" className="inline-flex items-center gap-1.5 font-mono text-[12px] uppercase tracking-wider text-mute hover:text-ink">
      <ArrowLeft className="size-3.5" aria-hidden /> Home
    </Link>
  )
}

/** Page frame for every auth screen. `landing` switches on the Paper & Ink tokens (index.css). */
export function AuthLayout({ children }: { children: ReactNode }) {
  return (
    <div className="landing min-h-svh lg:grid lg:grid-cols-2">
      <BrandPanel />
      <main className="flex min-h-svh flex-col px-4 py-6 sm:px-10">
        <div className="flex items-center justify-between border-b-[1.5px] border-hair pb-3 lg:hidden">
          <Link to="/" aria-label="Recoza home"><PaperMark /></Link>
          <HomeLink />
        </div>
        <div className="m-auto w-full max-w-[440px] py-10">{children}</div>
      </main>
    </div>
  )
}

export function AuthHeading({ title, children }: { title: ReactNode; children?: ReactNode }) {
  return (
    <div className="mb-6">
      <h2 className="display text-[44px] sm:text-[52px]">{title}</h2>
      {children && <p className="mt-2 text-[15px] leading-relaxed text-body">{children}</p>}
    </div>
  )
}

/* ---------- fields and messages ---------- */

const fieldCls =
  'h-12 w-full rounded-xl border-2 bg-card px-4 text-[16px] text-ink outline-none transition-colors placeholder:text-mute focus:border-accent'

type FieldProps = InputHTMLAttributes<HTMLInputElement> & { label: string; error?: string; hint?: ReactNode; aside?: ReactNode }

export function Field({ label, error, hint, aside, id, className = '', ...rest }: FieldProps) {
  const auto = useId()
  const fid = id ?? auto
  const describedBy = error ? `${fid}-err` : hint ? `${fid}-hint` : undefined
  return (
    <div>
      <div className="mb-1.5 flex items-center justify-between gap-3">
        <label htmlFor={fid} className="font-mono text-[11px] uppercase tracking-wider text-mute">{label}</label>
        {aside}
      </div>
      <input
        id={fid} aria-invalid={!!error} aria-describedby={describedBy}
        className={`${fieldCls} ${error ? 'border-danger' : 'border-line'} ${className}`} {...rest}
      />
      {error ? <p id={`${fid}-err`} className="mt-1.5 text-[13px] text-danger">{error}</p>
        : hint ? <div id={`${fid}-hint`} className="mt-1.5 text-[13px] text-mute">{hint}</div> : null}
    </div>
  )
}

export function PasswordField(props: Omit<FieldProps, 'type'>) {
  const [visible, setVisible] = useState(false)
  return (
    <div className="relative">
      <Field {...props} type={visible ? 'text' : 'password'} className="pr-12" />
      <button
        type="button" onClick={() => setVisible(v => !v)} aria-label={visible ? 'Hide password' : 'Show password'}
        className="absolute right-1.5 top-[26px] grid size-10 cursor-pointer place-items-center rounded-lg text-mute hover:text-ink"
      >
        {visible ? <EyeOff className="size-[18px]" aria-hidden /> : <Eye className="size-[18px]" aria-hidden />}
      </button>
    </div>
  )
}

/** Rough strength: length first, then variety. Advice only; the server's rule is 8+ characters. */
export function passwordScore(p: string) {
  if (p.length < 8) return 0
  return 1 + Number(p.length >= 12) + Number(/[a-z]/.test(p) && /[A-Z]/.test(p)) + Number(/[\d\W_]/.test(p))
}
const STRENGTH = [
  ['Too short', 'bg-danger'], ['Weak', 'bg-accent'], ['Okay', 'bg-gold'], ['Good', 'bg-note'], ['Strong', 'bg-note'],
] as const

export function StrengthMeter({ password }: { password: string }) {
  if (!password) return <span>At least 8 characters. Longer is stronger.</span>
  const score = Math.min(passwordScore(password), 4)
  const [label, fill] = STRENGTH[score]
  return (
    <span className="flex items-center gap-3">
      <span aria-hidden className="flex flex-1 gap-1">
        {[1, 2, 3, 4].map(i => <span key={i} className={`h-1.5 flex-1 rounded-full ${i <= Math.max(score, 1) ? fill : 'bg-card-2'}`} />)}
      </span>
      <span className="w-16 text-right font-mono text-[12px] uppercase tracking-wider">{label}</span>
    </span>
  )
}

/** Status box: a tinted fill with a full hairline border in the same tone (DESIGN: no side bars). */
export function Notice({ tone, children }: { tone: 'error' | 'success'; children: ReactNode }) {
  const t = tone === 'error'
    ? 'border-[color-mix(in_oklab,var(--danger)_35%,var(--card))] bg-[color-mix(in_oklab,var(--danger)_8%,var(--card))] text-danger'
    : 'border-[color-mix(in_oklab,var(--note)_35%,var(--card))] bg-[color-mix(in_oklab,var(--note)_10%,var(--card))] text-note'
  const Icon = tone === 'error' ? AlertCircle : Check
  return (
    <p role={tone === 'error' ? 'alert' : 'status'} className={`mb-5 flex items-start gap-2 rounded-xl border-[1.5px] px-3.5 py-3 text-[14px] leading-snug ${t}`}>
      <Icon className="mt-0.5 size-4 shrink-0" aria-hidden />
      <span>{children}</span>
    </p>
  )
}

const validEmail = (e: string) => /^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(e.trim())

/* ---------- sign in / create account ---------- */

const DEMO = [
  { email: 'alex@recoza.io', name: 'Alex Rivera', tag: 'Creative builder' },
  { email: 'sarah@recoza.io', name: 'Sarah Jenkins', tag: 'Collector' },
]

type Mode = 'login' | 'register'
type Errors = Partial<Record<'name' | 'email' | 'password' | 'confirm', string>>

interface AuthPageProps {
  onAuthSuccess: (user: UserProfile) => void
  onBackToHome: () => void
  initialMode?: Mode
  /** Lets the route keep the URL in step (/login vs /signup). */
  onModeChange?: (mode: Mode) => void
}

export function AuthPage({ onAuthSuccess, initialMode = 'login', onModeChange }: AuthPageProps) {
  const [mode, setMode] = useState<Mode>(initialMode)
  const [name, setName] = useState('')
  const [email, setEmail] = useState('')
  const [password, setPassword] = useState('')
  const [confirm, setConfirm] = useState('')
  const [errors, setErrors] = useState<Errors>({})
  const [loading, setLoading] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [notice, setNotice] = useState<string | null>(null)
  const [config, setConfig] = useState({ supabase: false, demo_accounts: false, password_reset: false })
  useEffect(() => { fetchAuthConfig().then(setConfig) }, [])

  const register = mode === 'register'
  // Typing in a field clears that field's error, so a fixed value never sits under a stale message.
  const edit = (key: keyof Errors, set: (v: string) => void) => (e: { target: { value: string } }) => {
    set(e.target.value)
    if (errors[key]) setErrors(prev => ({ ...prev, [key]: undefined }))
  }

  const switchMode = (m: Mode) => {
    setMode(m); setErrors({}); setError(null); setNotice(null); setConfirm('')
    onModeChange?.(m)
  }

  const validate = (): Errors => {
    const e: Errors = {}
    if (register && !name.trim()) e.name = 'Enter your name.'
    if (!validEmail(email)) e.email = 'Enter a valid email address.'
    if (!password) e.password = 'Enter your password.'
    else if (register && password.length < 8) e.password = 'Use at least 8 characters.'
    if (register && confirm !== password) e.confirm = 'The passwords do not match.'
    return e
  }

  const handleSubmit = async (ev: FormEvent) => {
    ev.preventDefault()
    const e = validate()
    setErrors(e); setError(null); setNotice(null)
    if (Object.keys(e).length) return
    setLoading(true)
    try {
      if (register) {
        const res = await registerUser(name.trim(), email.trim(), password)
        if (res.needs_confirmation || !res.user) {
          // Supabase wants the email confirmed first: switch to sign in with the email kept.
          setNotice(res.message)
          setMode('login'); onModeChange?.('login')
          setPassword(''); setConfirm('')
          return
        }
        onAuthSuccess(res.user)
      } else {
        onAuthSuccess((await loginUserWithEmail(email.trim(), password)).user)
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Something went wrong. Please try again.')
    } finally {
      setLoading(false)
    }
  }

  // Demo personas are seeded by the backend with this password (storage.py), only when the server enables them.
  const quickLogin = async (demoEmail: string) => {
    setError(null); setLoading(true)
    try { onAuthSuccess((await loginUserWithEmail(demoEmail, 'recoza123')).user) }
    catch (err) { setError(err instanceof Error ? err.message : 'Demo sign-in failed.') }
    finally { setLoading(false) }
  }

  const matches = register && confirm.length > 0 && confirm === password

  return (
    <AuthLayout>
      {/* Sign in | Create account (StudyHub's segmented toggle) */}
      <div className="mb-8 inline-flex rounded-xl border-2 border-line bg-paper p-1" role="group" aria-label="Choose">
        {(['login', 'register'] as const).map(m => (
          <button
            key={m} type="button" aria-pressed={mode === m} onClick={() => mode !== m && switchMode(m)}
            className={`label-cond cursor-pointer rounded-lg px-5 py-1.5 text-[15px] transition-colors ${mode === m ? 'bg-ink text-paper' : 'text-body hover:text-ink'}`}
          >
            {m === 'login' ? 'Sign in' : 'Create account'}
          </button>
        ))}
      </div>

      <AuthHeading title={register ? 'Create your account' : 'Welcome back'}>
        {register
          ? 'Free. Your preferences, saved products and conversations stay with your account.'
          : 'Sign in to pick up your conversations and recommendations.'}
      </AuthHeading>

      {notice && <Notice tone="success">{notice}</Notice>}
      {error && <Notice tone="error">{error}</Notice>}

      <form onSubmit={handleSubmit} className="space-y-4" noValidate>
        {register && (
          <Field
            id="auth-name" label="Full name" autoComplete="name" placeholder="Your name"
            value={name} onChange={edit('name', setName)} error={errors.name}
          />
        )}
        <Field
          id="auth-email" label="Email" type="email" autoComplete="email" inputMode="email" placeholder="you@example.com"
          value={email} onChange={edit('email', setEmail)} error={errors.email}
        />
        <PasswordField
          id="auth-password" label="Password"
          autoComplete={register ? 'new-password' : 'current-password'}
          value={password} onChange={edit('password', setPassword)} error={errors.password}
          hint={register ? <StrengthMeter password={password} /> : undefined}
          aside={!register && config.password_reset && (
            <Link to="/forgot-password" state={{ email }} className="text-[13px] font-semibold text-accent-ink hover:underline">
              Forgot password?
            </Link>
          )}
        />
        {register && (
          <PasswordField
            id="auth-confirm" label="Confirm password" autoComplete="new-password"
            value={confirm} onChange={edit('confirm', setConfirm)} error={errors.confirm}
            hint={matches ? <span className="inline-flex items-center gap-1 text-note"><Check className="size-3.5" aria-hidden /> Passwords match</span> : undefined}
          />
        )}
        <button type="submit" disabled={loading} className={`${buttonClass('primary', 'lg')} mt-2 w-full`}>
          {loading ? 'Please wait…' : register ? 'Create account' : 'Sign in'}
          {!loading && <ArrowRight className="size-5" aria-hidden />}
        </button>
      </form>

      <p className="mt-6 text-center text-[14px] text-body">
        {register ? 'Already have an account? ' : 'New to Recoza? '}
        <button type="button" onClick={() => switchMode(register ? 'login' : 'register')} className="cursor-pointer font-semibold text-accent-ink hover:underline">
          {register ? 'Sign in' : 'Create a free account'}
        </button>
      </p>

      {register && config.supabase && (
        <p className="mt-4 text-center text-[12px] leading-relaxed text-mute">
          Your password is handled by Supabase Auth; Recoza never stores it. You can export or delete your data in Settings.
        </p>
      )}

      {config.demo_accounts && !register && (
        <div className="mt-10">
          <div className="mb-3 flex items-center gap-3">
            <span className="h-[1.5px] flex-1 bg-hair" />
            <span className="font-mono text-[11px] uppercase tracking-wider text-mute">or try a demo profile</span>
            <span className="h-[1.5px] flex-1 bg-hair" />
          </div>
          <div className="grid grid-cols-2 gap-3">
            {DEMO.map(d => (
              <button
                key={d.email} type="button" disabled={loading} onClick={() => quickLogin(d.email)}
                className="brut brut-hover no-press cursor-pointer rounded-xl bg-card p-3 text-left disabled:opacity-50"
              >
                <span className="block text-[14px] font-semibold">{d.name}</span>
                <span className="block text-[12px] text-mute">{d.tag}</span>
              </button>
            ))}
          </div>
        </div>
      )}
    </AuthLayout>
  )
}

/* ---------- already signed in ---------- */

/** Shown on /login, /signup and /forgot-password to someone who is already signed in, instead of a silent redirect. */
export function SignedInCard({ user, onContinue, onSignOut }: { user: UserProfile; onContinue: () => void; onSignOut: () => Promise<void> | void }) {
  const [busy, setBusy] = useState(false)
  return (
    <AuthLayout>
      <div className="text-center">
        <div className="mx-auto grid size-16 place-items-center rounded-full border-[2.4px] border-line bg-accent shadow-[3px_4px_0_var(--hard)]">
          <span className="display text-[28px] text-paper">{(user.name || user.email || '?')[0]}</span>
        </div>
        <h2 className="display mt-5 text-[40px] sm:text-[48px]">You&rsquo;re signed in</h2>
        <p className="mt-2 text-[15px] text-body">
          as <span className="font-semibold text-ink">{user.name}</span>
          {user.email && <> &middot; {user.email}</>}
        </p>
        <div className="mt-8 flex flex-col gap-3">
          <button onClick={onContinue} className={`${buttonClass('primary', 'lg')} w-full`}>
            Continue to Recoza <ArrowRight className="size-5" aria-hidden />
          </button>
          <button
            disabled={busy} onClick={async () => { setBusy(true); try { await onSignOut() } finally { setBusy(false) } }}
            className={`${buttonClass('secondary', 'lg')} w-full`}
          >
            <LogOut className="size-5" aria-hidden /> {busy ? 'Signing out…' : 'Sign out'}
          </button>
        </div>
        <p className="mt-6 text-[13px] text-mute">Not you? Sign out, then sign in with your own account.</p>
      </div>
    </AuthLayout>
  )
}

export default AuthPage
