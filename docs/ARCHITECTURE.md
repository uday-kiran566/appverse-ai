# AppVerse AI v4.0.1 architecture

```text
Browser / PWA
  ├── React + Vite marketplace
  │    ├── Discover / search / categories / app detail
  │    ├── Saved apps / reviews / ratings / updates
  │    ├── Developer access request + Developer Console
  │    ├── Admin Console
  │    ├── Gemini assistant chat + browser mic input
  │    └── PWA install offer / service worker / manifest
  │
  ├── Firebase Authentication
  │    ├── Google Sign-In
  │    ├── AppVerse email/password
  │    └── Browser-local persistent auth state
  │
  └── Cloud Firestore favorites (users/{uid}/savedApps)
         └── Per-user real-time sync when database/rules are configured

          /api/* (Vite proxy locally; VITE_API_URL in production)
                         │
                         ▼
Node.js + Express REST API
  ├── Firebase Admin ID token verification
  ├── MySQL identity synchronization + RBAC middleware
  ├── Public marketplace search / details / reviews / versions / assets
  ├── Developer: listing submission, releases, assets, analytics, forecasts
  ├── User: review, download tracking, install confirmation, update center
  ├── Admin: developer/app/release/review moderation, user/role management
  ├── AI chat / recommendation / listing endpoints
  └── Rate-limited calls to Python AI service
           │                              │
           ▼                              ▼
       MySQL 8                      Python FastAPI
  ├── users / roles                 ├── Gemini general chat
  ├── developers                   ├── specialist intent routing
  ├── applications / categories     ├── app/document RAG retrieval
  ├── app_versions / app_assets     ├── Gemini Embedding 2 (optional semantic path)
  ├── reviews / downloads           ├── listing copilot
  ├── user_installed_apps            ├── review sentiment / spam signals
  ├── app_forecasts                  └── forecast narrative
  ├── rag_documents
  ├── notifications
  └── audit_logs
```

## Trust boundaries

- Firebase Authentication owns the user's login credentials.
- The browser sends Firebase ID tokens to the Express API.
- Express verifies tokens server-side using Firebase Admin and obtains user roles from MySQL.
- Developer and admin mutations are protected by role guards and ownership checks.
- Gemini and Firebase Admin secrets live only on server processes.
- App/package assets are referenced by HTTPS URLs; package installation is user-confirmed on the target device.
- Firestore rules restrict saved-app documents to the owning Firebase UID.

## AI request lifecycle

1. React sends message text, recent conversation history and optional context to Express.
2. Express loads the current catalog and RAG document chunks from MySQL when available.
3. Python identifies a specialist route based on intent.
4. RAG retrieves relevant app and knowledge documents using keyword scoring or Gemini embeddings.
5. Gemini receives general chat history plus system guidance and, for AppVerse-specific queries, retrieved source context.
6. Response includes model/fallback mode and retrieval source titles. If Gemini is not configured or fails, the API returns an explicitly labelled local fallback.

## Release lifecycle

1. Developer submits an app and initial release.
2. Admin approves or rejects the listing and pending release.
3. Public listing shows only published apps and approved versions.
4. Developer submits a higher version code and release notes; admin approves the release.
5. Users can request a download or update package URL, install on their device and confirm completion to update their installed version record.

## Important limitations

- The numerical six-month download projection uses a linear-trend baseline, not a trained ML forecast model.
- Gemini specialist routing is prompt/context orchestration around one model service, not a distributed autonomous agent platform.
- Paid prices are listing metadata; checkout, billing, payout and settled-revenue ledger are not implemented.
- Binary storage is external; AppVerse holds HTTPS URL metadata and optional SHA-256 checksums.
- Local Python embedding vectors are cached in process. A persistent vector database/distributed cache is recommended for production scale.
- Full production deployment needs MySQL, Firebase Admin credentials, Gemini credentials and public API/AI-service endpoints.
