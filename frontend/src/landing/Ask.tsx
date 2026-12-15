import { useEffect, useRef, useState, type FormEvent } from 'react'
import { ArrowRight, ArrowUpRight, Globe, Star } from 'lucide-react'
import { askEngine, DEMO_ROWS, priceOf, ProductImage, type Answer } from './kit'
import { buttonClass, Marked, Reveal } from './motion'

const EXAMPLES = [
  'a laptop for coding under ₹70,000',
  'a sci-fi movie like Interstellar',
  'iQOO Neo 10 phone',
  'a cooperative game for four',
]

const host = (url: string) => { try { return new URL(url).hostname.replace(/^www\./, '') } catch { return url } }

/** Ask: the portfolio's prompt bar as a real input; the engine's answer appears beneath it. */
export function Ask() {
  const [text, setText] = useState(EXAMPLES[0])
  const [answer, setAnswer] = useState<Answer | null>(null)
  const [asked, setAsked] = useState('')
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const ref = useRef<HTMLElement>(null)

  const run = async (q: string, mode: 'products' | 'full' = 'full') => {
    const query = q.trim()
    if (!query || busy) return
    setBusy(true); setError(''); setText(query)
    try {
      // Full mode so requests outside the catalog (a phone) go to web search, as they do in the app.
      setAnswer(await askEngine(query, mode))
      setAsked(query)
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Something went wrong.')
    } finally {
      setBusy(false)
    }
  }

  // Answer the prefilled example once the section is on screen.
  useEffect(() => {
    const el = ref.current
    if (!el) return
    const io = new IntersectionObserver(([e]) => { if (e.isIntersecting) { run(EXAMPLES[0], 'products'); io.disconnect() } /* no LLM call just for scrolling by */ }, { threshold: 0.3 })
    io.observe(el)
    return () => io.disconnect()
  }, [])

  const onSubmit = (e: FormEvent) => { e.preventDefault(); run(text) }
  const items = answer?.items.slice(0, DEMO_ROWS) ?? []
  const web = answer?.web?.slice(0, 3) ?? []

  return (
    <section id="ask" ref={ref} className="mx-auto grid w-full max-w-[1180px] scroll-mt-20 gap-x-16 gap-y-10 px-4 py-20 md:px-8 md:py-28 lg:grid-cols-[minmax(0,0.85fr)_minmax(0,1.15fr)]">
      <Reveal>
        <p className="eyebrow">01 / Ask</p>
        <h2 className="display mt-3 text-[44px] leading-[0.92] md:text-[64px]">
          Ask the way you&rsquo;d ask a <Marked>friend</Marked>
        </h2>
        <p className="mt-6 max-w-[42ch] text-[17px] leading-relaxed text-body">
          Plain words, a budget, a thing you already like. Recoza reads the request, searches the catalog, and goes to the web
          when the catalog doesn&rsquo;t carry it.
        </p>
        <p className="label-cond mt-8 text-[16px]">Or try one of these:</p>
        <ul className="mt-2 flex flex-wrap gap-2">
          {EXAMPLES.map(ex => (
            <li key={ex}>
              <button
                type="button" onClick={() => run(ex)} disabled={busy}
                className="h-9 cursor-pointer rounded-full border-2 border-hair px-4 text-[14px] transition-colors hover:border-line disabled:opacity-50"
              >
                {ex}
              </button>
            </li>
          ))}
        </ul>
      </Reveal>

      <Reveal delay={0.1}>
        {/* the portfolio's prompt bar, as a real input */}
        <form onSubmit={onSubmit} className="brut flex items-center gap-3 rounded-2xl bg-card py-2 pl-4 pr-2 sm:pl-5">
          <span aria-hidden className="font-mono text-accent">&gt;</span>
          <label htmlFor="ask-input" className="sr-only">Ask Recoza what you are looking for</label>
          <input
            id="ask-input" value={text} onChange={e => setText(e.target.value)} maxLength={140} autoComplete="off"
            enterKeyHint="search" placeholder="What are you looking for?"
            className="min-w-0 flex-1 bg-transparent py-2 font-mono text-[16px] caret-accent outline-none placeholder:text-mute"
          />
          <button type="submit" disabled={busy} className={buttonClass('primary', 'sm')}>
            Ask <ArrowRight className="size-4" aria-hidden />
          </button>
        </form>

        <div aria-live="polite" aria-busy={busy} className={`mt-6 transition-opacity duration-300 ${busy ? 'opacity-50' : ''}`}>
          {error && <p className="text-[16px] text-accent-ink">{error}</p>}
          {!error && !answer && <p className="text-[16px] text-mute">{busy ? 'Asking the engine…' : ''}</p>}
          {answer && !error && (
            <div className="rounded-2xl border-[1.5px] border-hair bg-card p-5 sm:p-6">
              <p className="eyebrow">Answer for &ldquo;{asked}&rdquo;</p>
              <p className="mt-3 text-[16px] leading-relaxed text-body">{answer.reply}</p>
              {items.length > 0 && (
                <ul className="mt-4">
                  {items.map((it, i) => (
                    <li key={it.item_id} className="flex items-center gap-3 border-t border-hair py-3">
                      <span className="w-6 shrink-0 font-mono text-[13px] text-accent-ink">0{i + 1}</span>
                      <div className="size-12 shrink-0">
                        <ProductImage src={it.image_url} alt="" className="size-12 rounded-lg border border-hair bg-paper object-contain p-1" />
                      </div>
                      <div className="min-w-0 flex-1">
                        <p className="line-clamp-1 text-[15px] font-semibold">{it.title}</p>
                        <p className="text-[13px] text-mute">
                          <Star className="-mt-0.5 inline size-3.5 fill-gold text-gold" aria-hidden /> {it.average_rating} · {priceOf(it) || 'Price not listed'}
                        </p>
                      </div>
                    </li>
                  ))}
                </ul>
              )}
              {web.length > 0 && (
                <>
                  <p className="mt-5 flex items-center gap-1.5 text-[14px] font-semibold text-note">
                    <Globe className="size-4" aria-hidden /> Not in the catalog, so Recoza searched the web
                  </p>
                  <ul className="mt-2">
                    {web.map(p => (
                      <li key={p.name} className="border-t border-hair py-3">
                        <div className="flex items-baseline justify-between gap-4">
                          <p className="text-[15px] font-semibold">{p.name}</p>
                          <p className="shrink-0 font-mono text-[14px]">{p.price || 'Price not found'}</p>
                        </div>
                        {p.url && (
                          <a href={p.url} target="_blank" rel="noopener noreferrer nofollow" className="mt-1 inline-flex items-center gap-1 text-[13px] text-accent-ink underline-offset-4 hover:underline">
                            {host(p.url)} <ArrowUpRight className="size-3.5" aria-hidden />
                          </a>
                        )}
                      </li>
                    ))}
                  </ul>
                </>
              )}
            </div>
          )}
        </div>
      </Reveal>
    </section>
  )
}
