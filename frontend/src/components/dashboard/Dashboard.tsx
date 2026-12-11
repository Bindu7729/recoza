import React, { useState, useEffect, useRef } from 'react'
import { Link } from 'react-router'
import { motion } from 'motion/react'
import { buttonClass } from '../../landing/motion'
import {
  Send,
  Plus,
  Bookmark,
  Settings,
  Sparkles,
  Star,
  ThumbsUp,
  ThumbsDown,
  ChevronRight,
  ShieldCheck,
  GitFork,
  Layers,
  Menu,
  X,
  Check,
  ArrowRight,
  Laptop,
  Film,
  Camera,
  Dices,
  ArrowUpRight,
  ShoppingBag,
  Copy,
  RotateCcw,
  Square
} from 'lucide-react'
import {
  UserProfile,
  ChatMessage,
  Item
} from '../../types'
import {
  submitFeedback,
  fetchSavedItems,
  toggleSavedItem,
  fetchChatSession,
  saveChatSession,
  streamChat,
  removeChatConstraint
} from '../../api'
import type { ChatConstraints } from '../../types'
import { WebResults } from './WebResults'
import { primaryShopLink } from '../WhereToBuy'
import { ProductImage } from '../../landing/kit'
import { ProductPlaceholder } from '../ProductPlaceholder'
import { toast, toastError } from '../../app/toast'

interface DashboardProps {
  user: UserProfile
  /** Chat id from the URL (/app/chat/:sessionId); undefined means a new chat. */
  sessionId?: string
  initialPrompt?: string
  onClearInitialPrompt?: () => void
  onSessionCreated: (sessionId: string) => void
  onNewChat: () => void
  onSavedChanged: () => void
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
  if (c.max_budget) chips.push({ key: 'max_budget', label: c.max_budget >= 1000 ? `≤ ₹${Math.round(c.max_budget).toLocaleString('en-IN')}` : `≤ $${c.max_budget}` })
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

/** Small square icon button for the quick reactions on a product card. */
function IconAction({ label, onClick, active, danger, children }: {
  label: string; onClick: () => void; active?: boolean; danger?: boolean; children: React.ReactNode
}) {
  const on = danger ? 'bg-danger text-paper border-ink' : 'bg-ink text-paper border-ink'
  return (
    <button
      type="button" onClick={onClick} aria-label={label} title={label} aria-pressed={active}
      className={`grid place-items-center size-8 rounded-lg border-[1.5px] transition-colors cursor-pointer ${
        active ? on : `border-line bg-app text-muted hover:border-ink ${danger ? 'hover:text-danger' : 'hover:text-ink'}`
      }`}
    >
      {children}
    </button>
  )
}

export const Dashboard: React.FC<DashboardProps> = ({
  user,
  sessionId,
  initialPrompt,
  onClearInitialPrompt,
  onSessionCreated,
  onNewChat,
  onSavedChanged,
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
      text: `Welcome back, ${user.name}! I'm your Recoza conversational advisor. How can I guide your discovery today? You can ask for programming laptops under ₹70,000, top-rated movies, photography gifts, board games, or tech gear.`,
      timestamp: Date.now()
    }
  ])
  const [input, setInput] = useState('')
  const [loading, setLoading] = useState(false)
  const [statusText, setStatusText] = useState('')
  const messagesEndRef = useRef<HTMLDivElement>(null)

  // User Memory & Saved items
  const [savedItemIds, setSavedItemIds] = useState<Set<string>>(new Set())
  const [feedbackGiven, setFeedbackGiven] = useState<Record<string, 'like' | 'dislike'>>({})

  // Dislike reason modal state
  const [dislikeModalItem, setDislikeModalItem] = useState<Item | null>(null)
  const [dislikeReason, setDislikeReason] = useState<string>('outside_budget')
  const [dislikeNote, setDislikeNote] = useState<string>('')

  // 1. Load initial sessions, saved items, and preferences
  useEffect(() => {
    loadSavedItems()
  }, [user.user_id])


  const loadSavedItems = async () => {
    try {
      const data = await fetchSavedItems(user.user_id)
      setSavedItemIds(new Set(data.items.map(it => it.item_id)))
    } catch (err) {
      console.error('Failed to load saved items:', err)
    }
  }


  // Scroll messages to bottom
  const scrollToBottom = () => {
    messagesEndRef.current?.scrollIntoView({ behavior: 'smooth' })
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
        text: `Starting a fresh chat! What are you looking for right now? Try asking about specific toy categories, family games, or builder sets.`,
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


  const persistSession = (history: ChatMessage[], title: string) => {
    const savedId = currentSessionId
    saveChatSession({ user_id: user.user_id, session_id: savedId, title, messages: history.map(({ streaming, ...m }) => m) })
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

  /** `base`: the conversation to continue from (Retry passes the history before the retried question). */
  const handleSend = async (textToSend?: string, base: ChatMessage[] = messages) => {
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
        { user_id: user.user_id, message: queryText, session_id: currentSessionId, signal: controller.signal },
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
      persistSession(newHistory, finalTitle)
      window.dispatchEvent(new Event('recoza:activity')) // Insights refreshes immediately

    } catch (err) {
      if (controller.signal.aborted) {
        // Stopped: keep whatever arrived (text and/or products), marked as stopped.
        if (draft.text || draft.items?.length) {
          update({ streaming: false, stopped: true })
          persistSession([...updatedMessages, draft], sessionTitle)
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
    handleSend(messages[qi].text, base)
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
      handleSend(initialPrompt)
      if (onClearInitialPrompt) onClearInitialPrompt()
    }
  }, [initialPrompt])

  // Toggle save item
  const handleToggleSave = async (item: Item) => {
    try {
      const res = await toggleSavedItem(user.user_id, item.item_id)
      onSavedChanged()
      setSavedItemIds(prev => {
        const next = new Set(prev)
        if (res.is_saved) {
          next.add(item.item_id)
        } else {
          next.delete(item.item_id)
        }
        return next
      })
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

  // Display settings (Settings → AI & recommendations / Appearance)
  const compact = user.preferences?.card_density === 'compact'
  const showExplanations = user.preferences?.show_explanations ?? true
  // Only the greeting so far: show the starter screen instead.
  const isFresh = !loading && messages.length === 1 && messages[0].id === 'welcome'
  const firstName = (user.name || 'there').split(' ')[0]


  return (
    <div className="h-full w-full text-ink flex overflow-hidden relative">

      <main className="flex-1 flex flex-col h-full overflow-hidden relative z-10">
        {/* Header: what this chat is, and a way to start another */}
        <header className="h-16 shrink-0 border-b-[1.5px] border-line bg-app/95 backdrop-blur-sm px-4 sm:px-6 flex items-center gap-3">
          <button onClick={onOpenMobileNav} className="md:hidden -ml-1.5 p-1.5 rounded-lg text-ink cursor-pointer" aria-label="Open navigation">
            <Menu className="w-5 h-5" />
          </button>
          <div className="min-w-0 flex-1">
            <h2 className="display truncate text-[20px] sm:text-[24px] leading-none">{sessionTitle}</h2>
            <div className="mt-1 flex items-center gap-2 font-mono text-[11px] uppercase tracking-wider text-stamp">
              <span className="relative flex w-1.5 h-1.5" aria-hidden>
                <span className="absolute inset-0 rounded-full bg-stamp animate-ping opacity-60" />
                <span className="relative w-1.5 h-1.5 rounded-full bg-stamp" />
              </span>
              <span className="truncate">Grounded in the Recoza catalog graph</span>
            </div>
          </div>
          <button onClick={onNewChat} className={`shrink-0 ${buttonClass('secondary', 'sm')}`} aria-label="New chat">
            <Plus className="w-3.5 h-3.5" />
            <span className="max-sm:hidden">New chat</span>
          </button>
        </header>

        {/* Feed */}
        <div className="flex-1 overflow-y-auto">
          <div className="mx-auto w-full max-w-4xl px-4 sm:px-6 py-6 sm:py-8 space-y-8">
            {isFresh ? (
              // A new chat: a starting point instead of an empty feed with a lone greeting.
              <section aria-labelledby="starter-title" className="pt-4 sm:pt-10">
                <motion.p initial={{ opacity: 0, y: 8 }} animate={{ opacity: 1, y: 0 }} className="eyebrow">Assistant</motion.p>
                <motion.h1
                  id="starter-title" initial={{ opacity: 0, y: 12 }} animate={{ opacity: 1, y: 0 }} transition={{ delay: 0.05 }}
                  className="display mt-2 text-[40px] sm:text-[56px] leading-[0.95]"
                >
                  What are you <span className="hl">looking for</span>, {firstName}?
                </motion.h1>
                <motion.p initial={{ opacity: 0 }} animate={{ opacity: 1 }} transition={{ delay: 0.12 }} className="mt-4 max-w-xl text-[15px] text-muted leading-relaxed">
                  Say what it's for, who it's for and what you'll spend. Every pick comes from the catalog graph, with the reason it was chosen.
                </motion.p>
                <ul className="mt-8 grid gap-3 sm:grid-cols-2">
                  {STARTERS.map(({ icon: Icon, label, prompt }, i) => (
                    <motion.li key={label} initial={{ opacity: 0, y: 14 }} animate={{ opacity: 1, y: 0 }} transition={{ delay: 0.18 + i * 0.06 }}>
                      <button
                        type="button" onClick={() => handleSend(prompt)}
                        className="brut brut-hover group w-full h-full rounded-2xl bg-surface p-4 text-left flex items-start gap-3 cursor-pointer transition-[transform,box-shadow]"
                      >
                        <span className="grid place-items-center size-10 shrink-0 rounded-xl border-2 border-ink bg-accent text-paper">
                          <Icon className="size-[18px]" aria-hidden />
                        </span>
                        <span className="min-w-0 flex-1">
                          <span className="label-cond block text-[17px]">{label}</span>
                          <span className="block text-[13px] text-muted leading-snug">{prompt}</span>
                        </span>
                        <ArrowUpRight className="size-4 shrink-0 text-faint transition-colors group-hover:text-accent" aria-hidden />
                      </button>
                    </motion.li>
                  ))}
                </ul>
              </section>
            ) : messages.map(msg => {
              const isUser = msg.sender === 'user'
              return (
                <motion.div
                  key={msg.id}
                  initial={{ opacity: 0, y: 12 }} animate={{ opacity: 1, y: 0 }} transition={{ duration: 0.25, ease: 'easeOut' }}
                  className={`flex gap-3 sm:gap-4 ${isUser ? 'justify-end' : 'justify-start'}`}
                >
                  {!isUser && (
                    <div className="w-9 h-9 rounded-full bg-accent border-2 border-ink flex items-center justify-center shrink-0 text-paper mt-1" aria-hidden>
                      <Sparkles className="w-4 h-4" />
                    </div>
                  )}

                  <div className={`min-w-0 space-y-3 ${isUser ? 'max-w-[85%] sm:max-w-xl text-right' : 'flex-1'}`}>
                    <div
                      hidden={!isUser && !!msg.streaming && !msg.text}
                      className={`inline-block max-w-full px-4 py-3 sm:px-5 rounded-2xl text-[14px] sm:text-[15px] leading-relaxed text-left ${
                        isUser ? 'bg-ink text-paper rounded-tr-md' : 'bg-surface text-ink border-[1.5px] border-line rounded-tl-md'
                      }`}
                    >
                      <p className="whitespace-pre-wrap">{msg.text.replace(/\*\*/g, '')}</p>
                    </div>

                    {!isUser && msg.web_results && msg.web_results.length > 0 && (
                      <WebResults results={msg.web_results} sources={msg.web_sources} verify={!msg.streaming} />
                    )}

                    {/* Recommendations */}
                    {!isUser && msg.items && msg.items.length > 0 && (
                      <div className="pt-1">
                        <p className="eyebrow mb-3 flex items-center gap-1.5">
                          <ShieldCheck className="w-3.5 h-3.5 text-stamp" aria-hidden />
                          Graph-verified picks · {msg.items.length}
                        </p>
                        <div className={`grid gap-4 ${compact ? 'grid-cols-1 sm:grid-cols-2 lg:grid-cols-3' : 'grid-cols-1 sm:grid-cols-2'}`}>
                          {msg.items.map((item, i) => {
                            const isSaved = savedItemIds.has(item.item_id)
                            const userFb = feedbackGiven[item.item_id]
                            // The server sends "Price unavailable" as price_formatted; only a real price counts.
                            const price = item.price != null ? (item.price_formatted || `$${item.price.toFixed(2)}`) : null
                            return (
                              <motion.article
                                key={item.item_id}
                                initial={{ opacity: 0, y: 14 }} animate={{ opacity: 1, y: 0 }} transition={{ delay: i * 0.06, duration: 0.25 }}
                                className="brut brut-hover group rounded-2xl bg-surface overflow-hidden flex flex-col transition-[transform,box-shadow]"
                              >
                                {!compact && (
                                  <button type="button" onClick={() => onOpenItemDetail(item)} className="relative h-44 shrink-0 overflow-hidden bg-card-2 border-b-[2.4px] border-ink flex items-center justify-center cursor-pointer" aria-label={`Open ${item.title}`}>
                                    <ProductImage
                                      src={item.image_url} alt=""
                                      className="h-full w-full object-contain p-3 transition-transform duration-300 group-hover:scale-105"
                                      fallback={<ProductPlaceholder item={item} />}
                                    />
                                    {i === 0 && msg.items!.length > 1 && (
                                      <span className="label-cond absolute top-2.5 right-2.5 rounded-full border-[1.5px] border-ink bg-gold px-2.5 py-0.5 text-[13px] text-ink">
                                        Top pick
                                      </span>
                                    )}
                                  </button>
                                )}

                                <div className="flex flex-1 flex-col p-4">
                                  <span className="eyebrow truncate">{item.category}</span>
                                  <h4 className="mt-1.5 text-[15px] font-semibold leading-snug line-clamp-2">
                                    <button type="button" onClick={() => onOpenItemDetail(item)} className="text-left hover:text-accent-ink cursor-pointer">{item.title}</button>
                                  </h4>
                                  <div className="mt-1.5 flex items-center gap-2 text-[12px] text-muted">
                                    <span className="truncate">{item.store || 'Store not listed'}</span>
                                    {item.average_rating ? (
                                      <span className="ml-auto flex shrink-0 items-center gap-1">
                                        <Star className="w-3.5 h-3.5 fill-gold text-gold" aria-hidden />
                                        <span className="font-semibold text-ink">{item.average_rating}</span>
                                        {item.rating_number ? <span className="text-faint">({item.rating_number.toLocaleString()})</span> : null}
                                      </span>
                                    ) : null}
                                  </div>
                                  <p className={`mt-3 ${price ? 'display text-[26px] leading-none text-accent-ink' : 'text-[13px] italic text-faint'}`}>
                                    {price || 'Price unavailable'}
                                  </p>

                                  {showExplanations && item.explanation?.primary_reason && (
                                    <div className="mt-3 rounded-xl border-[1.5px] border-line bg-app px-3 py-2 text-[12.5px] leading-snug text-muted">
                                      <p className="line-clamp-3"><span className="font-semibold text-stamp">Why: </span>{item.explanation.primary_reason}</p>
                                    </div>
                                  )}

                                  {/* One row of actions: read more on the left, quick reactions on the right */}
                                  <div className="mt-auto pt-4 flex items-center gap-1.5">
                                    <button type="button" onClick={() => onOpenItemDetail(item)} className="label-cond mr-auto flex items-center gap-0.5 text-[15px] text-accent-ink hover:text-ink cursor-pointer">
                                      Why this? <ChevronRight className="w-4 h-4" aria-hidden />
                                    </button>
                                    {(() => {
                                      const shop = primaryShopLink(item.title, item.item_id)
                                      return (
                                        <a href={shop.url} target="_blank" rel="noopener noreferrer nofollow"
                                          aria-label={shop.exact ? `Buy on ${shop.label}` : `Search ${shop.label} for this`} title={shop.exact ? `Open the ${shop.label}` : `Search ${shop.label}`}
                                          className="grid size-8 place-items-center rounded-lg border-[1.5px] border-line bg-app text-muted transition-colors hover:border-ink hover:text-ink">
                                          <ShoppingBag className="w-3.5 h-3.5" />
                                        </a>
                                      )
                                    })()}
                                    <IconAction label="Show similar" onClick={() => handleSend(`Show me items similar to "${item.title}"`)}><GitFork className="w-3.5 h-3.5" /></IconAction>
                                    <IconAction label={isSaved ? 'Remove from saved' : 'Save'} active={isSaved} onClick={() => handleToggleSave(item)}>
                                      <Bookmark className={`w-3.5 h-3.5 ${isSaved ? 'fill-current' : ''}`} />
                                    </IconAction>
                                    <IconAction label="Good pick" active={userFb === 'like'} onClick={() => handleFeedback(item, 'like')}><ThumbsUp className="w-3.5 h-3.5" /></IconAction>
                                    <IconAction label="Not for me" active={userFb === 'dislike'} danger onClick={() => handleFeedback(item, 'dislike')}><ThumbsDown className="w-3.5 h-3.5" /></IconAction>
                                  </div>
                                </div>
                              </motion.article>
                            )
                          })}
                        </div>
                      </div>
                    )}

                    {/* Follow-ups */}
                    {!isUser && msg.suggested_replies && msg.suggested_replies.length > 0 && (
                      <div className="flex flex-wrap gap-2 pt-1">
                        {msg.suggested_replies.map(chip => (
                          <button
                            key={chip} type="button" onClick={() => handleSend(chip)} disabled={loading}
                            className="flex items-center gap-1.5 rounded-full border-[1.5px] border-ink bg-surface px-3 py-1.5 text-[13px] font-medium transition-colors hover:bg-ink hover:text-paper disabled:opacity-50 cursor-pointer"
                          >
                            {chip} <ArrowRight className="w-3 h-3" aria-hidden />
                          </button>
                        ))}
                      </div>
                    )}

                    {/* Provenance and time, quiet, under the reply */}
                    <div className={`flex flex-wrap items-center gap-1.5 text-[11px] text-faint ${isUser ? 'justify-end' : ''}`}>
                      <time>{new Date(msg.timestamp).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}</time>
                      {msg.stopped && <><span aria-hidden>·</span><span className="font-semibold text-warning">Stopped</span></>}
                      {!isUser && msg.llm && !msg.streaming && (
                        <>
                          <span aria-hidden>·</span>
                          <span title={msg.llm.used ? 'The LLM phrased this reply from the verified results.' : 'Reply written by the rule-based pipeline.'}>
                            {msg.mode === 'web'
                              ? `Web search (${msg.llm.model || 'LLM'}) · not from the Recoza catalog`
                              : msg.llm.used ? `Written by ${msg.llm.model || 'the LLM'} from verified results` : 'Rule-based reply'}
                          </span>
                        </>
                      )}
                      {!isUser && !msg.streaming && msg.sources?.map(src => (
                        <span key={src} className="rounded border border-line bg-surface px-1.5 py-0.5" title="Project knowledge passage used">{src}</span>
                      ))}
                      {!msg.streaming && msg.text && msg.id !== 'welcome' && (
                        <span className={`flex items-center gap-0.5 ${isUser ? 'order-first mr-1' : 'ml-1'}`}>
                          <button type="button" onClick={() => copy(msg)} aria-label="Copy message" title="Copy"
                            className="grid size-7 place-items-center rounded-md text-faint transition-colors hover:bg-surface-muted hover:text-ink cursor-pointer">
                            {copiedId === msg.id ? <Check className="w-3.5 h-3.5 text-stamp" /> : <Copy className="w-3.5 h-3.5" />}
                          </button>
                          {!isUser && msg.id === lastAssistantId && (
                            <button type="button" onClick={() => retry(msg.id)} disabled={loading} aria-label="Ask again" title="Ask again"
                              className="grid size-7 place-items-center rounded-md text-faint transition-colors hover:bg-surface-muted hover:text-ink disabled:opacity-40 cursor-pointer">
                              <RotateCcw className="w-3.5 h-3.5" />
                            </button>
                          )}
                        </span>
                      )}
                    </div>
                  </div>

                  {isUser && (
                    <div className="display w-9 h-9 rounded-full border-2 border-ink bg-gold text-ink text-[16px] flex items-center justify-center shrink-0 mt-1" aria-hidden>
                      {firstName[0]?.toUpperCase() || 'U'}
                    </div>
                  )}
                </motion.div>
              )
            })}

            {loading && !messages.some(m => m.streaming && m.text) && (
              <div className="flex gap-3 sm:gap-4" role="status">
                <div className="w-9 h-9 rounded-full bg-accent border-2 border-ink flex items-center justify-center shrink-0 text-paper" aria-hidden>
                  <Sparkles className="w-4 h-4 animate-pulse" />
                </div>
                <div className="rounded-2xl rounded-tl-md border-[1.5px] border-line bg-surface px-4 py-3 text-[13px] text-muted flex items-center gap-2.5">
                  <span className="flex gap-1" aria-hidden>
                    <span className="w-1.5 h-1.5 rounded-full bg-accent typing-dot" style={{ animationDelay: '0ms' }} />
                    <span className="w-1.5 h-1.5 rounded-full bg-accent typing-dot" style={{ animationDelay: '150ms' }} />
                    <span className="w-1.5 h-1.5 rounded-full bg-accent typing-dot" style={{ animationDelay: '300ms' }} />
                  </span>
                  {statusText || 'Ranking candidates and checking your constraints…'}
                </div>
              </div>
            )}
            {loading && !messages.some(m => m.streaming && m.items?.length) && (
              <div className="grid gap-4 pl-12 sm:grid-cols-2 sm:pl-13" aria-hidden>
                {[0, 1].map(i => (
                  <div key={i} className="overflow-hidden rounded-2xl border-[1.5px] border-line bg-surface">
                    <div className="h-44 animate-pulse bg-surface-muted" />
                    <div className="space-y-2.5 p-4">
                      <div className="h-3 w-1/3 animate-pulse rounded bg-surface-muted" />
                      <div className="h-4 w-4/5 animate-pulse rounded bg-surface-muted" />
                      <div className="h-6 w-1/4 animate-pulse rounded bg-surface-muted" />
                    </div>
                  </div>
                ))}
              </div>
            )}

            <div ref={messagesEndRef} />
          </div>
        </div>

        {/* Composer: active filters above the box they apply to */}
        <div className="shrink-0 border-t-[1.5px] border-line bg-app/95 backdrop-blur-sm">
          <div className="mx-auto w-full max-w-4xl px-4 sm:px-6 pt-3 pb-4">
            {activeChips.length > 0 && (
              <div className="flex flex-wrap items-center gap-1.5 pb-3" aria-label="Active constraints">
                <span className="eyebrow mr-1">Filters</span>
                {activeChips.map(chip => (
                  <span key={chip.key + (chip.value || '')} className="inline-flex items-center gap-1 rounded-full border-[1.5px] border-ink bg-surface pl-2.5 pr-1 py-0.5 text-[12px] font-medium">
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

            <form onSubmit={e => { e.preventDefault(); handleSend() }} className="relative flex items-center">
              <label htmlFor="chat-input" className="sr-only">Message</label>
              <input
                id="chat-input" type="text" value={input} onChange={e => setInput(e.target.value)} autoComplete="off"
                placeholder="Ask for recommendations: brand, budget, age, hobbies…"
                className="w-full bg-surface border-[2.4px] border-ink focus:border-accent rounded-2xl pl-4 pr-14 py-3.5 text-[15px] placeholder:text-faint outline-none transition-colors shadow-[3px_4px_0_var(--hard)]"
              />
              {loading ? (
                <button type="button" onClick={stop} aria-label="Stop generating" title="Stop generating"
                  className="absolute right-2.5 p-2 rounded-xl bg-ink text-paper border-2 border-ink transition-transform hover:-translate-y-px cursor-pointer">
                  <Square className="w-4 h-4 fill-current" />
                </button>
              ) : (
                <button
                  type="submit" disabled={!input.trim()}
                  className="absolute right-2.5 p-2 rounded-xl bg-accent text-paper border-2 border-ink transition-[opacity,transform] hover:-translate-y-px disabled:opacity-35 disabled:translate-y-0 disabled:cursor-not-allowed cursor-pointer"
                  aria-label="Send"
                >
                  <Send className="w-4 h-4" />
                </button>
              )}
            </form>
            <p className="mt-2 text-center text-[11px] text-faint">
              Ranking weights and interests live in <Link to="/app/settings/personalization" className="underline hover:text-ink">Settings → Personalization</Link>.
            </p>
          </div>
        </div>
      </main>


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
                <span className="grid size-11 shrink-0 place-items-center overflow-hidden rounded-lg bg-surface">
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
