"""AppVerse AI microservice.

Provides a Gemini-powered general assistant, marketplace-aware RAG, listing copy,
review sentiment analysis and six-month forecast narratives. Without GEMINI_API_KEY,
local deterministic fallbacks remain available and are labelled as such.
"""
from __future__ import annotations

import asyncio
import hashlib
import json
import math
import os
import re
import urllib.error
import urllib.request
from pathlib import Path
from typing import Any

from dotenv import load_dotenv
from fastapi import FastAPI
from fastapi.middleware.cors import CORSMiddleware
from pydantic import BaseModel, Field

load_dotenv(Path(__file__).resolve().parents[1] / ".env")

APP_VERSION = "4.0.1"
GEMINI_API_KEY = os.getenv("GEMINI_API_KEY", "").strip()
GEMINI_MODEL = os.getenv("GEMINI_MODEL", "gemini-3.8-flash").strip()
EMBEDDING_MODEL = os.getenv("GEMINI_EMBEDDING_MODEL", "gemini-embedding-2").strip()
USE_VECTOR_RAG = os.getenv("USE_VECTOR_RAG", "false").lower() == "true"
_EMBEDDING_CACHE: dict[str, list[float]] = {}

app = FastAPI(title="AppVerse AI Intelligence Service", version=APP_VERSION)
app.add_middleware(
    CORSMiddleware,
    allow_origins=[value.strip() for value in os.getenv("CLIENT_ORIGIN", "http://localhost:5173").split(",") if value.strip()],
    allow_credentials=True,
    allow_methods=["GET", "POST"],
    allow_headers=["*"],
)

CATALOG: list[dict[str, Any]] = [
    {"id": "orbit-notes", "name": "Orbit Notes", "developer": "Northstar Labs", "category": "Productivity", "description": "A structured workspace for notes, ideas, meeting takeaways and personal knowledge.", "rating": 4.9, "price": "Free", "tags": ["Notes", "Workspace", "Sync"]},
    {"id": "focus-flow", "name": "FocusFlow", "developer": "Daylight Studio", "category": "Productivity", "description": "Focus sessions, planning and progress insights for daily work.", "rating": 4.8, "price": "Free", "tags": ["Focus", "Planner", "Habits"]},
    {"id": "pixelcraft", "name": "Pixelcraft", "developer": "Mono Creative", "category": "Design", "description": "A creative canvas for social graphics, moodboards and visual experiments.", "rating": 4.7, "price": "Freemium", "tags": ["Design", "Canvas", "Creative"]},
    {"id": "soundscape", "name": "Soundscape", "developer": "Sonic Works", "category": "Music", "description": "Ambient mixes, playlists and adaptive listening sessions.", "rating": 4.8, "price": "Freemium", "tags": ["Audio", "Ambient", "Music"]},
    {"id": "pocket-budget", "name": "Pocket Budget", "developer": "Goodledger", "category": "Finance", "description": "Daily budgets and practical spending insights.", "rating": 4.6, "price": "Free", "tags": ["Budget", "Money", "Insights"]},
    {"id": "trail-maps", "name": "Trail Maps", "developer": "Open Path", "category": "Travel", "description": "Plan outdoor trips with saved routes, trip notes and maps.", "rating": 4.9, "price": "Free", "tags": ["Maps", "Outdoors", "Travel"]},
    {"id": "learnloop", "name": "Learnloop", "developer": "Brightside Learning", "category": "Education", "description": "Short lessons, focused learning and visible progress.", "rating": 4.7, "price": "Freemium", "tags": ["Learning", "Courses", "Skills"]},
    {"id": "code-buddy", "name": "Code Buddy", "developer": "Stackwise", "category": "Developer tools", "description": "Code snippets, API examples and technical notes for developers.", "rating": 4.8, "price": "Free", "tags": ["Code", "Developer", "Tools"]},
    {"id": "flowboard", "name": "Flowboard", "developer": "Common Thread", "category": "Productivity", "description": "Tasks, team rituals and project timelines in a visual workspace.", "rating": 4.7, "price": "Freemium", "tags": ["Projects", "Teams", "Planning"]},
    {"id": "studio-light", "name": "Studio Light", "developer": "Frame Foundry", "category": "Design", "description": "Photo editing, color correction and reusable creative presets.", "rating": 4.6, "price": "Paid", "tags": ["Photo", "Editing", "Creative"]},
    {"id": "syntax-lab", "name": "Syntax Lab", "developer": "Stackwise", "category": "Developer tools", "description": "Interactive programming concepts, examples and coding challenges.", "rating": 4.9, "price": "Freemium", "tags": ["Coding", "Practice", "Learning"]},
    {"id": "tripwise", "name": "Tripwise", "developer": "Open Path", "category": "Travel", "description": "Itineraries, reservations and shared travel plans.", "rating": 4.5, "price": "Free", "tags": ["Trips", "Itinerary", "Planning"]},
    {"id": "orbit-quest", "name": "Orbit Quest", "developer": "Nova Arcade", "category": "Games", "description": "Colorful worlds, clever puzzles and short space adventures.", "rating": 4.8, "price": "Free", "platform": "Android · iOS", "tags": ["Adventure", "Puzzle", "Offline"]},
    {"id": "pixel-rivals", "name": "Pixel Rivals", "developer": "Playforge Studio", "category": "Games", "description": "Competitive arcade rounds, characters and casual multiplayer matches.", "rating": 4.7, "price": "Freemium", "platform": "Android · iOS", "tags": ["Arcade", "Multiplayer", "Casual"]},
    {"id": "chess-garden", "name": "Chess Garden", "developer": "Quiet Knight", "category": "Games", "description": "Chess tactics, daily puzzles and guided strategy challenges.", "rating": 4.9, "price": "Free", "platform": "Web · Android · iOS", "tags": ["Strategy", "Puzzle", "Brain training"]},
]

# Small knowledge corpus used for project-grounded answers. Add your own markdown files
# to ai-service/knowledge; they are indexed at startup without requiring a vector DB.
KNOWLEDGE: list[dict[str, Any]] = [
    {"id": "appverse-overview", "title": "AppVerse platform overview", "text": "AppVerse AI is an application marketplace connecting end users and software developers. Users discover, install, rate and review apps. Developers publish apps, manage versions, read reviews and view downloads, revenue estimates and forecasts. Admins moderate applications, users and reviews."},
    {"id": "appverse-roles", "title": "AppVerse roles and permissions", "text": "AppVerse has USER, DEVELOPER and ADMIN roles. Users browse, save, download, rate and review published applications. Developers publish applications, submit versions for review and access analytics for their own apps. Admins approve or reject listings and versions, moderate reviews and manage user roles."},
    {"id": "appverse-security", "title": "AppVerse security model", "text": "The web client uses Firebase Authentication for Google and email/password sign-in. The Express API verifies Firebase ID tokens with Firebase Admin. MySQL-backed role-based access control protects developer and administrator endpoints. Never expose Firebase service-account credentials or Gemini API keys in browser code."},
    {"id": "appverse-stack", "title": "AppVerse technical architecture", "text": "AppVerse uses React and Vite for the frontend, Node.js and Express for REST APIs, MySQL for relational data, Python and FastAPI for AI services, Gemini for generative responses, and retrieval augmented generation for app and documentation context."},
    {"id": "appverse-release", "title": "AppVerse application release management", "text": "Developers submit a version name, monotonically increasing version code, release notes and a trusted HTTPS package URL. New releases enter admin review. Approved versions are shown in version history. Users who have installed an older version can see available updates. Android package signing identity must remain consistent across updates."},
]

# Load optional project-specific Markdown knowledge files at startup.
KNOWLEDGE_DIR = Path(__file__).resolve().parents[1] / "knowledge"
if KNOWLEDGE_DIR.exists():
    for document_path in sorted(KNOWLEDGE_DIR.glob("*.md")):
        try:
            document_text = document_path.read_text(encoding="utf-8")[:12000]
            if document_text.strip():
                KNOWLEDGE.append({"id": document_path.stem, "title": document_path.stem.replace("-", " ").title(), "text": document_text})
        except OSError as error:
            print(f"[AppVerse RAG] Could not load {document_path.name}: {error}")

class ChatMessage(BaseModel):
    role: str = Field(pattern="^(user|assistant|model)$")
    content: str = Field(min_length=1, max_length=6000)

class ChatRequest(BaseModel):
    message: str = Field(min_length=1, max_length=6000)
    history: list[ChatMessage] = Field(default_factory=list, max_length=20)
    apps: list[dict[str, Any]] = Field(default_factory=list, max_length=100)
    documents: list[dict[str, Any]] = Field(default_factory=list, max_length=100)

class ListingRequest(BaseModel):
    name: str = Field(min_length=1, max_length=120)
    developer: str = Field(default="Independent developer", max_length=120)
    category: str = Field(default="Productivity", max_length=80)
    idea: str = Field(min_length=8, max_length=1000)

class ReviewRequest(BaseModel):
    rating: int = Field(ge=1, le=5)
    comment: str = Field(min_length=5, max_length=3000)

class ForecastRequest(BaseModel):
    app: dict[str, Any]
    history: list[dict[str, Any]] = Field(default_factory=list, max_length=24)
    forecast: list[dict[str, Any]] = Field(default_factory=list, max_length=12)


def tokenize(value: str) -> set[str]:
    ignored = {"the", "and", "for", "with", "that", "this", "from", "you", "your", "are", "can", "app", "apps", "want", "need", "find", "recommend", "please", "what", "which", "how", "best", "some", "good", "show", "me", "use", "using", "like"}
    tokens: set[str] = set()
    for raw_term in re.findall(r"[a-z0-9+#]+", str(value).lower()):
        term = raw_term
        # Lightweight plural normalization keeps "game" and "games", or
        # "tool" and "tools", aligned during catalog and knowledge retrieval.
        if len(term) > 4 and term.endswith("ies"):
            term = term[:-3] + "y"
        elif len(term) > 4 and term.endswith("s") and not term.endswith(("ss", "us", "is")):
            term = term[:-1]
        if len(term) > 2 and term not in ignored:
            tokens.add(term)
    return tokens


def infer_agent(message: str) -> dict[str, Any]:
    text = message.lower()

    code_request_phrases = (
        "write code", "generate code", "generate the code",
        "source code", "working source", "create code",
        "write a program", "build a program", "create a program",
        "coding application", "python calculator",
        "create a python", "build me a python",
        "implement", "debug this", "fix this code",
        "write a game", "build a game",
    )

    if any(phrase in text for phrase in code_request_phrases):
        return {"agent": "general_assistant", "tools": ["conversation", "reasoning", "code_generation"]}

    if any(word in text for word in ("review sentiment", "sentiment", "spam review", "moderate review")):
        return {"agent": "review_intelligence", "tools": ["sentiment_analysis", "moderation_guidance"]}
    if any(word in text for word in ("forecast", "predict", "six month", "6 month", "downloads trend", "revenue trend")):
        return {"agent": "developer_insights", "tools": ["historical_metrics", "trend_projection"]}
    if any(word in text for word in ("compare", "versus", " vs ", "difference")):
        return {"agent": "app_comparison", "tools": ["catalog_retrieval", "feature_comparison"]}
    if any(word in text for word in (
        "recommend", "suggest", "find an app", "find an application",
        "looking for", "best app", "app for", "game", "games",
        "marketplace", "productivity app", "design app"
    )):
        return {"agent": "app_discovery", "tools": ["catalog_retrieval", "relevance_ranking"]}
    if any(word in text for word in ("publish", "release", "version", "developer dashboard", "my apps")):
        return {"agent": "developer_copilot", "tools": ["platform_knowledge_retrieval", "workflow_guidance"]}
    return {"agent": "general_assistant", "tools": ["conversation", "reasoning"]}


def retrieve_documents(question: str, apps: list[dict[str, Any]] | None = None, documents: list[dict[str, Any]] | None = None, limit: int = 5) -> list[dict[str, Any]]:
    query = tokenize(question)
    sources: list[dict[str, Any]] = []
    for item in (apps or CATALOG):
        tags = item.get("tags", [])
        tag_text = " ".join(tags if isinstance(tags, list) else [str(tags)])
        fields = [
            item.get("name", ""), item.get("developer", ""), item.get("category", ""),
            item.get("description", ""), item.get("price", item.get("price_type", "")),
            item.get("platform", item.get("platforms", "")), tag_text,
        ]
        sources.append({"id": str(item.get("id", item.get("name", "app"))), "title": str(item.get("name", "Application")), "kind": "application", "text": " ".join(fields), "payload": item})
    # Normalize built-in knowledge documents to the same retrieval shape as app
    # and admin-ingested documents. Without this, app-discovery fallback code can
    # encounter a raw knowledge item without `kind` or `payload` and raise KeyError.
    for index, item in enumerate(KNOWLEDGE):
        sources.append({
            "id": str(item.get("id", f"knowledge-{index}")),
            "title": str(item.get("title", "AppVerse knowledge")),
            "kind": "document",
            "text": str(item.get("text", "")),
            "payload": item,
        })
    for index, item in enumerate(documents or []):
        text = str(item.get("text") or item.get("chunk_text") or "")[:6000]
        if text:
            sources.append({"id": str(item.get("id", f"external-{index}")), "title": str(item.get("title", "Knowledge document")), "kind": "document", "text": text, "payload": item})
    scored: list[tuple[float, dict[str, Any]]] = []
    for source in sources:
        doc_tokens = tokenize(source["title"] + " " + source["text"])
        overlap = len(query & doc_tokens)
        title_bonus = 2.5 if any(token in source["title"].lower() for token in query) else 0
        if overlap or title_bonus:
            scored.append((overlap + title_bonus, source))
    scored.sort(key=lambda pair: pair[0], reverse=True)
    return [source for _, source in scored[:limit]]


def cosine(a: list[float], b: list[float]) -> float:
    if not a or not b or len(a) != len(b):
        return 0.0
    dot = sum(x * y for x, y in zip(a, b))
    norm_a = math.sqrt(sum(x * x for x in a))
    norm_b = math.sqrt(sum(y * y for y in b))
    return dot / (norm_a * norm_b) if norm_a and norm_b else 0.0


def _post_gemini_json(endpoint: str, body: dict[str, Any], timeout: int = 45) -> dict[str, Any]:
    if not GEMINI_API_KEY:
        raise RuntimeError("GEMINI_API_KEY is not configured.")
    url = f"https://generativelanguage.googleapis.com/v1beta/{endpoint.lstrip('/')}"
    request = urllib.request.Request(
        url, data=json.dumps(body).encode("utf-8"),
        headers={"Content-Type": "application/json", "x-goog-api-key": GEMINI_API_KEY}, method="POST"
    )
    try:
        with urllib.request.urlopen(request, timeout=timeout) as response:
            return json.loads(response.read().decode("utf-8"))
    except urllib.error.HTTPError as exc:
        detail = exc.read().decode("utf-8", errors="replace")[:1200]
        raise RuntimeError(f"Gemini API returned HTTP {exc.code}: {detail}") from exc


def _embedding_key(text: str) -> str:
    return hashlib.sha256(text.encode("utf-8")).hexdigest()


def _embed_one(text: str, task_type: str) -> list[float]:
    body = {
        "model": f"models/{EMBEDDING_MODEL}",
        "content": {"parts": [{"text": text[:6000]}]},
        "taskType": task_type,
    }
    response = _post_gemini_json(f"models/{EMBEDDING_MODEL}:embedContent", body, 35)
    values = response.get("embedding", {}).get("values", [])
    if not values:
        raise RuntimeError("Gemini returned an empty embedding vector.")
    return [float(value) for value in values]


async def retrieve_documents_semantic(question: str, apps: list[dict[str, Any]] | None = None, documents: list[dict[str, Any]] | None = None, limit: int = 5) -> list[dict[str, Any]]:
    """Embedding-backed RAG retrieval with cached document vectors and keyword fallback."""
    keyword_results = retrieve_documents(question, apps, documents, limit=max(limit, 8))
    if not USE_VECTOR_RAG or not GEMINI_API_KEY:
        return keyword_results[:limit]
    candidates = retrieve_documents(question, apps, documents, limit=100)
    if not candidates:
        return []
    try:
        query_vector = await asyncio.to_thread(_embed_one, f"task: search result | query: {question}", "RETRIEVAL_QUERY")
        indexed: list[tuple[dict[str, Any], list[float]]] = []
        semaphore = asyncio.Semaphore(4)

        async def get_doc_vector(item: dict[str, Any]) -> tuple[dict[str, Any], list[float]]:
            text = f"title: {item['title']} | text: {item['text'][:5000]}"
            key = _embedding_key(text)
            cached = _EMBEDDING_CACHE.get(key)
            if cached is None:
                async with semaphore:
                    cached = await asyncio.to_thread(_embed_one, text, "RETRIEVAL_DOCUMENT")
                if len(_EMBEDDING_CACHE) >= 500:
                    _EMBEDDING_CACHE.clear()
                _EMBEDDING_CACHE[key] = cached
            return item, cached

        indexed = await asyncio.gather(*(get_doc_vector(item) for item in candidates))
        ranked = sorted(indexed, key=lambda pair: cosine(query_vector, pair[1]), reverse=True)
        semantic = [item for item, vector in ranked if cosine(query_vector, vector) > 0.12]
        return semantic[:limit] if semantic else keyword_results[:limit]
    except Exception as exc:
        print(f"[AppVerse RAG] Embedding retrieval fallback: {exc}")
        return keyword_results[:limit]


def call_gemini_endpoint(endpoint: str, request_body: dict[str, Any], timeout: int = 45) -> dict[str, Any]:
    if not GEMINI_API_KEY:
        raise RuntimeError("GEMINI_API_KEY is not configured.")

    url = f"https://generativelanguage.googleapis.com/v1beta/{endpoint.lstrip('/')}"
    data = json.dumps(request_body).encode("utf-8")

    for attempt in range(3):
        request = urllib.request.Request(
            url,
            data=data,
            headers={
                "Content-Type": "application/json",
                "x-goog-api-key": GEMINI_API_KEY,
            },
            method="POST",
        )
        try:
            with urllib.request.urlopen(request, timeout=timeout) as response:
                return json.loads(response.read().decode("utf-8"))
        except urllib.error.HTTPError as exc:
            detail = exc.read().decode("utf-8", errors="replace")[:1200]
            if exc.code in (429, 500, 502, 503, 504) and attempt < 2:
                import time
                time.sleep(2 ** attempt)
                continue
            raise RuntimeError(f"Gemini API returned HTTP {exc.code}: {detail}") from exc
        except (urllib.error.URLError, TimeoutError):
            if attempt >= 2:
                raise
            import time
            time.sleep(2 ** attempt)

    raise RuntimeError("Gemini API request failed after retries.")



def extract_text(response: dict[str, Any]) -> str:
    parts = response.get("candidates", [{}])[0].get("content", {}).get("parts", [])
    return "\n".join(str(part.get("text", "")) for part in parts if part.get("text")).strip()


def gemini_generate(system: str, contents: list[dict[str, Any]], temperature: float = 0.5, max_tokens: int = 1500) -> str | None:
    if not GEMINI_API_KEY:
        return None
    body = {
        "systemInstruction": {"parts": [{"text": system}]},
        "contents": contents,
        "generationConfig": {"temperature": temperature, "maxOutputTokens": max_tokens},
    }
    response = call_gemini_endpoint(f"models/{GEMINI_MODEL}:generateContent", body)
    return extract_text(response) or None


def fallback_general_reply(message: str, agent: str, docs: list[dict[str, Any]]) -> str:
    if agent == "app_discovery":
        app_docs = [d for d in docs if d.get("kind") == "application" and isinstance(d.get("payload"), dict)]
        if not app_docs:
            return "I couldn't find a close match in the current AppVerse catalog. Try another category or describe the features you need."
        lines = []
        for idx, item in enumerate(app_docs[:4], 1):
            app = item["payload"]
            lines.append(f"{idx}. {app.get('name')} — {app.get('category')} · {app.get('price')} · {app.get('rating', 0)}/5\n{app.get('description', '')}")
        return "Here are relevant applications from the AppVerse catalog:\n\n" + "\n\n".join(lines) + "\n\nThese are catalog listings, not independent endorsements. Review each listing before downloading."
    if agent == "general_assistant":
        return "The Gemini assistant is not configured on the server yet. Add GEMINI_API_KEY to ai-service/.env and restart the Python service to enable general AI conversations. I can still help search the current AppVerse application catalog."
    if docs:
        return "I found related AppVerse information, but Gemini is not configured to synthesize it yet.\n\n" + "\n\n".join(str(d.get("text", ""))[:500] for d in docs[:3])
    return "Gemini is not configured. Add GEMINI_API_KEY on the server to enable this AI workflow."


def local_sentiment(rating: int, comment: str) -> dict[str, Any]:
    text = comment.lower()
    positive_words = {"great", "excellent", "love", "helpful", "useful", "easy", "fast", "beautiful", "amazing", "good", "perfect", "smooth"}
    negative_words = {"bad", "terrible", "hate", "broken", "slow", "crash", "crashes", "bug", "bugs", "useless", "poor", "worst", "spam"}
    pos = sum(1 for word in positive_words if word in text)
    neg = sum(1 for word in negative_words if word in text)
    if rating >= 4 and pos >= neg:
        sentiment, score = "positive", 0.75
    elif rating <= 2 or neg > pos:
        sentiment, score = "negative", 0.75
    else:
        sentiment, score = "neutral", 0.5
    flagged_terms = ("buy followers", "click my link", "crypto giveaway", "free money", "www.", "http://", "https://")
    flagged = any(term in text for term in flagged_terms) or len(set(text.split())) / max(1, len(text.split())) < 0.25
    return {"sentiment": sentiment, "score": score, "flagged": flagged, "reason": "Possible spam or promotional content." if flagged else ""}


@app.get("/health")
def health() -> dict[str, Any]:
    return {
        "status": "ok", "service": "appverse-ai-intelligence", "version": APP_VERSION,
        "provider": "gemini" if GEMINI_API_KEY else "local-fallback",
        "model": GEMINI_MODEL if GEMINI_API_KEY else None,
        "rag": "gemini-vector-retrieval" if USE_VECTOR_RAG and GEMINI_API_KEY else "keyword-retrieval",
        "agents": ["general_assistant", "app_discovery", "app_comparison", "developer_copilot", "review_intelligence", "developer_insights"],
    }


@app.post("/chat")
async def chat(request: ChatRequest) -> dict[str, Any]:
    agent_plan = infer_agent(request.message)
    docs = await retrieve_documents_semantic(request.message, request.apps or CATALOG, request.documents, limit=5)
    # RAG context is included for app and AppVerse workflow questions. General questions
    # remain open-domain and are not incorrectly constrained to the marketplace catalog.
    context = "\n\n".join(f"SOURCE: {doc['title']}\n{doc['text'][:1800]}" for doc in docs)
    app_related = agent_plan["agent"] != "general_assistant"
    system = (
        "You are AppVerse AI, a helpful general-purpose assistant embedded inside an application marketplace. "
        "Answer general questions clearly, explain programming concepts, help with reasoning and writing, and maintain a conversational tone. "
        "When users ask about AppVerse listings or platform workflows, use the retrieved context and never invent app features, prices, downloads, ratings or permissions. "
        "If context is insufficient, say what is unknown. Provide code in readable fenced blocks when useful. "
        f"The routed specialist is {agent_plan['agent']} with tools {agent_plan['tools']}.\n\n"
        + ("RETRIEVED APPVERSE CONTEXT:\n" + context if app_related and context else "No marketplace context is required for this general conversation.")
    )
    contents: list[dict[str, Any]] = []
    for message in request.history[-12:]:
        role = "model" if message.role in ("assistant", "model") else "user"
        contents.append({"role": role, "parts": [{"text": message.content}]})
    contents.append({"role": "user", "parts": [{"text": request.message}]})
    if GEMINI_API_KEY:
        try:
            answer = await asyncio.to_thread(gemini_generate, system, contents, 0.55, 1800)
            if answer:
                return {"reply": answer, "sources": [d["title"] for d in docs], "mode": "gemini-agent-rag" if app_related else "gemini-general", "agent_plan": agent_plan, "model": GEMINI_MODEL}
        except Exception as exc:
            print(f"[AppVerse Gemini] Chat fallback: {exc}")
            fallback = fallback_general_reply(request.message, agent_plan["agent"], docs)
            return {"reply": fallback + f"\n\nGemini service issue: {str(exc)[:240]}", "sources": [d["title"] for d in docs], "mode": "local-fallback", "agent_plan": agent_plan, "error": "GEMINI_REQUEST_FAILED"}
    return {"reply": fallback_general_reply(request.message, agent_plan["agent"], docs), "sources": [d["title"] for d in docs], "mode": "local-fallback", "agent_plan": agent_plan, "model": None}


@app.post("/recommend")
def recommend(request: ChatRequest) -> dict[str, Any]:
    docs = retrieve_documents(request.message, request.apps or CATALOG, request.documents, limit=5)
    return {"recommendations": [d["payload"] for d in docs if d["kind"] == "application"], "sources": [d["title"] for d in docs], "strategy": "RAG-retrieval-and-relevance-ranking"}


@app.post("/listing")
async def listing(request: ListingRequest) -> dict[str, Any]:
    fallback = {
        "category": request.category if request.category in {"Productivity", "Games", "Design", "Music", "Finance", "Travel", "Education", "Developer tools", "Health & Fitness", "Utilities", "Social"} else "Productivity",
        "tagline": f"A simpler way to {request.idea.strip().rstrip('.!?')[:70]}",
        "description": f"{request.name}: {request.idea.strip().rstrip('.!?')}. Built by {request.developer} to make this workflow clearer and easier to manage."[:500],
        "highlights": ["A focused experience for the target workflow", "Simple and approachable user experience", "Designed around practical user needs"],
        "tags": [request.category, "AppVerse", "New release"], "mode": "local-listing-copilot",
    }
    if not GEMINI_API_KEY:
        return fallback
    system = "You are a professional app-store listing editor. Return valid JSON only with keys category, tagline, description, highlights (three short strings), tags (three strings). Do not invent capabilities not stated by the developer."
    prompt = f"App name: {request.name}\nDeveloper: {request.developer}\nCategory: {request.category}\nProduct idea: {request.idea}"
    try:
        text = await asyncio.to_thread(gemini_generate, system, [{"role": "user", "parts": [{"text": prompt}]}], 0.25, 700)
        data = json.loads(text or "{}")
        for key, value in fallback.items():
            if key not in data:
                data[key] = value
        data["description"] = str(data["description"])[:500]
        data["highlights"] = [str(item)[:140] for item in data.get("highlights", [])[:3]] or fallback["highlights"]
        data["tags"] = [str(item)[:40] for item in data.get("tags", [])[:5]] or fallback["tags"]
        data["mode"] = "gemini-listing-copilot"
        return data
    except Exception as exc:
        print(f"[AppVerse Gemini] Listing fallback: {exc}")
        return fallback


@app.post("/review-analysis")
async def review_analysis(request: ReviewRequest) -> dict[str, Any]:
    fallback = local_sentiment(request.rating, request.comment)
    if not GEMINI_API_KEY:
        return {**fallback, "mode": "local-sentiment-baseline"}
    system = "Classify an app review. Return JSON only: sentiment (positive|neutral|negative), score (0 to 1), flagged (boolean), reason (short). Flag spam, scams, threats, slurs, irrelevant advertising or personally identifying information. Do not flag normal negative product feedback."
    prompt = f"Rating: {request.rating}/5\nReview: {request.comment}"
    try:
        text = await asyncio.to_thread(gemini_generate, system, [{"role": "user", "parts": [{"text": prompt}]}], 0.0, 250)
        result = json.loads(text or "{}")
        sentiment = result.get("sentiment") if result.get("sentiment") in ("positive", "neutral", "negative") else fallback["sentiment"]
        score = max(0.0, min(1.0, float(result.get("score", fallback["score"]))))
        return {"sentiment": sentiment, "score": score, "flagged": bool(result.get("flagged", fallback["flagged"])), "reason": str(result.get("reason", fallback["reason"]))[:500], "mode": "gemini-review-analysis"}
    except Exception as exc:
        print(f"[AppVerse Gemini] Sentiment fallback: {exc}")
        return {**fallback, "mode": "local-sentiment-baseline"}


@app.post("/forecast")
async def forecast(request: ForecastRequest) -> dict[str, Any]:
    app_name = str(request.app.get("name", "Application"))
    history = request.history[-6:]
    forecast_data = request.forecast[:6]
    if not GEMINI_API_KEY:
        return {"insight": f"The forecast for {app_name} is a statistical linear-trend baseline calculated from {len(history)} recorded monthly data points. Treat it as directional guidance, not a guaranteed download estimate.", "mode": "statistical-forecast-explanation"}
    system = "You are a developer analytics advisor. Explain a six-month download forecast conservatively. Distinguish observed history from projected values. Do not claim certainty or invent marketing causes. Return 3 concise recommendations and one caveat."
    prompt = json.dumps({"app": request.app, "historical_monthly_downloads": history, "forecast": forecast_data}, ensure_ascii=False)
    try:
        insight = await asyncio.to_thread(gemini_generate, system, [{"role": "user", "parts": [{"text": prompt}]}], 0.3, 500)
        return {"insight": insight or f"Use the six-month trend as directional guidance for {app_name}.", "mode": "gemini-forecast-advisor"}
    except Exception as exc:
        return {"insight": f"The model could not generate commentary ({str(exc)[:180]}). The numeric forecast remains a statistical trend baseline, not a guarantee.", "mode": "statistical-forecast-explanation"}


@app.post("/embed")
async def embed_text(request: ChatRequest) -> dict[str, Any]:
    """Optional embedding endpoint for an external vector store or offline indexing job."""
    if not GEMINI_API_KEY:
        return {"available": False, "error": "GEMINI_API_KEY is not configured."}
    body = {"model": f"models/{EMBEDDING_MODEL}", "content": {"parts": [{"text": request.message}]}, "taskType": "RETRIEVAL_QUERY"}
    try:
        data = await asyncio.to_thread(_post_gemini_json, f"models/{EMBEDDING_MODEL}:embedContent", body, 30)
        return {"available": True, "embedding": data.get("embedding", {}).get("values", []), "model": EMBEDDING_MODEL}
    except Exception as exc:
        return {"available": False, "error": str(exc)[:300]}
