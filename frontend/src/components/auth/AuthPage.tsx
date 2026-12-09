import React, { useEffect, useState } from 'react'
import { Eye, EyeOff, ArrowRight, ArrowLeft, AlertCircle, Check } from 'lucide-react'
import { registerUser, loginUserWithEmail, fetchAuthConfig } from '../../api'
import { UserProfile } from '../../types'
import { Logo } from '../../landing/Nav'
import { btnPrimary } from '../../landing/ui'

interface AuthPageProps {
  onAuthSuccess: (user: UserProfile) => void
  onBackToHome: () => void
  initialMode?: 'login' | 'register'
  /** Lets the route keep the URL in step (/login vs /signup). */
  onModeChange?: (mode: 'login' | 'register') => void
}

const DEMO = [
  { email: 'alex@recoza.io', name: 'Alex Rivera', tag: 'Creative builder' },
  { email: 'sarah@recoza.io', name: 'Sarah Jenkins', tag: 'Collector' },
]

const input =
  'w-full rounded-md border border-line bg-surface px-3.5 py-2.5 text-base sm:text-sm text-ink placeholder:text-faint focus:outline-2 focus:outline-brand focus:border-brand'

export const AuthPage: React.FC<AuthPageProps> = ({ onAuthSuccess, onBackToHome, initialMode = 'login', onModeChange }) => {
  const [mode, setMode] = useState<'login' | 'register'>(initialMode)
  const [name, setName] = useState('')
  const [email, setEmail] = useState('')
  const [password, setPassword] = useState('')
  const [showPassword, setShowPassword] = useState(false)
  const [loading, setLoading] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [notice, setNotice] = useState<string | null>(null)

  // The server set an HttpOnly session cookie; nothing to store here.
  const finish = (res: { user: UserProfile }) => onAuthSuccess(res.user)

  const [demoEnabled, setDemoEnabled] = useState(false)
  useEffect(() => { fetchAuthConfig().then(c => setDemoEnabled(c.demo_accounts)) }, [])

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault()
    setError(null)
    if (!email.trim() || !password.trim()) return setError('Please enter your email and password.')
    if (mode === 'register' && !name.trim()) return setError('Please enter your full name.')
    if (mode === 'register' && password.length < 8) return setError('Password must be at least 8 characters.')

    setLoading(true)
    setNotice(null)
    try {
      if (mode === 'register') {
        const res = await registerUser(name.trim(), email.trim(), password)
        if (res.needs_confirmation || !res.user) {
          setNotice(res.message)
          setMode('login')
          setPassword('')
          return
        }
        finish({ user: res.user })
      } else {
        finish(await loginUserWithEmail(email.trim(), password))
      }
    } catch (err: any) {
      setError(err.message || 'Authentication failed. Please check your details.')
    } finally {
      setLoading(false)
    }
  }

  // Demo personas are seeded by the backend with this password (storage.py).
  const handleQuickLogin = async (demoEmail: string) => {
    setError(null)
    setLoading(true)
    try {
      finish(await loginUserWithEmail(demoEmail, 'recoza123'))
    } catch (err: any) {
      setError(err.message || 'Demo login failed')
    } finally {
      setLoading(false)
    }
  }

  const switchMode = (m: 'login' | 'register') => { setMode(m); setError(null); setNotice(null); onModeChange?.(m) }

  return (
    <div className="min-h-screen bg-app text-ink font-sans grid lg:grid-cols-[1fr_1.1fr]">
      {/* Left: what an account gives you */}
      <aside className="hidden lg:flex flex-col justify-between bg-brand-deep text-white p-12">
        <button onClick={onBackToHome} className="self-start cursor-pointer rounded-md bg-surface px-3 py-2" aria-label="Back to home">
          <Logo />
        </button>
        <div>
          <h1 className="font-display text-4xl font-semibold tracking-[-0.025em] leading-tight max-w-md">
            Pick up where your last conversation left off
          </h1>
          <ul className="mt-8 space-y-3 text-emerald-50/90">
            {[
              'Your preferences shape every ranking',
              'Likes and dislikes update your long-term memory',
              'Saved items and past chats stay in one place',
            ].map(t => (
              <li key={t} className="flex gap-2.5"><Check className="size-5 text-emerald-300 shrink-0" aria-hidden />{t}</li>
            ))}
          </ul>
        </div>
        <p className="text-sm text-emerald-100/60">GraphRAG-MAR · final-year B.Tech project</p>
      </aside>

      {/* Right: form */}
      <main className="flex flex-col px-5 py-8 sm:px-10">
        <div className="flex items-center justify-between">
          <button onClick={onBackToHome} className="inline-flex items-center gap-1.5 text-sm text-muted hover:text-ink cursor-pointer">
            <ArrowLeft className="size-4" aria-hidden /> Back to home
          </button>
          <span className="lg:hidden"><Logo /></span>
        </div>

        <div className="w-full max-w-sm m-auto py-10">
          <h2 className="font-display text-3xl font-semibold tracking-[-0.02em]">
            {mode === 'login' ? 'Sign in' : 'Create your account'}
          </h2>
          <p className="mt-2 text-muted">
            {mode === 'login' ? 'New here? ' : 'Already have an account? '}
            <button onClick={() => switchMode(mode === 'login' ? 'register' : 'login')} className="font-medium text-brand hover:text-brand-strong underline-offset-4 hover:underline cursor-pointer">
              {mode === 'login' ? 'Create an account' : 'Sign in'}
            </button>
          </p>

          {notice && (
            <p role="status" className="mt-6 flex items-start gap-2 rounded-md border border-brand/30 bg-brand-soft px-3.5 py-3 text-sm text-brand-strong">
              <Check className="size-4 mt-0.5 shrink-0" aria-hidden />{notice}
            </p>
          )}
          {error && (
            <p role="alert" className="mt-6 flex items-start gap-2 rounded-md border border-rose-200 bg-rose-50 px-3.5 py-3 text-sm text-rose-700">
              <AlertCircle className="size-4 mt-0.5 shrink-0" aria-hidden />{error}
            </p>
          )}

          <form onSubmit={handleSubmit} className="mt-6 space-y-4" noValidate>
            {mode === 'register' && (
              <div>
                <label htmlFor="auth-name" className="block text-sm font-medium mb-1.5">Full name</label>
                <input id="auth-name" autoComplete="name" value={name} onChange={e => setName(e.target.value)} className={input} />
              </div>
            )}
            <div>
              <label htmlFor="auth-email" className="block text-sm font-medium mb-1.5">Email</label>
              <input id="auth-email" type="email" autoComplete="email" value={email} onChange={e => setEmail(e.target.value)} placeholder="you@example.com" className={input} />
            </div>
            <div>
              <label htmlFor="auth-password" className="block text-sm font-medium mb-1.5">Password</label>
              <div className="relative">
                <input
                  id="auth-password" type={showPassword ? 'text' : 'password'}
                  autoComplete={mode === 'login' ? 'current-password' : 'new-password'}
                  value={password} onChange={e => setPassword(e.target.value)} className={`${input} pr-11`}
                />
                <button
                  type="button" onClick={() => setShowPassword(s => !s)}
                  className="absolute right-1 top-1/2 -translate-y-1/2 p-2 text-faint hover:text-ink cursor-pointer"
                  aria-label={showPassword ? 'Hide password' : 'Show password'}
                >
                  {showPassword ? <EyeOff className="size-4" /> : <Eye className="size-4" />}
                </button>
              </div>
              {mode === 'register' && <p className="mt-1.5 text-xs text-faint">At least 8 characters.</p>}
            </div>
            <button type="submit" disabled={loading} className={`${btnPrimary} w-full py-3`}>
              {loading ? 'Please wait…' : mode === 'login' ? 'Sign in' : 'Create account'}
              {!loading && <ArrowRight className="size-4" aria-hidden />}
            </button>
          </form>

          {demoEnabled && <div className="mt-10">
            <p className="text-sm font-medium">Or try a demo profile</p>
            <p className="text-xs text-faint mt-0.5">Pre-seeded accounts with history, so recommendations are personalised straight away.</p>
            <div className="mt-3 grid grid-cols-2 gap-2">
              {DEMO.map(d => (
                <button
                  key={d.email} type="button" disabled={loading} onClick={() => handleQuickLogin(d.email)}
                  className="rounded-md border border-line bg-surface p-3 text-left hover:border-brand/40 hover:bg-brand-soft/40 transition-colors cursor-pointer disabled:opacity-50"
                >
                  <span className="block text-sm font-semibold">{d.name}</span>
                  <span className="block text-xs text-faint">{d.tag}</span>
                </button>
              ))}
            </div>
          </div>}
        </div>
      </main>
    </div>
  )
}
export default AuthPage
