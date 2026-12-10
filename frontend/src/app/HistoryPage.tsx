import { useEffect, useState } from 'react'
import { Link, useNavigate, useParams } from 'react-router'
import { ArrowLeft, Globe, MessageSquare, Search, Trash2 } from 'lucide-react'
import { deleteChatSession, fetchChatSession, fetchChatSessions } from '../api'
import type { ChatSessionDetail, ChatSessionSummary } from '../types'
import { WebResults } from '../components/dashboard/WebResults'
import { useAuth } from './auth'
import { useShell } from './AppShell'
import { ConfirmDialog } from './settings/ui'

const when = (ts: number) => {
  const d = new Date(ts > 1e12 ? ts : ts * 1000) // stored as ms (browser) or s (server)
  return d.toLocaleString(undefined, { dateStyle: 'medium', timeStyle: 'short' })
}

/** /app/history and /app/history/:sessionId: every saved conversation, readable in full, with links. */
export function HistoryPage() {
  const { user } = useAuth()
  const shell = useShell()
  const { sessionId } = useParams()
  const navigate = useNavigate()
  const [sessions, setSessions] = useState<ChatSessionSummary[] | null>(null)
  const [detail, setDetail] = useState<ChatSessionDetail | null>(null)
  const [query, setQuery] = useState('')
  const [pendingDelete, setPendingDelete] = useState<ChatSessionSummary | null>(null)

  const load = () => user && fetchChatSessions(user.user_id).then(setSessions).catch(() => setSessions([]))
  useEffect(() => { load() }, [user])
  useEffect(() => {
    setDetail(null)
    if (user && sessionId) fetchChatSession(user.user_id, sessionId).then(setDetail).catch(() => setDetail(null))
  }, [user, sessionId])

  if (!user) return null
  const visible = (sessions || []).filter(s => s.title.toLowerCase().includes(query.toLowerCase()))

  const deleteSession = async (id: string) => {
    await deleteChatSession(user.user_id, id)
    shell.refreshSessions()
    load()
    if (id === sessionId) navigate('/app/history')
  }

  return (
    <div className="mx-auto max-w-6xl px-5 sm:px-8 py-8">
      <header className="mb-6">
        <h1 className="text-2xl font-semibold">History</h1>
        <p className="mt-1 text-muted">Every conversation is saved on the server as it happens, including web results and their links.</p>
      </header>

      <div className="grid gap-6 lg:grid-cols-[20rem_1fr]">
        {/* List (hidden on small screens while reading a transcript) */}
        <section className={`${sessionId ? 'hidden lg:block' : ''}`} aria-label="Conversations">
          <label className="relative block mb-3">
            <span className="sr-only">Search conversations</span>
            <Search className="size-4 text-faint absolute left-3 top-1/2 -translate-y-1/2" aria-hidden />
            <input value={query} onChange={e => setQuery(e.target.value)} placeholder="Search conversations"
              className="w-full rounded-lg border border-line bg-surface pl-9 pr-3 py-2 text-sm placeholder:text-faint focus:outline-2 focus:outline-brand" />
          </label>
          {sessions === null ? (
            <div className="space-y-2" aria-busy="true">{[0, 1, 2].map(i => <div key={i} className="h-16 rounded-lg bg-surface-muted animate-pulse" />)}</div>
          ) : visible.length === 0 ? (
            <p className="rounded-lg border border-dashed border-line px-4 py-8 text-center text-sm text-faint">
              {sessions.length ? 'No matching conversations.' : 'No conversations yet.'}{' '}
              {!sessions.length && <Link to="/app/chat" className="text-brand font-medium hover:underline">Start one</Link>}
            </p>
          ) : (
            <ul className="space-y-1.5">
              {visible.map(s => (
                <li key={s.session_id} className="group relative">
                  <Link to={`/app/history/${s.session_id}`}
                    className={`block rounded-lg border px-3 py-2.5 pr-9 transition-colors ${s.session_id === sessionId ? 'border-brand/40 bg-brand-soft/60' : 'border-line bg-surface hover:bg-surface-muted/60'}`}>
                    <span className="block truncate text-sm font-medium">{s.title}</span>
                    <span className="block text-xs text-faint">{when(s.updated_at)} · {s.message_count} messages</span>
                  </Link>
                  <button onClick={() => setPendingDelete(s)} aria-label={`Delete ${s.title}`}
                    className="absolute right-2 top-1/2 -translate-y-1/2 p-1 rounded text-faint opacity-0 group-hover:opacity-100 focus:opacity-100 hover:text-rose-700 cursor-pointer">
                    <Trash2 className="size-4" />
                  </button>
                </li>
              ))}
            </ul>
          )}
        </section>

        {/* Transcript */}
        <section className={`${sessionId ? '' : 'hidden lg:block'} min-w-0`} aria-label="Transcript">
          {!sessionId ? (
            <div className="h-full min-h-60 grid place-items-center rounded-xl border border-dashed border-line text-sm text-faint">
              Select a conversation to read it.
            </div>
          ) : !detail ? (
            <div className="h-60 rounded-xl bg-surface-muted animate-pulse" aria-busy="true" />
          ) : (
            <article className="rounded-xl border border-line bg-surface shadow-e1">
              <div className="flex flex-wrap items-center gap-3 border-b border-line px-5 py-4">
                <Link to="/app/history" className="lg:hidden p-1 -ml-1 text-muted" aria-label="Back to conversations"><ArrowLeft className="size-4" /></Link>
                <div className="min-w-0 flex-1">
                  <h2 className="truncate text-base font-semibold">{detail.title}</h2>
                  <p className="text-xs text-faint">Started {when(detail.created_at)}</p>
                </div>
                <Link to={`/app/chat/${detail.session_id}`} className="inline-flex items-center gap-1.5 rounded-md bg-ink px-3 py-1.5 text-sm font-semibold text-surface hover:bg-ink-hover">
                  <MessageSquare className="size-4" aria-hidden /> Continue chat
                </Link>
              </div>
              <ol className="divide-y divide-line">
                {detail.messages.filter(m => m.text || m.items?.length || m.web_results?.length).map(m => (
                  <li key={m.id} className={`px-5 py-4 ${m.sender === 'user' ? 'bg-app/60' : ''}`}>
                    <p className="text-xs font-semibold text-faint mb-1 flex items-center gap-1.5">
                      {m.sender === 'user' ? 'You' : 'Recoza'}
                      {m.mode === 'web' && <span className="inline-flex items-center gap-1 rounded border border-stamp-line bg-stamp-soft px-1.5 text-stamp"><Globe className="size-3" aria-hidden />web search</span>}
                      <span className="font-normal">· {when(m.timestamp)}</span>
                    </p>
                    <p className="whitespace-pre-wrap text-sm leading-relaxed">{m.text.replace(/\*\*/g, '')}</p>
                    {m.items && m.items.length > 0 && (
                      <ul className="mt-3 grid gap-1.5 sm:grid-cols-2">
                        {m.items.map(it => (
                          <li key={it.item_id}>
                            <Link to={`/app/items/${encodeURIComponent(it.item_id)}`} className="block truncate rounded-md border border-line bg-app px-3 py-2 text-sm hover:border-brand/40" title={it.title}>
                              {it.title}
                              <span className="ml-1 text-xs text-faint">{it.price_formatted && it.price != null ? it.price_formatted : ''}</span>
                            </Link>
                          </li>
                        ))}
                      </ul>
                    )}
                    {m.web_results && m.web_results.length > 0 && (
                      <div className="mt-2"><WebResults results={m.web_results} sources={m.web_sources} verify /></div>
                    )}
                  </li>
                ))}
              </ol>
            </article>
          )}
        </section>
      </div>
      <ConfirmDialog
        open={!!pendingDelete}
        title="Delete this chat?"
        body={<>“{pendingDelete?.title}” and all its messages will be permanently deleted. This cannot be undone.</>}
        confirmLabel="Delete"
        onConfirm={async () => { if (pendingDelete) await deleteSession(pendingDelete.session_id) }}
        onClose={() => setPendingDelete(null)}
      />
    </div>
  )
}
