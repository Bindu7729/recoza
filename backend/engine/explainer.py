"""
Recoza explanation engine.

Every explanation is built from facts about the item itself, in plain words: what it is bought with,
which of the user's words it matches, its price against their budget, and its brand and rating.
It never repeats the question back, and never prints a value the catalog doesn't have.
"""
import re

try:
    from .graph_engine import GraphEngine
    from .memory import UserMemory
except (ImportError, ValueError):
    from engine.graph_engine import GraphEngine
    from engine.memory import UserMemory

WORD = re.compile(r"[a-z0-9]+")
# Words that say nothing about the product itself ("show me best toys under 40 dollars").
FILLER = set("""recommend recommendation recommendations suggest show find give best good great top cheap cheaper budget price
prices under below above less more than for with without want need looking buy get some any item items product products
thing things please also like similar new latest kid kids child children gift gifts someone who loves love the and you me
my our your can could would which what about from into this that these those just only really very dollars dollar rupees
inr usd toy toys year years old age ages one two three four five six first second third last more like different
something options option prefer higher rating ratings similar instead other""".split())


def _money(value: float, currency: str) -> str:
    return f"₹{value:,.0f}" if currency == "INR" else f"${value:,.2f}".replace(".00", "")


def _short(title: str, n: int = 48) -> str:
    """Title up to its first comma, cut at a word."""
    head = title.split(',')[0].strip()
    return head if len(head) <= n else head[:n].rsplit(' ', 1)[0] + '…'


class RecommendationExplainer:
    def __init__(self, engine: GraphEngine):
        self.engine = engine

    def explain_item(self, item: dict, memory: UserMemory, context: dict = None) -> dict:
        item_id = item['item_id']
        cid = item.get('community_id', -1)
        context = context or {}
        query = context.get('query', '') or ''
        max_budget = context.get('max_budget')

        type_name = item.get('category') or self.engine.get_type_name(item_id)
        group = self.engine.get_community_name(cid)
        store = item.get('store') if item.get('store') not in (None, '', 'Unknown') else None
        title = item.get('title', '')
        rating = item.get('average_rating')
        reviews = item.get('rating_number') or 0
        price = item.get('price')
        currency = item.get('price_currency', 'USD')

        # 1. Facts shown as chips on the product page
        attrs = [f"Type: {type_name}"]
        if store:
            attrs.append(f"Brand: {store}")
        scale = item.get('rating_scale') or 5
        shown = f"{rating}/10" if scale == 10 else f"{rating}★"
        if rating and reviews:
            attrs.append(f"Rating: {shown} from {reviews:,} {'votes' if scale == 10 else 'reviews'}")
        if price is not None:
            attrs.append(f"Price: {item.get('price_formatted') or _money(price, currency)}")
        else:
            attrs.append("Price: not listed")
        if item.get('specs'):
            attrs.append(f"Specs: {item['specs']}")

        # 2. The strongest link to the user's own history: an item they interacted with that people buy with this one
        history = memory.get_weighted_history(include_seeds=False) if memory else {}
        linked, best = None, 0.0
        for h_id in history:
            sim = self.engine.sim_matrix.get(item_id, {}).get(h_id, 0.0)
            if sim > best:
                best, linked = sim, h_id
        shared = (self.engine.item_graph[item_id][linked].get('weight', 1)
                  if linked and self.engine.item_graph.has_edge(item_id, linked) else 0)

        # 3. The reason, most specific fact first
        sentences = []
        if linked:
            sentences.append(f"Often bought together with “{_short(self.engine.get_item(linked)['title'])}”, which is in your history.")
        title_words = set(WORD.findall(title.lower()))
        matched = [w for w in dict.fromkeys(WORD.findall(query.lower()))
                   if len(w) > 2 and w not in FILLER and w in title_words]
        if matched and not linked:
            words = ", ".join(f"“{w}”" for w in matched[:3])
            sentences.append(f"Matches {words} from your request.")
        # Chat budgets of 1,000 or more are rupees, smaller ones dollars (conversational_agent's convention).
        # Never compare a dollar price with a rupee budget.
        budget_currency = 'INR' if max_budget and max_budget >= 1000 else 'USD'
        if price is not None and max_budget and budget_currency == currency:
            if price <= max_budget:
                left = max_budget - price
                sentences.append(f"{_money(price, currency)}, {_money(left, currency)} under your {_money(max_budget, currency)} budget."
                                 if left >= 1 else f"{_money(price, currency)}, right at your budget.")
            else:
                sentences.append(f"{_money(price, currency)}, above your {_money(max_budget, currency)} budget.")
        if item.get('specs') and not linked:
            sentences.append(f"{item['specs'].split(' | ')[0]}.")
        rated = (f"rated {shown} by {reviews:,} {'voters' if scale == 10 else 'buyers'}") if rating and reviews else ""
        if store and rated:
            sentences.append(f"By {store}, {rated}.")
        elif store:
            sentences.append(f"By {store}.")
        elif rated:
            sentences.append(f"{rated.capitalize()}.")
        if not sentences:
            sentences.append(f"A popular {type_name.lower()} pick in the Recoza catalog.")
        reason = " ".join(sentences[:3])

        # 4. Context lines for the product page, in plain words
        affinity = memory.get_community_affinity(self.engine.item_to_comm, include_seeds=False) if memory else {}
        pct = int(affinity.get(cid, 0.0) * 100)
        if cid not in self.engine.community_labels:
            group_line = ""  # curated items (laptops, movies, gear) are not in the purchase graph
        elif pct > 0:
            group_line = f"{pct}% of your history is in the same group of products people buy together ({group})."
        elif memory and memory.interest_seeds and any(self.engine.item_to_comm.get(s['item_id']) == cid for s in memory.interest_seeds):
            group_line = f"Matches an interest you picked: people who buy {group} products also buy this."
        else:
            group_line = f"Added for variety: people who buy {group} products also buy this."
        graph_path = (f"Bought together with “{_short(self.engine.get_item(linked)['title'])}” by {shared} shoppers."
                      if linked and shared else f"Appears in {item.get('popularity', 0):,} recorded purchases.")

        # 5. What to double-check
        limits = []
        if price is None:
            limits.append("No price in the catalog data; check the store.")
        elif max_budget and price > max_budget:
            limits.append("Over your budget.")
        if not reviews:
            limits.append("No reviews in the catalog data.")
        elif reviews < 15:
            limits.append(f"Only {reviews} reviews so far.")

        return {
            'item_id': item_id,
            'primary_reason': reason,
            'community_context': group_line,
            'graph_path': graph_path,
            'matching_attributes': attrs,
            'limitations': " ".join(limits),
            'trust_badge': "Why Recoza suggests it",
            'average_rating': rating,
            'rating_count': reviews,
            'community_id': cid,
        }
