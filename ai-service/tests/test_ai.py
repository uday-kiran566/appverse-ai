import sys
import unittest
from pathlib import Path

# Make the FastAPI service package importable from the repository root on Windows/macOS/Linux.
AI_SERVICE_DIR = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(AI_SERVICE_DIR))

from app.main import cosine, infer_agent, local_sentiment, retrieve_documents, fallback_general_reply, CATALOG


class AppVerseAiTests(unittest.TestCase):
    def test_routes_general_questions_to_general_assistant(self):
        self.assertEqual(infer_agent("Explain closures in JavaScript")['agent'], "general_assistant")

    def test_routes_discovery_to_marketplace_agent(self):
        self.assertEqual(infer_agent("Find a free Android game")['agent'], "app_discovery")

    def test_routes_singular_game_queries_to_marketplace_agent(self):
        self.assertEqual(infer_agent("Find a game for Android")['agent'], "app_discovery")

    def test_routes_comparison_to_comparison_agent(self):
        self.assertEqual(infer_agent("Compare Code Buddy and Syntax Lab")['agent'], "app_comparison")

    def test_routes_release_help_to_developer_agent(self):
        self.assertEqual(infer_agent("How do I publish a new app version?")['agent'], "developer_copilot")

    def test_retrieval_returns_games_for_games_query(self):
        results = retrieve_documents("I am looking for games", CATALOG, limit=5)
        names = {item['title'] for item in results if item['kind'] == 'application'}
        self.assertTrue(names.intersection({"Orbit Quest", "Pixel Rivals", "Chess Garden"}))

    def test_admin_documents_are_retrievable(self):
        results = retrieve_documents("How does developer release approval work?", CATALOG, [{"id":"kb-1", "title":"Release approval", "text":"A developer submits a version with notes and an HTTPS package. An admin reviews and approves it."}], limit=5)
        self.assertTrue(any(item['id'] == 'kb-1' for item in results))


    def test_retrieval_normalizes_builtin_knowledge_document_shape(self):
        results = retrieve_documents("AppVerse developer release approval", CATALOG, limit=10)
        self.assertTrue(results)
        for item in results:
            self.assertIn("kind", item)
            self.assertIn("payload", item)
            self.assertIn("text", item)

    def test_app_discovery_fallback_ignores_knowledge_documents_without_crashing(self):
        results = retrieve_documents("Find me a free Android game", CATALOG, limit=8)
        reply = fallback_general_reply("Find me a free Android game", "app_discovery", results)
        self.assertIn("Orbit Quest", reply)
        self.assertIn("Pixel Rivals", reply)

    def test_cosine_similarity_handles_matching_and_mismatched_vectors(self):
        self.assertAlmostEqual(cosine([1, 0], [1, 0]), 1.0)
        self.assertEqual(cosine([1, 0], [0, 1]), 0.0)
        self.assertEqual(cosine([1, 0], [1]), 0.0)

    def test_local_sentiment_flags_promotional_spam(self):
        result = local_sentiment(5, "Free money! click my link https://example.com")
        self.assertTrue(result['flagged'])

    def test_local_sentiment_does_not_flag_normal_negative_feedback(self):
        result = local_sentiment(1, "The app crashes often and is very slow after the latest update.")
        self.assertEqual(result['sentiment'], 'negative')
        self.assertFalse(result['flagged'])


if __name__ == "__main__":
    unittest.main()
