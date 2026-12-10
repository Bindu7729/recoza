import type { ReactNode } from 'react'
import type { LucideIcon } from 'lucide-react'
import { buttonClass } from '../landing/motion'

/** One empty state for every page: an icon, a one-line reason, and one way forward. */
export function EmptyState({ icon: Icon, title, children, action, onAction, extra }: {
  icon: LucideIcon
  title: string
  children?: ReactNode
  action?: string
  onAction?: () => void
  /** Anything below the button, e.g. suggested prompts. */
  extra?: ReactNode
}) {
  return (
    <div className="mx-auto max-w-md rounded-2xl border-[1.5px] border-dashed border-line px-6 py-12 text-center">
      <Icon className="mx-auto size-8 text-accent" aria-hidden />
      <h2 className="mt-3 text-[17px] font-semibold">{title}</h2>
      {children && <p className="mt-1 text-[14px] leading-relaxed text-muted">{children}</p>}
      {action && onAction && <button type="button" onClick={onAction} className={`${buttonClass('primary')} mt-5`}>{action}</button>}
      {extra}
    </div>
  )
}
