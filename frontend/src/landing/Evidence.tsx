import { useEffect, useState } from 'react'
import { fetchEvaluationBenchmarks } from '../api'
import type { EvaluationData } from '../types'
import { Eyebrow, H2, Lead, Reveal, Section } from './ui'

const METRICS = ['HR@5', 'HR@10', 'NDCG@5', 'NDCG@10', 'Comm_ILD@10'] as const
const PROPOSED = 'GraphRAG-MAR (Proposed)'

const CAVEATS = [
  'Offline, chronological leave-one-out on Amazon Toys & Games (9,514 interactions). The extra domains are not part of it.',
  'HR@5 is lower than the CG-MAR base (0.145 vs 0.155). The gains are at 10 results and in diversity.',
  'The benchmark run used MMR λ = 0.70; the running engine uses λ = 0.65.',
  'The script that produced these numbers is not in the repository yet, so they have not been re-run independently. No significance test has been done.',
]

export function Evidence() {
  const [data, setData] = useState<EvaluationData | null>(null)
  const [failed, setFailed] = useState(false)
  useEffect(() => { fetchEvaluationBenchmarks().then(setData).catch(() => setFailed(true)) }, [])

  const rows = data ? Object.entries(data.benchmarks) : []
  const best = (m: string) => Math.max(...rows.map(([, v]) => v[m as keyof typeof v] as number))

  return (
    <Section id="evidence" tone="surface">
      <Eyebrow>Evidence</Eyebrow>
      <H2 className="max-w-3xl">The numbers, including the ones that did not go our way</H2>
      <Lead>
        Compared with popularity, item-based collaborative filtering and the CG-MAR base it extends.
        Comm-ILD@10 measures how many different graph communities the top 10 results span.
      </Lead>

      <Reveal className="mt-10 overflow-x-auto rounded-xl border border-line bg-app">
        {failed && <p className="p-6 text-sm text-stamp">Could not load <code className="font-mono">/api/evaluate</code>. Is the backend running?</p>}
        {!data && !failed && <div className="h-56 animate-pulse bg-surface-muted/60" aria-label="Loading benchmarks" />}
        {data && (
          <table className="w-full text-sm">
            <caption className="sr-only">Offline benchmark results</caption>
            <thead>
              <tr className="border-b border-line text-left">
                <th scope="col" className="px-5 py-3 font-medium text-muted">Model</th>
                {METRICS.map(m => <th key={m} scope="col" className="px-5 py-3 font-mono text-xs font-medium text-muted text-right">{m.replace('_', '-')}</th>)}
              </tr>
            </thead>
            <tbody className="divide-y divide-line">
              {rows.map(([name, v]) => (
                <tr key={name} className={name === PROPOSED ? 'bg-brand-soft/60' : ''}>
                  <th scope="row" className={`px-5 py-3 text-left font-medium ${name === PROPOSED ? 'text-brand-strong' : 'text-ink'}`}>{name}</th>
                  {METRICS.map(m => {
                    const val = v[m]
                    return (
                      <td key={m} className={`px-5 py-3 text-right font-mono ${val === best(m) ? 'font-semibold text-ink' : 'text-muted'}`}>
                        {val.toFixed(4)}
                      </td>
                    )
                  })}
                </tr>
              ))}
            </tbody>
          </table>
        )}
      </Reveal>

      {data && data.ablation_study?.length > 0 && (
        <Reveal className="mt-8">
          <h3 className="font-display text-xl font-semibold tracking-tight">What each part contributes (ablation)</h3>
          <ul className="mt-4 grid gap-3 sm:grid-cols-2">
            {data.ablation_study.map(a => (
              <li key={a.configuration} className="rounded-lg border border-line bg-app p-4">
                <p className="text-sm font-semibold text-ink">{a.configuration}</p>
                <p className="mt-1 font-mono text-xs text-muted">HR@10 {a.hr_10} · NDCG@10 {a.ndcg_10} · ILD {a.comm_ild_10}</p>
                <p className="mt-2 text-sm text-muted leading-relaxed">{a.description}</p>
              </li>
            ))}
          </ul>
        </Reveal>
      )}

      <Reveal className="mt-8 rounded-xl border border-stamp-line bg-stamp-soft/60 p-6">
        <h3 className="font-semibold text-stamp">Read these with care</h3>
        <ul className="mt-3 space-y-2 list-disc pl-5 text-sm text-muted leading-relaxed">
          {CAVEATS.map(c => <li key={c}>{c}</li>)}
        </ul>
      </Reveal>
    </Section>
  )
}
