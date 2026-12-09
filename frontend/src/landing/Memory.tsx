import { useState } from 'react'
import { Eyebrow, H2, Lead, MockWindow, Reveal, Section } from './ui'

const SESSION = [
  ['domain_type', 'toys'], ['is_building', 'true'], ['max_budget', '40'], ['exclusions', '{ plastic }'], ['requested_count', '4'],
] as const

// Mirrors memory.get_weighted_history(): w = α^(n-1-idx), liked ×1.5, disliked removed.
const HISTORY = [
  { label: 'Snap Circuits kit', liked: false, disliked: false },
  { label: 'Chess set', liked: false, disliked: true },
  { label: 'LEGO Classic', liked: true, disliked: false },
  { label: 'Magnetic tiles', liked: false, disliked: false },
  { label: 'Puzzle 500 pc', liked: false, disliked: false },
  { label: 'Marble run', liked: false, disliked: false },
]

export function Memory() {
  const [alpha, setAlpha] = useState(0.85)
  const n = HISTORY.length
  const weights = HISTORY.map((h, i) => (h.disliked ? 0 : alpha ** (n - 1 - i) * (h.liked ? 1.5 : 1)))
  const max = Math.max(...weights, 1)

  return (
    <Section tone="soft">
      <Eyebrow>Dual-tier memory</Eyebrow>
      <H2 className="max-w-3xl">What you said a minute ago, and what you liked last week, are kept apart</H2>
      <Lead>
        Short-term memory holds the constraints of the current conversation. Long-term memory holds your history,
        where recent interactions count more than old ones and anything you disliked is ignored.
      </Lead>

      <div className="mt-12 grid gap-5 lg:grid-cols-2">
        <Reveal>
          <MockWindow title="Short-term · this session" right="resets per session">
            <dl className="divide-y divide-line">
              {SESSION.map(([k, v]) => (
                <div key={k} className="flex justify-between px-5 py-3 text-sm">
                  <dt className="font-mono text-faint">{k}</dt><dd className="font-medium text-ink">{v}</dd>
                </div>
              ))}
            </dl>
            <p className="px-5 py-3 text-xs text-faint border-t border-line bg-app">
              A new turn updates only what it mentions. Saying “switch to laptops” replaces the domain.
            </p>
          </MockWindow>
        </Reveal>

        <Reveal delay={80}>
          <MockWindow title="Long-term · weighted history" right={<span className="font-mono">w = α^Δ</span>}>
            <div className="p-5">
              <ul className="space-y-2.5">
                {HISTORY.map((h, i) => (
                  <li key={h.label} className="grid grid-cols-[7.5rem_1fr_3rem] items-center gap-3 text-sm">
                    <span className={`truncate ${h.disliked ? 'line-through text-faint' : 'text-ink'}`}>{h.label}</span>
                    <span className="h-2.5 rounded-full bg-surface-muted overflow-hidden">
                      <span
                        className={`block h-full rounded-full transition-[width] duration-300 ${h.liked ? 'bg-stamp' : 'bg-brand'}`}
                        style={{ width: `${(weights[i] / max) * 100}%` }}
                      />
                    </span>
                    <span className="font-mono text-xs text-muted text-right">{weights[i].toFixed(2)}</span>
                  </li>
                ))}
              </ul>
              <label className="mt-6 block text-sm">
                <span className="flex justify-between text-muted">
                  <span>Decay α</span><span className="font-mono text-ink">{alpha.toFixed(2)}</span>
                </span>
                <input
                  type="range" min={0.5} max={1} step={0.01} value={alpha}
                  onChange={e => setAlpha(Number(e.target.value))}
                  className="mt-2 w-full accent-brand"
                  aria-label="Decay factor alpha"
                />
              </label>
              <p className="mt-3 text-xs text-faint">
                Oldest at the top. Δ counts later interactions. Orange = liked (×1.5). Struck out = disliked, weight 0.
                The engine uses α = 0.85.
              </p>
            </div>
          </MockWindow>
        </Reveal>
      </div>
    </Section>
  )
}
