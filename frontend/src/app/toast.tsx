/** App-wide toasts: call `toast()` / `toastError()` from anywhere; <Toaster /> is mounted once in App. */
import { useSyncExternalStore } from 'react'
import { AlertCircle, Check, X } from 'lucide-react'

type Toast = { id: number; text: string; error: boolean; action?: { label: string; run: () => void } }

let toasts: Toast[] = []
let nextId = 0
const subs = new Set<() => void>()
const emit = () => subs.forEach(f => f())

export function dismissToast(id: number) {
  toasts = toasts.filter(t => t.id !== id)
  emit()
}

export function toast(text: string, opts: { error?: boolean; action?: Toast['action'] } = {}) {
  const id = ++nextId
  toasts = [...toasts.slice(-2), { id, text, error: !!opts.error, action: opts.action }] // at most 3 on screen
  emit()
  setTimeout(() => dismissToast(id), opts.action || opts.error ? 6000 : 3500)
}

export const toastError = (text: string) => toast(text, { error: true })

const subscribe = (f: () => void) => { subs.add(f); return () => { subs.delete(f) } }

export function Toaster() {
  const list = useSyncExternalStore(subscribe, () => toasts)
  return (
    // Above the chat composer, centred; the live region announces each toast to screen readers.
    <div aria-live="polite" className="pointer-events-none fixed bottom-28 left-1/2 z-[60] flex w-[min(24rem,calc(100%-2rem))] -translate-x-1/2 flex-col items-center gap-2">
      {list.map(t => (
        <div key={t.id} role={t.error ? 'alert' : 'status'}
          className={`pointer-events-auto flex w-full items-center gap-3 rounded-xl border-2 border-ink px-4 py-3 text-[14px] shadow-[3px_4px_0_var(--hard)] ${
            t.error ? 'bg-danger text-paper' : 'bg-ink text-paper'}`}>
          {t.error ? <AlertCircle className="size-4 shrink-0" aria-hidden /> : <Check className="size-4 shrink-0 text-gold" aria-hidden />}
          <span className="min-w-0 flex-1">{t.text}</span>
          {t.action && (
            <button type="button" onClick={() => { t.action!.run(); dismissToast(t.id) }}
              className="label-cond shrink-0 cursor-pointer text-[15px] text-gold underline-offset-4 hover:underline">
              {t.action.label}
            </button>
          )}
          <button type="button" onClick={() => dismissToast(t.id)} aria-label="Dismiss"
            className="-mr-1 grid size-7 shrink-0 cursor-pointer place-items-center rounded-md opacity-70 hover:opacity-100">
            <X className="size-4" aria-hidden />
          </button>
        </div>
      ))}
    </div>
  )
}
