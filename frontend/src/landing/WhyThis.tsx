import { Eyebrow, H2, Reveal } from './ui'

// Real explainer.py output for one item, lightly shortened for display.
const FIELDS = [
  ['primary_reason', 'The reason', 'Directly satisfies your request “creative building toy for a 6 year old under 40 dollars” with constructive building elements. Rated 4.8 across 11,034 reviews.'],
  ['matching_attributes', 'What matched', 'Brand: Desire Deluxe · Type: Building / Construction Set · Focus: STEM & Learning · Louvain cluster: Puzzles & Family Board Games'],
  ['community_context', 'Where it came from', 'Surfaced from “Puzzles & Family Board Games” via the MMR diversity pass.'],
  ['graph_path', 'Graph evidence', '4 recorded interactions, degree 63 in the co-occurrence graph.'],
  ['limitations', 'What it could not check', 'Price is not provided in source metadata; availability may vary.'],
] as const

export function WhyThis() {
  return (
    <section id="why" className="border-t border-line bg-brand-deep text-white scroll-mt-20">
      <div className="mx-auto max-w-6xl px-5 sm:px-8 py-20 sm:py-28">
        <Eyebrow invert>Explainability</Eyebrow>
        <H2 className="max-w-3xl">Every pick comes with a reason you can check</H2>
        <p className="mt-5 text-lg leading-relaxed text-emerald-100/80 max-w-2xl">
          The explanation is assembled from catalog fields and graph statistics, not written by a model.
          If something could not be verified, it says so.
        </p>

        <Reveal className="mt-12 rounded-xl bg-surface text-ink shadow-e3 overflow-hidden">
          <div className="flex flex-wrap items-center justify-between gap-3 border-b border-line px-5 py-4">
            <div>
              <p className="font-semibold">Desire Deluxe Magnetic Tiles Building Set (57 pc)</p>
              <p className="text-sm text-muted">Toys &amp; Games · Community #1</p>
            </div>
            <span className="rounded-md border border-brand/25 bg-brand-soft px-2 py-1 text-xs font-medium text-brand-strong">Graph verified</span>
          </div>
          <dl className="divide-y divide-line">
            {FIELDS.map(([key, label, value]) => (
              <div key={key} className="grid sm:grid-cols-[13rem_1fr] gap-1 sm:gap-6 px-5 py-4">
                <dt>
                  <span className="block text-sm font-semibold">{label}</span>
                  <span className="block font-mono text-xs text-faint">{key}</span>
                </dt>
                <dd className={`text-sm leading-relaxed ${key === 'limitations' ? 'text-stamp' : 'text-muted'}`}>{value}</dd>
              </div>
            ))}
          </dl>
        </Reveal>
        <p className="mt-4 text-sm text-emerald-100/70">Field names are the actual keys returned by <code className="font-mono">/api/chat</code> and <code className="font-mono">/api/recommend</code>.</p>
      </div>
    </section>
  )
}
