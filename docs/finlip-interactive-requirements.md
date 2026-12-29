# FINLIP Interactive — agreed requirements

Status: development only; no public launch until acceptance tests pass and the owner approves release.

## Product principles

- FINLIP remains free, advertisement-free and accessible without registration.
- Registration is optional and only establishes a persistent identity; no extra rights, content, tools or preferential treatment.
- All reader messages are private by default, addressed to FINLIP's owner, not other readers.
- Every message has its own publication permission: private, may publish anonymously, or may publish with the reader's chosen attribution.
- Permission is not a promise of publication. The owner may read, reply, publish where permitted, ignore, archive, delete or unpublish. No obligation to read, acknowledge, reply or publish.
- Anonymous publication must omit identity and identifying details; substantial edits require contributor agreement. Email and other private contact details never appear publicly.
- Guest and registered readers can submit articles; contributors retain copyright and grant non-exclusive publication permission by mutual agreement.
- No public member hierarchy or direct reader-to-reader messaging. An asserted name, verified contact and independently confirmed identity are distinct.
- One coordinated release with the approved announcement article; no feature creep.

## Launch scope

1. Reusable “Have something to say?” interface across content pages; page context captured automatically.
2. Private submission and reply workflows for guests and account holders with equivalent functionality; secure guest access, optional sign-in and manual identity confirmation.
3. Central owner-only moderation inbox, publication controls, article submissions and withdrawal requests.
4. Public correspondence and contributions with permanent URLs and permitted attribution only.
5. Native share where available, copy-link and platform fallbacks; canonical URLs and page-specific Open Graph metadata.
6. GoatCounter page and event tracking: share-option clicks, successful clipboard copies, native share invocation/results where supported, and attributable referral visits. Never claim to count all completed shares or private sharing. No personal data, private tokens or message text in analytics.
7. Accessible privacy notice, retention/deletion policy, export and recovery procedure.
8. Automated publication checks and end-to-end acceptance tests. Release only after owner approval.

## Provisional architecture

Keep GitHub Pages for public content. Evaluate Cloudflare Workers, D1 and Turnstile on the free plan; confirm current limits, account setup, authentication, email delivery and admin access before deployment. No paid services without explicit owner approval. No secrets or private submissions in GitHub (including non-main branches); this repository is public. Use synthetic test data only. Keep the edited launch announcement in its existing private drafting location until approved release.

## Security and acceptance gates

- Server-side owner authorization and per-conversation access checks; deny by default. Guest access credentials must be high entropy, scoped, revocable and never included in public URLs or analytics.
- Enforce publication consent server-side, including after changes or withdrawal. Never expose private fields in public API responses. Verify that anonymous output contains no identifying details before publication.
- Protect against injection, XSS, CSRF where applicable, spam, abuse and excessive requests. Use parameterized SQL and safe text rendering. Secure session and authentication flows; do not invent password handling.
- Test all three consent states, guest/account parity, impersonation handling, private replies, unauthorized access, publish/unpublish and deletion/export. Use a staging backend with no real reader data.
- Check mobile and desktop usability, keyboard access, no broken links, no duplicate page tracking, valid canonical/preview metadata and live tracking after release.
- Test failure behavior when the backend or free quota is unavailable. Never silently lose a submission or claim success on failure.
- Check publishing configuration before deploying; do not assume a branch is private or a staging site is access-controlled.

## Initial audit (2026-12-15)

Source inspection found GoatCounter present on the homepage, memoir, Backyard Ultra, sub-three and Nepal cricket pages. Project 100 lacks a tracking tag in its head; investigate indirect tracking before changing it. Backyard Ultra and Project 100 lacked native share and Open Graph tags in the sampled source; sub-three has native share but no Open Graph tags; Nepal cricket has both. This is a sample, not a complete site audit or live analytics test.

## Development checkpoint — 2026-12-19

- Sharing component, private-by-default correspondence schema, guest submission Worker and disabled reader form are in `finlip-interactive` only.
- The owner moderation Worker includes inbox/detail reads, private replies, archive/reopen, reviewed consent-based publication, unpublication and conversation deletion. Its authorization requires a trusted identity adapter; the local test context is not a real Cloudflare Access integration. Never substitute an unverified header or expose the Worker without server-side authentication.
- Run `node --test tests/admin-worker.test.mjs` (Node 22.13+). The 31 checks use real in-memory SQLite and the production migration with a simulated D1 adapter and synthetic identities; they do not verify deployment, real Cloudflare identity, rate limits or browser behavior.
- Conversation deletion removes messages, guest access and publications, but does not erase the reader record/contact email. Account/guest data erasure and retention rules still need a distinct verified workflow. Anonymous publication still requires human review of the curated title, body and reply for indirect identifiers.
- Before merging, reconcile development changes with the current main branch and rerun the full suite. No merge or deployment without owner approval.

## Next development steps

1. Implement and test actual server-side owner authentication (including JWT verification, expiry, audience, issuer and owner policy) and deployment configuration. Keep all live bindings disabled in the meantime.
2. Build the owner inbox UI with safe text rendering, explicit action confirmations, pagination and error handling; verify against synthetic staging data only.
3. Implement scoped guest retrieval/replies, withdrawal and optional identity; ensure authorization and consent are enforced after every change. Implement verified guest/account export and deletion, including orphaned contact records and retention policy.
4. Complete remaining public pages, sharing/analytics metadata and privacy notice. Conduct full staging tests before presenting the release for approval.

## Development checkpoint — 2026-12-29

- Added an independently disabled guest Worker: authenticated private conversation retrieval (including owner replies), reader replies, per-message publication consent changes, and explicit withdrawal of publication permission.
- Guest receipts are sent only as bearer authorization headers, hashed before lookup, scoped to one conversation, and checked for expiry and revocation at each read and mutation. SQL rechecks scope atomically on each mutation. No raw receipt or contact email is returned in conversation responses; tokens must never appear in URLs, logs, tracking events, or public HTML.
- A reader cannot act on another conversation or change an owner's message. Replies are private unless explicit permission is supplied; archived conversations remain readable but reject reader replies. Consent changes and withdrawals automatically remove any published copy through the existing database trigger. Withdrawal does not erase the private record; separate deletion/export/retention workflows are still required.
- Guest API routes: GET /api/guest/conversations/{id}?offset=0, POST /api/guest/conversations/{id}/reply, POST /api/guest/conversations/{id}/messages/{messageId}/consent and /withdraw. All require a valid scoped receipt and the configured FINLIP origin. Responses are no-store. No active endpoint or deployment configuration has been added.
- Ran the complete Node test suite (58 tests, including 15 new guest tests using the actual SQLite migration and simulated D1) and the 25 schema checks. All passed locally. Real Cloudflare Access identity, D1, rate limiting, Turnstile, and browser entry point are not yet verified.
- Next: build the reader-side receipt/reply view without storing credentials in URLs or analytics; complete actual owner-authentication verification, abuse protection, retention/deletion/export, public consent-based publication views, and staging tests. Reconcile with main only before a reviewed, approved release.

### Reader-facing view

- Added `reader-correspondence.html` and `assets/finlip-guest.mjs` for pasting a private receipt, viewing and refreshing a conversation, paging older or additional messages, replying, changing consent, and withdrawing publication permission. The new page has no analytics or third-party scripts.
- The page defaults to a disabled service. On successful retrieval the receipt field is cleared; the token stays only in memory until lock/clear or page navigation. The client sends it solely in the authorization header with no cookies, no redirects and no referrer. Message bodies use plain text rendering. A failed mutation does not clear the reader's reply. Withdrawal requires confirmation and does not imply private data deletion.
- The submission receipt now contains a link to the reader correspondence page. No live endpoint was configured; the page is on the development branch only.
- All 63 Node tests and 25 database checks passed, including five additional client API tests. Added an optional synthetic Playwright browser check for mobile and desktop. It could not run here because the Chromium executable is missing; actual visual/browser acceptance remains outstanding. Do not launch until it passes in an appropriate browser, and the deployment/security gates are satisfied.

### Owner authentication and public projection

- Confirmed against official Cloudflare Workers Access documentation that the existing direct-Worker `ctx.access` owner/audience check uses the platform's authenticated identity, without parsing unverified request headers or inventing passwords. Actual Access policy setup and correct-owner/wrong-owner verification remain outstanding. See `docs/finlip-correspondence-staging.md` for the synthetic-only staging and release gates.
- Added `backend/public-entry.mjs` dispatching submission, guest and consent-filtered public read routes; it does not import or expose any owner endpoint. `backend/wrangler.public.jsonc` is disabled and has no live DB, endpoint, or credentials.
- Public listing and detail endpoints select only curated columns from the SQL publication view. All responses are no-store, so withdrawing or changing permission removes the publication from subsequent reads. No private source message, contact email, token, identity or internal record ID is returned. Public presentation and permanent links still require a reader-facing view.
- All 71 Node tests and 25 database checks passed locally, including eight new public route/consent tests. No deployment or merge to main.
