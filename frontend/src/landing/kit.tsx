/** Shared pieces of the landing page: the guest engine call, product images, prices. Motion and buttons live in motion.tsx. */
import { useState, type ReactNode } from 'react'
import type { Item, WebProduct, WebSource } from '../types'

export type Stats = { retrieved: number; verified: number; shortlisted: number; chosen: number }
export type Answer = {
  reply: string
  items: Item[]
  stats?: Stats
  web?: WebProduct[]
  webSources?: WebSource[]
}

/** Rows the landing widgets render. */
export const DEMO_ROWS = 3

const cache = new Map<string, Promise<Answer>>()
const guestId = `landing_${Math.random().toString(36).slice(2, 10)}`

/**
 * Asks the real engine as a guest. `products` mode skips the LLM (the widget only shows the products),
 * which keeps it fast and spares the Groq quota. Each request is its own session so constraints never leak.
 */
export function askEngine(message: string, mode: 'products' | 'full' = 'products'): Promise<Answer> {
  const key = `${mode}:${message.trim().toLowerCase()}`
  if (!cache.has(key)) {
    // The demo is anonymous even in a browser that is signed in: no cookie is sent (credentials: 'omit') and `demo`
    // tells the server to answer as a guest too, so landing questions never reach the signed-in user's history.
    // count: the widgets show three rows, so the engine is asked for three and its own "N picks" text matches.
    const request = fetch('/api/chat', {
      method: 'POST',
      credentials: 'omit',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        user_id: guestId, session_id: `${guestId}_${cache.size}`, message, skip_llm: mode === 'products', demo: true, count: DEMO_ROWS,
      }),
    }).then(async res => {
      if (res.status === 429) throw new Error('The demo is busy. Wait a minute, or sign in to keep going.')
      if (!res.ok) throw new Error('The engine did not answer. Is the backend running?')
      const d = await res.json()
      return { reply: String(d.reply || '').replace(/\*\*/g, '').replace(/\s*★/g, ' stars'), items: d.items || [], stats: d.pipeline_stats, // taste-skill-ignore: removes the star from engine text
        web: d.web_results, webSources: d.web_sources } as Answer
    })
    request.catch(() => cache.delete(key))
    cache.set(key, request)
  }
  return cache.get(key)!
}

/** A product photo that disappears when the source serves nothing (Amazon returns a 1px image for many items). */
/** Amazon answers a missing image with a 1x1 GIF and HTTP 200, so a tiny "loaded" image counts as failed too. */
export function ProductImage({ src, alt, className = '', fallback = null }: { src?: string | null; alt: string; className?: string; fallback?: ReactNode }) {
  const [failed, setFailed] = useState(false)
  // Chats saved before 11 Dec 2026 still carry the old stock photos of curated items; they showed a different product.
  if (!src || failed || src.includes('images.unsplash.com')) return <>{fallback}</>
  return (
    <img
      src={src} alt={alt} loading="lazy" decoding="async"
      onError={() => setFailed(true)}
      onLoad={e => { if (e.currentTarget.naturalWidth < 40) setFailed(true) }}
      className={className}
    />
  )
}

/** Price as the catalog gives it, or nothing (many toys have no price in the source data). */
export const priceOf = (it: Item) => (it.price != null && it.price_formatted ? it.price_formatted : '')
