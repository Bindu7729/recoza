import { useEffect, useRef, useState, type ReactNode } from 'react'
import { AlertTriangle, Check } from 'lucide-react'
import { buttonClass } from '../../landing/motion'

export function SectionHeader({ title, description, actions }: { title: string; description: string; actions?: ReactNode }) {
  return (
    <header className="mb-8 flex flex-wrap items-end justify-between gap-4">
      <div>
        <p className="eyebrow">Settings</p>
        <h1 className="display mt-2 text-[40px] md:text-[52px]">{title}</h1>
        <p className="mt-2 text-[15px] text-muted">{description}</p>
      </div>
      {actions && <div className="flex items-center gap-3">{actions}</div>}
    </header>
  )
}

/** A labelled 0–100 style slider with its value on the right. */
export function Slider({ label, value, min = 0, max = 100, step = 1, format = String, hint, onChange }: {
  label: string; value: number; min?: number; max?: number; step?: number
  format?: (v: number) => string; hint?: string; onChange: (v: number) => void
}) {
  return (
    <label className="block">
      <span className="flex items-baseline justify-between gap-3">
        <span className="text-sm font-medium">{label}</span>
        <span className="font-mono text-sm font-semibold text-accent-ink">{format(value)}</span>
      </span>
      <input type="range" min={min} max={max} step={step} value={value} onChange={e => onChange(Number(e.target.value))} className="mt-2 w-full cursor-pointer" />
      {hint && <span className="mt-1 block text-xs text-faint leading-relaxed">{hint}</span>}
    </label>
  )
}

export function SettingsCard({ title, description, children, footer, tone = 'default' }: {
  title: string; description?: ReactNode; children?: ReactNode; footer?: ReactNode; tone?: 'default' | 'danger'
}) {
  return (
    // Dense UI: a hairline card, no shadow (DESIGN: hard shadows are for objects, not settings).
    <section className={`rounded-2xl border-[1.5px] bg-surface ${tone === 'danger' ? 'border-danger/40' : 'border-line'}`}>
      <div className="p-5 sm:p-6">
        <h2 className={`label-cond text-[19px] ${tone === 'danger' ? 'text-danger' : ''}`}>{title}</h2>
        {description && <p className="mt-1 text-sm text-muted leading-relaxed">{description}</p>}
        {children && <div className="mt-5">{children}</div>}
      </div>
      {footer && <div className="flex flex-wrap items-center justify-end gap-3 border-t-[1.5px] border-line bg-paper-2/50 px-5 sm:px-6 py-3 rounded-b-2xl">{footer}</div>}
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
      className={`no-press relative h-7 w-12 shrink-0 rounded-full border-2 border-ink transition-colors cursor-pointer disabled:opacity-50 ${checked ? 'bg-accent' : 'bg-surface-muted'}`}
    >
      <span className={`absolute top-[2px] left-[2px] size-[19px] rounded-full border-2 border-ink bg-paper transition-transform ${checked ? 'translate-x-5' : ''}`} />
    </button>
  )
}

export function Segmented<T extends string | number>({ label, value, options, onChange, disabled }: {
  label: string; value: T; options: { value: T; label: string }[]; onChange: (v: T) => void; disabled?: boolean
}) {
  return (
    <div role="radiogroup" aria-label={label} className="inline-flex rounded-xl border-2 border-ink bg-app p-1">
      {options.map(o => (
        <button
          key={String(o.value)} type="button" role="radio" aria-checked={value === o.value} disabled={disabled}
          onClick={() => onChange(o.value)}
          className={`label-cond px-3.5 py-1 text-[15px] rounded-lg transition-colors cursor-pointer disabled:opacity-50 ${value === o.value ? 'bg-ink text-paper' : 'text-muted hover:text-ink'}`}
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
    <span role="status" className={`mr-auto inline-flex items-center gap-1.5 text-sm ${state.kind === 'ok' ? 'text-stamp' : 'text-danger'}`}>
      {state.kind === 'ok' ? <Check className="size-4" aria-hidden /> : <AlertTriangle className="size-4" aria-hidden />}
      {state.text}
    </span>
  )
}

export const inputCls =
  'w-full rounded-xl border-2 border-ink bg-app px-3.5 py-2.5 text-[15px] text-ink outline-none placeholder:text-faint focus:border-accent disabled:opacity-60'
export const btnDark = buttonClass('primary')
export const btnLine = buttonClass('secondary')
export const btnDanger = buttonClass('danger')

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
    <dialog ref={ref} onClose={onClose} className="m-auto w-[min(28rem,calc(100%-2rem))] rounded-2xl border-[2.4px] border-ink bg-surface p-0 text-ink shadow-[5px_6px_0_var(--hard)] backdrop:bg-ink/50">
      <div className="p-6">
        <h2 className="display text-[30px]">{title}</h2>
        <div className="mt-2 text-sm text-muted leading-relaxed">{body}</div>
        {requireText && (
          <label className="mt-4 block text-sm">
            Type <span className="font-mono font-semibold text-ink">{requireText}</span> to confirm
            <input value={typed} onChange={e => setTyped(e.target.value)} className={`${inputCls} mt-1.5`} autoComplete="off" />
          </label>
        )}
        {error && <p role="alert" className="mt-3 text-sm text-danger">{error}</p>}
      </div>
      <div className="flex justify-end gap-3 border-t-[1.5px] border-line bg-paper-2/50 px-6 py-4">
        <button type="button" onClick={onClose} className={btnLine}>Cancel</button>
        <button type="button" onClick={confirm} disabled={busy || (!!requireText && typed !== requireText)} className={btnDanger}>
          {busy ? 'Working…' : confirmLabel}
        </button>
      </div>
    </dialog>
  )
}
