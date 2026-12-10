import { useState } from 'react'
import { Menu, X } from 'lucide-react'
import { buttonClass } from './motion'

const LINKS = [
  ['How it works', '#how'],
  ['Evidence', '#evidence'],
  ['Questions', '#faq'],
] as const

/** App wordmark (sign-in, app shell, dashboard). The landing page uses its own Paper & Ink mark below. */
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

/** Paper & Ink wordmark: outlined rust mark + Anton name (landing nav, auth pages). */
export function PaperMark() {
  return (
    <span className="flex items-center gap-2.5">
      <svg viewBox="0 0 24 24" className="size-8 rounded-lg border-2 border-line shadow-[2px_3px_0_var(--hard)]" aria-hidden>
        <rect width="24" height="24" className="fill-accent" />
        <g className="stroke-paper" strokeWidth="1.6" fill="none"><path d="M7 16 12 8l5 8" /><path d="M7 16h10" /></g>
        <g className="fill-paper"><circle cx="12" cy="8" r="2" /><circle cx="7" cy="16" r="2" /><circle cx="17" cy="16" r="2" /></g>
      </svg>
      <span className="display text-[26px] leading-none">Recoza</span>
    </span>
  )
}

function LandingLogo() {
  return <a href="#top" aria-label="Recoza, back to top"><PaperMark /></a>
}

/** Landing navigation (StudyHub): sticky paper bar on an ink rule, a sticker tag, anchors, sign in, one action. */
export function Nav({ userName, onSignIn, onGetStarted, onSignOut }: {
  /** Name of the signed-in user, or null for a visitor. */
  userName: string | null; onSignIn: () => void; onGetStarted: () => void; onSignOut: () => void
}) {
  const signedIn = userName !== null
  const [open, setOpen] = useState(false)
  return (
    <header className="sticky top-0 z-40 border-b-[2.4px] border-line bg-paper/95 backdrop-blur">
      <nav className="mx-auto flex h-16 w-full max-w-[1180px] items-center gap-4 px-4 md:px-8" aria-label="Main">
        <LandingLogo />
        <span className="label-cond hidden -rotate-3 rounded-md border-2 border-line bg-gold px-2 py-0.5 text-[13px] sm:inline">Live demo</span>
        <ul className="label-cond ml-auto hidden items-center gap-7 text-[16px] md:flex">
          {LINKS.map(([label, href]) => (
            <li key={href}><a href={href} className="hover:text-accent-ink">{label}</a></li>
          ))}
        </ul>
        {userName !== null ? (
          // Signed in from an earlier visit (the session cookie lasts 7 days): say who, and offer a way out.
          <span className="ml-auto hidden items-center gap-3 whitespace-nowrap sm:flex md:ml-3">
            <span className="max-w-[16ch] truncate text-[14px] text-body" title={userName}>Hi, {userName.split(' ')[0]}</span>
            <button onClick={onSignOut} className="label-cond cursor-pointer text-[16px] hover:text-accent-ink">Sign out</button>
          </span>
        ) : (
          <button onClick={onSignIn} className="label-cond ml-auto hidden cursor-pointer whitespace-nowrap text-[16px] hover:text-accent-ink sm:inline md:ml-3">
            Sign in
          </button>
        )}
        <button onClick={onGetStarted} className={`${buttonClass('primary', 'sm')} max-sm:ml-auto`}>
          {signedIn ? 'Go to app' : 'Start free'}
        </button>
        <button
          className="-mr-2 cursor-pointer p-2.5 md:hidden"
          aria-label={open ? 'Close menu' : 'Open menu'} aria-expanded={open} aria-controls="landing-menu"
          onClick={() => setOpen(o => !o)}
        >
          {open ? <X className="size-5" /> : <Menu className="size-5" />}
        </button>
      </nav>
      {open && (
        <ul id="landing-menu" className="label-cond space-y-1 border-t border-hair bg-paper px-4 py-3 text-[18px] md:hidden">
          {LINKS.map(([label, href]) => (
            <li key={href}><a href={href} onClick={() => setOpen(false)} className="block py-2">{label}</a></li>
          ))}
          {userName !== null
            ? <li><button onClick={onSignOut} className="cursor-pointer py-2">Sign out ({userName.split(' ')[0]})</button></li>
            : <li><button onClick={onSignIn} className="cursor-pointer py-2">Sign in</button></li>}
        </ul>
      )}
    </header>
  )
}
