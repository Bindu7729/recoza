import { useEffect, useState } from 'react'
import { Link } from 'react-router'
import { Bookmark, Layers, Search, Star, ThumbsDown, ThumbsUp, X } from 'lucide-react'
import { motion } from 'motion/react'
import type { FeedbackRecord, Item, UserProfile } from '../../types'
import { fetchSavedItems, fetchUserFeedback, toggleSavedItem } from '../../api'
import { PageHeader } from '../../app/PageHeader'
import { ProductImage } from '../../landing/kit'
import { ProductPlaceholder } from '../ProductPlaceholder'
import { buttonClass } from '../../landing/motion'
import { primaryShopLink } from '../WhereToBuy'
import { EmptyState } from '../EmptyState'
import { toast, toastError } from '../../app/toast'

export type SavedTab = 'saved' | 'feedback'

interface SavedItemsViewProps {
  user: UserProfile
  tab: SavedTab
  onTabChange: (tab: SavedTab) => void
  onStartChat: () => void
  onOpenItemDetail: (item: Item) => void
  /** Saved count changed: refresh the sidebar badge. */
  onSavedChanged?: () => void
}

const REASONS: Record<string, string> = {
  outside_budget: 'Over budget', wrong_category: 'Not what I wanted', poor_recommendation: 'Poor match',
  already_own: 'Already own it', conversational_removal: 'Removed in chat', other: 'Other',
}
const when = (ts: number) => new Date(ts > 1e12 ? ts : ts * 1000).toLocaleDateString(undefined, { month: 'short', day: 'numeric' })
const priceOf = (it: Item) => (it.price != null ? it.price_formatted || `$${it.price.toFixed(2)}` : null)

/** /app/saved and /app/feedback: products you kept, and what you told Recoza about products. Past chats live in History. */
export function SavedItemsView({ user, tab, onTabChange, onStartChat, onOpenItemDetail, onSavedChanged }: SavedItemsViewProps) {
  const [saved, setSaved] = useState<Item[] | null>(null)
  const [feedback, setFeedback] = useState<FeedbackRecord[] | null>(null)
  const [query, setQuery] = useState('')

  useEffect(() => {
    fetchSavedItems(user.user_id).then(r => setSaved(r.items || [])).catch(() => setSaved([]))
    fetchUserFeedback(user.user_id).then(r => setFeedback(r.feedback_history || [])).catch(() => setFeedback([]))
  }, [user.user_id])

  const unsave = async (item: Item) => {
    setSaved(list => list && list.filter(i => i.item_id !== item.item_id))
    try {
      await toggleSavedItem(user.user_id, item.item_id)
      toast('Removed from saved', { action: { label: 'Undo', run: () => restore(item) } })
    } catch {
      setSaved(list => list && [item, ...list])
      toastError('Could not remove it. Try again.')
    }
    onSavedChanged?.()
  }
  const restore = async (item: Item) => {
    try {
      await toggleSavedItem(user.user_id, item.item_id)
      setSaved(list => list && [item, ...list])
      onSavedChanged?.()
    } catch { toastError('Could not restore it. Try again.') }
  }

  const q = query.trim().toLowerCase()
  const visible = (saved || []).filter(i => !q || `${i.title} ${i.category} ${i.store || ''}`.toLowerCase().includes(q))
  // Only reactions belong here; saving already has its own tab.
  const reactions = (feedback || []).filter(f => f.type === 'like' || f.type === 'dislike' || f.type === 'irrelevant')
  const liked = reactions.filter(f => f.type === 'like').length

  const tabs: { id: SavedTab; label: string; count: number | null }[] = [
    { id: 'saved', label: 'Saved', count: saved ? saved.length : null },
    { id: 'feedback', label: 'Your feedback', count: feedback ? reactions.length : null },
  ]

  return (
    <div className="mx-auto max-w-6xl px-4 pb-12 pt-6 md:px-8 md:pt-10">
      <PageHeader eyebrow="Your picks" title={tab === 'saved' ? 'Saved' : 'Your feedback'}>
        {tab === 'saved'
          ? 'Products you bookmarked in chat or on a product page.'
          : 'Products you liked or passed on. Recoza uses this to tune what it shows you.'}
      </PageHeader>

      <div className="mb-6 flex flex-wrap items-center justify-between gap-3">
        <div role="tablist" aria-label="Saved sections" className="inline-flex rounded-xl border-2 border-ink bg-app p-1">
          {tabs.map(t => (
            <button key={t.id} role="tab" aria-selected={tab === t.id} onClick={() => onTabChange(t.id)}
              className={`label-cond flex items-center gap-2 rounded-lg px-4 py-1.5 text-[16px] transition-colors cursor-pointer ${
                tab === t.id ? 'bg-ink text-paper' : 'text-muted hover:text-ink'}`}>
              {t.label}
              {t.count !== null && <span className={`font-mono text-[11px] ${tab === t.id ? 'text-paper/70' : 'text-faint'}`}>{t.count}</span>}
            </button>
          ))}
        </div>
        {tab === 'saved' && (saved?.length ?? 0) > 0 && (
          <label className="relative w-full sm:w-72">
            <span className="sr-only">Search saved products</span>
            <Search className="pointer-events-none absolute left-3 top-1/2 size-4 -translate-y-1/2 text-faint" aria-hidden />
            <input value={query} onChange={e => setQuery(e.target.value)} placeholder="Search saved"
              className="w-full rounded-xl border-[1.5px] border-line bg-surface py-2 pl-9 pr-3 text-[14px] outline-none transition-colors placeholder:text-faint hover:border-ink/40 focus:border-ink" />
          </label>
        )}
      </div>

      {tab === 'saved' ? (
        saved === null ? <Skeleton /> : saved.length === 0 ? (
          <EmptyState icon={Bookmark} title="Nothing saved yet" action="Start a chat" onAction={onStartChat}>Tap the bookmark on any product in chat to keep it here.</EmptyState>
        ) : visible.length === 0 ? (
          <p className="py-12 text-center text-sm text-faint">No saved products match “{query}”.</p>
        ) : (
          <ul className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-3">
            {visible.map((item, i) => {
              const shop = primaryShopLink(item.title, item.item_id)
              return (
                <motion.li key={item.item_id} initial={{ opacity: 0, y: 12 }} animate={{ opacity: 1, y: 0 }} transition={{ delay: Math.min(i, 8) * 0.04, duration: 0.25 }}
                  className="brut brut-hover group relative flex flex-col overflow-hidden rounded-2xl bg-surface transition-[transform,box-shadow]">
                  <div className="relative flex h-44 shrink-0 items-center justify-center overflow-hidden border-b-[2.4px] border-ink bg-card-2">
                    <ProductImage src={item.image_url} alt="" className="h-full w-full object-contain p-3 transition-transform duration-300 group-hover:scale-105"
                      fallback={<ProductPlaceholder item={item} />} />
                    <button type="button" onClick={() => unsave(item)} aria-label={`Remove ${item.title} from saved`} title="Remove from saved"
                      className="absolute right-2.5 top-2.5 z-10 grid size-8 place-items-center rounded-lg border-[1.5px] border-ink bg-surface text-ink transition-colors hover:bg-danger hover:text-paper cursor-pointer">
                      <X className="size-4" />
                    </button>
                  </div>
                  <div className="flex flex-1 flex-col p-4">
                    <span className="eyebrow truncate">{item.category}</span>
                    <h3 className="mt-1.5 line-clamp-2 text-[15px] font-semibold leading-snug">
                      {/* Stretched link: the whole card opens the product */}
                      <button type="button" onClick={() => onOpenItemDetail(item)} className="text-left after:absolute after:inset-0 hover:text-accent-ink cursor-pointer">{item.title}</button>
                    </h3>
                    <div className="mt-auto flex items-end justify-between gap-2 pt-4">
                      <div>
                        {priceOf(item) ? <p className="display text-[24px] leading-none text-accent-ink">{priceOf(item)}</p> : <p className="text-[13px] italic text-faint">No price listed</p>}
                        {item.rating_number ? (
                          <p className="mt-1.5 flex items-center gap-1 text-[12px] text-muted">
                            <Star className="size-3.5 fill-gold text-gold" aria-hidden />{item.average_rating} · {item.rating_number.toLocaleString()} ratings
                          </p>
                        ) : null}
                      </div>
                      <a href={shop.url} target="_blank" rel="noopener noreferrer nofollow" className="relative z-10 shrink-0 text-[12.5px] font-medium text-accent-ink underline underline-offset-2 hover:text-ink">
                        {shop.exact ? 'Buy on Amazon' : `Search ${shop.label}`}
                      </a>
                    </div>
                  </div>
                </motion.li>
              )
            })}
          </ul>
        )
      ) : feedback === null ? <Skeleton /> : reactions.length === 0 ? (
        <EmptyState icon={ThumbsUp} title="No feedback yet" children="Use the thumbs on any product to tell Recoza what you like. It shows you more of what you like and less of what you don't."
          action="Start a chat" onAction={onStartChat} />
      ) : (
        <>
          <p className="mb-4 text-[14px] text-muted">
            {liked} liked · {reactions.length - liked} passed on. <Link to="/app/insights" className="text-accent-ink underline underline-offset-2 hover:text-ink">See how it shapes your results</Link>
          </p>
          <ul className="divide-y divide-line overflow-hidden rounded-2xl border-[1.5px] border-line bg-surface">
            {reactions.map((fb, i) => {
              const good = fb.type === 'like'
              return (
                <li key={`${fb.item_id}-${i}`}>
                  <Link to={`/app/items/${encodeURIComponent(fb.item_id)}`} className="flex items-center gap-4 px-4 py-3 transition-colors hover:bg-app">
                    <span className={`grid size-9 shrink-0 place-items-center rounded-full border-[1.5px] border-ink ${good ? 'bg-ink text-paper' : 'bg-surface text-danger'}`}>
                      {good ? <ThumbsUp className="size-4" aria-label="Liked" /> : <ThumbsDown className="size-4" aria-label="Passed on" />}
                    </span>
                    <span className="min-w-0 flex-1">
                      <span className="block truncate text-[14px] font-semibold">{fb.title || 'Product'}</span>
                      <span className="block truncate text-[12.5px] text-muted">
                        {good ? 'Liked' : 'Passed on'}
                        {fb.reason && REASONS[fb.reason] ? ` · ${REASONS[fb.reason]}` : ''}
                        {fb.note ? ` · “${fb.note}”` : ''}
                      </span>
                    </span>
                    <span className="shrink-0 font-mono text-[12px] text-faint">{when(fb.timestamp)}</span>
                  </Link>
                </li>
              )
            })}
          </ul>
        </>
      )}
    </div>
  )
}

function Skeleton() {
  return <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3" aria-busy="true">{[0, 1, 2].map(i => <div key={i} className="h-72 rounded-2xl bg-surface-muted animate-pulse" />)}</div>
}

export default SavedItemsView
