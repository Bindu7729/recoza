import { Marked, Reveal } from './motion'

// benchmark_results_verified.json (served by /api/evaluate); kept here so the landing page needs no extra request.
const ROWS = [
  ['Most popular', 0.06, 0.095, 0.0401, 0.6479],
  ['Item-based filtering', 0.105, 0.165, 0.1058, 0.5911],
  ['CG‑MAR, the base paper', 0.155, 0.2, 0.1316, 0.1342],
  ['Recoza (GraphRAG-MAR)', 0.145, 0.22, 0.1417, 0.2088],
] as const

const CAVEATS = [
  'Offline, chronological leave-one-out test on Amazon Toys & Games, 9,514 interactions. The laptops, movies and other small sets are not part of it.',
  'In the top five Recoza is slightly behind the base paper (0.145 against 0.155). The gains are at ten results and in variety.',
  'The benchmark ran with a diversity setting of 0.70; the live engine uses 0.65.',
  'The script that produced these numbers is not yet in the repository, and no significance test has been run.',
]

// Ink-on-night text tones (the dark section keeps paper-coloured type in both themes).
const PAPER = 'text-[#f5efe6]'
const SOFT = 'text-[#f5efe6]/70'
const RUST_TEXT = 'text-[#e07a52]' // rust for small type on night: plain rust is too dark here

/** Evidence: the page's one night section (StudyHub's "Day one"), results first, caveats in full. */
export function Evidence() {
  const ours = ROWS[3], base = ROWS[2]
  return (
    <section
      id="evidence" aria-labelledby="evidence-h"
      className={`scroll-mt-16 bg-night py-24 md:py-28 ${PAPER}`}
      style={{ backgroundImage: 'radial-gradient(rgb(245 239 230 / 0.06) 1.1px, transparent 1.5px)', backgroundSize: '22px 22px' }}
    >
      <div className="mx-auto w-full max-w-[1180px] px-4 md:px-8">
        <Reveal>
          <p className={`font-mono text-[12px] uppercase tracking-[0.08em] ${RUST_TEXT}`}>04 / Evidence</p>
          <h2 id="evidence-h" className="display mt-3 max-w-[16ch] text-[44px] leading-[0.92] md:text-[64px]">
            Measured, with the <Marked>flaws</Marked> left in
          </h2>
          <p className={`mt-6 max-w-[52ch] text-[18px] leading-relaxed ${SOFT}`}>
            Recoza beats the paper it builds on at ten results and spreads picks across 56% more communities.
          </p>
        </Reveal>

        {/* the two headline results, straight from the table below */}
        <div className="mt-14 grid gap-5 sm:grid-cols-2">
          <Reveal className="rounded-2xl border-[2.4px] border-[#f5efe6]/25 p-6">
            <p className={`font-mono text-[12px] uppercase tracking-[0.08em] ${SOFT}`}>Hit rate, top 10</p>
            <p className="display mt-3 text-[64px] leading-none text-accent">{ours[2].toFixed(3)}</p>
            <p className={`mt-2 text-[15px] ${SOFT}`}>against {base[2].toFixed(3)} for CG‑MAR, the base paper</p>
          </Reveal>
          <Reveal delay={0.08} className="rounded-2xl border-[2.4px] border-[#f5efe6]/25 p-6">
            <p className={`font-mono text-[12px] uppercase tracking-[0.08em] ${SOFT}`}>Community variety, top 10</p>
            <p className="display mt-3 text-[64px] leading-none text-accent">+{Math.round((ours[4] / base[4] - 1) * 100)}%</p>
            <p className={`mt-2 text-[15px] ${SOFT}`}>{ours[4].toFixed(4)} against {base[4].toFixed(4)}</p>
          </Reveal>
        </div>

        <Reveal className="mt-14 overflow-x-auto">
          <table className="w-full text-[16px]">
            <caption className="sr-only">Offline benchmark results; higher is better in every column</caption>
            <thead>
              <tr className={`text-left font-mono text-[12px] uppercase tracking-[0.06em] ${SOFT}`}>
                <th scope="col" className="pb-4 pr-6 font-normal">Method</th>
                <th scope="col" className="hidden pb-4 pr-6 text-right font-normal md:table-cell">Hit rate, top 5</th>
                <th scope="col" className="pb-4 pr-6 text-right font-normal">Hit rate, top 10</th>
                <th scope="col" className="hidden pb-4 pr-6 text-right font-normal md:table-cell">Ranking quality, top 10</th>
                <th scope="col" className="pb-4 text-right font-normal">Variety, top 10</th>
              </tr>
            </thead>
            <tbody>
              {ROWS.map(([name, hr5, hr10, ndcg, ild]) => {
                const mine = name.startsWith('Recoza')
                return (
                  <tr key={name} className={`border-t border-[#f5efe6]/15 ${mine ? 'font-semibold text-accent' : ''}`}>
                    <th scope="row" className="py-4 pr-6 text-left font-[inherit]">{name}</th>
                    <td className="hidden py-4 pr-6 text-right font-mono tabular-nums md:table-cell">{hr5.toFixed(3)}</td>
                    <td className="py-4 pr-6 text-right font-mono tabular-nums">{hr10.toFixed(3)}</td>
                    <td className="hidden py-4 pr-6 text-right font-mono tabular-nums md:table-cell">{ndcg.toFixed(4)}</td>
                    <td className="py-4 text-right font-mono tabular-nums">{ild.toFixed(4)}</td>
                  </tr>
                )
              })}
            </tbody>
          </table>
        </Reveal>

        <Reveal className="mt-16 grid gap-8 lg:grid-cols-[minmax(0,1fr)_minmax(0,2fr)]">
          <div>
            <h3 className="display text-[32px] md:text-[40px]">What to keep in mind</h3>
            {/* inline colour: .note is unlayered, so a utility class can't override it; this is the dark theme's note teal */}
            <p className="note mt-2 -rotate-1" style={{ color: '#7fc4bc' }}>the small print, in full</p>
          </div>
          <ol className="space-y-4">
            {CAVEATS.map((c, i) => (
              <li key={c} className={`flex max-w-[62ch] gap-4 text-[16px] leading-relaxed ${SOFT}`}>
                <span className={`shrink-0 pt-0.5 font-mono text-[13px] ${RUST_TEXT}`}>0{i + 1}</span>{c}
              </li>
            ))}
          </ol>
        </Reveal>
      </div>
    </section>
  )
}
