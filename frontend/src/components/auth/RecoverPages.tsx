/** Forgot password (asks for a reset email) and reset password (the email link lands here). */
import { useEffect, useState, type FormEvent, type ReactNode } from 'react'
import { Link, useLocation } from 'react-router'
import { ArrowLeft, ArrowRight, KeyRound, MailCheck } from 'lucide-react'
import { fetchAuthConfig, requestPasswordReset, resetPassword } from '../../api'
import { useAuth } from '../../app/auth'
import { buttonClass } from '../../landing/motion'
import { AuthHeading, AuthLayout, Field, Notice, PasswordField, StrengthMeter } from './AuthPage'

const RESEND_AFTER = 30 // seconds before "Send again" unlocks

function BackToSignIn() {
  return (
    <p className="mt-6 text-center">
      <Link to="/login" className="inline-flex items-center gap-1.5 font-mono text-[12px] uppercase tracking-wider text-mute hover:text-ink">
        <ArrowLeft className="size-3.5" aria-hidden /> Back to sign in
      </Link>
    </p>
  )
}

/** A round outlined badge above a result message. */
function Badge({ children }: { children: ReactNode }) {
  return (
    <div className="mx-auto mb-5 grid size-14 place-items-center rounded-full border-[2.4px] border-line bg-accent text-paper shadow-[3px_4px_0_var(--hard)]">
      {children}
    </div>
  )
}

export function ForgotPasswordPage() {
  // The sign-in page hands over whatever email was already typed.
  const prefill = (useLocation().state as { email?: string } | null)?.email ?? ''
  const [email, setEmail] = useState(prefill)
  const [fieldError, setFieldError] = useState<string>()
  const [error, setError] = useState<string | null>(null)
  const [loading, setLoading] = useState(false)
  const [sentTo, setSentTo] = useState('')
  const [wait, setWait] = useState(0)
  // null while checking. Resetting by email needs Supabase; without it the server answers 501, so say that up front.
  const [available, setAvailable] = useState<boolean | null>(null)
  useEffect(() => { fetchAuthConfig().then(c => setAvailable(c.password_reset)) }, [])

  useEffect(() => {
    if (!wait) return
    const t = setTimeout(() => setWait(w => w - 1), 1000)
    return () => clearTimeout(t)
  }, [wait])

  const send = async (address: string) => {
    setError(null); setLoading(true)
    try {
      await requestPasswordReset(address)
      setSentTo(address); setWait(RESEND_AFTER)
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not send the reset link.')
    } finally {
      setLoading(false)
    }
  }

  const onSubmit = (e: FormEvent) => {
    e.preventDefault()
    const address = email.trim().toLowerCase()
    if (!/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(address)) return setFieldError('Enter a valid email address.')
    setFieldError(undefined)
    send(address)
  }

  if (available === false) {
    return (
      <AuthLayout>
        <AuthHeading title="Password reset isn't available">
          This server isn&rsquo;t set up to send reset emails, so there is no link to send. Sign in with the password you have,
          or create a new account.
        </AuthHeading>
        <BackToSignIn />
      </AuthLayout>
    )
  }

  if (sentTo) {
    return (
      <AuthLayout>
        <div className="text-center">
          <Badge><MailCheck className="size-6" aria-hidden /></Badge>
          <h2 className="display text-[40px] sm:text-[48px]">Check your email</h2>
          <p className="mx-auto mt-3 max-w-sm text-[15px] leading-relaxed text-body">
            If an account exists for <span className="font-semibold text-ink">{sentTo}</span>, a link to choose a new password
            is on its way. It works once and expires after an hour.
          </p>
        </div>
        {error && <div className="mt-6"><Notice tone="error">{error}</Notice></div>}
        <ol className="mt-8 border-t-[1.5px] border-hair text-[14px] text-body">
          {['Open the reset email (check spam if it is not there).', 'Press the reset link. It opens this site.', 'Choose a new password, then sign in with it.'].map((step, i) => (
            <li key={step} className="flex gap-4 border-b-[1.5px] border-hair py-3">
              <span className="font-mono text-[13px] text-accent-ink">0{i + 1}</span>{step}
            </li>
          ))}
        </ol>
        <div className="mt-8 flex flex-col gap-3">
          <button
            type="button" disabled={loading || wait > 0} onClick={() => send(sentTo)}
            className={`${buttonClass('secondary', 'lg')} w-full`}
          >
            {loading ? 'Sending…' : wait > 0 ? `Send again in ${wait}s` : 'Send the link again'}
          </button>
          <button type="button" onClick={() => { setSentTo(''); setError(null) }} className="cursor-pointer text-[14px] font-semibold text-accent-ink hover:underline">
            Use a different email
          </button>
        </div>
        <BackToSignIn />
      </AuthLayout>
    )
  }

  return (
    <AuthLayout>
      <AuthHeading title="Forgot your password?">
        Enter the email you signed up with. We&rsquo;ll send a link to choose a new password.
      </AuthHeading>
      {error && <Notice tone="error">{error}</Notice>}
      <form onSubmit={onSubmit} className="space-y-4" noValidate>
        <Field
          id="forgot-email" label="Email" type="email" autoComplete="email" inputMode="email" placeholder="you@example.com"
          value={email} onChange={e => { setEmail(e.target.value); setFieldError(undefined) }} error={fieldError} autoFocus
        />
        <button type="submit" disabled={loading} className={`${buttonClass('primary', 'lg')} mt-2 w-full`}>
          {loading ? 'Sending…' : 'Send reset link'} {!loading && <ArrowRight className="size-5" aria-hidden />}
        </button>
      </form>
      <BackToSignIn />
    </AuthLayout>
  )
}

/** Reads the reset link's fragment (Supabase puts the token or the error after #). Pure: StrictMode may call it twice. */
function readRecoveryLink() {
  const p = new URLSearchParams(window.location.hash.slice(1))
  return {
    token: p.get('access_token') || '',
    error: p.get('error_description')?.replace(/\+/g, ' ') || '',
  }
}

export function ResetPasswordPage() {
  const { setUser } = useAuth()
  const [link] = useState(readRecoveryLink)
  // Keep the token out of the address bar, history and any screenshot once it is read.
  useEffect(() => { if (window.location.hash) history.replaceState(null, '', window.location.pathname) }, [])
  const [password, setPassword] = useState('')
  const [confirm, setConfirm] = useState('')
  const [errors, setErrors] = useState<{ password?: string; confirm?: string }>({})
  const [error, setError] = useState<string | null>(null)
  const [loading, setLoading] = useState(false)
  const [done, setDone] = useState(false)

  if (!link.token) {
    return (
      <AuthLayout>
        <div className="text-center">
          <Badge><KeyRound className="size-6" aria-hidden /></Badge>
          <h2 className="display text-[40px] sm:text-[48px]">This link won&rsquo;t work</h2>
          <p className="mx-auto mt-3 max-w-sm text-[15px] leading-relaxed text-body">
            {link.error ? `${link.error}.` : 'Open this page from the reset email.'} Reset links work once and expire after an hour.
          </p>
          <Link to="/forgot-password" className={`${buttonClass('primary', 'lg')} mt-8 w-full`}>
            Send a new link <ArrowRight className="size-5" aria-hidden />
          </Link>
        </div>
        <BackToSignIn />
      </AuthLayout>
    )
  }

  if (done) {
    return (
      <AuthLayout>
        <div className="text-center">
          <Badge><KeyRound className="size-6" aria-hidden /></Badge>
          <h2 className="display text-[40px] sm:text-[48px]">Password updated</h2>
          <p className="mx-auto mt-3 max-w-sm text-[15px] leading-relaxed text-body">
            You&rsquo;ve been signed out everywhere. Sign in with your new password.
          </p>
          <Link to="/login" className={`${buttonClass('primary', 'lg')} mt-8 w-full`}>
            Sign in <ArrowRight className="size-5" aria-hidden />
          </Link>
        </div>
      </AuthLayout>
    )
  }

  const onSubmit = async (e: FormEvent) => {
    e.preventDefault()
    const errs: typeof errors = {}
    if (password.length < 8) errs.password = 'Use at least 8 characters.'
    if (confirm !== password) errs.confirm = 'The passwords do not match.'
    setErrors(errs); setError(null)
    if (Object.keys(errs).length) return
    setLoading(true)
    try {
      await resetPassword(link.token, password)
      setUser(null) // the server ended every session of this account, this browser's included
      setDone(true)
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not update the password.')
    } finally {
      setLoading(false)
    }
  }

  return (
    <AuthLayout>
      <AuthHeading title="Choose a new password">
        Pick something you haven&rsquo;t used here before. Every device signed in to this account will be signed out.
      </AuthHeading>
      {error && (
        <Notice tone="error">
          {error} {error.includes('expired') && <Link to="/forgot-password" className="font-semibold underline">Send a new link</Link>}
        </Notice>
      )}
      <form onSubmit={onSubmit} className="space-y-4" noValidate>
        <PasswordField
          id="reset-password" label="New password" autoComplete="new-password" autoFocus
          value={password} onChange={e => { setPassword(e.target.value); setErrors(p => ({ ...p, password: undefined })) }} error={errors.password}
          hint={<StrengthMeter password={password} />}
        />
        <PasswordField
          id="reset-confirm" label="Confirm new password" autoComplete="new-password"
          value={confirm} onChange={e => { setConfirm(e.target.value); setErrors(p => ({ ...p, confirm: undefined })) }} error={errors.confirm}
        />
        <button type="submit" disabled={loading} className={`${buttonClass('primary', 'lg')} mt-2 w-full`}>
          {loading ? 'Saving…' : 'Update password'} {!loading && <ArrowRight className="size-5" aria-hidden />}
        </button>
      </form>
      <BackToSignIn />
    </AuthLayout>
  )
}
