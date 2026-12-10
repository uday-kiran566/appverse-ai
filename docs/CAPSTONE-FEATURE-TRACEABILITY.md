# Capstone reference → AppVerse AI v4 implementation traceability

This document maps the supplied `appverse-ai_Doc.docx` and `Appverseppt.pptx` capstone to the v4 code. It distinguishes implementation from the source's future-scope items and from operational steps that still require external services/credentials.

## Core reference modules

| Reference module / requirement | AppVerse AI v4 implementation | Notes / boundary |
|---|---|---|
| Authentication and Security | Firebase Authentication (Google + email/password) on the client; Firebase Admin ID-token verification on Express; MySQL USER / DEVELOPER / ADMIN roles and role guards | Uses Firebase-managed credentials instead of storing BCrypt password hashes in MySQL. Admin bootstrap and role changes are server-side. |
| Application Marketplace | Public search, category filter, sort, listing details, assets, versions and published reviews | MySQL catalog is used when configured; a small demo catalog is available before database setup. |
| Free / Paid applications | Free, Freemium, Paid and Subscription listing metadata | Payment collection, checkout, subscriptions billing and payouts are not implemented. Paid price is listing metadata only. |
| Application version history | Version name/code, release notes, stable/beta channel, mandatory-update metadata, admin approval queue | Developer must increment version code. Package files are hosted externally on trusted HTTPS storage. |
| Dynamic Review and Rating Engine | Authenticated 1–5 star reviews, one review per user/app, sentiment fields and average recalculation when review moderation changes | Reviews flagged by sentiment/spam baseline are queued for admin review. |
| Developer Analytics Dashboard | Published apps, tracked downloads, average rating, monthly download chart, estimated gross catalog value | “Estimated gross catalog value” is not actual settled revenue. No payment ledger exists until payment scope is implemented. |
| AI Prediction Engine | Six-month numerical linear-trend forecast from recorded monthly downloads; optional Gemini narrative | The numeric model is a transparent baseline, not a trained forecasting model or guaranteed outcome. |
| Admin Console | User account status and role management, developer requests, application moderation, version moderation, review moderation, sentiment metrics, audit log | First administrator is bootstrapped by a controlled server script. |
| Review sentiment / spam | Python local baseline; Gemini classification when configured; moderation queue and admin approve/hide actions | AI flags are suggestions. Admin remains responsible for moderation decisions. |
| Gemini chatbot | General-purpose Gemini conversations through Python FastAPI when a server-side Gemini API key is configured | Without the key/service, the UI remains usable with clearly labelled local catalog fallback; this is not general LLM chat. |

## Stack replacement

| Supplied capstone stack | AppVerse AI v4 stack |
|---|---|
| React + Vite | React + Vite |
| Tailwind CSS / React Router / Axios / Recharts | Existing custom component styling, Vite routing/state, fetch-based REST client and chart components; optional packages can be added as needs arise |
| Java Spring Boot | Node.js + Express.js |
| Spring Security / JWT filter | Firebase Authentication + Firebase Admin ID-token verification + MySQL RBAC middleware |
| Spring Data JPA / Hibernate | MySQL 8 with parameterized `mysql2` queries and explicit service logic |
| MySQL | MySQL 8 |
| Google Gemini | Gemini API from the Python/FastAPI service |
| — | Specialist AI intent routing, RAG retrieval, Gemini Embedding 2 and keyword fallback |

## Added AI engineering capabilities

- Specialist routing labels: general assistant, app discovery, app comparison, developer copilot, review intelligence and developer insights.
- Retrieval over the marketplace catalog and admin-ingested knowledge chunks.
- Semantic retrieval with Gemini embeddings and a bounded in-process embedding cache; keyword retrieval is the fallback.
- General chat history passed to the model as recent turns.
- AI-assisted listing copy, sentiment classification and forecast commentary.

This is a specialist-routed single Gemini service with retrieval and workflow prompts. It should not be described as a distributed autonomous multi-agent system unless tool execution/orchestration is added in a future phase.

## Reference future-scope items (not included as completed features)

The supplied reference labels the following as future scope. They remain outside the current implementation:

- Payment gateway integration (Stripe / Razorpay / UPI), checkout and payouts.
- Cloud storage/hosting for actual `.apk` / `.exe` binaries. The current system stores HTTPS package URLs, asset metadata and checksums.
- Advanced automatic toxic/spam moderation. Current sentiment/spam classification is advisory and requires admin review.
- Following developers and email notifications on new releases.

## Operational dependencies

The source code is included, but some functionality requires the owner to provision and configure external infrastructure:

- MySQL and the two migrations for protected publishing, admin/developer modules, review storage, analytics and release management.
- Firebase Admin service-account credentials for protected Express API routes. The private JSON key is deliberately not included in the ZIP.
- A Gemini API key stored only in the Python service environment for general LLM chat, semantic embeddings and Gemini-assisted tasks.
- Public HTTPS object storage for actual package/icon/banner/screenshot files.
- A public Express API and Python service URL for a full production cloud deployment.

See `README.md` for exact setup, local run, deployment and security instructions.
