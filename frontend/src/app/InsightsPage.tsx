import { useEffect, useMemo, useState, type ReactNode } from 'react'
import { Link } from 'react-router'
import {
  Bookmark, ChevronDown, ExternalLink, Info, MessagesSquare, Pencil, Search, Shapes, SlidersHorizontal,
  ThumbsDown, ThumbsUp, Wallet, type LucideIcon,
} from 'lucide-react'
import { fetchInsights } from '../api'
import type { InsightsData } from '../types'
import { PageHeader } from './PageHeader'
import { useAuth } from './auth'

const timeAgo = (ts?: number) => {
  if (!ts) return ''
  const s = Date.now() / 1000 - ts
  if (s < 45) return 'just now'
  if (s < 3600) return `${Math.max(1, Math.round(s / 60))} min ago`
  if (s < 86400) return `${Math.round(s / 3600)} h ago`
  return `${Math.round(s / 86400)} d ago`
}

type Mode = 'catalog' | 'web' | 'project' | 'chat' | 'none'
const MODES: { id: Mode; label: string; legend: string; swatch: string; tag: string; detail: (n: number) => string }[] = [
  { id: 'catalog', label: 'Catalog', legend: 'Catalog answers', swatch: 'bg-accent', tag: 'bg-brand-soft text-accent-ink',
    detail: n => `Answered from the Recoza catalog with ${n} pick${n === 1 ? '' : 's'}.` },
  { id: 'web', label: 'Web', legend: 'Web searches', swatch: 'bg-ink', tag: 'bg-ink text-paper',
    detail: n => `Not in the catalog, so Recoza searched the web and listed ${n} product${n === 1 ? '' : 's'}.` },
  { id: 'project', label: 'Project', legend: 'Project questions', swatch: 'bg-stamp', tag: 'bg-stamp-soft text-stamp',
    detail: () => 'A question about Recoza itself, answered from its project notes.' },
  { id: 'chat', label: 'Chat', legend: 'Greetings & prompts', swatch: 'bg-gold', tag: 'bg-surface-muted text-ink',
    detail: () => 'A greeting or a message that needed more detail before anything could be searched.' },
  { id: 'none', label: 'No match', legend: 'No match', swatch: 'bg-line', tag: 'bg-surface-muted text-muted',
    detail: () => 'Nothing in the catalog or on the web fitted this request.' },
]
const modeOf = (m: string) => MODES.find(x => x.id === m) ?? MODES[MODES.length - 1]

/** One row per brand group: different communities can share the same top brands, and a repeated label reads as a bug. */
const uniqueGroups = (rows: { community_id: number; community: string; weight: number }[]) => {
  const byLabel = new Map<string, { community_id: number; community: string; weight: number }>()
  for (const r of rows) {
    const seen = byLabel.get(r.community)
    if (seen) seen.weight += r.weight
    else byLabel.set(r.community, { ...r })
  }
  return [...byLabel.values()].sort((a, b) => b.weight - a.weight)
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

/** The latest budget the user put in a question ("under ₹70,000", "below 1 lakh"), as they wrote it. */
const BUDGET_RE = /\b(?:under|below|less than|within|up to|upto|max(?:imum)?)\s*(?:₹|rs\.?\s*|inr\s*|\$)?\s*[\d,]+(?:\.\d+)?\s*(?:k|lakhs?|l\b)?/i
const askedBudget = (queries: string[]) => {
  for (const q of queries) {
    const m = q.match(BUDGET_RE)
    if (m) return m[0].trim().replace(/^./, c => c.toUpperCase())
  }
  return null
}

const influence = (v: number) => (v >= 70 ? 'High influence' : v >= 40 ? 'Moderate influence' : 'Low influence')

const startOfToday = () => { const d = new Date(); d.setHours(0, 0, 0, 0); return d.getTime() / 1000 }

/** Mono section label: "01 — Activity overview", with an optional note on the right. */
function Section({ n, title, aside, children }: { n: string; title: string; aside?: ReactNode; children: ReactNode }) {
  return (
    <section className="space-y-3" aria-label={title}>
      <div className="flex items-center justify-between gap-3 font-mono text-[11px] uppercase tracking-[0.08em] text-muted">
        <h2>{n} — {title}</h2>
        {aside && <span>{aside}</span>}
      </div>
      {children}
    </section>
  )
}

/** One fact Recoza holds about the user, with where it came from and where to change it. */
function MemoryCard({ icon: Icon, title, source, edit, children }: {
  icon: LucideIcon; title: string; source: 'Your setting' | 'Learned' | 'From your questions'; edit: string; children: ReactNode
}) {
  return (
    <div className="flex flex-col gap-3 rounded-xl border-[1.5px] border-line bg-app p-4">
      <div className="flex items-start justify-between gap-2">
        <h3 className="flex items-center gap-2.5 text-[14px] font-semibold">
          <span className="grid size-8 place-items-center rounded-lg border-[1.5px] border-ink bg-accent text-paper"><Icon className="size-4" aria-hidden /></span>
          {title}
        </h3>
        <span className={`shrink-0 rounded-md px-2 py-0.5 font-mono text-[11px] tracking-wide ${source === 'Your setting' ? 'bg-stamp-soft text-stamp' : 'bg-brand-soft text-accent-ink'}`}>{source}</span>
      </div>
      <div className="flex-1">{children}</div>
      <div className="flex justify-end border-t border-line pt-2">
        <Link to={edit} className="inline-flex items-center gap-1 text-[13px] font-medium text-accent-ink hover:underline">
          Review / Edit <Pencil className="size-3.5" aria-hidden />
        </Link>
      </div>
    </div>
  )
}

const Chip = ({ children }: { children: ReactNode }) => (
  <li className="max-w-full truncate rounded-lg border border-line bg-surface px-2.5 py-1 text-[13px] font-medium">{children}</li>
)
const Empty = ({ children }: { children: ReactNode }) => <p className="text-[13px] text-faint">{children}</p>

export function InsightsPage() {
  const { user } = useAuth()
  const [data, setData] = useState<InsightsData | null>(null)
  const [error, setError] = useState('')
  const [, tick] = useState(0)
  const [filter, setFilter] = useState<'all' | Mode>('all')
  const [query, setQuery] = useState('')
  const [open, setOpen] = useState<string | null>(null)

  // Refresh when something happened that changes it: right after a chat turn in this tab, and when the window or tab
  // is shown again (a second tab may have added activity). No timer polls the server; a once-a-minute re-render only
  // keeps the "updated 2 min ago" labels current.
  useEffect(() => {
    const load = () => fetchInsights().then(d => { setData(d); setError('') }).catch(e => setError(e.message))
    load()
    const onVisible = () => { if (document.visibilityState === 'visible') load() }
    const timer = window.setInterval(() => tick(n => n + 1), 60_000)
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

  const recent = useMemo(() => {
    if (!data) return []
    const q = query.trim().toLowerCase()
    return collapse(data.activity.recent).filter(({ row }) =>
      (filter === 'all' || modeOf(row.mode).id === filter) && (!q || row.query.toLowerCase().includes(q)))
  }, [data, filter, query])

  if (error && !data) return <p className="mx-auto max-w-[960px] px-4 sm:px-8 py-8 text-danger">{error}</p>
  if (!data || !user) {
    return (
      <div className="mx-auto max-w-[960px] px-4 sm:px-8 py-8 space-y-4" aria-busy="true">
        <div className="h-8 w-48 rounded bg-surface-muted animate-pulse" />
        <div className="h-24 rounded-xl bg-surface-muted animate-pulse" />
        <div className="h-64 rounded-xl bg-surface-muted animate-pulse" />
      </div>
    )
  }

  const { counts, activity } = data
  const prefs = user.preferences
  const tiles: [string, number, LucideIcon][] = [
    ['Products opened', counts.interactions, ExternalLink], ['Liked', counts.liked, ThumbsUp], ['Passed on', counts.disliked, ThumbsDown],
    ['Saved', counts.saved, Bookmark], ['Questions asked', counts.queries, MessagesSquare],
  ]
  const modeTotal = MODES.reduce((s, m) => s + (activity.by_mode[m.id] ?? 0), 0)
  const budget = askedBudget(activity.recent.map(r => r.query))
  const shaping = data.history.filter(h => !h.disliked).slice(0, 4)
  const weights = [
    { label: 'Match to your request', value: prefs.relevance_weight, hint: 'How closely a product fits the words, category and budget you asked for.' },
    { label: 'Your history and brands', value: prefs.familiarity_weight, hint: 'How much products like the ones you opened, liked and saved count.' },
    { label: 'Discovery and variety', value: prefs.discovery_weight, hint: 'How hard Recoza spreads picks across different groups of products.' },
    { label: 'Memory of older activity', value: Math.round(data.alpha * 100), hint: `Each older interaction counts ${Math.round(data.alpha * 100)}% of the one after it.` },
  ]
  const today = startOfToday()
  const groups = [
    ['Today', recent.filter(r => (r.row.timestamp || 0) >= today)],
    ['Earlier', recent.filter(r => (r.row.timestamp || 0) < today)],
  ] as const

  return (
    <div className="mx-auto max-w-[960px] px-4 sm:px-8 pt-6 pb-12 md:pt-10 space-y-8">
      <div className="border-b border-line [&>header]:mb-5">
        <PageHeader
          eyebrow="Your memory" title="Insights"
          actions={
            <span className="inline-flex items-center gap-2 rounded-full border-[1.5px] border-line bg-surface px-3 py-1.5 font-mono text-[11px] uppercase tracking-[0.08em] text-muted" role="status">
              <span className={`size-2 rounded-full ${error ? 'bg-danger' : 'bg-accent'}`} aria-hidden />
              {error ? 'Offline, retrying' : `Live · updated ${timeAgo(data.generated_at)}`}
            </span>
          }
        >
          What Recoza has learned from you, how it ranks recommendations, and your recorded activity.
        </PageHeader>
      </div>

      <Section n="01" title="Activity overview">
        <dl className="grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-5">
          {tiles.map(([label, n, Icon], i) => (
            <div key={label} className={`flex flex-col gap-3 rounded-xl border-[1.5px] border-ink bg-surface p-4 ${i === 4 ? 'max-sm:col-span-2' : ''}`}>
              <dt className="flex items-center justify-between gap-2 text-[12.5px] text-muted">
                {label} <Icon className={`size-4 ${n ? 'text-accent' : 'text-faint'}`} aria-hidden />
              </dt>
              <dd className="display text-[32px] leading-none">{n}</dd>
            </div>
          ))}
        </dl>
      </Section>

      <Section n="02" title="Search activity" aside={`${activity.total} total ${activity.total === 1 ? 'query' : 'queries'}`}>
        <div className="space-y-4 rounded-xl border-[1.5px] border-ink bg-surface p-5">
          <div className="flex h-4 overflow-hidden rounded-lg border-[1.5px] border-ink bg-surface-muted" role="img"
            aria-label={MODES.map(m => `${m.legend}: ${activity.by_mode[m.id] ?? 0}`).join(', ')}>
            {modeTotal > 0 && MODES.filter(m => activity.by_mode[m.id]).map((m, i, all) => (
              <span key={m.id} className={`${m.swatch} h-full ${i < all.length - 1 ? 'border-r border-ink' : ''}`}
                style={{ width: `${((activity.by_mode[m.id] ?? 0) / modeTotal) * 100}%` }} />
            ))}
          </div>
          <ul className="grid grid-cols-2 gap-3 sm:grid-cols-5">
            {MODES.map(m => {
              const n = activity.by_mode[m.id] ?? 0
              return (
                <li key={m.id} className={`flex items-center justify-between rounded-lg border border-line bg-app p-2.5 text-[12.5px] ${n ? '' : 'text-muted'}`}>
                  <span className="flex items-center gap-2"><span className={`size-2.5 rounded-sm border border-ink/40 ${m.swatch}`} aria-hidden />{m.legend}</span>
                  <span className="text-[14px] font-semibold">{n}</span>
                </li>
              )
            })}
          </ul>
        </div>
      </Section>

      <Section n="03" title="What Recoza knows about you">
        <div className="card-ink overflow-hidden rounded-xl bg-surface">
          <div className="grid gap-4 p-5 md:grid-cols-2">
            <MemoryCard icon={Shapes} title="Product interests" source="Your setting" edit="/app/settings/personalization">
              {prefs.interests.length
                ? <ul className="flex flex-wrap gap-1.5">{prefs.interests.map(i => <Chip key={i}>{i}</Chip>)}</ul>
                : <Empty>None picked yet. Choosing a few nudges results toward those parts of the catalog.</Empty>}
            </MemoryCard>

            <MemoryCard icon={Wallet} title="Budget" source={budget ? 'From your questions' : 'Your setting'} edit="/app/settings/personalization">
              {budget && <p className="text-[16px] font-semibold">{budget}</p>}
              <p className={budget ? 'mt-1 text-[12.5px] text-muted' : 'text-[16px] font-semibold'}>
                {budget ? 'The latest budget you asked for. ' : ''}Catalog price limit: up to ${prefs.price_range?.[1] ?? 200}
              </p>
              <p className="mt-1 text-[12.5px] text-muted">A budget in a chat applies to that chat only.</p>
            </MemoryCard>

            <MemoryCard icon={Search} title="Brands you lean towards" source="Learned" edit="/app/settings/personalization">
              {data.affinity.length
                ? <>
                    <ul className="flex flex-wrap gap-1.5">{uniqueGroups(data.affinity).slice(0, 4).map(a => <Chip key={a.community}>{a.community}</Chip>)}</ul>
                    <p className="mt-2 text-[12.5px] text-muted">From the products you opened, liked and saved.</p>
                  </>
                : <Empty>Nothing yet. Open, like or save a few products.</Empty>}
            </MemoryCard>

            <MemoryCard icon={SlidersHorizontal} title="Products shaping your picks" source="Learned" edit="/app/settings/privacy">
              {shaping.length
                ? <ul className="space-y-1.5">
                    {shaping.map((h, i) => (
                      <li key={`${h.item_id}-${i}`} className="flex items-center gap-2 text-[13px]">
                        <Link to={`/app/items/${encodeURIComponent(h.item_id)}`} className="min-w-0 flex-1 truncate hover:text-accent-ink" title={h.title}>{h.title}</Link>
                        {h.liked && <ThumbsUp className="size-3.5 shrink-0 text-stamp" aria-label="liked" />}
                      </li>
                    ))}
                  </ul>
                : <Empty>Nothing learned yet. <Link to="/app/discover" className="font-medium text-accent-ink hover:underline">Browse the catalog</Link></Empty>}
            </MemoryCard>
          </div>
          <div className="flex flex-col justify-between gap-2 border-t border-line bg-app px-5 py-3 sm:flex-row sm:items-center">
            <p className="flex items-center gap-2 text-[12.5px] text-muted">
              <Info className="size-4 shrink-0" aria-hidden /> Long-term memory is separate from the constraints of the current chat.
            </p>
            <Link to="/app/settings/personalization" className="btn-ink shrink-0 self-start rounded-lg bg-surface px-3 py-1.5 text-[13px] font-medium sm:self-auto">
              Manage personalization
            </Link>
          </div>
        </div>
      </Section>

      <Section n="04" title="How Recoza thinks">
        <div className="space-y-4 rounded-xl border-[1.5px] border-ink bg-surface p-5">
          <ul className="space-y-4">
            {weights.map(w => (
              <li key={w.label} className="grid items-center gap-2 sm:grid-cols-12 sm:gap-4">
                <span className="sm:col-span-4">
                  <span className="block text-[14px] font-semibold">{w.label}</span>
                  <span className="block text-[12px] text-faint sm:hidden">{w.hint}</span>
                </span>
                <span className="h-3 overflow-hidden rounded-full border border-line bg-surface-muted sm:col-span-5" title={w.hint}>
                  <span className={`block h-full rounded-full ${w.value >= 70 ? 'bg-accent' : 'bg-ink'}`} style={{ width: `${w.value}%` }} />
                </span>
                <span className={`font-mono text-[11px] uppercase tracking-[0.08em] sm:col-span-3 sm:text-right ${w.value >= 70 ? 'text-accent-ink' : 'text-muted'}`}>
                  {influence(w.value)} · {w.value}
                </span>
              </li>
            ))}
          </ul>
          <p className="border-t border-line pt-3 text-[12.5px] text-muted">
            These are your ranking settings. Change them in{' '}
            <Link to="/app/settings/personalization" className="text-accent-ink hover:underline">Settings → Personalization</Link>, and how fast older activity
            fades in <Link to="/app/settings/assistant" className="text-accent-ink hover:underline">AI & recommendations</Link>.
          </p>
        </div>
      </Section>

      <Section n="05" title="Recent activity">
        <div className="space-y-5 rounded-xl border-[1.5px] border-ink bg-surface p-5">
          <div className="flex flex-col justify-between gap-3 md:flex-row md:items-center">
            <label className="relative max-w-md flex-1">
              <span className="sr-only">Filter questions</span>
              <Search className="absolute left-3 top-1/2 size-4 -translate-y-1/2 text-faint" aria-hidden />
              <input value={query} onChange={e => setQuery(e.target.value)} placeholder="Filter questions…"
                className="w-full rounded-lg border-[1.5px] border-line bg-app py-2 pl-9 pr-3 text-[14px] outline-none placeholder:text-faint focus:border-ink" />
            </label>
            <div className="flex flex-wrap gap-1.5" role="group" aria-label="Answered from">
              {(['all', ...MODES.map(m => m.id)] as const).map(id => (
                <button key={id} type="button" aria-pressed={filter === id} onClick={() => setFilter(id)}
                  className={`cursor-pointer rounded-lg border px-3 py-1.5 text-[13px] font-medium transition-colors ${
                    filter === id ? 'border-ink bg-ink text-paper' : 'border-line bg-app text-muted hover:border-ink hover:text-ink'}`}>
                  {id === 'all' ? 'All' : modeOf(id).label}
                </button>
              ))}
            </div>
          </div>

          {activity.recent.length === 0 ? (
            <Empty>No questions yet. Ask the assistant something and it will appear here straight away.</Empty>
          ) : recent.length === 0 ? (
            <p className="py-6 text-center text-[14px] text-muted">No questions match this filter.</p>
          ) : groups.map(([label, rows]) => rows.length > 0 && (
            <div key={label} className="space-y-2">
              <p className="font-mono text-[11px] uppercase tracking-[0.08em] text-muted">{label}</p>
              <ul className="divide-y divide-line overflow-hidden rounded-xl border border-line">
                {rows.map(({ row, times }) => {
                  const m = modeOf(row.mode)
                  const key = `${row.timestamp}-${row.query}`
                  const isOpen = open === key
                  return (
                    <li key={key} className="bg-surface transition-colors hover:bg-app/60">
                      <button type="button" onClick={() => setOpen(isOpen ? null : key)} aria-expanded={isOpen}
                        className="flex w-full cursor-pointer flex-col justify-between gap-2 px-4 py-3 text-left sm:flex-row sm:items-center">
                        <span className="flex min-w-0 items-center gap-3">
                          <span className={`shrink-0 rounded px-2 py-0.5 font-mono text-[11px] tracking-wide ${m.tag}`}>{m.label}</span>
                          <span className="truncate text-[14px]">“{row.query}”</span>
                          {times > 1 && <span className="shrink-0 rounded-full bg-surface-muted px-1.5 font-mono text-[11px] text-muted" title={`Asked ${times} times`}>×{times}</span>}
                        </span>
                        <span className="flex shrink-0 items-center gap-3 text-[12.5px] text-muted">
                          {row.results} result{row.results === 1 ? '' : 's'} · {timeAgo(row.timestamp)}
                          <ChevronDown className={`size-4 transition-transform ${isOpen ? 'rotate-180' : ''}`} aria-hidden />
                        </span>
                      </button>
                      {isOpen && (
                        <div className="flex flex-wrap items-center justify-between gap-2 border-t border-line bg-app/60 px-4 pb-3 pt-2 text-[13px] text-muted">
                          <span>{m.detail(row.results)}</span>
                          <Link to={`/app/history/${row.session_id}`} className="font-medium text-accent-ink hover:underline">Open conversation →</Link>
                        </div>
                      )}
                    </li>
                  )
                })}
              </ul>
            </div>
          ))}
          {activity.total > activity.recent.length && (
            <p className="text-[12.5px] text-faint">Showing your latest {activity.recent.length} of {activity.total} questions.</p>
          )}
        </div>
      </Section>
    </div>
  )
}
