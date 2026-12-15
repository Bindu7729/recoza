import type { Item } from '../types'

/** The server sends "Price unavailable" as price_formatted; only a real price counts. */
export const priceText = (item: Item) => (item.price != null ? item.price_formatted || `$${item.price.toFixed(2)}` : null)

/** A rating as the source scored it: "4.5" for the 5-point toy ratings, "8.8/10" for IMDb-scored movies.
 *  Showing the scale keeps an 8.8 from looking like a better product than a 4.8. */
export const ratingText = (item: Pick<Item, 'average_rating' | 'rating_scale'>) =>
  item.average_rating ? `${item.average_rating}${item.rating_scale && item.rating_scale !== 5 ? `/${item.rating_scale}` : ''}` : ''

/** What a rating count counts: reviews for products, votes for movies. */
export const ratingCountLabel = (item: Pick<Item, 'rating_scale'>) => (item.rating_scale === 10 ? 'votes' : 'ratings')
