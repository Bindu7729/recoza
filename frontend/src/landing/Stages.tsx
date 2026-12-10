import type { Stats } from './kit'
import { CountUp, Marked, Reveal } from './motion'

const CATALOG_SIZE = 2426

/**
 * How it works: StudyHub's numbered steps over one outlined bar whose segments are the real candidate
 * counts from the engine run behind the hero chips (ranking.py reports them as pipeline_stats).
 */
export function Stages({ stats, sentence }: { stats?: Stats; sentence: string }) {
  const s = stats ?? { retrieved: 0, verified: 0, shortlisted: 0, chosen: 0 }
  const steps = [
    { n: CATALOG_SIZE, unit: 'products', title: 'Search', fill: 'bg-paper-2',
      clause: 'Your request is searched across the whole catalog and its co-occurrence graph.' },
    { n: s.retrieved, unit: 'matched', title: 'Match', fill: 'bg-gold',
      clause: 'Products that fit the words, the category and your past interests are pulled in.' },
    { n: s.verified, unit: 'passed checks', title: 'Check', fill: 'bg-accent',
      clause: 'Anything over budget, disliked or excluded is dropped, and every price is checked.' },
    { n: s.chosen, unit: 'chosen', title: 'Explain', fill: 'bg-ink',
      clause: 'The best are spread across communities, and each one says why it is there.' },
  ]
  // Square-root widths keep the small stages visible next to the whole catalog; 12% is the floor.
  const weights = steps.map(x => Math.sqrt(Math.max(x.n, 1)))
  const total = weights.reduce((a, b) => a + b, 0)

  return (
    <section id="how" aria-labelledby="how-h" className="mx-auto w-full max-w-[1180px] scroll-mt-20 px-4 py-20 md:px-8 md:py-28">
      <Reveal>
        <p className="eyebrow">02 / How it works</p>
        <h2 id="how-h" className="display mt-3 text-[44px] leading-[0.92] md:text-[64px]">
          Every step, <Marked>counted</Marked>
        </h2>
        <p className="mt-6 max-w-[56ch] text-[17px] leading-relaxed text-body">
          Live numbers for &ldquo;{sentence}&rdquo;, the chips at the top of this page. Change them and these change too.
        </p>
      </Reveal>

      <Reveal className="mt-12">
        <p className="sr-only">{steps.map(x => `${x.n} ${x.unit}`).join(', then ')}.</p>
        <div aria-hidden className="brut flex h-12 overflow-hidden rounded-xl bg-card">
          {steps.map((x, i) => (
            <div
              key={x.title}
              className={`${x.fill} ${i ? 'border-l-[2.4px] border-line' : ''} transition-[flex-grow] duration-500`}
              style={{ flexGrow: Math.max(weights[i] / total, 0.12), flexBasis: 0 }}
            />
          ))}
        </div>
      </Reveal>

      <ol className="mt-12 grid gap-x-8 gap-y-10 sm:grid-cols-2 lg:grid-cols-4">
        {steps.map((x, i) => (
          <li key={x.title}>
            <Reveal delay={0.08 * i}>
              <div className="flex items-center gap-3">
                <span aria-hidden className={`${x.fill} size-3.5 rounded-[4px] border-2 border-line`} />
                <span className="font-mono text-[13px] uppercase tracking-[0.08em] text-accent-ink">0{i + 1} / {x.title}</span>
              </div>
              <p className="display mt-3 text-[52px] leading-none">
                {stats || i === 0 ? <CountUp to={x.n} /> : '…'}
              </p>
              <p className="label-cond mt-1 text-[17px]">{x.unit}</p>
              <p className="mt-3 max-w-[30ch] text-[16px] leading-relaxed text-body">{x.clause}</p>
            </Reveal>
          </li>
        ))}
      </ol>
    </section>
  )
}
