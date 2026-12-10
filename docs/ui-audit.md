# Recoza app audit: signed-in pages

Audited on 10 Dec 2026, in the browser at 1440px and 375px wide while signed in, plus a scan of the code.
Pages: Assistant (new and with results), Discover, Saved (3 tabs), History, Insights, all 8 Settings sections,
catalog product page, web product page, onboarding, and the in-app 404.

**The short version:** the look (paper, ink, rust) is consistent now. What still reads as "AI slop" comes from three things:

1. **The data looks fake.** 2,132 of the 2,426 catalog items (88%) are titled "Toy Item B0C2LPG6W2". Only 27 items have a
   price. Laptops and gear use Unsplash stock photos, not the real product. Every "Why" line on the cards is the same template.
2. **Internal terms leak to users.** Cluster #3, Louvain #1, Degree: 41, ASIN, MMR, "dynamic memory vector",
   "Topological Co-occurrence Neighbors". The 14 communities already have real names ("STEM & Learning Toys") that the UI doesn't use.
3. **Older screens were never redesigned.** Saved, Discover, the product page and onboarding still have the
   previous style: `aurora-*` classes in 7 files, pastel pills and tiny 11px text. Next to the redesigned chat and settings, they feel unfinished.

Fix the data first (P0). No amount of styling makes "Toy Item B0829DTJ39 · Price unavailable · Degree: 77" look real.

> **Status, 10 Dec 2026 — data step done.** P0 #1–3 and #7 are fixed: all 2,132 placeholder rows were filled from
> Amazon Reviews 2023 (real titles, stores, ratings, 2,131 photos, 1,544 USD prices), and the app no longer invents
> ratings, review counts, store names or image links. #4 (stock photos on the 27 curated items) is still open.
>
> **Status, 11 Dec 2026 — wording step done.** P0 #5, #6 and #8 are fixed. Categories now come from each product's
> title (the Louvain communities turned out to be 4 large mixed groups plus singletons, so no category name fits them);
> communities are labelled by their top brands. Explanations are built per item; chat replies, follow-up chips and
> titles are plain; and Cluster #, Louvain, Degree, ASIN, MMR and "% match" are gone from every page except
> Settings → Research & system.
>
> **Status, 11 Dec 2026 — redesign step done.** The product page, Saved (now Saved + Your feedback; the duplicate
> past-chats tab is gone), Discover (type chips, sort, photo cards, Show more) and onboarding (two questions, shared
> interest list, no longer reachable after setup) match the rest of the app.
>
> **Status, 11 Dec 2026 — polish step done.** Stock photos removed from the 27 curated items (P0 #4; they show an icon
> and their headline spec instead), chat has Stop / Copy / Ask again and loading cards, the dislike dialog is restyled,
> Saved / Discover / History / 404 share one empty state, and Insights / History are cleaned up. No `aurora-*`,
> `shadow-e1` or `bg-gradient-to-*` classes remain in the app. Still open: Edit-last-message in chat, and the P2 polish.

---

## P0: makes the product look broken or fake

| # | Where | What's wrong | Suggested fix |
|---|-------|--------------|---------------|
| 1 | Discover, chat, product page, Insights | **88% of items are named "Toy Item <ASIN>".** The metadata for those ASINs was never loaded. | Backfill the titles (and images) from the Amazon Reviews 2023 metadata file for Toys & Games. Until then, hide untitled items from Discover and from chat results rather than showing an ID. |
| 2 | Discover, product page | **"Price unavailable" on almost every card** (27 of 2,426 items have a price). | Load prices from the same metadata, or drop the price slot when it's empty instead of printing "Price unavailable" in bold on every card. |
| 3 | Chat cards, Discover | **Blank image frames.** Older Amazon image links work, but newer ASINs return a 43-byte transparent GIF with HTTP 200, so the `<img>` "loads" and nothing shows. | Use the image URLs from the metadata. Client side: treat `naturalWidth < 10` as an error and show a real placeholder (category icon plus name). |
| 4 | Chat cards and product page (laptops, cameras, audio) | **Stock photos.** All 27 curated items use Unsplash images: "Acer Swift Go 14" shows a random laptop, two MacBooks share a look. | Use manufacturer or retailer product images, or a neutral placeholder. A wrong photo is worse than none. |
| 5 | Chat cards ("Why:") | **Template explanation.** Every card says "Directly satisfies your request '<your query>'… Manufactured by X with verified 4.5★…" (`engine/explainer.py:128`). | Lead with what is different about *this* item: the spec that matched, the price against your budget, the rating against the others shown. Never echo the query back. |
| 6 | Chat title, filter chips | **Wrong category on non-toy questions.** "a laptop for coding under ₹70,000" was titled **"STEM & Learning Toys under ₹70,000"** and got a "STEM & Learning Toys" filter chip. | Don't apply toy community labels when `domain_type` is laptops, movies or gear, and build the title from the domain instead. |
| 7 | Backend `graph_engine.get_item` | **Made-up fallbacks:** `average_rating` defaults to 4.5, `rating_number` to 100, `store` to "Verified Catalog Store". The frontend repeats them in `SavedItemsView` and `ItemDetailModal` (4.7, "150+"). | Return `null` and let the UI say "No ratings yet" or leave the field out. Inventing ratings is a trust problem. |
| 8 | Community labels | **Labels don't fit their items.** "LEGO Creator Mighty Dinosaur" sits in *Puzzles & Family Board Games*, and Insights says a LEGO-only history is "53% Puzzles". | `COMMUNITY_NAMES` was assigned by hand to Louvain IDs. Re-derive each name from the most common words in that community's titles, or check them manually. |

## P1: static, generic or inconsistent

### Discover (`components/CatalogExplorer.tsx`)
- Text-only cards with **no image**, and mono "Cluster #1" / "Degree: 41" as the main details. Show the image, the community *name* and rating; drop Degree.
- The 14-community dropdown is the only filter. Add community chips (with counts), sorting (rating, most reviewed, price) and a price filter.
- Plain pagination ("Page 1 of 203") at the bottom. Use "Load more", or show a range count ("1–12 of 2,426").
- No hover state, no save button on cards, no link to "ask the assistant about this".

### Assistant (`components/dashboard/Dashboard.tsx`)
- The **"46% match" / "37% match"** stickers make good picks look weak, because MMR scores aren't percentages. Show rank ("Top pick", "#2"), or keep the score inside "Why this?".
- **Six actions per card** (Why this?, Buy, Similar, Save, Like, Dislike), all as small icons. Keep Save and Buy visible and move Similar, Like and Dislike into a ⋯ menu or a hover row.
- The follow-up chips ("Show cheaper options…") are the same 4 on every reply. Generate them from the reply, or hide them when generic.
- "Grounded in the Recoza catalog graph" sits under the title even when the answer came from a **web search**. Make it reflect the reply.
- Each chat's first stored message is the greeting "Welcome back, Demo! I'm your Recoza conversational advisor…". It appears in every History transcript. Don't persist the greeting.
- No message actions (copy, retry, edit last question) and no way to stop a streaming reply.
- No skeleton cards while ranking: only "Ranking candidates…" with dots.

### Saved (`components/saved/SavedItemsView.tsx`)
- **Old design throughout:** 10 `aurora-*` uses, tabs placed *above* the page title, and an empty state floating in a card.
- The **"Past Conversations" tab duplicates History.** Remove it.
- Heavy jargon in the copy: "Observable Feedback & Preference Memory", "LIKED (+50% BOOST)", "DISLIKED (FILTERED)", "RECENCY DECAY (α)", "with GraphRAG". Use "Your feedback", "Liked", "Hidden" instead.
- Title Case in the empty state ("No Saved Items Found", "Start Discovering Items"); the rest of the app uses sentence case.
- Rebuild it with `PageHeader` plus the settings-style tabs (`Segmented`), and catalog cards that match chat.

### History (`app/HistoryPage.tsx`)
- Auto titles are lowercase fragments ("under ₹50,000", "Hi", "Toys"). Write a short title from the first question, with capitals ("Phones under ₹50,000").
- Three identical "STEM & Learning Toys under ₹70,000" chats in a row. Group by day ("Today", "Yesterday", "Earlier") and show the first question as a second line.
- The transcript header is plain (`shadow-e1` card). Give it the same header as the web product page.

### Insights (`app/InsightsPage.tsx`)
- **Repeats itself:** "Recent questions" duplicates "Search activity", and the same question appears 3–4 times in a row. Deduplicate repeated questions within a short window, and drop one of the two lists.
- **"Questions asked: 25"** next to 8 listed, with no explanation of the difference.
- The formula copy ("Each interaction counts α^Δ…", "Diversity λ = 0.65") belongs in Settings → Research, not on a user page. Say it plainly: "Recent activity counts more than older activity."
- Six number tiles with no trend. Add a tiny 7-day sparkline or "+3 this week".
- Long-term memory lists raw item titles (including "Toy Item B09PH94SZC") with decimal weights. Show image, name, and a bar instead of 0.72.

### Catalog product page (`components/ItemDetail.tsx`)
- **Old design:** an `aurora-card` wrapper, pastel badges, and an "Ask About This Item" glow button.
- Jargon everywhere: "Louvain #1", "ASIN:" stamped on the image, "GraphRAG-MAR Ranking Explanation", "Louvain Modularity Grounded",
  "Topological Co-occurrence Neighbors (Dataset Edges)", "Traversing 63,745 graph edges…".
  Use "Why Recoza suggests it", "People who liked this also liked", and the community name.
- Neighbours show "Toy Item B07…" with "Price unavailable" and "Cluster #1": four empty-looking tiles. Show images, and hide untitled items.
- The like and dislike buttons are pastel squares with no labels, and there's no confirmation after liking. Add a label and a "Saved to your taste" toast.
- Rebuild the layout to match the **web product page**, which already has the right structure: header, highlights, aside with Where to buy and Source.

### Onboarding (`components/onboarding/PreferenceSetup.tsx`)
- Old style (5 `aurora-*` uses), "**Step 1 of 1**", and copy like "Grounds your initial dynamic memory vector in corresponding knowledge graph communities".
- Reachable after onboarding is done: `/onboarding` shows the form again for existing users.
- Its interest list differs from Settings → Personalization (different descriptions). Share one `INTERESTS` constant.
- Three sliders on day one is a lot. Ask for interests and a budget only; leave the weights to Settings.

### Settings
- In good shape after the last two rounds. Remaining points:
  - "What Recoza has learned" shows "Community #3": use the community name.
  - Research & system is still technical by nature. Fine, but keep it the *only* place for α, λ and MMR.

### 404 and empty states
- The 404 page is bare (a big title plus one button). Add the search box or the 4 chat starters, so a dead end becomes a next step.
- Empty states differ from page to page (Saved, Discover search, History). Use one shared `EmptyState` with an icon, a one-line reason and one action.

## P2: polish and hygiene

- **Dead code:** `components/ItemDetailModal.tsx` (234 lines) isn't imported anywhere. Delete it.
- **Leftover classes:** `aurora-card`, `aurora-pill`, `bg-gradient-to-*` and `shadow-e1` survive in HistoryPage, InsightsPage, ItemDetail, Dashboard, PreferenceSetup and SavedItemsView. Remove them as each page is redone.
- **Text sizes:** many `text-[11px]` labels in the older screens. The redesigned pages use 12–13px for secondary text.
- **Number formatting:** curated prices show "₹59,990" but the backend can also emit "INR 59,990" (`get_item`). Pick one.
- **Motion:** only chat has entrance motion. Discover, Saved and History cards appear all at once. Reuse the same 0.25s fade-up with a small stagger.
- **Phone:** no page scrolls sideways at 375px, but Discover and Insights are long single columns of tall cards. Use 2-up tiles for the stats, and compact cards with images in Discover.

---

## Suggested order

1. **Data pass (P0 #1–4, #7):** load real titles, images and prices from the Amazon metadata; stop inventing ratings. This does more for the look than any restyle.
2. **Language pass (P0 #5–6, #8 + jargon lists above):** community names everywhere, plain-English explanations, fixed chat titles.
3. **Redesign the four old screens** to match chat and settings: product page → Saved → Discover → onboarding.
4. **Insights and History cleanup**, then the P2 polish.
