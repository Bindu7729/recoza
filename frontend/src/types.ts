export interface RankingMeta {
  comm_score: number;
  cf_score: number;
  verified: boolean;
  final_score: number;
}

export interface Explanation {
  item_id: string;
  primary_reason: string;
  community_context: string;
  graph_path: string;
  recency_reason?: string;
  matching_attributes?: string[];
  limitations?: string;
  trust_badge: string;
  average_rating: number;
  rating_count: number;
  community_id: number;
}

export interface Item {
  item_id: string;
  title: string;
  category: string;
  cluster_name?: string;
  /** null when the catalog has no data for it; never filled with a made-up value. */
  store: string | null;
  average_rating: number | null;
  rating_number: number | null;
  /** false for items the source dataset never described (placeholder "Toy Item <ASIN>" title). */
  has_details?: boolean;
  /** Curated items only: key specs, ' | '-separated. */
  specs?: string;
  /** Written description from the catalog data; only some items have one, and it is never invented. */
  description?: string;
  /** 5 for most items; 10 for the IMDb-scored movies. */
  rating_scale?: number;
  /** The rating on a 5-point scale, comparable across categories. */
  rating_5?: number | null;
  price: number | null;
  price_currency?: 'USD' | 'INR';
  /** The price in US dollars (converted for ₹ items), for comparing and sorting across currencies. */
  price_usd?: number | null;
  price_formatted?: string;
  community_name?: string;
  image_url?: string | null;
  community_id: number;
  popularity: number;
  degree?: number;
  ranking_meta?: RankingMeta;
  explanation?: Explanation;
}

export interface UserPreferences {
  interests: string[];
  relevance_weight: number;
  familiarity_weight: number;
  discovery_weight: number;
  priority_mode: boolean;
  price_range: [number, number];
  ai_mode?: 'llm' | 'rule';
  results_count?: 3 | 4 | 6;
  show_explanations?: boolean;
  memory_decay?: number;
  card_density?: 'comfortable' | 'compact';
  web_search?: boolean;
}

export interface AccountInfo {
  type: 'demo' | 'supabase' | 'local';
  active_sessions: number;
  llm_available: boolean;
  /** Web search runs on the same Groq key as the LLM. */
  web_search_available?: boolean;
  supabase_admin_delete: boolean;
}

export interface UserProfile {
  user_id: string;
  name: string;
  email: string;
  role: string;
  bio?: string;
  is_first_time: boolean;
  created_at?: number;
  preferences: UserPreferences;
}

export interface UserMemory {
  user_id: string;
  history_count: number;
  recent_history: Array<{ item_id: string; title: string; timestamp: number }>;
  liked_count: number;
  disliked_count: number;
  feedback_events: number;
  decay_factor: number;
  community_affinity: Record<number, number>;
  weighted_history_summary: Record<string, number>;
}

export interface ChatMessage {
  id: string;
  sender: 'user' | 'assistant';
  text: string;
  timestamp: number;
  items?: Item[];
  clarification_needed?: boolean;
  suggested_replies?: string[];
  /** Knowledge-base passages the reply drew on. */
  sources?: string[];
  /** How the reply text was produced. */
  llm?: { used: boolean; model?: string | null; mode?: string };
  /** Constraints active after this turn (editable chips). */
  constraints?: ChatConstraints;
  streaming?: boolean;
  /** The user pressed Stop: the text and products are what had arrived by then. */
  stopped?: boolean;
  /** 'web' when the answer came from web search (product not in the catalog). */
  mode?: string;
  web_results?: WebProduct[];
  web_sources?: WebSource[];
}

export interface WebProduct {
  name: string;
  brand: string;
  price: string;
  highlights: string[];
  why: string;
  url: string;
}

export interface WebSource {
  title: string;
  url: string;
}

export interface ChatConstraints {
  domain_type?: string | null;
  category?: string | null;
  is_educational?: boolean;
  is_building?: boolean;
  max_budget?: number | null;
  budget_currency?: 'USD' | 'INR' | null;
  min_rating?: number;
  exclusions?: string[];
  target_audience?: string | null;
}

export interface InsightsData {
  alpha: number;
  lambda: number;
  counts: { interactions: number; liked: number; disliked: number; saved: number; feedback: number; queries: number };
  history: Array<{ item_id: string; title: string; timestamp: number; weight: number; liked: boolean; disliked: boolean; community_id: number; community: string }>;
  affinity: Array<{ community_id: number; community: string; weight: number }>;
  /** Interests chosen in Settings: they steer ranking but are not activity. */
  interests?: string[];
  feedback: FeedbackRecord[];
  recent_queries: string[];
  activity: {
    total: number;
    by_mode: Record<'catalog' | 'web' | 'project' | 'chat' | 'none', number>;
    recent: Array<{ query: string; mode: string; results: number; session_id: string; timestamp: number }>;
  };
  generated_at: number;
}

export interface FeedbackRecord {
  item_id: string;
  title: string;
  category: string;
  community_id: number;
  community_name?: string;
  image_url?: string;
  type: 'like' | 'dislike' | 'save' | 'unsave' | 'irrelevant';
  reason?: string;
  note?: string;
  timestamp: number;
}

export interface BenchmarkMetrics {
  "HR@5": number;
  "HR@10": number;
  "NDCG@5": number;
  "NDCG@10": number;
  "Comm_ILD@10": number;
  "Latency_ms": number;
  "HR@10_95CI"?: [number, number];
}

export interface AblationItem {
  configuration: string;
  hr_10: number;
  ndcg_10: number;
  comm_ild_10: number;
  diversity_delta?: string;
  description: string;
}

export interface EvaluationData {
  dataset: string;
  catalog_items: number;
  graph_edges: number;
  communities: number;
  modularity_q: number;
  /** Re-run by backend/tests/run_offline_benchmark.py: test item vs 99 sampled items. */
  benchmarks: Record<string, BenchmarkMetrics>;
  /** Same re-run, test item vs the whole catalog. */
  benchmarks_full_catalog?: Record<string, BenchmarkMetrics>;
  /** Numbers from the original script, which the re-run could not reproduce. */
  benchmarks_reported?: Record<string, BenchmarkMetrics>;
  protocol?: { test_users?: number; train_interactions?: number; mmr_lambda?: number; generated_at?: string };
  ablation_study: AblationItem[];
  key_takeaways: string[];
}

export interface ChatSessionSummary {
  session_id: string;
  title: string;
  created_at: number;
  updated_at: number;
  message_count: number;
  pinned?: boolean;
}

export interface ChatSessionDetail {
  session_id: string;
  title: string;
  created_at: number;
  updated_at: number;
  messages: ChatMessage[];
}

export interface Stats {
  total_items: number;
  total_interactions: number;
  unique_communities: number;
  modularity_q: number;
  graph_edges: number;
  catalog_domain: string;
}

export interface DemoUser {
  username: string;
  name: string;
  user_id: string;
  role: string;
}
