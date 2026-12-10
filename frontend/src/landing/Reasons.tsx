import type { ReactNode } from 'react'
import { motion, useReducedMotion, useScroll, useTransform } from 'motion/react'
import { useRef } from 'react'
import { ArrowUpRight, CheckCircle2 } from 'lucide-react'
import { Marked, Reveal } from './motion'

// Real catalog products whose source photos load (most toys in the dataset have none).
const amazon = (asin: string) => `https://images-na.ssl-images-amazon.com/images/P/${asin}.01._SX600_SCLZZZZZZZ_.jpg`

/** A photo that drifts slightly as it scrolls past (the page's one moving picture). */
function DriftPhoto({ src, alt, className }: { src: string; alt: string; className: string }) {
  const ref = useRef<HTMLDivElement>(null)
  const still = useReducedMotion()
  const { scrollYProgress } = useScroll({ target: ref, offset: ['start end', 'end start'] })
  const scale = useTransform(scrollYProgress, [0, 1], [1.08, 1])
  return (
    <div ref={ref} className={`brut overflow-hidden rounded-2xl bg-card ${className}`}>
      <motion.img src={src} alt={alt} loading="lazy" style={still ? undefined : { scale }}
        className="h-full w-full object-contain p-6 mix-blend-multiply" />
    </div>
  )
}

function MemoryFragment() {
  const weights = [4, 3, 2, 1, 0].map(k => 0.85 ** k)
  const labels = ['Five back', 'Four back', 'Three back', 'Two back', 'Latest']
  return (
    <div className="brut w-full rounded-2xl bg-card p-5">
      <p className="eyebrow">Weight of your last five interactions</p>
      <ul className="mt-4 space-y-2.5">
        {weights.map((w, i) => (
          <li key={i} className="grid grid-cols-[5.5rem_1fr_2.5rem] items-center gap-3 text-[14px]">
            <span>{labels[i]}</span>
            <span className="h-2.5 rounded-full bg-card-2"><span className="block h-full rounded-full bg-accent" style={{ width: `${w * 100}%` }} /></span>
            <span className="text-right font-mono text-[13px] tabular-nums">{w.toFixed(2)}</span>
          </li>
        ))}
      </ul>
    </div>
  )
}

function ReasonFragment() {
  const fields = [
    ['The reason', 'Matches your request for a building set; rated 4.8 across 11,034 reviews.'],
    ['Where it came from', 'The “Puzzles & Family Board Games” community, surfaced by the diversity pass.'],
    ['What it could not check', 'Price is not in the source data, so the budget could not be verified.'],
  ]
  return (
    <div className="brut w-full rounded-2xl bg-card p-5">
      <p className="text-[17px] font-semibold">Desire Deluxe Magnetic Tiles (57 pc)</p>
      <dl className="mt-4 space-y-3">
        {fields.map(([k, v], i) => (
          <div key={k}>
            <dt className="eyebrow">{k}</dt>
            <dd className={`mt-0.5 text-[16px] leading-snug ${i === 2 ? 'font-semibold' : 'text-body'}`}>{v}</dd>
          </div>
        ))}
      </dl>
    </div>
  )
}

function WebFragment() {
  return (
    <div className="brut w-full rounded-2xl bg-card p-5">
      <div className="flex items-baseline justify-between gap-3">
        <p className="text-[17px] font-semibold">iQOO Neo 10, 8 GB + 256 GB</p>
        <p className="shrink-0 font-mono text-[15px]">₹43,999</p>
      </div>
      <p className="mt-1 text-[14px] text-mute">Snapdragon 8s Gen 4 · 7,000 mAh · 144 Hz AMOLED</p>
      <p className="mt-3 inline-flex items-center gap-1 text-[14px] text-accent-ink">shop.iqoo.com/in/product/2063 <ArrowUpRight className="size-3.5" aria-hidden /></p>
      <p className="mt-2 flex items-start gap-1.5 text-[14px] text-note">
        <CheckCircle2 className="mt-0.5 size-4 shrink-0" aria-hidden /> Link checked: the page loads and mentions this product
      </p>
      <p className="mt-3 text-[13px] text-mute">From a real web search on 9 December 2026. Prices change.</p>
    </div>
  )
}

const ROWS: { title: string; body: string; art: ReactNode; artClass: string }[] = [
  {
    title: 'It remembers, then lets go',
    body: 'What you say in a chat holds until you change it. What you liked weeks ago still counts, only less: each older interaction is worth 0.85 of the one after it, likes count one and a half times, and dislikes count for nothing.',
    art: <MemoryFragment />, artClass: 'lg:w-[380px]',
  },
  {
    title: 'It knows what sells together',
    body: 'Two products are linked when the same people reviewed both. Community detection splits those 63,745 links into 14 groups, so related things turn up even when they share no words.',
    art: <DriftPhoto src={amazon('B01KJEOCDW')} alt="LEGO Creator Mighty Dinosaur set, from the catalog" className="aspect-[4/5]" />, artClass: 'lg:w-[320px]',
  },
  {
    title: 'Every pick shows its reasons',
    body: 'The reason, the matching details, the community it came from, the graph evidence and what could not be checked. All of it is built from catalog data, none of it written by a model.',
    art: <ReasonFragment />, artClass: 'lg:w-[440px]',
  },
  {
    title: 'It spreads its picks out',
    body: 'Four nearly identical results help nobody. Each pick from a community that already has one counts a little less, so a list of four covers more ground.',
    art: <DriftPhoto src={amazon('B09PF6KHML')} alt="Matchbox nine-pack of die-cast cars, from the catalog" className="aspect-square" />, artClass: 'lg:w-[260px]',
  },
  {
    title: 'It says what it doesn’t carry',
    body: 'Ask for a phone and the catalog stays out of it. You get real phones from a web search, each with its price, its source and a check that the page exists. Web results are labelled and never mixed with graph picks.',
    art: <WebFragment />, artClass: 'lg:w-[420px]',
  },
]

/** Why the picks hold up: StudyHub's tinted band; each row carries its own proof, set like objects on a desk. */
export function Reasons() {
  return (
    <section id="reasons" aria-labelledby="reasons-h" className="scroll-mt-16 border-y-[2.4px] border-line bg-paper-2 py-20 md:py-28">
      <div className="mx-auto w-full max-w-[1180px] px-4 md:px-8">
        <Reveal>
          <p className="eyebrow">03 / What it does differently</p>
          <h2 id="reasons-h" className="display mt-3 text-[44px] leading-[0.92] md:text-[64px]">
            Why the picks <Marked>hold up</Marked>
          </h2>
        </Reveal>
        <ul className="mt-16 space-y-20 md:space-y-24">
          {ROWS.map((row, i) => (
            <li key={row.title} className="grid items-center gap-8 lg:grid-cols-12 lg:gap-x-8">
              <Reveal className={`lg:col-span-5 ${i % 2 ? 'lg:col-start-7' : 'lg:col-start-2'}`}>
                <p className="font-mono text-[13px] text-accent-ink">0{i + 1}</p>
                <h3 className="display mt-2 text-[32px] md:text-[40px]">{row.title}</h3>
                <p className="mt-4 max-w-[42ch] text-[17px] leading-relaxed text-body">{row.body}</p>
              </Reveal>
              {/* objects alternate sides and tilt a little, like prints on a desk */}
              <Reveal
                delay={0.1}
                className={`w-full max-w-[440px] ${row.artClass} ${i % 2 ? 'lg:col-start-2 lg:row-start-1 lg:-rotate-1' : 'lg:col-start-8 lg:rotate-1'} lg:col-span-4 lg:justify-self-center`}
              >
                {row.art}
              </Reveal>
            </li>
          ))}
        </ul>
      </div>
    </section>
  )
}
