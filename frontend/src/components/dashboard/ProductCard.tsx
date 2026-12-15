/** One recommendation in chat (Stitch layout): photo with a rank badge, name and price, spec chips, the reason,
 *  and two clear actions (Save, Compare). Everything else lives in the ⋯ menu. */
import { useCallback, useState } from 'react'
import { motion } from 'motion/react'
import { Bookmark, Check, ChevronRight, GitCompareArrows, GitFork, MoreHorizontal, ShoppingBag, Star, ThumbsDown, ThumbsUp, X } from 'lucide-react'
import type { Item } from '../../types'
import { ProductImage } from '../../landing/kit'
import { ProductPlaceholder } from '../ProductPlaceholder'
import { primaryShopLink } from '../WhereToBuy'
import { MenuDivider, MenuItem, Popover, useDismiss } from '../../app/menu'
import { priceText, ratingText } from '../itemFormat'

export { priceText }
export const specList = (item: Item) => (item.specs || '').split('|').map(s => s.trim()).filter(Boolean)

export function ProductCard({ item, index, badge, saved, inCompare, compareFull, feedback, showExplanation, compact,
  onOpen, onSave, onCompare, onSimilar, onLike, onDislike }: {
  item: Item; index: number; badge?: string; saved: boolean; inCompare: boolean; compareFull: boolean
  feedback?: 'like' | 'dislike'; showExplanation: boolean; compact: boolean
  onOpen: () => void; onSave: () => void; onCompare: () => void; onSimilar: () => void; onLike: () => void; onDislike: () => void
}) {
  const [menu, setMenu] = useState(false)
  const [why, setWhy] = useState(false)
  const close = useCallback(() => setMenu(false), [])
  const menuRef = useDismiss<HTMLDivElement>(menu, close)
  const price = priceText(item)
  const specs = specList(item).slice(0, 4)
  const shop = primaryShopLink(item.title, item.item_id)
  const top = index === 0

  return (
    <motion.article
      initial={{ opacity: 0, y: 14 }} animate={{ opacity: 1, y: 0 }} transition={{ delay: index * 0.06, duration: 0.25 }}
      className="card-ink card-ink-hover group flex flex-col rounded-xl bg-surface"
    >
      {!compact && (
        <button type="button" onClick={onOpen} aria-label={`Open ${item.title}`}
          className="relative flex h-44 shrink-0 cursor-pointer items-center justify-center overflow-hidden rounded-t-[10px] border-b-2 border-ink bg-card-2">
          <ProductImage src={item.image_url} alt="" className="h-full w-full object-contain p-3 transition-transform duration-300 group-hover:scale-105"
            fallback={<ProductPlaceholder item={item} />} />
          {(top || badge) && (
            <span className={`absolute left-3 top-3 rounded border border-ink px-2.5 py-1 font-mono text-[11px] uppercase tracking-[0.08em] ${top ? 'bg-accent text-paper' : 'bg-surface text-ink'}`}>
              {top ? '#1 Top pick' : badge}
            </span>
          )}
        </button>
      )}

      <div className="flex flex-1 flex-col gap-3 p-4">
        <div className="flex items-start justify-between gap-3">
          <h4 className="min-w-0 text-[16px] font-semibold leading-snug">
            <button type="button" onClick={onOpen} className="line-clamp-2 cursor-pointer text-left hover:text-accent-ink">{item.title}</button>
          </h4>
          {price && <span className="display shrink-0 text-[24px] leading-none text-accent-ink">{price}</span>}
        </div>

        <p className="-mt-1.5 flex items-center gap-2 text-[12.5px] text-muted">
          <span className="truncate">{[item.category, item.store].filter(Boolean).join(' · ')}</span>
          {item.average_rating ? (
            <span className="ml-auto flex shrink-0 items-center gap-1">
              <Star className="size-3.5 fill-gold text-gold" aria-hidden />
              <span className="font-semibold text-ink">{ratingText(item)}</span>
              {item.rating_number ? <span className="text-faint">({item.rating_number.toLocaleString()})</span> : null}
            </span>
          ) : null}
        </p>

        {specs.length > 0 && (
          <ul className="flex flex-wrap gap-1.5" aria-label="Key specs">
            {specs.map(s => <li key={s} className="rounded bg-surface-muted px-2 py-1 font-mono text-[11.5px] tracking-wide">{s}</li>)}
          </ul>
        )}

        {showExplanation && item.explanation?.primary_reason && (
          <div className="rounded-lg border border-line bg-app p-3">
            <p className="font-mono text-[11px] uppercase tracking-[0.08em] text-faint">Why it was chosen</p>
            <p className="mt-1 line-clamp-3 text-[13px] leading-relaxed">{item.explanation.primary_reason}</p>
          </div>
        )}

        {why && (
          <section aria-label="Why this was recommended" className="rounded-lg border-[1.5px] border-ink bg-app p-3 text-[13px] leading-relaxed">
            <div className="flex items-start justify-between gap-2">
              <p className="font-mono text-[11px] uppercase tracking-[0.08em] text-accent-ink">Why this?</p>
              <button type="button" onClick={() => setWhy(false)} aria-label="Hide the explanation"
                className="-m-1 grid size-6 cursor-pointer place-items-center rounded text-faint hover:text-ink"><X className="size-3.5" aria-hidden /></button>
            </div>
            {item.explanation ? (
              <div className="mt-1 space-y-1.5">
                <p>{item.explanation.primary_reason}</p>
                {item.explanation.community_context && <p className="text-muted">{item.explanation.community_context}</p>}
                {item.explanation.graph_path && <p className="text-muted">{item.explanation.graph_path}</p>}
                {item.explanation.limitations && <p><span className="font-semibold">Check before buying: </span>{item.explanation.limitations}</p>}
              </div>
            ) : (
              <p className="mt-1 text-muted">No detailed reason was stored for this pick.</p>
            )}
            <button type="button" onClick={onOpen} className="mt-2 cursor-pointer text-[13px] font-medium text-accent-ink hover:underline">Open the product page →</button>
          </section>
        )}

        {!price && <p className="text-[12.5px] italic text-faint">Price not listed</p>}

        <div className="mt-auto flex items-center gap-2.5 pt-1">
          <button type="button" onClick={onSave} aria-pressed={saved}
            className={`btn-ink flex h-10 flex-1 cursor-pointer items-center justify-center gap-1.5 rounded-lg text-[14px] font-semibold ${saved ? 'bg-ink text-paper' : 'bg-surface'}`}>
            <Bookmark className={`size-4 ${saved ? 'fill-current' : ''}`} aria-hidden /> {saved ? 'Saved' : 'Save'}
          </button>
          <button type="button" onClick={onCompare} aria-pressed={inCompare} disabled={!inCompare && compareFull}
            title={!inCompare && compareFull ? 'You can compare up to 3 picks' : undefined}
            className={`btn-ink flex h-10 flex-1 cursor-pointer items-center justify-center gap-1.5 rounded-lg text-[14px] font-semibold ${inCompare ? 'bg-surface-muted text-ink' : 'bg-accent text-paper'}`}>
            {inCompare ? <Check className="size-4" aria-hidden /> : <GitCompareArrows className="size-4" aria-hidden />}
            {inCompare ? 'Added' : 'Compare'}
          </button>
          <div ref={menuRef} className="relative">
            <button type="button" onClick={() => setMenu(o => !o)} aria-haspopup="menu" aria-expanded={menu} aria-label="More actions"
              className="btn-ink grid size-10 cursor-pointer place-items-center rounded-lg bg-surface">
              <MoreHorizontal className="size-4" aria-hidden />
            </button>
            <Popover open={menu} className="bottom-full right-0 mb-2 w-52 origin-bottom-right">
              <MenuItem icon={ChevronRight} onClick={() => { close(); setWhy(w => !w) }}>{why ? 'Hide the reason' : 'Why this?'}</MenuItem>
              <MenuItem icon={ShoppingBag} onClick={() => { close(); window.open(shop.url, '_blank', 'noopener,noreferrer') }}>
                {shop.exact ? `Buy on ${shop.label}` : `Search ${shop.label}`}
              </MenuItem>
              <MenuItem icon={GitFork} onClick={() => { close(); onSimilar() }}>Show similar</MenuItem>
              <MenuDivider />
              <MenuItem icon={ThumbsUp} onClick={() => { close(); onLike() }}>{feedback === 'like' ? 'Marked as a good pick' : 'Good pick'}</MenuItem>
              <MenuItem icon={ThumbsDown} danger onClick={() => { close(); onDislike() }}>{feedback === 'dislike' ? 'Marked not for me' : 'Not for me'}</MenuItem>
            </Popover>
          </div>
        </div>
      </div>
    </motion.article>
  )
}
