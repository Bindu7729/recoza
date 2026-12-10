"""
Reproducible offline benchmark for Recoza's ranker on Amazon Toys & Games.

Protocol (chronological leave-one-out):
  * Every user with at least 3 interactions has their most recent interaction held out as the test item;
    all their other interactions are training data. This yields 8,761 training interactions, the same
    number recorded in data/graph_communities_train.json, so it is the split the communities were built on.
  * Everything the models learn from (co-occurrence graph, Jaccard similarity, popularity) is built from
    training interactions only. Communities come from data/graph_communities_train.json (Louvain on the
    training graph).
  * Default: each model ranks the whole catalog for each test user; items already in the user's training
    history are removed, and the top 10 are scored.
  * --negatives N: the sampled protocol common in the literature. The test item is ranked among N random items
    the user has not interacted with (fixed per user by --seed); a model's order decides the rank, and items a
    model did not return are placed after the ones it did, in random order. Comm-ILD and latency are always
    measured on the model's real top 10.

Models:
  PopRec          most popular items in training data
  ItemCF          sum of Jaccard similarity to the user's training items
  CG-MAR (Base)   the app's RecommenderRanker without MMR re-ranking
  GraphRAG-MAR    the app's RecommenderRanker with MMR (λ from --lam, default 0.65 as in the app)
  w/o decay       GraphRAG-MAR with memory decay α = 1.0 (no recency weighting)

Metrics: HR@5, HR@10, NDCG@5, NDCG@10, Comm-ILD@10 (share of recommended pairs in different communities),
mean latency per user.

usage (from backend/): python tests/run_offline_benchmark.py [--users N] [--seed S] [--lam 0.65] [--out PATH]
"""
import argparse
import json
import math
import os
import random
import sys
import time
from collections import defaultdict

import networkx as nx
import pandas as pd

# The ranker builds candidates in sets, whose order (and so tie-breaking) depends on Python's per-process string
# hashing. Re-run with a fixed hash seed so the same command always gives the same numbers.
if os.environ.get("PYTHONHASHSEED") != "0":
    import subprocess
    sys.exit(subprocess.call([sys.executable, *sys.argv], env={**os.environ, "PYTHONHASHSEED": "0"}))

BACKEND = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
sys.path.insert(0, BACKEND)

from engine.graph_engine import GraphEngine  # noqa: E402
from engine.memory import UserMemory  # noqa: E402
from engine.ranking import RecommenderRanker  # noqa: E402

DATA = os.path.join(BACKEND, "data")
K = 10


def split(df: pd.DataFrame):
    """Chronological leave-one-out: (train rows, {user: test item}) for users with >= 3 interactions."""
    df = df.sort_values(["user_id", "timestamp"], kind="mergesort")
    test, train_parts = {}, []
    for uid, rows in df.groupby("user_id", sort=False):
        if len(rows) >= 3:
            test[uid] = rows.iloc[-1]["parent_asin"]
            train_parts.append(rows.iloc[:-1])
        else:
            train_parts.append(rows)
    return pd.concat(train_parts), test


def train_only_engine(train: pd.DataFrame) -> GraphEngine:
    """The app's GraphEngine (metadata, types) with every learned part rebuilt from training data only.
    The live app builds its graph from all interactions, test ones included, so it can't be used as is."""
    engine = GraphEngine(DATA)
    item_users = defaultdict(set)
    user_items = defaultdict(set)
    for uid, asin in zip(train["user_id"], train["parent_asin"]):
        item_users[asin].add(uid)
        user_items[uid].add(asin)

    engine.item_pop = defaultdict(int, train["parent_asin"].value_counts().to_dict())
    shared = defaultdict(int)  # (a, b) -> users who interacted with both
    for items in user_items.values():
        items = sorted(items)
        for i, a in enumerate(items):
            for b in items[i + 1:]:
                shared[(a, b)] += 1
    graph, sim = nx.Graph(), defaultdict(dict)
    graph.add_nodes_from(item_users)
    for (a, b), inter in shared.items():
        jac = inter / len(item_users[a] | item_users[b])
        graph.add_edge(a, b, weight=inter)
        sim[a][b] = sim[b][a] = jac
    engine.item_graph, engine.sim_matrix = graph, sim
    engine.num_edges = graph.number_of_edges()

    partition = json.load(open(os.path.join(DATA, "graph_communities_train.json"), encoding="utf-8"))["partition"]
    engine.item_to_comm = {k: int(v) for k, v in partition.items()}
    engine.comm_to_items = defaultdict(list)
    for it, cid in engine.item_to_comm.items():
        engine.comm_to_items[cid].append(it)
    return engine


def ndcg(rank: int, k: int) -> float:
    return 1.0 / math.log2(rank + 1) if rank <= k else 0.0


def comm_ild(items: list, item_to_comm: dict) -> float:
    """Share of item pairs whose communities differ (items without one count as their own community)."""
    comms = [item_to_comm.get(i, f"none:{i}") for i in items]
    pairs = [(a, b) for i, a in enumerate(comms) for b in comms[i + 1:]]
    return sum(a != b for a, b in pairs) / len(pairs) if pairs else 0.0


def evaluate(name, recommend, test, histories, item_to_comm, negatives=None) -> dict:
    """negatives: {user: [sampled items]} for the sampled protocol, or None to rank the whole catalog."""
    hr5 = hr10 = nd5 = nd10 = ild = 0.0
    latency = 0.0
    for uid, target in test.items():
        seen = set(histories[uid])
        start = time.perf_counter()
        order = [i for i in dict.fromkeys(recommend(uid)) if i not in seen]
        latency += time.perf_counter() - start
        ranked = order[:K]
        if negatives is None:
            rank = order.index(target) + 1 if target in order else len(order) + 1
        else:
            candidates = set(negatives[uid]) | {target}
            listed = [i for i in order if i in candidates]
            rest = sorted(candidates - set(listed))
            random.Random(f"{uid}-{name}").shuffle(rest)  # unreturned items: random order, after the returned ones
            rank = (listed + rest).index(target) + 1
        hr5 += rank <= 5
        hr10 += rank <= 10
        nd5 += ndcg(rank, 5)
        nd10 += ndcg(rank, 10)
        ild += comm_ild(ranked, item_to_comm)
    n = len(test)
    row = {"HR@5": hr5 / n, "HR@10": hr10 / n, "NDCG@5": nd5 / n, "NDCG@10": nd10 / n,
           "Comm_ILD@10": ild / n, "Latency_ms": 1000 * latency / n}
    lo, hi = wilson(hr10, n)
    print(f"  {name:<22} " + "  ".join(f"{v:.4f}" for v in row.values()) + f"   HR@10 95% CI {lo:.3f}–{hi:.3f}", flush=True)
    out = {k: round(v, 4) for k, v in row.items()}
    out["HR@10_95CI"] = [round(lo, 4), round(hi, 4)]
    out["HR@10_hits"] = int(hr10)
    return out


def wilson(hits: float, n: int, z: float = 1.96):
    """95% Wilson interval for a hit rate: how much HR@10 could move with a different set of test users."""
    if not n:
        return 0.0, 0.0
    p = hits / n
    centre = (p + z * z / (2 * n)) / (1 + z * z / n)
    half = z * math.sqrt(p * (1 - p) / n + z * z / (4 * n * n)) / (1 + z * z / n)
    return max(0.0, centre - half), min(1.0, centre + half)


def main():
    ap = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    ap.add_argument("--users", type=int, default=0, help="evaluate a random sample of N test users (0 = all)")
    ap.add_argument("--seed", type=int, default=42)
    ap.add_argument("--lam", type=float, default=0.65, help="MMR λ for GraphRAG-MAR (the app uses 0.65)")
    ap.add_argument("--negatives", type=int, default=0, help="rank the test item among N sampled items (0 = whole catalog)")
    ap.add_argument("--out", default=os.path.join(DATA, "benchmark_results_reproduced.json"))
    args = ap.parse_args()
    sys.stdout.reconfigure(encoding="utf-8")

    df = pd.read_csv(os.path.join(DATA, "toys_interactions.csv"))
    train, test = split(df)
    if args.users:
        keep = random.Random(args.seed).sample(sorted(test), min(args.users, len(test)))
        test = {u: test[u] for u in keep}
    histories = {uid: list(rows.sort_values("timestamp")["parent_asin"]) for uid, rows in train.groupby("user_id")}
    negatives = None
    if args.negatives:
        catalog = sorted(df["parent_asin"].unique())
        negatives = {}
        for uid in sorted(test):
            rng, avoid = random.Random(f"{args.seed}-{uid}"), set(histories[uid]) | {test[uid]}
            negatives[uid] = rng.sample([i for i in catalog if i not in avoid], args.negatives)
    print(f"train interactions {len(train):,} · test users {len(test):,} · "
          f"{'whole catalog' if not negatives else f'{args.negatives} sampled negatives'}", flush=True)

    engine = train_only_engine(train)
    ranker = RecommenderRanker(engine)
    print(f"training graph: {engine.item_graph.number_of_nodes():,} items, {engine.num_edges:,} edges", flush=True)

    popular = [i for i, _ in sorted(engine.item_pop.items(), key=lambda x: -x[1])]

    def pop_rec(uid):
        return popular[:K + len(histories[uid])]

    def item_cf(uid):
        scores = defaultdict(float)
        for h in histories[uid]:
            for other, s in engine.sim_matrix.get(h, {}).items():
                scores[other] += s
        ranked = sorted(scores, key=scores.get, reverse=True)
        return ranked + [i for i in popular if i not in scores]  # pad so every user gets 10

    def memory_of(uid, decay):
        mem = UserMemory(uid, decay_factor=decay)
        for it in histories[uid]:
            mem.add_interaction(it)
        return mem

    def ranker_model(mmr, lam=0.65, decay=0.85):
        def run(uid):
            n = min(K + len(set(histories[uid])), 60)
            out = ranker.recommend(memory_of(uid, decay), query="", top_k=n, enable_mmr=mmr, diversity_lambda=lam)
            return [it["item_id"] for it in out]
        return run

    print(f"\n  {'model':<22} HR@5    HR@10   NDCG@5  NDCG@10 ILD@10  ms", flush=True)
    results = {
        "PopRec": evaluate("PopRec", pop_rec, test, histories, engine.item_to_comm, negatives),
        "ItemCF": evaluate("ItemCF", item_cf, test, histories, engine.item_to_comm, negatives),
        "CG-MAR (Base)": evaluate("CG-MAR (Base)", ranker_model(False), test, histories, engine.item_to_comm, negatives),
        "GraphRAG-MAR (Proposed)": evaluate(f"GraphRAG-MAR λ={args.lam}", ranker_model(True, args.lam), test, histories, engine.item_to_comm, negatives),
        "GraphRAG-MAR w/o decay": evaluate("w/o decay (α=1.0)", ranker_model(True, args.lam, 1.0), test, histories, engine.item_to_comm, negatives),
    }
    results["_protocol"] = {
        "split": "chronological leave-one-out, users with >= 3 interactions",
        "train_interactions": len(train), "test_users": len(test), "sampled": bool(args.users), "seed": args.seed,
        "ranking": f"test item among {args.negatives} sampled negatives" if args.negatives else "full catalog, training items removed",
        "mmr_lambda": args.lam, "memory_decay": 0.85,
        "communities": "data/graph_communities_train.json", "generated_at": time.strftime("%Y-%m-%d %H:%M:%S"),
    }
    json.dump(results, open(args.out, "w", encoding="utf-8"), indent=2)
    print(f"\nwrote {args.out}")


if __name__ == "__main__":
    main()
