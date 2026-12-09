import { useEffect, useState } from 'react'
import { Link } from 'react-router'
import { ThumbsDown, ThumbsUp } from 'lucide-react'
import { fetchInsights } from '../api'
import type { InsightsData } from '../types'

const timeAgo = (ts?: number) => {
  if (!ts) return ''
  const s = Date.now() / 1000 - ts
  if (s < 3600) return `${Math.max(1, Math.round(s / 60))} min ago`
  if (s < 86400) return `${Math.round(s / 3600)} h ago`
  return `${Math.round(s / 86400)} d ago`
}

function Card({ title, description, children }: { title: string; description?: string; children: React.ReactNode }) {
  return (
    <section className="rounded-xl border border-line bg-surface shadow-e1 p-5 sm:p-6">
      <h2 className="text-base font-semibold">{title}</h2>
      {description && <p className="mt-1 text-sm text-muted">{description}</p>}
      <div className="mt-4">{children}</div>
    </section>
  )
}

/** Horizontal bar with its value written next to it (no colour-only meaning). */
function Bar({ label, value, max, display, tone = 'brand', note }: { label: string; value: number; max: number; display: string; tone?: 'brand' | 'stamp' | 'muted'; note?: React.ReactNode }) {
  const fill = { brand: 'bg-brand', stamp: 'bg-stamp', muted: 'bg-line' }[tone]
  return (
    <li className="grid grid-cols-[minmax(0,1fr)_7rem_3.5rem] items-center gap-3 text-sm">
      <span className="truncate" title={label}>{label}{note}</span>
      <span className="h-2 rounded-full bg-surface-muted overflow-hidden" aria-hidden>
        <span className={`block h-full rounded-full ${fill}`} style={{ width: `${max ? (value / max) * 100 : 0}%` }} />
      </span>
      <span className="font-mono text-xs text-muted text-right">{display}</span>
    </li>
  )
}

export function InsightsPage() {
  const [data, setData] = useState<InsightsData | null>(null)
  const [error, setError] = useState('')
  useEffect(() => { fetchInsights().then(setData).catch(e => setError(e.message)) }, [])

  if (error) return <p className="mx-auto max-w-5xl px-5 sm:px-8 py-8 text-rose-700">{error}</p>
  if (!data) {
    return (
      <div className="mx-auto max-w-5xl px-5 sm:px-8 py-8 space-y-4" aria-busy="true">
        <div className="h-8 w-48 rounded bg-surface-muted animate-pulse" />
        <div className="h-24 rounded-xl bg-surface-muted animate-pulse" />
        <div className="h-64 rounded-xl bg-surface-muted animate-pulse" />
      </div>
    )
  }

  const { counts } = data
  const maxW = Math.max(...data.history.map(h => h.weight), 0)
  const maxA = Math.max(...data.affinity.map(a => a.weight), 0)
  const tiles = [
    ['Interactions', counts.interactions], ['Liked', counts.liked], ['Disliked', counts.disliked],
    ['Saved', counts.saved], ['Feedback events', counts.feedback], ['Questions asked', counts.queries],
  ] as const

  return (
    <div className="mx-auto max-w-5xl px-5 sm:px-8 py-8">
      <header className="mb-6">
        <h1 className="text-2xl font-semibold">Insights</h1>
        <p className="mt-1 text-muted max-w-2xl">
          What Recoza has learned from you, and how much each part counts when it ranks results.
          This is the long-term half of its memory; constraints from the current chat are not shown here.
        </p>
      </header>

      <dl className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-6 gap-3 mb-6">
        {tiles.map(([label, n]) => (
          <div key={label} className="rounded-xl border border-line bg-surface p-4">
            <dt className="text-xs text-faint">{label}</dt>
            <dd className="mt-1 font-display text-2xl font-semibold">{n}</dd>
          </div>
        ))}
      </dl>

      <div className="grid gap-6 lg:grid-cols-[1.4fr_1fr]">
        <Card
          title="Long-term memory"
          description={`Each interaction counts α^Δ, where Δ is how many came after it (α = ${data.alpha.toFixed(2)}). Likes count 1.5×, dislikes 0.`}
        >
          {data.history.length === 0 ? (
            <p className="rounded-lg border border-dashed border-line px-4 py-8 text-center text-sm text-faint">
              Nothing learned yet. Open, like or save products to build your profile.{' '}
              <Link to="/app/discover" className="text-brand font-medium hover:underline">Browse the catalog</Link>
            </p>
          ) : (
            <ul className="space-y-2.5" aria-label="Weighted interaction history, newest first">
              {data.history.map((h, i) => (
                <Bar
                  key={`${h.item_id}-${i}`} label={h.title} value={h.weight} max={maxW} display={h.weight.toFixed(2)}
                  tone={h.disliked ? 'muted' : h.liked ? 'stamp' : 'brand'}
                  note={h.liked ? <ThumbsUp className="inline size-3 ml-1.5 text-stamp" aria-label="liked" /> : h.disliked ? <ThumbsDown className="inline size-3 ml-1.5 text-faint" aria-label="disliked" /> : null}
                />
              ))}
            </ul>
          )}
        </Card>

        <div className="space-y-6">
          <Card title="Community affinity" description="Share of your weighted history in each graph community. Retrieval and scoring lean towards the top ones.">
            {data.affinity.length === 0
              ? <p className="text-sm text-faint">No community signal yet.</p>
              : <ul className="space-y-2.5">{data.affinity.map(a => (
                  <Bar key={a.community_id} label={a.community} value={a.weight} max={maxA} display={`${Math.round(a.weight * 100)}%`} />
                ))}</ul>}
          </Card>

          <Card title="Recent feedback">
            {data.feedback.length === 0 ? <p className="text-sm text-faint">No likes or dislikes yet.</p> : (
              <ul className="divide-y divide-line">
                {data.feedback.slice(0, 8).map((f, i) => (
                  <li key={i} className="py-2 flex items-start gap-2 text-sm">
                    {f.type === 'dislike' || f.type === 'irrelevant'
                      ? <ThumbsDown className="size-4 mt-0.5 text-faint shrink-0" aria-label="disliked" />
                      : <ThumbsUp className="size-4 mt-0.5 text-brand shrink-0" aria-label={f.type} />}
                    <span className="min-w-0">
                      <Link to={`/app/items/${encodeURIComponent(f.item_id)}`} className="block truncate hover:text-brand">{f.title || f.item_id}</Link>
                      <span className="text-xs text-faint">{f.type}{f.reason && f.reason !== 'Not specified' ? ` · ${f.reason.replace(/_/g, ' ')}` : ''} · {timeAgo(f.timestamp)}</span>
                    </span>
                  </li>
                ))}
              </ul>
            )}
          </Card>

          <Card title="Recent questions">
            {data.recent_queries.length === 0 ? <p className="text-sm text-faint">No questions yet.</p> : (
              <ul className="space-y-1.5 text-sm text-muted">{data.recent_queries.map((q, i) => <li key={i} className="truncate">“{q}”</li>)}</ul>
            )}
          </Card>
        </div>
      </div>

      <p className="mt-6 text-sm text-faint">
        Diversity λ = {data.lambda.toFixed(2)}. Change α and λ in <Link to="/app/settings/assistant" className="text-brand hover:underline">Settings → AI & recommendations</Link>,
        or start over in <Link to="/app/settings/privacy" className="text-brand hover:underline">Privacy & data</Link>.
      </p>
    </div>
  )
}
