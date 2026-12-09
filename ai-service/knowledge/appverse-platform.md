# AppVerse AI platform knowledge

AppVerse AI is a Google Play Store-inspired application marketplace with three primary account roles: USER, DEVELOPER and ADMIN.

## User marketplace
Users browse published applications, search by application name, category and tags, inspect application details and screenshots, save applications, download available packages, review release notes, rate applications and submit written reviews. A rating is included in the public average only after its review is published by moderation. The Update Center compares the version a user confirmed as installed with the newest approved release.

## Developer portal
A user requests developer access. An administrator approves or rejects the request. Approved developers create a developer profile, submit a listing with category, description, pricing, policy/support links and an initial version. Listings enter moderation before becoming public. Developers submit later releases with an increasing version code, version name, release notes, a trusted HTTPS package URL and an optional SHA-256 checksum. A release is not visible to users until an administrator approves it. Developer metrics include tracked downloads, average ratings, estimated gross catalog value and a six-month download trend forecast. Forecast values are a statistical baseline and are not guaranteed results.

## Administrator portal
Administrators review developer access requests, moderate app listings and releases, publish or hide reviews, review sentiment analysis, manage user account status and assign USER, DEVELOPER and ADMIN roles. The administrator knowledge base accepts product documentation and splits it into text chunks for retrieval-augmented generation.

## AI assistant
The AppVerse assistant supports general questions when a Gemini API key is configured on the Python service. A specialist router selects general assistance, application discovery, application comparison, developer guidance, review intelligence or developer insights. Marketplace-aware questions retrieve from the live catalog and the administrator-managed knowledge base. The assistant must not invent package links, ratings, pricing, app permissions, downloads or release status. Without a Gemini key, the local fallback can search the sample catalog but is not a general-purpose LLM.

## Important release and download rules
AppVerse records a download only when an approved HTTPS package URL exists. It never claims that a binary has been installed automatically. Users must install the package on their device and explicitly confirm installation before the Update Center updates the installed-version record. Android package updates must use the same application ID and signing identity as the installed package. Paid checkout is not enabled in this release; Paid and Subscription listings are catalog metadata only until a payment provider and entitlement checks are implemented.

## Security
Firebase Authentication handles web sign-in. The Express API verifies Firebase ID tokens using Firebase Admin and reads MySQL roles for authorization. Service-account credentials and Gemini API keys remain server-side. Firestore saved-app rules scope each user's saved collection to their Firebase UID. Package URLs and media URLs must use HTTPS. Production deployment requires HTTPS, configured CORS origins, a private MySQL service, Firestore rules, backend secrets, rate limiting, monitoring, privacy terms and reviewed storage configuration.
