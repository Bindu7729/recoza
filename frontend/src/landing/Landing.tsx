import { Nav } from './Nav'
import { Hero, BUDGETS, KINDS, sentenceOf, useSentence } from './Hero'
import { Ask } from './Ask'
import { Stages } from './Stages'
import { Reasons } from './Reasons'
import { Evidence } from './Evidence'
import { Faq, Cta, Footer } from './Closing'
import { Ticker } from './motion'

// Two passes of the categories, so one copy of the strip is wider than the widest screen.
const TICKER = [...KINDS, ...KINDS].map(k => k.label)

export function Landing({ userName, onSignIn, onGetStarted, onSignOut }: {
  userName: string | null
  onSignIn: () => void
  onGetStarted: () => void
  onSignOut: () => void
  onOpenAppWithPrompt?: (prompt: string) => void
}) {
  // The hero sentence and its live answer also drive the "how it works" bar further down.
  const s = useSentence()
  return (
    // `landing` switches on the Paper & Ink tokens (index.css); the app screens keep their own theme.
    <div className="landing min-h-svh antialiased">
      <a href="#main" className="sr-only focus:not-sr-only focus:fixed focus:top-2 focus:left-2 focus:z-50 rounded bg-ink px-3 py-2 text-paper">Skip to content</a>
      <Nav userName={userName} onSignIn={onSignIn} onGetStarted={onGetStarted} onSignOut={onSignOut} />
      <main id="main">
        <Hero kind={s.kind} budget={s.budget} answer={s.answer} loading={s.loading} error={s.error} onKind={s.setKind} onBudget={s.setBudget} onGetStarted={onGetStarted} />
        <Ticker items={TICKER} />
        <Ask />
        <Stages stats={s.answer?.stats} sentence={sentenceOf(s.kind, BUDGETS[s.budget])} />
        <Reasons />
        <Evidence />
        <Faq />
        <Cta onGetStarted={onGetStarted} />
      </main>
      <Footer />
    </div>
  )
}
