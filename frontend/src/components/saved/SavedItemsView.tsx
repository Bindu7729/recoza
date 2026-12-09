import React, { useState, useEffect } from 'react'
import {
  ArrowLeft,
  Bookmark,
  MessageSquare,
  Trash2,
  ExternalLink,
  Star,
  ChevronRight,
  ShieldCheck,
  RefreshCw,
  Sparkles,
  Search,
  ThumbsUp,
  ThumbsDown,
  Layers,
  History,
  Clock,
  Tag
} from 'lucide-react'
import { UserProfile, Item, ChatSessionSummary, FeedbackRecord } from '../../types'
import {
  fetchSavedItems,
  toggleSavedItem,
  fetchChatSessions,
  deleteChatSession,
  fetchUserFeedback
} from '../../api'

interface SavedItemsViewProps {
  user: UserProfile
  onBack: () => void
  onResumeChat: (sessionId: string) => void
  onOpenItemDetail: (item: Item) => void
}

export const SavedItemsView: React.FC<SavedItemsViewProps> = ({
  user,
  onBack,
  onResumeChat,
  onOpenItemDetail
}) => {
  const [activeTab, setActiveTab] = useState<'saved' | 'history' | 'feedback'>('saved')
  const [savedItems, setSavedItems] = useState<Item[]>([])
  const [chatSessions, setChatSessions] = useState<ChatSessionSummary[]>([])
  const [feedbackHistory, setFeedbackHistory] = useState<FeedbackRecord[]>([])
  const [feedbackStats, setFeedbackStats] = useState({ total: 0, liked: 0, disliked: 0, saved: 0 })
  const [loading, setLoading] = useState(false)
  const [searchQuery, setSearchQuery] = useState('')

  useEffect(() => {
    loadData()
  }, [user.user_id])

  const loadData = async () => {
    setLoading(true)
    try {
      const [savedRes, sessionsRes, feedbackRes] = await Promise.all([
        fetchSavedItems(user.user_id),
        fetchChatSessions(user.user_id),
        fetchUserFeedback(user.user_id).catch(() => ({ total_feedback: 0, feedback_history: [], liked_count: 0, disliked_count: 0, saved_count: 0 }))
      ])
      setSavedItems(savedRes.items || [])
      setChatSessions(sessionsRes || [])
      setFeedbackHistory(feedbackRes.feedback_history || [])
      setFeedbackStats({
        total: feedbackRes.total_feedback || 0,
        liked: feedbackRes.liked_count || 0,
        disliked: feedbackRes.disliked_count || 0,
        saved: feedbackRes.saved_count || 0
      })
    } catch (err) {
      console.error('Failed to load saved items & history:', err)
    } finally {
      setLoading(false)
    }
  }

  const handleRemoveSaved = async (e: React.MouseEvent, item: Item) => {
    e.stopPropagation()
    try {
      await toggleSavedItem(user.user_id, item.item_id)
      setSavedItems(prev => prev.filter(i => i.item_id !== item.item_id))
    } catch (err) {
      console.error('Failed to remove saved item:', err)
    }
  }

  const handleDeleteSession = async (e: React.MouseEvent, sessionId: string) => {
    e.stopPropagation()
    try {
      await deleteChatSession(user.user_id, sessionId)
      setChatSessions(prev => prev.filter(s => s.session_id !== sessionId))
    } catch (err) {
      console.error('Failed to delete chat session:', err)
    }
  }

  const filteredItems = savedItems.filter(item =>
    item.title.toLowerCase().includes(searchQuery.toLowerCase()) ||
    item.category.toLowerCase().includes(searchQuery.toLowerCase())
  )

  return (
    <div className="min-h-screen bg-app text-ink font-sans relative overflow-x-hidden p-4 sm:p-8">
      

      <div className="relative z-10 max-w-5xl mx-auto space-y-6">
        
        {/* Navigation & Tab Bar */}
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 pb-4 border-b border-line">
          <button
            onClick={onBack}
            className="inline-flex items-center gap-2 text-xs font-semibold text-muted hover:text-ink transition-colors cursor-pointer py-2 px-3 rounded-xl hover:bg-surface w-fit"
          >
            <ArrowLeft className="w-4 h-4" />
            <span>Back to Recommender</span>
          </button>

          {/* Tab Switcher */}
          <div className="flex p-1 rounded-2xl bg-surface border border-line w-fit">
            <button
              onClick={() => setActiveTab('saved')}
              className={`px-4 py-1.5 text-xs font-bold rounded-xl transition-all cursor-pointer flex items-center gap-2 ${
                activeTab === 'saved'
                  ? 'bg-brand-soft text-brand border border-brand/30 shadow-sm'
                  : 'text-muted hover:text-ink'
              }`}
            >
              <Bookmark className="w-3.5 h-3.5" />
              <span>Saved Items ({savedItems.length})</span>
            </button>
            <button
              onClick={() => setActiveTab('history')}
              className={`px-4 py-1.5 text-xs font-bold rounded-xl transition-all cursor-pointer flex items-center gap-2 ${
                activeTab === 'history'
                  ? 'bg-brand-soft text-brand border border-brand/30 shadow-sm'
                  : 'text-muted hover:text-ink'
              }`}
            >
              <MessageSquare className="w-3.5 h-3.5" />
              <span>Past Conversations ({chatSessions.length})</span>
            </button>
            <button
              onClick={() => setActiveTab('feedback')}
              className={`px-4 py-1.5 text-xs font-bold rounded-xl transition-all cursor-pointer flex items-center gap-2 ${
                activeTab === 'feedback'
                  ? 'bg-brand-soft text-brand border border-brand/30 shadow-sm'
                  : 'text-muted hover:text-ink'
              }`}
            >
              <ThumbsUp className="w-3.5 h-3.5" />
              <span>Feedback Log ({feedbackHistory.length})</span>
            </button>
          </div>
        </div>

        {/* Header Title */}
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
          <div>
            <h1 className="text-2xl sm:text-3xl font-extrabold text-ink tracking-tight">
              {activeTab === 'saved'
                ? 'Your Saved Recommendations'
                : activeTab === 'history'
                ? 'Conversation History'
                : 'Observable Feedback & Preference Memory'}
            </h1>
            <p className="text-xs sm:text-sm text-muted mt-1">
              {activeTab === 'saved'
                ? 'Items you bookmarked during conversational discovery sessions with GraphRAG.'
                : activeTab === 'history'
                ? 'Review past chat sessions, re-inspect previous suggestions, or resume recommendations.'
                : 'Track all item-level feedback events, structured rejection reasons, and active dynamic memory weights.'}
            </p>
          </div>

          {activeTab === 'saved' && savedItems.length > 0 && (
            <div className="relative w-full sm:w-64">
              <Search className="w-3.5 h-3.5 text-muted absolute left-3 top-1/2 -translate-y-1/2" />
              <input
                type="text"
                value={searchQuery}
                onChange={e => setSearchQuery(e.target.value)}
                placeholder="Filter saved items..."
                className="w-full bg-surface border border-line rounded-xl pl-8 pr-3 py-1.5 text-xs text-ink placeholder-faint focus:outline-none focus:border-brand/30"
              />
            </div>
          )}
        </div>

        {/* ── TAB 1: SAVED ITEMS GRID ── */}
        {activeTab === 'saved' && (
          <div>
            {loading ? (
              <div className="py-20 text-center">
                <RefreshCw className="w-6 h-6 text-brand animate-spin mx-auto mb-2" />
                <p className="text-xs text-muted">Loading saved items...</p>
              </div>
            ) : filteredItems.length === 0 ? (
              <div className="aurora-card rounded-3xl p-12 text-center border border-line max-w-lg mx-auto">
                <Bookmark className="w-10 h-10 text-brand/50 mx-auto mb-3" />
                <h3 className="text-base font-bold text-ink mb-1">No Saved Items Found</h3>
                <p className="text-xs text-muted leading-relaxed mb-6">
                  When you discover interesting products in chat recommendations, click the bookmark icon to save them here for easy reference.
                </p>
                <button
                  onClick={onBack}
                  className="aurora-btn-glow px-5 py-2.5 rounded-full text-xs font-bold text-ink transition-all hover:scale-105 cursor-pointer"
                >
                  Start Discovering Items
                </button>
              </div>
            ) : (
              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
                {filteredItems.map(item => {
                  const displayPrice = item.price_formatted || (item.price !== null && item.price !== undefined ? `$${item.price.toFixed(2)}` : 'Price unavailable')
                  return (
                    <div
                      key={item.item_id}
                      onClick={() => onOpenItemDetail(item)}
                      className="p-5 rounded-3xl aurora-card border border-line hover:border-brand/30 transition-all cursor-pointer flex flex-col justify-between group shadow-lg"
                    >
                      <div>
                        {/* Image Container */}
                        <div className="relative w-full h-36 mb-3 rounded-2xl overflow-hidden bg-surface border border-line/70 flex items-center justify-center p-2">
                          {item.image_url ? (
                            <img
                              src={item.image_url}
                              alt={item.title}
                              className="w-full h-full object-contain transition-transform duration-300 group-hover:scale-105"
                              onError={(e) => {
                                const target = e.currentTarget
                                target.style.display = 'none'
                                const sibling = target.nextElementSibling as HTMLElement
                                if (sibling) sibling.style.display = 'flex'
                              }}
                            />
                          ) : null}
                          <div
                            style={{ display: item.image_url ? 'none' : 'flex' }}
                            className="flex-col items-center justify-center text-faint gap-1 text-center"
                          >
                            <Layers className="w-6 h-6 text-brand/40" />
                            <span className="text-[11px] text-muted">Image unavailable</span>
                          </div>
                          <span className="absolute bottom-2 right-2 px-2 py-0.5 rounded text-[11px] font-mono bg-ink/40 text-brand border border-brand/30 backdrop-blur-sm">
                            ASIN: {item.item_id}
                          </span>
                        </div>

                        {/* Top Category Badge & Remove Button */}
                        <div className="flex items-center justify-between gap-2 mb-2">
                          <span className="text-[11px] font-bold text-brand bg-brand-soft/70 border border-brand/30 px-2.5 py-0.5 rounded-full truncate max-w-[75%]">
                            {item.category}
                          </span>
                          
                          <button
                            type="button"
                            onClick={e => handleRemoveSaved(e, item)}
                            className="p-1.5 rounded-lg text-muted hover:text-rose-700 hover:bg-rose-50 transition-colors cursor-pointer"
                            title="Remove from saved"
                          >
                            <Trash2 className="w-3.5 h-3.5" />
                          </button>
                        </div>

                        {/* Title */}
                        <h4 className="text-xs sm:text-sm font-bold text-ink group-hover:text-brand-strong transition-colors line-clamp-2 leading-snug mb-2">
                          {item.title}
                        </h4>

                        {/* Store & Rating */}
                        <div className="flex items-center justify-between text-xs text-muted mb-3">
                          <span className="truncate max-w-[60%]">{item.store || 'Verified Catalog Store'}</span>
                          <div className="flex items-center gap-1 text-amber-700 shrink-0">
                            <Star className="w-3.5 h-3.5 fill-current" />
                            <span className="font-bold text-ink">{item.average_rating || 4.8}</span>
                          </div>
                        </div>

                        {/* Price */}
                        <div className={`text-base font-bold font-mono mb-4 ${displayPrice === 'Price unavailable' ? 'text-muted text-xs italic' : 'text-brand'}`}>
                          {displayPrice}
                        </div>
                      </div>

                      {/* Footer Info */}
                      <div className="pt-3 border-t border-line/70 flex items-center justify-between text-[11px] text-brand font-semibold">
                        <span>View Graph Details</span>
                        <ChevronRight className="w-4 h-4 group-hover:translate-x-1 transition-transform" />
                      </div>

                    </div>
                  )
                })}
              </div>
            )}
          </div>
        )}

        {/* ── TAB 2: PAST CHAT SESSIONS ── */}
        {activeTab === 'history' && (
          <div>
            {chatSessions.length === 0 ? (
              <div className="aurora-card rounded-3xl p-12 text-center border border-line max-w-lg mx-auto">
                <MessageSquare className="w-10 h-10 text-brand/50 mx-auto mb-3" />
                <h3 className="text-base font-bold text-ink mb-1">No Past Conversations</h3>
                <p className="text-xs text-muted leading-relaxed mb-6">
                  Your chat conversations are automatically saved so you can revisit recommendations anytime.
                </p>
                <button
                  onClick={onBack}
                  className="aurora-btn-glow px-5 py-2.5 rounded-full text-xs font-bold text-ink transition-all hover:scale-105 cursor-pointer"
                >
                  Start a New Chat
                </button>
              </div>
            ) : (
              <div className="space-y-3">
                {chatSessions.map(sess => (
                  <div
                    key={sess.session_id}
                    onClick={() => onResumeChat(sess.session_id)}
                    className="p-5 rounded-2xl aurora-card border border-line hover:border-brand/30 transition-all cursor-pointer flex items-center justify-between group"
                  >
                    <div className="flex items-center gap-4 overflow-hidden">
                      <div className="w-10 h-10 rounded-xl bg-brand-soft/70 border border-brand/30 flex items-center justify-center text-brand shrink-0">
                        <MessageSquare className="w-5 h-5" />
                      </div>
                      <div className="truncate">
                        <h4 className="text-sm font-bold text-ink group-hover:text-brand-strong transition-colors truncate">
                          {sess.title}
                        </h4>
                        <div className="flex items-center gap-3 text-[11px] text-muted mt-1">
                          <span>{sess.message_count} messages</span>
                          <span>•</span>
                          <span>{new Date(sess.updated_at).toLocaleDateString([], { month: 'short', day: 'numeric', year: 'numeric' })}</span>
                        </div>
                      </div>
                    </div>

                    <div className="flex items-center gap-3">
                      <button
                        type="button"
                        onClick={e => handleDeleteSession(e, sess.session_id)}
                        className="p-2 rounded-xl text-faint hover:text-rose-700 hover:bg-rose-50 transition-colors cursor-pointer"
                        title="Delete session"
                      >
                        <Trash2 className="w-4 h-4" />
                      </button>

                      <div className="aurora-btn-glow px-4 py-2 rounded-xl text-xs font-bold text-ink hidden sm:flex items-center gap-1.5 transition-transform group-hover:scale-105">
                        <span>Resume</span>
                        <ChevronRight className="w-3.5 h-3.5" />
                      </div>
                    </div>

                  </div>
                ))}
              </div>
            )}
          </div>
        )}

        {/* ── TAB 3: FEEDBACK LOG & PREFERENCE MEMORY ── */}
        {activeTab === 'feedback' && (
          <div className="space-y-6">
            {/* Stat Counters */}
            <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
              <div className="p-4 rounded-2xl bg-surface border border-line/70">
                <span className="text-[11px] text-muted uppercase tracking-wider block mb-1">Total Actions</span>
                <span className="text-xl font-bold font-mono text-ink">{feedbackStats.total}</span>
              </div>
              <div className="p-4 rounded-2xl bg-brand-soft/70 border border-brand/30">
                <span className="text-[11px] text-brand uppercase tracking-wider block mb-1">Liked (+50% Boost)</span>
                <span className="text-xl font-bold font-mono text-brand">{feedbackStats.liked}</span>
              </div>
              <div className="p-4 rounded-2xl bg-rose-50 border border-rose-200">
                <span className="text-[11px] text-rose-700 uppercase tracking-wider block mb-1">Disliked (Filtered)</span>
                <span className="text-xl font-bold font-mono text-rose-700">{feedbackStats.disliked}</span>
              </div>
              <div className="p-4 rounded-2xl bg-brand-soft/70 border border-brand/30">
                <span className="text-[11px] text-brand uppercase tracking-wider block mb-1">Recency Decay (α)</span>
                <span className="text-xl font-bold font-mono text-brand">0.85</span>
              </div>
            </div>

            {/* Feedback List */}
            {feedbackHistory.length === 0 ? (
              <div className="aurora-card rounded-3xl p-12 text-center border border-line max-w-lg mx-auto">
                <ThumbsUp className="w-10 h-10 text-brand/50 mx-auto mb-3" />
                <h3 className="text-base font-bold text-ink mb-1">No Feedback Recorded Yet</h3>
                <p className="text-xs text-muted leading-relaxed mb-6">
                  Like or dislike recommendations in chat to train your dynamic preference memory and inspect your logged feedback here.
                </p>
                <button
                  onClick={onBack}
                  className="aurora-btn-glow px-5 py-2.5 rounded-full text-xs font-bold text-ink transition-all hover:scale-105 cursor-pointer"
                >
                  Start Exploring & Providing Feedback
                </button>
              </div>
            ) : (
              <div className="space-y-3">
                {feedbackHistory.map((fb, idx) => {
                  const isLike = fb.type === 'like' || fb.type === 'save'
                  return (
                    <div
                      key={idx}
                      className="p-4 sm:p-5 rounded-2xl aurora-card border border-line hover:border-brand/30 transition-all flex flex-col sm:flex-row items-start sm:items-center justify-between gap-4"
                    >
                      <div className="flex items-center gap-3.5 overflow-hidden">
                        {/* Type Icon */}
                        <div
                          className={`w-10 h-10 rounded-xl flex items-center justify-center shrink-0 ${
                            isLike
                              ? 'bg-brand-soft text-brand border border-brand/30'
                              : 'bg-rose-100 text-rose-700 border border-rose-200'
                          }`}
                        >
                          {isLike ? <ThumbsUp className="w-5 h-5" /> : <ThumbsDown className="w-5 h-5" />}
                        </div>

                        <div className="overflow-hidden">
                          <div className="flex items-center gap-2 mb-1 flex-wrap">
                            <span
                              className={`text-[11px] font-bold uppercase tracking-wider px-2 py-0.5 rounded-full ${
                                isLike
                                  ? 'bg-brand-soft text-brand border border-brand/30'
                                  : 'bg-rose-100 text-rose-700 border border-rose-200'
                              }`}
                            >
                              {fb.type.toUpperCase()}
                            </span>
                            {fb.reason && (
                              <span className="text-[11px] font-medium text-amber-700 bg-amber-50 border border-amber-200 px-2 py-0.5 rounded-full">
                                Reason: {fb.reason.replace(/_/g, ' ')}
                              </span>
                            )}
                            <span className="text-[11px] text-faint font-mono">
                              Cluster #{fb.community_id}
                            </span>
                          </div>

                          <h4 className="text-xs sm:text-sm font-bold text-ink truncate max-w-lg">
                            {fb.title || `Item ${fb.item_id}`}
                          </h4>

                          {fb.note && (
                            <p className="text-[11px] text-muted italic mt-0.5">
                              "{fb.note}"
                            </p>
                          )}
                        </div>
                      </div>

                      <div className="flex items-center gap-3 text-[11px] text-muted shrink-0 self-end sm:self-center font-mono">
                        <Clock className="w-3.5 h-3.5 text-faint" />
                        <span>{new Date(fb.timestamp * 1000).toLocaleString([], { month: 'short', day: 'numeric', hour: '2-digit', minute: '2-digit' })}</span>
                      </div>
                    </div>
                  )
                })}
              </div>
            )}
          </div>
        )}

      </div>

    </div>
  )
}
export default SavedItemsView
