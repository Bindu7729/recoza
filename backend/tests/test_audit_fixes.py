"""
Regression tests for the audit fixes: images, audience filter, cheaper follow-ups, interest seeds, web-search wording,
password hashing, demo isolation, sticker sheets, rating/currency normalisation, graph edges, text cleaning,
product questions, result counts and group labels. No network calls.
Run from backend/: python tests/test_audit_fixes.py
"""
import os
import re
import sys
import unittest
from unittest import mock

sys.path.insert(0, os.path.dirname(os.path.dirname(os.path.abspath(__file__))))

import _isolated_store  # noqa: F401,E402
import main  # noqa: E402
import storage  # noqa: E402
from engine import graph_engine as ge  # noqa: E402
from engine.memory import UserMemory  # noqa: E402

g = main.graph_engine


class FakeRequest:
    def __init__(self, host="9.9.9.9"):
        self.cookies = {}
        self.headers = {}
        self.client = type("C", (), {"host": host})()


def new_user(tag: str) -> str:
    email = f"{tag}@audit.test"
    existing = main.store.data["email_to_id"].get(email)
    if existing:
        return existing
    return main.store.register_user(tag, email, "Passw0rd!x")["user_id"]


class ImagesTest(unittest.TestCase):
    """1: a missing photo stays missing (the UI shows its placeholder); no Amazon URL is ever guessed from an ASIN."""

    def test_no_guessed_image_urls(self):
        for item_id in g.items_meta:
            url = g.get_item(item_id)["image_url"]
            self.assertTrue(url is None or url.startswith("http"), item_id)
            self.assertFalse(url and "images-na.ssl-images-amazon.com/images/P/" in url, item_id)

    def test_curated_items_have_no_photo_url(self):
        curated = [i for i, m in g.items_meta.items() if m.get("category") != "Toys & Games"]
        self.assertTrue(curated)
        self.assertTrue(all(g.get_item(i)["image_url"] is None for i in curated))


class AudienceTest(unittest.TestCase):
    """2: the selected audience is enforced by the ranker, not only parsed."""

    def test_age_rules_on_titles(self):
        self.assertFalse(ge.fits_audience("Soft Rattle Toy, Age 6+ Months", "Kids (8-12)"))
        self.assertFalse(ge.fits_audience("Baby Stacking Cups for Infants and Newborns", "Kids (8-12)"))
        self.assertTrue(ge.fits_audience("Science Kit for Kids, Age 7 and Up", "Kids (8-12)"))
        # an age list means the youngest age in it: "3 4 5 Years" is for 3-year-olds
        self.assertFalse(ge.fits_audience("Wooden Spelling Toy Great Gift for 3 4 5 Years Girl Boy", "Kids (8-12)"))
        self.assertFalse(ge.fits_audience("Learning Cards for 3, 4 & 5 yrs", "Kids (8-12)"))
        self.assertTrue(ge.fits_audience("Chemistry Set Ages 8, 9, 10", "Kids (8-12)"))
        self.assertTrue(ge.fits_audience("Robot Kit for 8 10 12 Years", "Kids (8-12)"))
        self.assertTrue(ge.fits_audience("Wooden Puzzle", "Kids (8-12)"))  # no stated age: stays in
        self.assertFalse(ge.fits_audience("Teen Strategy Game, Ages 14+", "Toddlers & Preschool"))

    def test_kids_query_returns_no_infant_toys(self):
        mem = UserMemory("aud_kids")
        res = main.agent.process_message("toys for kids 8-12", mem, "s")
        self.assertEqual(res["extracted_constraints"]["target_audience"], "Kids (8-12)")
        self.assertTrue(res["items"])
        for it in res["items"]:
            self.assertTrue(g.fits_audience(it["item_id"], "Kids (8-12)"), it["title"])
            self.assertNotRegex(it["title"], r"(?i)\b(?:[0-9]|1[0-9]|2[0-3])\+?\s*months?\b|\binfants?\b|\bnewborns?\b")


class CheaperFollowUpTest(unittest.TestCase):
    """4: "cheaper" keeps the previous product context and applies the new budget."""

    def test_cheaper_under_amount_keeps_context(self):
        mem = UserMemory("cheaper")
        main.agent.process_message("STEM robot kits for kids", mem, "s")
        first_query = mem.get_session("s")["last_query"]
        res = main.agent.process_message("show me cheaper ones under $15", mem, "s")
        self.assertEqual(mem.get_session("s")["last_query"], first_query)  # the topic is kept, not replaced by the follow-up
        self.assertEqual(res["extracted_constraints"]["max_budget"], 15.0)
        self.assertEqual(res["extracted_constraints"]["budget_currency"], "USD")
        self.assertTrue(res["follow_up"])
        self.assertTrue(res["items"])
        self.assertTrue(all(it["price"] is not None and it["price"] <= 15 for it in res["items"]))

    def test_cheaper_without_amount_lowers_the_budget(self):
        mem = UserMemory("cheaper2")
        main.agent.process_message("building sets under 40 dollars", mem, "s")
        res = main.agent.process_message("show cheaper options", mem, "s")
        self.assertLess(res["extracted_constraints"]["max_budget"], 40)

    def test_long_unrelated_sentence_is_not_a_refinement(self):
        mem = UserMemory("cheaper3")
        main.agent.process_message("building sets for kids", mem, "s")
        res = main.agent.process_message("I am looking for a cheap laptop for programming and college work", mem, "s")
        self.assertEqual(res["extracted_constraints"]["domain_type"], "laptops")


class InterestSeedTest(unittest.TestCase):
    """5: picking interests steers ranking but is not recorded as activity."""

    def test_seeds_are_not_history(self):
        uid = new_user("seed_user")
        interests = ["Building & Construction Sets", "Vehicles & Action Playsets"]
        main.save_user_preferences(main.PreferencesUpdateRequest(preferences={"interests": interests}), user_id=uid)
        mem = main.memory_for(uid)
        self.assertEqual(mem.history, [])
        self.assertEqual(len(mem.interest_seeds), 2)
        self.assertFalse(mem.get_weighted_history(include_seeds=False))
        self.assertTrue(mem.get_weighted_history(include_seeds=True))  # still steers ranking
        self.assertEqual(main.get_insights(user_id=uid)["history"], [])
        self.assertEqual(main.get_insights(user_id=uid)["affinity"], [])
        self.assertEqual(main.get_insights(user_id=uid)["counts"]["interactions"], 0)

    def test_seeds_follow_the_current_interests_and_survive_reload(self):
        uid = new_user("seed_user2")
        main.save_user_preferences(main.PreferencesUpdateRequest(preferences={"interests": ["Building & Construction Sets"]}), user_id=uid)
        main.save_user_preferences(main.PreferencesUpdateRequest(preferences={"interests": []}), user_id=uid)
        self.assertEqual(main.memory_for(uid).interest_seeds, [])
        mem = UserMemory.from_state("x", UserMemory("x", ).to_state())
        self.assertEqual(mem.interest_seeds, [])


class WebSearchWordingTest(unittest.TestCase):
    """6: a missing GROQ_API_KEY is not reported as the user's Settings choice, and USD budgets work on INR items."""

    def test_no_api_key_vs_setting_off(self):
        with mock.patch.object(main.assistant, "api_key", ""):
            resp, _, _ = main.run_pipeline("guest_audit_w1", "s", "Iqoo neo 10 mobile")
        self.assertIn("no GROQ_API_KEY", resp["reply"])
        self.assertNotIn("Settings", resp["reply"])
        uid = new_user("web_off")
        main.store.save_preferences(uid, {"web_search": False})
        with mock.patch.object(main.assistant, "api_key", "x"):
            resp, _, _ = main.run_pipeline(uid, "s", "Iqoo neo 10 mobile")
        self.assertIn("turned off in Settings", resp["reply"])

    def test_usd_budget_against_inr_priced_items(self):
        mem = UserMemory("usd_inr")
        res = main.agent.process_message("headphones under $300", mem, "s")
        titles = [it["title"] for it in res["items"]]
        self.assertTrue(res["items"])
        self.assertTrue(any("AirPods" in t for t in titles))       # ₹22,900 is about $276
        self.assertFalse(any("WH-1000XM5" in t for t in titles))   # ₹26,990 is about $325
        self.assertIn("₹", res["reply"])                           # the converted budget is stated
        none = main.agent.process_message("headphones under $50", UserMemory("usd_inr2"), "s")
        self.assertEqual(none["items"], [])
        self.assertEqual(none["extracted_constraints"]["max_budget"], 50.0)  # chips stay so the budget can be removed


class PasswordHashingTest(unittest.TestCase):
    """8: scrypt with a random salt; old SHA-256 accounts still sign in and are upgraded."""

    def test_hash_format_and_verify(self):
        a, b = storage.hash_password("correct horse"), storage.hash_password("correct horse")
        self.assertTrue(a.startswith("scrypt$"))
        self.assertNotEqual(a, b)  # a fresh random salt each time
        self.assertTrue(storage.verify_password("correct horse", a))
        self.assertFalse(storage.verify_password("wrong", a))
        self.assertFalse(storage.verify_password("x", ""))
        self.assertFalse(storage.verify_password("x", "scrypt$broken"))

    def test_legacy_hash_is_upgraded_on_login(self):
        user = main.store.register_user("Legacy", "legacy@audit.test", "Old-pass-1")
        record = main.store.data["users"][user["user_id"]]
        record["password_hash"] = storage._legacy_hash("Old-pass-1")
        self.assertTrue(storage.is_legacy_hash(record["password_hash"]))
        self.assertIsNone(main.store.authenticate_user("legacy@audit.test", "nope"))
        self.assertIsNotNone(main.store.authenticate_user("legacy@audit.test", "Old-pass-1"))
        self.assertTrue(record["password_hash"].startswith("scrypt$"))
        self.assertIsNotNone(main.store.authenticate_user("legacy@audit.test", "Old-pass-1"))

    def test_demo_accounts_sign_in(self):
        self.assertIsNotNone(main.store.authenticate_user("alex@recoza.io", "recoza123"))
        self.assertIsNone(main.store.authenticate_user("alex@recoza.io", "wrong"))


class DemoIsolationTest(unittest.TestCase):
    """10: the landing demo never touches the signed-in user's memory or settings, even if a session cookie is sent."""

    def test_demo_flag_answers_as_guest(self):
        uid = new_user("demo_iso")
        main.store.save_preferences(uid, {"results_count": 6})
        queries_before = len(main.memory_for(uid).conversational_queries)
        req = main.ChatRequest(user_id="guest_x", message="building sets under 25 dollars", session_id="s1", skip_llm=True, demo=True)
        res = main.chat_with_assistant(req, FakeRequest(), token_uid=uid)  # token_uid: what the cookie would resolve to
        self.assertEqual(len(main.memory_for(uid).conversational_queries), queries_before)  # not logged against the user
        self.assertNotEqual(len(res["items"]), 6)                          # the user's results_count did not apply
        self.assertEqual(len(res["items"]), 4)                             # a guest gets the default

    def test_demo_count_is_honoured(self):
        req = main.ChatRequest(user_id="guest_x", message="family board games", session_id="s3", skip_llm=True, demo=True, count=3)
        self.assertEqual(len(main.chat_with_assistant(req, FakeRequest(), token_uid=None)["items"]), 3)

    def test_without_demo_the_cookie_user_is_used(self):
        uid = new_user("demo_iso2")
        main.store.save_preferences(uid, {"results_count": 6})
        queries_before = len(main.memory_for(uid).conversational_queries)
        req = main.ChatRequest(user_id="guest_x", message="building sets under 25 dollars", session_id="s2", skip_llm=True)
        res = main.chat_with_assistant(req, FakeRequest(), token_uid=uid)
        self.assertEqual(len(main.memory_for(uid).conversational_queries), queries_before + 1)
        self.assertEqual(len(res["items"]), 6)


class GameFilterTest(unittest.TestCase):
    """11: party-favor sticker sheets are not board games."""

    def test_stickers_are_not_games(self):
        for title in ["Birthday Party Favors Sticker Sheets, 100 Pack", "Party Favors Goodie Bags with Stickers",
                      "Temporary Tattoos for Kids Game Night Party"]:
            self.assertFalse(g.is_game({"title": title, "store": ""}), title)
        self.assertTrue(g.is_game({"title": "Catan Board Game", "store": ""}))

    def test_catalog_games_exclude_stickers(self):
        for item_id in g.get_game_items():
            self.assertNotRegex(g.items_meta[item_id]["title"].lower(), r"stickers?\b.*(?:sheets?|party)|party favors?")


class SettingsAvailabilityTest(unittest.TestCase):
    """12/13: the server tells the UI what really exists."""

    def test_account_reports_llm_and_web_availability(self):
        uid = new_user("acct")
        with mock.patch.object(main.config, "GROQ_ENABLED", False):
            acct = main.get_current_user(user_id=uid)["account"]
        self.assertFalse(acct["llm_available"])
        self.assertFalse(acct["web_search_available"])
        with mock.patch.object(main.config, "GROQ_ENABLED", True):
            acct = main.get_current_user(user_id=uid)["account"]
        self.assertTrue(acct["llm_available"] and acct["web_search_available"])

    def test_forgot_password_availability_follows_supabase(self):
        with mock.patch.object(main.config, "SUPABASE_ENABLED", False):
            self.assertFalse(main.auth_config()["password_reset"])
        with mock.patch.object(main.config, "SUPABASE_ENABLED", True):
            self.assertTrue(main.auth_config()["password_reset"])


class RatingAndCurrencyTest(unittest.TestCase):
    """14: IMDb /10 and 5-point ratings, and $ and ₹ prices, are compared on one scale."""

    def test_movie_rating_is_normalised(self):
        movie = next(i for i, m in g.items_meta.items() if m.get("category") == "Movies & Entertainment")
        it = g.get_item(movie)
        self.assertEqual(it["rating_scale"], 10)
        self.assertAlmostEqual(it["rating_5"], it["average_rating"] / 2, places=2)
        toy = next(i for i, m in g.items_meta.items() if m.get("category") == "Toys & Games" and g.get_item(i)["average_rating"])
        self.assertEqual(g.get_item(toy)["rating_scale"], 5)
        self.assertEqual(g.get_item(toy)["rating_5"], g.get_item(toy)["average_rating"])

    def test_min_rating_uses_the_five_point_scale(self):
        out = g.search_items(query="", min_rating=4.5, limit=60)["items"]
        self.assertTrue(out)
        self.assertTrue(all(it["rating_5"] >= 4.5 for it in out))
        # an 8.8/10 movie is 4.4 on the common scale: kept at 4.4, dropped at 4.5
        titles = lambda r: {it["item_id"] for it in g.search_items(query="", category="Movies & Entertainment", min_rating=r, limit=60)["items"]}
        self.assertTrue(titles(4.4))
        self.assertFalse(titles(4.5) & titles(4.4) - {i for i in titles(4.4) if g.get_item(i)["rating_5"] >= 4.5})

    def test_price_sort_compares_one_currency(self):
        page = g.search_items(query="", sort="price_low", limit=60)["items"]
        usd = [it["price_usd"] for it in page if it.get("price_usd") is not None]
        self.assertEqual(usd, sorted(usd))
        high = g.search_items(query="", sort="price_high", limit=60)["items"]
        usd = [it["price_usd"] for it in high if it.get("price_usd") is not None]
        self.assertEqual(usd, sorted(usd, reverse=True))

    def test_conversion_follows_the_configured_rate(self):
        with mock.patch.dict(os.environ, {"USD_INR_RATE": "100"}):
            self.assertAlmostEqual(ge.convert_price(100, "INR", "USD"), 1.0)
            self.assertAlmostEqual(ge.convert_price(2, "USD", "INR"), 200.0)
        self.assertEqual(ge.convert_price(5, "USD", "USD"), 5)


class GraphEdgesTest(unittest.TestCase):
    """17: every pair a user bought together is an edge, whatever order the CSV lists them in."""

    def test_all_pairs_of_a_basket_are_connected(self):
        import pandas as pd
        df = pd.read_csv(g.interactions_path)
        baskets = df.groupby(df["user_id"].astype(str))["parent_asin"].apply(lambda s: sorted(set(s.astype(str))))
        checked = 0
        for items in baskets:
            if 4 <= len(items) <= 12:
                for i, a in enumerate(items):
                    for b in items[i + 1:]:
                        self.assertTrue(g.item_graph.has_edge(a, b), (a, b))
                checked += 1
            if checked >= 25:
                break
        self.assertGreaterEqual(checked, 10)

    def test_huge_baskets_are_skipped_not_quadratic(self):
        self.assertLessEqual(ge.MAX_COOCCURRENCE_USER_ITEMS, 200)


class TextCleaningTest(unittest.TestCase):
    """22: mojibake and doubled inch marks are repaired when the catalog loads."""

    def test_clean_text(self):
        self.assertEqual(ge.clean_text("Terra by Battat â€“ Animals"), "Terra by Battat – Animals")
        self.assertEqual(ge.clean_text('Doll 16"" tall'), 'Doll 16" tall')
        self.assertEqual(ge.clean_text("Pizza 12'' pan"), 'Pizza 12" pan')
        self.assertEqual(ge.clean_text("Plain title"), "Plain title")

    def test_no_dirty_titles_in_the_catalog(self):
        for item_id, meta in g.items_meta.items():
            title = meta.get("title", "")
            self.assertNotIn("â€", title, item_id)
            self.assertNotIn('""', title, item_id)


class GreetingModeTest(unittest.TestCase):
    """24: a greeting is a chat turn, not a failed search."""

    def test_greeting_is_logged_as_chat(self):
        uid = new_user("greet")
        main.record_turn(uid, "s", "hi", {"reply": "Hello", "items": [], "clarification_needed": True})
        main.record_turn(uid, "s", "zzzz nothing", {"reply": "none", "items": []})
        modes = [e["mode"] for e in main.store.get_search_log(uid)]
        self.assertEqual(modes, ["chat", "none"])
        by_mode = main.get_insights(user_id=uid)["activity"]["by_mode"]
        self.assertEqual(by_mode["chat"], 1)
        self.assertEqual(by_mode["none"], 1)


class ProductQuestionTest(unittest.TestCase):
    """20: "Ask about it in chat" answers about that exact product."""

    def test_about_item_is_answered_from_the_catalog(self):
        item_id = next(i for i, m in g.items_meta.items() if m.get("category") == "Toys & Games" and g.get_item(i)["rating_number"] and g.get_item(i)["price"])
        uid = new_user("about")
        resp, _, _ = main.run_pipeline(uid, "s", "Tell me more about it", about_item_id=item_id)
        self.assertEqual([it["item_id"] for it in resp["items"]], [item_id])
        self.assertFalse(resp.get("needs_web"))
        self.assertTrue(resp["follow_up"])
        self.assertIn(g.get_item(item_id)["title"].split(",")[0].strip(), resp["reply"])
        self.assertTrue(resp["items"][0]["explanation"]["primary_reason"])
        # plain text: the chat does not render markdown, and the card already shows price and rating
        self.assertNotIn("###", resp["reply"])
        self.assertNotIn("**", resp["reply"])

    def test_unknown_item_falls_back_to_a_normal_search(self):
        resp, _, _ = main.run_pipeline("guest_about", "s", "lego bricks for a 6 year old", about_item_id="NOT-AN-ITEM")
        self.assertTrue(resp["items"])


class ResultCountTest(unittest.TestCase):
    """9: the landing widgets ask for exactly the rows they render."""

    def test_count_overrides_the_default(self):
        for n in (3, 5):
            resp, _, _ = main.run_pipeline("guest_count", f"s{n}", "family board games", count=n)
            self.assertEqual(len(resp["items"]), n)


class GroupLabelTest(unittest.TestCase):
    """24/23: bought-together groups have distinct names, and Discover can filter by them."""

    def test_labels_are_unique(self):
        groups = g.list_communities(min_size=1)
        labels = [c["label"] for c in groups]
        self.assertEqual(len(labels), len(set(labels)))

    def test_communities_endpoint_and_filter(self):
        groups = main.get_communities(_="u")["communities"]
        self.assertTrue(groups)
        gid = groups[0]["community_id"]
        res = main.get_catalog(_="u", community_id=gid, limit=20)
        self.assertTrue(res["items"])
        self.assertTrue(all(it["community_id"] == gid for it in res["items"]))
        self.assertLessEqual(res["total"], groups[0]["size"])

    def test_min_rating_filter_on_the_endpoint(self):
        res = main.get_catalog(_="u", min_rating=4.5, limit=20)
        self.assertTrue(all(it["rating_5"] >= 4.5 for it in res["items"]))


if __name__ == "__main__":
    unittest.main()
