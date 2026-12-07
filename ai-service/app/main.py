"""AppVerse AI: lightweight retrieval + optional LLM service.

Without API credentials the service still answers by retrieving matching catalog
records. With OPENAI_API_KEY it generates grounded responses from retrieved context.
"""
from __future__ import annotations

import math
import os
import re
from pathlib import Path
from typing import Any

from dotenv import load_dotenv

load_dotenv(Path(__file__).resolve().parents[1] / ".env")

from fastapi import FastAPI, HTTPException
from fastapi.middleware.cors import CORSMiddleware
from pydantic import BaseModel, Field

app = FastAPI(title="AppVerse AI Service", version="3.0.0")
app.add_middleware(
    CORSMiddleware,
    allow_origins=[value.strip() for value in os.getenv("CLIENT_ORIGIN", "http://localhost:5173").split(",")],
    allow_credentials=True,
    allow_methods=["GET", "POST"],
    allow_headers=["*"],
)

_EMBEDDING_INDEX: dict[str, list[float]] = {}
_RETRIEVAL_MODE = "keyword-rag"

CATALOG: list[dict[str, Any]] = [
    {"id": "orbit-notes", "name": "Orbit Notes", "developer": "Northstar Labs", "category": "Productivity", "description": "A beautifully structured workspace for notes, ideas, meeting takeaways and everything you want to remember.", "rating": 4.9, "price": "Free", "tags": ["Notes", "Workspace", "Sync"]},
    {"id": "focus-flow", "name": "FocusFlow", "developer": "Daylight Studio", "category": "Productivity", "description": "Build a better rhythm with focus sessions, thoughtful planning and clear progress insights.", "rating": 4.8, "price": "Free", "tags": ["Focus", "Planner", "Habits"]},
    {"id": "pixelcraft", "name": "Pixelcraft", "developer": "Mono Creative", "category": "Design", "description": "A flexible creative canvas for social graphics, moodboards and visual experiments.", "rating": 4.7, "price": "Freemium", "tags": ["Design", "Canvas", "Creative"]},
    {"id": "soundscape", "name": "Soundscape", "developer": "Sonic Works", "category": "Music", "description": "Find a better rhythm with ambient mixes, playlists and adaptive listening sessions.", "rating": 4.8, "price": "Freemium", "tags": ["Audio", "Ambient", "Music"]},
    {"id": "pocket-budget", "name": "Pocket Budget", "developer": "Goodledger", "category": "Finance", "description": "Understand your spending with a clear daily budget and practical money insights.", "rating": 4.6, "price": "Free", "tags": ["Budget", "Money", "Insights"]},
    {"id": "trail-maps", "name": "Trail Maps", "developer": "Open Path", "category": "Travel", "description": "Plan your next outdoor escape with saved routes, trip notes and useful maps.", "rating": 4.9, "price": "Free", "tags": ["Maps", "Outdoors", "Travel"]},
    {"id": "learnloop", "name": "Learnloop", "developer": "Brightside Learning", "category": "Education", "description": "Turn short pockets of time into real learning with focused lessons and visible progress.", "rating": 4.7, "price": "Freemium", "tags": ["Learning", "Courses", "Skills"]},
    {"id": "code-buddy", "name": "Code Buddy", "developer": "Stackwise", "category": "Developer tools", "description": "Keep code snippets, API examples and technical notes close to your development workflow.", "rating": 4.8, "price": "Free", "tags": ["Code", "Developer", "Tools"]},
    {"id": "flowboard", "name": "Flowboard", "developer": "Common Thread", "category": "Productivity", "description": "Bring tasks, team rituals and project timelines into one simple visual workspace.", "rating": 4.7, "price": "Freemium", "tags": ["Projects", "Teams", "Planning"]},
    {"id": "studio-light", "name": "Studio Light", "developer": "Frame Foundry", "category": "Design", "description": "A clean photo toolkit for fast edits, color correction and reusable creative presets.", "rating": 4.6, "price": "Paid", "tags": ["Photo", "Editing", "Creative"]},
    {"id": "syntax-lab", "name": "Syntax Lab", "developer": "Stackwise", "category": "Developer tools", "description": "Practice programming concepts with interactive examples and small coding challenges.", "rating": 4.9, "price": "Freemium", "tags": ["Coding", "Practice", "Learning"]},
    {"id": "tripwise", "name": "Tripwise", "developer": "Open Path", "category": "Travel", "description": "Organize itineraries, reservations and shared travel plans in one easy-to-use place.", "rating": 4.5, "price": "Free", "tags": ["Trips", "Itinerary", "Planning"]},
    {"id": "orbit-quest", "name": "Orbit Quest", "developer": "Nova Arcade", "category": "Games", "description": "Explore colorful worlds, solve clever puzzles and complete short space adventures at your own pace.", "rating": 4.8, "price": "Free", "tags": ["Adventure", "Puzzle", "Offline"]},
    {"id": "pixel-rivals", "name": "Pixel Rivals", "developer": "Playforge Studio", "category": "Games", "description": "Play quick competitive arcade rounds, unlock characters and challenge friends in casual matches.", "rating": 4.7, "price": "Freemium", "tags": ["Arcade", "Multiplayer", "Casual"]},
    {"id": "chess-garden", "name": "Chess Garden", "developer": "Quiet Knight", "category": "Games", "description": "Practice chess tactics, solve daily puzzles and improve your strategy with guided challenges.", "rating": 4.9, "price": "Free", "tags": ["Strategy", "Puzzle", "Brain training"]},
]

class ChatRequest(BaseModel):
    message: str = Field(min_length=1, max_length=1000)

class ListingRequest(BaseModel):
    name: str = Field(min_length=1, max_length=60)
    developer: str = Field(default="Independent developer", max_length=60)
    category: str = "Productivity"
    idea: str = Field(min_length=8, max_length=500)

class CompareRequest(BaseModel):
    first_app: str
    second_app: str


def tokenize(value: str) -> set[str]:
    ignored = {"the", "and", "for", "with", "that", "this", "from", "you", "your", "are", "can", "app", "apps", "want", "need", "find", "recommend", "please", "what", "which", "how", "best", "some", "good", "give", "show", "free"}
    return {word for word in re.findall(r"[a-z0-9+#]+", value.lower()) if len(word) > 2 and word not in ignored}


def infer_category(text: str, default: str = "Productivity") -> str:
    value = text.lower()
    rules = [
        ("Games", ["game", "games", "gaming", "play", "puzzle", "arcade", "multiplayer", "strategy"]),
        ("Design", ["design", "photo", "image", "graphic", "visual", "logo", "draw", "edit"]),
        ("Music", ["music", "audio", "song", "sound", "podcast"]),
        ("Finance", ["finance", "budget", "money", "expense", "invoice"]),
        ("Travel", ["travel", "trip", "map", "route", "journey"]),
        ("Education", ["learn", "study", "course", "student", "education", "python"]),
        ("Developer tools", ["developer", "code", "coding", "api", "debug", "program", "git"]),
    ]
    for category, words in rules:
        if any(word in value for word in words):
            return category
    return default


def catalog_document_text(item: dict[str, Any]) -> str:
    return "\n".join([
        f"Application: {item['name']}", f"Developer: {item['developer']}",
        f"Category: {item['category']}", f"Pricing: {item['price']}",
        f"Description: {item['description']}", f"Tags: {', '.join(item['tags'])}",
    ])


def cosine_similarity(first: list[float], second: list[float]) -> float:
    dot = sum(a * b for a, b in zip(first, second))
    first_norm = math.sqrt(sum(value * value for value in first))
    second_norm = math.sqrt(sum(value * value for value in second))
    return dot / (first_norm * second_norm) if first_norm and second_norm else 0.0


def retrieve_documents(question: str, limit: int = 3) -> list[dict[str, Any]]:
    global _RETRIEVAL_MODE
    client = get_openai_client()
    use_embeddings = os.getenv("USE_OPENAI_EMBEDDINGS", "false").lower() == "true"
    embedding_model = os.getenv("OPENAI_EMBEDDING_MODEL", "text-embedding-3-small")
    if use_embeddings and client and _EMBEDDING_INDEX:
        try:
            query_embedding = client.embeddings.create(model=embedding_model, input=question).data[0].embedding
            ranked = sorted(
                ((cosine_similarity(query_embedding, vector), item) for item in CATALOG if (vector := _EMBEDDING_INDEX.get(item["id"]))),
                key=lambda pair: (pair[0], pair[1]["rating"]), reverse=True,
            )
            if ranked:
                _RETRIEVAL_MODE = "openai-vector-embeddings"
                return [item for _, item in ranked[:limit]]
        except Exception as exc:
            print(f"[AppVerse AI] Embedding retrieval fallback: {exc}")

    query_tokens = tokenize(question)
    desired_category = infer_category(question, "")
    scored: list[tuple[float, dict[str, Any]]] = []
    for item in CATALOG:
        doc_tokens = tokenize(catalog_document_text(item))
        overlap = len(query_tokens.intersection(doc_tokens))
        name_bonus = 3 if item["name"].lower() in question.lower() else 0
        category_bonus = 5 if desired_category and item["category"] == desired_category else 0
        free_bonus = 2 if "free" in question.lower() and item["price"] == "Free" else 0
        score = overlap + name_bonus + category_bonus + free_bonus
        if score > 0:
            scored.append((score, item))
    if not scored:
        scored = [(0, item) for item in CATALOG]
    scored.sort(key=lambda pair: (pair[0], pair[1]["rating"]), reverse=True)
    _RETRIEVAL_MODE = "keyword-rag"
    return [item for _, item in scored[:limit]]


def agent_plan(question: str) -> dict[str, Any]:
    text = question.lower()
    if any(word in text for word in ("compare", "versus", " vs ", "difference")):
        return {"intent": "compare_catalog_options", "tools": ["catalog_retrieval", "comparison_summary"]}
    if any(word in text for word in ("recommend", "suggest", "find", "looking for", "need an app", "best app")):
        return {"intent": "recommend_catalog_options", "tools": ["catalog_retrieval", "relevance_ranking"]}
    return {"intent": "answer_catalog_question", "tools": ["catalog_retrieval", "grounded_response"]}


def local_answer(question: str, docs: list[dict[str, Any]]) -> str:
    if not docs:
        return "I could not find a close match in the current catalog. Try describing the task, app category or feature you need."
    lines = [f"{index}. {doc['name']} — {doc['category']} · {doc['price']} · {doc['rating']:.1f}/5\n{doc['description']}" for index, doc in enumerate(docs, start=1)]
    intent = agent_plan(question)["intent"]
    intro = "Here are relevant catalog entries to compare:" if intent == "compare_catalog_options" else "I searched the AppVerse catalog and found these useful options:"
    return f"{intro}\n\n" + "\n\n".join(lines) + "\n\nThese are sample listings, not independent endorsements. Open each listing to review details before installing."


def get_openai_client():
    if not os.getenv("OPENAI_API_KEY"):
        return None
    try:
        from openai import OpenAI
        return OpenAI(api_key=os.getenv("OPENAI_API_KEY"))
    except Exception:
        return None


def generate_with_llm(system_prompt: str, user_prompt: str, json_mode: bool = False) -> str | None:
    client = get_openai_client()
    if client is None:
        return None
    try:
        kwargs: dict[str, Any] = {
            "model": os.getenv("OPENAI_MODEL", "gpt-4o-mini"),
            "temperature": 0.3,
            "messages": [
                {"role": "system", "content": system_prompt},
                {"role": "user", "content": user_prompt},
            ],
        }
        if json_mode:
            kwargs["response_format"] = {"type": "json_object"}
        completion = client.chat.completions.create(**kwargs)
        return completion.choices[0].message.content
    except Exception as exc:
        print(f"[AppVerse AI] LLM fallback: {exc}")
        return None


@app.on_event("startup")
def index_catalog_embeddings() -> None:
    """Optionally embed the catalog once at startup; keyword retrieval remains the default."""
    if os.getenv("USE_OPENAI_EMBEDDINGS", "false").lower() != "true":
        return
    client = get_openai_client()
    if client is None:
        print("[AppVerse AI] Embeddings requested but no OPENAI_API_KEY is configured; using keyword retrieval.")
        return
    try:
        model = os.getenv("OPENAI_EMBEDDING_MODEL", "text-embedding-3-small")
        texts = [catalog_document_text(item) for item in CATALOG]
        response = client.embeddings.create(model=model, input=texts)
        for item, vector in zip(CATALOG, response.data):
            _EMBEDDING_INDEX[item["id"]] = vector.embedding
        print(f"[AppVerse AI] Indexed {len(_EMBEDDING_INDEX)} catalog records with {model}.")
    except Exception as exc:
        print(f"[AppVerse AI] Embedding index unavailable; using keyword retrieval: {exc}")


@app.get("/health")
def health() -> dict[str, Any]:
    return {"status": "ok", "service": "appverse-ai", "llm_configured": bool(os.getenv("OPENAI_API_KEY")), "retrieval": "openai-vector-embeddings" if _EMBEDDING_INDEX else "keyword-rag"}


@app.post("/chat")
def chat(request: ChatRequest) -> dict[str, Any]:
    plan = agent_plan(request.message)
    docs = retrieve_documents(request.message, limit=4)
    context = "\n\n".join(
        f"Application: {doc['name']}\nCategory: {doc['category']}\nDeveloper: {doc['developer']}\nPricing: {doc['price']}\nRating: {doc['rating']}\nDescription: {doc['description']}\nTags: {', '.join(doc['tags'])}"
        for doc in docs
    )
    answer = generate_with_llm(
        "You are AppVerse AI, an application-discovery agent. Use only the retrieved catalog context. Do not invent features, pricing, platform support or endorsements. State clearly when the context does not answer the question. Keep the answer helpful and structured. Agent routing plan: " + str(plan) + "\n\nRETRIEVED CONTEXT:\n" + context,
        request.message,
    )
    mode = "agent-rag-llm" if answer else "agent-rag-local"
    return {
        "reply": answer or local_answer(request.message, docs),
        "sources": [doc["name"] for doc in docs],
        "mode": mode,
        "retrieval": _RETRIEVAL_MODE,
        "agent_plan": plan,
    }


@app.post("/recommend")
def recommend(request: ChatRequest) -> dict[str, Any]:
    return {"recommendations": retrieve_documents(request.message, limit=5), "strategy": "keyword-rag-and-relevance-ranking"}


@app.post("/compare")
def compare(request: CompareRequest) -> dict[str, Any]:
    by_name = {doc["name"].lower(): doc for doc in CATALOG}
    first = by_name.get(request.first_app.lower())
    second = by_name.get(request.second_app.lower())
    if not first or not second:
        raise HTTPException(status_code=404, detail="One or both applications are not in the demo catalog.")
    return {"comparison": {"first": first, "second": second, "rating_difference": round(first["rating"] - second["rating"], 2)}}


@app.post("/listing")
def listing(request: ListingRequest) -> dict[str, Any]:
    category = infer_category(f"{request.idea} {request.category}", request.category)
    allowed = {"Productivity", "Games", "Design", "Music", "Finance", "Travel", "Education", "Developer tools"}
    if category not in allowed:
        category = "Productivity"
    positioning = {
        "Games": ("Find your next favorite way to play.", ["Explore casual and strategy games", "Discover puzzle and adventure experiences", "Compare game styles and pricing"]),
        "Productivity": ("Make room for your best work.", ["Organize everyday workflows", "Plan tasks with more clarity", "Keep important work in one place"]),
        "Design": ("Turn your ideas into something memorable.", ["A focused creative workspace", "Tools for faster visual iteration", "A flexible creative workflow"]),
        "Music": ("Find a better rhythm for every day.", ["Discover and organize audio", "Build a listening routine", "Keep your favorites close"]),
        "Finance": ("Make every money decision clearer.", ["Understand everyday spending", "Keep budgets organized", "See useful financial summaries"]),
        "Travel": ("Make every journey easier to plan.", ["Organize trip details", "Keep useful travel information together", "Plan with a clearer itinerary"]),
        "Education": ("Make learning move with you.", ["Build consistent learning habits", "Organize lessons and resources", "Track learning progress"]),
        "Developer tools": ("Build with more focus and less friction.", ["Support developer workflows", "Keep technical references organized", "Make common tasks easier to manage"]),
    }
    tagline, highlights = positioning[category]
    fallback = {
        "category": category,
        "tagline": tagline,
        "description": f"{request.name}: {request.idea.strip().rstrip('.!?')}. Created by {request.developer} to make this workflow clearer and easier to manage."[:240],
        "highlights": highlights,
        "tags": [category, "AppVerse", "New release"],
        "mode": "local-copilot",
    }
    generated = generate_with_llm(
        "You are a store-listing copywriter. Return JSON only with category, tagline, description, highlights (three strings), tags (three strings). Do not invent unsupported product capabilities. Allowed categories: Productivity, Games, Design, Music, Finance, Travel, Education, Developer tools. Keep the description below 240 characters.",
        f"App name: {request.name}\nDeveloper: {request.developer}\nCategory: {category}\nProduct idea: {request.idea}",
        json_mode=True,
    )
    if generated:
        try:
            import json
            result = json.loads(generated)
            result["category"] = result.get("category") if result.get("category") in allowed else category
            result["tagline"] = str(result.get("tagline") or tagline)[:100]
            result["description"] = str(result.get("description") or fallback["description"])[:240]
            result["highlights"] = [str(item) for item in result.get("highlights", highlights)[:3]]
            result["tags"] = [str(item) for item in result.get("tags", fallback["tags"])[:3]]
            result["mode"] = "llm"
            return result
        except Exception:
            pass
    return fallback
