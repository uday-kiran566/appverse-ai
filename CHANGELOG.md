# Changelog

## 4.0.1 — Consolidated project and AI retrieval reliability

- Consolidated the marketplace, developer/admin workflows, MySQL migrations, Firebase identity/RBAC and Python AI service into one project archive.
- Fixed inconsistent document normalization in RAG retrieval that could crash app-discovery fallback requests.
- Added singular/plural matching for app search (for example, game/games and tool/tools).
- Added regression coverage for game discovery with mixed application and knowledge-document sources.
- Added local environment bootstrap and a cross-platform runner for Express, Vite and FastAPI.
- Updated setup documentation, role/ownership notes and deployment requirements.

# Changelog

## 4.0.0 — Reference capstone full-stack implementation

- Consolidated the reference AppVerse capstone workflows into a React + Node/Express + MySQL + Python/FastAPI project.
- Added public marketplace query, app detail, version history, assets and published reviews endpoints.
- Added developer application submissions, HTTPS app media metadata, release/version submissions, developer analytics and six-month linear-trend forecasts.
- Added user reviews with sentiment classification hooks, admin review moderation and dynamic average-rating recalculation.
- Added download request tracking, explicit install confirmation, installed-version tracking and Update Center flows.
- Added admin application/release moderation and RAG knowledge ingestion/list/delete tools.
- Added Gemini-powered general chat, specialist intent routing, catalog/document RAG retrieval, listing copilot, sentiment analysis and forecast narrative endpoints.
- Added Gemini Embedding 2 as the default semantic embedding model with keyword fallback.
- Added market validation and forecast unit tests, plus Python intent/retrieval/sentiment tests.
- Updated the README and release checklist to distinguish implemented functionality from external setup and capstone future-scope items.

## 4.0.0-phase1 — Identity, security and data foundation

- Added Firebase Admin ID-token verification for protected Express API routes.
- Added MySQL identity synchronization and normalized USER / DEVELOPER / ADMIN RBAC tables.
- Added developer access request, admin review, role assignment and developer metrics endpoints.
- Added an administrator bootstrap CLI with audit logging.
- Added SQL migrations, architecture notes, capstone feature traceability and identity/RBAC tests.
- Retained the existing v3.5 marketplace/PWA as the visual starting point.
