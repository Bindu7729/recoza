import { useEffect, useState } from 'react'
import { Link } from 'react-router'
import { AlertTriangle, CheckCircle2, ChevronRight, ExternalLink, Globe, HelpCircle, Loader2, XCircle } from 'lucide-react'
import { verifyLinks, type LinkCheck } from '../../api'
import type { WebProduct, WebSource } from '../../types'
import { WhereToBuy } from '../WhereToBuy'

export const host = (url: string) => {
  try { return new URL(url).hostname.replace(/^www\./, '') } catch { return url }
}

const SITE_LABEL: Record<LinkCheck['site_type'], string> = {
  official: 'Official brand site', retailer: 'Retailer', review: 'Review / price site', other: 'Other website',
}

const STATUS: Record<LinkCheck['status'], { icon: typeof CheckCircle2; text: string; cls: string }> = {
  verified: { icon: CheckCircle2, text: 'Link checked: page loads and mentions this product', cls: 'text-stamp' },
  reachable: { icon: AlertTriangle, text: 'Page loads, but the product name was not found on it', cls: 'text-warning' },
  blocked: { icon: HelpCircle, text: 'Site blocks automatic checks; open it to verify yourself', cls: 'text-muted' },
  broken: { icon: XCircle, text: 'Link is not working', cls: 'text-danger' },
  unsafe: { icon: XCircle, text: 'Unsafe link removed', cls: 'text-danger' },
}

/** One article often lists several products, so a check belongs to a URL *and* the product it was checked for. */
export const checkKey = (p: Pick<WebProduct, 'url' | 'name'>) => `${p.url}|${p.name}`

/** Opens each product's source link on the server and reports what it found. */
export function useLinkChecks(results: WebProduct[], enabled: boolean) {
  const [checks, setChecks] = useState<Record<string, LinkCheck>>({})
  const [checking, setChecking] = useState(false)
  useEffect(() => {
    const withUrl = results.filter(p => p.url)
    const links = withUrl.map(p => ({ url: p.url, name: p.name, brand: p.brand }))
    if (!enabled || links.length === 0) return
    let cancelled = false
    setChecking(true)
    verifyLinks(links)
      .then(rs => { if (!cancelled) setChecks(Object.fromEntries(rs.map((r, i) => [checkKey(withUrl[i]), r]))) })
      .catch(() => {})
      .finally(() => { if (!cancelled) setChecking(false) })
    return () => { cancelled = true }
  }, [enabled, results])
  return { checks, checking }
}

/** Where the product was found: the source page, its type, and what the link check saw. */
export function SourceLink({ url, check, checking, detailed = false }: { url: string; check?: LinkCheck; checking?: boolean; detailed?: boolean }) {
  if (check?.status === 'unsafe') return <p className="text-[12px] text-danger">Unsafe source link removed.</p>
  const st = check ? STATUS[check.status] : null
  return (
    <div className="relative z-10 space-y-1.5">
      <a href={url} target="_blank" rel="noopener noreferrer nofollow" title={url}
        className={`inline-flex max-w-full items-center gap-1.5 text-[13px] font-medium ${check?.status === 'broken' ? 'text-faint line-through' : 'text-accent-ink hover:text-ink'}`}>
        <span className="shrink-0 text-muted font-normal">Found on</span>
        <span className="truncate underline decoration-line underline-offset-2">{detailed ? url : host(url)}</span>
        <ExternalLink className="size-3.5 shrink-0" aria-hidden />
      </a>
      <div className="flex flex-wrap items-center gap-1.5 text-[11px]">
        {check && <span className="rounded border border-line bg-app px-1.5 py-0.5 text-muted">{SITE_LABEL[check.site_type]}</span>}
        {check && !check.https && <span className="rounded border border-gold/50 bg-gold/10 px-1.5 py-0.5 text-warning">Not HTTPS</span>}
        {checking && !check && <span className="inline-flex items-center gap-1 text-faint"><Loader2 className="size-3 animate-spin" aria-hidden />Checking link…</span>}
      </div>
      {st && check && (
        <p className={`flex items-start gap-1 text-[11.5px] ${st.cls}`}>
          <st.icon className="mt-px size-3.5 shrink-0" aria-hidden />
          <span>{st.text}{check.http_status && check.status !== 'verified' ? ` (HTTP ${check.http_status})` : ''}
            {detailed && check.title && check.status !== 'broken' && <span className="block text-faint">Page title: “{check.title}”</span>}
          </span>
        </p>
      )}
    </div>
  )
}

/** Remembered so the product page survives a reload (web results have no catalog id to fetch by). */
export const WEB_PRODUCT_KEY = 'recoza:web-product'

/**
 * Products found by web search. Kept visually separate from catalog cards: not graph-verified or personalised.
 * Each card opens a product page; store links and the source page are on the card too.
 */
export function WebResults({ results, sources, verify = false }: { results: WebProduct[]; sources?: WebSource[]; verify?: boolean }) {
  const { checks, checking } = useLinkChecks(results, verify)

  return (
    <div className="pt-2 text-left">
      <div className="mb-3 flex flex-wrap items-center gap-x-2 gap-y-1">
        <span className="eyebrow flex items-center gap-1.5 text-stamp"><Globe className="size-3.5" aria-hidden /> From the web · {results.length}</span>
        <span className="text-[12px] text-faint">Not in the Recoza catalog, so not graph-verified. Prices change; check the store.</span>
      </div>
      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
        {results.map((p, i) => {
          const check = p.url ? checks[checkKey(p)] : undefined
          return (
            <article key={`${p.name}-${i}`} className="brut brut-hover group relative flex flex-col rounded-2xl bg-surface p-4 transition-[transform,box-shadow]">
              <div className="flex items-start justify-between gap-3">
                <div className="min-w-0">
                  <h4 className="text-[15px] font-semibold leading-snug">
                    {/* Stretched link: the whole card opens the product page; the links inside stay clickable. */}
                    <Link
                      to="/app/web-product" state={{ product: p, check }}
                      onClick={() => sessionStorage.setItem(WEB_PRODUCT_KEY, JSON.stringify({ product: p, check }))}
                      className="after:absolute after:inset-0 after:rounded-2xl hover:text-accent-ink"
                    >
                      {p.name}
                    </Link>
                  </h4>
                  {p.brand && <p className="mt-0.5 text-[12px] text-faint">{p.brand}</p>}
                </div>
                <span className={`shrink-0 ${p.price ? 'display text-[22px] leading-none text-accent-ink' : 'text-xs italic text-faint'}`}>
                  {p.price || 'Price not found'}
                </span>
              </div>
              {p.highlights.length > 0 && (
                <ul className="mt-3 list-disc space-y-1 pl-4 text-[13px] text-muted">
                  {p.highlights.slice(0, 4).map((h, j) => <li key={j}>{h}</li>)}
                </ul>
              )}
              {p.why && <p className="mt-2.5 line-clamp-2 text-[13px] leading-relaxed text-muted">{p.why}</p>}

              <div className="mt-auto space-y-3 border-t-[1.5px] border-line pt-3 mt-4">
                <WhereToBuy name={p.name} compact />
                {p.url && <SourceLink url={p.url} check={check} checking={verify && checking} />}
                <span className="label-cond flex items-center gap-0.5 text-[14px] text-accent-ink" aria-hidden>
                  Full details <ChevronRight className="size-4 transition-transform group-hover:translate-x-0.5" />
                </span>
              </div>
            </article>
          )
        })}
      </div>
      {sources && sources.length > 0 && (
        <details className="mt-3 text-[12px] text-faint">
          <summary className="cursor-pointer hover:text-ink">Pages searched ({sources.length})</summary>
          <ul className="mt-1.5 space-y-1">
            {sources.map(s => (
              <li key={s.url} className="truncate">
                <a href={s.url} target="_blank" rel="noopener noreferrer nofollow" className="hover:text-ink hover:underline" title={s.url}>
                  {s.title} <span className="text-faint">({host(s.url)})</span>
                </a>
              </li>
            ))}
          </ul>
        </details>
      )}
    </div>
  )
}
