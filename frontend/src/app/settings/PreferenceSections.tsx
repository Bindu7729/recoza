import { useState } from 'react'
import { useNavigate } from 'react-router'
import { Download } from 'lucide-react'
import { clearChatHistory, clearSavedItems, exportMyData, resetMemory } from '../../api'
import type { UserPreferences } from '../../types'
import { MyPreferencesView } from '../../components/preferences/MyPreferencesView'
import { SettingsModal as ResearchView } from '../../components/modals/SettingsModal'
import { useAuth } from '../auth'
import { useSettings } from './SettingsLayout'
import { ConfirmDialog, Row, SectionHeader, Segmented, SettingsCard, Status, Toggle, btnDanger, btnDark, btnLine } from './ui'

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

  return (
    <>
      <SectionHeader title="AI & recommendations" description="How the assistant answers and how results are chosen." />
      <div className="space-y-6">
        <SettingsCard title="Assistant" footer={<Status state={st} />}>
          <Row label="Response style" hint={account && !account.llm_available ? 'The LLM is not configured on this server, so replies are rule-based.' : 'The LLM only phrases replies; products always come from the graph pipeline.'}>
            <Segmented
              label="Response style" value={p.ai_mode ?? 'llm'} disabled={!!account && !account.llm_available}
              options={[{ value: 'llm', label: 'Natural (Groq LLM)' }, { value: 'rule', label: 'Fast (rule-based)' }]}
              onChange={v => save({ ai_mode: v })}
            />
          </Row>
          <Row label="Results per reply" hint='Saying "show 5" in a chat still overrides this.'>
            <Segmented label="Results per reply" value={p.results_count ?? 4}
              options={[{ value: 3, label: '3' }, { value: 4, label: '4' }, { value: 6, label: '6' }]}
              onChange={v => save({ results_count: v })} />
          </Row>
          <Row label="Search the web when the catalog has no match" hint="For phones, TVs and other products Recoza does not carry. Web results are labelled and not graph-verified." htmlFor="set-web">
            <Toggle id="set-web" checked={p.web_search ?? true} onChange={v => save({ web_search: v })} disabled={!!account && !account.llm_available} />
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

export function PersonalizationSection() {
  const { user } = useSettings()
  const { setUser } = useAuth()
  return <div className="-mx-5 sm:-mx-8 -my-8"><MyPreferencesView user={user} onUpdateUser={setUser} /></div>
}

export function PrivacySection() {
  const { user, shell } = useSettings()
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
      run: async () => { const r = await clearChatHistory(); shell.refreshSessions(); setSt({ kind: 'ok', text: `Deleted ${r.deleted} chats` }) } },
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
        <p className="text-sm text-faint">Chat messages are sent to Groq to write replies when the natural response style is on.</p>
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

export function ResearchSection() {
  const { user } = useSettings()
  const { signOut } = useAuth()
  const navigate = useNavigate()
  return <div className="-mx-5 sm:-mx-8 -my-8"><ResearchView user={user} onLogout={() => { navigate('/'); signOut() }} /></div>
}
