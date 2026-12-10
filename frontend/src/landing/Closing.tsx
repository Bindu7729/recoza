import { ArrowRight, ArrowUp, Plus } from 'lucide-react'
import { buttonClass, Marked, Reveal, SpinSticker } from './motion'

const FAQ = [
  ['Is it a chatbot that makes things up?',
    'No. Finding, checking and ranking products is plain code over the catalog graph. A language model only writes the reply, and it is told to mention nothing beyond the verified results.'],
  ['Where do the products come from?',
    'The core is the Amazon Reviews Toys & Games dataset: 2,399 products and 9,514 reviews. A small curated set of laptops, movies, creator gear and audio shows the same pipeline in other domains.'],
  ['What if I ask for something it does not carry?',
    'It will not show you unrelated items. It searches the web instead and lists real products with prices and a link to the source page, checked and clearly labelled as web results.'],
  ['How is this different from the CG‑MAR paper?',
    'It keeps CG‑MAR’s community graph and adds conversation, short- and long-term memory, hard constraint checks, community-aware variety and field-level explanations.'],
  ['What does it remember about me?',
    'Your likes, dislikes and history, weighted towards the recent. Conversation constraints last only for that chat. You can export or reset all of it in Settings.'],
  ['What does it not do yet?',
    'Explanations have not been rated by people, the benchmark has not been independently re-run, and products without a price cannot be checked against a budget.'],
] as const

const wrap = 'mx-auto w-full max-w-[1180px] px-4 md:px-8'

/** Questions (StudyHub FAQ): title on the left, hairline rows that open in place on the right. */
export function Faq() {
  return (
    <section id="faq" aria-labelledby="faq-h" className={`${wrap} grid scroll-mt-20 gap-10 py-24 md:py-28 lg:grid-cols-[minmax(0,0.8fr)_minmax(0,1.2fr)]`}>
      <Reveal>
        <p className="eyebrow">05 / Questions</p>
        <h2 id="faq-h" className="display mt-3 text-[48px] md:text-[64px]">Questions</h2>
        <p className="mt-4 max-w-[34ch] text-[16px] leading-relaxed text-body">What people ask before they trust a recommendation.</p>
      </Reveal>
      <Reveal delay={0.08}>
        <ul className="border-b border-hair">
          {FAQ.map(([q, a], i) => (
            <li key={q} className="border-t border-hair">
              <details className="group" open={i === 0}>
                <summary className="flex cursor-pointer list-none items-start justify-between gap-6 py-5 [&::-webkit-details-marker]:hidden">
                  <span className="text-[18px] font-semibold leading-snug">{q}</span>
                  <Plus aria-hidden className="mt-0.5 size-5 shrink-0 text-accent transition-transform duration-200 group-open:rotate-45" />
                </summary>
                <p className="max-w-[60ch] pb-6 pr-10 text-[16px] leading-relaxed text-body">{a}</p>
              </details>
            </li>
          ))}
        </ul>
      </Reveal>
    </section>
  )
}

/** Closing (StudyHub): handwritten note, huge Anton line with the swept-in word, one rust action, a spinning sticker. */
export function Cta({ onGetStarted }: { onGetStarted: () => void }) {
  return (
    <section aria-labelledby="cta-h" className="border-t-[2.4px] border-line">
      <div className={`${wrap} grid items-end gap-10 py-24 md:py-32 lg:grid-cols-[1fr_auto]`}>
        <Reveal>
          <p className="note -rotate-1">go on, ask it something</p>
          <h2 id="cta-h" className="display mt-3 text-[56px] md:text-[88px]">
            Ask for something.
            <br />
            Then ask <Marked>why.</Marked>
          </h2>
          <p className="mt-6 max-w-[48ch] text-[17px] leading-relaxed text-body">
            Make an account to keep your preferences, saved products and conversations.
          </p>
          <button onClick={onGetStarted} className={`${buttonClass('accent', 'lg')} mt-8`}>
            Create your free account <ArrowRight className="size-5" aria-hidden />
          </button>
        </Reveal>
        <button onClick={onGetStarted} aria-label="Create your free account" className="no-press hidden cursor-pointer justify-self-end lg:block">
          <SpinSticker text="ASK WHY · ASK WHY · ASK WHY · " />
        </button>
      </div>
    </section>
  )
}

/** Footer: the project line and the source, then StudyHub's mono bar. */
export function Footer() {
  return (
    <footer className="border-t-[1.5px] border-hair">
      <div className={`${wrap} flex flex-wrap items-end justify-between gap-6 py-10`}>
        <div className="max-w-[52ch]">
          <p className="display text-[26px]">Recoza</p>
          <p className="mt-2 text-[15px] leading-relaxed text-body">GraphRAG-MAR, an explainable conversational recommender. Final-year B.Tech CSE project.</p>
        </div>
        <a href="https://github.com/Bindu7729/recoza" target="_blank" rel="noopener noreferrer" className={buttonClass('secondary')}>
          Source on GitHub <ArrowRight className="size-4" aria-hidden />
        </a>
      </div>
      <div className="border-t-[1.5px] border-hair">
        <div className={`${wrap} flex flex-wrap items-center justify-between gap-x-6 gap-y-3 py-6 font-mono text-[12px] uppercase tracking-wider text-mute`}>
          <span>© 2026 Recoza</span>
          <nav aria-label="Footer" className="flex flex-wrap gap-x-6 gap-y-2">
            <a href="#how" className="hover:text-ink">How it works</a>
            <a href="#evidence" className="hover:text-ink">Evidence</a>
            <a href="https://doi.org/10.1109/ACCESS.2026.3709706" target="_blank" rel="noopener noreferrer" className="hover:text-ink">The CG-MAR paper</a>
            <a href="#top" className="inline-flex items-center gap-1 hover:text-ink">Back to top <ArrowUp className="size-3.5" aria-hidden /></a>
          </nav>
        </div>
        <p className={`${wrap} pb-6 text-[12px] text-mute`}>Product photos from Amazon listings in the Amazon Reviews dataset. Type: Anton, Inter, Barlow Condensed and Caveat.</p>
      </div>
    </footer>
  )
}
