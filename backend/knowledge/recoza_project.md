# Recoza knowledge base

Source of truth for the Recoza chat assistant. Each "##" section is one retrievable passage.
Keep it factual: the assistant answers project questions only from these passages.

## What Recoza is
Keywords: overview, about, purpose, goal, what is this, introduction, summary.
Recoza is the web application of GraphRAG-MAR, "An Explainable Conversational Multi-Agent Recommendation System Using Dynamic Community Graphs", a final-year B.Tech Computer Science and Engineering major project. Users describe what they want in natural language. Recoza remembers their constraints across turns, retrieves candidate products through a product co-occurrence graph and its communities, verifies each candidate against the constraints, re-ranks for diversity, and explains why every product was recommended. The goal is recommendations that are relevant, diverse, personalised and grounded in real catalog and graph evidence.

## How to use the chat
Keywords: usage, examples, prompts, follow-up, refine, commands, help, tips, start.
Describe what you want in plain words, for example "creative building toy for a 6-year-old under $40", "cooperative board game for a family of 4", "lightweight laptop for programming under ₹70,000" or "sci-fi movie like Interstellar". You can then refine without starting over: "show cheaper options", "I prefer higher ratings", "show something similar", "remove the second one", "only educational ones", "show five options", "try another category", or "why did you recommend this?". Constraints such as budget, exclusions and domain carry over between turns in the same conversation until you change them. Starting a new chat resets them. Use the like, dislike and save buttons on cards to teach your long-term preferences.

## Catalog and data
Keywords: dataset, products, items, amazon, toys, prices, currency, domains, laptops, movies, size.
The core dataset is Amazon Reviews Toys & Games: 2,399 products and 9,514 user interactions. Toy prices come from Amazon in US dollars, and many toys have no price in the source data. A small curated set of 27 extra products shows the pipeline working in other domains: 8 laptops, 8 movies, 6 photography and creator gear items, and 5 audio and lifestyle tech items, priced in Indian rupees. The full catalog therefore has 2,426 items. Graph-verified recommendations only ever come from this catalog. For products the catalog does not carry (phones, TVs, other brands), the chat can search the web instead; see "Web search for products outside the catalog".

## Pipeline overview
Keywords: architecture, how it works, how does it work, stages, agents, steps, workflow, process, decide, choose, select.
GraphRAG-MAR follows the idea of specialised agents from the CG-MAR base paper, implemented as deterministic Python stages rather than separate autonomous LLM agents. The stages are: 1) Understand: extract domain, budget, age, brand, count and exclusions from the message. 2) Retrieve: gather candidates from graph neighbours, the user's strongest communities and a text or domain search. 3) Verify: drop candidates that break hard constraints. 4) Score: combine community affinity, collaborative similarity, text match, rating and a graph-connection check. 5) Diversify: an MMR-style re-ranking. 6) Explain: build an evidence-based explanation per item. The Groq language model only writes the final chat reply from the verified results; it does not choose or rank products.

## Conversational understanding
Keywords: intent, extraction, parsing, constraints, budget, exclusions, understand, nlp, language.
Constraint extraction is rule-based (conversational_agent.py). It detects the domain (toys, games, laptops, movies, photography, audio tech), a maximum budget, minimum rating, target audience or age, educational or building focus, requested number of results, and exclusion words such as "no plastic" or "no LEGO". It also recognises follow-up intents: cheaper, higher quality, similar to an earlier item, remove an item, explain why, ban a category and change the count. Greetings and very vague requests get a clarifying question instead of random products.

## Dual-tier memory
Keywords: memory, short-term, long-term, history, preferences, decay, alpha, recency, likes, dislikes, personalisation.
Recoza keeps two kinds of memory (memory.py). Short-term memory is the state of the current conversation session: domain, category, budget, minimum rating, exclusions, educational or building focus, requested count and the last recommended items. Long-term memory is the user's interaction history. Each past interaction gets weight w = α^Δ, where the decay factor alpha (α) = 0.85 and Δ is the number of interactions that happened after it, so recent items count more. Explicitly liked items get a 1.5× boost, and disliked items are removed from the history weights entirely. Long-term weights produce a community affinity profile used during retrieval and scoring.

## Community graph
Keywords: graph, co-occurrence, jaccard, louvain, communities, clusters, modularity, edges, nodes, network.
Products are linked in an item co-occurrence graph when the same users interacted with both. Edge strength is based on Jaccard similarity: the number of shared users divided by the number of users of either item. Louvain community detection splits the graph into 14 communities with modularity Q = 0.2306. The runtime graph keeps 63,745 edges. According to the project report, the full pairwise graph has 567,866 edges and is pruned with a neighbourhood size of W = 60. Communities include building and construction sets, puzzles and family board games, STEM and learning toys, arts and creative crafts, pretend play and dolls, vehicles and action playsets, and outdoor and active play. The 27 curated non-toy items have no community and appear as "General Catalog".

## Scoring formula
Keywords: score, scoring, ranking, rank, weights, formula, relevance, calculate, order.
The ranking score used at runtime (ranking.py) is: score = 0.35 × community affinity + 0.30 × collaborative similarity + text match bonus + 0.15 × (rating − 4.0) + verification bonus. The text match bonus is up to 0.40 for query words found in the title, store or cluster name, plus 0.20 for a real product title and extra domain bonuses for games, educational or building items. The verification bonus is +0.05 if the item is connected to the user or the query, otherwise −0.10. Note: the project report describes a different weighting (text 45%, age 15%, rating 15%, community 10%, collaborative filtering 5%); the code above is what actually runs.

## Diversity with MMR
Keywords: diverse, diversity, variety, mmr, maximal marginal relevance, lambda, duplicates, repetitive, similar results.
To avoid ten near-identical results, Recoza applies an MMR-style (Maximal Marginal Relevance) re-ranking. For each next pick it takes the candidate with the highest value of score − (1 − λ) × 0.25 × (number of already picked items from the same community), minus 0.10 if the user has already seen the item. The running engine uses lambda (λ) = 0.65. Duplicate products are always removed. This is a community-based approximation of MMR, not a similarity-matrix MMR.

## Constraint verification
Keywords: verify, verification, check, filter, constraints, budget check, exclusions, validation, missing price.
Before anything is shown, each candidate is checked: it must exist in the catalog, match the requested domain and category, meet the minimum rating, contain none of the exclusion words, not be disliked, and be within budget when the product has a price. Items with no price cannot be checked against a budget; their explanation says so in the limitations field. If nothing passes, Recoza says so and suggests relaxing a constraint rather than showing unrelated popular items.

## Explanations
Keywords: explain, explanation, why, reason, evidence, transparency, explainable, generated, justification.
Every recommended item comes with an explanation built from catalog fields and graph statistics (explainer.py), never written freely by a model. Fields: primary_reason (why it fits the request, with rating and review count), matching_attributes (brand, rating, cluster, type, focus, price), community_context (which community it came from and whether MMR surfaced it), graph_path (recorded interactions and graph degree), limitations (what could not be verified, such as a missing price) and a trust badge. Users can open "Why this?" on a card or ask "why did you recommend this?".

## Evaluation results
Keywords: evaluation, results, metrics, benchmark, accuracy, hr@10, ndcg, performance, baselines, comparison, experiments.
The offline benchmark uses a chronological leave-one-out protocol on Amazon Toys & Games. Results: PopRec HR@10 0.095, NDCG@10 0.0401; ItemCF HR@10 0.165, NDCG@10 0.1058; CG-MAR base HR@10 0.200, NDCG@10 0.1316, Comm-ILD@10 0.1342; GraphRAG-MAR HR@10 0.220, NDCG@10 0.1417, Comm-ILD@10 0.2088. GraphRAG-MAR improves HR@10, NDCG@10 and community diversity over the CG-MAR base, but its HR@5 is lower (0.145 vs 0.155). Caveats: the benchmark run used λ = 0.70 while the app uses 0.65, the script that produced the numbers is not yet in the repository so they have not been re-run independently, no significance test has been done, and the extra domains are not part of the benchmark.

## Base paper and what is new
Keywords: cg-mar, base paper, ieee, novelty, contribution, difference, related work, original, extension.
The project builds on "CG-MAR: LLM-Based Multi-Agent Recommendation System via Community Graph" by Xingfa Yang and Jun Yin, IEEE Access, DOI 10.1109/ACCESS.2026.3709706. CG-MAR proposed community-graph-based candidate organisation and five agents: candidate retrieval, ranking, refinement, verification and preference memory. GraphRAG-MAR is not an exact reproduction. It adds conversational constraint extraction, short-term and long-term memory with exponential recency decay, hard constraint verification, community-aware MMR diversity, field-level grounded explanations, feedback-driven preference updates and an LLM layer that phrases answers from verified evidence. The individual techniques are not new on their own; the contribution is integrating them.

## Accounts and privacy
Keywords: privacy, private, data, security, safe, login, sign in, account, password, supabase, stored, groq, shared.
Sign-in uses Supabase Auth with email and password. Preferences, saved items, feedback and chat history are stored by the Recoza backend and linked to the Supabase user. Two demo profiles (Alex Rivera and Sarah Jenkins) are available for quick testing. Conversation constraints live only in the current session. Chat messages are sent to Groq to generate replies.

## Web search for products outside the catalog
Keywords: web, internet, online, search, phones, tv, brands, outside catalog, not in catalog, live prices, sources.
When a request has no relevant match in the catalog (for example a phone or a TV), Recoza does not show unrelated catalog items. A relevance check first confirms that results match what was asked. If they do not, the chat searches the web using Groq's built-in browser search and returns up to five products with prices, key specs and a link to the page they came from. Only links that appeared in the actual search results are shown. Web results are clearly labelled and kept separate from catalog recommendations: they are not graph-verified, not ranked by GraphRAG-MAR and do not update preference memory. Prices come from the source pages and can change. Users can turn web search off in Settings.

## Known limitations
Keywords: limitations, weaknesses, drawbacks, issues, problems, future work, cannot, missing.
Constraint extraction is rule-based, so unusual phrasing can be missed. Many toys have no price, so budgets cannot be verified for them. The non-toy domains have only 27 items. Explanation quality has not been evaluated with human judges. The offline benchmark has not been independently re-run. The LLM can phrase answers and answer project questions, but it never adds products or facts that are not in the retrieved context.
