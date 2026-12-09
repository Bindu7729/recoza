import { ArrowRight, Star, AlertTriangle } from 'lucide-react'
import { btnPrimary, btnSecondary, CheckItem, Chip, MockWindow } from './ui'

export function Hero({ onTry }: { onTry: () => void }) {
  return (
    <section id="top" className="relative isolate overflow-hidden">
      <div className="paper-grid absolute inset-0 -z-10" aria-hidden />
      <div className="mx-auto max-w-6xl px-5 sm:px-8 pt-16 sm:pt-24 pb-20 text-center">
        <p className="text-sm text-faint">GraphRAG-MAR · Final-year B.Tech research project</p>
        <h1 className="mt-5 font-display text-[36px] sm:text-6xl lg:text-[72px] leading-[1.02] font-semibold tracking-[-0.035em] text-ink text-balance">
          Recommendations that{' '}
          <span className="relative whitespace-nowrap">
            <span className="absolute inset-x-0 bottom-[0.08em] h-[0.38em] bg-brand-soft -z-10 rounded-sm" aria-hidden />
            show their work
          </span>
          <span className="text-brand">.</span>
        </h1>
        <p className="mx-auto mt-6 max-w-2xl text-lg sm:text-xl leading-relaxed text-muted text-pretty">
          Tell Recoza what you want in plain language. It remembers what you said, finds candidates through a
          product co-occurrence graph, checks them against your constraints, and tells you why each one made the list.
        </p>
        <div className="mt-8 flex flex-wrap justify-center gap-3">
          <button onClick={onTry} className={btnPrimary}>Try the live demo <ArrowRight className="size-4" aria-hidden /></button>
          <a href="#how" className={btnSecondary}>See how it works</a>
        </div>
        <ul className="mt-8 flex flex-wrap justify-center gap-x-6 gap-y-2">
          <CheckItem>Remembers earlier turns</CheckItem>
          <CheckItem>Respects budget and exclusions</CheckItem>
          <CheckItem>Avoids near-duplicates</CheckItem>
          <CheckItem>Explains every pick</CheckItem>
        </ul>

        <div className="mt-16 grid gap-5 lg:grid-cols-[1fr_1.15fr] text-left">
          <MockWindow title="Conversation" right="turn 1">
            <div className="p-5 space-y-4 text-sm">
              <div className="ml-auto max-w-[85%] rounded-lg rounded-tr-sm bg-ink text-surface px-3.5 py-2.5">
                Creative building toy for a 6-year-old, under $40
              </div>
              <div className="max-w-[90%] rounded-lg rounded-tl-sm border border-line bg-app px-3.5 py-3">
                <p className="text-xs font-medium text-faint mb-2">What Recoza understood</p>
                <div className="flex flex-wrap gap-1.5">
                  <Chip tone="brand">domain: toys</Chip>
                  <Chip tone="brand">type: building</Chip>
                  <Chip tone="brand">age: 6</Chip>
                  <Chip tone="brand">budget ≤ $40</Chip>
                </div>
              </div>
              <div className="rounded-lg border border-dashed border-line px-3.5 py-3 text-xs text-faint">
                Next turn can add “no plastic” or switch to laptops. Constraints carry over until you change them.
              </div>
            </div>
          </MockWindow>

          <MockWindow title="Recommendation #1" right="verified">
            <div className="p-5">
              <div className="flex items-start justify-between gap-4">
                <div>
                  <p className="font-semibold text-ink leading-snug">Desire Deluxe Magnetic Tiles Building Set (57 pc)</p>
                  <p className="mt-1 flex items-center gap-1 text-sm text-muted">
                    <Star className="size-3.5 fill-amber-500 text-amber-500" aria-hidden /> 4.8 · 11,034 reviews
                  </p>
                </div>
                <Chip>Community #1</Chip>
              </div>
              <div className="mt-4 rounded-lg bg-app border border-line p-4">
                <p className="text-xs font-semibold uppercase tracking-wide text-brand mb-2">Why this?</p>
                <ul className="space-y-1.5">
                  <CheckItem>Matches your request for a building / construction set</CheckItem>
                  <CheckItem>Rated 4.8 across 11,034 reviews</CheckItem>
                  <CheckItem>Sits in the “Puzzles &amp; Family Board Games” graph community (degree 63)</CheckItem>
                </ul>
                <p className="mt-3 flex items-start gap-2 rounded-md bg-stamp-soft border border-stamp-line px-3 py-2 text-xs text-stamp">
                  <AlertTriangle className="size-3.5 mt-px shrink-0" aria-hidden />
                  Price is missing from the source data, so the budget could not be verified for this item.
                </p>
              </div>
            </div>
          </MockWindow>
        </div>
        <p className="mt-4 text-xs text-faint">Output captured from the running engine. Limitations are shown, not hidden.</p>
      </div>
    </section>
  )
}
