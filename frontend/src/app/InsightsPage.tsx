import { useEffect, useState } from 'react'
import { PageHeader } from './PageHeader'
import { Link } from 'react-router'
import { Globe, MessageSquare, Search, ThumbsDown, ThumbsUp } from 'lucide-react'
import { fetchInsights } from '../api'
import type { InsightsData } from '../types'

const timeAgo = (ts?: number) => {
  if (!ts) return ''
  const s = Date.now() / 1000 - ts
  if (s < 45) return 'just now'
  if (s < 3600) return `${Math.max(1, Math.round(s / 60))} min ago`
  if (s < 86400) return `${Math.round(s / 3600)} h ago`
  return `${Math.round(s / 86400)} d ago`
}

const REASONS: Record<string, string> = {
  outside_budget: 'Over budget', wrong_category: 'Not what I wanted', poor_recommendation: 'Poor match',
  already_own: 'Already own it', conversational_removal: 'Removed in chat', other: 'Other',
}

type Activity = InsightsData['activity']['recent'][number]
/** The same question asked again within 10 minutes (and answered the same way) is one row with a count. */
const collapse = (rows: Activity[]) => rows.reduce<{ row: Activity; times: number }[]>((out, row) => {
  const last = out[out.length - 1]
  if (last && last.row.query.trim().toLowerCase() === row.query.trim().toLowerCase() && last.row.mode === row.mode
      && Math.abs((last.row.timestamp || 0) - (row.timestamp || 0)) < 600) last.times += 1
  else out.push({ row, times: 1 })
  return out
}, [])

function Card({ title, description, children }: { title: string; description?: string; children: React.ReactNode }) {
  return (
    <section className="rounded-2xl border-[1.5px] border-line bg-surface p-5 sm:p-6">
      <h2 className="label-cond text-[19px]">{title}</h2>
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
  const [, tick] = useState(0)

  // Live: refresh right after a chat turn in this tab, when the window regains focus,
  // and every 5 s while visible (so a second tab stays current). Cheap read-only endpoint.
  useEffect(() => {
    const load = () => fetchInsights().then(d => { setData(d); setError('') }).catch(e => setError(e.message))
    load()
    const onVisible = () => { if (document.visibilityState === 'visible') load() }
    const timer = window.setInterval(() => { if (document.visibilityState === 'visible') load(); tick(n => n + 1) }, 5000)
    window.addEventListener('recoza:activity', load)
    window.addEventListener('focus', load)
    document.addEventListener('visibilitychange', onVisible)
    return () => {
      window.clearInterval(timer)
      window.removeEventListener('recoza:activity', load)
      window.removeEventListener('focus', load)
      document.removeEventListener('visibilitychange', onVisible)
    }
  }, [])

  if (error && !data) return <p className="mx-auto max-w-5xl px-5 sm:px-8 py-8 text-danger">{error}</p>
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
    ['Products opened', counts.interactions], ['Liked', counts.liked], ['Passed on', counts.disliked],
    ['Saved', counts.saved], ['Questions asked', counts.queries],
  ] as const
  const recent = collapse(data.activity.recent)
  const shownQuestions = data.activity.recent.length

  return (
    <div className="mx-auto max-w-5xl px-4 md:px-8 pt-6 pb-12 md:pt-10">
      <PageHeader
        eyebrow="Your memory" title="Insights"
        actions={
          <span className="inline-flex items-center gap-1.5 rounded-full border-[1.5px] border-line bg-surface px-3 py-1 font-mono text-[11px] uppercase tracking-wider text-muted" role="status">
            <span className={`size-2 rounded-full ${error ? 'bg-danger' : 'bg-stamp'}`} aria-hidden />
            {error ? 'Offline, retrying' : `Live · updated ${timeAgo(data.generated_at)}`}
          </span>
        }
      >
        What Recoza has learned from you, and how much each part counts when it ranks results.
        This is the long-term half of its memory; constraints from the current chat are not shown here.
      </PageHeader>

      <dl className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-5 gap-3 mb-6">
        {tiles.map(([label, n]) => (
          <div key={label} className="rounded-2xl border-[1.5px] border-line bg-surface p-4">
            <dt className="text-xs text-faint">{label}</dt>
            <dd className="display mt-1 text-[34px] leading-none">{n}</dd>
          </div>
        ))}
      </dl>

      <Card
        title="Search activity"
        description="How your questions were answered: from the Recoza catalog, by web search (for products the catalog doesn't carry), or from what Recoza knows about itself."
      >
        <dl className="grid grid-cols-2 sm:grid-cols-4 gap-3 mb-4">
          {([['Catalog answers', data.activity.by_mode.catalog, Search], ['Web searches', data.activity.by_mode.web, Globe],
            ['Project questions', data.activity.by_mode.project, MessageSquare], ['No match', data.activity.by_mode.none, Search]] as const).map(([label, n, Icon]) => (
            <div key={label} className="rounded-xl border-[1.5px] border-line bg-app px-3 py-2.5">
              <dt className="flex items-center gap-1.5 text-xs text-faint"><Icon className="size-3.5" aria-hidden />{label}</dt>
              <dd className="display mt-1 text-[26px] leading-none">{n}</dd>
            </div>
          ))}
        </dl>
        {data.activity.recent.length === 0 ? (
          <p className="text-sm text-faint">No searches yet. Ask the assistant something and it will appear here straight away.</p>
        ) : (
          <>
          <ul className="divide-y divide-line">
            {recent.map(({ row: e, times }, i) => (
              <li key={`${e.timestamp}-${i}`} className="flex items-center gap-3 py-2 text-sm">
                <span className={`shrink-0 rounded border px-1.5 py-0.5 text-[11px] font-medium ${
                  e.mode === 'web' ? 'border-stamp-line bg-stamp-soft text-stamp'
                    : e.mode === 'catalog' ? 'border-brand/30 bg-brand-soft text-brand-strong'
                    : 'border-line bg-app text-muted'}`}>
                  {e.mode === 'web' ? 'Web' : e.mode === 'catalog' ? 'Catalog' : e.mode === 'project' ? 'Project' : 'No match'}
                </span>
                <Link to={`/app/history/${e.session_id}`} className="min-w-0 flex-1 truncate hover:text-brand" title="Open this conversation">“{e.query}”</Link>
                {times > 1 && <span className="shrink-0 rounded-full bg-surface-muted px-1.5 font-mono text-[11px] text-muted" title={`Asked ${times} times`}>×{times}</span>}
                <span className="shrink-0 text-xs text-faint">{e.results} result{e.results === 1 ? '' : 's'} · {timeAgo(e.timestamp)}</span>
              </li>
            ))}
          </ul>
          {data.activity.total > shownQuestions && (
            <p className="mt-3 text-[12.5px] text-faint">Showing your latest {shownQuestions} of {data.activity.total} questions.</p>
          )}
          </>
        )}
      </Card>

      <div className="mt-6 grid gap-6 lg:grid-cols-[1.4fr_1fr]">
        <Card
          title="Long-term memory"
          description="Products you interacted with, compared with your strongest signal. Recent ones count most, likes count extra, and products you passed on count for nothing."
        >
          {data.history.length === 0 ? (
            <p className="rounded-xl border-[1.5px] border-dashed border-line px-4 py-8 text-center text-sm text-faint">
              Nothing learned yet. Open, like or save products to build your profile.{' '}
              <Link to="/app/discover" className="text-brand font-medium hover:underline">Browse the catalog</Link>
            </p>
          ) : (
            <ul className="space-y-2.5" aria-label="Weighted interaction history, newest first">
              {data.history.map((h, i) => (
                <Bar
                  key={`${h.item_id}-${i}`} label={h.title} value={h.weight} max={maxW} display={`${Math.round(maxW ? (h.weight / maxW) * 100 : 0)}%`}
                  tone={h.disliked ? 'muted' : h.liked ? 'stamp' : 'brand'}
                  note={h.liked ? <ThumbsUp className="inline size-3 ml-1.5 text-stamp" aria-label="liked" /> : h.disliked ? <ThumbsDown className="inline size-3 ml-1.5 text-faint" aria-label="disliked" /> : null}
                />
              ))}
            </ul>
          )}
        </Card>

        <div className="space-y-6">
          <Card title="Brands you lean towards" description="Groups of products people buy together, named by their top brands. Recommendations lean towards the groups you use most.">
            {data.affinity.length === 0
              ? <p className="text-sm text-faint">Nothing yet. Open, like or save a few products.</p>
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
                      <span className="text-xs text-faint">
                        {f.type === 'like' ? 'Liked' : f.type === 'save' ? 'Saved' : f.type === 'unsave' ? 'Unsaved' : 'Passed on'}
                        {f.reason && REASONS[f.reason] ? ` · ${REASONS[f.reason]}` : ''} · {timeAgo(f.timestamp)}
                      </span>
                    </span>
                  </li>
                ))}
              </ul>
            )}
          </Card>

        </div>
      </div>

      <p className="mt-6 text-sm text-faint">
        Tune how fast older activity fades in <Link to="/app/settings/assistant" className="text-brand hover:underline">Settings → AI & recommendations</Link>,
        or start over in <Link to="/app/settings/privacy" className="text-brand hover:underline">Privacy & data</Link>.
      </p>
    </div>
  )
}
