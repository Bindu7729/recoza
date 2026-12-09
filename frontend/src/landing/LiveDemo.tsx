import { useRef, useState, type FormEvent } from 'react'
import { ArrowUp, RotateCcw, Star, AlertTriangle, ExternalLink } from 'lucide-react'
import { sendChatMessage } from '../api'
import type { Item } from '../types'
import { Chip, Eyebrow, H2, Lead, MockWindow, Section, btnPrimary } from './ui'
import { WebResults } from '../components/dashboard/WebResults'
import type { WebProduct, WebSource } from '../types'

// Item counts per domain in the live catalog (recoza_catalog_metadata.json).
const DOMAINS = [
  { name: 'Toys & games', count: '2,399', prompts: ['Creative building toy for a 6-year-old under $40', 'Cooperative board game for a family of 4', 'STEM kit for a 10-year-old'] },
  { name: 'Laptops', count: '8', prompts: ['Lightweight laptop for programming under ₹70,000', 'Laptop for video editing'] },
  { name: 'Movies', count: '8', prompts: ['Sci-fi movie like Interstellar', 'Feel-good family movie'] },
  { name: 'Creator gear', count: '6', prompts: ['Camera for a beginner vlogger', 'Gift for someone who loves photography'] },
  { name: 'Audio & tech', count: '5', prompts: ['Noise-cancelling headphones for travel'] },
]

type Turn = { q: string; reply: string; items: Item[]; web?: WebProduct[]; webSources?: WebSource[] }

const newSession = () => `landing_${Math.random().toString(36).slice(2, 10)}`

export function LiveDemo({ onOpenApp }: { onOpenApp: (prompt: string) => void }) {
  const [domain, setDomain] = useState(0)
  const [input, setInput] = useState('')
  const [turns, setTurns] = useState<Turn[]>([])
  const [loading, setLoading] = useState(false)
  const [error, setError] = useState('')
  const session = useRef(newSession())

  async function ask(text: string) {
    const q = text.trim()
    if (!q || loading) return
    setLoading(true); setError(''); setInput('')
    try {
      const res = await sendChatMessage({ user_id: session.current, session_id: session.current, message: q })
      const r = res as typeof res & { web_results?: WebProduct[]; web_sources?: WebSource[] }
      setTurns(t => [...t, { q, reply: res.reply.replace(/\*\*/g, ''), items: res.items ?? [], web: r.web_results, webSources: r.web_sources }])
    } catch {
      setError('The recommendation server is not reachable. Start the backend on port 8000 and try again.')
    } finally {
      setLoading(false)
    }
  }

  const onSubmit = (e: FormEvent) => { e.preventDefault(); ask(input) }
  const reset = () => { session.current = newSession(); setTurns([]); setError('') }
  const last = turns.at(-1)

  return (
    <Section id="try">
      <Eyebrow>Live demo</Eyebrow>
      <H2 className="max-w-3xl">Ask it something, then change your mind</H2>
      <Lead>
        This talks to the real engine. Follow up with “under $25” or “no LEGO” and watch the constraints carry over.
        Most of the catalog is Amazon Toys &amp; Games; the other domains are small curated sets. Ask for
        something it does not carry, like a phone, and it searches the web instead, with sources.
      </Lead>

      <div role="tablist" aria-label="Catalog domains" className="mt-10 flex flex-wrap gap-2">
        {DOMAINS.map((d, i) => (
          <button
            key={d.name} role="tab" aria-selected={domain === i} onClick={() => setDomain(i)}
            className={`rounded-md border px-3 py-1.5 text-sm transition-colors cursor-pointer ${domain === i ? 'border-ink bg-ink text-surface' : 'border-line bg-surface text-muted hover:text-ink'}`}
          >
            {d.name} <span className={`font-mono text-xs ${domain === i ? 'text-surface/70' : 'text-faint'}`}>{d.count}</span>
          </button>
        ))}
      </div>

      <MockWindow
        className="mt-5"
        title="Recoza · live"
        right={turns.length > 0 && (
          <button onClick={reset} className="inline-flex items-center gap-1 hover:text-ink cursor-pointer"><RotateCcw className="size-3" aria-hidden />New conversation</button>
        )}
      >
        <div className="p-5 sm:p-6">
          <div className="flex flex-wrap gap-2">
            {DOMAINS[domain].prompts.map(p => (
              <button key={p} onClick={() => ask(p)} disabled={loading}
                className="rounded-full border border-line bg-app px-3 py-1.5 text-sm text-muted hover:border-brand/40 hover:text-ink transition-colors cursor-pointer disabled:opacity-50">
                {p}
              </button>
            ))}
          </div>

          <form onSubmit={onSubmit} className="mt-4 flex gap-2">
            <label htmlFor="demo-q" className="sr-only">Describe what you are looking for</label>
            <input
              id="demo-q" value={input} onChange={e => setInput(e.target.value)} maxLength={300}
              placeholder={turns.length ? 'Refine: “cheaper”, “no plastic”, “switch to laptops”…' : 'Describe what you are looking for'}
              className="flex-1 min-w-0 rounded-md border border-line bg-surface px-3.5 py-2.5 text-base sm:text-sm text-ink placeholder:text-faint focus:outline-2 focus:outline-brand"
            />
            <button type="submit" disabled={loading || !input.trim()} className={btnPrimary} aria-label="Send">
              <ArrowUp className="size-4" aria-hidden />
            </button>
          </form>

          <div aria-live="polite" className="mt-6">
            {error && <p className="rounded-md border border-stamp-line bg-stamp-soft px-4 py-3 text-sm text-stamp">{error}</p>}

            {loading && (
              <p className="text-sm text-faint flex items-center gap-1">
                Ranking candidates<span className="typing-dot">.</span><span className="typing-dot [animation-delay:.2s]">.</span><span className="typing-dot [animation-delay:.4s]">.</span>
              </p>
            )}

            {!last && !loading && !error && (
              <p className="rounded-md border border-dashed border-line px-4 py-8 text-center text-sm text-faint">
                Pick a prompt above or type your own.
              </p>
            )}

            {last && !loading && (
              <>
                {turns.length > 1 && (
                  <ol className="mb-4 flex flex-wrap gap-1.5 text-xs text-faint">
                    {turns.map((t, i) => <li key={i}><Chip>{i + 1}. {t.q}</Chip></li>)}
                  </ol>
                )}
                <p className="text-sm text-ink leading-relaxed">{last.reply}</p>
                {last.web && last.web.length > 0 && <div className="mt-5"><WebResults results={last.web} sources={last.webSources} /></div>}
                {last.items.length > 0 && (
                  <div className="mt-5 grid gap-4 sm:grid-cols-2">
                    {last.items.slice(0, 4).map(it => <ResultCard key={it.item_id} item={it} />)}
                  </div>
                )}
                <button onClick={() => onOpenApp(last.q)} className="mt-6 inline-flex items-center gap-1.5 text-sm font-medium text-brand hover:text-brand-strong cursor-pointer">
                  Continue in the full app <ExternalLink className="size-3.5" aria-hidden />
                </button>
              </>
            )}
          </div>
        </div>
      </MockWindow>
    </Section>
  )
}

function ResultCard({ item }: { item: Item }) {
  const exp = item.explanation
  return (
    <article className="rounded-lg border border-line bg-app p-4 flex flex-col">
      <div className="flex gap-3">
        {item.image_url && (
          <img src={item.image_url} alt="" loading="lazy" className="size-16 rounded-md object-cover bg-surface-muted shrink-0" />
        )}
        <div className="min-w-0">
          <h3 className="text-sm font-semibold text-ink leading-snug line-clamp-2">{item.title}</h3>
          <p className="mt-1 flex flex-wrap items-center gap-x-2 text-xs text-muted">
            <span className="inline-flex items-center gap-0.5"><Star className="size-3 fill-amber-500 text-amber-500" aria-hidden />{item.average_rating}</span>
            <span>{item.rating_number.toLocaleString('en-IN')} reviews</span>
            {item.price_formatted && item.price != null && <span className="font-medium text-ink">{item.price_formatted}</span>}
          </p>
        </div>
      </div>
      {exp && (
        <div className="mt-3 border-t border-line pt-3 space-y-2">
          <p className="text-xs text-muted leading-relaxed line-clamp-3">{exp.primary_reason}</p>
          <div className="flex flex-wrap gap-1.5">
            <Chip>{item.community_name || `Community #${item.community_id}`}</Chip>
            {item.ranking_meta && <Chip tone="brand"><span className="font-mono">score {item.ranking_meta.final_score.toFixed(2)}</span></Chip>}
          </div>
          {exp.limitations && (
            <p className="flex items-start gap-1.5 text-xs text-stamp"><AlertTriangle className="size-3 mt-0.5 shrink-0" aria-hidden />{exp.limitations}</p>
          )}
        </div>
      )}
    </article>
  )
}
