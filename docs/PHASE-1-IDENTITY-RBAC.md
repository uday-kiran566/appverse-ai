# Phase 1 — Identity, security and database foundation

This phase supplies the shared foundation used by the marketplace, developer console and admin console.

## Authentication model

- Firebase Authentication handles Google and AppVerse email/password credentials.
- The React client obtains a Firebase ID token after sign-in.
- Express verifies the token using Firebase Admin (including revoked-token validation).
- The backend creates or updates the matching MySQL user identity and loads normalized roles.
- Passwords are not duplicated in MySQL. This is the chosen replacement for the reference capstone's local BCrypt + custom JWT login implementation.

## Roles

- `user`: browse, save, download, rate and review published apps.
- `developer`: manage owned listings, assets, releases and developer analytics.
- `admin`: manage users/roles and moderate developer requests, apps, releases, reviews and RAG knowledge.

## Included endpoints

- `GET /api/v1/auth/me`
- `POST /api/v1/auth/developer-requests`
- `GET /api/v1/auth/developer-requests/me`
- `GET /api/v1/developer/dashboard`
- `GET /api/v1/admin/users`
- `PATCH /api/v1/admin/users/:userId/roles`
- `PATCH /api/v1/admin/users/:userId/status`
- `GET /api/v1/admin/developer-requests`
- `PATCH /api/v1/admin/developer-requests/:requestId`

## Database setup

Apply `server/db/schema.sql`, then migrations `001_identity_rbac.sql` and `002_marketplace_ai.sql`, each once and in order. Back up your database before migrations.

## First admin

Sign in once, verify `/api/v1/auth/me` synchronized the user, then run:

`npm run admin:promote -- your-controlled-account@example.com`

This script needs the server's MySQL environment and records an audit event.

## Security boundaries

- Firebase service-account private key is server-only.
- Firebase web config is client configuration, not a service-account secret.
- Protected endpoints require a valid bearer ID token.
- Role guards read MySQL RBAC, not browser-supplied role names.
- Admin role changes are audited; the last administrator cannot be demoted.
