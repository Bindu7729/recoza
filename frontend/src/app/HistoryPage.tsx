import { useCallback, useEffect, useState } from 'react'
import { PageHeader } from './PageHeader'
import { Link, useNavigate, useParams } from 'react-router'
import { ArrowLeft, Globe, MessageSquare, MessagesSquare, MoreHorizontal, Pencil, Pin, PinOff, Search, Trash2 } from 'lucide-react'
import { deleteChatSession, fetchChatSession, fetchChatSessions, updateChatSession } from '../api'
import type { ChatSessionDetail, ChatSessionSummary } from '../types'
import { WebResults } from '../components/dashboard/WebResults'
import { EmptyState } from '../components/EmptyState'
import { buttonClass } from '../landing/motion'
import { useAuth } from './auth'
import { MenuDivider, MenuItem, Popover, useDismiss } from './menu'
import { ConfirmDialog } from './settings/ui'
import { toastError } from './toast'

/** "Today", "Yesterday", or the date. Timestamps are stored as ms (browser) or s (server). */
const dayLabel = (ts: number) => {
  const d = new Date(ts > 1e12 ? ts : ts * 1000)
  const days = Math.round((new Date().setHours(0, 0, 0, 0) - new Date(d).setHours(0, 0, 0, 0)) / 86_400_000)
  return days === 0 ? 'Today' : days === 1 ? 'Yesterday' : d.toLocaleDateString(undefined, { month: 'long', day: 'numeric' })
}

const when = (ts: number) => {
  const d = new Date(ts > 1e12 ? ts : ts * 1000) // stored as ms (browser) or s (server)
  return d.toLocaleString(undefined, { dateStyle: 'medium', timeStyle: 'short' })
}

/** One conversation in the list, with a ⋯ menu to rename, pin or delete it. */
function ChatRow({ chat, active, onRename, onTogglePin, onDelete }: {
  chat: ChatSessionSummary; active: boolean
  onRename: (title: string) => Promise<void>; onTogglePin: () => void; onDelete: () => void
}) {
  const [menu, setMenu] = useState(false)
  const [editing, setEditing] = useState(false)
  const [draft, setDraft] = useState(chat.title)
  const closeMenu = useCallback(() => setMenu(false), [])
  const ref = useDismiss<HTMLLIElement>(menu, closeMenu)

  const commit = async () => {
    const title = draft.trim()
    setEditing(false)
    if (title && title !== chat.title) await onRename(title).catch(() => setDraft(chat.title))
    else setDraft(chat.title)
  }

  if (editing) {
    return (
      <li>
        <input
          autoFocus value={draft} maxLength={80} aria-label="Conversation name"
          onChange={e => setDraft(e.target.value)} onBlur={commit}
          onKeyDown={e => {
            if (e.key === 'Enter') e.currentTarget.blur()
            if (e.key === 'Escape') { setDraft(chat.title); setEditing(false) }
          }}
          className="w-full rounded-xl border-2 border-accent bg-surface px-4 py-3.5 text-[15px] font-semibold outline-none"
        />
      </li>
    )
  }

  return (
    <li ref={ref} className="group relative">
      <Link to={`/app/history/${chat.session_id}`} aria-current={active ? 'page' : undefined}
        className={`relative block rounded-xl border-[1.5px] px-4 py-3.5 pr-12 transition-colors duration-150 ${
          active ? 'border-ink bg-surface shadow-[3px_4px_0_var(--hard)]' : 'border-line bg-surface hover:border-ink/50'}`}>
        {active && <span className="absolute inset-y-3 left-0 w-1 rounded-full bg-accent" aria-hidden />}
        <span className="flex items-center gap-1.5">
          {chat.pinned && <Pin className="size-3.5 shrink-0 text-accent" aria-label="Pinned" />}
          <span className="truncate text-[15px] font-semibold">{chat.title}</span>
        </span>
        <span className="mt-0.5 block text-[12.5px] text-faint">{when(chat.updated_at)} · {chat.message_count} messages</span>
      </Link>
      <button
        type="button" onClick={() => setMenu(m => !m)} aria-haspopup="menu" aria-expanded={menu} aria-label={`Options for ${chat.title}`}
        className={`absolute right-2.5 top-1/2 grid size-8 -translate-y-1/2 place-items-center rounded-lg text-muted transition-[opacity,background-color] duration-150 hover:bg-surface-muted hover:text-ink cursor-pointer focus-visible:opacity-100 ${
          menu ? 'bg-surface-muted opacity-100' : 'opacity-0 group-hover:opacity-100 max-lg:opacity-100'}`}
      >
        <MoreHorizontal className="size-4" />
      </button>
      <Popover open={menu} className="right-0 top-full mt-1 origin-top-right">
        <MenuItem icon={Pencil} onClick={() => { setMenu(false); setDraft(chat.title); setEditing(true) }}>Rename</MenuItem>
        <MenuItem icon={chat.pinned ? PinOff : Pin} onClick={() => { setMenu(false); onTogglePin() }}>{chat.pinned ? 'Unpin' : 'Pin to top'}</MenuItem>
        <MenuDivider />
        <MenuItem icon={Trash2} danger onClick={() => { setMenu(false); onDelete() }}>Delete</MenuItem>
      </Popover>
    </li>
  )
}

/** /app/history and /app/history/:sessionId: every saved conversation, readable in full, with links. */
export function HistoryPage() {
  const { user } = useAuth()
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

  const chatsChanged = () => window.dispatchEvent(new Event('recoza:chats')) // the sidebar's recent-chats list follows
  const deleteSession = async (id: string) => {
    await deleteChatSession(user.user_id, id)
    load(); chatsChanged()
    if (id === sessionId) navigate('/app/history')
  }
  const renameSession = async (id: string, title: string) => {
    const r = await updateChatSession(id, { title })
    chatsChanged()
    setSessions(list => list && list.map(x => x.session_id === id ? { ...x, title: r.title } : x))
    setDetail(d => d && d.session_id === id ? { ...d, title: r.title } : d)
  }
  const togglePin = async (chat: ChatSessionSummary) => {
    await updateChatSession(chat.session_id, { pinned: !chat.pinned }).catch(() => toastError('Could not pin that chat. Try again.'))
    load() // the server orders the list: pinned first, then newest
    chatsChanged()
  }
  const row = (s: ChatSessionSummary) => (
    <ChatRow key={s.session_id} chat={s} active={s.session_id === sessionId}
      onRename={title => renameSession(s.session_id, title)} onTogglePin={() => togglePin(s)} onDelete={() => setPendingDelete(s)} />
  )
  const pinned = visible.filter(s => s.pinned)
  const rest = visible.filter(s => !s.pinned)
  const groupLabel = (text: string) => <p className="eyebrow px-1 pb-2 pt-1">{text}</p>
  // Unpinned chats by day, newest first (the server already sorts them).
  const byDay = rest.reduce<[string, ChatSessionSummary[]][]>((out, s) => {
    const label = dayLabel(s.updated_at)
    const last = out[out.length - 1]
    if (last && last[0] === label) last[1].push(s)
    else out.push([label, [s]])
    return out
  }, [])

  return (
    <div className="mx-auto max-w-6xl px-4 md:px-8 pt-6 pb-12 md:pt-10">
      <PageHeader eyebrow="Your conversations" title="History">
        Every conversation is saved on the server as it happens, including web results and their links.
      </PageHeader>

      <div className="grid gap-6 lg:grid-cols-[20rem_1fr]">
        {/* List (hidden on small screens while reading a transcript) */}
        <section className={`${sessionId ? 'hidden lg:block' : ''}`} aria-label="Conversations">
          <label className="relative block mb-4">
            <span className="sr-only">Search conversations</span>
            <Search className="size-4 text-faint absolute left-3 top-1/2 -translate-y-1/2" aria-hidden />
            <input value={query} onChange={e => setQuery(e.target.value)} placeholder="Search conversations"
              className="w-full rounded-xl border-[1.5px] border-line bg-surface pl-9 pr-3 py-2.5 text-[14px] outline-none transition-colors placeholder:text-faint hover:border-ink/40 focus:border-ink" />
          </label>
          {sessions === null ? (
            <div className="space-y-2" aria-busy="true">{[0, 1, 2].map(i => <div key={i} className="h-16 rounded-lg bg-surface-muted animate-pulse" />)}</div>
          ) : visible.length === 0 ? (
            sessions.length
              ? <p className="px-1 py-6 text-sm text-faint">No conversations match “{query}”.</p>
              : <EmptyState icon={MessagesSquare} title="No conversations yet" action="Start a chat" onAction={() => navigate('/app/chat')}>
                  Your chats are saved here as you go, so you can pick one up later.
                </EmptyState>
          ) : (
            <div className="space-y-5">
              {pinned.length > 0 && <div>{groupLabel('Pinned')}<ul className="space-y-2.5">{pinned.map(row)}</ul></div>}
              {byDay.map(([label, list]) => <div key={label}>{groupLabel(label)}<ul className="space-y-2.5">{list.map(row)}</ul></div>)}
            </div>
          )}
        </section>

        {/* Transcript */}
        <section className={`${sessionId ? '' : 'hidden lg:block'} min-w-0`} aria-label="Transcript">
          {!sessionId ? (
            <div className="grid h-full min-h-60 place-items-center rounded-2xl border-[1.5px] border-dashed border-line text-sm text-faint">
              Pick a conversation to read it here.
            </div>
          ) : !detail ? (
            <div className="h-60 rounded-2xl bg-surface-muted animate-pulse" aria-busy="true" />
          ) : (
            <article className="brut rounded-2xl bg-surface">
              <div className="flex flex-wrap items-center gap-3 border-b-[2.4px] border-ink px-5 py-4 sm:px-6">
                <Link to="/app/history" className="lg:hidden p-1 -ml-1 text-muted" aria-label="Back to conversations"><ArrowLeft className="size-4" /></Link>
                <div className="min-w-0 flex-1">
                  <h2 className="display truncate text-[26px] leading-tight">{detail.title}</h2>
                  <p className="text-xs text-faint">Started {when(detail.created_at)}</p>
                </div>
                <Link to={`/app/chat/${detail.session_id}`} className={buttonClass('primary', 'sm')}>
                  <MessageSquare className="size-4" aria-hidden /> Continue chat
                </Link>
              </div>
              <ol className="divide-y divide-line">
                {/* The opening greeting is stored with each chat but says nothing; leave it out of the transcript. */}
                {detail.messages.filter(m => m.id !== 'welcome' && (m.text || m.items?.length || m.web_results?.length)).map(m => (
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
                            <Link to={`/app/items/${encodeURIComponent(it.item_id)}`} className="block truncate rounded-lg border-[1.5px] border-line bg-app px-3 py-2 text-sm transition-colors hover:border-ink" title={it.title}>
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
