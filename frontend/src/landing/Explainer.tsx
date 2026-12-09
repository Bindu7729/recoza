import { MessageSquareText, Network, ShieldCheck } from 'lucide-react'
import { Chip, Eyebrow, H2, Lead, MockWindow, Reveal, Section } from './ui'

const PROBLEMS = [
  ['Preferences change mid-conversation', 'You start with “a toy for a 6-year-old”, add a budget, then rule out plastic. A static profile cannot keep up with that.'],
  ['Lists arrive without reasons', 'Most recommenders rank items and stop. You cannot tell whether a pick fits your request or just sells well.'],
  ['Language models make things up', 'An LLM asked for products can invent prices or features. Every claim needs to come from the catalog.'],
] as const

export function Problem() {
  return (
    <Section>
      <Eyebrow>The problem</Eyebrow>
      <H2 className="max-w-3xl">A good recommendation is one you can check</H2>
      <Reveal className="mt-12 grid md:grid-cols-3 rounded-xl border border-line bg-surface divide-y md:divide-y-0 md:divide-x divide-line">
        {PROBLEMS.map(([t, d]) => (
          <div key={t} className="p-6 sm:p-8">
            <h3 className="font-display text-xl font-semibold tracking-tight">{t}</h3>
            <p className="mt-3 text-muted leading-relaxed">{d}</p>
          </div>
        ))}
      </Reveal>
    </Section>
  )
}

const STEPS = [
  {
    icon: MessageSquareText, title: 'You say what matters',
    body: 'Write it the way you would say it. Recoza pulls out the domain, budget, age, brand and anything you want excluded.',
    mock: (
      <div className="flex flex-wrap gap-1.5">
        <Chip tone="brand">budget ≤ ₹70,000</Chip><Chip tone="brand">domain: laptops</Chip><Chip tone="brand">use: programming</Chip><Chip tone="stamp">exclude: gaming</Chip>
      </div>
    ),
  },
  {
    icon: Network, title: 'The graph finds candidates',
    body: 'Products bought by the same people are linked. Louvain communities group them, so related items surface even when they share no keywords.',
    mock: (
      <svg viewBox="0 0 200 80" className="w-full h-20" aria-label="Small graph of linked products in two communities">
        <g strokeWidth="1.2" className="stroke-line">
          <line x1="30" y1="40" x2="65" y2="18" /><line x1="30" y1="40" x2="65" y2="62" /><line x1="65" y1="18" x2="65" y2="62" />
          <line x1="65" y1="18" x2="120" y2="30" /><line x1="120" y1="30" x2="165" y2="15" /><line x1="120" y1="30" x2="160" y2="60" /><line x1="165" y1="15" x2="160" y2="60" />
        </g>
        <g className="fill-brand"><circle cx="30" cy="40" r="6" /><circle cx="65" cy="18" r="5" /><circle cx="65" cy="62" r="5" /></g>
        <g className="fill-stamp"><circle cx="120" cy="30" r="6" /><circle cx="165" cy="15" r="5" /><circle cx="160" cy="60" r="5" /></g>
      </svg>
    ),
  },
  {
    icon: ShieldCheck, title: 'Checked, then explained',
    body: 'Items that break a constraint are dropped. The rest are re-ranked for variety, and each one comes back with the evidence behind it.',
    mock: (
      <ul className="space-y-1.5 text-xs font-mono">
        <li className="text-brand-strong">✓ price ≤ budget</li>
        <li className="text-brand-strong">✓ in catalog · rating 4.6</li>
        <li className="text-stamp">✕ dropped: matches “gaming”</li>
      </ul>
    ),
  },
]

export function HowItWorks() {
  return (
    <Section id="how" tone="surface">
      <Eyebrow>How it works</Eyebrow>
      <H2 className="max-w-3xl">Three steps, and you only do the first one</H2>
      <div className="mt-12 grid gap-5 md:grid-cols-3">
        {STEPS.map((s, i) => (
          <Reveal key={s.title} delay={i * 80} className="rounded-xl border border-line bg-app p-6 flex flex-col">
            <div className="rounded-lg border border-line bg-surface p-4 min-h-28 flex items-center">{s.mock}</div>
            <p className="mt-6 font-mono text-xs text-faint">0{i + 1}</p>
            <h3 className="mt-1 font-display text-xl font-semibold tracking-tight flex items-center gap-2">
              <s.icon className="size-5 text-brand" aria-hidden />{s.title}
            </h3>
            <p className="mt-2 text-muted leading-relaxed">{s.body}</p>
          </Reveal>
        ))}
      </div>
    </Section>
  )
}

const STAGES = [
  ['Understand', 'conversational_agent.py', 'Rule-based extraction of domain, budget, age, brand, count and exclusions. Session constraints carry over between turns.'],
  ['Retrieve', 'ranking.py · graph_engine.py', 'Candidates come from graph neighbours of items in your memory, your strongest communities, and a text/domain search.'],
  ['Verify', 'ranking.py', 'Hard filters: domain, category, rating, budget (when a price exists), disliked items and exclusion words.'],
  ['Score', 'ranking.py', 'Community affinity, collaborative similarity, text match, rating and a graph-connection check are added into one score.'],
  ['Diversify', 'ranking.py', 'An MMR-style pass penalises a candidate for each item already picked from the same community (λ = 0.65) and removes duplicates.'],
  ['Explain', 'explainer.py', 'Builds the reason, matching attributes, community context, graph path and limitations from catalog fields only.'],
] as const

export function Pipeline() {
  return (
    <Section>
      <div className="grid lg:grid-cols-[1fr_1.2fr] gap-12 items-start">
        <div className="lg:sticky lg:top-28">
          <Eyebrow>Under the hood</Eyebrow>
          <H2>Six stages, all in plain Python</H2>
          <Lead>
            The pipeline follows the CG-MAR idea of specialised agents, implemented as deterministic stages rather than
            separate LLM agents. A language model only phrases the final reply from the verified results, so it cannot add products or facts.
          </Lead>
          <MockWindow title="Score used at runtime" className="mt-8">
            <pre className="p-4 text-xs sm:text-[13px] font-mono leading-relaxed whitespace-pre-wrap text-ink">
{`score = 0.35 · community_affinity
      + 0.30 · collaborative_similarity
      + text_match        (≤ 0.40, + domain bonuses)
      + 0.15 · (rating − 4.0)
      + verified          (+0.05 linked / −0.10 not)

mmr   = score − (1 − λ) · 0.25 · picks_in_same_community`}
            </pre>
          </MockWindow>
        </div>
        <ol className="relative border-l border-line ml-3 space-y-8">
          {STAGES.map(([name, file, body], i) => (
            <Reveal key={name} delay={i * 50} className="pl-8 relative">
              <span className="absolute -left-[13px] top-0.5 grid size-6 place-items-center rounded-full border border-line bg-surface font-mono text-[11px] text-brand">{i + 1}</span>
              <h3 className="font-display text-lg font-semibold tracking-tight">{name}</h3>
              <p className="font-mono text-xs text-faint mt-0.5">{file}</p>
              <p className="mt-2 text-muted leading-relaxed">{body}</p>
            </Reveal>
          ))}
        </ol>
      </div>
    </Section>
  )
}
