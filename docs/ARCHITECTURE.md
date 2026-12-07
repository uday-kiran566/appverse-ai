# AppVerse AI architecture — v3.5

```text
Browser / PWA (React 18 + Vite)
  ├── Firebase Authentication
  │     ├── Google provider (Google Account chooser)
  │     ├── AppVerse email/password registration and login
  │     ├── Password-reset email
  │     └── Browser-local persistent sign-in session
  ├── Discover marketplace
  ├── Saved apps (empty by default; private per-user Firestore collection + local cache)
  ├── AI Assistant (local catalog answer immediately; optional API enrichment)
  │     └── Browser SpeechRecognition microphone input when supported
  ├── Developer Studio (local listing copilot; optional AI generation)
  └── Cloud Firestore (users/{uid}/savedApps)
        └── Real-time bookmark sync across signed-in devices
          │
          │ /api/* (Vite proxy in development)
          ▼
Express REST API (Node.js)
  ├── Catalog/search/recommendation routes
  ├── AI chat and listing endpoints
  ├── Local deterministic catalog retrieval fallback
  ├── Optional MySQL pool
  └── Optional HTTP call to Python AI service
          │
          ├──────────────► MySQL 8
          │                users, developers, categories, applications,
          │                versions, reviews, favorites, downloads,
          │                conversations, messages, RAG documents, audit logs
          │
          └──────────────► Python FastAPI AI Service
                            ├── Intent router / agent plan
                            ├── Catalog chunk retrieval (keyword baseline)
                            ├── Grounded response construction
                            └── Optional LLM generation with retrieved context
```

## Engineering decisions

- Firebase Authentication is the real identity provider. No browser-only fake Google response is presented as a real login.
- Google account sign-in uses Firebase's Google provider; AppVerse email/password is a separate credential system. The user's Google password is never collected by AppVerse.
- Firebase uses browser-local persistence so a signed-in user remains signed in on the same browser until explicit sign-out.
- The saved-app list starts empty. Authenticated bookmarks are stored in `users/{uid}/savedApps` in Cloud Firestore and synchronized with real-time listeners. A per-user local cache keeps the UI responsive and provides a fallback if Firestore is unavailable. Demo-profile bookmarks remain local only.
- The UI never relies on the AI service merely to render the assistant page.
- The browser app creates a local catalog answer immediately. If Express/Python is available, it can replace that draft with a richer response.
- Microphone input uses the browser Web Speech API when available. Availability and audio processing behavior depend on the browser; typed chat remains available.
- The Express service defaults to in-memory catalog data when MySQL is not configured.
- Python retrieval is a transparent keyword-overlap baseline. The optional language model receives retrieved app information and is instructed not to invent catalog facts.
- Secrets live only in server-side environment files. Never expose provider keys in Vite `VITE_*` variables. Firebase web config is public client configuration, not a private server credential.
- Demo installation actions do not execute or distribute packages. Production distribution needs verified publisher/package checks and a security process.

## Production work still required

- Add Firebase Admin ID-token verification and per-user authorization to protected Express write routes.
- Persist user-owned listings and additional profile settings in a database; saved-app cross-device sync is implemented with Firestore rules in `firestore.rules`.
- Add rate limiting, security headers, abuse reporting, audit trails, and production monitoring.
- For Google Play, create and test a native Android wrapper/app, implement native Google sign-in and microphone permissions, sign an Android App Bundle, and complete Play Console requirements.
