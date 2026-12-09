import { useEffect, useRef, useState, type ReactNode } from 'react'
import { AlertTriangle, Check } from 'lucide-react'

export function SectionHeader({ title, description }: { title: string; description: string }) {
  return (
    <header className="mb-6">
      <h1 className="text-2xl font-semibold">{title}</h1>
      <p className="mt-1 text-muted">{description}</p>
    </header>
  )
}

export function SettingsCard({ title, description, children, footer, tone = 'default' }: {
  title: string; description?: ReactNode; children?: ReactNode; footer?: ReactNode; tone?: 'default' | 'danger'
}) {
  return (
    <section className={`rounded-xl border bg-surface shadow-e1 ${tone === 'danger' ? 'border-rose-200' : 'border-line'}`}>
      <div className="p-5 sm:p-6">
        <h2 className={`text-base font-semibold ${tone === 'danger' ? 'text-rose-700' : ''}`}>{title}</h2>
        {description && <p className="mt-1 text-sm text-muted leading-relaxed">{description}</p>}
        {children && <div className="mt-5">{children}</div>}
      </div>
      {footer && <div className="flex flex-wrap items-center justify-end gap-3 border-t border-line bg-app/60 px-5 sm:px-6 py-3 rounded-b-xl">{footer}</div>}
    </section>
  )
}

/** A labelled row inside a card: label + hint on the left, control on the right. */
export function Row({ label, hint, htmlFor, children }: { label: string; hint?: string; htmlFor?: string; children: ReactNode }) {
  return (
    <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 py-3 first:pt-0 last:pb-0 border-b border-line last:border-0">
      <div className="min-w-0">
        <label htmlFor={htmlFor} className="block text-sm font-medium">{label}</label>
        {hint && <p className="text-xs text-faint mt-0.5">{hint}</p>}
      </div>
      <div className="shrink-0">{children}</div>
    </div>
  )
}

export function Toggle({ id, checked, onChange, disabled }: { id?: string; checked: boolean; onChange: (v: boolean) => void; disabled?: boolean }) {
  return (
    <button
      id={id} type="button" role="switch" aria-checked={checked} disabled={disabled}
      onClick={() => onChange(!checked)}
      className={`relative h-6 w-11 rounded-full transition-colors cursor-pointer disabled:opacity-50 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-brand ${checked ? 'bg-brand' : 'bg-line'}`}
    >
      <span className={`absolute top-0.5 left-0.5 size-5 rounded-full bg-white shadow-e1 transition-transform ${checked ? 'translate-x-5' : ''}`} />
    </button>
  )
}

export function Segmented<T extends string | number>({ label, value, options, onChange, disabled }: {
  label: string; value: T; options: { value: T; label: string }[]; onChange: (v: T) => void; disabled?: boolean
}) {
  return (
    <div role="radiogroup" aria-label={label} className="inline-flex rounded-lg border border-line bg-app p-0.5">
      {options.map(o => (
        <button
          key={String(o.value)} type="button" role="radio" aria-checked={value === o.value} disabled={disabled}
          onClick={() => onChange(o.value)}
          className={`px-3 py-1.5 text-sm rounded-md transition-colors cursor-pointer disabled:opacity-50 ${value === o.value ? 'bg-surface shadow-e1 font-semibold text-ink' : 'text-muted hover:text-ink'}`}
        >
          {o.label}
        </button>
      ))}
    </div>
  )
}

export function Status({ state }: { state: { kind: 'idle' | 'ok' | 'error'; text?: string } }) {
  if (state.kind === 'idle') return null
  return (
    <span role="status" className={`mr-auto inline-flex items-center gap-1.5 text-sm ${state.kind === 'ok' ? 'text-brand-strong' : 'text-rose-700'}`}>
      {state.kind === 'ok' ? <Check className="size-4" aria-hidden /> : <AlertTriangle className="size-4" aria-hidden />}
      {state.text}
    </span>
  )
}

export const inputCls =
  'w-full rounded-md border border-line bg-app px-3 py-2 text-base sm:text-sm text-ink placeholder:text-faint focus:outline-2 focus:outline-brand disabled:opacity-60'
export const btn =
  'inline-flex items-center justify-center gap-2 rounded-md px-4 py-2 text-sm font-semibold transition-colors cursor-pointer disabled:opacity-50 disabled:cursor-not-allowed focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-brand'
export const btnDark = `${btn} bg-ink text-surface hover:bg-ink-hover`
export const btnLine = `${btn} border border-line bg-surface text-ink hover:bg-surface-muted`
export const btnDanger = `${btn} bg-rose-700 text-white hover:bg-rose-800`

/** Native <dialog> confirmation. Optional `requireText` makes the user type a word before confirming. */
export function ConfirmDialog({ open, title, body, confirmLabel, requireText, onConfirm, onClose }: {
  open: boolean; title: string; body: ReactNode; confirmLabel: string; requireText?: string
  onConfirm: () => Promise<void>; onClose: () => void
}) {
  const ref = useRef<HTMLDialogElement>(null)
  const [typed, setTyped] = useState('')
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')

  useEffect(() => {
    const d = ref.current
    if (!d) return
    if (open && !d.open) { setTyped(''); setError(''); d.showModal() }
    if (!open && d.open) d.close()
  }, [open])

  const confirm = async () => {
    setBusy(true); setError('')
    try { await onConfirm(); onClose() } catch (e) { setError(e instanceof Error ? e.message : 'Something went wrong.') } finally { setBusy(false) }
  }

  return (
    <dialog ref={ref} onClose={onClose} className="m-auto w-[min(28rem,calc(100%-2rem))] rounded-xl border border-line bg-surface p-0 text-ink shadow-e3 backdrop:bg-ink/40">
      <div className="p-6">
        <h2 className="text-lg font-semibold">{title}</h2>
        <div className="mt-2 text-sm text-muted leading-relaxed">{body}</div>
        {requireText && (
          <label className="mt-4 block text-sm">
            Type <span className="font-mono font-semibold text-ink">{requireText}</span> to confirm
            <input value={typed} onChange={e => setTyped(e.target.value)} className={`${inputCls} mt-1.5`} autoComplete="off" />
          </label>
        )}
        {error && <p role="alert" className="mt-3 text-sm text-rose-700">{error}</p>}
      </div>
      <div className="flex justify-end gap-2 border-t border-line bg-app/60 px-6 py-3">
        <button type="button" onClick={onClose} className={btnLine}>Cancel</button>
        <button type="button" onClick={confirm} disabled={busy || (!!requireText && typed !== requireText)} className={btnDanger}>
          {busy ? 'Working…' : confirmLabel}
        </button>
      </div>
    </dialog>
  )
}
