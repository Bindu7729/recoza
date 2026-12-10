import { useEffect, useRef, type ReactNode } from 'react'
import { AnimatePresence, motion } from 'motion/react'
import type { LucideIcon } from 'lucide-react'

/** Closes a popover on a click outside it or on Escape. */
export function useDismiss<T extends HTMLElement>(open: boolean, close: () => void) {
  const ref = useRef<T>(null)
  useEffect(() => {
    if (!open) return
    const onDown = (e: PointerEvent) => { if (!ref.current?.contains(e.target as Node)) close() }
    const onKey = (e: KeyboardEvent) => { if (e.key === 'Escape') close() }
    document.addEventListener('pointerdown', onDown)
    document.addEventListener('keydown', onKey)
    return () => { document.removeEventListener('pointerdown', onDown); document.removeEventListener('keydown', onKey) }
  }, [open, close])
  return ref
}

/** Small popover menu: fades and scales in from the corner it is anchored to. */
export function Popover({ open, className, children }: { open: boolean; className: string; children: ReactNode }) {
  return (
    <AnimatePresence>
      {open && (
        <motion.div
          role="menu"
          initial={{ opacity: 0, scale: 0.96 }} animate={{ opacity: 1, scale: 1 }} exit={{ opacity: 0, scale: 0.96 }}
          transition={{ duration: 0.14, ease: 'easeOut' }}
          className={`absolute z-50 min-w-48 rounded-xl border-[1.5px] border-ink bg-surface p-1.5 shadow-[3px_4px_0_var(--hard)] ${className}`}
        >
          {children}
        </motion.div>
      )}
    </AnimatePresence>
  )
}

export function MenuItem({ icon: Icon, children, onClick, danger }: { icon: LucideIcon; children: ReactNode; onClick: () => void; danger?: boolean }) {
  return (
    <button
      type="button" role="menuitem" onClick={onClick}
      className={`flex w-full items-center gap-3 rounded-lg px-3 py-2.5 text-left text-[14px] font-medium transition-colors duration-150 cursor-pointer ${
        danger ? 'text-danger hover:bg-danger hover:text-paper' : 'text-ink hover:bg-surface-muted'
      }`}
    >
      <Icon className="size-4 shrink-0" aria-hidden /> {children}
    </button>
  )
}

export const MenuDivider = () => <div className="my-1 h-px bg-line" />
