import { Camera, Clapperboard, Headphones, Laptop, Layers } from 'lucide-react'
import type { Item } from '../types'

const ICONS: Record<string, typeof Layers> = {
  'Laptops & Computers': Laptop,
  'Movies & Entertainment': Clapperboard,
  'Photography & Creator Gear': Camera,
  'Audio & Lifestyle Tech': Headphones,
}

/** Shown when a product has no photo: what kind of thing it is, and its headline spec when there is one.
 *  Deliberately not a stock photo, which would show some other product. */
export function ProductPlaceholder({ item, compact = false }: { item: Pick<Item, 'category'> & { specs?: string }; compact?: boolean }) {
  const Icon = ICONS[item.category] || Layers
  if (compact) return <Icon className="size-5 text-faint" aria-hidden />
  const spec = item.specs?.split(' | ')[0]
  return (
    <span className="flex max-w-[85%] flex-col items-center gap-2 text-center">
      <span className="grid size-12 place-items-center rounded-xl border-[1.5px] border-line bg-surface text-accent">
        <Icon className="size-6" aria-hidden />
      </span>
      {spec
        ? <span className="line-clamp-2 text-[12.5px] font-medium leading-snug text-muted">{spec}</span>
        : <span className="text-[12px] text-faint">No photo</span>}
    </span>
  )
}
