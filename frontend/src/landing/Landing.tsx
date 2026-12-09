import { Nav } from './Nav'
import { Hero } from './Hero'
import { Problem, HowItWorks, Pipeline } from './Explainer'
import { Memory } from './Memory'
import { WhyThis } from './WhyThis'
import { LiveDemo } from './LiveDemo'
import { Evidence } from './Evidence'
import { Faq, Cta, Footer } from './Closing'

const scrollToDemo = () => document.getElementById('try')?.scrollIntoView({ behavior: 'smooth' })

export function Landing({ signedIn, onSignIn, onGetStarted, onOpenAppWithPrompt }: {
  signedIn: boolean
  onSignIn: () => void
  onGetStarted: () => void
  onOpenAppWithPrompt: (prompt: string) => void
}) {
  return (
    <div className="min-h-screen bg-app text-ink font-sans antialiased selection:bg-brand-soft">
      <a href="#main" className="sr-only focus:not-sr-only focus:fixed focus:top-2 focus:left-2 focus:z-50 rounded bg-ink px-3 py-2 text-surface">Skip to content</a>
      <Nav signedIn={signedIn} onSignIn={onSignIn} onGetStarted={onGetStarted} />
      <main id="main">
        <Hero onTry={scrollToDemo} />
        <Problem />
        <HowItWorks />
        <Pipeline />
        <Memory />
        <WhyThis />
        <LiveDemo onOpenApp={onOpenAppWithPrompt} />
        <Evidence />
        <Faq />
        <Cta onGetStarted={onGetStarted} onTry={scrollToDemo} />
      </main>
      <Footer />
    </div>
  )
}
