/** Side-by-side comparison of up to 3 picks from one chat (Stitch layout): cards on top, a spec matrix below,
 *  with the winning value in each comparable row marked. Built only from catalog data on the items. */
import type { ReactNode } from 'react'
import { Bookmark, Star, X } from 'lucide-react'
import type { Item } from '../../types'
import { ProductImage } from '../../landing/kit'
import { ProductPlaceholder } from '../ProductPlaceholder'
import { specList } from './ProductCard'
import { priceText, ratingText } from '../itemFormat'

// Curated items carry specs as one ' | '-separated string; sort each part into a row by what it mentions.
const SPEC_ROWS: [string, RegExp][] = [
  ['Processor', /core|ryzen|intel|snapdragon|\bcpu\b|apple m\d/i],
  ['Memory', /\bram\b|lpddr|ddr\d|unified/i],
  ['Storage', /\bssd\b|\d\s?tb\b|storage/i],
  ['Display', /"|oled|ips|retina|amoled|\bhz\b|nits|display/i],
  ['Weight', /\d\s?(kg|grams?)\b/i],
  ['Battery', /battery|\d\s?-?hrs?\b|mah/i],
]

function sortSpecs(item: Item): Record<string, string> {
  const out: Record<string, string[]> = {}
  for (const part of specList(item)) {
    const row = SPEC_ROWS.find(([, re]) => re.test(part))?.[0] ?? 'Extras'
    ;(out[row] ||= []).push(part)
  }
  return Object.fromEntries(Object.entries(out).map(([k, v]) => [k, v.join(' · ')]))
}

const kg = (s?: string) => {
  const m = s?.match(/([\d.]+)\s?(kg|grams?)\b/i)
  return m ? Number(m[1]) / (m[2].toLowerCase() === 'kg' ? 1 : 1000) : null
}

/** Index of the best value, or -1 when fewer than two items have one or they are all equal. */
function bestIndex(values: (number | null)[], better: 'low' | 'high') {
  const known = values.map((v, i) => [v, i] as const).filter(([v]) => v != null) as [number, number][]
  if (known.length < 2 || known.every(([v]) => v === known[0][0])) return -1
  return known.reduce((a, b) => (better === 'low' ? (b[0] < a[0] ? b : a) : (b[0] > a[0] ? b : a)))[1]
}

type Row = { label: string; cells: ReactNode[]; best?: number; bestLabel?: string; quiet?: boolean }

export function CompareView({ items, savedIds, onSave, onOpen, onRemove }: {
  items: Item[]; savedIds: Set<string>
  onSave: (item: Item) => void; onOpen: (item: Item) => void; onRemove: (item: Item) => void
}) {
  const specs = items.map(sortSpecs)
  const specRows = [...SPEC_ROWS.map(([k]) => k), 'Extras'].filter(k => specs.some(s => s[k]))
  const dash = <span className="text-faint">Not listed</span>

  const rows: Row[] = [
    { label: 'Price', cells: items.map(it => priceText(it) ?? dash),
      // Compared in one currency: a $20 toy is not "cheaper" than a ₹1,500 one just because 20 < 1500.
      best: bestIndex(items.map(it => it.price_usd ?? null), 'low'), bestLabel: 'Lowest price' },
    { label: 'Rating', cells: items.map(it => it.average_rating
        ? <span className="inline-flex items-center gap-1"><Star className="size-3.5 fill-gold text-gold" aria-hidden />{ratingText(it)}</span> : dash),
      // Movies are scored out of 10, toys out of 5: compare on the common 5-point scale.
      best: bestIndex(items.map(it => it.rating_5 ?? it.average_rating), 'high'), bestLabel: 'Highest rated' },
    { label: 'Reviews', cells: items.map(it => it.rating_number ? it.rating_number.toLocaleString() : dash),
      best: bestIndex(items.map(it => it.rating_number), 'high'), bestLabel: 'Most reviewed' },
    ...specRows.map(k => k === 'Weight'
      ? { label: k, cells: specs.map(s => s[k] ?? dash), best: bestIndex(specs.map(s => kg(s[k])), 'low'), bestLabel: 'Lightest' }
      : { label: k, cells: specs.map(s => s[k] ?? dash) }),
    { label: 'Store', cells: items.map(it => it.store ?? dash) },
    { label: 'Category', cells: items.map(it => it.category || dash) },
    { label: 'Why it was chosen', quiet: true, cells: items.map(it => it.explanation?.primary_reason ?? dash) },
  ]

  return (
    <div className="space-y-8">
      <ul className={`grid grid-cols-1 gap-4 ${items.length === 3 ? 'md:grid-cols-3' : 'sm:grid-cols-2'}`}>
        {items.map((it, i) => {
          const saved = savedIds.has(it.item_id)
          return (
            <li key={it.item_id} className="card-ink flex flex-col rounded-xl bg-surface p-5">
              <div className="mb-3 flex items-center justify-between gap-2">
                <span className={`rounded border border-ink px-2.5 py-1 font-mono text-[11px] uppercase tracking-[0.08em] ${i === 0 ? 'bg-accent text-paper' : 'bg-surface-muted'}`}>
                  Pick {i + 1}
                </span>
                <button type="button" onClick={() => onRemove(it)} aria-label={`Remove ${it.title} from the comparison`}
                  className="grid size-8 cursor-pointer place-items-center rounded-lg text-faint hover:bg-surface-muted hover:text-ink">
                  <X className="size-4" aria-hidden />
                </button>
              </div>
              <button type="button" onClick={() => onOpen(it)} aria-label={`Open ${it.title}`}
                className="mb-4 flex h-36 cursor-pointer items-center justify-center overflow-hidden rounded-lg border border-line bg-card-2">
                <ProductImage src={it.image_url} alt="" className="h-full w-full object-contain p-3" fallback={<ProductPlaceholder item={it} compact />} />
              </button>
              <h3 className="line-clamp-2 text-[16px] font-semibold leading-snug">{it.title}</h3>
              <p className="mt-0.5 truncate text-[12.5px] text-muted">{[it.store, it.category].filter(Boolean).join(' · ')}</p>
              <p className="display mb-4 mt-3 text-[28px] leading-none">{priceText(it) ?? <span className="font-sans text-[13px] italic text-faint">Price not listed</span>}</p>
              <div className="mt-auto border-t border-line pt-4">
                <button type="button" onClick={() => onSave(it)} aria-pressed={saved}
                  className={`btn-ink flex h-10 w-full cursor-pointer items-center justify-center gap-2 rounded-lg text-[14px] font-semibold ${saved ? 'bg-ink text-paper' : 'bg-surface'}`}>
                  <Bookmark className={`size-4 ${saved ? 'fill-current' : 'text-accent'}`} aria-hidden /> {saved ? 'Saved to list' : 'Save to list'}
                </button>
              </div>
            </li>
          )
        })}
      </ul>

      <section aria-labelledby="matrix-h">
        <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
          <p className="flex items-center gap-2">
            <span id="matrix-h" className="eyebrow">Specification matrix</span>
            <span className="text-[12.5px] text-muted">· Best values marked</span>
          </p>
          <span className="font-mono text-[11px] uppercase tracking-[0.08em] text-faint">{items.length} picks · {rows.length} criteria</span>
        </div>
        <div className="card-ink overflow-hidden rounded-xl bg-surface">
          <div className="overflow-x-auto">
            <table className="w-full min-w-[640px] border-collapse text-left text-[14px]">
              <thead>
                <tr className="border-b-2 border-ink bg-app">
                  <th scope="col" className="w-[160px] border-r border-line px-4 py-3.5 font-mono text-[11px] font-normal uppercase tracking-[0.08em] text-faint">Criterion</th>
                  {items.map((it, i) => (
                    <th key={it.item_id} scope="col" className={`px-4 py-3.5 font-semibold ${i < items.length - 1 ? 'border-r border-line' : ''}`}>
                      <span className="line-clamp-2">{it.title}</span>
                    </th>
                  ))}
                </tr>
              </thead>
              <tbody className="divide-y divide-line">
                {rows.map(r => (
                  <tr key={r.label} className="transition-colors hover:bg-app/60">
                    <th scope="row" className="border-r border-line bg-app/50 px-4 py-3.5 align-top font-semibold">{r.label}</th>
                    {r.cells.map((c, i) => (
                      <td key={i} className={`px-4 py-3.5 align-top ${r.quiet ? 'text-[13px] leading-relaxed text-muted' : ''} ${i < items.length - 1 ? 'border-r border-line' : ''}`}>
                        <div className="flex flex-col gap-1">
                          <span className={r.best === i ? 'font-semibold' : ''}>{c}</span>
                          {r.best === i && (
                            <span className="w-fit rounded border border-accent-ink bg-brand-soft px-2 py-0.5 font-mono text-[11px] uppercase tracking-[0.06em] text-accent-ink">{r.bestLabel}</span>
                          )}
                        </div>
                      </td>
                    ))}
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      </section>
    </div>
  )
}
