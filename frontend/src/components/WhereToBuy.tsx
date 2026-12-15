import { ExternalLink, ShoppingBag } from 'lucide-react'

// Amazon Toys & Games catalog items are keyed by their ASIN, so they have an exact listing.
const ASIN = /^B0[A-Z0-9]{8}$/

export type ShopLink = { label: string; url: string; exact: boolean }

/** What to type into a store's search box for this product. Catalog titles run long and many start with a brand and a
 *  comma ("Hasbro Gaming, Connect 4 …"), so cutting at the first comma left only the brand. Take comma-separated parts
 *  until there is enough to find the product (about 30 characters), then cut at a word under 80. */
export function searchTerm(name: string): string {
  const parts = name.split(',').map(p => p.trim()).filter(Boolean)
  let term = parts[0] ?? name.trim()
  for (let i = 1; i < parts.length && term.length < 30; i++) term += ' ' + parts[i]
  return term.length > 80 ? term.slice(0, 80).replace(/\s+\S*$/, '') : term
}

/** Where to buy a product. Exact listing when we have the Amazon ID; otherwise store searches for its name. */
export function shopLinks(name: string, itemId?: string): ShopLink[] {
  const q = encodeURIComponent(searchTerm(name))
  if (itemId && ASIN.test(itemId)) {
    return [
      { label: 'Amazon listing', url: `https://www.amazon.com/dp/${itemId}`, exact: true },
      { label: 'Amazon.in', url: `https://www.amazon.in/s?k=${q}`, exact: false },
      { label: 'Google Shopping', url: `https://www.google.com/search?tbm=shop&q=${q}`, exact: false },
    ]
  }
  return [
    { label: 'Amazon.in', url: `https://www.amazon.in/s?k=${q}`, exact: false },
    { label: 'Flipkart', url: `https://www.flipkart.com/search?q=${q}`, exact: false },
    { label: 'Google Shopping', url: `https://www.google.com/search?tbm=shop&q=${q}`, exact: false },
  ]
}

/** First shop link, for a compact "Buy" action on a card. */
export const primaryShopLink = (name: string, itemId?: string) => shopLinks(name, itemId)[0]

/** Row of store links. Searches are labelled as such, so nobody mistakes them for a verified listing. */
export function WhereToBuy({ name, itemId, compact = false }: { name: string; itemId?: string; compact?: boolean }) {
  const links = shopLinks(name, itemId)
  return (
    <div className={compact ? '' : 'space-y-2'}>
      {!compact && (
        <p className="eyebrow flex items-center gap-1.5"><ShoppingBag className="size-3.5" aria-hidden /> Where to buy</p>
      )}
      <ul className="flex flex-wrap gap-2">
        {links.map(l => (
          <li key={l.url} className="relative z-10">
            <a
              href={l.url} target="_blank" rel="noopener noreferrer nofollow"
              title={l.exact ? `Open the ${l.label}` : `Search ${l.label} for “${name}”`}
              className={`inline-flex items-center gap-1.5 rounded-full border-[1.5px] px-3 py-1 text-[12.5px] font-medium transition-colors ${
                l.exact ? 'border-ink bg-ink text-paper hover:bg-accent' : 'border-line bg-surface text-ink hover:border-ink'}`}
            >
              {l.exact ? l.label : `Search ${l.label}`} <ExternalLink className="size-3" aria-hidden />
            </a>
          </li>
        ))}
      </ul>
      {!compact && <p className="text-[11.5px] text-faint">Prices and stock are set by each store. Searches open with this product's name.</p>}
    </div>
  )
}
