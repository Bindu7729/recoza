"""
Recoza Graph Engine
Manages the Amazon Toys & Games item co-occurrence graph,
Louvain community clusters, collaborative filtering similarity,
and metadata querying.
"""
import os
import re
import json
import itertools
from typing import Dict
from collections import defaultdict
import pandas as pd
import networkx as nx

# Catalog prices are in USD (most toys) or INR (the curated laptops, movies, creator gear and audio items).
# The rate is only used to compare a budget typed in one currency with an item priced in the other, and to sort
# a mixed list; it is approximate and can be set with the USD_INR_RATE environment variable.
DEFAULT_USD_INR = 83.0


def usd_inr_rate() -> float:
    try:
        rate = float(os.environ.get("USD_INR_RATE", "") or DEFAULT_USD_INR)
    except ValueError:
        return DEFAULT_USD_INR
    return rate if rate > 0 else DEFAULT_USD_INR


def convert_price(value, source: str, target: str):
    """`value` in currency `source` expressed in `target` (USD or INR); unchanged when they match or value is None."""
    if value is None or source == target:
        return value
    return value * usd_inr_rate() if target == "INR" else value / usd_inr_rate()


# Ratings: toys, laptops and gear use a 5-point scale; the curated movies carry IMDb scores out of 10.
RATING_SCALE_BY_CATEGORY = {"Movies & Entertainment": 10.0}


def rating_scale_for(category) -> float:
    return RATING_SCALE_BY_CATEGORY.get(category or "Toys & Games", 5.0)

# Users who reviewed more than this many distinct products are bulk reviewers: pairing everything they touched
# says nothing about what is bought together, so they don't add co-occurrence edges.
MAX_COOCCURRENCE_USER_ITEMS = 100

# What a product *is*, read from its title. The Louvain communities are groups of products bought together
# (4 large mixed groups plus singletons), not categories, so they are never shown as a category name.
TYPE_NAMES = {
    0: "Building & Construction Sets",
    1: "Puzzles & Family Board Games",
    2: "STEM & Learning Toys",
    3: "Arts & Creative Crafts",
    4: "Pretend Play & Dolls",
    5: "Vehicles & Action Playsets",
    6: "Outdoor & Active Play",
    7: "Novelty & Gag Toys",
    8: "Card Games & Collectibles",
    9: "Infant & Toddler Toys",
    10: "Musical & Sound Toys",
    11: "Electronic & Interactive Toys",
    12: "Costumes & Roleplay Accessories",
    13: "Model Kits & Hobbies",
    14: "Laptops & Computers",
    15: "Movies & Entertainment",
    16: "Photography & Creator Gear",
    17: "Audio & Lifestyle Tech"
}
GENERAL_TYPE = "Toys & Games"

# Title keywords per type, checked in this order: the first match wins, so specific types come first
# ("Baby Einstein learning toy" is an infant toy; "LEGO Education set" is a building set).
TYPE_PATTERNS = [(tid, re.compile(p, re.IGNORECASE)) for tid, p in [
    (4, r"\b(dolls?|barbie|dollhouse)\b"),  # before infant: "Baby Doll … Toddler Doll" is a doll
    (9, r"\b(baby|infant|toddlers?|newborn|teethers?|rattles?|crib|\d+\s*months?\+?)\b"),
    (12, r"\b(costumes?|dress[- ]up|capes?|masks?|role ?play)\b"),
    (1, r"\b(puzzles?|jigsaw)\b"),  # before cards: "Trading Cards - 500 Piece Puzzle" is a jigsaw
    (8, r"\b(trading cards?|pok[eé]mon|card games?|decks?|uno|collectibles?)\b"),
    (1, r"\b(board games?|games?|chess|checkers|dominoes|trivia|dice)\b"),
    (0, r"\b(lego|duplo|bricks?|building (?:set|kit|blocks?|toys?)|blocks|construction|magna-?tiles|magnetic tiles|mega bloks|k'nex)\b"),
    (3, r"\b(arts?|crafts?|paint(?:ing)?|slime|clay|crayons?|markers?|beads?|jewelry|stickers?|colou?ring|drawing|sewing|knitting)\b"),
    (10, r"\b(music(?:al)?|piano|drums?|guitar|xylophone|instruments?|karaoke|microphone)\b"),
    (5, r"\b(cars?|trucks?|vehicles?|trains?|hot wheels|race ?track|remote control|rc|die-?cast|helicopters?|planes?|monster jam|tractors?)\b"),
    (4, r"\b(dolls?|barbie|dollhouse|action figures?|figures?|playsets?|pretend|play kitchen|plush|stuffed|miniatures?|calico critters)\b"),
    (2, r"\b(stem|science|robots?|robotics|coding|microscope|circuits?|chemistry|engineering|experiments?|telescope|learning|educational)\b"),
    (6, r"\b(outdoor|balls?|scooters?|ride-?on|swings?|trampoline|water|pool|kites?|bubbles?|sports?|tents?|sandbox|sprinkler)\b"),
    (7, r"\b(fidget|magic|prank|gag|novelty|squishy|spinners?)\b"),
    (11, r"\b(interactive|electronic|animatronic)\b"),
    (13, r"\b(model kit|hobby|scale model)\b"),
]]
CURATED_TYPES = {"Laptops & Computers": 14, "Movies & Entertainment": 15,
                 "Photography & Creator Gear": 16, "Audio & Lifestyle Tech": 17}


def product_type(meta: dict):
    """Type id for a catalog item, or None when its title doesn't say (shown as "Toys & Games")."""
    if meta.get("category") in CURATED_TYPES:
        return CURATED_TYPES[meta["category"]]
    title = meta.get("title", "")
    return next((tid for tid, pat in TYPE_PATTERNS if pat.search(title)), None)

GAME_TITLE_PAT = re.compile(
    r'\b(game|games|boardgame|board game|card game|tabletop|puzzle|puzzles|jigsaw|dice|deck|catan|monopoly|uno|farkle|chess|checkers|trivia|dominoes|balancing|shaky tower|strategy game)\b',
    re.IGNORECASE
)
GAME_STORES = {'ravensburger', 'epoch games', 'mattel games', 'hasbro gaming', 'thinkfun', 'banana panda', 'spin master games', 'pressman'}
NON_GAME_PAT = re.compile(
    r'\b(doll|barbie|plush|stuffed animal|monster truck|hot wheels|vehicle|truck|die-cast|baby|infant|teether|rattle|pool float|swimways|costume|cape|dress up|stickers?|party favors?|goodie bags?|temporary tattoos?)\b',
    re.IGNORECASE
)
BUILDING_PAT = re.compile(
    r'\b(build|building|lego|brick|bricks|block|blocks|construct|construction|technic|mega bloks|magnetic tiles|mind-building|model kit|stacking|tower|sorter blocks)\b',
    re.IGNORECASE
)
EDU_PAT = re.compile(
    r'\b(stem|science|robot|robotics|learn|learning|educat|educational|coding|microscope|circuit|planetarium|math|alphabet|chemistry|engineering|experiment|discovery)\b',
    re.IGNORECASE
)

# Recommended ages, read from the title ("Age 6+ Months", "Ages 3-5", "for 8 year olds"). The catalog has no age
# field, so titles are the only source; items whose title states no age are reported as unknown, never guessed.
_NUM = r"(\d{1,2})"
AGE_MONTHS_PAT = re.compile(_NUM + r"\s*(?:\+|-\s*\d{1,2})?\s*(?:months?|mos?)\b", re.IGNORECASE)
AGE_RANGE_PAT = re.compile(r"\bages?\s*:?\s*" + _NUM + r"\s*(?:-|–|to)\s*" + _NUM + r"(?!\d)(?:\s*(?:years?|yrs?))?", re.IGNORECASE)
AGE_MIN_PAT = re.compile(r"\bages?\s*:?\s*" + _NUM + r"(?!\d)", re.IGNORECASE)
# One age or a list of them ("5 years", "3 4 5 Years", "3, 4 & 5 yrs"): the list's smallest number is the youngest child it is for.
AGE_YEARS_PAT = re.compile(r"\b((?:\d{1,2}\s*(?:,|&|and)?\s+)*\d{1,2})\s*\+?\s*(?:years?|yrs?)(?:[- ]olds?)?\b", re.IGNORECASE)
AGE_FOR_PAT = re.compile(r"\bfor\s+" + _NUM + r"\s*(?:-|–|to)?\s*(?:\d{1,2})?\s*(?:years?|yrs?)", re.IGNORECASE)
INFANT_PAT = re.compile(r"\b(baby|babies|infants?|newborns?|toddlers?|teethers?|teething|rattles?|crib|bath toys?)\b", re.IGNORECASE)


def age_profile(title: str) -> dict:
    """{'min_months', 'max_months', 'infant'}: the age range a title states (None when it states none)."""
    title = title or ""
    min_m = max_m = None
    m = AGE_MONTHS_PAT.search(title)
    if m:
        min_m = int(m.group(1))
    else:
        r = AGE_RANGE_PAT.search(title)
        if r:
            lo, hi = int(r.group(1)), int(r.group(2))
            if lo <= hi <= 18:
                min_m, max_m = lo * 12, hi * 12
        if min_m is None:
            for pat in (AGE_MIN_PAT, AGE_FOR_PAT, AGE_YEARS_PAT):
                y = pat.search(title)
                ages = [int(n) for n in re.findall(r"\d{1,2}", y.group(1))] if y else []
                ages = [a for a in ages if 0 < a <= 18]
                if ages:
                    min_m = min(ages) * 12
                    break
    return {"min_months": min_m, "max_months": max_m, "infant": bool(INFANT_PAT.search(title))}


def fits_audience(title: str, audience: str) -> bool:
    """Whether a toy suits the chosen audience. Only a stated age or an infant/toddler word can rule a toy out:
    a title that says nothing about age stays in (it can't be shown unsuitable)."""
    if not audience:
        return True
    p = age_profile(title)
    lo, hi, infant = p["min_months"], p["max_months"], p["infant"]
    if audience == 'Kids (8-12)':
        if lo is not None and lo < 48:      # "Age 6+ Months", "Ages 2 and up", "3 years+": made for younger children
            return False
        if hi is not None and hi < 8 * 12:  # "Ages 3-5"
            return False
        return not (infant and (lo is None or lo < 96))
    if audience == 'Toddlers & Preschool':
        return not (lo is not None and lo >= 72)  # "6 and up" and older is not preschool
    if audience == 'Family & Multi-generational':
        return not (infant and (lo is None or lo < 48)) and not (lo is not None and lo < 24)
    if audience == 'Adults & Collectors':
        return not (infant or (lo is not None and lo < 60))
    return True


MOJIBAKE_PAT = re.compile(r"[\u00c2\u00c3\u00e2][\u0080-\u00ff\u0152-\u0178\u2013-\u203a\u20ac\u2122]")


def clean_text(text: str) -> str:
    """Repairs source-text damage without changing what the text says: UTF-8 that was read as Windows-1252
    ("â€“" for an en dash) and inch marks typed as two quotes (12'' or 16"")."""
    if MOJIBAKE_PAT.search(text):
        try:
            text = text.encode('cp1252').decode('utf-8')
        except (UnicodeEncodeError, UnicodeDecodeError):
            pass
    text = re.sub(r"(\d)\s*''", r'\1"', text)
    return text.replace('""', '"')


class GraphEngine:
    def __init__(self, data_dir: str):
        self.data_dir = data_dir
        self.interactions_path = os.path.join(data_dir, "toys_interactions.csv")
        self.metadata_path = os.path.join(data_dir, "recoza_catalog_metadata.json")
        if not os.path.exists(self.metadata_path):
            self.metadata_path = os.path.join(data_dir, "toys_metadata.json")
            
        self.communities_path = os.path.join(data_dir, "recoza_communities.json")
        if not os.path.exists(self.communities_path):
            self.communities_path = os.path.join(data_dir, "graph_communities_train.json")
        
        self.items_meta = {}
        self.item_to_comm = {}
        self.comm_to_items = defaultdict(list)
        self.item_graph = nx.Graph()
        self.sim_matrix = defaultdict(dict)
        self.item_pop = defaultdict(int)
        self.categories = set()
        self.stores = set()
        self.num_edges = 0
        self.modularity = 0.0
        
        self._load_metadata()
        self._load_communities()
        self._load_interactions_and_graph()

    def _load_metadata(self):
        if not os.path.exists(self.metadata_path):
            raise FileNotFoundError(f"Metadata not found at {self.metadata_path}")
        with open(self.metadata_path, 'r', encoding='utf-8') as f:
            self.items_meta = json.load(f)

        for data in self.items_meta.values():
            for field in ('title', 'store', 'description', 'specs'):
                if isinstance(data.get(field), str):
                    data[field] = clean_text(data[field])

        for it, data in self.items_meta.items():
            cat = data.get('category', 'Toys & Games')
            store = data.get('store', 'Unknown')
            if cat:
                self.categories.add(cat)
            if store and store != 'Unknown':
                self.stores.add(store)

    def _load_communities(self):
        if not os.path.exists(self.communities_path):
            raise FileNotFoundError(f"Communities file not found at {self.communities_path}")
        with open(self.communities_path, 'r', encoding='utf-8') as f:
            comm_data = json.load(f)
            
        self.item_to_comm = {k: int(v) for k, v in comm_data.get('partition', {}).items()}
        self.modularity = comm_data.get('modularity', 0.2306)
        
        for it, cid in self.item_to_comm.items():
            self.comm_to_items[cid].append(it)

        # Product types from titles, and a plain label per community: its most common brands, since a community
        # is a group of products people buy together rather than a kind of product.
        self.item_type = {it: product_type(m) for it, m in self.items_meta.items()}
        self.type_to_items = defaultdict(list)
        for it, tid in self.item_type.items():
            if tid is not None:
                self.type_to_items[tid].append(it)
        self.community_labels = self._build_community_labels()

    def _build_community_labels(self) -> dict:
        """One label per bought-together group, made of its top brands. Large groups often share the same top brands
        in a different order ("LEGO · Fisher-Price" twice), and two identical labels in Insights or Discover read like
        a bug, so a group that collides is relabelled by the brands it is most distinctive for (its share of that
        brand's items), then by its commonest product type, then by its number."""
        per_comm: Dict[int, Dict[str, int]] = {}
        total: Dict[str, int] = defaultdict(int)
        for cid, items in self.comm_to_items.items():
            stores: Dict[str, int] = defaultdict(int)
            for it in items:
                st = self.items_meta.get(it, {}).get('store')
                if st and st != 'Unknown':
                    stores[st] += 1
                    total[st] += 1
            per_comm[cid] = stores

        def by_count(cid):
            return sorted(per_comm[cid], key=lambda b: (-per_comm[cid][b], b))[:3]

        def by_distinct(cid):
            return sorted(per_comm[cid], key=lambda b: (-(per_comm[cid][b] ** 2 / total[b]), b))[:3]

        picked = {cid: by_count(cid) for cid in per_comm}
        for rule in (by_distinct,):
            groups = defaultdict(list)
            for cid, brands in picked.items():
                groups[frozenset(brands)].append(cid)
            for same in groups.values():
                if len(same) > 1:
                    for cid in same:
                        picked[cid] = rule(cid)

        labels = {cid: " · ".join(b) if b else "Mixed brands" for cid, b in picked.items()}
        groups = defaultdict(list)
        for cid, label in labels.items():
            groups[frozenset(label.split(" · "))].append(cid)
        for same in groups.values():
            if len(same) < 2:
                continue
            for cid in same:
                kinds: Dict[str, int] = defaultdict(int)
                for it in self.comm_to_items[cid]:
                    kinds[self.get_type_name(it)] += 1
                kind = max(kinds, key=lambda k: (kinds[k], k)) if kinds else ''
                labels[cid] = f"{labels[cid]} ({kind.lower()})" if kind else labels[cid]
        seen: Dict[str, int] = {}
        for cid in sorted(labels):
            seen[labels[cid]] = seen.get(labels[cid], 0) + 1
            if seen[labels[cid]] > 1:
                labels[cid] = f"{labels[cid]} #{seen[labels[cid]]}"
        return labels

    def _load_interactions_and_graph(self):
        if not os.path.exists(self.interactions_path):
            raise FileNotFoundError(f"Interactions not found at {self.interactions_path}")
        
        df = pd.read_csv(self.interactions_path)
        item_users = defaultdict(set)
        user_items = defaultdict(set)

        for asin, uid in zip(df['parent_asin'].astype(str), df['user_id'].astype(str)):
            item_users[asin].add(uid)
            user_items[uid].add(asin)
            self.item_pop[asin] += 1

        for it in item_users:
            self.item_graph.add_node(it)

        # Co-occurrence graph & Jaccard similarity, from the users' own baskets. Every pair of products bought by
        # the same user is an edge, whatever order the CSV lists them in (an earlier version only compared each
        # product with the next 59 rows of the file, which dropped real pairs and kept order-dependent ones).
        shared = defaultdict(int)
        for items in user_items.values():
            if len(items) < 2 or len(items) > MAX_COOCCURRENCE_USER_ITEMS:
                continue
            for a, b in itertools.combinations(sorted(items), 2):
                shared[(a, b)] += 1
        for (a, b), inter in shared.items():
            union = len(item_users[a]) + len(item_users[b]) - inter
            jacc = inter / union
            self.item_graph.add_edge(a, b, weight=inter)
            self.sim_matrix[a][b] = jacc
            self.sim_matrix[b][a] = jacc

        self.num_edges = self.item_graph.number_of_edges()

    def is_game(self, item_id_or_meta) -> bool:
        meta = item_id_or_meta if isinstance(item_id_or_meta, dict) else self.items_meta.get(item_id_or_meta, {})
        title = meta.get('title', '')
        store = (meta.get('store') or '').lower()
        if NON_GAME_PAT.search(title):
            return False
        if store in GAME_STORES:
            return True
        if GAME_TITLE_PAT.search(title):
            return True
        return False

    def fits_audience(self, item_id_or_meta, audience) -> bool:
        """Target-audience check for toys and games; the curated laptops, movies and gear carry no age range."""
        if not audience or self._source_category(item_id_or_meta) != 'Toys & Games':
            return True
        meta = item_id_or_meta if isinstance(item_id_or_meta, dict) else self.items_meta.get(item_id_or_meta, {})
        return fits_audience(meta.get('title', ''), audience)

    def is_toy(self, item_id_or_meta) -> bool:
        if self._source_category(item_id_or_meta) != 'Toys & Games':
            return False
        meta = item_id_or_meta if isinstance(item_id_or_meta, dict) else self.items_meta.get(item_id_or_meta, {})
        title = meta.get('title', '')
        # Pure tabletop card/board games without physical toy elements
        if re.search(r'\b(board game|card game|dice-rolling game|deck of cards|dnd dice|metal dice)\b', title, re.IGNORECASE):
            return False
        return True

    def is_building(self, item_id_or_meta) -> bool:
        meta = item_id_or_meta if isinstance(item_id_or_meta, dict) else self.items_meta.get(item_id_or_meta, {})
        title = meta.get('title', '')
        store = (meta.get('store') or '')
        text = f"{title} {store}"
        return bool(BUILDING_PAT.search(text))

    def is_educational(self, item_id_or_meta) -> bool:
        meta = item_id_or_meta if isinstance(item_id_or_meta, dict) else self.items_meta.get(item_id_or_meta, {})
        title = meta.get('title', '')
        store = (meta.get('store') or '')
        text = f"{title} {store}"
        return bool(EDU_PAT.search(text))

    def _source_category(self, item_id_or_meta) -> str:
        """The item's category in the catalog file, whatever is passed in (an id, raw metadata, or a get_item dict,
        whose 'category' is the display type)."""
        if isinstance(item_id_or_meta, dict):
            key = item_id_or_meta.get('item_id') or item_id_or_meta.get('parent_asin')
            meta = self.items_meta.get(key, item_id_or_meta)
        else:
            meta = self.items_meta.get(item_id_or_meta, {})
        return meta.get('category') or 'Toys & Games'

    # The curated domains are exactly the curated catalog categories. Title words are not used: real toy titles
    # mention laptops ("stickers for laptops"), cameras and Minnie *Mouse*.
    def is_laptop(self, item_id_or_meta) -> bool:
        return self._source_category(item_id_or_meta) == 'Laptops & Computers'

    def is_movie(self, item_id_or_meta) -> bool:
        return self._source_category(item_id_or_meta) == 'Movies & Entertainment'

    def is_photo(self, item_id_or_meta) -> bool:
        return self._source_category(item_id_or_meta) == 'Photography & Creator Gear'

    def is_audio_tech(self, item_id_or_meta) -> bool:
        return self._source_category(item_id_or_meta) == 'Audio & Lifestyle Tech'

    def get_game_items(self) -> list:
        return [it for it in self.items_meta if self.is_game(it)]

    def get_community_name(self, cid: int) -> str:
        """Plain label for a bought-together group: its top brands ("LEGO · Melissa & Doug · Fisher-Price")."""
        return self.community_labels.get(cid, "Mixed brands")

    def list_communities(self, min_size: int = 20) -> list:
        """Browsable bought-together groups, largest first: id, brand label and how many catalog items it holds."""
        sizes: Dict[int, int] = {}
        for cid in self.item_to_comm.values():
            sizes[cid] = sizes.get(cid, 0) + 1
        return [{"community_id": int(cid), "label": self.get_community_name(cid), "size": n}
                for cid, n in sorted(sizes.items(), key=lambda kv: -kv[1]) if n >= min_size and cid >= 0]

    def get_type_name(self, item_id: str) -> str:
        return TYPE_NAMES.get(self.item_type.get(item_id), GENERAL_TYPE)

    def get_item(self, item_id: str) -> dict:
        meta = self.items_meta.get(item_id, {})
        cid = self.item_to_comm.get(item_id, -1)
        cluster_name = self.get_type_name(item_id)  # what the product is; the community is shown separately
        
        # Genuine price from dataset if present, else None
        raw_price = meta.get('price', None)
        price_val = float(raw_price) if raw_price is not None and str(raw_price).strip() != '' else None
        
        if meta.get('price_formatted'):
            price_formatted = meta['price_formatted']
        elif price_val is not None:
            if meta.get('price_currency') == 'INR':
                price_formatted = f"INR {price_val:,.0f}"
            else:
                price_formatted = f"${price_val:.2f}"
        else:
            price_formatted = "Price unavailable"
        
        # Image URL: only a photo the catalog actually holds. An earlier version guessed
        # images-na.ssl-images-amazon.com/images/P/<ASIN>.01...; for listings newer than the old image service that
        # URL answers with a 1x1 GIF (or someone else's product), so a missing image stays missing and the page
        # shows its own placeholder. Curated items (LAP_..., MOV_...) aren't on Amazon and have no photo either.
        placeholder_title = meta.get('title', '').startswith('Toy Item ') or not meta.get('title')
        image_url = meta.get('image') or meta.get('image_url') or None

        # Items the dataset never described carry a placeholder title and made-up numbers (4.0 stars,
        # 10 reviews, store "Unknown"). Report those as missing instead of passing them on as facts.
        placeholder = placeholder_title
        store = meta.get('store')
        currency = meta.get('price_currency', 'USD')
        scale = rating_scale_for(meta.get('category'))
        avg = None if placeholder else meta.get('average_rating')
        return {
            'item_id': item_id,
            'title': meta.get('title') or f"Item {item_id}",
            'has_details': not placeholder,
            'category': cluster_name,
            'type_id': self.item_type.get(item_id),
            'cluster_name': cluster_name,
            'store': None if placeholder or store in (None, '', 'Unknown') else store,
            'average_rating': avg,
            'rating_scale': scale,  # 5 for most items, 10 for the IMDb-scored movies
            'rating_5': None if avg is None else round(avg * 5.0 / scale, 2),  # comparable across categories
            'rating_number': None if placeholder else meta.get('rating_number'),
            'price': price_val,
            'price_currency': currency,
            'price_usd': None if price_val is None else round(convert_price(price_val, currency, 'USD'), 2),
            'price_formatted': price_formatted,
            'specs': meta.get('specs', ''),
            'description': meta.get('description', ''),
            'image_url': image_url,
            'community_id': cid,
            'community_name': self.get_community_name(cid),
            'popularity': self.item_pop.get(item_id, 0),
            'degree': self.item_graph.degree(item_id) if self.item_graph.has_node(item_id) else 0,
            'is_game': self.is_game(meta),
            'is_toy': self.is_toy(meta),
            'is_building': self.is_building(meta),
            'is_educational': self.is_educational(meta),
            'is_laptop': self.is_laptop(meta),
            'is_movie': self.is_movie(meta),
            'is_photo': self.is_photo(meta),
            'is_audio_tech': self.is_audio_tech(meta)
        }

    def get_neighbors(self, item_id: str, limit: int = 6) -> list:
        if not self.item_graph.has_node(item_id):
            return []
        neighbors = []
        for nbr in self.item_graph.neighbors(item_id):
            weight = self.item_graph[item_id][nbr].get('weight', 1)
            neighbors.append((nbr, weight))
        neighbors.sort(key=lambda x: x[1], reverse=True)
        return [self.get_item(nbr) for nbr, _ in neighbors[:limit]]

    def search_items(
        self,
        query: str = "",
        category: str = None,
        community_id: int = None,
        min_rating: float = 0.0,
        max_price: float = None,
        limit: int = 20,
        offset: int = 0,
        domain_type: str = None,
        is_educational: bool = False,
        is_building: bool = False,
        sort: str = 'relevance',
        budget_currency: str = None,
        audience: str = None
    ) -> dict:
        results = []
        q_lower = query.lower().strip() if query else ""
        # Filter out common stop words to keep substantive search tokens
        stop_words = {'recommend', 'show', 'please', 'find', 'give', 'best', 'some', 'with', 'under', 'from', 'what', 'have', 'only', 'want', 'need'}
        q_tokens = [w for w in re.findall(r'\b[a-zA-Z]{3,}\b', q_lower) if w not in stop_words] if q_lower else []
        
        for item_id, meta in self.items_meta.items():
            title = meta.get('title', '').lower()
            store = (meta.get('store') or '').lower()
            cid = self.item_to_comm.get(item_id, -1)
            cluster_name = self.get_type_name(item_id).lower()
            # min_rating is on the 5-point scale; the IMDb-scored movies are converted to it.
            rating = (meta.get('average_rating') or 0.0) * 5.0 / rating_scale_for(meta.get('category'))

            # Domain-level filtering
            if domain_type == 'games' and not self.is_game(meta):
                continue
            elif domain_type == 'toys' and not self.is_toy(meta):
                continue
            elif domain_type == 'laptops' and not self.is_laptop(meta):
                continue
            elif domain_type == 'movies' and not self.is_movie(meta):
                continue
            elif domain_type == 'photography' and not self.is_photo(meta):
                continue
            elif domain_type == 'audio_tech' and not self.is_audio_tech(meta):
                continue
                
            if is_building and not self.is_building(meta):
                # allow puzzle / balancing games if building game is requested
                if domain_type == 'games' and any(w in title for w in ['tower', 'stack', 'balanc', 'puzzle', 'block', 'construct']):
                    pass
                else:
                    continue
                    
            if is_educational and not self.is_educational(meta):
                continue

            # Text matching score: include specs and descriptions for rich technical queries
            match_score = 0
            specs_text = str(meta.get('specs', '')).lower()
            desc_text = str(meta.get('description', '')).lower()
            combined_text = f"{title} {store} {cluster_name} {specs_text} {desc_text}"
            
            if q_tokens:
                matched_tokens = sum(1 for tok in q_tokens if tok in combined_text)
                if matched_tokens == 0:
                    continue
                match_score = matched_tokens / len(q_tokens)
            elif q_lower:
                if q_lower not in combined_text:
                    continue
                match_score = 1.0

            # Filter by category/cluster if provided
            if category and category.lower() != 'all':
                c_low = category.lower()
                if c_low not in cluster_name:
                    continue
                    
            if community_id is not None and cid != community_id:
                continue

            if audience and not self.fits_audience(meta, audience):
                continue

            if rating < min_rating:
                continue

            # Filter by max price if specified and item has price. The budget is in `budget_currency` (guessed from
            # its size when not given: 1,000 or more is rupees); an item priced in the other currency is converted.
            raw_p = meta.get('price', None)
            if max_price is not None and raw_p is not None:
                b_cur = budget_currency or ('INR' if max_price >= 1000 else 'USD')
                if convert_price(float(raw_p), meta.get('price_currency', 'USD'), b_cur) > max_price:
                    continue

            it_data = self.get_item(item_id)
            it_data['text_match_score'] = match_score
            results.append(it_data)
            
        # Sort by match_score first, then popularity, then rating
        results.sort(key=lambda x: (x.get('text_match_score', 0), x['popularity'], x['rating_5'] or 0), reverse=True)
        # Discover's sort menu. Python's sort is stable, so ties keep the relevance order above.
        if sort == 'rating':
            # 5-point equivalent, so a 10-point movie score isn't ranked above every toy
            results.sort(key=lambda x: ((x['rating_5'] or 0) if (x['rating_number'] or 0) >= 20 else 0,
                                        x['rating_number'] or 0), reverse=True)
        elif sort == 'reviews':
            results.sort(key=lambda x: x['rating_number'] or 0, reverse=True)
        elif sort in ('price_low', 'price_high'):
            # compared in dollars: the rupee-priced items would otherwise all sort as thousands of dollars
            priced = [r for r in results if r['price'] is not None]
            priced.sort(key=lambda x: x['price_usd'], reverse=sort == 'price_high')
            results = priced + [r for r in results if r['price'] is None]  # unpriced last either way
        total = len(results)
        paginated = results[offset: offset + limit]
        
        return {
            'total': total,
            'offset': offset,
            'limit': limit,
            'items': paginated
        }

    def get_categories(self) -> list:
        """Product types that have items, most stocked first (Discover's type filter)."""
        return [TYPE_NAMES[t] for t in sorted(self.type_to_items, key=lambda t: -len(self.type_to_items[t]))]

    def get_stats(self) -> dict:
        return {
            'total_items': len(self.items_meta),
            'total_interactions': sum(self.item_pop.values()),
            'unique_communities': len(self.comm_to_items),
            'modularity_q': round(self.modularity, 4),
            'graph_edges': self.num_edges,
            'catalog_domain': "Recoza Multi-Domain Intelligence Catalog"
        }
