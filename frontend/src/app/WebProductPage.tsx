import { useMemo, useState } from 'react'
import { Link, useLocation, useNavigate } from 'react-router'
import { ArrowLeft, Globe, ImageOff, MessageSquare } from 'lucide-react'
import type { WebProduct } from '../types'
import type { LinkCheck } from '../api'
import { SourceLink, WEB_PRODUCT_KEY, checkKey, useLinkChecks } from '../components/dashboard/WebResults'
import { WhereToBuy } from '../components/WhereToBuy'
import { buttonClass } from '../landing/motion'

type Saved = { product: WebProduct; check?: LinkCheck }

/** /app/web-product: everything about one web search result in one place. */
export function WebProductPage() {
  const navigate = useNavigate()
  const state = useLocation().state as Saved | null
  const saved = useMemo<Saved | null>(() => {
    if (state?.product) return state
    try { return JSON.parse(sessionStorage.getItem(WEB_PRODUCT_KEY) || 'null') } catch { return null }
  }, [state])
  const products = useMemo(() => (saved ? [saved.product] : []), [saved])
  // Re-check the source link unless the card already did (older checks carry no image field).
  const { checks, checking } = useLinkChecks(products, !!saved && saved.check?.image === undefined)
  const [imgFailed, setImgFailed] = useState(false)

  if (!saved) {
    return (
      <div className="mx-auto max-w-xl px-5 py-24 text-center">
        <h1 className="display text-[40px] md:text-[52px]">Result not available</h1>
        <p className="mt-2 text-muted">Web results aren't stored in the catalog. Open it again from your chat.</p>
        <Link to="/app/history" className={`${buttonClass('primary')} mt-6`}>Go to History</Link>
      </div>
    )
  }

  const p = saved.product
  const check = (p.url && checks[checkKey(p)]) || saved.check
  const image = !imgFailed && check?.image
  return (
    <div className="mx-auto max-w-4xl px-4 pb-12 pt-6 md:px-8 md:pt-10">
      <button onClick={() => navigate(-1)} className="mb-5 inline-flex items-center gap-1.5 text-sm text-muted hover:text-ink cursor-pointer">
        <ArrowLeft className="size-4" aria-hidden /> Back
      </button>

      <article className="brut rounded-2xl bg-surface">
        <header className="border-b-[2.4px] border-ink p-6 sm:p-8">
          <p className="eyebrow flex items-center gap-1.5 text-stamp"><Globe className="size-3.5" aria-hidden /> From the web</p>
          <div className="mt-4 flex flex-col gap-6 sm:flex-row sm:items-center">
            {/* Image from the source page when it is about this product; otherwise say there isn't one. */}
            <figure className="relative grid aspect-square w-full shrink-0 place-items-center overflow-hidden rounded-2xl border-[1.5px] border-line bg-card-2 sm:w-56">
              {image ? (
                <>
                  <img src={image} alt={p.name} referrerPolicy="no-referrer" loading="lazy" onError={() => setImgFailed(true)}
                    className="h-full w-full object-contain p-4" />
                  <figcaption className="absolute bottom-2 left-2 rounded-md bg-ink/75 px-2 py-0.5 text-[11px] text-paper">
                    Image: {check?.host}
                  </figcaption>
                </>
              ) : checking ? (
                <span className="h-full w-full animate-pulse bg-surface-muted" aria-label="Loading image" />
              ) : (
                <span className="flex flex-col items-center gap-2 p-4 text-center text-[12px] text-faint">
                  <ImageOff className="size-7" aria-hidden />
                  No product image on the source page
                </span>
              )}
            </figure>
            <div className="flex min-w-0 flex-1 flex-wrap items-end justify-between gap-4">
              <div className="min-w-0">
                <h1 className="display text-[36px] leading-[0.95] sm:text-[48px]">{p.name}</h1>
                {p.brand && <p className="mt-2 text-[15px] text-muted">{p.brand}</p>}
              </div>
              <p className={p.price ? 'display text-[40px] leading-none text-accent-ink' : 'text-sm italic text-faint'}>{p.price || 'Price not found'}</p>
            </div>
          </div>
        </header>

        <div className="grid gap-8 p-6 sm:p-8 md:grid-cols-[1fr_17rem]">
          <div className="space-y-6">
            {p.highlights.length > 0 && (
              <section>
                <h2 className="eyebrow mb-3">Highlights</h2>
                <ul className="space-y-2">
                  {p.highlights.map((h, i) => (
                    <li key={i} className="flex gap-2.5 text-[15px]"><span className="mt-2 size-1.5 shrink-0 rounded-full bg-accent" aria-hidden />{h}</li>
                  ))}
                </ul>
              </section>
            )}
            {p.why && (
              <section>
                <h2 className="eyebrow mb-2">Why it was suggested</h2>
                <p className="text-[15px] leading-relaxed text-muted">{p.why}</p>
              </section>
            )}
            <p className="rounded-xl border-[1.5px] border-line bg-app px-4 py-3 text-[13px] leading-relaxed text-muted">
              Found by web search, not in the Recoza catalog: it isn't graph-verified or personalised, and its price may have changed. Check the store before you buy.
            </p>
          </div>

          <aside className="space-y-6">
            <WhereToBuy name={p.name} />
            {p.url && (
              <section className="space-y-2">
                <h2 className="eyebrow">Source</h2>
                <SourceLink url={p.url} check={check} checking={checking} detailed />
              </section>
            )}
            <button onClick={() => navigate('/app/chat', { state: { prompt: `Tell me more about ${p.name}` } })} className={`${buttonClass('secondary')} w-full`}>
              <MessageSquare className="size-4" aria-hidden /> Ask about it in chat
            </button>
          </aside>
        </div>
      </article>
    </div>
  )
}
