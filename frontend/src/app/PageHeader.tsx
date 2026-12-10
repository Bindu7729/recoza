import type { ReactNode } from 'react'

/** Page header for app screens (Mimo's PageHeader): mono label, Anton title with an optional rust word block,
 *  a short line of context, and actions on the right. */
export function PageHeader({ eyebrow, title, hl, children, actions }: {
  eyebrow: string
  title: string
  /** One word or phrase after the title, set on the rust block. At most one per screen. */
  hl?: string
  children?: ReactNode
  actions?: ReactNode
}) {
  return (
    <header className="mb-8 flex flex-wrap items-end justify-between gap-4">
      <div className="min-w-0">
        <p className="eyebrow">{eyebrow}</p>
        <h1 className="display mt-2 text-[44px] md:text-[64px]">
          {title}
          {hl && <>{' '}<span className="hl">{hl}</span></>}
        </h1>
        {children && <div className="mt-3 max-w-2xl text-[15px] leading-relaxed text-muted">{children}</div>}
      </div>
      {actions && <div className="flex flex-wrap items-center gap-3">{actions}</div>}
    </header>
  )
}
