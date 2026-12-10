# AppVerse AI v4.0.1 quality and release checklist

## Automated checks

- [x] 48 Node tests passed in the packaging environment.
- [x] 12 Python tests passed in the packaging environment.
- [x] Node server/script syntax checks passed.
- [x] Python bytecode compilation passed.
- [x] React JSX transpilation checks passed for all frontend source files.
- [x] FastAPI health/chat/recommend/listing/review-analysis/forecast/embed smoke checks passed locally.
- [ ] `npm install` on the developer machine (packaging environment could not resolve npm registry DNS).
- [ ] `npm run build` on the developer machine.

## Firebase / identity

- [ ] Google and Email/Password providers enabled.
- [ ] `localhost` and production frontend domain listed as authorized domains.
- [ ] Firebase Admin service-account secret configured on server.
- [ ] MySQL identity schema and RBAC migration applied.
- [ ] First admin bootstrapped only for an account controlled by the owner.
- [ ] User, developer and admin endpoint permissions tested with real tokens.
- [ ] Last-admin protection tested.

## Marketplace / database

- [ ] Base schema and migrations 001 / 002 applied in order.
- [ ] User can search, open app detail, view assets/versions/reviews.
- [ ] Developer access request can be approved/rejected.
- [ ] Developer can submit app, media, version and release notes.
- [ ] Non-owner cannot modify another developer's app.
- [ ] Admin can approve/reject apps and versions.
- [ ] User can post/update a review; published rating average is recalculated.
- [ ] Download and install confirmations are tracked.
- [ ] Update Center lists only approved versions for recorded installs.
- [ ] Package URLs are trusted HTTPS locations with compatible signed packages.

## AI / RAG

- [ ] Gemini API key exists only in Python service environment.
- [ ] General conversation responds through Gemini.
- [ ] App discovery query retrieves matching apps, including singular/plural game queries.
- [ ] Comparison/developer/review/forecast specialist intents are routed.
- [ ] Admin knowledge document ingestion and removal work.
- [ ] RAG sources are shown honestly and unsupported claims are not fabricated.
- [ ] No-key and upstream failure paths clearly report local/statistical fallback.
- [ ] Rate limits and cost controls are configured for production.

## PWA / production

- [ ] HTTPS frontend and service endpoints configured.
- [ ] Install prompt tested on Android Chrome and desktop Chromium.
- [ ] iOS Add to Home Screen instructions tested in Safari.
- [ ] Mic permission and fallback tested across supported browsers.
- [ ] Firestore rules published and per-user favorite sync tested on two devices.
- [ ] Express CORS allows only production frontend origin(s).
- [ ] Backend secrets and service-account JSON absent from Git history.
- [ ] MySQL backups, monitoring, structured logging and abuse controls configured.
- [ ] Public privacy policy, terms, support contact and moderation policy published.
