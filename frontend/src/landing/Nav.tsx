import { useState } from 'react'
import { ArrowRight, Menu, X } from 'lucide-react'
import { btnPrimary } from './ui'

const LINKS = [
  ['How it works', '#how'],
  ['Why this?', '#why'],
  ['Try it', '#try'],
  ['Evidence', '#evidence'],
  ['FAQ', '#faq'],
] as const

export function Logo() {
  return (
    <span className="flex items-center gap-2 font-display text-lg font-semibold tracking-tight text-ink">
      <svg viewBox="0 0 24 24" className="size-6" aria-hidden>
        <rect width="24" height="24" rx="6" className="fill-brand" />
        <g className="stroke-white" strokeWidth="1.6" fill="none"><path d="M7 16 12 8l5 8" /><path d="M7 16h10" /></g>
        <g className="fill-white"><circle cx="12" cy="8" r="2" /><circle cx="7" cy="16" r="2" /><circle cx="17" cy="16" r="2" /></g>
      </svg>
      <span>recoza<span className="text-brand">.</span></span>
    </span>
  )
}

export function Nav({ signedIn, onSignIn, onGetStarted }: { signedIn: boolean; onSignIn: () => void; onGetStarted: () => void }) {
  const [open, setOpen] = useState(false)
  return (
    <header className="sticky top-0 z-40 border-b border-line bg-app/90 backdrop-blur-sm">
      <nav className="mx-auto flex h-16 max-w-6xl items-center gap-6 px-5 sm:px-8" aria-label="Main">
        <a href="#top" aria-label="Recoza home"><Logo /></a>
        <ul className="hidden md:flex items-center gap-6 ml-6">
          {LINKS.map(([label, href]) => (
            <li key={href}><a href={href} className="text-sm text-muted hover:text-ink transition-colors">{label}</a></li>
          ))}
        </ul>
        <div className="ml-auto flex items-center gap-3">
          <button onClick={onSignIn} className="hidden sm:inline text-sm font-medium text-muted hover:text-ink cursor-pointer">
            {signedIn ? 'Open app' : 'Sign in'}
          </button>
          <button onClick={() => onGetStarted()} className={btnPrimary}>
            Get started <ArrowRight className="size-4" aria-hidden />
          </button>
          <button
            className="md:hidden p-2 -mr-2 text-ink cursor-pointer"
            aria-label={open ? 'Close menu' : 'Open menu'}
            aria-expanded={open}
            onClick={() => setOpen(o => !o)}
          >
            {open ? <X className="size-5" /> : <Menu className="size-5" />}
          </button>
        </div>
      </nav>
      {open && (
        <ul className="md:hidden border-t border-line px-5 py-3 space-y-1 bg-app">
          {LINKS.map(([label, href]) => (
            <li key={href}><a href={href} onClick={() => setOpen(false)} className="block py-2 text-muted hover:text-ink">{label}</a></li>
          ))}
          <li><button onClick={onSignIn} className="py-2 text-muted cursor-pointer">{signedIn ? 'Open app' : 'Sign in'}</button></li>
        </ul>
      )}
    </header>
  )
}
