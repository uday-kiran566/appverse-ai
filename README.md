# AppVerse AI v3.5 — Launch-ready PWA + Firebase Auth diagnostics

A React + Express application-discovery marketplace with a catalog-grounded AI assistant, optional Python retrieval service, microphone voice input, Firebase Authentication, Firestore-powered cross-device saved apps, MySQL schema, and developer listing copilot.

## 1. Run locally (Windows / VS Code)

Requirements: Node.js 20.11+ and npm. Python and MySQL are optional for the first preview.

1. Extract the ZIP into a new folder and open the folder that contains the root `package.json`.
2. This v3.5 ZIP includes a prefilled `client/.env` containing the Firebase Web client configuration you supplied for project `appverse-ai-4581b`. It is excluded by `.gitignore`, so it will not be committed with `git add .`. Do not replace it with an old `.env` file. For a different Firebase project, edit the four `VITE_FIREBASE_*` values using that project’s Web App config.
3. Open the VS Code terminal and run:

```powershell
npm install
npm test
npm run dev
```

4. Open <http://localhost:5173>.

The root npm workspace installs the frontend and backend together. `npm run dev` starts Express on port 5000 and Vite on port 5173. The built-in app catalog and local AI assistant work without a database or AI key.

## 2. Sign-in flow: Google account + AppVerse email/password

AppVerse uses Firebase Authentication for real accounts. The sign-in screen has:

- **Continue with Google** — Google opens an account chooser. The user selects a Google Account and completes Google's own verification when needed. This is the closest web equivalent to the Play Store's Google Account sign-in.
- **Create an account** — creates a separate AppVerse account using email and a password. Use a password you create for AppVerse; it is not your Gmail password.
- **Sign in** — existing AppVerse email/password account.
- **Forgot password?** — sends a Firebase password-reset email.
- **Remembered sign-in** — Firebase browser-local persistence keeps the user signed in on the same browser/device until they sign out.
- **Explore with a demo profile** — a clearly labelled local preview only; it does not create a real account.

### Connect Firebase (required for real Google and password sign-in)

The package is preconfigured for the AppVerse AI Firebase Web app you supplied. The Firebase Web config/API key identifies the project and is public client configuration by design; it is not a service-account secret. Keep `.env` ignored by Git. Never include service-account private keys, database passwords, or LLM provider secrets in the frontend.

1. Open <https://console.firebase.google.com/> and select your existing **AppVerse AI** Firebase project. Do not create another project if you already created this one.
2. In Project settings → General → Your apps, use your existing **AppVerse AI Web** app and its Firebase configuration values. If you have not registered a web app yet, add one now.
3. Open Firebase Console → **Authentication** → **Sign-in method** (or Providers, depending on console layout). Enable **Google** and **Email/Password**. Set the support email for the Google provider.
4. In Authentication → Settings → **Authorized domains**, make sure `localhost` and your deployed frontend domain are listed.
5. The included `client/.env` is already filled with the Web App configuration you supplied for `appverse-ai-4581b`. You do not need to recreate it for this ZIP. If the file is accidentally deleted, copy `client/.env.example` to `client/.env` and fill in the four values from Firebase Project settings → General → Your apps → AppVerse AI Web → Config.

6. Stop any old dev server with Ctrl+C, then start `npm run dev`. The Google, email signup, email/password login, and password reset actions use Firebase Authentication when the key is accepted by Identity Toolkit.

### Diagnose `auth/api-key-not-valid`

Run `npm run firebase:check` from the project root. This reads the exact key in `client/.env` (without printing it) and sends an empty, non-mutating test request to Identity Toolkit. A valid key returns an expected missing-field response; `API_KEY_INVALID` means Google rejects that key for this project. Also check for duplicate `client/.env.local`, `client/.env.development`, or PowerShell `VITE_FIREBASE_*` environment variables that can override `client/.env`.

For Vercel, add the same `VITE_FIREBASE_*` variables in Project → Settings → Environment Variables, add the Vercel domain to Firebase Authorized domains, and redeploy. Vite environment variables are public client configuration, not private server keys. Never put a service-account private key or LLM secret in a `VITE_` variable.

### What is the password?

If the user chooses **Continue with Google**, Google handles the account and password. AppVerse never asks for the Google password. If the user chooses **Create an account**, they create an AppVerse-specific password. They must use that same AppVerse password for later email/password sign-in.

If Firebase is not configured, selecting the Google or email/password action shows setup guidance; it does not simulate a successful Google or password login. The demo preview remains available so the website can still be explored before Firebase is connected.

## 3. Saved apps — sync across devices with Firestore

The saved-app collection starts **empty**. There are no preselected or seeded bookmarks. When a signed-in user selects a bookmark on a marketplace card, it is saved under that Firebase user's UID in Cloud Firestore. The app listens for real-time updates, so the same account sees the same saved list on another phone, tablet, or computer. Demo-profile bookmarks remain local to that browser.

### Create the Firestore database (free quota)

1. Open <https://console.firebase.google.com/> and select the AppVerse AI project.
2. Open **Build → Firestore Database** (or **Databases & Storage → Firestore Database**).
3. Click **Create database**. Choose **Start in production mode**. Do not choose test mode.
4. For the database location, select a region close to your users. For users mainly in India, `asia-south1` (Mumbai) or `asia-south2` (Delhi) are available choices. **Choose carefully: Firestore's database location cannot be changed after creation.** See <https://firebase.google.com/docs/firestore/locations>.
5. Keep the Firebase project on the **Spark** plan. The standard Cloud Firestore free quota currently includes 1 GiB stored data, 50,000 document reads/day, 20,000 writes/day, 20,000 deletes/day and 10 GiB outbound transfer/month. Only one database per project receives this free quota. Usage beyond the free quota requires billing to use more capacity; this project does not ask you to upgrade. See <https://firebase.google.com/docs/firestore/quotas>.

### Publish the security rules

1. In Firebase Console → Firestore Database → **Rules**, replace the editor contents with the contents of this project's `firestore.rules` file.
2. Click **Publish**. Do not use open/test rules for a public app.
3. The rules allow each authenticated user to read and change only documents under `users/{their-uid}/savedApps`. Other users' saved apps are denied.

### Test cross-device sync

1. Start AppVerse AI and sign in with your real Google or AppVerse email account.
2. Save one app from Discover. Open **Saved apps** and wait for the status to say **Saved apps sync with this account across your devices**.
3. Open the deployed website or local site on another device/browser and sign in with the **same Firebase account**. The saved app should appear there.
4. Remove the bookmark on either device. The other device should update automatically while both are online.

If Firestore has not been created or the security rules have not been published, the app falls back to this browser's local storage and explains the setup issue on the Saved apps page. It will not silently claim that cross-device sync is working. Existing local bookmarks are migrated to Firestore the first time a new cloud collection is initialized.

## 4. AI assistant microphone

The microphone button uses the browser Web Speech API. On supported Chrome/Edge versions, click the mic, grant microphone permission, speak, then send the transcribed text. If voice recognition is unavailable or permission is denied, the page shows an explanation and typed chat remains available. Browser speech recognition support varies; some browsers may send audio to a browser-managed recognition service and may require a network connection.

For the published site, serve over HTTPS (localhost is treated as a secure development origin by modern browsers) and include microphone access in your privacy disclosure. Voice availability inside an Android WebView depends on the WebView/runtime; test on real Android devices before Play Store submission.

## 5. Install AppVerse AI on phones, tablets and computers (PWA)

The v3.5 sign-in page and signed-in dashboard both show an **Install App** button. On a first eligible visit, a one-time in-page offer appears with **Install App** and **Not now** actions; choosing Not now suppresses the offer for seven days. The top install button remains available. When a supported browser exposes `beforeinstallprompt`, the button opens the native installation prompt. If the browser uses a manual flow, the button opens platform-specific instructions instead. After installation, the button reports that AppVerse AI is installed.

- **Android:** use Chrome and choose Install app (or Add to Home screen) from the browser menu when the automatic prompt is unavailable.
- **iPhone/iPad:** open the HTTPS website in Safari, tap Share, then Add to Home Screen.
- **Windows/macOS/Linux desktop:** use a supported Chromium browser and choose Install App from the address-bar icon or browser menu when available.

The web app manifest includes 192px and 512px PNG icons (including a maskable icon), an SVG icon, a standalone display mode, and a service worker. This installs a PWA/web app, not a native APK. A signed APK/AAB is a separate Android packaging task. The deployed site must use HTTPS. Browser support and install eligibility vary; no website can force every browser to display a native installation prompt. The in-app Install App button remains visible and explains the correct manual steps where needed.

## 6. Optional MySQL

1. Create a MySQL database named `appverse_ai`.
2. Run `server/db/schema.sql`.
3. Copy `server/.env.example` to `server/.env` and set `MYSQL_HOST`, `MYSQL_PORT`, `MYSQL_USER`, `MYSQL_PASSWORD`, and `MYSQL_DATABASE`.
4. Restart `npm run dev`.

Without MySQL, the Express API uses an in-memory demo catalog.

## 7. Optional Python AI service

```powershell
python -m venv ai-service/.venv
.\ai-service\.venv\Scripts\Activate.ps1
pip install -r ai-service/requirements.txt
uvicorn app.main:app --app-dir ai-service --reload --port 8000
```

Copy `ai-service/.env.example` to `ai-service/.env` to configure an LLM provider. Set `AI_SERVICE_URL=http://127.0.0.1:8000` in `server/.env`. The assistant retains local catalog retrieval when the Python service or LLM is not configured.

## 8. Tests and production build

```powershell
npm test
npm run build
```

`npm test` runs Node's built-in test runner for catalog and assistant logic. The production frontend output is `client/dist`.

## 9. Deploy web app

### Vercel frontend

- Push the repository to GitHub.
- Import it into Vercel. Set the Root Directory to `client`.
- Build command: `npm run build`; output directory: `dist`.
- Set `VITE_API_URL` to the HTTPS URL of the separately deployed Express API (leave blank only for a local Vite proxy).
- Set the `VITE_FIREBASE_*` variables in Vercel and add the Vercel domain to Firebase Authentication Authorized domains.
- Redeploy after setting environment variables.

The Express API and optional Python AI service must be deployed separately. The Vercel frontend does not host the root development command.

## 10. About publishing to Google Play Store

This ZIP currently runs as a responsive web app/PWA. **It is not an Android App Bundle (`.aab`) and cannot be uploaded directly to Google Play Console.** To publish the product as an Android app, the next engineering phase is to add and test an Android wrapper/native app (for example, Capacitor), configure a permanent Android application ID, app icons/splash screen, microphone permission and privacy disclosures, build and sign an Android App Bundle, then complete Play Console testing and store listing requirements. Google Play account sign-in inside a native app may require a native Google sign-in integration; the browser Firebase popup should not be assumed to work inside every Android WebView. Test on physical Android devices.

Before public launch, also add server-side Firebase ID-token verification for protected write APIs, database-backed per-user saved lists, rate limiting, security headers, app ownership verification, abuse reporting, privacy policy, terms, and production monitoring. The current publish flow is a marketplace demo, not a public APK distribution service.

## 11. Project structure

```text
AppVerse-AI-v3.5-Launch-Ready/
├── package.json
├── client/       # React, Vite, Firebase Auth client, browser UI, PWA assets
├── server/       # Express REST API, MySQL schema and tests
├── ai-service/   # Python FastAPI retrieval + optional LLM/embeddings
├── docs/         # Architecture notes
└── .github/      # CI workflow
```

## Security notes

- Never commit `.env`, Firebase service-account files, database passwords or AI-provider secrets.
- Firebase web config is public client configuration; it is not an authorization secret. Configure Firebase Auth domain restrictions and backend rules correctly.
- Firestore saved-app records are protected with `firestore.rules`; publish those rules before deployment.
- Before production, verify Firebase ID tokens on protected backend routes and enforce per-user authorization on database records.
- Use real test accounts and HTTPS before public deployment.

## 12. Official references

- Firebase Google provider sign-in: <https://firebase.google.com/docs/auth/web/google-signin>
- Firebase email/password authentication: <https://firebase.google.com/docs/auth/web/password-auth>
- Firebase browser auth persistence: <https://firebase.google.com/docs/auth/web/auth-state-persistence>
- MDN Web Speech API: <https://developer.mozilla.org/en-US/docs/Web/API/Web_Speech_API>
- Capacitor Android setup: <https://capacitorjs.com/docs/android>
- Google Play app setup and Android App Bundles: <https://support.google.com/googleplay/android-developer/answer/9859152>
- Google Play personal-account testing rules: <https://support.google.com/googleplay/android-developer/answer/14151465>
