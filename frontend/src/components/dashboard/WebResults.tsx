import { ExternalLink, Globe } from 'lucide-react'
import type { WebProduct, WebSource } from '../../types'

const host = (url: string) => {
  try { return new URL(url).hostname.replace(/^www\./, '') } catch { return url }
}

/** Products found by web search. Kept visually separate from catalog cards: not graph-verified or personalised. */
export function WebResults({ results, sources }: { results: WebProduct[]; sources?: WebSource[] }) {
  return (
    <div className="pt-2 text-left">
      <div className="mb-2.5 flex flex-wrap items-center gap-x-2 gap-y-1">
        <span className="text-[11px] font-bold text-stamp uppercase tracking-wider flex items-center gap-1.5">
          <Globe className="w-3.5 h-3.5" aria-hidden /> From the web ({results.length})
        </span>
        <span className="text-[11px] text-faint">Not in the Recoza catalog, so not graph-verified or personalised. Prices change; check the source.</span>
      </div>
      <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
        {results.map((p, i) => (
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
            {p.url && (
              <a href={p.url} target="_blank" rel="noopener noreferrer nofollow"
                className="mt-auto pt-3 inline-flex items-center gap-1 text-xs font-medium text-brand hover:text-brand-strong">
                View on {host(p.url)} <ExternalLink className="w-3 h-3" aria-hidden />
              </a>
            )}
          </article>
        ))}
      </div>
      {sources && sources.length > 0 && (
        <p className="mt-2.5 text-[11px] text-faint">
          Searched:{' '}
          {sources.slice(0, 5).map((s, i) => (
            <span key={s.url}>
              {i > 0 && ' · '}
              <a href={s.url} target="_blank" rel="noopener noreferrer nofollow" className="hover:text-ink underline-offset-2 hover:underline" title={s.title}>{host(s.url)}</a>
            </span>
          ))}
        </p>
      )}
    </div>
  )
}
