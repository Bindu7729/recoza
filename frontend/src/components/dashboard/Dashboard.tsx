import React, { useState, useEffect, useRef } from 'react'
import { Link } from 'react-router'
import { motion } from 'motion/react'
import { buttonClass } from '../../landing/motion'
import {
  Send,
  Plus,
  Sparkles,
  Menu,
  X,
  Check,
  Laptop,
  Film,
  Camera,
  Dices,
  ArrowUpRight,
  Copy,
  RotateCcw,
  Square,
  ArrowLeft,
  GitCompareArrows
} from 'lucide-react'
import {
  UserProfile,
  ChatMessage,
  Item
} from '../../types'
import {
  submitFeedback,
  toggleSavedItem,
  fetchChatSession,
  saveChatSession,
  streamChat,
  removeChatConstraint
} from '../../api'
import type { ChatConstraints } from '../../types'
import { WebResults } from './WebResults'
import { ProductImage } from '../../landing/kit'
import { ProductPlaceholder } from '../ProductPlaceholder'
import { toast, toastError } from '../../app/toast'
import { ProductCard } from './ProductCard'
import { CompareView } from './CompareView'

interface DashboardProps {
  user: UserProfile
  /** Chat id from the URL (/app/chat/:sessionId); undefined means a new chat. */
  sessionId?: string
  initialPrompt?: string
  onClearInitialPrompt?: () => void
  /** Product (catalog id) the prompt is about: the server answers about that exact product ("Ask about it in chat"). */
  initialAboutItemId?: string
  /** True when this account already has saved chats: the greeting says "Welcome back" only then. */
  returning?: boolean
  onSessionCreated: (sessionId: string) => void
  onNewChat: () => void
  /** Saved items live in the app shell (one request, shared by every page); the chat only reads and updates them. */
  savedItemIds: Set<string>
  onSavedChange: (itemId: string, saved: boolean) => void
  onOpenItemDetail: (item: Item) => void
  onOpenMobileNav: () => void
}

const DOMAIN_CHIP: Record<string, string> = {
  toys: 'Toys', games: 'Games & puzzles', laptops: 'Laptops', movies: 'Movies', photography: 'Creator gear', audio_tech: 'Audio & tech'
}

function chipsFrom(c?: ChatConstraints): { key: string; label: string; value?: string }[] {
  if (!c) return []
  const chips: { key: string; label: string; value?: string }[] = []
  if (c.domain_type) chips.push({ key: 'domain_type', label: DOMAIN_CHIP[c.domain_type] || c.domain_type })
  if (c.category) chips.push({ key: 'category', label: c.category })
  if (c.is_educational) chips.push({ key: 'is_educational', label: 'Educational' })
  if (c.is_building) chips.push({ key: 'is_building', label: 'Building' })
  if (c.max_budget) {
    const inr = (c.budget_currency ?? (c.max_budget >= 1000 ? 'INR' : 'USD')) === 'INR'
    chips.push({ key: 'max_budget', label: inr ? `≤ ₹${Math.round(c.max_budget).toLocaleString('en-IN')}` : `≤ $${c.max_budget}` })
  }
  if (c.min_rating) chips.push({ key: 'min_rating', label: `★ ${c.min_rating}+` })
  if (c.target_audience) chips.push({ key: 'target_audience', label: c.target_audience })
  for (const ex of c.exclusions || []) chips.push({ key: 'exclusion', label: `no ${ex}`, value: ex })
  return chips
}

export const STARTERS = [
  { icon: Laptop, label: 'A laptop for coding', prompt: 'Recommend a lightweight laptop for programming under ₹70,000' },
  { icon: Film, label: 'Something to watch', prompt: 'Suggest a sci-fi movie like Interstellar' },
  { icon: Camera, label: 'A gift idea', prompt: 'Recommend a useful gift for someone who loves photography' },
  { icon: Dices, label: 'Game night', prompt: 'Cooperative family board games & tabletop strategy' },
]

/** The server removes at most this many replaced messages when it saves a retried exchange. */
const MAX_SERVER_REPLACES = 10

/** First message of a chat. It never lists what the catalog covers: the starter cards on the fresh screen do that. */
const welcomeText = (name: string, returning: boolean) => {
  const first = (name || '').trim().split(' ')[0] || 'there'
  return returning
    ? `Welcome back, ${first}. What are you looking for today? Tell me who it's for and roughly what you want to spend.`
    : `Hi ${first}. Tell me what you're looking for: who it's for, what they like and roughly what you want to spend.`
}

export const Dashboard: React.FC<DashboardProps> = ({
  user,
  sessionId,
  initialPrompt,
  initialAboutItemId,
  returning = false,
  onClearInitialPrompt,
  onSessionCreated,
  onNewChat,
  savedItemIds,
  onSavedChange,
  onOpenItemDetail,
  onOpenMobileNav
}) => {
  // Navigation & UI state

  // Chat session state
  const [currentSessionId, setCurrentSessionId] = useState<string>(() => sessionId || `sess_${Date.now()}`)
  const [sessionTitle, setSessionTitle] = useState<string>('New Recommendation Chat')

  // Messages state
  const [messages, setMessages] = useState<ChatMessage[]>([
    {
      id: 'welcome',
      sender: 'assistant',
      text: welcomeText(user.name, returning),
      timestamp: Date.now()
    }
  ])
  const [input, setInput] = useState('')
  const [loading, setLoading] = useState(false)
  const [statusText, setStatusText] = useState('')
  const feedRef = useRef<HTMLDivElement>(null)

  const [feedbackGiven, setFeedbackGiven] = useState<Record<string, 'like' | 'dislike'>>({})

  // Dislike reason modal state
  const [dislikeModalItem, setDislikeModalItem] = useState<Item | null>(null)
  const [dislikeReason, setDislikeReason] = useState<string>('outside_budget')
  const [dislikeNote, setDislikeNote] = useState<string>('')

  // Picks chosen for the side-by-side comparison (max 3), and whether it is on screen.
  const [compareIds, setCompareIds] = useState<string[]>([])
  const [comparing, setComparing] = useState(false)
  useEffect(() => { setCompareIds([]); setComparing(false) }, [currentSessionId])

  // Keep the newest message in view by scrolling the feed itself. (scrollIntoView on a marker at the bottom also
  // scrolls every ancestor, and on a fresh chat it pushed the starter heading behind the header.) A fresh chat has
  // nothing to follow, so it stays at the top.
  const freshRef = useRef(false)
  const scrollToBottom = () => {
    const el = feedRef.current
    if (!el) return
    if (freshRef.current) { el.scrollTo({ top: 0 }); return }
    el.scrollTo({ top: el.scrollHeight, behavior: 'smooth' })
  }

  useEffect(() => {
    scrollToBottom()
  }, [messages, loading])

  // Start a new chat session
  const handleNewChat = () => {
    const newId = `sess_${Date.now()}`
    loadedSessionRef.current = null
    setCurrentSessionId(newId)
    setSessionTitle('New Recommendation Chat')
    setMessages([
      {
        id: 'welcome',
        sender: 'assistant',
        text: welcomeText(user.name, true),
        timestamp: Date.now()
      }
    ])
  }

  // Follow the URL: open the chat it names, or reset when the user starts a new one.
  // loadedSessionRef = the saved chat whose messages are on screen (null for an unsaved new chat).
  const loadedSessionRef = useRef<string | null>(null)
  useEffect(() => {
    if (sessionId && sessionId !== loadedSessionRef.current) {
      handleSelectSession(sessionId)
    } else if (!sessionId && messages.some(m => m.sender === 'user')) {
      handleNewChat()
    }
  }, [sessionId])

  // Switch to existing chat session
  const handleSelectSession = async (sessId: string) => {
    try {
      setLoading(true)
      const detail = await fetchChatSession(user.user_id, sessId)
      loadedSessionRef.current = detail.session_id
      setCurrentSessionId(detail.session_id)
      setSessionTitle(detail.title || 'Recommendation Chat')
      setMessages(detail.messages || [])
    } catch (err) {
      console.error('Failed to load session detail:', err)
      toastError('Could not open that chat. Try again.')
    } finally {
      setLoading(false)
    }
  }


  // A tab left in the background can fall behind: another tab (or the server) may have saved newer turns to this chat.
  // When the tab is shown again, pull those in so what's on screen matches History. It never replaces anything while
  // a reply is streaming, or while this tab holds messages the server hasn't stored yet (the next save merges those).
  const busyRef = useRef(false)
  busyRef.current = loading
  const messagesRef = useRef(messages)
  messagesRef.current = messages
  useEffect(() => {
    const refreshFromServer = async () => {
      const id = loadedSessionRef.current
      if (document.visibilityState !== 'visible' || !id || busyRef.current) return
      try {
        const detail = await fetchChatSession(user.user_id, id)
        if (busyRef.current || loadedSessionRef.current !== id) return
        const server = detail.messages || []
        const serverIds = new Set(server.map(m => m.id))
        const local = messagesRef.current
        if (local.some(m => !serverIds.has(m.id)) || server.length === local.length) return
        setMessages(server)
        if (detail.title) setSessionTitle(detail.title)
      } catch { /* offline, or the chat was deleted in another tab: keep what is on screen */ }
    }
    document.addEventListener('visibilitychange', refreshFromServer)
    window.addEventListener('focus', refreshFromServer)
    return () => {
      document.removeEventListener('visibilitychange', refreshFromServer)
      window.removeEventListener('focus', refreshFromServer)
    }
  }, [user.user_id])

  /** `removeIds`: messages of a retried exchange to delete. The save never removes anything else. */
  const persistSession = (history: ChatMessage[], title: string, removeIds: string[] = []) => {
    const savedId = currentSessionId
    saveChatSession({
      user_id: user.user_id, session_id: savedId, title, messages: history.map(({ streaming, ...m }) => m),
      remove_ids: removeIds.length ? removeIds : undefined
    })
      .then(() => {
        if (sessionId !== savedId) {
          loadedSessionRef.current = savedId // already on screen; don't reload it when the URL updates
          onSessionCreated(savedId)
        }
      })
      .catch(err => { console.error('Failed to save chat session:', err); toastError('This chat could not be saved to History.') })
  }

  // Remove one active constraint chip and show the refreshed results.
  const handleRemoveConstraint = async (key: string, value?: string) => {
    if (loading) return
    setLoading(true)
    try {
      const res = await removeChatConstraint({ user_id: user.user_id, session_id: currentSessionId, key, value })
      const botMsg: ChatMessage = {
        id: `b_${Date.now()}`, sender: 'assistant', text: res.reply, items: res.items, timestamp: Date.now(),
        suggested_replies: res.suggested_replies, sources: res.sources, llm: res.llm,
        constraints: res.expired ? {} : res.extracted_constraints // expired: clear the stale chips
      }
      const history = [...messages, botMsg]
      setMessages(history)
      persistSession(history, sessionTitle)
    } catch (err) {
      console.error('Failed to remove constraint:', err)
      toastError('Could not remove that filter. Try again.')
    } finally {
      setLoading(false)
    }
  }

  // Send message
  const abortRef = useRef<AbortController | null>(null)
  const stop = () => abortRef.current?.abort()

  /** `base`: the conversation to continue from (Retry passes the history before the retried question).
   *  `replaces`: ids of the messages Retry dropped, so the saved chat drops them too. */
  const handleSend = async (textToSend?: string, base: ChatMessage[] = messages, replaces: string[] = [], aboutItemId?: string) => {
    const queryText = (textToSend || input).trim()
    if (!queryText || loading) return

    setInput('')
    const userMsg: ChatMessage = {
      id: `u_${Date.now()}`,
      sender: 'user',
      text: queryText,
      timestamp: Date.now()
    }

    const updatedMessages = [...base, userMsg]
    setMessages(updatedMessages)
    setLoading(true)

    const isNewTitle = sessionTitle === 'New Recommendation Chat' || sessionTitle === 'Recommendation Chat'
    const botId = `b_${Date.now()}`
    let draft: ChatMessage = { id: botId, sender: 'assistant', text: '', timestamp: Date.now(), streaming: true }
    let suggestedTitle = ''
    const update = (patch: Partial<ChatMessage>) => {
      draft = { ...draft, ...patch }
      setMessages(prev => prev.some(m => m.id === botId) ? prev.map(m => (m.id === botId ? draft : m)) : [...prev, draft])
    }

    const controller = new AbortController()
    abortRef.current = controller
    try {
      // Products and evidence arrive first ('meta'), then the reply text streams in.
      const done = await streamChat(
        {
          user_id: user.user_id, message: queryText, session_id: currentSessionId, signal: controller.signal,
          user_message_id: userMsg.id, reply_id: botId, replaces, about_item_id: aboutItemId
        },
        {
          meta: meta => {
            update({
              items: meta.items, suggested_replies: meta.suggested_replies, clarification_needed: meta.clarification_needed,
              sources: meta.sources, llm: meta.llm, constraints: meta.extracted_constraints,
              mode: meta.mode, web_results: meta.web_results, web_sources: meta.web_sources
            })
            if (isNewTitle && meta.title) { suggestedTitle = meta.title; setSessionTitle(meta.title) }
          },
          delta: text => update({ text: draft.text + text }),
          offTopic: () => update({ items: [] }),
          status: text => setStatusText(text)
        }
      )
      update({
        text: done.reply, llm: done.llm ?? draft.llm, streaming: false,
        items: done.items ?? draft.items, suggested_replies: done.suggested_replies?.length ? done.suggested_replies : draft.suggested_replies
      })

      const newHistory = [...updatedMessages, draft]
      const finalTitle = isNewTitle
        ? (suggestedTitle || (queryText.length > 40 ? queryText.slice(0, 40) + '…' : queryText))
        : sessionTitle
      // The server saved this exchange itself (same message ids) before it sent the final event, so a second save from
      // here would only repeat it. The browser saves only what the server cannot have: a retry that replaced more
      // messages than the server accepts. Otherwise it just follows the chat into its own URL.
      if (replaces.length > MAX_SERVER_REPLACES) persistSession(newHistory, finalTitle, replaces)
      else if (sessionId !== currentSessionId) { loadedSessionRef.current = currentSessionId; onSessionCreated(currentSessionId) }
      window.dispatchEvent(new Event('recoza:activity')) // Insights and the sidebar's chat list refresh immediately

    } catch (err) {
      if (controller.signal.aborted) {
        // Stopped: keep whatever arrived (text and/or products), marked as stopped.
        if (draft.text || draft.items?.length) {
          update({ streaming: false, stopped: true })
          persistSession([...updatedMessages, draft], sessionTitle, replaces)
        } else {
          setMessages(updatedMessages)
        }
        return
      }
      setMessages(prev => [
        ...prev.filter(m => m.id !== botId), // drop the unfinished streaming bubble
        {
          id: `err_${Date.now()}`,
          sender: 'assistant',
          text: 'I could not reach the recommendation service. Check that the backend is running, then try again.',
          timestamp: Date.now()
        }
      ])
    } finally {
      abortRef.current = null
      setLoading(false)
      setStatusText('')
    }
  }

  /** Ask the last question again: drop the last reply (and its question) and resend. */
  const retry = (assistantId: string) => {
    const at = messages.findIndex(m => m.id === assistantId)
    const qi = messages.slice(0, at).map(m => m.sender).lastIndexOf('user')
    if (qi < 0 || loading) return
    const base = messages.slice(0, qi)
    setMessages(base)
    handleSend(messages[qi].text, base, messages.slice(qi).map(m => m.id))
  }

  const [copiedId, setCopiedId] = useState<string | null>(null)
  const copy = (msg: ChatMessage) => {
    navigator.clipboard?.writeText(msg.text.replace(/\*\*/g, '')).then(() => {
      setCopiedId(msg.id)
      setTimeout(() => setCopiedId(c => (c === msg.id ? null : c)), 1500)
    }).catch(() => toastError('Could not copy to the clipboard.'))
  }
  const lastAssistantId = [...messages].reverse().find(m => m.sender === 'assistant' && m.id !== 'welcome')?.id

  // Auto-send a prompt handed over from another page (landing demo, product page).
  const sentPromptRef = useRef<string | null>(null)
  useEffect(() => {
    if (initialPrompt && initialPrompt.trim() && sentPromptRef.current !== initialPrompt) {
      sentPromptRef.current = initialPrompt // StrictMode runs effects twice in dev; send once
      handleSend(initialPrompt, messages, [], initialAboutItemId)
      if (onClearInitialPrompt) onClearInitialPrompt()
    }
  }, [initialPrompt])

  // Toggle save item
  const handleToggleSave = async (item: Item) => {
    try {
      const res = await toggleSavedItem(user.user_id, item.item_id)
      onSavedChange(item.item_id, res.is_saved)
      if (res.is_saved) toast('Saved')
      else toast('Removed from saved', { action: { label: 'Undo', run: () => handleToggleSave(item) } })
    } catch (err) {
      console.error('Failed to toggle save item:', err)
      toastError('Could not update your saved items. Try again.')
    }
  }

  const clearFeedback = (itemId: string) => setFeedbackGiven(prev => { const n = { ...prev }; delete n[itemId]; return n })

  // Feedback action (Thumbs up / down)
  const handleFeedback = async (itemOrId: Item | string, type: 'like' | 'dislike') => {
    const itemObj = typeof itemOrId === 'string'
      ? ({ item_id: itemOrId, title: itemOrId } as Item)
      : itemOrId
    const itemId = itemObj.item_id

    if (type === 'dislike') {
      setDislikeModalItem(itemObj)
      return
    }

    try {
      setFeedbackGiven(prev => ({ ...prev, [itemId]: 'like' }))
      await submitFeedback({
        user_id: user.user_id,
        item_id: itemId,
        feedback_type: 'like',
        session_id: currentSessionId
      })
      toast('Got it. More picks like this.')
    } catch (err) {
      console.error('Failed to submit like feedback:', err)
      clearFeedback(itemId)
      toastError('Could not record that. Try again.')
    }
  }

  const closeDislike = () => {
    setDislikeModalItem(null)
    setDislikeReason('outside_budget')
    setDislikeNote('')
  }
  useEffect(() => {
    if (!dislikeModalItem) return
    const onKey = (e: KeyboardEvent) => { if (e.key === 'Escape') closeDislike() }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [dislikeModalItem])

  const handleConfirmDislike = async () => {
    if (!dislikeModalItem) return
    const itemId = dislikeModalItem.item_id
    try {
      setFeedbackGiven(prev => ({ ...prev, [itemId]: 'dislike' }))
      await submitFeedback({
        user_id: user.user_id,
        item_id: itemId,
        feedback_type: 'dislike',
        reason: dislikeReason,
        note: dislikeNote,
        session_id: currentSessionId
      })
      toast('Got it. Fewer picks like this.')
    } catch (err) {
      console.error('Failed to submit dislike feedback:', err)
      clearFeedback(itemId)
      toastError('Could not record that. Try again.')
    } finally {
      setDislikeModalItem(null)
      setDislikeReason('outside_budget')
      setDislikeNote('')
    }
  }

  // Constraint chips come from the most recent assistant turn that reported constraints.
  const latestConstraints = [...messages].reverse().find(m => m.sender === 'assistant' && m.constraints)?.constraints
  const activeChips = chipsFrom(latestConstraints)
  const lastAssistant = [...messages].reverse().find(m => m.sender === 'assistant' && m.id !== 'welcome')
  const followUps = !loading && !lastAssistant?.streaming ? lastAssistant?.suggested_replies ?? [] : []

  // Display settings (Settings → AI & recommendations / Appearance)
  const compact = user.preferences?.card_density === 'compact'
  const showExplanations = user.preferences?.show_explanations ?? true
  // Only the greeting so far: show the starter screen instead.
  const isFresh = !loading && messages.length === 1 && messages[0].id === 'welcome'
  freshRef.current = isFresh
  const firstName = (user.name || 'there').split(' ')[0]

  // Compare: up to 3 picks from this chat, shown side by side in place of the feed.
  const byId = new Map(messages.flatMap(m => m.items ?? []).map(it => [it.item_id, it]))
  const compareItems = compareIds.map(id => byId.get(id)).filter((it): it is Item => !!it)
  const toggleCompare = (item: Item) => setCompareIds(ids =>
    ids.includes(item.item_id) ? ids.filter(x => x !== item.item_id) : ids.length >= 3 ? ids : [...ids, item.item_id])
  const showCompare = comparing && compareItems.length >= 2
  // Open the comparison at its top; going back returns to the latest answer.
  useEffect(() => { if (showCompare) feedRef.current?.scrollTo({ top: 0 }); else scrollToBottom() }, [showCompare])

  /** Rank badges besides #1: the cheapest and the best-rated of the rest, when the data says so. */
  const badgesFor = (items: Item[]) => {
    const rest = items.slice(1)
    // Prices in one currency and ratings on one scale, so a ₹ price or an IMDb 8.8 is not misjudged against a $ or 5-point value.
    const usd = (it: Item) => it.price_usd ?? it.price!
    const stars = (it: Item) => it.rating_5 ?? it.average_rating!
    const priced = rest.filter(it => it.price != null)
    const value = priced.length && items.filter(it => it.price != null).length >= 2
      ? priced.reduce((a, b) => (usd(b) < usd(a) ? b : a)).item_id : null
    const rated = rest.filter(it => it.average_rating && it.item_id !== value)
    const best = rated.length ? rated.reduce((a, b) => (stars(b) > stars(a) ? b : a)).item_id : null
    return (id: string) => (id === value ? 'Best value' : id === best ? 'Highest rated' : undefined)
  }

  // The composer grows with its text, up to about six lines.
  const inputRef = useRef<HTMLTextAreaElement>(null)
  useEffect(() => {
    const el = inputRef.current
    if (!el) return
    el.style.height = 'auto'
    el.style.height = `${Math.min(el.scrollHeight, 160)}px`
  }, [input])

  const send = (text?: string) => { setComparing(false); handleSend(text) }
  const provenance = showCompare ? 'Side by side, from this chat'
    : lastAssistant?.mode === 'web' ? 'Answered from a web search' : 'Grounded in the Recoza catalog graph'
  const shortProvenance = showCompare ? 'Side by side' : lastAssistant?.mode === 'web' ? 'Web search' : 'Catalog graph'

  return (
    <div className="h-full w-full text-ink flex overflow-hidden relative">

      <div className="flex-1 flex flex-col h-full overflow-hidden relative z-10">
        {/* Header: what this chat is, and a way to start another */}
        <header className="shrink-0 border-b border-line bg-surface px-4 py-3 sm:px-6 flex items-center gap-3">
          <button onClick={onOpenMobileNav} className="md:hidden -ml-1.5 p-1.5 rounded-lg text-ink cursor-pointer" aria-label="Open navigation">
            <Menu className="w-5 h-5" />
          </button>
          <div className="min-w-0 flex-1">
            <h2 className="display truncate text-[22px] sm:text-[24px] leading-none">
              {showCompare ? `Comparing ${compareItems.length} picks` : sessionTitle}
            </h2>
            <p className="mt-1.5 flex items-center gap-2 font-mono text-[11px] uppercase tracking-[0.08em] text-muted">
              <span className="size-2 shrink-0 rounded-full bg-accent" aria-hidden />
              <span className="truncate sm:hidden">{shortProvenance}</span>
              <span className="truncate max-sm:hidden">{provenance}</span>
            </p>
          </div>
          {showCompare ? (
            <button onClick={() => setComparing(false)} className="btn-ink shrink-0 flex h-10 items-center gap-1.5 rounded-lg bg-surface px-3.5 text-[14px] font-semibold cursor-pointer">
              <ArrowLeft className="size-4" aria-hidden /> Back to chat
            </button>
          ) : !isFresh && (
            <button onClick={onNewChat} className="btn-ink shrink-0 flex h-10 items-center gap-1.5 rounded-lg bg-surface px-3.5 text-[14px] font-semibold cursor-pointer md:hidden lg:flex" aria-label="New chat">
              <Plus className="size-4" aria-hidden /> <span className="max-sm:hidden">New chat</span>
            </button>
          )}
        </header>

        {/* Feed */}
        <div ref={feedRef} className="flex-1 overflow-y-auto">
          <div className="mx-auto w-full max-w-[960px] px-4 sm:px-8 py-6 space-y-6">
            {showCompare ? (
              <CompareView
                items={compareItems} savedIds={savedItemIds}
                onSave={handleToggleSave} onOpen={onOpenItemDetail}
                onRemove={it => { toggleCompare(it); if (compareItems.length <= 2) setComparing(false) }}
              />
            ) : isFresh ? (
              // A new chat: a starting point instead of an empty feed with a lone greeting.
              <section aria-labelledby="starter-title" className="pt-[6vh]">
                <motion.p initial={{ opacity: 0, y: 8 }} animate={{ opacity: 1, y: 0 }} className="eyebrow">Assistant</motion.p>
                <motion.h1
                  id="starter-title" initial={{ opacity: 0, y: 12 }} animate={{ opacity: 1, y: 0 }} transition={{ delay: 0.05 }}
                  className="display mt-3 text-[40px] sm:text-[56px] leading-[0.95]"
                >
                  What are you <span className="hl">looking for</span>, {firstName}?
                </motion.h1>
                <motion.p initial={{ opacity: 0 }} animate={{ opacity: 1 }} transition={{ delay: 0.12 }} className="mt-4 max-w-xl text-[15px] text-muted leading-relaxed">
                  Say what it's for, who it's for and what you'll spend. Every pick comes from the catalog graph, with the reason it was chosen.
                </motion.p>
                <ul className="mt-8 grid grid-cols-1 gap-4 md:grid-cols-2">
                  {STARTERS.map(({ icon: Icon, label, prompt }, i) => (
                    <motion.li key={label} initial={{ opacity: 0, y: 14 }} animate={{ opacity: 1, y: 0 }} transition={{ delay: 0.18 + i * 0.06 }}>
                      <button
                        type="button" onClick={() => send(prompt)}
                        className="card-ink card-ink-hover group w-full h-full rounded-xl bg-surface p-5 text-left flex items-start gap-4 cursor-pointer"
                      >
                        <span className="grid place-items-center size-10 shrink-0 rounded-lg border-[1.5px] border-ink bg-accent text-paper">
                          <Icon className="size-[18px]" aria-hidden />
                        </span>
                        <span className="min-w-0 flex-1">
                          <span className="block text-[15px] font-semibold">{label}</span>
                          <span className="mt-1 block text-[13px] text-muted leading-snug">{prompt}</span>
                        </span>
                        <ArrowUpRight className="size-[18px] shrink-0 text-faint transition-colors group-hover:text-accent" aria-hidden />
                      </button>
                    </motion.li>
                  ))}
                </ul>
              </section>
            ) : messages.map(msg => {
              const time = new Date(msg.timestamp).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })
              const copyBtn = !msg.streaming && msg.text && msg.id !== 'welcome' && (
                <button type="button" onClick={() => copy(msg)} aria-label="Copy message" title="Copy"
                  className="grid size-7 place-items-center rounded-md text-faint transition-colors hover:bg-surface-muted hover:text-ink cursor-pointer">
                  {copiedId === msg.id ? <Check className="w-3.5 h-3.5 text-stamp" /> : <Copy className="w-3.5 h-3.5" />}
                </button>
              )

              if (msg.sender === 'user') return (
                <motion.section key={msg.id} aria-label="Your message"
                  initial={{ opacity: 0, y: 12 }} animate={{ opacity: 1, y: 0 }} transition={{ duration: 0.25, ease: 'easeOut' }}
                  className="flex justify-end">
                  <div className="card-ink max-w-[680px] rounded-xl bg-surface px-4 py-3.5">
                    <div className="mb-1 flex items-center justify-between gap-4">
                      <span className="font-mono text-[11px] uppercase tracking-[0.08em] text-accent-ink">You</span>
                      <span className="flex items-center gap-1 font-mono text-[11px] uppercase tracking-[0.08em] text-faint">
                        <time>{time}</time>{copyBtn}
                      </span>
                    </div>
                    <p className="whitespace-pre-wrap text-[15px] leading-relaxed">{msg.text}</p>
                  </div>
                </motion.section>
              )

              const badge = msg.items?.length ? badgesFor(msg.items) : () => undefined
              return (
                <motion.section key={msg.id} aria-label="Recoza's answer"
                  initial={{ opacity: 0, y: 12 }} animate={{ opacity: 1, y: 0 }} transition={{ duration: 0.25, ease: 'easeOut' }}
                  className="space-y-5">
                  <div hidden={!!msg.streaming && !msg.text} className="rounded-xl border border-line bg-app p-5">
                    <p className="mb-2 flex items-center gap-2 font-mono text-[11px] uppercase tracking-[0.08em] text-accent-ink">
                      <span className="grid size-6 place-items-center rounded border border-ink bg-accent text-paper" aria-hidden>
                        <Sparkles className="size-3.5" />
                      </span>
                      Recoza assistant{msg.mode === 'web' ? ' · Web search' : msg.items?.length ? ' · Catalog graph match' : ''}
                    </p>
                    <p className="whitespace-pre-wrap text-[15px] leading-relaxed">{(msg.id === 'welcome' ? welcomeText(user.name, returning) : msg.text).replace(/\*\*/g, '')}</p>
                  </div>

                  {msg.web_results && msg.web_results.length > 0 && (
                    <WebResults results={msg.web_results} sources={msg.web_sources} verify={!msg.streaming} />
                  )}

                  {msg.items && msg.items.length > 0 && (
                    <div className={`grid grid-cols-1 gap-5 ${compact ? 'sm:grid-cols-2 lg:grid-cols-3' : 'md:grid-cols-2 xl:grid-cols-3'}`}>
                      {msg.items.map((item, i) => (
                        <ProductCard
                          key={item.item_id} item={item} index={i} badge={badge(item.item_id)}
                          saved={savedItemIds.has(item.item_id)} inCompare={compareIds.includes(item.item_id)} compareFull={compareIds.length >= 3}
                          feedback={feedbackGiven[item.item_id]} showExplanation={showExplanations} compact={compact}
                          onOpen={() => onOpenItemDetail(item)} onSave={() => handleToggleSave(item)} onCompare={() => toggleCompare(item)}
                          onSimilar={() => send(`Show me items similar to "${item.title}"`)}
                          onLike={() => handleFeedback(item, 'like')} onDislike={() => handleFeedback(item, 'dislike')}
                        />
                      ))}
                    </div>
                  )}

                  {/* Provenance and time, quiet, under the answer */}
                  <div className="flex flex-wrap items-center gap-1.5 text-[12px] text-faint">
                    <time>{time}</time>
                    {msg.stopped && <><span aria-hidden>·</span><span className="font-semibold text-warning">Stopped</span></>}
                    {msg.llm && !msg.streaming && (
                      <>
                        <span aria-hidden>·</span>
                        <span title={msg.llm.used ? 'The LLM phrased this reply from the verified results.' : 'Reply written by the rule-based pipeline.'}>
                          {msg.mode === 'web'
                            ? `Web search (${msg.llm.model || 'LLM'}) · not from the Recoza catalog`
                            : msg.llm.used ? `Written by ${msg.llm.model || 'the LLM'} from verified results` : 'Rule-based reply'}
                        </span>
                      </>
                    )}
                    {!msg.streaming && msg.sources?.map(src => (
                      <span key={src} className="rounded border border-line bg-surface px-1.5 py-0.5" title="Project knowledge passage used">{src}</span>
                    ))}
                    <span className="ml-1 flex items-center gap-0.5">
                      {copyBtn}
                      {msg.id === lastAssistantId && !msg.streaming && (
                        <button type="button" onClick={() => retry(msg.id)} disabled={loading} aria-label="Ask again" title="Ask again"
                          className="grid size-7 place-items-center rounded-md text-faint transition-colors hover:bg-surface-muted hover:text-ink disabled:opacity-40 cursor-pointer">
                          <RotateCcw className="w-3.5 h-3.5" />
                        </button>
                      )}
                    </span>
                  </div>
                </motion.section>
              )
            })}

            {!showCompare && loading && !messages.some(m => m.streaming && m.text) && (
              <div role="status" className="flex items-center gap-2.5 rounded-xl border border-line bg-app px-5 py-4 text-[14px] text-muted">
                <span className="flex gap-1" aria-hidden>
                  <span className="w-1.5 h-1.5 rounded-full bg-accent typing-dot" style={{ animationDelay: '0ms' }} />
                  <span className="w-1.5 h-1.5 rounded-full bg-accent typing-dot" style={{ animationDelay: '150ms' }} />
                  <span className="w-1.5 h-1.5 rounded-full bg-accent typing-dot" style={{ animationDelay: '300ms' }} />
                </span>
                {statusText || 'Ranking candidates and checking your constraints…'}
              </div>
            )}
            {!showCompare && loading && !messages.some(m => m.streaming && m.items?.length) && (
              <div className="grid grid-cols-1 gap-5 md:grid-cols-2 xl:grid-cols-3" aria-hidden>
                {[0, 1, 2].map(i => (
                  <div key={i} className={`overflow-hidden rounded-xl border-2 border-line bg-surface ${i === 2 ? 'max-xl:hidden' : ''}`}>
                    <div className="h-44 animate-pulse bg-surface-muted" />
                    <div className="space-y-2.5 p-4">
                      <div className="h-4 w-4/5 animate-pulse rounded bg-surface-muted" />
                      <div className="h-3 w-1/3 animate-pulse rounded bg-surface-muted" />
                      <div className="h-12 animate-pulse rounded bg-surface-muted" />
                    </div>
                  </div>
                ))}
              </div>
            )}

          </div>
        </div>

        {/* Composer dock: compare tray, active filters and follow-ups above the box they apply to */}
        <div className="shrink-0 border-t border-line bg-app">
          <div className="mx-auto w-full max-w-[840px] space-y-2.5 px-4 sm:px-8 pt-3 pb-3">
            {!showCompare && compareIds.length > 0 && (
              <div className="flex flex-wrap items-center gap-2 rounded-lg border border-line bg-surface px-3 py-2" aria-label="Compare tray">
                <span className="font-mono text-[11px] uppercase tracking-[0.08em] text-muted">Compare</span>
                <span className="text-[13px]">{compareIds.length} of 3 picked{compareIds.length < 2 ? ', add one more' : ''}</span>
                <button type="button" onClick={() => setCompareIds([])} className="ml-auto text-[13px] font-medium text-muted hover:text-ink cursor-pointer">Clear</button>
                <button type="button" onClick={() => setComparing(true)} disabled={compareIds.length < 2}
                  className="btn-ink flex h-8 items-center gap-1.5 rounded-lg bg-accent px-3 text-[13px] font-semibold text-paper cursor-pointer">
                  <GitCompareArrows className="size-3.5" aria-hidden /> Compare now
                </button>
              </div>
            )}

            {activeChips.length > 0 && (
              <div className="flex flex-wrap items-center gap-2 max-sm:max-h-[5.5rem] max-sm:overflow-y-auto" aria-label="Active constraints">
                <span className="mr-1 shrink-0 font-mono text-[11px] uppercase tracking-[0.08em] text-muted">Filters:</span>
                {activeChips.map(chip => (
                  <span key={chip.key + (chip.value || '')} className="inline-flex max-w-full items-center gap-1 rounded-full border border-ink bg-surface py-1 pl-3 pr-1 text-[13px] font-medium">
                    {chip.label}
                    <button
                      type="button" disabled={loading}
                      onClick={() => handleRemoveConstraint(chip.key, chip.value)}
                      className="rounded-full p-0.5 hover:bg-accent hover:text-paper cursor-pointer disabled:opacity-50"
                      aria-label={`Remove constraint ${chip.label}`}
                    >
                      <X className="w-3 h-3" />
                    </button>
                  </span>
                ))}
              </div>
            )}

            {!showCompare && followUps.length > 0 && (
              <div className="flex flex-wrap items-center gap-2 max-sm:max-h-[5.5rem] max-sm:overflow-y-auto" aria-label="Follow-up questions">
                <span className="mr-1 shrink-0 font-mono text-[11px] uppercase tracking-[0.08em] text-muted">Follow-ups:</span>
                {followUps.map(chip => (
                  <button key={chip} type="button" onClick={() => send(chip)}
                    className="btn-ink max-w-full rounded-lg bg-surface px-3 py-1.5 text-left text-[13px] font-medium cursor-pointer">
                    {chip}
                  </button>
                ))}
              </div>
            )}

            <form onSubmit={e => { e.preventDefault(); send() }}
              className="flex items-end gap-3 rounded-xl border-2 border-ink bg-surface p-2.5 shadow-[3px_3px_0_var(--hard)] transition-colors focus-within:border-accent">
              <label htmlFor="chat-input" className="sr-only">Message</label>
              <textarea
                id="chat-input" ref={inputRef} rows={1} value={input} onChange={e => setInput(e.target.value)} autoComplete="off"
                onKeyDown={e => { if (e.key === 'Enter' && !e.shiftKey && !e.nativeEvent.isComposing) { e.preventDefault(); send() } }}
                placeholder={showCompare ? `Ask a follow-up about these ${compareItems.length} picks…` : 'Ask for recommendations: brand, budget, age, hobbies…'}
                className="max-h-40 min-h-[36px] flex-1 resize-none bg-transparent px-2 py-1.5 text-[15px] leading-relaxed outline-none placeholder:text-faint"
              />
              {loading ? (
                <button type="button" onClick={stop} aria-label="Stop generating" title="Stop generating"
                  className="btn-ink grid size-10 shrink-0 place-items-center rounded-lg bg-ink text-paper cursor-pointer">
                  <Square className="w-4 h-4 fill-current" />
                </button>
              ) : (
                <button type="submit" disabled={!input.trim()} aria-label="Send"
                  className="btn-ink grid size-10 shrink-0 place-items-center rounded-lg bg-accent text-paper cursor-pointer">
                  <Send className="w-4 h-4" />
                </button>
              )}
            </form>
            <p className="text-center text-[12px] text-faint max-sm:hidden">
              Enter to send, Shift+Enter for a new line. Ranking weights live in <Link to="/app/settings/personalization" className="underline hover:text-ink">Settings → Personalization</Link>.
            </p>
          </div>
        </div>
      </div>


      {/* ──────────────────────────────────────────────────────────── */}
      {/* DISLIKE FEEDBACK REASON MODAL                               */}
      {/* ──────────────────────────────────────────────────────────── */}
      {dislikeModalItem && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-ink/50 p-4"
          onClick={closeDislike}
        >
          <motion.div
            role="dialog" aria-modal="true" aria-labelledby="dislike-title"
            initial={{ opacity: 0, scale: 0.96 }} animate={{ opacity: 1, scale: 1 }} transition={{ duration: 0.15 }}
            onClick={e => e.stopPropagation()}
            className="relative w-full max-w-md rounded-2xl border-[2.4px] border-ink bg-surface text-left shadow-[5px_6px_0_var(--hard)]"
          >
            <div className="p-6">
              <button type="button" onClick={closeDislike} aria-label="Close"
                className="absolute right-3 top-3 grid size-8 place-items-center rounded-lg text-muted hover:bg-surface-muted hover:text-ink cursor-pointer">
                <X className="size-4" />
              </button>
              <h2 id="dislike-title" className="display text-[30px]">Not for you?</h2>
              <p className="mt-1 text-[14px] text-muted">Tell Recoza why, and it will show fewer picks like this.</p>

              <div className="mt-4 flex items-center gap-3 rounded-xl border-[1.5px] border-line bg-app p-2.5">
                <span className="flex size-11 shrink-0 items-center justify-center overflow-hidden rounded-lg bg-surface">
                  <ProductImage src={dislikeModalItem.image_url} alt="" className="h-full w-full object-contain p-1"
                    fallback={<ProductPlaceholder item={dislikeModalItem} compact />} />
                </span>
                <span className="min-w-0">
                  <span className="block truncate text-[13px] font-semibold">{dislikeModalItem.title}</span>
                  <span className="block text-[12px] text-muted">{dislikeModalItem.category}</span>
                </span>
              </div>

              <div role="radiogroup" aria-label="Reason" className="mt-5 flex flex-wrap gap-2">
                {[
                  { id: 'outside_budget', label: 'Over my budget' },
                  { id: 'wrong_category', label: 'Not what I asked for' },
                  { id: 'poor_recommendation', label: 'Poor match' },
                  { id: 'already_own', label: 'Already have it' },
                  { id: 'other', label: 'Something else' },
                ].map(opt => (
                  <button key={opt.id} type="button" role="radio" aria-checked={dislikeReason === opt.id} onClick={() => setDislikeReason(opt.id)}
                    className={`rounded-full border-[1.5px] px-3.5 py-1.5 text-[13px] font-medium transition-colors cursor-pointer ${
                      dislikeReason === opt.id ? 'border-ink bg-ink text-paper' : 'border-line bg-surface hover:border-ink'}`}>
                    {opt.label}
                  </button>
                ))}
              </div>

              <label className="mt-5 block text-[13px] font-medium">
                Anything else? <span className="font-normal text-faint">(optional)</span>
                <input type="text" value={dislikeNote} onChange={e => setDislikeNote(e.target.value)} maxLength={200}
                  placeholder="e.g. I prefer wooden toys"
                  className="mt-1.5 w-full rounded-xl border-2 border-ink bg-app px-3.5 py-2.5 text-[14px] outline-none placeholder:text-faint focus:border-accent" />
              </label>
            </div>
            <div className="flex justify-end gap-3 rounded-b-2xl border-t-[1.5px] border-line bg-paper-2/50 px-6 py-4">
              <button type="button" onClick={closeDislike} className={buttonClass('secondary')}>Cancel</button>
              <button type="button" onClick={handleConfirmDislike} className={buttonClass('danger')}>Not for me</button>
            </div>
          </motion.div>
        </div>
      )}

    </div>
  )
}
export default Dashboard
