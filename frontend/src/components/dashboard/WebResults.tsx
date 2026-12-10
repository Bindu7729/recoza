import { useEffect, useState } from 'react'
import { AlertTriangle, CheckCircle2, ExternalLink, Globe, HelpCircle, Loader2, XCircle } from 'lucide-react'
import { verifyLinks, type LinkCheck } from '../../api'
import type { WebProduct, WebSource } from '../../types'

const host = (url: string) => {
  try { return new URL(url).hostname.replace(/^www\./, '') } catch { return url }
}
const shortUrl = (url: string) => {
  try { const u = new URL(url); return (u.hostname.replace(/^www\./, '') + u.pathname).replace(/\/$/, '') } catch { return url }
}

const SITE_LABEL: Record<LinkCheck['site_type'], string> = {
  official: 'Official brand site', retailer: 'Retailer', review: 'Review / price site', other: 'Other website',
}

const STATUS: Record<LinkCheck['status'], { icon: typeof CheckCircle2; text: string; cls: string }> = {
  verified: { icon: CheckCircle2, text: 'Link checked: page loads and mentions this product', cls: 'text-brand-strong' },
  reachable: { icon: AlertTriangle, text: 'Page loads, but the product name was not found on it', cls: 'text-amber-700' },
  blocked: { icon: HelpCircle, text: 'Site blocks automatic checks; open it to verify yourself', cls: 'text-muted' },
  broken: { icon: XCircle, text: 'Link is not working', cls: 'text-rose-700' },
  unsafe: { icon: XCircle, text: 'Unsafe link removed', cls: 'text-rose-700' },
}

/**
 * Products found by web search. Kept visually separate from catalog cards: not graph-verified or personalised.
 * With `verify`, the server opens each link and reports what it found, so users can judge it before clicking.
 */
export function WebResults({ results, sources, verify = false }: { results: WebProduct[]; sources?: WebSource[]; verify?: boolean }) {
  const [checks, setChecks] = useState<Record<string, LinkCheck>>({})
  const [checking, setChecking] = useState(false)

  useEffect(() => {
    const links = results.filter(p => p.url).map(p => ({ url: p.url, name: p.name, brand: p.brand }))
    if (!verify || links.length === 0) return
    let cancelled = false
    setChecking(true)
    verifyLinks(links)
      .then(rs => { if (!cancelled) setChecks(Object.fromEntries(rs.map(r => [r.url, r]))) })
      .catch(() => {})
      .finally(() => { if (!cancelled) setChecking(false) })
    return () => { cancelled = true }
  }, [verify, results])

  return (
    <div className="pt-2 text-left">
      <div className="mb-2.5 flex flex-wrap items-center gap-x-2 gap-y-1">
        <span className="text-[11px] font-bold text-stamp uppercase tracking-wider flex items-center gap-1.5">
          <Globe className="w-3.5 h-3.5" aria-hidden /> From the web ({results.length})
        </span>
        <span className="text-[11px] text-faint">Not in the Recoza catalog, so not graph-verified or personalised. Prices change; check the source.</span>
      </div>
      <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
        {results.map((p, i) => {
          const check = p.url ? checks[p.url] : undefined
          const st = check ? STATUS[check.status] : null
          return (
            <article key={`${p.name}-${i}`} className="rounded-2xl border border-stamp-line bg-surface p-4 flex flex-col">
              <div className="flex items-start justify-between gap-3">
                <div className="min-w-0">
                  <h4 className="text-sm font-semibold text-ink leading-snug">{p.name}</h4>
                  {p.brand && <p className="text-[11px] text-faint mt-0.5">{p.brand}</p>}
                </div>
                <span className={`shrink-0 font-mono text-sm ${p.price ? 'font-bold text-ink' : 'text-xs italic text-faint'}`}>
                  {p.price || 'Price not found'}
                </span>
              </div>
              {p.highlights.length > 0 && (
                <ul className="mt-2.5 space-y-1 text-xs text-muted list-disc pl-4">
                  {p.highlights.map((h, j) => <li key={j}>{h}</li>)}
                </ul>
              )}
              {p.why && <p className="mt-2.5 text-xs text-muted leading-relaxed">{p.why}</p>}

              {p.url && check?.status !== 'unsafe' && (
                <div className="mt-auto pt-3 border-t border-line/70 mt-3 space-y-1.5">
                  {/* The full address, so users can see exactly where the link goes before opening it. */}
                  <a href={p.url} target="_blank" rel="noopener noreferrer nofollow" title={p.url}
                    className={`flex items-center gap-1 text-xs font-medium break-all ${check?.status === 'broken' ? 'text-faint line-through' : 'text-brand hover:text-brand-strong'}`}>
                    <span className="truncate">{shortUrl(p.url)}</span> <ExternalLink className="w-3 h-3 shrink-0" aria-hidden />
                  </a>
                  {verify && (
                    <div className="flex flex-wrap items-center gap-1.5 text-[11px]">
                      {check && <span className="rounded border border-line bg-app px-1.5 py-0.5 text-muted">{SITE_LABEL[check.site_type]}</span>}
                      {check && !check.https && <span className="rounded border border-amber-200 bg-amber-50 px-1.5 py-0.5 text-amber-700">Not HTTPS</span>}
                      {checking && !check && <span className="inline-flex items-center gap-1 text-faint"><Loader2 className="w-3 h-3 animate-spin" aria-hidden />Checking link…</span>}
                    </div>
                  )}
                  {st && check && (
                    <p className={`flex items-start gap-1 text-[11px] ${st.cls}`}>
                      <st.icon className="w-3.5 h-3.5 mt-px shrink-0" aria-hidden />
                      <span>{st.text}{check.http_status && check.status !== 'verified' ? ` (HTTP ${check.http_status})` : ''}
                        {check.title && check.status !== 'broken' && <span className="block text-faint">Page title: “{check.title}”</span>}
                      </span>
                    </p>
                  )}
                </div>
              )}
            </article>
          )
        })}
      </div>
      {sources && sources.length > 0 && (
        <details className="mt-2.5 text-[11px] text-faint">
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
