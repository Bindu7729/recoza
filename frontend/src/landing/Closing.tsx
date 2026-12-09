import { ArrowRight, ChevronDown } from 'lucide-react'
import { Logo } from './Nav'
import { Eyebrow, H2, Section, btnPrimary, btnSecondary } from './ui'

const FAQ = [
  ['Does it use a large language model?', 'Only to write the chat reply and, for products outside the catalog, to search the web. Retrieval, verification, ranking and explanations of catalog items are deterministic Python; the LLM (served by Groq) is told to mention nothing beyond the verified results. If it is unavailable, the rule-based reply is shown instead.'],
  ['What if I ask for something the catalog does not have?', 'Recoza will not show unrelated items. It searches the web and lists real products with prices and a link to the source page. Those results are labelled "From the web": they are not graph-verified or personalised, and you can turn web search off in Settings.'],
  ['Where does the data come from?', 'The core is the Amazon Reviews Toys & Games dataset: 2,399 products and 9,514 interactions. A small curated set of laptops, movies, creator gear and audio products (27 items) shows that the pipeline works across domains.'],
  ['What is the community graph?', 'Products are linked when the same users interacted with both. Louvain community detection splits that graph into 14 communities (modularity Q = 0.2306), and 63,745 edges are kept at runtime.'],
  ['How is this different from CG-MAR?', 'CG-MAR proposed community-graph retrieval with specialised agents. GraphRAG-MAR adds conversational constraint extraction, short-term and long-term memory with recency decay, hard constraint checks, community-aware diversity and field-level explanations.'],
  ['Does it remember me?', 'Signed-in users keep preferences and saved items. Conversation constraints live only in the current session. Guests and this demo use temporary memory.'],
  ['What does it not do yet?', 'Explanations have not been rated by people, the offline benchmark has not been re-run independently, and items without a price cannot be checked against a budget.'],
] as const

export function Faq() {
  return (
    <Section id="faq">
      <div className="grid lg:grid-cols-[1fr_1.6fr] gap-10">
        <div>
          <Eyebrow>Questions</Eyebrow>
          <H2>Questions people ask first</H2>
        </div>
        <div className="divide-y divide-line border-y border-line">
          {FAQ.map(([q, a]) => (
            <details key={q} className="group py-1">
              <summary className="flex cursor-pointer list-none items-center justify-between gap-4 py-4 font-medium text-ink [&::-webkit-details-marker]:hidden focus-visible:outline-2 focus-visible:outline-brand rounded">
                {q}
                <ChevronDown className="size-4 text-faint transition-transform duration-200 group-open:rotate-180 shrink-0" aria-hidden />
              </summary>
              <p className="pb-5 text-muted leading-relaxed max-w-prose">{a}</p>
            </details>
          ))}
        </div>
      </div>
    </Section>
  )
}

export function Cta({ onGetStarted, onTry }: { onGetStarted: () => void; onTry: () => void }) {
  return (
    <Section tone="soft">
      <div className="text-center">
        <H2 className="mx-auto max-w-2xl">Ask for something. Then ask why.</H2>
        <p className="mx-auto mt-4 max-w-xl text-lg text-muted">Create an account to keep your preferences, or try it as a guest first.</p>
        <div className="mt-8 flex flex-wrap justify-center gap-3">
          <button onClick={() => onGetStarted()} className={btnPrimary}>Get started <ArrowRight className="size-4" aria-hidden /></button>
          <button onClick={onTry} className={btnSecondary}>Try the demo</button>
        </div>
      </div>
    </Section>
  )
}

export function Footer() {
  return (
    <footer className="border-t border-line">
      <div className="mx-auto max-w-6xl px-5 sm:px-8 py-12 flex flex-col sm:flex-row gap-6 sm:items-center justify-between">
        <div>
          <Logo />
          <p className="mt-2 text-sm text-faint max-w-sm">GraphRAG-MAR: an explainable conversational multi-agent recommender using dynamic community graphs.</p>
        </div>
        <ul className="flex flex-wrap gap-x-6 gap-y-2 text-sm text-muted">
          <li><a href="#how" className="hover:text-ink">How it works</a></li>
          <li><a href="#why" className="hover:text-ink">Explainability</a></li>
          <li><a href="#evidence" className="hover:text-ink">Evidence</a></li>
          <li><a href="https://doi.org/10.1109/ACCESS.2026.3709706" target="_blank" rel="noreferrer" className="hover:text-ink">CG-MAR paper</a></li>
        </ul>
      </div>
    </footer>
  )
}
