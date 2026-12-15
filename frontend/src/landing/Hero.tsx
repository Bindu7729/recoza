import { useEffect, useState, type ReactNode } from 'react'
import { ArrowDown, ArrowRight, Star } from 'lucide-react'
import type { Item } from '../types'
import { askEngine, DEMO_ROWS, priceOf, ProductImage, type Answer } from './kit'
import { buttonClass } from './motion'

export const KINDS = [
  { label: 'Building sets', query: 'building sets' },
  { label: 'Board games', query: 'family board games' },
  { label: 'Science kits', query: 'STEM science kits for kids' },
  { label: 'Puzzles', query: 'jigsaw puzzles' },
  { label: 'Art kits', query: 'arts and crafts kits' },
] as const
export const BUDGETS = [15, 25, 40, 80] as const

export const sentenceOf = (kind: number, budget: number) => `${KINDS[kind].label} under $${budget}`
export const queryOf = (kind: number, budget: number) => `${KINDS[kind].query} under ${budget} dollars`

/** A choice chip (StudyHub hero company picker): outline pill, ink fill when picked. */
function Pick({ on, children, onClick }: { on: boolean; children: ReactNode; onClick: () => void }) {
  return (
    <button
      type="button" aria-pressed={on} onClick={onClick}
      className={`label-cond h-9 cursor-pointer rounded-full border-2 px-4 text-[15px] transition-colors ${on ? 'border-ink bg-ink text-paper' : 'border-hair hover:border-line'}`}
    >
      {children}
    </button>
  )
}

/** One result in the live card: mono index, title, rating and price on a hairline row. */
function ResultRow({ item, n }: { item: Item; n: number }) {
  const price = priceOf(item)
  return (
    <li className="flex gap-3 border-t border-hair py-3 first:border-t-0">
      <span className="w-6 shrink-0 pt-0.5 font-mono text-[13px] text-accent-ink">0{n}</span>
      {/* Fixed slot keeps rows aligned; empty when the source has no photo (never a placeholder picture). */}
      <div className="size-12 shrink-0">
        <ProductImage src={item.image_url} alt="" className="size-12 rounded-lg border border-hair bg-paper object-contain p-1" />
      </div>
      <div className="min-w-0">
        <p className="line-clamp-2 text-[15px] font-semibold leading-snug">{item.title}</p>
        <p className="mt-1 flex flex-wrap items-center gap-x-3 gap-y-0.5 text-[13px] text-mute">
          {item.rating_number ? (
            <span className="inline-flex items-center gap-1"><Star className="size-3.5 fill-gold text-gold" aria-hidden />{item.average_rating} from {item.rating_number.toLocaleString('en-IN')}</span>
          ) : <span>No ratings yet</span>}
          <span>{price || 'Price not listed'}</span>
        </p>
      </div>
    </li>
  )
}

export function Hero({ kind, budget, answer, loading, error, onKind, onBudget, onGetStarted }: {
  kind: number; budget: number; answer: Answer | null; loading: boolean; error: string
  onKind: (v: number) => void; onBudget: (v: number) => void; onGetStarted: () => void
}) {
  const items = answer?.items.slice(0, DEMO_ROWS) ?? []
  const sentence = sentenceOf(kind, BUDGETS[budget])

  return (
    // Phones read headline -> card -> pickers; desktop keeps the card column beside both text blocks.
    <section id="top" className="mx-auto grid w-full max-w-[1180px] gap-x-16 gap-y-10 px-4 pb-20 pt-12 md:px-8 md:pt-20 lg:grid-cols-[1.1fr_1fr] lg:grid-rows-[auto_1fr]">
      <div className="lg:col-start-1 lg:row-start-1 lg:self-end">
        <p className="note -rotate-2">recommendations that explain themselves ↓</p>
        {/* static block, not <Marked>: the headline must read correctly before any animation runs */}
        <h1 className="display mt-3 text-[52px] sm:text-[76px] xl:text-[88px]">
          Find what <br />
          <span className="hl my-1 whitespace-nowrap">actually fits</span>
          <br />
          you.
        </h1>
        <p className="mt-6 max-w-[46ch] text-[18px] leading-relaxed text-body">
          Say what you are after. Recoza searches its product graph, checks every result against your request,
          and says why each one made the list. Try it: change a chip.
        </p>
      </div>

      <div className="max-lg:order-last lg:col-start-1 lg:row-start-2">
        <p className="label-cond text-[16px]">What to look for:</p>
        <div className="mt-2 flex flex-wrap gap-2" role="group" aria-label="What to look for">
          {KINDS.map((k, i) => <Pick key={k.label} on={i === kind} onClick={() => onKind(i)}>{k.label}</Pick>)}
        </div>
        <p className="label-cond mt-5 text-[16px]">Budget:</p>
        <div className="mt-2 flex flex-wrap gap-2" role="group" aria-label="Budget in US dollars">
          {BUDGETS.map((b, i) => <Pick key={b} on={i === budget} onClick={() => onBudget(i)}>Under ${b}</Pick>)}
        </div>
        <div className="mt-9 flex flex-wrap items-center gap-4">
          <button onClick={onGetStarted} className={buttonClass('accent', 'lg')}>
            Start free <ArrowRight className="size-5" aria-hidden />
          </button>
          <a href="#ask" className={buttonClass('secondary', 'lg')}>
            Ask in your own words <ArrowDown className="size-5" aria-hidden />
          </a>
        </div>
      </div>

      {/* Real output of the engine for the chips above, on a stack of paper (StudyHub's company card). */}
      <div className="relative self-center lg:col-start-2 lg:row-span-2 lg:row-start-1">
        <div aria-hidden className="absolute inset-0 translate-x-3 -translate-y-2 rotate-[3deg] rounded-2xl border-[2.4px] border-line bg-card-2" />
        <div aria-hidden className="absolute inset-0 -translate-x-1 translate-y-1 -rotate-[2deg] rounded-2xl border-[2.4px] border-line bg-card" />
        <div className="brut relative rounded-2xl bg-card p-5 sm:p-6" aria-live="polite" aria-busy={loading}>
          <div className="flex items-start justify-between gap-3">
            <div className="min-w-0">
              <p className="eyebrow">Live from the catalog</p>
              <p className="display mt-2 text-[34px] sm:text-[40px]">{sentence}</p>
            </div>
            {answer && !error && (
              <span className="label-cond shrink-0 rounded-full border-2 border-line px-2.5 py-0.5 text-[13px]">{items.length} pick{items.length === 1 ? '' : 's'}</span>
            )}
          </div>
          <div className={`mt-4 transition-opacity duration-300 ${loading && answer ? 'opacity-50' : ''}`}>
            {error ? <p className="py-6 text-[15px] text-body">{error}</p>
              : !answer ? (
                <ul className="space-y-3 py-1" aria-hidden>{[0, 1, 2].map(i => <li key={i} className="h-14 animate-pulse rounded-lg bg-card-2" />)}</ul>
              ) : items.length === 0 ? (
                <p className="py-6 text-[15px] text-body">Nothing in the catalog fits that budget. Try a higher one.</p>
              ) : (
                <ul>{items.map((it, i) => <ResultRow key={it.item_id} item={it} n={i + 1} />)}</ul>
              )}
          </div>
          {!answer && !error && <p className="sr-only">Asking the engine…</p>}
        </div>
      </div>
    </section>
  )
}

/** Keeps the sentence and its live answer; shared with the "how it works" bar further down. */
export function useSentence() {
  const [kind, setKind] = useState(0)
  const [budget, setBudget] = useState(2)
  const [answer, setAnswer] = useState<Answer | null>(null)
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState('')

  useEffect(() => {
    let live = true
    setLoading(true)
    askEngine(queryOf(kind, BUDGETS[budget]))
      .then(a => { if (live) { setAnswer(a); setError('') } })
      .catch(e => { if (live) setError(e.message) })
      .finally(() => { if (live) setLoading(false) })
    return () => { live = false }
  }, [kind, budget])

  return { kind, budget, answer, loading, error, setKind, setBudget }
}
