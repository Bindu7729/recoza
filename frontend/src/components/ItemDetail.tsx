import { useEffect, useState } from 'react'
import { Link, useNavigate } from 'react-router'
import { ArrowLeft, Bookmark, Check, Layers, MessageSquare, Star, ThumbsDown, ThumbsUp } from 'lucide-react'
import { motion } from 'motion/react'
import type { Item } from '../types'
import { fetchItemDetail } from '../api'
import { WhereToBuy } from './WhereToBuy'
import { ProductImage } from '../landing/kit'
import { ProductPlaceholder } from './ProductPlaceholder'
import { buttonClass } from '../landing/motion'
import { priceText, ratingCountLabel, ratingText } from './itemFormat'

interface ItemDetailProps {
  itemId: string
  onFeedback: (itemId: string, type: 'like' | 'dislike') => void
  /** Opens the chat with a question about this exact catalog product (its id travels with the text). */
  onAskChat: (query: string, itemId: string) => void
  isSaved?: boolean
  onToggleSave?: (item: Item) => void
}

const priceOf = priceText

/** /app/items/:id — one catalog product: what it is, why Recoza suggests it, where to buy it, what goes with it. */
export function ItemDetail({ itemId, onFeedback, onAskChat, isSaved = false, onToggleSave }: ItemDetailProps) {
  const navigate = useNavigate()
  const [item, setItem] = useState<Item | null>(null)
  const [notFound, setNotFound] = useState(false)
  const [neighbors, setNeighbors] = useState<Item[] | null>(null)
  const [reaction, setReaction] = useState<'like' | 'dislike' | null>(null)

  useEffect(() => {
    setItem(null); setNotFound(false); setNeighbors(null); setReaction(null)
    fetchItemDetail(itemId)
      .then(data => { setItem(data.item); setNeighbors(data.co_occurrence_neighbors || []) })
      .catch(() => setNotFound(true))
  }, [itemId])

  if (notFound) {
    return (
      <div className="mx-auto max-w-xl px-5 py-24 text-center">
        <h1 className="display text-[40px] md:text-[52px]">Product not found</h1>
        <p className="mt-2 text-muted">It may have been removed from the catalog.</p>
        <Link to="/app/discover" className={`${buttonClass('primary')} mt-6`}>Browse the catalog</Link>
      </div>
    )
  }
  if (!item) {
    return (
      <div className="mx-auto max-w-5xl px-4 pt-6 md:px-8 md:pt-10" aria-busy="true" aria-label="Loading product">
        <div className="h-80 rounded-2xl bg-surface-muted animate-pulse" />
      </div>
    )
  }

  const price = priceOf(item)
  const exp = item.explanation
  const react = (type: 'like' | 'dislike') => { setReaction(type); onFeedback(item.item_id, type) }

  return (
    <div className="mx-auto max-w-5xl px-4 pb-12 pt-6 md:px-8 md:pt-10">
      {/* Back to wherever the product was opened from: chat, Discover, Saved or History. */}
      <button onClick={() => (window.history.length > 1 ? navigate(-1) : navigate('/app/discover'))}
        className="mb-5 inline-flex items-center gap-1.5 text-sm text-muted hover:text-ink cursor-pointer">
        <ArrowLeft className="size-4" aria-hidden /> Back
      </button>

      <motion.article initial={{ opacity: 0, y: 12 }} animate={{ opacity: 1, y: 0 }} transition={{ duration: 0.25 }} className="brut rounded-2xl bg-surface">
        <header className="flex flex-col gap-6 border-b-[2.4px] border-ink p-6 sm:flex-row sm:items-center sm:p-8">
          <figure className="flex aspect-square w-full shrink-0 items-center justify-center overflow-hidden rounded-2xl border-[1.5px] border-line bg-card-2 sm:w-60">
            <ProductImage src={item.image_url} alt={item.title} className="h-full w-full object-contain p-4"
              fallback={<ProductPlaceholder item={item} />} />
          </figure>
          <div className="min-w-0 flex-1">
            <p className="eyebrow">{item.category}</p>
            <h1 className="mt-2 text-[22px] font-semibold leading-snug sm:text-[26px]">{item.title}</h1>
            <div className="mt-4 flex flex-wrap items-end gap-x-6 gap-y-3">
              {price
                ? <p className="display text-[44px] leading-none text-accent-ink">{price}</p>
                : <p className="text-sm italic text-faint">No price in the catalog data</p>}
              <p className="flex items-center gap-1.5 text-[14px] text-muted">
                {item.rating_number ? (
                  <>
                    <Star className="size-4 fill-gold text-gold" aria-hidden />
                    <span className="font-semibold text-ink">{ratingText(item)}</span>
                    <span>from {item.rating_number.toLocaleString()} {ratingCountLabel(item)}</span>
                  </>
                ) : 'No ratings yet'}
                {item.store && <><span aria-hidden>·</span><span>{item.store}</span></>}
              </p>
            </div>
          </div>
        </header>

        <div className="grid gap-8 p-6 sm:p-8 md:grid-cols-[1fr_18rem]">
          <div className="min-w-0 space-y-8">
            {item.description && (
              <section>
                <h2 className="eyebrow mb-2">About this product</h2>
                <p className="text-[15px] leading-relaxed text-body">{item.description}</p>
                {item.specs && (
                  <ul className="mt-3 flex flex-wrap gap-1.5" aria-label="Key specs">
                    {item.specs.split('|').map(s => s.trim()).filter(Boolean).map(s => (
                      <li key={s} className="rounded bg-surface-muted px-2 py-1 font-mono text-[11.5px] tracking-wide">{s}</li>
                    ))}
                  </ul>
                )}
              </section>
            )}

            <section>
              <h2 className="eyebrow mb-2">Why Recoza suggests it</h2>
              <p className="text-[16px] leading-relaxed">{exp?.primary_reason || 'A popular pick in the Recoza catalog.'}</p>
              {exp?.community_context && <p className="mt-2 text-[14px] leading-relaxed text-muted">{exp.community_context}</p>}
              {exp?.matching_attributes && exp.matching_attributes.length > 0 && (
                <ul className="mt-4 flex flex-wrap gap-2">
                  {exp.matching_attributes.map(a => (
                    <li key={a} className="rounded-full border-[1.5px] border-line bg-app px-3 py-1 text-[12.5px] text-muted">{a}</li>
                  ))}
                </ul>
              )}
              {exp?.limitations && (
                <p className="mt-4 rounded-xl border-[1.5px] border-gold/50 bg-gold/10 px-4 py-2.5 text-[13px] text-ink">
                  <span className="font-semibold">Check before buying: </span>{exp.limitations}
                </p>
              )}
            </section>

            <section>
              <h2 className="eyebrow mb-3">People who bought this also bought</h2>
              {neighbors === null ? (
                <div className="grid gap-3 sm:grid-cols-2">{[0, 1].map(i => <div key={i} className="h-20 rounded-xl bg-surface-muted animate-pulse" />)}</div>
              ) : neighbors.length === 0 ? (
                <p className="text-sm text-faint">No purchase data links this product to others yet.</p>
              ) : (
                <ul className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                  {neighbors.slice(0, 4).map(nb => (
                    <li key={nb.item_id}>
                      <Link to={`/app/items/${encodeURIComponent(nb.item_id)}`}
                        className="group flex items-center gap-3 rounded-xl border-[1.5px] border-line bg-app p-2.5 transition-colors hover:border-ink">
                        <span className="flex size-14 shrink-0 items-center justify-center overflow-hidden rounded-lg bg-surface">
                          <ProductImage src={nb.image_url} alt="" className="h-full w-full object-contain p-1"
                            fallback={<ProductPlaceholder item={nb} compact />} />
                        </span>
                        <span className="min-w-0">
                          <span className="line-clamp-2 text-[13px] font-semibold leading-snug group-hover:text-accent-ink">{nb.title}</span>
                          <span className="mt-0.5 block text-[12px] text-muted">{priceOf(nb) || nb.category}</span>
                        </span>
                      </Link>
                    </li>
                  ))}
                </ul>
              )}
            </section>
          </div>

          <aside className="space-y-6">
            <WhereToBuy name={item.title} itemId={item.item_id} />

            <section className="space-y-2">
              <h2 className="eyebrow">Your take</h2>
              <div className="grid grid-cols-3 gap-2">
                {onToggleSave && (
                  <button type="button" onClick={() => onToggleSave(item)} aria-pressed={isSaved}
                    className={`flex flex-col items-center gap-1 rounded-xl border-[1.5px] py-2.5 text-[12px] font-medium transition-colors cursor-pointer ${
                      isSaved ? 'border-ink bg-ink text-paper' : 'border-line bg-app hover:border-ink'}`}>
                    <Bookmark className={`size-4 ${isSaved ? 'fill-current' : ''}`} aria-hidden />{isSaved ? 'Saved' : 'Save'}
                  </button>
                )}
                <button type="button" onClick={() => react('like')} aria-pressed={reaction === 'like'}
                  className={`flex flex-col items-center gap-1 rounded-xl border-[1.5px] py-2.5 text-[12px] font-medium transition-colors cursor-pointer ${
                    reaction === 'like' ? 'border-ink bg-ink text-paper' : 'border-line bg-app hover:border-ink'}`}>
                  <ThumbsUp className="size-4" aria-hidden />Good pick
                </button>
                <button type="button" onClick={() => react('dislike')} aria-pressed={reaction === 'dislike'}
                  className={`flex flex-col items-center gap-1 rounded-xl border-[1.5px] py-2.5 text-[12px] font-medium transition-colors cursor-pointer ${
                    reaction === 'dislike' ? 'border-ink bg-danger text-paper' : 'border-line bg-app hover:border-ink hover:text-danger'}`}>
                  <ThumbsDown className="size-4" aria-hidden />Not for me
                </button>
              </div>
              {reaction && (
                <p role="status" className="flex items-center gap-1.5 text-[12.5px] text-stamp">
                  <Check className="size-3.5" aria-hidden />
                  {reaction === 'like' ? 'Noted. You’ll see more like this.' : 'Noted. You’ll see less like this.'}
                </p>
              )}
            </section>

            <button onClick={() => onAskChat(`Tell me more about ${item.title.split(',')[0].trim()}`, item.item_id)} className={`${buttonClass('secondary')} w-full`}>
              <MessageSquare className="size-4" aria-hidden /> Ask about it in chat
            </button>
          </aside>
        </div>
      </motion.article>
    </div>
  )
}
export default ItemDetail
