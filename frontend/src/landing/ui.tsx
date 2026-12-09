import { useEffect, useRef, type ReactNode } from 'react'
import { Check } from 'lucide-react'

/** Fades children in once when scrolled into view (CSS does the motion; reduced-motion disables it). */
export function Reveal({ children, className = '', delay = 0 }: { children: ReactNode; className?: string; delay?: number }) {
  const ref = useRef<HTMLDivElement>(null)
  useEffect(() => {
    const el = ref.current
    if (!el) return
    const io = new IntersectionObserver(([e]) => {
      if (e.isIntersecting) { el.classList.add('is-in'); io.disconnect() }
    }, { threshold: 0.15 })
    io.observe(el)
    return () => io.disconnect()
  }, [])
  return <div ref={ref} className={`reveal ${className}`} style={{ transitionDelay: `${delay}ms` }}>{children}</div>
}

const TONES = {
  app: '',
  surface: 'bg-surface',
  soft: 'bg-brand-soft/60',
  deep: 'bg-brand-deep text-white',
} as const

export function Section({ id, tone = 'app', children, className = '' }: {
  id?: string; tone?: keyof typeof TONES; children: ReactNode; className?: string
}) {
  return (
    <section id={id} className={`border-t border-line scroll-mt-20 ${TONES[tone]} ${className}`}>
      <div className="mx-auto max-w-6xl px-5 sm:px-8 py-20 sm:py-28">{children}</div>
    </section>
  )
}

export function Eyebrow({ children, invert = false }: { children: ReactNode; invert?: boolean }) {
  return <p className={`text-sm font-medium mb-4 ${invert ? 'text-emerald-200' : 'text-brand'}`}>{children}</p>
}

export function H2({ children, className = '' }: { children: ReactNode; className?: string }) {
  return <h2 className={`font-display text-3xl sm:text-[40px] leading-[1.08] font-semibold tracking-[-0.025em] text-balance ${className}`}>{children}</h2>
}

export function Lead({ children, className = '' }: { children: ReactNode; className?: string }) {
  return <p className={`mt-5 text-lg leading-relaxed text-muted max-w-2xl text-pretty ${className}`}>{children}</p>
}

/** Product-window frame used by every mockup. */
export function MockWindow({ title, right, children, className = '' }: {
  title: string; right?: ReactNode; children: ReactNode; className?: string
}) {
  return (
    <div className={`rounded-xl border border-line bg-surface shadow-e3 overflow-hidden text-ink ${className}`}>
      <div className="flex items-center gap-3 border-b border-line px-4 py-2.5 bg-surface-muted/50">
        <span className="flex gap-1.5" aria-hidden>
          <i className="size-2.5 rounded-full bg-line" /><i className="size-2.5 rounded-full bg-line" /><i className="size-2.5 rounded-full bg-line" />
        </span>
        <span className="text-xs font-medium text-muted">{title}</span>
        {right && <span className="ml-auto text-xs text-faint">{right}</span>}
      </div>
      {children}
    </div>
  )
}

export function CheckItem({ children }: { children: ReactNode }) {
  return (
    <li className="flex items-start gap-2 text-sm text-muted">
      <Check className="size-4 mt-0.5 text-brand shrink-0" aria-hidden />
      <span>{children}</span>
    </li>
  )
}

export function Chip({ children, tone = 'line' }: { children: ReactNode; tone?: 'line' | 'brand' | 'stamp' }) {
  const t = {
    line: 'border-line bg-surface text-muted',
    brand: 'border-brand/25 bg-brand-soft text-brand-strong',
    stamp: 'border-stamp-line bg-stamp-soft text-stamp',
  }[tone]
  return <span className={`inline-flex items-center gap-1 rounded-md border px-2 py-0.5 text-xs font-medium ${t}`}>{children}</span>
}

export const btnPrimary =
  'inline-flex items-center justify-center gap-2 rounded-md bg-ink px-4 py-2.5 text-sm font-semibold text-surface transition-colors duration-150 hover:bg-ink-hover focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-brand cursor-pointer disabled:opacity-50'
export const btnSecondary =
  'inline-flex items-center justify-center gap-2 rounded-md border border-line bg-surface px-4 py-2.5 text-sm font-semibold text-ink transition-colors duration-150 hover:bg-surface-muted focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-brand cursor-pointer'