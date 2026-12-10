import { useEffect, useRef, useState } from 'react'
import { Bookmark, Layers, Search, Star, X } from 'lucide-react'
import { motion } from 'motion/react'
import type { Item } from '../types'
import { fetchCatalog, fetchCategories } from '../api'
import { PageHeader } from '../app/PageHeader'
import { ProductImage } from '../landing/kit'
import { ProductPlaceholder } from './ProductPlaceholder'
import { EmptyState } from './EmptyState'
import { buttonClass } from '../landing/motion'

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

const priceOf = (it: Item) => (it.price != null ? it.price_formatted || `$${it.price.toFixed(2)}` : null)

/** /app/discover: browse the whole catalog by product type, with search and sorting. */
export function CatalogExplorer({ onOpenItemDetail, savedIds, onToggleSave }: CatalogExplorerProps) {
  const [types, setTypes] = useState<string[]>([])
  const [type, setType] = useState('all')
  const [sort, setSort] = useState<Sort>('relevance')
  const [input, setInput] = useState('')
  const [search, setSearch] = useState('')
  const [items, setItems] = useState<Item[] | null>(null)
  const [total, setTotal] = useState(0)
  const [loadingMore, setLoadingMore] = useState(false)
  const request = useRef(0) // drops responses for filters the user has already changed

  useEffect(() => { fetchCategories().then(setTypes).catch(() => {}) }, [])
  // Search as you type, after a short pause.
  useEffect(() => { const t = setTimeout(() => setSearch(input.trim()), 250); return () => clearTimeout(t) }, [input])

  useEffect(() => {
    const id = ++request.current
    setItems(null)
    fetchCatalog({ q: search, category: type, sort, limit: PAGE, offset: 0 })
      .then(r => { if (id === request.current) { setItems(r.items); setTotal(r.total) } })
      .catch(() => { if (id === request.current) { setItems([]); setTotal(0) } })
  }, [search, type, sort])

  const more = async () => {
    if (!items) return
    setLoadingMore(true)
    const id = request.current
    try {
      const r = await fetchCatalog({ q: search, category: type, sort, limit: PAGE, offset: items.length })
      if (id === request.current) setItems(list => [...(list || []), ...r.items])
    } catch { /* keep what is shown; the button stays for a retry */ } finally { setLoadingMore(false) }
  }

  const chip = (value: string, label: string) => (
    <button key={value} type="button" onClick={() => setType(value)} aria-pressed={type === value}
      className={`shrink-0 whitespace-nowrap rounded-full border-[1.5px] px-3.5 py-1.5 text-[13px] font-medium transition-colors cursor-pointer ${
        type === value ? 'border-ink bg-ink text-paper' : 'border-line bg-surface text-muted hover:border-ink hover:text-ink'}`}>
      {label}
    </button>
  )

  return (
    <div className="mx-auto max-w-6xl px-4 pb-12 pt-6 md:px-8 md:pt-10">
      <PageHeader eyebrow="The catalog" title="Discover">
        Browse every product by type. Open one to see its details and what people buy with it.
      </PageHeader>

      <div className="mb-4 flex flex-col gap-3 sm:flex-row">
        <label className="relative flex-1">
          <span className="sr-only">Search the catalog</span>
          <Search className="pointer-events-none absolute left-3.5 top-1/2 size-4 -translate-y-1/2 text-faint" aria-hidden />
          <input value={input} onChange={e => setInput(e.target.value)} placeholder="Search by name or brand"
            className="w-full rounded-xl border-2 border-ink bg-surface py-2.5 pl-10 pr-9 text-[15px] outline-none placeholder:text-faint focus:border-accent" />
          {input && (
            <button type="button" onClick={() => setInput('')} aria-label="Clear search"
              className="absolute right-2 top-1/2 grid size-7 -translate-y-1/2 place-items-center rounded-md text-faint hover:text-ink cursor-pointer">
              <X className="size-4" />
            </button>
          )}
        </label>
        <label className="flex items-center gap-2 text-[14px] text-muted">
          <span className="shrink-0">Sort</span>
          <select value={sort} onChange={e => setSort(e.target.value as Sort)}
            className="rounded-xl border-[1.5px] border-line bg-surface px-3 py-2.5 text-[14px] text-ink outline-none hover:border-ink/40 focus:border-ink cursor-pointer">
            {SORTS.map(s => <option key={s.value} value={s.value}>{s.label}</option>)}
          </select>
        </label>
      </div>

      <div className="no-scrollbar -mx-4 mb-6 flex gap-2 overflow-x-auto px-4 pb-1 md:mx-0 md:flex-wrap md:px-0" role="group" aria-label="Product type">
        {chip('all', 'Everything')}
        {types.map(t => chip(t, t))}
      </div>

      {items === null ? (
        <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3" aria-busy="true">
          {[0, 1, 2, 3, 4, 5].map(i => <div key={i} className="h-80 rounded-2xl bg-surface-muted animate-pulse" />)}
        </div>
      ) : items.length === 0 ? (
        <EmptyState icon={Search} title="Nothing matches that" action="Clear filters" onAction={() => { setInput(''); setType('all') }}>
          Try a different word, or browse everything.
        </EmptyState>
      ) : (
        <>
          <p className="mb-3 text-[13px] text-faint">Showing {items.length.toLocaleString()} of {total.toLocaleString()}</p>
          <ul className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
            {items.map((item, i) => {
              const saved = savedIds?.has(item.item_id)
              const price = priceOf(item)
              return (
                <motion.li key={item.item_id} initial={{ opacity: 0, y: 12 }} animate={{ opacity: 1, y: 0 }} transition={{ delay: Math.min(i % PAGE, 8) * 0.03, duration: 0.25 }}
                  className="brut brut-hover group relative flex flex-col overflow-hidden rounded-2xl bg-surface transition-[transform,box-shadow]">
                  <div className="relative flex h-48 shrink-0 items-center justify-center overflow-hidden border-b-[2.4px] border-ink bg-card-2">
                    <ProductImage src={item.image_url} alt="" className="h-full w-full object-contain p-4 transition-transform duration-300 group-hover:scale-105"
                      fallback={<ProductPlaceholder item={item} />} />
                    {onToggleSave && (
                      <button type="button" onClick={() => onToggleSave(item)} aria-pressed={saved}
                        aria-label={saved ? `Remove ${item.title} from saved` : `Save ${item.title}`} title={saved ? 'Remove from saved' : 'Save'}
                        className={`absolute right-2.5 top-2.5 z-10 grid size-8 place-items-center rounded-lg border-[1.5px] border-ink transition-colors cursor-pointer ${
                          saved ? 'bg-ink text-paper' : 'bg-surface text-ink hover:bg-ink hover:text-paper'}`}>
                        <Bookmark className={`size-4 ${saved ? 'fill-current' : ''}`} />
                      </button>
                    )}
                  </div>
                  <div className="flex flex-1 flex-col p-4">
                    <span className="eyebrow truncate">{item.category}</span>
                    <h3 className="mt-1.5 line-clamp-2 text-[15px] font-semibold leading-snug">
                      {/* Stretched link: the whole card opens the product */}
                      <button type="button" onClick={() => onOpenItemDetail(item)} className="text-left after:absolute after:inset-0 hover:text-accent-ink cursor-pointer">{item.title}</button>
                    </h3>
                    <div className="mt-auto flex items-end justify-between gap-3 pt-4">
                      {price ? <p className="display text-[24px] leading-none text-accent-ink">{price}</p> : <p className="text-[13px] italic text-faint">No price listed</p>}
                      <p className="flex min-w-0 items-center gap-1 text-[12px] text-muted">
                        {item.rating_number
                          ? <><Star className="size-3.5 shrink-0 fill-gold text-gold" aria-hidden />{item.average_rating} <span className="text-faint">({item.rating_number.toLocaleString()})</span></>
                          : 'No ratings'}
                      </p>
                    </div>
                  </div>
                </motion.li>
              )
            })}
          </ul>
          {items.length < total && (
            <div className="mt-8 text-center">
              <button onClick={more} disabled={loadingMore} className={buttonClass('secondary')}>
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
