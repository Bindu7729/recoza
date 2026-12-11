"""
Catalog-vs-web routing and the web answer path (search is mocked: no network).
Run from backend/: python tests/test_web_search.py
"""
import os
import sys
import unittest
from unittest import mock

sys.path.insert(0, os.path.dirname(os.path.dirname(os.path.abspath(__file__))))

import _isolated_store  # noqa: F401,E402
import main  # noqa: E402
from engine import web_search  # noqa: E402

FAKE = {
    "summary": "The iQOO Neo 10 starts at ₹31,999.",
    "products": [{"name": "iQOO Neo 10", "brand": "iQOO", "price": "₹31,999", "highlights": ["Snapdragon 8s Gen 4"],
                  "why": "The phone you asked about", "url": "https://example.com/neo10"}],
    "sources": [{"title": "Example", "url": "https://example.com/neo10"}],
}


class WebSearchTest(unittest.TestCase):
    def test_out_of_catalog_request_never_returns_unrelated_items(self):
        with mock.patch.object(main.assistant, "api_key", "x"):
            resp, kb, final = main.run_pipeline("guest_web_t1", "s", "Iqoo neo 10 mobile")
        self.assertEqual(resp["items"], [])
        self.assertTrue(resp["needs_web"])
        self.assertIn("isn't in the Recoza catalog", resp["reply"])

    def test_catalog_request_stays_on_catalog(self):
        resp, kb, final = main.run_pipeline("guest_web_t2", "s", "lego bricks for a 6 year old")
        self.assertFalse(resp.get("needs_web"))
        self.assertTrue(resp["items"])

    def test_project_question_is_not_sent_to_the_web(self):
        resp, kb, final = main.run_pipeline("guest_web_t3", "s", "How does Recoza keep recommendations diverse?")
        self.assertFalse(resp.get("needs_web"))

    def test_web_response_shape(self):
        with mock.patch.object(web_search, "search_products", return_value=FAKE):
            out = main.web_response("guest_web_t4", "s", "Iqoo neo 10 mobile", {"title": "Iqoo neo 10 mobile"})
        self.assertEqual(out["mode"], "web")
        self.assertEqual(out["items"], [])
        self.assertEqual(out["web_results"][0]["price"], "₹31,999")
        self.assertEqual(out["llm"]["mode"], "web")

    def test_web_failure_falls_back_honestly(self):
        with mock.patch.object(web_search, "search_products", side_effect=OSError("down")):
            out = main.web_response("guest_web_t5", "s", "best tv", {"title": "t", "items": []})
        self.assertNotIn("web_results", out)
        self.assertIn("unavailable", out["reply"])

    def test_off_topic_web_answer_has_no_products(self):
        fake = {"summary": "[OFF_TOPIC] I help with products.", "products": [], "sources": []}
        with mock.patch.object(web_search, "search_products", return_value=fake):
            out = main.web_response("guest_web_t6", "s", "write a poem", {"title": "t"})
        self.assertEqual(out["reply"], "I help with products.")
        self.assertNotIn("web_results", out)

    def test_links_must_come_from_search_results(self):
        msg = {"content": '{"summary": "s", "products": [{"name": "A", "url": "https://made-up.example"}, {"name": "B", "url": "https://real.example/p"}]}',
               "executed_tools": [{"search_results": {"results": [{"title": "Real", "url": "https://real.example/p"}]}}]}
        payload = {"choices": [{"message": msg}]}
        fake_res = mock.MagicMock()
        fake_res.read.return_value = __import__("json").dumps(payload).encode()
        with mock.patch.object(web_search.urllib.request, "urlopen", return_value=fake_res):
            out = web_search.search_products("k", "m", "q")
        self.assertEqual([p["url"] for p in out["products"]], ["", "https://real.example/p"])

    def test_link_on_a_searched_site_is_kept(self):
        msg = {"content": '{"summary": "s", "products": [{"name": "B", "url": "https://www.real.example/p/?ref=x"}]}',
               "executed_tools": [{"search_results": {"results": [{"title": "Real", "url": "https://real.example/p"}]}}]}
        fake_res = mock.MagicMock()
        fake_res.read.return_value = __import__("json").dumps({"choices": [{"message": msg}]}).encode()
        with mock.patch.object(web_search.urllib.request, "urlopen", return_value=fake_res):
            out = web_search.search_products("k", "m", "q")
        self.assertEqual(out["products"][0]["url"], "https://www.real.example/p/?ref=x")

    def test_off_topic_skips_web_search(self):
        with mock.patch.object(main.assistant, "api_key", "x"):
            resp, kb, final = main.run_pipeline("guest_web_t7", "s", "Write me a poem about cricket")
        self.assertFalse(resp.get("needs_web"))
        self.assertTrue(final)
        self.assertEqual(resp["items"], [])

    def test_shopping_request_with_write_is_not_off_topic(self):
        self.assertTrue(web_search.looks_off_topic("Write me a poem about cricket"))
        self.assertFalse(web_search.looks_off_topic("Recommend a toy that helps kids learn to write"))
        self.assertFalse(web_search.looks_off_topic("story books for a 5 year old"))


if __name__ == "__main__":
    unittest.main(verbosity=1)
