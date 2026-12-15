import { useEffect, useRef, useState } from 'react'
import { Bookmark, Layers, Search, Star, TriangleAlert, X } from 'lucide-react'
import { motion } from 'motion/react'
import type { Item } from '../types'
import { fetchCatalog, fetchCategories, fetchCommunities, type CommunityOption } from '../api'
import { priceText, ratingText } from './itemFormat'
import { PageHeader } from '../app/PageHeader'
import { ProductImage } from '../landing/kit'
import { ProductPlaceholder } from './ProductPlaceholder'
import { EmptyState } from './EmptyState'

type Sort = 'relevance' | 'rating' | 'reviews' | 'price_low' | 'price_high'
const SORTS: { value: Sort; label: string }[] = [
  { value: 'relevance', label: 'Most popular' },
  { value: 'rating', label: 'Top rated' },
  { value: 'reviews', label: 'Most reviewed' },
  { value: 'price_low', label: 'Price: low to high' },
  { value: 'price_high', label: 'Price: high to low' },
]
const PAGE = 18

interface CatalogExplorerProps {
  onOpenItemDetail: (item: Item) => void
  savedIds?: Set<string>
  onToggleSave?: (item: Item) => void
}

const priceOf = priceText

/** Minimum rating, always on the 5-point scale; movies (scored out of 10) are compared after halving. */
const RATINGS = [
  { value: 0, label: 'Any rating' },
  { value: 3, label: '3 and up' },
  { value: 4, label: '4 and up' },
  { value: 4.5, label: '4.5 and up' },
]

/** /app/discover: browse the whole catalog by product type, with search and sorting. */
export function CatalogExplorer({ onOpenItemDetail, savedIds, onToggleSave }: CatalogExplorerProps) {
  const [types, setTypes] = useState<string[]>([])
  const [type, setType] = useState('all')
  const [sort, setSort] = useState<Sort>('relevance')
  const [input, setInput] = useState('')
  const [search, setSearch] = useState('')
  const [items, setItems] = useState<Item[] | null>(null)
  const [total, setTotal] = useState(0)
  const [failed, setFailed] = useState(false) // the catalog request itself failed: not the same as "no matches"
  const [attempt, setAttempt] = useState(0)
  const [groups, setGroups] = useState<CommunityOption[]>([])
  const [group, setGroup] = useState<number | ''>('')
  const [minRating, setMinRating] = useState(0)
  const [loadingMore, setLoadingMore] = useState(false)
  const request = useRef(0) // drops responses for filters the user has already changed

  useEffect(() => { fetchCategories().then(setTypes).catch(() => {}) }, [])
  useEffect(() => { fetchCommunities().then(setGroups).catch(() => {}) }, [])
  // Search as you type, after a short pause.
  useEffect(() => { const t = setTimeout(() => setSearch(input.trim()), 250); return () => clearTimeout(t) }, [input])

  useEffect(() => {
    const id = ++request.current
    setItems(null); setFailed(false)
    fetchCatalog({ q: search, category: type, community_id: group === '' ? undefined : group, min_rating: minRating || undefined, sort, limit: PAGE, offset: 0 })
      .then(r => { if (id === request.current) { setItems(r.items); setTotal(r.total) } })
      .catch(() => { if (id === request.current) { setItems([]); setTotal(0); setFailed(true) } })
  }, [search, type, sort, group, minRating, attempt])

  const more = async () => {
    if (!items) return
    setLoadingMore(true)
    const id = request.current
    try {
      const r = await fetchCatalog({ q: search, category: type, community_id: group === '' ? undefined : group, min_rating: minRating || undefined, sort, limit: PAGE, offset: items.length })
      if (id === request.current) setItems(list => [...(list || []), ...r.items])
    } catch { /* keep what is shown; the button stays for a retry */ } finally { setLoadingMore(false) }
  }

  const chip = (value: string, label: string) => (
    <button key={value} type="button" onClick={() => setType(value)} aria-pressed={type === value}
      className={`shrink-0 cursor-pointer whitespace-nowrap rounded-lg border px-3 py-1.5 text-[13px] font-medium transition-colors ${
        type === value ? 'border-ink bg-ink text-paper' : 'border-line bg-app text-muted hover:border-ink hover:text-ink'}`}>
      {label}
    </button>
  )

  return (
    <div className="mx-auto max-w-[1080px] space-y-6 px-4 pb-12 pt-6 sm:px-8 md:pt-10">
      <div className="border-b border-line [&>header]:mb-5">
        <PageHeader eyebrow="The catalog" title="Discover"
          actions={total > 0 && (
            <span className="inline-flex items-center gap-2 rounded-full border-[1.5px] border-line bg-surface px-3 py-1.5 font-mono text-[11px] uppercase tracking-[0.08em] text-muted">
              <Layers className="size-3.5" aria-hidden />{total.toLocaleString()} {search || type !== 'all' || group !== '' || minRating ? 'matches' : 'products'}
            </span>
          )}>
          Browse every product by type. Open one to see its details and what people buy with it.
        </PageHeader>
      </div>

      <section aria-label="Search and filters" className="space-y-4 rounded-xl border-[1.5px] border-ink bg-surface p-4 sm:p-5">
        <div className="flex flex-col gap-3 sm:flex-row sm:items-center">
          <label className="relative flex-1">
            <span className="sr-only">Search the catalog</span>
            <Search className="pointer-events-none absolute left-3 top-1/2 size-4 -translate-y-1/2 text-faint" aria-hidden />
            <input value={input} onChange={e => setInput(e.target.value)} placeholder="Search by name or brand"
              className="w-full rounded-lg border-[1.5px] border-line bg-app py-2.5 pl-9 pr-9 text-[14px] outline-none placeholder:text-faint focus:border-ink" />
            {input && (
              <button type="button" onClick={() => setInput('')} aria-label="Clear search"
                className="absolute right-1.5 top-1/2 grid size-7 -translate-y-1/2 cursor-pointer place-items-center rounded-md text-faint hover:text-ink">
                <X className="size-4" />
              </button>
            )}
          </label>
          <label className="flex items-center gap-2">
            <span className="shrink-0 font-mono text-[11px] uppercase tracking-[0.08em] text-faint">Rating</span>
            <select value={minRating} onChange={e => setMinRating(Number(e.target.value))} aria-label="Minimum rating (5-point scale; movies are scaled from 10)"
              className="cursor-pointer rounded-lg border-[1.5px] border-line bg-app px-3 py-2.5 text-[14px] text-ink outline-none hover:border-ink/40 focus:border-ink">
              {RATINGS.map(r => <option key={r.value} value={r.value}>{r.label}</option>)}
            </select>
          </label>
          <label className="flex items-center gap-2">
            <span className="shrink-0 font-mono text-[11px] uppercase tracking-[0.08em] text-faint">Sort</span>
            <select value={sort} onChange={e => setSort(e.target.value as Sort)}
              className="cursor-pointer rounded-lg border-[1.5px] border-line bg-app px-3 py-2.5 text-[14px] text-ink outline-none hover:border-ink/40 focus:border-ink">
              {SORTS.map(s => <option key={s.value} value={s.value}>{s.label}</option>)}
            </select>
          </label>
        </div>
        {groups.length > 0 && (
          <div className="flex items-start gap-3 border-t border-line pt-4">
            <span className="mt-2 hidden shrink-0 font-mono text-[11px] uppercase tracking-[0.08em] text-faint sm:block">Bought with:</span>
            <div className="flex flex-1 flex-wrap gap-1.5" role="group" aria-label="Bought-together group">
              <button type="button" onClick={() => setGroup('')} aria-pressed={group === ''}
                className={`cursor-pointer rounded-lg border px-3 py-1.5 text-[13px] font-medium transition-colors ${
                  group === '' ? 'border-ink bg-ink text-paper' : 'border-line bg-app text-muted hover:border-ink hover:text-ink'}`}>
                Any group
              </button>
              {groups.map(g => (
                <button key={g.community_id} type="button" onClick={() => setGroup(g.community_id)} aria-pressed={group === g.community_id}
                  title={`${g.size.toLocaleString()} products that people buy together`} aria-label={`${g.label}, ${g.size.toLocaleString()} products`}
                  className={`max-w-full cursor-pointer truncate rounded-lg border px-3 py-1.5 text-[13px] font-medium transition-colors ${
                    group === g.community_id ? 'border-ink bg-ink text-paper' : 'border-line bg-app text-muted hover:border-ink hover:text-ink'}`}>
                  {g.label}
                </button>
              ))}
            </div>
          </div>
        )}
        <div className="flex items-start gap-3 border-t border-line pt-4">
          <span className="mt-2 hidden shrink-0 font-mono text-[11px] uppercase tracking-[0.08em] text-faint sm:block">Type:</span>
          <div className="no-scrollbar -mx-4 flex flex-1 gap-1.5 overflow-x-auto px-4 sm:mx-0 sm:flex-wrap sm:px-0" role="group" aria-label="Product type">
            {chip('all', 'Everything')}
            {types.map(t => chip(t, t))}
          </div>
        </div>
      </section>

      {items === null ? (
        <div className="grid grid-cols-1 gap-5 sm:grid-cols-2 lg:grid-cols-3" aria-busy="true">
          {[0, 1, 2, 3, 4, 5].map(i => <div key={i} className="h-80 animate-pulse rounded-xl border-[1.5px] border-line bg-surface-muted" />)}
        </div>
      ) : failed ? (
        <EmptyState icon={TriangleAlert} title="The catalog didn't load" action="Try again" onAction={() => setAttempt(a => a + 1)}>
          The server did not answer. Your filters are unchanged; try again in a moment.
        </EmptyState>
      ) : items.length === 0 ? (
        <EmptyState icon={Search} title="Nothing matches that" action="Clear filters" onAction={() => { setInput(''); setType('all'); setGroup(''); setMinRating(0) }}>
          Try a different word, or browse everything.
        </EmptyState>
      ) : (
        <>
          <p className="font-mono text-[11px] uppercase tracking-[0.08em] text-faint">Showing {items.length.toLocaleString()} of {total.toLocaleString()}</p>
          <ul className="grid grid-cols-1 gap-5 sm:grid-cols-2 lg:grid-cols-3">
            {items.map((item, i) => {
              const saved = savedIds?.has(item.item_id)
              const price = priceOf(item)
              return (
                <motion.li key={item.item_id} initial={{ opacity: 0, y: 12 }} animate={{ opacity: 1, y: 0 }} transition={{ delay: Math.min(i % PAGE, 8) * 0.03, duration: 0.25 }}
                  className="card-ink card-ink-hover group relative flex flex-col rounded-xl bg-surface">
                  <div className="relative flex h-44 shrink-0 items-center justify-center overflow-hidden rounded-t-[10px] border-b-2 border-ink bg-card-2">
                    <ProductImage src={item.image_url} alt="" className="h-full w-full object-contain p-3 transition-transform duration-300 group-hover:scale-105"
                      fallback={<ProductPlaceholder item={item} />} />
                    <span className="absolute left-3 top-3 max-w-[70%] truncate rounded border border-ink bg-surface px-2.5 py-1 font-mono text-[11px] uppercase tracking-[0.08em]">{item.category}</span>
                  </div>
                  <div className="flex flex-1 flex-col gap-3 p-4">
                    <div className="flex items-start justify-between gap-3">
                      <h3 className="min-w-0 text-[16px] font-semibold leading-snug">
                        {/* Stretched link: the whole card opens the product */}
                        <button type="button" onClick={() => onOpenItemDetail(item)} className="line-clamp-2 cursor-pointer text-left after:absolute after:inset-0 hover:text-accent-ink">{item.title}</button>
                      </h3>
                      {price && <span className="display shrink-0 text-[24px] leading-none text-accent-ink">{price}</span>}
                    </div>
                    <p className="-mt-1.5 flex items-center gap-2 text-[12.5px] text-muted">
                      {item.store && <span className="truncate">{item.store}</span>}
                      {item.rating_number ? (
                        <span className="ml-auto flex shrink-0 items-center gap-1">
                          <Star className="size-3.5 fill-gold text-gold" aria-hidden />
                          <span className="font-semibold text-ink">{ratingText(item)}</span>
                          <span className="text-faint">({item.rating_number.toLocaleString()})</span>
                        </span>
                      ) : <span className="ml-auto text-faint">No ratings</span>}
                    </p>
                    {!price && <p className="text-[12.5px] italic text-faint">Price not listed</p>}
                    {onToggleSave && (
                      <div className="mt-auto pt-1">
                        <button type="button" onClick={() => onToggleSave(item)} aria-pressed={saved}
                          aria-label={saved ? `Remove ${item.title} from saved` : `Save ${item.title}`}
                          className={`btn-ink relative z-10 flex h-10 w-full cursor-pointer items-center justify-center gap-1.5 rounded-lg text-[14px] font-semibold ${saved ? 'bg-ink text-paper' : 'bg-surface'}`}>
                          <Bookmark className={`size-4 ${saved ? 'fill-current' : ''}`} aria-hidden /> {saved ? 'Saved' : 'Save'}
                        </button>
                      </div>
                    )}
                  </div>
                </motion.li>
              )
            })}
          </ul>
          {items.length < total && (
            <div className="pt-2 text-center">
              <button onClick={more} disabled={loadingMore} className="btn-ink inline-flex h-11 cursor-pointer items-center rounded-lg bg-surface px-5 text-[14px] font-semibold">
                {loadingMore ? 'Loading…' : `Show more (${(total - items.length).toLocaleString()} left)`}
              </button>
            </div>
          )}
        </>
      )}
    </div>
  )
}
export default CatalogExplorer
