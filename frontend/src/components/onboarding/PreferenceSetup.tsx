import { useState } from 'react'
import { ArrowRight, Check } from 'lucide-react'
import { motion } from 'motion/react'
import type { UserProfile } from '../../types'
import { saveUserPreferences } from '../../api'
import { INTERESTS } from '../../app/interests'
import { Logo } from '../../landing/Nav'
import { buttonClass } from '../../landing/motion'

interface PreferenceSetupProps {
  user: UserProfile
  onComplete: (updatedUser: UserProfile) => void
  onSkip: () => void
}

// A typical toy spend, saved as the price ceiling used when a chat names no budget (USD catalog).
const BUDGETS = [
  { label: 'Under $25', max: 25 },
  { label: '$25 to $50', max: 50 },
  { label: '$50 to $100', max: 100 },
  { label: 'More than $100', max: 250 },
]

/** First-run setup: two quick questions. Ranking sliders stay in Settings → Personalization. */
export function PreferenceSetup({ user, onComplete, onSkip }: PreferenceSetupProps) {
  const [interests, setInterests] = useState<string[]>(user.preferences?.interests ?? [])
  const [budget, setBudget] = useState<number | null>(null)
  const [saving, setSaving] = useState(false)
  const [error, setError] = useState('')
  const firstName = (user.name || '').split(' ')[0]

  const toggle = (id: string) => setInterests(list => (list.includes(id) ? list.filter(x => x !== id) : [...list, id]))

  const save = async () => {
    setSaving(true); setError('')
    try {
      const res = await saveUserPreferences(user.user_id, { interests, ...(budget ? { price_range: [0, budget] as [number, number] } : {}) })
      onComplete(res.user)
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Could not save. Try again, or skip for now.')
    } finally { setSaving(false) }
  }

  return (
    <div className="min-h-dvh px-4 pb-16 pt-6 md:px-8">
      <div className="mx-auto max-w-3xl">
        <div className="flex items-center justify-between">
          <Logo />
          <button onClick={onSkip} className="text-[14px] font-medium text-muted hover:text-ink cursor-pointer">Skip for now</button>
        </div>

        <motion.header initial={{ opacity: 0, y: 12 }} animate={{ opacity: 1, y: 0 }} className="mt-10 md:mt-14">
          <p className="eyebrow">Welcome{firstName ? `, ${firstName}` : ''}</p>
          <h1 className="display mt-2 text-[44px] leading-[0.95] md:text-[64px]">Two quick <span className="hl">questions</span></h1>
          <p className="mt-3 max-w-xl text-[15px] text-muted">So your first recommendations already fit. You can change both any time in Settings.</p>
        </motion.header>

        <section className="mt-10" aria-labelledby="q-interests">
          <h2 id="q-interests" className="label-cond text-[22px]"><span className="text-accent">1.</span> What are they into?</h2>
          <p className="mt-1 text-[14px] text-muted">Pick as many as you like.</p>
          <div className="mt-4 grid gap-3 sm:grid-cols-2">
            {INTERESTS.map(({ id, desc }, i) => {
              const on = interests.includes(id)
              return (
                <motion.button key={id} type="button" aria-pressed={on} onClick={() => toggle(id)}
                  initial={{ opacity: 0, y: 10 }} animate={{ opacity: 1, y: 0 }} transition={{ delay: 0.05 + i * 0.03 }}
                  className={`flex items-start gap-3 rounded-xl border-[1.5px] p-4 text-left transition-[border-color,box-shadow,transform] duration-150 cursor-pointer ${
                    on ? 'border-ink bg-surface shadow-[3px_4px_0_var(--hard)] -translate-y-px' : 'border-line bg-surface hover:border-ink/50'}`}>
                  <span className="min-w-0 flex-1">
                    <span className="label-cond block text-[17px]">{id}</span>
                    <span className="mt-0.5 block text-[13px] text-muted">{desc}</span>
                  </span>
                  <span className={`grid size-6 shrink-0 place-items-center rounded-md border-2 transition-colors ${on ? 'border-ink bg-accent text-paper' : 'border-line'}`} aria-hidden>
                    {on && <Check className="size-3.5" strokeWidth={3} />}
                  </span>
                </motion.button>
              )
            })}
          </div>
        </section>

        <section className="mt-10" aria-labelledby="q-budget">
          <h2 id="q-budget" className="label-cond text-[22px]"><span className="text-accent">2.</span> What do you usually spend on a toy?</h2>
          <p className="mt-1 text-[14px] text-muted">Used when you don't mention a budget in chat.</p>
          <div role="radiogroup" aria-labelledby="q-budget" className="mt-4 flex flex-wrap gap-2">
            {BUDGETS.map(b => (
              <button key={b.max} type="button" role="radio" aria-checked={budget === b.max} onClick={() => setBudget(budget === b.max ? null : b.max)}
                className={`rounded-full border-[1.5px] px-4 py-2 text-[14px] font-medium transition-colors cursor-pointer ${
                  budget === b.max ? 'border-ink bg-ink text-paper' : 'border-line bg-surface hover:border-ink'}`}>
                {b.label}
              </button>
            ))}
          </div>
        </section>

        <div className="mt-12 flex flex-wrap items-center justify-between gap-4 border-t-[1.5px] border-line pt-6">
          <p className="text-[14px] text-muted">
            {interests.length ? `${interests.length} interest${interests.length > 1 ? 's' : ''} picked` : 'Nothing picked yet: that’s fine too.'}
          </p>
          <div className="flex items-center gap-3">
            {error && <p role="alert" className="text-[13px] text-danger">{error}</p>}
            <button onClick={save} disabled={saving} className={buttonClass('primary', 'lg')}>
              {saving ? 'Saving…' : <>Start exploring <ArrowRight className="size-4" aria-hidden /></>}
            </button>
          </div>
        </div>
      </div>
    </div>
  )
}
export default PreferenceSetup
