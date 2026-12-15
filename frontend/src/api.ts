import {
  Item,
  Stats,
  UserMemory,
  DemoUser,
  ChatMessage,
  UserProfile,
  UserPreferences,
  ChatSessionSummary,
  ChatSessionDetail,
  FeedbackRecord,
  EvaluationData,
  AccountInfo,
  ChatConstraints,
  InsightsData
} from './types'

const BASE_URL = '/api'

/**
 * fetch with the session cookie. The session token lives in an HttpOnly cookie set by the server,
 * so page scripts never see it. A 401 means there is no valid session (signed out or expired).
 */
async function apiFetch(url: string, init: RequestInit = {}): Promise<Response> {
  const res = await fetch(url, { ...init, credentials: 'same-origin' })
  if (res.status === 401) window.dispatchEvent(new Event('recoza:unauthorized'))
  return res
}

export type AuthConfig = { supabase: boolean; demo_accounts: boolean; /** Forgot-password emails are only sent when Supabase is set up. */ password_reset: boolean }

export async function fetchAuthConfig(): Promise<AuthConfig> {
  const res = await fetch(`${BASE_URL}/auth/config`)
  if (!res.ok) return { supabase: false, demo_accounts: false, password_reset: false }
  const config = await res.json()
  return { password_reset: false, ...config }
}

export async function logoutSession(): Promise<void> {
  await apiFetch(`${BASE_URL}/auth/logout`, { method: 'POST' }).catch(() => {})
}

export async function fetchHealth(): Promise<{
  status: string
  dataset: string
  items_count: number
  communities: number
  graph_edges: number
  modularity_q: number
}> {
  const res = await apiFetch(`${BASE_URL}/health`)
  if (!res.ok) throw new Error('Health check failed')
  return res.json()
}

export async function fetchStats(): Promise<Stats> {
  const res = await apiFetch(`${BASE_URL}/stats`)
  if (!res.ok) throw new Error('Failed to fetch stats')
  return res.json()
}

export type CommunityOption = { community_id: number; label: string; size: number }

/** The groups of products people buy together that are big enough to browse (Discover's "Bought together with" filter). */
export async function fetchCommunities(): Promise<CommunityOption[]> {
  const res = await apiFetch(`${BASE_URL}/communities`)
  if (!res.ok) throw new Error('Failed to fetch product groups')
  return (await res.json()).communities || []
}

export async function fetchCategories(): Promise<string[]> {
  const res = await apiFetch(`${BASE_URL}/categories`)
  if (!res.ok) throw new Error('Failed to fetch categories')
  const data = await res.json()
  return data.categories || []
}

export async function fetchCatalog(params: {
  q?: string
  category?: string
  community_id?: number
  min_rating?: number
  sort?: 'relevance' | 'rating' | 'reviews' | 'price_low' | 'price_high'
  limit?: number
  offset?: number
}): Promise<{ total: number; offset: number; limit: number; items: Item[] }> {
  const query = new URLSearchParams()
  if (params.q) query.set('q', params.q)
  if (params.sort && params.sort !== 'relevance') query.set('sort', params.sort)
  if (params.category && params.category !== 'all') query.set('category', params.category)
  if (params.community_id !== undefined && params.community_id !== null) query.set('community_id', String(params.community_id))
  if (params.min_rating) query.set('min_rating', String(params.min_rating))
  query.set('limit', String(params.limit || 18))
  query.set('offset', String(params.offset || 0))

  const res = await apiFetch(`${BASE_URL}/catalog?${query.toString()}`)
  if (!res.ok) throw new Error('Failed to fetch catalog')
  return res.json()
}

export async function fetchItemDetail(itemId: string): Promise<{ item: Item; co_occurrence_neighbors: Item[] }> {
  const res = await apiFetch(`${BASE_URL}/catalog/${encodeURIComponent(itemId)}`)
  if (!res.ok) throw new Error('Failed to fetch item details')
  return res.json()
}

export async function fetchRecommendations(params: {
  user_id?: string
  query?: string
  category?: string
  limit?: number
}): Promise<{ user_id: string; recommendations: Item[]; memory_summary: UserMemory }> {
  const res = await apiFetch(`${BASE_URL}/recommend`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      user_id: params.user_id || 'guest',
      query: params.query || '',
      category: params.category || null,
      limit: params.limit || 6
    })
  })
  if (!res.ok) throw new Error('Failed to fetch recommendations')
  return res.json()
}

export async function sendChatMessage(params: {
  user_id?: string
  message: string
  session_id?: string
}): Promise<{
  reply: string
  category_detected?: string
  items: Item[]
  clarification_needed?: boolean
  suggested_replies?: string[]
  memory_summary: UserMemory
}> {
  const res = await apiFetch(`${BASE_URL}/chat`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      user_id: params.user_id || 'guest',
      message: params.message,
      session_id: params.session_id || 'default'
    })
  })
  if (!res.ok) throw new Error('Failed to send chat message')
  return res.json()
}

export async function submitFeedback(params: {
  user_id: string
  item_id: string
  feedback_type: 'like' | 'dislike' | 'save' | 'unsave' | 'dismiss' | 'irrelevant'
  reason?: string
  note?: string
  session_id?: string
}): Promise<{
  success: boolean
  message: string
  record?: FeedbackRecord
  memory_state: UserMemory
}> {
  const res = await apiFetch(`${BASE_URL}/feedback`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(params)
  })
  if (!res.ok) throw new Error('Failed to submit feedback')
  return res.json()
}

export async function fetchUserFeedback(userId: string): Promise<{
  user_id: string
  total_feedback: number
  feedback_history: FeedbackRecord[]
  disliked_count: number
  liked_count: number
  saved_count: number
}> {
  const res = await apiFetch(`${BASE_URL}/user/feedback?user_id=${encodeURIComponent(userId)}`)
  if (!res.ok) throw new Error('Failed to fetch feedback history')
  return res.json()
}

export async function fetchEvaluationBenchmarks(): Promise<EvaluationData> {
  const res = await apiFetch(`${BASE_URL}/evaluate`)
  if (!res.ok) throw new Error('Failed to fetch evaluation benchmarks')
  return res.json()
}

// ----------------- AUTHENTICATION API -----------------

export async function registerUser(name: string, email: string, password: string): Promise<{
  success: boolean
  message: string
  // When Supabase requires email confirmation there is no user/token yet.
  needs_confirmation?: boolean
  user?: UserProfile
}> {
  const res = await apiFetch(`${BASE_URL}/auth/register`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ name, email, password })
  })
  const data = await res.json()
  if (!res.ok) throw new Error(data.detail || 'Registration failed')
  return data
}

export async function loginUserWithEmail(email: string, password: string): Promise<{
  success: boolean
  message: string
  user: UserProfile
}> {
  const res = await apiFetch(`${BASE_URL}/auth/login-email`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ email, password })
  })
  const data = await res.json()
  if (!res.ok) throw new Error(data.detail || 'Login failed')
  return data
}

export async function fetchCurrentUser(): Promise<UserProfile> {
  const res = await apiFetch(`${BASE_URL}/auth/me`)
  if (!res.ok) throw new Error('Failed to fetch user')
  const data = await res.json()
  return data.user
}

export async function fetchDemoUsers(): Promise<DemoUser[]> {
  const res = await apiFetch(`${BASE_URL}/auth/demo-users`)
  if (!res.ok) throw new Error('Failed to fetch demo users')
  const data = await res.json()
  return data.demo_users || []
}

// ----------------- PREFERENCES API -----------------

export async function fetchUserPreferences(userId: string): Promise<{
  preferences: UserPreferences
  memory_affinity: Record<number, number>
  /** Community id -> its top brands, for the learned-memory bars. */
  community_labels?: Record<string, string>
}> {
  const res = await apiFetch(`${BASE_URL}/user/preferences?user_id=${encodeURIComponent(userId)}`)
  if (!res.ok) throw new Error('Failed to fetch preferences')
  return res.json()
}

export async function saveUserPreferences(userId: string, preferences: Partial<UserPreferences>): Promise<{
  success: boolean
  user: UserProfile
  preferences: UserPreferences
  memory_affinity: Record<number, number>
  community_labels?: Record<string, string>
}> {
  const res = await apiFetch(`${BASE_URL}/user/preferences`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ user_id: userId, preferences })
  })
  const data = await res.json()
  if (!res.ok) throw new Error(data.detail || 'Failed to save preferences')
  return data
}

// ----------------- SAVED ITEMS API -----------------

export async function fetchSavedItems(userId: string): Promise<{
  total_saved: number
  items: Item[]
}> {
  const res = await apiFetch(`${BASE_URL}/user/saved-items?user_id=${encodeURIComponent(userId)}`)
  if (!res.ok) throw new Error('Failed to fetch saved items')
  return res.json()
}

export async function toggleSavedItem(userId: string, itemId: string): Promise<{
  item_id: string
  is_saved: boolean
  total_saved: number
}> {
  const res = await apiFetch(`${BASE_URL}/user/saved-items/toggle`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ user_id: userId, item_id: itemId })
  })
  if (!res.ok) throw new Error('Failed to toggle save item')
  return res.json()
}

// ----------------- CHAT SESSIONS API -----------------

export async function fetchChatSessions(userId: string): Promise<ChatSessionSummary[]> {
  const res = await apiFetch(`${BASE_URL}/chat/sessions?user_id=${encodeURIComponent(userId)}`)
  if (!res.ok) return []
  const data = await res.json()
  return data.sessions || []
}

export async function fetchChatSession(userId: string, sessionId: string): Promise<ChatSessionDetail> {
  const res = await apiFetch(`${BASE_URL}/chat/sessions/${encodeURIComponent(sessionId)}?user_id=${encodeURIComponent(userId)}`)
  if (!res.ok) throw new Error('Failed to fetch chat session')
  return res.json()
}

export async function saveChatSession(params: {
  user_id: string
  session_id?: string
  title?: string
  messages: ChatMessage[]
  /** Ids of messages to delete (a retried question and answer). Nothing else is ever removed by a save. */
  remove_ids?: string[]
}): Promise<ChatSessionDetail> {
  // merge: write by message id instead of replacing the chat, so a stale tab or the server's own save of the
  // same turn can never drop or duplicate messages.
  const res = await apiFetch(`${BASE_URL}/chat/sessions`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ ...params, merge: true })
  })
  const data = await res.json()
  if (!res.ok) throw new Error('Failed to save chat session')
  return data.session
}

/** Rename and/or pin a chat. */
export async function updateChatSession(sessionId: string, changes: { title?: string; pinned?: boolean }): Promise<{ title: string; pinned: boolean }> {
  const res = await apiFetch(`${BASE_URL}/chat/sessions/${encodeURIComponent(sessionId)}`, {
    method: 'PATCH',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(changes)
  })
  const data = await res.json().catch(() => ({}))
  if (!res.ok) throw new Error(data.detail || 'Could not update this chat.')
  return data
}

export async function deleteChatSession(userId: string, sessionId: string): Promise<boolean> {
  const res = await apiFetch(`${BASE_URL}/chat/sessions/${encodeURIComponent(sessionId)}?user_id=${encodeURIComponent(userId)}`, {
    method: 'DELETE'
  })
  return res.ok
}

// Backward-compatible helpers for legacy components
export async function loginUser(username: string): Promise<{ success: boolean; user: DemoUser }> {
  return {
    success: true,
    user: {
      username: username.toLowerCase().replace(/\s+/g, '_'),
      name: username,
      user_id: username.toLowerCase().replace(/\s+/g, '_'),
      role: 'Standard User'
    }
  }
}

export async function fetchUserProfile(userId: string): Promise<{
  memory: UserMemory
  liked_items: Item[]
  history_items: Item[]
}> {
  return {
    memory: {
      user_id: userId,
      history_count: 0,
      recent_history: [],
      liked_count: 0,
      disliked_count: 0,
      feedback_events: 0,
      decay_factor: 0.85,
      community_affinity: {},
      weighted_history_summary: {}
    },
    liked_items: [],
    history_items: []
  }
}


// ----------------- SETTINGS API -----------------

async function jsonOrThrow<T>(res: Response, fallback: string): Promise<T> {
  const data = await res.json().catch(() => ({}))
  if (!res.ok) throw new Error(data.detail || fallback)
  return data
}

/** Emails a reset link to /reset-password. The answer is the same whether or not the account exists. */
export async function requestPasswordReset(email: string): Promise<{ message: string }> {
  return jsonOrThrow(await fetch(`${BASE_URL}/auth/forgot-password`, {
    method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ email })
  }), 'Could not send the reset link')
}

/** Sets a new password with the access token from the reset link; ends every session of that account. */
export async function resetPassword(access_token: string, password: string): Promise<{ message: string }> {
  return jsonOrThrow(await fetch(`${BASE_URL}/auth/reset-password`, {
    method: 'POST', credentials: 'include', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ access_token, password })
  }), 'Could not update the password')
}

export async function fetchAccount(): Promise<{ user: UserProfile; account: AccountInfo }> {
  return jsonOrThrow(await apiFetch(`${BASE_URL}/auth/me`), 'Failed to load account')
}

export async function updateProfile(fields: { name?: string; role?: string; bio?: string }): Promise<{ user: UserProfile }> {
  return jsonOrThrow(await apiFetch(`${BASE_URL}/user/profile`, {
    method: 'PATCH', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(fields)
  }), 'Failed to update profile')
}

export async function changePassword(current_password: string, new_password: string): Promise<{ message: string }> {
  return jsonOrThrow(await apiFetch(`${BASE_URL}/auth/change-password`, {
    method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ current_password, new_password })
  }), 'Failed to change password')
}

export async function logoutEverywhere(): Promise<{ signed_out: number }> {
  return jsonOrThrow(await apiFetch(`${BASE_URL}/auth/logout-all`, { method: 'POST' }), 'Failed to sign out other sessions')
}

export async function exportMyData(): Promise<Record<string, unknown>> {
  return jsonOrThrow(await apiFetch(`${BASE_URL}/user/export`), 'Failed to export data')
}

export async function clearChatHistory(): Promise<{ deleted: number }> {
  return jsonOrThrow(await apiFetch(`${BASE_URL}/chat/sessions`, { method: 'DELETE' }), 'Failed to clear chat history')
}

export async function clearSavedItems(): Promise<{ deleted: number }> {
  return jsonOrThrow(await apiFetch(`${BASE_URL}/user/saved-items`, { method: 'DELETE' }), 'Failed to clear saved items')
}

export async function resetMemory(): Promise<{ success: boolean }> {
  return jsonOrThrow(await apiFetch(`${BASE_URL}/user/memory/reset`, { method: 'POST' }), 'Failed to reset memory')
}

export async function deleteAccount(): Promise<{ supabase_login_removed: boolean }> {
  return jsonOrThrow(await apiFetch(`${BASE_URL}/user/account`, {
    method: 'DELETE', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ confirm: 'DELETE' })
  }), 'Failed to delete account')
}


// ----------------- CHAT STREAMING, CONSTRAINTS, INSIGHTS -----------------

export type ChatMeta = {
  items: Item[]
  suggested_replies?: string[]
  clarification_needed?: boolean
  sources?: string[]
  llm?: { used: boolean; model?: string | null; mode?: string }
  extracted_constraints?: ChatConstraints
  memory_summary?: UserMemory
  title?: string
  mode?: string
  web_results?: import('./types').WebProduct[]
  web_sources?: import('./types').WebSource[]
}
export type ChatDone = { reply: string; llm?: ChatMeta['llm']; items?: Item[]; suggested_replies?: string[] }

/** POST /api/chat/stream and read its server-sent events: meta first, text deltas, then done. */
export async function streamChat(
  params: {
    user_id?: string; message: string; session_id?: string; signal?: AbortSignal
    /** Ids of the two chat messages this exchange becomes, so the server's save and ours are the same messages. */
    user_message_id?: string; reply_id?: string
    /** Ids of the exchange a Retry replaces. */
    replaces?: string[]
    /** Catalog id of the product the question is about ("Ask about it in chat"). */
    about_item_id?: string
  },
  on: { meta: (m: ChatMeta) => void; delta: (text: string) => void; offTopic: () => void; status?: (text: string) => void }
): Promise<ChatDone> {
  const res = await apiFetch(`${BASE_URL}/chat/stream`, {
    method: 'POST',
    signal: params.signal,
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      user_id: params.user_id || 'guest', message: params.message, session_id: params.session_id || 'default',
      user_message_id: params.user_message_id, reply_id: params.reply_id, replaces: params.replaces?.length ? params.replaces : undefined,
      about_item_id: params.about_item_id
    })
  })
  if (!res.ok || !res.body) throw new Error('Failed to send chat message')
  const reader = res.body.getReader()
  const decoder = new TextDecoder()
  let buffer = ''
  let done: ChatDone | null = null
  for (;;) {
    const { value, done: finished } = await reader.read()
    if (finished) break
    buffer += decoder.decode(value, { stream: true })
    let sep: number
    while ((sep = buffer.indexOf('\n\n')) !== -1) {
      const block = buffer.slice(0, sep)
      buffer = buffer.slice(sep + 2)
      const event = /^event: (.*)$/m.exec(block)?.[1]
      const data = /^data: (.*)$/m.exec(block)?.[1]
      if (!event || data === undefined) continue
      const payload = JSON.parse(data)
      if (event === 'meta') on.meta(payload)
      else if (event === 'delta') on.delta(payload.text)
      else if (event === 'off_topic') on.offTopic()
      else if (event === 'status') on.status?.(payload.text)
      else if (event === 'done') done = payload
    }
  }
  if (!done) throw new Error('The reply stream ended early')
  return done
}

export async function removeChatConstraint(params: { user_id?: string; session_id: string; key: string; value?: string }): Promise<{
  reply: string; items: Item[]; extracted_constraints?: ChatConstraints; sources?: string[]; llm?: ChatMeta['llm']
  suggested_replies?: string[]; expired?: boolean
}> {
  return jsonOrThrow(await apiFetch(`${BASE_URL}/chat/constraints`, {
    method: 'POST', headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ user_id: params.user_id || 'guest', session_id: params.session_id, key: params.key, value: params.value })
  }), 'Failed to update constraints')
}

export async function fetchInsights(): Promise<InsightsData> {
  return jsonOrThrow(await apiFetch(`${BASE_URL}/user/insights`), 'Failed to load insights')
}

export async function recordInteraction(itemId: string): Promise<void> {
  await apiFetch(`${BASE_URL}/user/interaction`, {
    method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ item_id: itemId })
  }).catch(() => {})
}

// ----------------- LINK VERIFICATION -----------------

export type LinkCheck = {
  url: string
  host: string
  status: 'verified' | 'reachable' | 'blocked' | 'broken' | 'unsafe'
  site_type: 'official' | 'retailer' | 'review' | 'other'
  https: boolean
  http_status: number | null
  title: string
  final_url: string
  /** The source page's share image, set only when the page is about this one product. */
  image?: string
}

/** Server fetches each link (safely) and reports whether it loads and mentions the product. */
export async function verifyLinks(links: { url: string; name: string; brand: string }[]): Promise<LinkCheck[]> {
  const res = await jsonOrThrow<{ results: LinkCheck[] }>(await apiFetch(`${BASE_URL}/web/verify`, {
    method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ links })
  }), 'Failed to check links')
  return res.results
}
