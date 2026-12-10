"""
Recoza Graph Engine
Manages the Amazon Toys & Games item co-occurrence graph,
Louvain community clusters, collaborative filtering similarity,
and metadata querying.
"""
import os
import re
import json
from collections import defaultdict
import pandas as pd
import networkx as nx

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
    r'\b(doll|barbie|plush|stuffed animal|monster truck|hot wheels|vehicle|truck|die-cast|baby|infant|teether|rattle|pool float|swimways|costume|cape|dress up)\b',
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
        self.community_labels = {}
        for cid, items in self.comm_to_items.items():
            stores = defaultdict(int)
            for it in items:
                s = self.items_meta.get(it, {}).get('store')
                if s and s != 'Unknown':
                    stores[s] += 1
            top = sorted(stores, key=stores.get, reverse=True)[:3]
            self.community_labels[cid] = " · ".join(top) if top else "Mixed brands"

    def _load_interactions_and_graph(self):
        if not os.path.exists(self.interactions_path):
            raise FileNotFoundError(f"Interactions not found at {self.interactions_path}")
        
        df = pd.read_csv(self.interactions_path)
        item_users = defaultdict(set)
        
        for _, row in df.iterrows():
            asin = str(row['parent_asin'])
            uid = str(row['user_id'])
            item_users[asin].add(uid)
            self.item_pop[asin] += 1
            
        train_items = list(item_users.keys())
        for it in train_items:
            self.item_graph.add_node(it)
            
        # Build co-occurrence graph & Jaccard similarity
        for i in range(len(train_items)):
            it1 = train_items[i]
            u1 = item_users[it1]
            for j in range(i + 1, min(i + 60, len(train_items))): # maintain dense neighborhood
                it2 = train_items[j]
                u2 = item_users[it2]
                inter = len(u1.intersection(u2))
                if inter > 0:
                    union = len(u1.union(u2))
                    jacc = inter / union
                    self.item_graph.add_edge(it1, it2, weight=inter)
                    self.sim_matrix[it1][it2] = jacc
                    self.sim_matrix[it2][it1] = jacc
                    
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
        
        # Image URL
        # The ASIN image pattern only works for older listings; for items the dataset never described it returns
        # a 1x1 GIF (or hangs), so don't guess one for them.
        # Curated items (LAP_…, MOV_…) aren't on Amazon at all, and have no photo rather than a stock one.
        placeholder_title = meta.get('title', '').startswith('Toy Item ') or not meta.get('title')
        is_asin = bool(re.fullmatch(r"B0[A-Z0-9]{8}", item_id))
        image_url = meta.get('image') or meta.get('image_url') or (
            f"https://images-na.ssl-images-amazon.com/images/P/{item_id}.01._SX300_SCLZZZZZZZ_.jpg"
            if is_asin and not placeholder_title else None)
        
        # Items the dataset never described carry a placeholder title and made-up numbers (4.0 stars,
        # 10 reviews, store "Unknown"). Report those as missing instead of passing them on as facts.
        placeholder = placeholder_title
        store = meta.get('store')
        return {
            'item_id': item_id,
            'title': meta.get('title') or f"Item {item_id}",
            'has_details': not placeholder,
            'category': cluster_name,
            'type_id': self.item_type.get(item_id),
            'cluster_name': cluster_name,
            'store': None if placeholder or store in (None, '', 'Unknown') else store,
            'average_rating': None if placeholder else meta.get('average_rating'),
            'rating_number': None if placeholder else meta.get('rating_number'),
            'price': price_val,
            'price_currency': meta.get('price_currency', 'USD'),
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
        sort: str = 'relevance'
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
            rating = meta.get('average_rating', 0.0)
            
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
                
            if rating < min_rating:
                continue
                
            # Filter by max price if specified and item has price
            raw_p = meta.get('price', None)
            if max_price is not None and raw_p is not None:
                if float(raw_p) > max_price:
                    continue

            it_data = self.get_item(item_id)
            it_data['text_match_score'] = match_score
            results.append(it_data)
            
        # Sort by match_score first, then popularity, then rating
        results.sort(key=lambda x: (x.get('text_match_score', 0), x['popularity'], x['average_rating'] or 0), reverse=True)
        # Discover's sort menu. Python's sort is stable, so ties keep the relevance order above.
        if sort == 'rating':
            results.sort(key=lambda x: ((x['average_rating'] or 0) if (x['rating_number'] or 0) >= 20 else 0,
                                        x['rating_number'] or 0), reverse=True)
        elif sort == 'reviews':
            results.sort(key=lambda x: x['rating_number'] or 0, reverse=True)
        elif sort in ('price_low', 'price_high'):
            priced = [r for r in results if r['price'] is not None]
            priced.sort(key=lambda x: x['price'], reverse=sort == 'price_high')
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
