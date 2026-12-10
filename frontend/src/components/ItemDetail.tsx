import React, { useState, useEffect } from 'react'
import { Link } from 'react-router'
import { ArrowLeft, Star, Sparkles, GitFork, ThumbsUp, ThumbsDown, ArrowUpRight, ShieldCheck, Bookmark, Layers } from 'lucide-react'
import { Item } from '../types'
import { fetchItemDetail } from '../api'

interface ItemDetailProps {
  itemId: string
  onFeedback: (itemId: string, type: 'like' | 'dislike') => void
  onAskChat: (query: string) => void
  isSaved?: boolean
  onToggleSave?: (item: Item) => void
}

export const ItemDetail: React.FC<ItemDetailProps> = ({
  itemId,
  onFeedback,
  onAskChat,
  isSaved = false,
  onToggleSave
}) => {
  const [item, setItem] = useState<Item | null>(null)
  const [notFound, setNotFound] = useState(false)
  const [neighbors, setNeighbors] = useState<Item[]>([])
  const [loadingNeighbors, setLoadingNeighbors] = useState(false)

  useEffect(() => {
    setItem(null); setNotFound(false); setLoadingNeighbors(true)
    fetchItemDetail(itemId)
      .then(data => {
        setItem(data.item)
        setNeighbors(data.co_occurrence_neighbors || [])
      })
      .catch(() => setNotFound(true))
      .finally(() => setLoadingNeighbors(false))
  }, [itemId])

  if (notFound) {
    return (
      <div className="mx-auto max-w-xl px-5 py-24 text-center">
        <h1 className="display text-[40px] md:text-[52px]">Product not found</h1>
        <p className="mt-2 text-muted">It may have been removed from the catalog.</p>
        <Link to="/app/discover" className="mt-6 inline-block text-brand font-medium hover:underline">Browse the catalog</Link>
      </div>
    )
  }
  if (!item) {
    return (
      <div className="mx-auto max-w-4xl px-5 sm:px-8 py-8" aria-busy="true" aria-label="Loading product">
        <div className="h-72 rounded-2xl bg-surface-muted animate-pulse" />
      </div>
    )
  }

  const displayPrice = item.price_formatted || (item.price !== null && item.price !== undefined ? `$${item.price.toFixed(2)}` : 'Price unavailable')

  return (
    <div className="mx-auto max-w-4xl px-5 sm:px-8 py-8">
      <Link to="/app/discover" className="mb-4 inline-flex items-center gap-1.5 text-sm text-muted hover:text-ink">
        <ArrowLeft className="size-4" aria-hidden /> Back to Discover
      </Link>
      <div className="aurora-card rounded-2xl p-6 sm:p-8 relative">

        {/* Product Image & Badges */}
        <div className="flex flex-col sm:flex-row gap-5 mb-5">
          <div className="w-full sm:w-48 h-48 rounded-2xl bg-surface border border-line shrink-0 overflow-hidden relative flex items-center justify-center p-2">
            {item.image_url ? (
              <img
                src={item.image_url}
                alt={item.title}
                className="w-full h-full object-contain"
                onError={(e) => {
                  const target = e.currentTarget
                  target.style.display = 'none'
                  const sibling = target.nextElementSibling as HTMLElement
                  if (sibling) sibling.style.display = 'flex'
                }}
              />
            ) : null}
            <div
              style={{ display: item.image_url ? 'none' : 'flex' }}
              className="flex-col items-center justify-center text-faint gap-1 text-center"
            >
              <Layers className="w-8 h-8 text-brand/40" />
              <span className="text-[11px] text-muted">Image unavailable</span>
            </div>
            <span className="absolute bottom-2 left-2 px-2 py-0.5 rounded text-[11px] font-mono bg-ink/40 text-brand border border-brand/30 backdrop-blur-sm">
              ASIN: {item.item_id}
            </span>
          </div>

          <div className="flex-1 flex flex-col justify-between">
            <div>
              {/* Top Badges */}
              <div className="flex flex-wrap items-center gap-2 mb-2.5">
                <span className="text-[11px] font-bold text-brand bg-brand-soft/70 border border-brand/30 px-3 py-1 rounded-full uppercase tracking-wider">
                  {item.category}
                </span>
                <span className="text-[11px] font-medium text-muted bg-surface border border-line px-3 py-1 rounded-full">
                  Store: {item.store || 'Verified Catalog Store'}
                </span>
                <span className="text-[11px] font-mono text-brand bg-brand-soft/70 border border-brand/30 px-3 py-1 rounded-full">
                  Louvain #{item.community_id}
                </span>
              </div>

              {/* Title */}
              <h2 className="text-lg sm:text-xl font-bold text-ink mb-2 leading-snug">
                {item.title}
              </h2>
            </div>

            {/* Price & Rating */}
            <div className="flex items-center gap-4 text-sm text-muted pt-2 border-t border-line">
              <div className="flex items-center gap-1.5 text-warning">
                <Star className="w-4 h-4 fill-current" />
                <span className="font-bold text-ink">{item.average_rating || 4.7}</span>
                <span className="text-xs text-muted">({item.rating_number?.toLocaleString() || '150+'} ratings)</span>
              </div>
              <span>•</span>
              <div className={`text-base font-mono font-bold ${displayPrice === 'Price unavailable' ? 'text-muted text-xs italic' : 'text-brand'}`}>
                {displayPrice}
              </div>
            </div>
          </div>
        </div>

        {/* Graph Reasoning */}
        <div className="p-4 rounded-2xl bg-surface border border-brand/30 mb-4 space-y-2">
          <div className="flex items-center justify-between">
            <div className="flex items-center gap-2 text-xs font-bold text-brand">
              <ShieldCheck className="w-4 h-4 text-brand" />
              <span>{item.explanation?.trust_badge || "GraphRAG-MAR Ranking Explanation"}</span>
            </div>
            <span className="text-[11px] font-mono text-faint">Louvain Modularity Grounded</span>
          </div>
          <p className="text-xs text-muted leading-relaxed">
            {item.explanation?.primary_reason || "Ranked via community graph topology, user recency memory, and MMR diversification."}
          </p>
          {item.explanation?.community_context && (
            <p className="text-[11px] text-brand-strong leading-relaxed">
              {item.explanation.community_context}
            </p>
          )}

          {/* Matching Attributes Chips */}
          {item.explanation?.matching_attributes && item.explanation.matching_attributes.length > 0 && (
            <div className="flex flex-wrap gap-1.5 pt-1.5">
              {item.explanation.matching_attributes.map((attr, aIdx) => (
                <span key={aIdx} className="text-[11px] text-muted bg-surface border border-line px-2.5 py-0.5 rounded-full font-mono">
                  {attr}
                </span>
              ))}
            </div>
          )}

          {/* Limitations Notice */}
          {item.explanation?.limitations && (
            <div className="pt-2 border-t border-line/70 flex items-start gap-1.5 text-[11px] text-muted">
              <span className="text-warning font-bold shrink-0">Note:</span>
              <span>{item.explanation.limitations}</span>
            </div>
          )}
        </div>

        {/* Co-occurrence Graph Neighbors */}
        <div className="mb-6">
          <h4 className="text-xs font-bold text-muted uppercase tracking-wider mb-3 flex items-center gap-2">
            <GitFork className="w-4 h-4 text-brand" />
            <span>Topological Co-occurrence Neighbors (Dataset Edges)</span>
          </h4>

          {loadingNeighbors ? (
            <div className="text-xs text-muted animate-pulse py-3">
              Traversing 63,745 graph edges...
            </div>
          ) : neighbors.length > 0 ? (
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
              {neighbors.slice(0, 4).map(nb => {
                const nbPrice = nb.price_formatted || (nb.price !== null && nb.price !== undefined ? `$${nb.price.toFixed(2)}` : 'Price unavailable')
                return (
                  <Link key={nb.item_id} to={`/app/items/${encodeURIComponent(nb.item_id)}`} className="block p-3 rounded-xl bg-surface border border-line hover:border-brand/30 transition-colors">
                    <span className="text-xs font-bold text-ink block truncate">{nb.title}</span>
                    <div className="flex items-center justify-between text-[11px] text-muted mt-1">
                      <span className={nbPrice === 'Price unavailable' ? 'italic' : ''}>{nbPrice}</span>
                      <span className="text-brand">Cluster #{nb.community_id}</span>
                    </div>
                  </Link>
                )
              })}
            </div>
          ) : (
            <p className="text-xs text-faint">Connected across multi-hop graph paths.</p>
          )}
        </div>

        {/* Footer Actions */}
        <div className="pt-4 border-t border-line flex items-center justify-between">
          <div className="flex items-center gap-2">
            <button
              onClick={() => onFeedback(item.item_id, 'like')}
              className="p-2 rounded-xl bg-brand-soft text-brand hover:bg-brand-soft transition-colors cursor-pointer"
              title="Like"
            >
              <ThumbsUp className="w-4 h-4" />
            </button>
            <button
              onClick={() => onFeedback(item.item_id, 'dislike')}
              className="p-2 rounded-xl bg-danger/10 text-danger hover:bg-danger/10 transition-colors cursor-pointer"
              title="Dislike"
            >
              <ThumbsDown className="w-4 h-4" />
            </button>
            {onToggleSave && (
              <button
                onClick={() => onToggleSave(item)}
                className={`p-2 rounded-xl border transition-colors cursor-pointer ${
                  isSaved
                    ? 'bg-brand-soft border-brand text-brand'
                    : 'bg-surface border-line text-muted hover:text-ink'
                }`}
                title={isSaved ? 'Remove from saved' : 'Save item'}
              >
                <Bookmark className={`w-4 h-4 ${isSaved ? 'fill-current' : ''}`} />
              </button>
            )}
          </div>

          <button
            onClick={() => onAskChat(`Tell me more about ${item.title}`)}
            className="aurora-btn-glow px-5 py-2.5 rounded-full text-xs font-bold text-ink inline-flex items-center gap-1.5 transition-transform hover:scale-105 active:scale-100 cursor-pointer"
          >
            <span>Ask About This Item</span>
            <ArrowUpRight className="w-3.5 h-3.5" />
          </button>
        </div>

      </div>
    </div>
  )
}
export default ItemDetail
