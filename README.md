# AppVerse AI v4.0.1 — Play Store-inspired marketplace + Gemini AI

AppVerse AI is a full-stack application marketplace inspired by Google Play Store. It combines a user-facing app discovery store, a developer publishing/version console, an administrator moderation console, and a Gemini-powered assistant with marketplace retrieval (RAG).

This release replaces the Java Spring Boot backend from the supplied capstone reference with the requested Node.js/Express and Python/FastAPI stack. It keeps the reference's core user, developer and admin workflows and adds release approval, package checks, update tracking and an administrator-managed RAG knowledge base.

## Product modules

### User marketplace
- Discover applications by text, category and sorting.
- Open app detail pages with listing assets, version history and published reviews.
- Save apps; signed-in user favorites synchronize through Firestore when the database and rules are configured.
- Submit 1–5 star ratings and reviews; a published review recalculates the app average.
- Request a package download from a released HTTPS package URL. Download tracking is recorded by the backend.
- View the Update Center for released versions of apps the user confirmed installing.
- Confirm an update only after the user has installed the package on their device.

### Developer Console
- Request developer access; an administrator approves or rejects the request.
- Submit an application listing and its initial version for review.
- Add app icons, banners and screenshots through HTTPS asset URLs.
- Submit higher version codes, release notes, beta/stable channel, optional mandatory-update metadata and SHA-256 checksum.
- View published apps, tracked download activity, average rating and six-month download projections.
- Forecast values use a transparent linear-trend baseline. Gemini can add a narrative when configured; the projection is not a guarantee.

### Admin Console
- Bootstrap a first administrator using the server-side CLI described below.
- View platform overview and user accounts.
- Grant or revoke USER / DEVELOPER / ADMIN roles while protecting the last administrator.
- Review developer access requests, app submissions and app-version releases.
- Publish or hide reviews and inspect sentiment/spam flags.
- Ingest and remove RAG knowledge documents for application and platform documentation.
- Review actions are written to the audit log.

### AppVerse AI assistant
- General-purpose Gemini conversation when `GEMINI_API_KEY` is configured on the Python service.
- Specialist intent routing for general questions, app discovery, app comparison, developer workflow help, review intelligence and developer insights.
- Retrieval-augmented prompts use app catalog entries and indexed platform/app documentation.
- Gemini Embedding 2 can be enabled for semantic retrieval; keyword retrieval remains available as a fallback.
- Listing copilot, review sentiment analysis and forecast explanations use Gemini when configured and transparent local/statistical fallbacks otherwise.
- Browser microphone input uses Web Speech API where supported. Typed chat remains available on all browsers.

## Technology stack

| Layer | Technology |
|---|---|
| Frontend | HTML5, CSS3, JavaScript, React 18, Vite |
| UI routing/state | React components and hooks |
| Backend | Node.js 22+, Express.js, REST APIs |
| Primary database | MySQL 8.0+ |
| Authentication | Firebase Authentication (Google and email/password) |
| Server authorization | Firebase Admin ID-token verification + MySQL RBAC |
| AI service | Python 3.10+, FastAPI |
| Generative AI | Google Gemini API |
| RAG | App/catalog/document retrieval, Gemini embeddings, cosine similarity, keyword fallback |
| PWA | Web App Manifest, service worker, install prompt |
| Charts | Lightweight React download/forecast visualizations |
| Tooling | npm workspaces, Node test runner, Python unittest, GitHub Actions |

## Quick start — Windows / VS Code

### Requirements
- Node.js 22 or newer and npm.
- Python 3.10+ for the AI microservice (optional for the UI and Express demo catalog).
- MySQL 8.0+ for real marketplace publishing, roles, releases, reviews and analytics.
- A Firebase project for real login. This archive includes the Firebase **web client configuration** supplied for `appverse-ai-4581b`; it does not include a Firebase Admin private service-account key or Gemini API key.

### Run the website and Express demo API

1. Extract the ZIP into a new folder.
2. Open the folder containing the root `package.json` in VS Code.
3. The ZIP includes `client/.env` for your existing Firebase Web App configuration. Do not overwrite it with an older `.env`; the file is excluded from Git by `.gitignore`.
4. Create missing local environment templates (this keeps the existing Firebase config):

```powershell
npm run setup:local
```

5. Install Node dependencies and run the automated checks:

```powershell
npm install
npm test
npm run test:python
```

6. Start the React frontend and Express demo API:

```powershell
npm run dev
```

7. Open <http://localhost:5173>.

`npm run dev` starts the Express API on port 5000 and Vite on port 5173. Without MySQL, the API intentionally uses its built-in demo catalog. Without the Python service and a Gemini key, the assistant uses an explicitly labelled local/catalog fallback; general-purpose Gemini responses require a server-side API key and the Python service.

### Run tests

```powershell
npm test
npm run test:python
npm run test:all
npm run build
```

`npm test` runs Node's built-in test runner. `npm run test:python` runs Python unittest coverage. `npm run build` creates `client/dist`.

## Firebase Authentication

The React client uses Firebase Authentication for Google Sign-In and AppVerse email/password registration, login and password reset. Google handles the Google account password; AppVerse never requests it. Email/password accounts use a separate AppVerse password.

1. Open <https://console.firebase.google.com/> and select the existing AppVerse AI project.
2. Confirm Google and Email/Password providers are enabled under Authentication → Sign-in method.
3. Under Authentication → Settings → Authorized domains, add `localhost` and your deployed frontend hostname.
4. The included `client/.env` has the Firebase web config from the registered AppVerse AI Web app. If it is deleted, copy `client/.env.example` to `client/.env` and enter the four web config values from Project settings → General → Your apps → AppVerse AI Web → Config.
5. Do not put a Firebase service-account JSON or Gemini key in `client/.env` or any `VITE_` variable.

To diagnose an invalid Firebase API key, run:

```powershell
npm run firebase:check
```

The diagnostic does not print the full key and sends a non-mutating test request to Identity Toolkit.

## MySQL setup — full marketplace workflows

1. Install MySQL 8.0+ and create/use the database `appverse_ai`.
2. Run these SQL files **in this exact order, once each**:
   - `server/db/schema.sql`
   - `server/db/migrations/001_identity_rbac.sql`
   - `server/db/migrations/002_marketplace_ai.sql`
3. Copy `server/.env.example` to `server/.env` and set `MYSQL_HOST`, `MYSQL_PORT`, `MYSQL_USER`, `MYSQL_PASSWORD`, and `MYSQL_DATABASE`.
4. Set `FIREBASE_PROJECT_ID=appverse-ai-4581b`.
5. Start the app with `npm run dev`.

The migrations use `ALTER TABLE` and are intended to be applied once after the base schema. Back up an existing database before running them. `npm run db:info` reports whether database and Firebase Admin configuration values are present without printing secrets.

### Firebase Admin credentials for protected APIs

Firebase web config is public client configuration, but protected Express routes require Firebase Admin credentials on the server:

1. In Firebase Console → Project settings → Service Accounts, generate a private service-account key for the AppVerse AI project.
2. Store it locally at `server/secrets/firebase-admin.json` (that folder and service-account JSON files are ignored by Git).
3. In `server/.env`, set:

```env
FIREBASE_PROJECT_ID=appverse-ai-4581b
GOOGLE_APPLICATION_CREDENTIALS=./server/secrets/firebase-admin.json
```

Alternatively, a hosting provider can set `FIREBASE_SERVICE_ACCOUNT_JSON` to the full service-account JSON as a private server environment variable. Never commit that JSON, paste it into frontend code, or put it in a `VITE_` variable.

After MySQL and Firebase Admin are configured, set this in `client/.env` to enable backend profile/role sync:

```env
VITE_SYNC_BACKEND_IDENTITY=true
```

Restart the frontend after changing Vite environment values.

### Bootstrap the first administrator

1. Start the API with MySQL and Firebase Admin configured.
2. Sign in to AppVerse once using your Firebase account. The first protected `/api/v1/auth/me` request creates/synchronizes the MySQL identity.
3. From the repository root run:

```powershell
npm run admin:promote -- your-account@example.com
```

4. Sign out and sign in again to refresh the role profile. Only promote an account you control. The script writes an audit-log entry and does not create or bypass account passwords.

Other users begin with USER role. They can request DEVELOPER access from the UI; an ADMIN reviews the request before developer publishing is enabled.

## Gemini AI and RAG setup

The Gemini key belongs only on the Python/Express server side. The React app must never receive it.

1. Get a Gemini API key from <https://aistudio.google.com/api-keys> (usage and model availability depend on Google's current plan/quota).
2. Copy `ai-service/.env.example` to `ai-service/.env`.
3. Set:

```env
GEMINI_API_KEY=your_gemini_api_key
GEMINI_MODEL=gemini-3.8-flash
GEMINI_EMBEDDING_MODEL=gemini-embedding-2
USE_VECTOR_RAG=true
CLIENT_ORIGIN=http://localhost:5173
```

4. Create and activate a Python virtual environment, then install the AI service dependencies:

```powershell
python -m venv ai-service/.venv
.\ai-service\.venv\Scripts\Activate.ps1
pip install -r ai-service/requirements.txt
```

5. Set `AI_SERVICE_URL=http://127.0.0.1:8000` in `server/.env`.
6. From the project root, run all three local services together:

```powershell
npm run dev:all
```

This starts Express (5000), Vite (5173) and FastAPI (8000). If you prefer separate terminals, `npm run dev` starts the web/API pair and `npm run dev:ai` starts FastAPI.

The service exposes `/health`, `/chat`, `/recommend`, `/listing`, `/review-analysis`, `/forecast`, and `/embed`. It uses Gemini for general chat, specialist routing, listing generation, review analysis and forecast explanations. When Gemini is not configured or unavailable, it returns explicitly labelled local or statistical fallbacks rather than claiming that a general LLM response was generated.

RAG sources include the built-in AppVerse knowledge corpus, the app catalog, and documents ingested by an authenticated ADMIN from Admin Console → AI knowledge. The semantic retrieval path uses Gemini embeddings with an in-process cache and keyword fallback. For high-volume production, use a persistent vector store and a distributed cache rather than relying on this single-process cache.

## Marketplace app submission and release flow

1. A regular USER requests DEVELOPER access.
2. An ADMIN approves the request. The backend creates the developer profile and role.
3. A DEVELOPER submits an application listing and initial version. The app and initial release enter review.
4. An ADMIN reviews and approves/rejects the app and its pending first version.
5. Published apps appear in public discovery. Their app detail page shows available assets, releases and published reviews.
6. A DEVELOPER submits a higher `version_code` with release notes and an HTTPS package URL. An ADMIN approves the version.
7. Users see available releases in Update Center if they previously confirmed an installation. They open the package URL and install it themselves, then confirm completion in AppVerse.

### Package and app asset hosting

This version stores secure HTTPS URLs and metadata; it does **not** upload or host APK/EXE binaries itself. Upload binaries and images to a trusted object-storage service or a verified HTTPS host, then submit the resulting URL. For Android, ensure the APK has the same package/application ID and signing certificate lineage as the installed application. AppVerse does not silently install packages; users must approve installation on their device. A checksum is optional but validated as 64 hexadecimal characters when supplied.

Paid and subscription listing metadata can be recorded, but a payment gateway, checkout, payouts and settled-revenue reporting are not included. The Developer Console labels its paid download aggregate as estimated catalog value, not actual revenue.

## Deployment

### Vercel frontend

- Import the GitHub repository into Vercel.
- Set **Root Directory** to `client`.
- Framework: Vite. Build command: `npm run build`. Output directory: `dist`.
- Add `VITE_FIREBASE_API_KEY`, `VITE_FIREBASE_AUTH_DOMAIN`, `VITE_FIREBASE_PROJECT_ID`, `VITE_FIREBASE_APP_ID` and `VITE_SYNC_BACKEND_IDENTITY` as Vercel environment variables.
- Set `VITE_API_URL` to the public HTTPS origin of the separately deployed Express API once it is deployed.
- Add the Vercel hostname to Firebase Authentication → Settings → Authorized domains, then redeploy.

### Express and Python services

Deploy `server/` as a separate Node.js service and `ai-service/` as a separate Python service. Configure:

- Express: `CLIENT_ORIGIN` as the exact deployed frontend origin; `FIREBASE_PROJECT_ID`, server-only Firebase Admin credentials and MySQL connection variables.
- Python: `GEMINI_API_KEY`, model settings and `CLIENT_ORIGIN`.
- Express: `AI_SERVICE_URL` pointing to the Python service.
- Vercel: `VITE_API_URL` pointing to Express.

Do not set `VITE_API_URL` to a localhost address in production. The frontend can display the local demo catalog without the backend, but publishing, protected developer/admin workflows, download tracking, persistent analytics, Gemini general chat and cloud database features require their backend services.

## PWA installation

The sign-in page and dashboard include an Install App action and first-visit Install / Not now offer. It uses the native browser prompt when available; otherwise it shows manual instructions. The manifest and service worker support installable browser experiences on eligible Android, desktop and Apple devices. A PWA is not a native APK/AAB. Browsers control whether and when a native install prompt is available; no site can force every browser to show it.

## Security and production checklist

- Keep `client/.env`, `server/.env`, `ai-service/.env`, service-account keys and Gemini API keys out of Git.
- Publish `firestore.rules` before relying on Firestore favorites synchronization.
- Configure Firebase authorized domains and verify Google/email auth on the deployed origin.
- Use HTTPS for frontend, API, AI service and package URLs.
- Keep Firebase Admin credentials and Gemini key server-side only.
- Use the SQL migrations in order and back up the database before migrations.
- Configure production backups, rate limiting at the edge/API, structured logs, monitoring and alerting before public scale.
- A professional security review, load test, abuse review and device/browser QA are still required before calling the product production-grade.

## Tests and verified scope

Run `npm run test:all` for the Node and Python unit suites. Run `npm run build` after `npm install` to produce the frontend production bundle.

The project package is syntax-checked and unit tested, but a complete dependency install, Vite production build, live MySQL migration, Firebase Admin token verification and Gemini API call must be verified in your environment with your own credentials. No source ZIP can guarantee zero defects on every machine or external service.

## Project structure

```text
AppVerse-AI-v4-Complete/
├── package.json
├── client/             # React + Vite marketplace, auth, PWA and role-based views
├── server/             # Express API, Firebase Admin, MySQL schema/migrations
├── ai-service/         # Python FastAPI, Gemini, agent routing and RAG
├── docs/               # Architecture, capstone traceability and release checks
├── firestore.rules
└── .github/workflows/  # CI checks
```

## Reference documentation

- Supplied AppVerse AI capstone document and presentation: `docs/CAPSTONE-FEATURE-TRACEABILITY.md`.
- Architecture: `docs/ARCHITECTURE.md`.
- Gemini model lifecycle: <https://docs.cloud.google.com/gemini/platform/models/model-versions>.
- Gemini Embedding 2: <https://docs.cloud.google.com/gemini/platform/models/gemini/embedding-2>.
- Firebase Authentication: <https://firebase.google.com/docs/auth>.
- Firebase Admin token verification: <https://firebase.google.com/docs/auth/admin/verify-id-tokens>.
- Firestore security rules: <https://firebase.google.com/docs/firestore/security/get-started>.
- PWA installability: <https://developer.mozilla.org/docs/Web/Progressive_web_apps/Guides/Making_PWAs_installable>.

## Push v4.0.1 to your existing GitHub repository safely

The currently deployed v3.5 site can remain live while you test v4.0.1. Recommended workflow: create a separate branch first and let Vercel create a Preview Deployment.

1. In a new folder, clone your existing repository:

```powershell
git clone https://github.com/uday-kiran566/appverse-ai.git appverse-ai-v4
cd appverse-ai-v4
git checkout -b v4-full-marketplace
```

2. Extract this ZIP to a temporary folder. Copy its project files and folders into the `appverse-ai-v4` clone, overwriting matching project files. Do not copy or replace the clone's `.git` folder.
3. Confirm the root `package.json`, `client`, `server`, `ai-service`, `firestore.rules`, `README.md` and `.gitignore` are present.
4. Check the files that Git is about to upload:

```powershell
git status --short
```

`client/.env`, `server/.env`, `ai-service/.env`, `server/secrets/` and any service-account JSON must not appear as staged files. The Firebase browser config in `client/.env` is public client configuration but is intentionally kept out of Git; server credentials and Gemini keys are private secrets.

5. Commit and push the branch:

```powershell
git add -A
git status --short
git commit -m "Upgrade AppVerse AI to full marketplace v4.0.1"
git push -u origin v4-full-marketplace
```

6. Check the branch on GitHub and its Vercel Preview Deployment. Do not replace `main` or the production deployment until the backend, MySQL, Firebase Admin, Gemini service and browser flows are configured and tested. After acceptance, merge the branch into `main` to trigger the production deployment.

## Local service commands summary

- `npm run setup:local` — creates missing `server/.env` and `ai-service/.env` from templates; preserves your existing `client/.env`.
- `npm run dev` — runs React + Express with the demo catalogue/local AI fallback.
- `npm run dev:all` — runs React, Express and the Python FastAPI service together (Python requirements must be installed first).
- `npm run check` — runs Node tests, Python tests and Vite production build.

## Verification report for this archive

The source archive was checked with 48 Node tests, 12 Python unit tests, Python bytecode compilation, Node syntax checks and React JSX transpilation checks. The FastAPI `/health`, `/chat`, `/recommend`, `/listing`, `/review-analysis`, `/forecast` and `/embed` routes were smoke-tested with local requests. A complete Vite production build could not be executed in the packaging environment because the npm registry DNS lookup failed (`EAI_AGAIN registry.npmjs.org`). Therefore run `npm install`, `npm run check` and the real Firebase/MySQL/Gemini integration checks on your development computer before merging this branch to production.
