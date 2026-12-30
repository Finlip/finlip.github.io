# FINLIP correspondence: staging and deployment checklist

**Development only. Do not enable real messages or publish the feature until the owner approves the release.** No live reader data is required for staging.

## Owner inbox authentication

Checked against the official [Cloudflare Workers Access documentation](https://developers.cloudflare.com/workers/configuration/cloudflare-access/) on 2026-12-29. Cloudflare Access supplies an authenticated context on directly protected Worker requests. The existing `ownerAllowed` rejects missing context, a different application audience and any identity other than the explicitly configured owner. It does not trust request headers for identity. There is no reason to implement a separate password or custom token parser.

Cloudflare does **not** propagate this context through service bindings or its Static Assets router. Keep the owner inbox as the direct Worker entry point, with the HTML bundled as a private text import. Never serve `backend/admin/index.html` as a public asset. Protect both the production and preview URLs of the owner Worker, not the public API or existing FINLIP sync/replay worker.

## Synthetic staging steps

1. Create a separate staging D1 database. Apply `backend/migrations/0001_correspondence.sql` and seed only invented test readers/messages. Never reuse the active running-data database or export real correspondence into GitHub.
2. Prepare a separate, private configuration derived from `backend/wrangler.admin.jsonc`. Leave `ADMIN_ENABLED=false` until Access is configured. Use the staging D1 binding `DB`. Choose a dedicated Worker hostname, not the current sync/replay hostname.
3. In Workers & Pages, protect only that Worker with Access for **all traffic**, including previews. Configure a policy for the owner's verified email only. Do not switch on account-wide Access (that could affect existing public tools).
4. Set `ADMIN_ORIGIN` to the precise HTTPS origin, `OWNER_ACCESS_AUD` to that application's audience from Access, and `OWNER_EMAIL` to the owner email. Do not commit private configuration, identifiers, credentials or tokens. Enable the admin route only after the Access policy is active.
5. Verify via a fresh unsigned-in browser: root page, inbox API, conversation details, and mutation requests must not expose data. Verify wrong-email account and wrong-audience requests are denied; confirm the correct owner can read and moderate only invented staging records. No real reader content until the full acceptance suite is complete.
6. Keep submission and guest services disabled by default and use a separate public Worker with the staging D1 binding. Configure allowed FINLIP origin/pages, Turnstile hostname and private secret, and explicit enable flags. Verify rate limits, spam controls, failure behavior, and receipt scope; no secret or receipt in browser URLs or logs.
7. Test the end-to-end lifecycle on desktop and mobile: guest submits; owner reads/replies; guest retrieves/replies; owner publishes only explicitly permitted curated copy; reader withdraws consent; public endpoint immediately stops returning that copy. Confirm unauthorized access is denied and private metadata never appears on public pages.
8. Complete deletion/export and retention policy, optional identity workflow, public sharing controls, and privacy notice. Reconcile with current main and review one coordinated release. Do not enable the live public form or publish the announcement without Anup's approval.

Local tests simulate the authenticated runtime context; they are not proof of a deployed Access policy. Wrangler and the Chromium executable were unavailable in the development environment, so actual Cloudflare and browser testing remain open.

## Single-Worker private test package

For manual dashboard deployment, run `python staging/build_stage.py` to generate the self-contained Worker text and staging SQL; run `node staging/check_stage.mjs` to exercise the full lifecycle using actual SQLite with a synthetic Access identity.

Create a new D1 database named `finlip-correspondence-stage`, execute the generated staging SQL, and create a **new** Worker of the same name. The special database marker is compulsory; the Worker fails closed if bound to the wrong database. Paste the generated Worker text. Bind that database as `CORRESPONDENCE_STAGE_DB` only. Protect all traffic to this Worker with a Cloudflare Access policy restricted to the owner, including previews. Set the environment variables `STAGING_ORIGIN` (exact HTTPS workers.dev origin), `OWNER_ACCESS_AUD` (that application's audience), `OWNER_EMAIL` (verified owner email) privately. Only then set `STAGING_ENABLED=true`. No live FINLIP routes, databases or settings are modified.

The staging home contains links to the reader submission, private receipt viewer, owner inbox and curated public preview. All are behind owner Access. Use invented data only. The staging-only mock anti-spam verification is deliberately isolated and visibly identified: it tests the submission and database flow, not real Turnstile verification. The staged client sends the Access cookie on same-origin requests. Production modules continue to omit credentials when making guest/public API requests. The package is **not** a production Worker.

## Card-free synthetic staging alternative (2026-12-30)

Cloudflare Zero Trust Free onboarding requires billing details, so the owner approved an isolated alternative **for synthetic data only**. Run `python staging/build_password_stage.py` and `node staging/check_password_stage.mjs`. The original Access version and production modules remain unchanged. The separate D1 staging schema and binding are reused, with its mandatory marker.

Deploy `FINLIP_Correspondence_Password_Staging_Worker.txt` directly to the existing staging Worker. Keep preview URLs disabled. Set `STAGING_ORIGIN` to its exact HTTPS workers.dev origin, `STAGING_SECRET` as a Cloudflare **Secret** containing 32 cryptographically random bytes encoded as 64 lowercase hexadecimal characters, and only then `STAGING_ENABLED=true`. Never use a real account credential or Project 100 key, disclose the secret in chat, or commit it. No Access settings are required for this variant. It uses origin-bound signed cookies (Secure, HttpOnly, SameSite=Strict, host-only, four-hour maximum session), same-origin POST checks and no secrets in URLs. Rotating the secret invalidates existing sessions.

Signed-out root shows a password form; every application route, script and API is denied before password authentication. The internal synthetic identity adapter gives the previously verified owner modules a fixed test identity only **inside this staging wrapper**. This is not production identity verification. Real anti-spam protection, independently reviewed public/owner separation and production authentication are still launch gates. Test the signed-out owner/admin and reader endpoints and full lifecycle on the deployed service with invented messages only.

Browser acceptance update: Vivaldi's native form POST sent a null Origin despite the staging URL being correct. The v2 builder serves a static authentication script that submits the login/logout via an explicitly same-origin CORS-mode fetch. It retains exact Origin checks and secure cookie handling. The owner confirmed successful login on the deployed v2. The separate login script contains no data or credentials; all correspondence pages and APIs remain protected. Complete the remaining real-browser synthetic lifecycle checks before release.

## Receipt usability after real staging test

The owner successfully exercised submission, replies, anonymous publication and withdrawal. Two invented publications initially became confused because the receipt for one conversation was mistaken for another; the D1 record IDs confirmed the discrepancy. The small follow-up displays the same eight-character conversation reference on receipts, reader views and inbox entries, with searchable IDs and message references. It provides an explicit copy and local JSON download action, and the reader can choose a receipt file (read in the browser only, never uploaded). File and clipboard use are voluntary, no receipt in URLs or tracking, and the download is clearly identified as unencrypted private data. This does not change any backend authorization or production deployment.

### Private staging v4: real Turnstile

The v4 build keeps the password gate and synthetic-only database marker. Create a
separate Managed Turnstile widget for the exact staging hostname, without
pre-clearance. Configure `STAGE_TURNSTILE_SITEKEY` (Text) and
`STAGE_TURNSTILE_SECRET` (Secret) on the staging Worker only. The site key
is inserted into the homepage; the secret remains server-side. The real
Siteverify API checks success, hostname and action before any message is written.
No simulated challenge or test key is accepted by the v4 wrapper. Existing
reader and owner routes do not load Turnstile. Submissions fail closed if the
widget is unavailable or the token is invalid, expired or already used.

Build: `python staging/build_turnstile_stage.py`. Deploy only
`FINLIP_Correspondence_Staging_Worker_v4.txt` to the existing staging Worker.
Check for `passwordStageGate` and `STAGE_TURNSTILE_SITEKEY` before deploy.
The synthetic v3 rollback remains separate (not suitable for public traffic).
Verify the staging login, actual widget, message receipt and owner inbox using
invented data. Local `node staging/check_turnstile_stage.mjs` uses a mocked
upstream solely to test the verification contract and the full message lifecycle;
real Cloudflare challenge acceptance still requires a deployed browser test.

### Private staging v5: Lichess owner identity

The whole staging site still requires its existing staging password. The owner
inbox and every owner API now separately require an authenticated Lichess
account matching `OWNER_LICHESS_ID` (lowercase stable account ID). Configure that
as Text and generate a separate 32-byte random hex `OWNER_SESSION_SECRET` as
Secret; do not reuse the staging password. The authorization-code PKCE flow
requests no scopes, verifies the signed short-lived state cookie and authenticates
the returned account through Lichess `/api/account`. The token is discarded and
revoked immediately where possible. The authorization callback can complete
cross-site only using the signed flow cookie, and it never returns messages.
The four-hour owner session is host-only, Secure, HttpOnly and SameSite=Strict.
Stage sign-out clears both stage and owner cookies. Only the authorized owner
can enter the inbox; all test reader functionality and real Turnstile remain.
No new database tables or bindings needed. Build with
`python staging/build_lichess_stage.py`; check
`node staging/check_lichess_stage.mjs` (mock upstream) and the prior tests.
Deploy the v5 TXT only to the private stage and test with the authorized
Lichess account. Never expose this synthetic staging build publicly.
