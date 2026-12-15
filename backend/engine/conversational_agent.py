"""
Recoza Conversational Multi-Agent Dialogue Manager
Implements conversational preference-aware retrieval, multi-turn follow-up handling,
dynamic short-term session state, constraint parsing, clarification questions,
unsupported domain refusal, and evidence-grounded recommendation verification.
"""
import re
from typing import Optional, List, Dict, Any

try:
    from .graph_engine import GraphEngine, TYPE_NAMES, usd_inr_rate
    from .memory import UserMemory
    from .ranking import RecommenderRanker, preference_weights
    from .explainer import RecommendationExplainer
    from .web_search import looks_off_topic
except (ImportError, ValueError):
    from engine.graph_engine import GraphEngine, TYPE_NAMES, usd_inr_rate
    from engine.memory import UserMemory
    from engine.ranking import RecommenderRanker, preference_weights
    from engine.explainer import RecommendationExplainer
    from engine.web_search import looks_off_topic

# Allowed values for the LLM fallback (see validate_parsed): anything else it returns is dropped.
DOMAINS = {'toys', 'games', 'laptops', 'movies', 'photography', 'audio_tech'}
AUDIENCES = {'Kids (8-12)', 'Toddlers & Preschool', 'Family & Multi-generational', 'Adults & Collectors'}
TOY_TYPES = {name: tid for tid, name in TYPE_NAMES.items() if tid < 14}
EXCLUSION_WORD = re.compile(r"^[a-z0-9][a-z0-9 &'-]{1,29}$")


def validate_parsed(raw) -> dict:
    """The LLM's reading of a request, reduced to constraint fields with safe values. The model's output is
    untrusted: unknown keys and out-of-range values are dropped, never passed on."""
    if not isinstance(raw, dict) or raw.get('is_shopping') is False:
        return {}
    out = {}
    domain = raw.get('domain_type')
    if domain in DOMAINS:
        out['domain_type'] = domain
    if raw.get('category') in TOY_TYPES and out.get('domain_type') in (None, 'toys', 'games'):
        out['category_id'] = TOY_TYPES[raw['category']]
        out['category_name'] = raw['category']
    try:
        budget = float(raw.get('max_budget'))
        # Budgets of 1,000+ are read as rupees elsewhere in the agent, smaller ones as dollars; keep that consistent.
        if 0 < budget <= 1_000_000 and not (raw.get('currency') == 'USD' and budget >= 1000) \
                and not (raw.get('currency') == 'INR' and budget < 1000):
            out['max_budget'] = budget
            if raw.get('currency') in ('USD', 'INR'):
                out['budget_currency'] = raw['currency']
    except (TypeError, ValueError):
        pass
    try:
        rating = float(raw.get('min_rating'))
        if 0 < rating <= 5:
            out['min_rating'] = rating
    except (TypeError, ValueError):
        pass
    if raw.get('target_audience') in AUDIENCES:
        out['target_audience'] = raw['target_audience']
    for flag in ('is_educational', 'is_building'):
        if raw.get(flag) is True:
            out[flag] = True
    words = raw.get('exclusions') if isinstance(raw.get('exclusions'), list) else []
    excl = {w.strip().lower() for w in words if isinstance(w, str) and EXCLUSION_WORD.match(w.strip().lower())}
    if excl:
        out['exclusions'] = set(list(excl)[:5])
    count = raw.get('count')
    if isinstance(count, int) and not isinstance(count, bool) and 2 <= count <= 10:  # "a 4-year-old" was once read as count 1
        out['requested_count'] = count
    return out

CATEGORY_KEYWORDS = {
    0: ['build', 'lego', 'brick', 'block', 'construct', 'technic', 'mega bloks', 'model building', 'magnetic tiles'],
    1: ['board game', 'puzzle', 'jigsaw', 'strategy game', 'family game', 'card game', 'catan', 'monopoly', 'ravensburger', 'tabletop', 'balancing game', 'farkle'],
    2: ['stem', 'robot', 'science', 'circuit', 'chemistry', 'telescope', 'coding', 'microscope', 'learning toy', 'electronics', 'discovery', 'planetarium'],
    3: ['art', 'craft', 'paint', 'clay', 'color', 'draw', 'sewing', 'origami', 'jewelry', 'diy kit'],
    4: ['doll', 'barbie', 'action figure', 'figure', 'pretend play', 'miniature', 'costume', 'plush', 'stuffed animal'],
    5: ['car', 'vehicle', 'truck', 'hot wheels', 'die-cast', 'track set', 'rc car', 'remote control', 'train'],
    6: ['outdoor', 'sports', 'ride-on', 'bike', 'scooter', 'ball', 'water toy', 'pool', 'active play'],
    7: ['novelty', 'fidget', 'magic', 'gag', 'prank', 'spinner'],
    8: ['card game', 'deck', 'trading cards', 'pokemon', 'collectible cards', 'uno'],
    9: ['toddler', 'baby', 'infant', 'sensory', 'teether', 'rattle'],
    10: ['music', 'instrument', 'guitar', 'piano', 'drum', 'sound toy'],
    11: ['electronic pet', 'interactive toy', 'animatronic', 'robot toy'],
    12: ['costume', 'dress up', 'mask', 'cape', 'roleplay'],
    13: ['model kit', 'hobby', 'diecast', 'airplane model', 'train set']
}

NUMBER_WORDS = {
    'one': 1, 'two': 2, 'three': 3, 'four': 4, 'five': 5,
    'six': 6, 'seven': 7, 'eight': 8, 'nine': 9, 'ten': 10
}

def extract_count(text: str) -> Optional[int]:
    t_low = text.lower()
    # Mask out age, money, and other number patterns
    clean = re.sub(r'\b\d+\s*[-]?\s*year[-]?\s*old\b', '', t_low)
    clean = re.sub(r'\bage\s*\d+\b', '', clean)
    clean = re.sub(r'[\$₹]\s*[\d,]+(?:\.\d+)?', '', clean)
    clean = re.sub(r'\b[\d,]+\s*(?:dollars|bucks|rupees|rs|inr|k)\b', '', clean)
    
    m = re.search(r'\b(?:show|give me|find|recommend|list|display|top)?\s*(\d+|one|two|three|four|five|six|seven|eight|nine|ten)\s+(?:options|items|products|recommendations|choices|results|toys|games|laptops|movies)\b', clean)
    if not m:
        m = re.search(r'\b(?:show|give me|just|display)\s*(\d+|one|two|three|four|five|six|seven|eight|nine|ten)\b', clean)
    if m:
        val_str = m.group(1)
        if val_str.isdigit():
            c = int(val_str)
            if 1 <= c <= 10:
                return c
        elif val_str in NUMBER_WORDS:
            return NUMBER_WORDS[val_str]
    return None

CURATED_INR_DOMAINS = {'laptops', 'movies', 'photography', 'audio_tech'}  # their catalog prices are in rupees


def fmt_money(value: float, currency: str) -> str:
    return f"₹{value:,.0f}" if currency == 'INR' else (f"${value:,.2f}".replace('.00', ''))


def parse_budget(t_low: str):
    """(amount, currency) from a message, or None. A symbol or word names the currency ($, dollars, bucks: USD;
    ₹, rs, rupees, inr, "70k": INR); a bare number is rupees from 1,000 up and dollars below."""
    m_k = re.search(r'(?:under|below|less than|within|max|budget(?: of)?)\s*([\$₹]|rs\.?|inr)?\s*(\d+(?:\.\d{1,2})?)\s*k\b', t_low)
    if m_k:
        return float(m_k.group(2)) * 1000.0, ('USD' if m_k.group(1) == '$' else 'INR')
    patterns = [
        r'(?:under|below|less than|within|max|budget(?: of)?)\s*([\$₹]|rs\.?|inr)?\s*([\d,]+(?:\.\d{1,2})?)',
        r'()([\d,]+(?:\.\d{1,2})?)\s*(?:dollars|bucks|rupees|rs|inr)',
        r'([\$₹])\s*([\d,]+(?:\.\d{1,2})?)',
    ]
    for pat in patterns:
        m = re.search(pat, t_low)
        if not m:
            continue
        try:
            val = float(m.group(2).replace(',', ''))
        except ValueError:
            continue
        if val <= 0:
            continue
        symbol = m.group(1) or ''
        tail = t_low[m.start():m.end() + 12]
        if symbol == '$' or re.search(r'dollars?|bucks?|usd', tail):
            cur = 'USD'
        elif symbol in ('₹', 'rs', 'rs.', 'inr') or re.search(r'rupees?|\brs\b|inr', tail):
            cur = 'INR'
        else:
            cur = 'INR' if val >= 1000 else 'USD'
        return val, cur
    return None


# Words that may surround a "cheaper" / "better rated" request without naming a new product.
FOLLOWUP_WORDS = set("""show me give find see some any the a an ones one options items products please them these those that this
i want need something more less and or just only instead than for to it with of is are be can you could would like
cheaper cheap lower price prices affordable budget friendly expensive too cost costs under below within max maximum around
dollars dollar bucks rupees rupee rs inr usd better quality higher rating rated ratings reviews top""".split())


def is_pure_followup(text: str) -> bool:
    """True when a message only asks to refine the previous answer ("show me cheaper ones under $15"): once the
    budget figure and the filler words are removed, no product word is left."""
    t = re.sub(r'[\$₹]?\s*[\d,]+(?:\.\d+)?\s*k?\b', ' ', text.lower())
    return all(w in FOLLOWUP_WORDS for w in re.findall(r"[a-z]+", t))


class ConversationalAgent:
    # Optional LLM fallback for requests the keyword rules can't read: (message, categories) -> raw dict or None.
    parser = None

    def __init__(self, engine: GraphEngine, ranker: RecommenderRanker, explainer: RecommendationExplainer):
        self.engine = engine
        self.ranker = ranker
        self.explainer = explainer

    def extract_constraints(self, text: str, session: dict) -> dict:
        t_low = text.lower()
        
        # Check for category transition / switch
        is_category_switch = bool(re.search(r'\b(now|instead|switch to|change to|rather than|different category|how about)\b', t_low))
        
        # Detect domain type across all supported Recoza domains
        domain_type = None
        if any(w in t_low for w in ['laptop', 'laptops', 'macbook', 'notebook', 'thinkpad', 'zenbook', 'programming laptop', 'coding laptop']):
            domain_type = 'laptops'
        elif any(w in t_low for w in ['movie', 'movies', 'film', 'films', 'cinema', 'cinema film', 'director']):
            domain_type = 'movies'
        elif any(w in t_low for w in ['photo', 'photograph', 'photography', 'camera', 'cameras', 'lens', 'drone', 'gorillapod', 'tripod']):
            domain_type = 'photography'
        elif any(w in t_low for w in ['headphone', 'headphones', 'earbuds', 'airpods', 'mechanical keyboard', 'mouse', 'kindle']):
            domain_type = 'audio_tech'
        elif any(w in t_low for w in ['board game', 'card game', 'tabletop', 'puzzle', 'puzzles', 'games', 'game', 'dice', 'catan', 'monopoly']):
            domain_type = 'games'
        elif any(w in t_low for w in ['toy', 'toys', 'playset', 'doll', 'monster truck']) and 'game' not in t_low:
            domain_type = 'toys'

        # If previous domain was different and now explicitly asking for another, mark as switch
        prev_domain = session.get('domain_type')
        if prev_domain and domain_type and prev_domain != domain_type:
            is_category_switch = True

        # Base constraints from session unless category switch is triggered
        constraints = {
            'is_category_switch': is_category_switch,
            'domain_type': domain_type or (None if is_category_switch else session.get('domain_type')),
            'category_id': None if is_category_switch else session.get('category_constraint'),
            'category_name': None,
            'max_budget': session.get('max_budget'),
            'budget_currency': session.get('budget_currency'),
            'min_rating': session.get('min_rating', 0.0),
            'exclusions': set() if is_category_switch else set(session.get('exclusions', set())),
            'playstyle': None if is_category_switch else session.get('playstyle'),
            'target_audience': session.get('target_audience'),
            'is_educational': False if is_category_switch else session.get('is_educational', False),
            'is_building': False if is_category_switch else session.get('is_building', False),
            'requested_count': extract_count(text)
        }

        # 1. Budget extraction: handles 70k, ₹70,000, $50, etc., and remembers which currency was meant.
        parsed_budget = parse_budget(t_low)
        if parsed_budget:
            constraints['max_budget'], constraints['budget_currency'] = parsed_budget

        # 2. Specific features
        if any(w in t_low for w in ['educational', 'stem', 'learning', 'science', 'robotics', 'microscope', 'experiment']):
            constraints['is_educational'] = True
        if any(w in t_low for w in ['building', 'build', 'lego', 'brick', 'block', 'construct', 'tower', 'stack']):
            constraints['is_building'] = True

        # 3. Product type (toys only): "laptop for coding" must not become STEM toys because of "coding".
        toy_types = CATEGORY_KEYWORDS if constraints['domain_type'] in (None, 'toys', 'games') else {}
        for cid, kws in toy_types.items():
            if any(re.search(r'\b' + re.escape(kw) + r'(?:s|es)?\b', t_low) for kw in kws):  # "dolls", "puzzles"
                constraints['category_id'] = cid
                constraints['category_name'] = TYPE_NAMES.get(cid)
                break

        # 4. Quality & Rating preference
        rat_m = re.search(r'(?:min(?:imum)?\s*rating|rating\s*(?:of|at least|above|over|>=)?|rated)\s*(\d+(?:\.\d+)?)', t_low)
        if not rat_m:
            rat_m = re.search(r'(\d+(?:\.\d+)?)\s*(?:stars?|\s*star rating|\s*stars rating)', t_low)
        if rat_m:
            constraints['min_rating'] = float(rat_m.group(1))
        elif any(w in t_low for w in ['top rated', 'best quality', 'highest rating', 'good quality', 'premium', '5 star', '4.5']):
            constraints['min_rating'] = 4.5

        # 5. Target audience
        if any(w in t_low for w in ['kid', 'child', 'children', '10-year-old', '10 year old', '8 year old', '9 year old', 'boy', 'girl']):
            constraints['target_audience'] = 'Kids (8-12)'
        elif any(w in t_low for w in ['toddler', 'baby', 'infant', 'age 3', 'preschool', '18 month']):
            constraints['target_audience'] = 'Toddlers & Preschool'
        elif any(w in t_low for w in ['family', 'family game night', 'grandparents', 'everyone']):
            constraints['target_audience'] = 'Family & Multi-generational'
        elif any(w in t_low for w in ['adult', 'collector', 'teen']):
            constraints['target_audience'] = 'Adults & Collectors'

        # 6. Playstyle / Features
        if 'cooperative' in t_low or 'co-op' in t_low or 'team' in t_low:
            constraints['playstyle'] = 'Cooperative'
        elif 'strategy' in t_low or 'strategic' in t_low:
            constraints['playstyle'] = 'Strategy'
        elif 'fast' in t_low or 'quick' in t_low or 'party' in t_low:
            constraints['playstyle'] = 'Fast-Paced Party'

        # 7. Exclusions
        exclusion_match = re.search(r'(?:not|no|don\'t show|exclude|without)\s+([a-zA-Z\s]+?)(?:$|\.|\band\b|\bplease\b)', t_low)
        if exclusion_match:
            ex_term = exclusion_match.group(1).strip()
            if len(ex_term) > 2:
                constraints['exclusions'].add(ex_term)

        return constraints

    def describe_item(self, item_id: str, message: str, memory: UserMemory, session_id: str = "default") -> Optional[dict]:
        """Answer about one catalog product (the product page's "Ask about it in chat"): its facts, why Recoza suggests
        it and what to check, from catalog data only. Returns None for an unknown id."""
        if item_id not in self.engine.items_meta:
            return None
        memory.add_query(message)
        item = self.engine.get_item(item_id)
        exp = self.explainer.explain_item(item, memory, {'query': ''})
        item = {**item, 'explanation': exp}
        name = item['title'].split(',')[0].strip()
        # The card under the reply already shows price, rating and store; the text adds what the card does not:
        # the written description and specs when the catalog has them, and why Recoza suggests it. Plain text, no markdown.
        lines = [f"Here is what Recoza knows about {name}."]
        if item.get('description'):
            lines += ["", item['description']]
        if item.get('specs'):
            lines += ["", "Specs: " + item['specs'].replace(' | ', ', ') + "."]
        lines += ["", exp['primary_reason']]
        if exp.get('community_context'):
            lines.append(exp['community_context'])
        if exp.get('graph_path'):
            lines.append(exp['graph_path'])
        if exp.get('limitations'):
            lines += ["", f"Check before buying: {exp['limitations']}"]
        memory.update_session(session_id, last_recommended_items=[item], last_query=name)
        return {
            'reply': "\n".join(lines),
            'items': [item],
            'follow_up': True,  # about a product already chosen: never re-routed to web search
            'clarification_needed': False,
            'suggested_replies': ["Show cheaper options", "More like the first one", "Something different"],
            'extracted_constraints': {},
            'memory_summary': memory.to_dict(self.engine.item_to_comm),
        }

    def process_message(self, message: str, memory: UserMemory, session_id: str = "default", preferences: dict = None,
                        refresh: bool = False) -> dict:
        """refresh=True re-runs `message` (the session's last query) with the session's current constraints,
        without reading new constraints or follow-up intents from the text (used after a constraint chip is removed)."""
        text = message.strip()
        t_low = '' if refresh else text.lower()
        if not refresh:
            memory.add_query(text)
        session = memory.get_session(session_id)
        
        last_items = session.get('last_recommended_items', [])

        # -------------------------------------------------------------
        # STEP 1: Conversational Follow-Up Intent Recognition
        # -------------------------------------------------------------
        is_short_msg = len(text.split()) <= 5
        # A refinement of the previous answer: short ("cheaper"), or longer but with nothing new to search for
        # ("show me cheaper ones under $15" keeps the earlier STEM robots, only the budget changes).
        has_context = bool(session.get('last_query') or last_items)
        is_refinement_text = is_short_msg or (has_context and len(text.split()) <= 12 and is_pure_followup(text))
        is_cheaper_request = any(p in t_low for p in ['cheaper', 'too expensive', 'lower price', 'budget friendly', 'less expensive', 'cost less']) and is_refinement_text
        is_quality_request = any(p in t_low for p in ['better quality', 'higher rating', 'more reviews']) and is_refinement_text
        is_similar_request = any(p in t_low for p in ['something similar', 'similar items', 'more like this', 'like the first', 'like the second', 'more like'])
        is_remove_request = any(p in t_low for p in ['remove that', 'remove option', 'don\'t like option', 'not that one', 'dismiss that', 'don\'t show this'])
        is_why_request = any(p in t_low for p in ['why did you recommend', 'why this', 'explain why', 'reason for this', 'how does this match'])
        is_category_ban_request = any(p in t_low for p in ['don\'t show this category', 'no more of this category', 'different category',
                                                            'something different', 'another category'])
        
        # Follow-up Refinements
        is_edu_refinement = any(p in t_low for p in ['only educational', 'educational ones', 'make them educational', 'focus on learning', 'only stem', 'stem only']) and is_short_msg
        is_count_request = bool(extract_count(text) is not None and len(text.split()) <= 4)

        similar_to_id = None
        session_negative_items = set()
        reply_prefix = None
        
        if is_cheaper_request:
            explicit = parse_budget(t_low)
            curr_budget = session.get('max_budget')
            curr_cur = session.get('budget_currency') or ('INR' if curr_budget and curr_budget >= 1000 else 'USD')
            if not curr_budget:
                # No budget yet: "cheaper" means cheaper than the dearest product just shown, in its own currency.
                shown = [it for it in last_items if it.get('price') is not None]
                if shown:
                    top = max(shown, key=lambda it: it.get('price_usd') or 0)
                    curr_budget, curr_cur = top['price'], top.get('price_currency', 'USD')
            if explicit:
                # "cheaper ones under $15": the user named the new limit, so use it as given.
                new_budget, new_cur = explicit
                reply_prefix = f"Showing options under **{fmt_money(new_budget, new_cur)}**. Here's what fits:"
            elif curr_cur == 'INR' and curr_budget:
                new_budget, new_cur = max(1000.0, round(curr_budget * 0.85, -2)), 'INR'
                reply_prefix = f"Lowered the budget to **{fmt_money(new_budget, new_cur)}**. Here's what fits:"
            else:
                curr_budget = curr_budget or 50.0
                new_budget, new_cur = max(5.0, round(curr_budget * 0.70, 2)), 'USD'
                reply_prefix = f"Lowered the budget to **{fmt_money(new_budget, new_cur)}**. Here's what fits:"
            session['max_budget'], session['budget_currency'] = new_budget, new_cur
            memory.update_session(session_id, max_budget=new_budget, budget_currency=new_cur)
            
        elif is_quality_request:
            session['min_rating'] = 4.8
            memory.update_session(session_id, min_rating=4.8)
            reply_prefix = "Only showing products rated **4.8★ or higher**:"

        elif is_similar_request and last_items:
            target_item = last_items[0]
            if 'second' in t_low and len(last_items) > 1:
                target_item = last_items[1]
            similar_to_id = target_item['item_id']
            reply_prefix = f"Products people often buy along with **{target_item['title'].split(',')[0][:60]}**:"
            
        elif is_remove_request and last_items:
            remove_idx = 0
            if 'second' in t_low and len(last_items) > 1:
                remove_idx = 1
            elif 'third' in t_low and len(last_items) > 2:
                remove_idx = 2
            item_to_remove = last_items[remove_idx]
            session_negative_items.add(item_to_remove['item_id'])
            memory.add_feedback(item_to_remove['item_id'], 'dislike', reason='conversational_removal')
            reply_prefix = f"Removed **{item_to_remove['title'].split(',')[0][:50]}**. Here are some alternatives:"

        elif is_category_ban_request:
            curr_cid = session.get('category_constraint')
            if curr_cid is not None:
                ban_name = TYPE_NAMES.get(curr_cid, "this category")
                session['exclusions'].add(ban_name.lower())
                session['category_constraint'] = None
                reply_prefix = f"Got it, no more **{ban_name}**. Here's something different:"
            else:
                # No category was set: switch to the most stocked product type the last answer didn't show.
                shown = {self.engine.item_type.get(it['item_id']) for it in (last_items or [])}
                options = sorted((t for t in self.engine.type_to_items if t not in shown and t < 14),
                                 key=lambda t: len(self.engine.type_to_items[t]), reverse=True)
                if options:
                    session['category_constraint'] = options[0]
                    session['last_query'] = TYPE_NAMES[options[0]]
                    reply_prefix = f"Here are some **{TYPE_NAMES[options[0]]}** instead:"
                else:
                    reply_prefix = "Here's a mix from other kinds of products:"

        elif is_why_request and last_items:
            top_it = last_items[0]
            exp = self.explainer.explain_item(top_it, memory, session)
            return {
                'reply': f"### Why **{top_it['title'].split(',')[0]}**\n\n{exp['primary_reason']}\n\n- {exp['community_context']}\n- {exp['graph_path']}" + (f"\n- Check before buying: {exp['limitations']}" if exp['limitations'] else ""),
                'items': [top_it],
                'follow_up': True,  # about the previous answer: never re-routed to web search
                'clarification_needed': False,
                'suggested_replies': ["Show cheaper options", "More like the first one", "Something different"],
                'memory_summary': memory.to_dict(self.engine.item_to_comm)
            }
        elif is_edu_refinement:
            session['is_educational'] = True
            reply_prefix = "Only showing **educational and STEM** picks now:"
        elif is_count_request:
            reply_prefix = "Here's the updated list:"

        # -------------------------------------------------------------
        # STEP 2: Constraint Extraction & Ambiguity Handling
        # -------------------------------------------------------------
        constraints = self.extract_constraints('' if refresh else text, session)
        understood_by_llm = False
        if self.parser and not refresh and reply_prefix is None and len(text.split()) >= 3 and not looks_off_topic(text):
            # The keyword rules found nothing in this message (what came from earlier turns doesn't count):
            # ask the LLM to read it, then keep only validated fields that don't overwrite anything already known.
            own = self.extract_constraints(text, {})
            if not (own['domain_type'] or own['category_id'] is not None or own['max_budget'] or own['min_rating']
                    or own['target_audience'] or own['is_educational'] or own['is_building'] or own['exclusions']
                    or own['playstyle'] or own['requested_count']):
                parsed = validate_parsed(self.parser(text, list(TOY_TYPES)))
                for key, value in parsed.items():
                    if key == 'exclusions':
                        constraints['exclusions'] |= value
                    elif not constraints.get(key):
                        constraints[key] = value
                understood_by_llm = bool(parsed)
        # "no LEGO please" adds an exclusion; searching on that text would only find LEGO and then drop it all.
        is_exclusion_refinement = (
            bool(constraints['exclusions'] - set(session.get('exclusions', set())))
            and len(text.split()) <= 5 and not constraints['is_category_switch']
        )

        # Check if user message is a simple greeting or completely ambiguous
        # Whole words only: "something" contains "hi".
        is_greeting = bool(re.search(r'\b(hello|hi|hey|start|greetings)\b', t_low)) and len(text.split()) <= 2
        is_vague = text.strip() in ['recommend something', 'show me items', 'what do you have', 'good options', 'i need something']
        
        if is_greeting:
            return {
                'reply': "Hi! Tell me what you're shopping for: who it's for, what they're into, and roughly what you want to spend.",
                'items': [],
                'clarification_needed': True,
                'suggested_replies': [
                    "STEM robotics kits under $60",
                    "LEGO & architectural building sets",
                    "Cooperative family board games",
                    "Outdoor sports & active play"
                ],
                'memory_summary': memory.to_dict(self.engine.item_to_comm)
            }
            
        if is_vague and not session.get('category_constraint') and not session.get('domain_type'):
            return {
                'reply': "Happy to help. Who is it for, and what are they into? A rough budget helps too.",
                'items': [],
                'clarification_needed': True,
                'suggested_replies': [
                    "Building & Construction Sets",
                    "Puzzles & Family Board Games",
                    "STEM & Learning Toys",
                    "Card Games & Collectibles"
                ],
                'memory_summary': memory.to_dict(self.engine.item_to_comm)
            }

        # Handle category transition / switch
        if constraints['is_category_switch']:
            session['domain_type'] = constraints['domain_type']
            session['category_constraint'] = constraints['category_id']
            session['is_educational'] = constraints['is_educational']
            session['is_building'] = constraints['is_building']
            session['exclusions'] = constraints['exclusions']
            session['last_query'] = text
        else:
            if constraints['domain_type'] is not None:
                session['domain_type'] = constraints['domain_type']
            if constraints['category_id'] is not None:
                session['category_constraint'] = constraints['category_id']
            if constraints['is_educational']:
                session['is_educational'] = True
            if constraints['is_building']:
                session['is_building'] = True

        if constraints['max_budget'] is not None:
            session['max_budget'] = constraints['max_budget']
            session['budget_currency'] = constraints.get('budget_currency') or ('INR' if constraints['max_budget'] >= 1000 else 'USD')
        if constraints['min_rating'] > 0:
            session['min_rating'] = constraints['min_rating']
        if constraints['exclusions']:
            session['exclusions'].update(constraints['exclusions'])
        if constraints['target_audience']:
            session['target_audience'] = constraints['target_audience']
        if constraints['requested_count']:
            session['requested_count'] = constraints['requested_count']
            session['count_set'] = True  # an explicit "show 5" in chat beats the settings default
            
        # -------------------------------------------------------------
        # STEP 3: Candidate Retrieval & Verification
        # -------------------------------------------------------------
        target_cid = session.get('category_constraint')
        target_budget = session.get('max_budget')
        budget_cur = session.get('budget_currency') or ('INR' if target_budget and target_budget >= 1000 else 'USD')
        min_rat = session.get('min_rating', 0.0)
        excl_list = list(session.get('exclusions', set()))
        domain_type = session.get('domain_type')
        is_edu = session.get('is_educational', False)
        is_bld = session.get('is_building', False)
        top_k = (session.get('requested_count', 4) if session.get('count_set')
                 else int((preferences or {}).get('results_count') or session.get('requested_count', 4)))

        # For follow-ups like "Only educational ones" or "Show five options", reuse prior substantive query if message is brief
        query_text = text
        if ((is_edu_refinement or is_count_request) and len(text.split()) <= 4) \
                or is_cheaper_request or is_quality_request or is_exclusion_refinement or is_category_ban_request:
            if session.get('last_query'):
                query_text = session['last_query']

        recommended_items = self.ranker.recommend(
            memory=memory,
            query=query_text,
            top_k=top_k,
            type_id_filter=target_cid,
            max_budget=target_budget,
            min_rating=min_rat,
            exclusions=excl_list,
            session_negative_items=session_negative_items,
            similar_to_item_id=similar_to_id,
            enable_mmr=True,
            domain_type=domain_type,
            is_educational=is_edu,
            is_building=is_bld,
            target_audience=session.get('target_audience'),
            budget_currency=budget_cur if target_budget else None,
            **preference_weights(preferences)
        )

        # Verification step: ensure every item exists in catalog and deduplicate by ASIN
        verified_items = []
        seen_asins = set()
        
        for it in recommended_items:
            asin = it['item_id']
            if asin in self.engine.items_meta and asin not in seen_asins:
                seen_asins.add(asin)
                exp = self.explainer.explain_item(it, memory, {
                    'query': query_text,
                    'category': TYPE_NAMES.get(target_cid, ''),
                    'max_budget': target_budget,
                    'budget_currency': budget_cur,
                    'domain_type': domain_type,
                    'is_educational': is_edu,
                    'is_building': is_bld,
                    'target_audience': session.get('target_audience')
                })
                it_copy = dict(it)
                it_copy['explanation'] = exp
                verified_items.append(it_copy)

        # If no candidates met the criteria, handle gracefully without dumping unrelated popular items
        if not verified_items:
            criteria_parts = []
            if domain_type:
                criteria_parts.append(f"Domain: {domain_type}")
            if is_edu:
                criteria_parts.append("Educational/STEM focus")
            if is_bld:
                criteria_parts.append("Building/Construction mechanics")
            if target_budget:
                criteria_parts.append(f"Budget <= {fmt_money(target_budget, budget_cur)}")
            if session.get('target_audience'):
                criteria_parts.append(f"For: {session['target_audience']}")
            if min_rat > 0:
                criteria_parts.append(f"Rating >= {min_rat} stars")
            criteria_desc = ", ".join(criteria_parts) if criteria_parts else f"'{text}'"
            
            return {
                'reply': f"I could not find any items in the Recoza catalog meeting all your specific constraints ({criteria_desc}).\n\nPlease try adjusting your budget or exploring related categories.",
                'items': [],
                'clarification_needed': False,
                'suggested_replies': [
                    "Recommend a lightweight laptop under ₹70,000",
                    "Suggest a top-rated sci-fi movie",
                    "Useful gift for someone who loves photography",
                    "Cooperative family board games"
                ],
                # The active filters are shown even when nothing matched, so the user can remove the one that is too strict.
                'extracted_constraints': {
                    'domain_type': domain_type,
                    'category': TYPE_NAMES.get(target_cid),
                    'is_educational': is_edu,
                    'is_building': is_bld,
                    'max_budget': target_budget,
                    'budget_currency': budget_cur if target_budget else None,
                    'min_rating': min_rat,
                    'exclusions': excl_list,
                    'target_audience': session.get('target_audience')
                },
                'memory_summary': memory.to_dict(self.engine.item_to_comm)
            }

        # Update session memory
        session['last_recommended_items'] = verified_items
        if not (is_edu_refinement or is_count_request or is_cheaper_request or is_quality_request or is_exclusion_refinement):
            session['last_query'] = text
            
        memory.update_session(
            session_id,
            last_recommended_items=verified_items,
            last_query=session.get('last_query', text)
        )

        # -------------------------------------------------------------
        # STEP 4: Formulate Natural Language Response
        # -------------------------------------------------------------
        cat_name = TYPE_NAMES.get(target_cid)
        if target_budget:
            budget_str = f" under {fmt_money(target_budget, budget_cur)}"
            if budget_cur == 'USD' and domain_type in CURATED_INR_DOMAINS:
                # these items are priced in rupees: say what the dollar budget was compared as
                budget_str += f" (about ₹{target_budget * usd_inr_rate():,.0f} at ≈₹{usd_inr_rate():g} per $)"
        else:
            budget_str = ""

        n = len(verified_items)
        picks = f"{n} pick{'s' if n != 1 else ''}"
        if reply_prefix:
            reply = reply_prefix
        elif domain_type == 'laptops':
            reply = f"Here are {picks} for **laptops**{budget_str}, best match first:"
        elif domain_type == 'movies':
            reply = f"Here are {picks} for **movies** you might like:"
        elif domain_type == 'photography':
            reply = f"Here are {picks} for **photography and creator gear**{budget_str}:"
        elif domain_type == 'audio_tech':
            reply = f"Here are {picks} for **audio and desk tech**{budget_str}:"
        elif domain_type == 'games':
            reply = f"Here are {picks} for **games and puzzles**{budget_str}:"
        elif is_edu and is_bld:
            reply = f"Here are {picks} for **educational building sets**{budget_str}:"
        elif cat_name:
            reply = f"Here are {picks} in **{cat_name}**{budget_str}:"
        elif target_budget:
            reply = f"Here are {picks}{budget_str}, best match first:"
        else:
            reply = f"Here are {picks}, best match first:"

        # Follow-ups that fit this answer (each phrase is one the agent understands, see is_*_request above)
        suggested = []
        if any(it.get('price') is not None for it in verified_items):
            suggested.append("Show cheaper options")
        if min_rat < 4.5:
            suggested.append("I prefer higher ratings")
        if verified_items:
            suggested.append("More like the first one")
        suggested.append("Something different")

        return {
            'reply': reply,
            'follow_up': bool(reply_prefix),  # cheaper / similar / different / remove: refines the previous answer
            'understood_by_llm': understood_by_llm,  # the keyword rules found nothing; the LLM fallback read the request
            'category_detected': cat_name or (domain_type.capitalize() if domain_type else None),
            'items': verified_items,
            'clarification_needed': False,
            'suggested_replies': suggested,
            'pipeline_stats': dict(getattr(self.ranker, 'last_stats', None) or {}),
            'extracted_constraints': {
                'domain_type': domain_type,
                'category': cat_name,
                'is_educational': is_edu,
                'is_building': is_bld,
                'max_budget': target_budget,
                'budget_currency': budget_cur if target_budget else None,
                'min_rating': min_rat,
                'exclusions': excl_list,
                'target_audience': session.get('target_audience')
            },
            'memory_summary': memory.to_dict(self.engine.item_to_comm)
        }
