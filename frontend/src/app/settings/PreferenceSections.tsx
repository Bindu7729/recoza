import { useEffect, useState } from 'react'
import { Link } from 'react-router'
import { Check, Download, RefreshCw } from 'lucide-react'
import {
  clearChatHistory, clearSavedItems, exportMyData, fetchEvaluationBenchmarks, fetchUserPreferences, resetMemory, saveUserPreferences,
} from '../../api'
import type { BenchmarkMetrics, EvaluationData, UserPreferences } from '../../types'
import { useAuth } from '../auth'
import { INTERESTS } from '../interests'
import { useSettings } from './SettingsLayout'
import { ConfirmDialog, Row, SectionHeader, Segmented, SettingsCard, Slider, Status, Toggle, btnDanger, btnDark, btnLine } from './ui'

type St = { kind: 'idle' | 'ok' | 'error'; text?: string }
const idle: St = { kind: 'idle' }
const errText = (e: unknown) => (e instanceof Error ? e.message : 'Something went wrong.')

/** Save one setting immediately and report the result in the card footer. */
function useInstantSave() {
  const { savePreferences } = useSettings()
  const [st, setSt] = useState<St>(idle)
  const save = async (prefs: Partial<UserPreferences>) => {
    try { await savePreferences(prefs); setSt({ kind: 'ok', text: 'Saved' }) } catch (e) { setSt({ kind: 'error', text: errText(e) }) }
  }
  return { st, save }
}

// The ranker derives MMR lambda from the discovery slider: lambda = 1 - 0.5 * discovery / 100 (ranking.py).
const lambdaFrom = (discovery: number) => 1 - 0.5 * discovery / 100
const discoveryFrom = (lambda: number) => Math.round((1 - lambda) * 200)

export function AssistantSection() {
  const { user, account, savePreferences } = useSettings()
  const p = user.preferences
  const { st, save } = useInstantSave()
  const [alpha, setAlpha] = useState(p.memory_decay ?? 0.85)
  const [lambda, setLambda] = useState(lambdaFrom(p.discovery_weight ?? 70))
  const [advSt, setAdvSt] = useState<St>(idle)
  const advDirty = alpha !== (p.memory_decay ?? 0.85) || Math.abs(lambda - lambdaFrom(p.discovery_weight ?? 70)) > 0.001
  const weights = [4, 3, 2, 1, 0].map(d => alpha ** d)
  // Without a GROQ_API_KEY on the server there is no LLM and no web search, whatever the saved preference says:
  // show what is actually in effect, not the stored default.
  const llmOff = !!account && !account.llm_available

  return (
    <>
      <SectionHeader title="AI & recommendations" description="How the assistant answers and how results are chosen." />
      <div className="space-y-6">
        <SettingsCard title="Assistant" footer={<Status state={st} />}>
          <Row label="Response style" hint={llmOff ? 'Natural replies need a GROQ_API_KEY, which this server does not have. Replies are rule-based.' : 'The LLM only phrases replies; products always come from the graph pipeline.'}>
            <Segmented
              label="Response style" value={llmOff ? 'rule' : p.ai_mode ?? 'llm'} disabled={llmOff}
              options={[{ value: 'llm', label: llmOff ? 'Natural (unavailable)' : 'Natural (Groq LLM)' }, { value: 'rule', label: 'Fast (rule-based)' }]}
              onChange={v => save({ ai_mode: v })}
            />
          </Row>
          <Row label="Results per reply" hint='Saying "show 5" in a chat still overrides this.'>
            <Segmented label="Results per reply" value={p.results_count ?? 4}
              options={[{ value: 3, label: '3' }, { value: 4, label: '4' }, { value: 6, label: '6' }]}
              onChange={v => save({ results_count: v })} />
          </Row>
          <Row label="Search the web when the catalog has no match" hint={llmOff ? 'Web search needs a GROQ_API_KEY, which this server does not have, so it is off.' : 'For phones, TVs and other products Recoza does not carry. Web results are labelled and not graph-verified.'} htmlFor="set-web">
            <Toggle id="set-web" checked={llmOff ? false : p.web_search ?? true} onChange={v => save({ web_search: v })} disabled={llmOff} />
          </Row>
          <Row label='Show "Why recommended" on cards' hint="The full explanation is always on the product page." htmlFor="set-expl">
            <Toggle id="set-expl" checked={p.show_explanations ?? true} onChange={v => save({ show_explanations: v })} />
          </Row>
        </SettingsCard>

        <SettingsCard
          title="Advanced tuning"
          description="The two research parameters of GraphRAG-MAR, applied to your account only."
          footer={<>
            <Status state={advSt} />
            <button className={btnLine} disabled={!advDirty} onClick={() => { setAlpha(p.memory_decay ?? 0.85); setLambda(lambdaFrom(p.discovery_weight ?? 70)) }}>Undo</button>
            <button className={btnLine} onClick={() => { setAlpha(0.85); setLambda(0.65) }}>Reset to defaults</button>
            <button className={btnDark} disabled={!advDirty} onClick={async () => {
              try { await savePreferences({ memory_decay: alpha, discovery_weight: discoveryFrom(lambda) }); setAdvSt({ kind: 'ok', text: 'Saved' }) }
              catch (e) { setAdvSt({ kind: 'error', text: errText(e) }) }
            }}>Save</button>
          </>}
        >
          <label className="block text-sm">
            <span className="flex justify-between"><span className="font-medium">Memory decay α</span><span className="font-mono">{alpha.toFixed(2)}</span></span>
            <input type="range" min={0.5} max={0.99} step={0.01} value={alpha} onChange={e => setAlpha(Number(e.target.value))} className="mt-2 w-full" />
            <span className="mt-1 block text-xs text-faint">Lower forgets older interactions faster. Default 0.85.</span>
          </label>
          <div className="mt-3 flex items-end gap-1.5 h-12" aria-hidden>
            {weights.map((w, i) => <span key={i} className="flex-1 rounded-t bg-brand/70" style={{ height: `${w * 100}%` }} />)}
          </div>
          <p className="mt-1 text-xs text-faint">Weight of your last five interactions, oldest first.</p>

          <label className="mt-6 block text-sm">
            <span className="flex justify-between"><span className="font-medium">Diversity λ (MMR)</span><span className="font-mono">{lambda.toFixed(2)}</span></span>
            <input type="range" min={0.5} max={1} step={0.01} value={lambda} onChange={e => setLambda(Number(e.target.value))} className="mt-2 w-full" />
            <span className="mt-1 block text-xs text-faint">1.0 = pure relevance, 0.5 = maximum variety across communities. Default 0.65. Same setting as "Discovery" in Personalization.</span>
          </label>
        </SettingsCard>
      </div>
    </>
  )
}

// Server defaults (storage.py DEFAULT_PREFERENCES); `??` keeps a real 0 instead of replacing it.
const tuningOf = (p: Partial<UserPreferences>) => ({
  interests: p.interests ?? [],
  relevance: p.relevance_weight ?? 75,
  familiarity: p.familiarity_weight ?? 60,
  discovery: p.discovery_weight ?? 70,
  maxPrice: p.price_range?.[1] ?? 200,
})
type Tuning = ReturnType<typeof tuningOf>
const sameTuning = (a: Tuning, b: Tuning) =>
  a.relevance === b.relevance && a.familiarity === b.familiarity && a.discovery === b.discovery && a.maxPrice === b.maxPrice &&
  a.interests.length === b.interests.length && a.interests.every(i => b.interests.includes(i))

export function PersonalizationSection() {
  const { user } = useSettings()
  const { setUser } = useAuth()
  const saved = tuningOf(user.preferences)
  const [t, setT] = useState<Tuning>(saved)
  const [affinity, setAffinity] = useState<Record<string, number> | null>(null)
  const [labels, setLabels] = useState<Record<string, string>>({})
  const [busy, setBusy] = useState(false)
  const [st, setSt] = useState<St>(idle)
  const dirty = !sameTuning(t, saved)
  const set = (patch: Partial<Tuning>) => { setT(x => ({ ...x, ...patch })); setSt(idle) }

  useEffect(() => {
    fetchUserPreferences(user.user_id).then(d => { setAffinity(d.memory_affinity || {}); setLabels(d.community_labels || {}) }).catch(() => setAffinity({}))
  }, [user.user_id])

  const save = async () => {
    setBusy(true); setSt(idle)
    try {
      const r = await saveUserPreferences(user.user_id, {
        interests: t.interests, relevance_weight: t.relevance, familiarity_weight: t.familiarity,
        discovery_weight: t.discovery, price_range: [0, t.maxPrice],
      })
      setUser(r.user)
      if (r.memory_affinity) setAffinity(r.memory_affinity)
      if (r.community_labels) setLabels(r.community_labels)
      setSt({ kind: 'ok', text: 'Saved' })
    } catch (e) { setSt({ kind: 'error', text: errText(e) }) }
    finally { setBusy(false) }
  }

  const ranked = Object.entries(affinity || {}).sort((a, b) => b[1] - a[1]).slice(0, 6)
  return (
    <>
      <SectionHeader
        title="Personalization"
        description="What you're into, and how much each signal counts when ranking."
        actions={<>
          <Status state={st} />
          <button className={btnLine} disabled={!dirty || busy} onClick={() => { setT(saved); setSt(idle) }}>Undo</button>
          <button className={btnDark} disabled={!dirty || busy} onClick={save}>{busy ? 'Saving…' : 'Save changes'}</button>
        </>}
      />
      <div className="space-y-6">
        <SettingsCard title="Interests" description={`Picking one nudges your recommendations toward that part of the catalog graph. ${t.interests.length} of ${INTERESTS.length} selected.`}>
          <div className="grid gap-3 sm:grid-cols-2">
            {INTERESTS.map(({ id, desc }) => {
              const on = t.interests.includes(id)
              return (
                <button
                  key={id} type="button" aria-pressed={on}
                  onClick={() => set({ interests: on ? t.interests.filter(x => x !== id) : [...t.interests, id] })}
                  className={`flex items-start gap-3 rounded-xl border-[1.5px] p-4 text-left transition-[border-color,box-shadow,transform] duration-150 cursor-pointer ${
                    on ? 'border-ink bg-app shadow-[3px_4px_0_var(--hard)] -translate-y-px' : 'border-line bg-surface hover:border-ink/50'}`}
                >
                  <span className="min-w-0 flex-1">
                    <span className="label-cond block text-[17px]">{id}</span>
                    <span className="mt-0.5 block text-[13px] text-muted">{desc}</span>
                  </span>
                  <span className={`grid size-6 shrink-0 place-items-center rounded-md border-2 transition-colors ${on ? 'border-ink bg-accent text-paper' : 'border-line'}`} aria-hidden>
                    {on && <Check className="size-3.5" strokeWidth={3} />}
                  </span>
                </button>
              )
            })}
          </div>
        </SettingsCard>

        <SettingsCard title="Ranking balance" description="How the ranker weighs each signal. The defaults are 75, 60 and 70.">
          <div className="grid gap-6 sm:grid-cols-3">
            <Slider label="Personal relevance" value={t.relevance} format={v => `${v}%`} onChange={v => set({ relevance: v })}
              hint="Items close to what you liked and saved." />
            <Slider label="Familiarity" value={t.familiarity} format={v => `${v}%`} onChange={v => set({ familiarity: v })}
              hint="Well-reviewed, popular picks." />
            <Slider label="Discovery" value={t.discovery} format={v => `${v}%`} onChange={v => set({ discovery: v })}
              hint="Mix in products from outside your usual brands and types." />
          </div>
          <div className="mt-6 border-t-[1.5px] border-line pt-5">
            <Slider label="Toy budget ceiling" value={t.maxPrice} min={20} max={250} step={5} format={v => `$${v}`} onChange={v => set({ maxPrice: v })}
              hint="Applies to toys (priced in USD) when a chat doesn't name a budget." />
          </div>
        </SettingsCard>

        <SettingsCard
          title="What Recoza has learned"
          description={<>Built from your likes, saves and interests, grouped by the brands people buy together. Recent activity counts most; change how fast it fades in <Link to="../assistant" className="font-medium text-accent-ink underline">AI & recommendations</Link>.</>}
        >
          {affinity === null ? (
            <div className="space-y-3" aria-busy="true">{[0, 1, 2].map(i => <div key={i} className="h-5 rounded bg-surface-muted animate-pulse" />)}</div>
          ) : ranked.length === 0 ? (
            <p className="rounded-xl border-[1.5px] border-dashed border-line px-4 py-6 text-center text-sm text-faint">
              Nothing learned yet. Pick interests above, or like and save products in chat.
            </p>
          ) : (
            <ul className="space-y-3">
              {ranked.map(([cid, w]) => (
                <li key={cid} className="grid grid-cols-[minmax(0,14rem)_1fr_3rem] items-center gap-3 text-sm">
                  <span className="truncate text-muted" title={labels[cid]}>{labels[cid] || "Mixed brands"}</span>
                  <span className="h-2.5 overflow-hidden rounded-full bg-surface-muted">
                    <span className="block h-full rounded-full bg-accent transition-[width] duration-500" style={{ width: `${Math.max(3, w * 100)}%` }} />
                  </span>
                  <span className="text-right font-mono text-[13px]">{Math.round(w * 100)}%</span>
                </li>
              ))}
            </ul>
          )}
        </SettingsCard>
      </div>
    </>
  )
}

export function PrivacySection() {
  const { user, shell, account } = useSettings()
  const [ask, setAsk] = useState<null | 'chats' | 'saved' | 'memory'>(null)
  const [st, setSt] = useState<St>(idle)

  const download = async () => {
    try {
      const data = await exportMyData()
      const url = URL.createObjectURL(new Blob([JSON.stringify(data, null, 2)], { type: 'application/json' }))
      const a = Object.assign(document.createElement('a'), { href: url, download: `recoza-data-${new Date().toISOString().slice(0, 10)}.json` })
      a.click()
      URL.revokeObjectURL(url)
      setSt({ kind: 'ok', text: 'Download started' })
    } catch (e) { setSt({ kind: 'error', text: errText(e) }) }
  }

  const actions = {
    chats: { title: 'Clear chat history?', body: 'All saved conversations will be deleted. This cannot be undone.', label: 'Delete all chats',
      run: async () => { const r = await clearChatHistory(); setSt({ kind: 'ok', text: `Deleted ${r.deleted} chats` }) } },
    saved: { title: 'Clear saved items?', body: 'Every product you saved will be removed from your list.', label: 'Clear saved items',
      run: async () => { const r = await clearSavedItems(); shell.refreshSaved(); setSt({ kind: 'ok', text: `Removed ${r.deleted} saved items` }) } },
    memory: { title: 'Reset AI memory?', body: 'Recoza forgets your interaction history, likes, dislikes and feedback, so recommendations start fresh. Your profile, settings, saved items and chats are kept.', label: 'Reset memory',
      run: async () => { await resetMemory(); setSt({ kind: 'ok', text: 'Memory reset' }) } },
  }

  return (
    <>
      <SectionHeader title="Privacy & data" description="See, export or remove what Recoza stores about you." />
      <div className="space-y-6">
        <SettingsCard
          title="Export your data"
          description="A JSON file with your profile, preferences, saved items, chats, feedback and learned memory."
          footer={<><Status state={st} /><button onClick={download} className={btnDark}><Download className="size-4" aria-hidden />Download JSON</button></>}
        />
        <SettingsCard title="Remove data" description={`Signed in as ${user.email}. Each action asks for confirmation.`}>
          <Row label="Chat history" hint="Deletes every saved conversation."><button onClick={() => setAsk('chats')} className={btnLine}>Clear chats</button></Row>
          <Row label="Saved items" hint="Empties your saved list."><button onClick={() => setAsk('saved')} className={btnLine}>Clear saved</button></Row>
          <Row label="AI memory" hint="Forgets learned likes, dislikes and history."><button onClick={() => setAsk('memory')} className={btnDanger}>Reset memory</button></Row>
        </SettingsCard>
        <p className="text-sm text-faint">
          {account && !account.llm_available
            ? 'No language model is configured on this server, so chat messages are not sent to any outside service.'
            : 'Chat messages are sent to Groq to write replies when the natural response style is on.'}
        </p>
      </div>
      {ask && (
        <ConfirmDialog open title={actions[ask].title} body={actions[ask].body} confirmLabel={actions[ask].label}
          onConfirm={actions[ask].run} onClose={() => setAsk(null)} />
      )}
    </>
  )
}

export function AppearanceSection() {
  const { user } = useSettings()
  const { st, save } = useInstantSave()
  return (
    <>
      <SectionHeader title="Appearance" description="How recommendations are laid out." />
      <div className="space-y-6">
        <SettingsCard title="Recommendation cards" footer={<Status state={st} />}>
          <Row label="Card density" hint="Compact hides product images in chat so more results fit on screen.">
            <Segmented label="Card density" value={user.preferences.card_density ?? 'comfortable'}
              options={[{ value: 'comfortable', label: 'Comfortable' }, { value: 'compact', label: 'Compact' }]}
              onChange={v => save({ card_density: v })} />
          </Row>
        </SettingsCard>
        <SettingsCard
          title="Prices"
          description="Prices are shown in the currency of the source data: US dollars for the Amazon Toys & Games catalog and Indian rupees for the curated laptops, movies, creator gear and audio items. Recoza does not convert between them, because it has no live exchange rate and a stale one would show wrong prices."
        />
      </div>
    </>
  )
}

const METRICS = ['HR@5', 'HR@10', 'NDCG@5', 'NDCG@10', 'Comm_ILD@10', 'Latency_ms'] as const

/** One benchmark table. Bold marks the best value per column (lowest latency, highest everything else). */
function BenchTable({ rows, muted = false }: { rows: Record<string, BenchmarkMetrics>; muted?: boolean }) {
  const models = Object.entries(rows || {}).filter(([name]) => !name.startsWith('_'))
  const best = Object.fromEntries(METRICS.map(m => {
    const vals = models.map(([, v]) => v[m]).filter(x => typeof x === 'number')
    return [m, m === 'Latency_ms' ? Math.min(...vals) : Math.max(...vals)]
  }))
  return (
    <div className="-mx-5 overflow-x-auto sm:mx-0">
      <table className={`w-full min-w-[40rem] text-left text-sm ${muted ? 'opacity-80' : ''}`}>
        <thead>
          <tr className="border-b-[1.5px] border-ink font-mono text-[11px] uppercase tracking-wider text-faint">
            <th className="py-2 pl-5 pr-3 font-medium sm:pl-0">Model</th>
            {METRICS.map(m => <th key={m} className="px-2 py-2 text-right font-medium">{m === 'Latency_ms' ? 'Latency' : m.replace('_', '-')}</th>)}
          </tr>
        </thead>
        <tbody>
          {models.map(([name, v]) => {
            const ours = /proposed|ours/i.test(name)
            return (
              <tr key={name} className={`border-b border-line last:border-0 ${ours ? 'bg-app' : ''}`}>
                <td className={`py-2.5 pl-5 pr-3 sm:pl-2 ${ours ? 'font-semibold text-accent-ink' : ''}`}>{name}</td>
                {METRICS.map(m => (
                  <td key={m} className={`px-2 py-2.5 text-right font-mono text-[13px] ${!muted && v[m] === best[m] ? 'font-bold text-ink' : 'text-muted'}`}>
                    {m === 'Latency_ms' ? `${v[m] < 1 ? v[m].toFixed(2) : v[m].toFixed(1)}ms` : v[m]?.toFixed(3)}
                    {m === 'HR@10' && v['HR@10_95CI'] && (
                      <span className="block text-[10.5px] font-normal text-faint">{v['HR@10_95CI'][0].toFixed(3)}–{v['HR@10_95CI'][1].toFixed(3)}</span>
                    )}
                  </td>
                ))}
              </tr>
            )
          })}
        </tbody>
      </table>
    </div>
  )
}

export function ResearchSection() {
  const { user, account } = useSettings()
  const p = user.preferences
  const [data, setData] = useState<EvaluationData | null>(null)
  const [failed, setFailed] = useState(false)
  const load = () => { setFailed(false); fetchEvaluationBenchmarks().then(setData).catch(() => setFailed(true)) }
  useEffect(load, [])

  const params: [string, string, string][] = [
    ['Memory decay α', (p.memory_decay ?? 0.85).toFixed(2), 'assistant'],
    ['Diversity λ (MMR)', lambdaFrom(p.discovery_weight ?? 70).toFixed(2), 'assistant'],
    ['Personal relevance', `${p.relevance_weight ?? 75}%`, 'personalization'],
    ['Familiarity', `${p.familiarity_weight ?? 60}%`, 'personalization'],
    ['Results per reply', String(p.results_count ?? 4), 'assistant'],
    ['Response style', p.ai_mode === 'rule' || (account && !account.llm_available) ? 'Rule-based' : 'Natural (LLM)', 'assistant'],
  ]

  return (
    <>
      <SectionHeader title="Research & system" description="Live engine numbers, your ranking parameters and the GraphRAG-MAR evaluation." />
      <div className="space-y-6">
        <SettingsCard title="Live system" description={data?.dataset}>
          {failed ? (
            <div className="flex items-center justify-between gap-3 text-sm text-danger">
              Couldn't reach the engine.
              <button className={btnLine} onClick={load}><RefreshCw className="size-4" aria-hidden />Retry</button>
            </div>
          ) : (
            <dl className="grid grid-cols-2 gap-3 sm:grid-cols-3">
              {([
                ['Catalog items', data?.catalog_items.toLocaleString()],
                ['Graph edges', data?.graph_edges.toLocaleString()],
                ['Communities', data?.communities],
                ['Modularity Q', data?.modularity_q.toFixed(4)],
                ['Language model', account ? (account.llm_available ? 'Connected' : 'Not configured') : undefined],
                ['Sign-in', account ? ({ supabase: 'Supabase', demo: 'Demo profile', local: 'Local' } as const)[account.type] : undefined],
              ] as const).map(([k, v]) => (
                <div key={k} className="rounded-xl border-[1.5px] border-line bg-app px-4 py-3">
                  <dt className="font-mono text-[11px] uppercase tracking-wider text-faint">{k}</dt>
                  <dd className="display mt-1 text-[24px] leading-none">{v ?? <span className="inline-block h-5 w-14 rounded bg-surface-muted animate-pulse" />}</dd>
                </div>
              ))}
            </dl>
          )}
        </SettingsCard>

        <SettingsCard title="Your ranking parameters" description="What the ranker uses for your account right now.">
          {params.map(([k, v, to]) => (
            <Row key={k} label={k}>
              <span className="flex items-center gap-3">
                <span className="font-mono text-sm font-semibold">{v}</span>
                <Link to={`../${to}`} className="text-xs font-medium text-accent-ink hover:underline">Change</Link>
              </span>
            </Row>
          ))}
        </SettingsCard>

        <SettingsCard title="Benchmarks, re-run"
          description={data?.protocol?.test_users
            ? `Chronological leave-one-out on ${data.protocol.test_users} users: each user's latest purchase is ranked against 99 random products. Reproduce with backend/tests/run_offline_benchmark.py. Bold is the best in each column; the range is the 95% interval for HR@10.`
            : 'Run backend/tests/run_offline_benchmark.py to produce these.'}>
          {!data ? <div className="h-40 rounded-xl bg-surface-muted animate-pulse" aria-busy="true" /> : <BenchTable rows={data.benchmarks} />}
        </SettingsCard>

        {data?.benchmarks_full_catalog && Object.keys(data.benchmarks_full_catalog).length > 0 && (
          <SettingsCard title="Against the whole catalog" description="The stricter test: the latest purchase is ranked against every product (about 2,400), as the app actually ranks.">
            <BenchTable rows={data.benchmarks_full_catalog} />
          </SettingsCard>
        )}

        {data?.benchmarks_reported && Object.keys(data.benchmarks_reported).length > 0 && (
          <SettingsCard title="Originally reported, not reproduced"
            description="From an earlier evaluation script that isn't in the repository. The re-run above uses the same split; its scores are about half of these and show no accuracy gain from MMR, so treat these as unverified.">
            <BenchTable rows={data.benchmarks_reported} muted />
          </SettingsCard>
        )}

        <SettingsCard title="Ablation study" description="What each part of the ranker contributes, measured in the re-run by switching it off.">
          {!data ? <div className="h-32 rounded-xl bg-surface-muted animate-pulse" aria-busy="true" /> : (
            <ul className="divide-y divide-line">
              {data.ablation_study.map(a => (
                <li key={a.configuration} className="flex flex-col gap-1 py-3 first:pt-0 last:pb-0 sm:flex-row sm:items-start sm:justify-between sm:gap-6">
                  <div className="min-w-0">
                    <p className="text-sm font-semibold">{a.configuration}</p>
                    <p className="mt-0.5 text-xs text-faint leading-relaxed">{a.description}</p>
                  </div>
                  <p className="shrink-0 font-mono text-[12px] text-muted sm:text-right">
                    HR@10 {a.hr_10.toFixed(3)} · ILD {a.comm_ild_10.toFixed(3)}
                    {a.diversity_delta && a.diversity_delta !== 'N/A' && (
                      <span className={`ml-2 font-semibold ${a.diversity_delta.startsWith('-') ? 'text-danger' : 'text-stamp'}`}>{a.diversity_delta}</span>
                    )}
                  </p>
                </li>
              ))}
            </ul>
          )}
        </SettingsCard>

        {data && data.key_takeaways.length > 0 && (
          <ul className="space-y-2 text-sm text-muted">
            {data.key_takeaways.map(k => <li key={k} className="flex gap-2"><Check className="mt-0.5 size-4 shrink-0 text-stamp" aria-hidden />{k}</li>)}
          </ul>
        )}
      </div>
    </>
  )
}
