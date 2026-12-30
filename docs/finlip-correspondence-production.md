# FINLIP correspondence v1 · production handoff

The public and owner Workers use a fresh D1 database named `finlip-correspondence`.
Neither uses the synthetic staging database or the running API. Both require the
production marker before any database operations. The public Worker does not
contain owner routes, owner authentication or the owner secret. The owner
Worker has no Turnstile script, public form or guest APIs; it accepts only a
verified Lichess owner session. A private module-local authorization marker
is created only after cookie verification.

## SQL
Apply the base `backend/migrations/0001_correspondence.sql` and
`production/production-additions.sql` once to the new database (the combined
TXT/SQL delivery is equivalent). The added atomic quotas limit 100 new
conversations/day, 500 reader messages/day, and 20 messages per conversation/day.
The public guest handler limits permission updates to 60/day per valid receipt;
withdrawal remains available. Counters do not store IP addresses and old
counters are pruned on new message/conversation insert. Deleting a conversation
also deletes its orphan reader contact record. Cloudflare's free platform
quotas still apply; these are application-level limits, not a full DDoS shield.

## Public Worker: finlip-correspondence
Bind D1: `CORRESPONDENCE_DB` -> `finlip-correspondence`.
* `PUBLIC_ORIGIN` Text: https://finlip-correspondence.anupok.workers.dev
* `PUBLIC_ENABLED` Text: false until Anup approves opening submissions
* `PUBLIC_PATHS` Text: /,/project100.html (extend only to known public pages)
* `TURNSTILE_SITEKEY` Text: Managed production widget site key
* `TURNSTILE_SECRET` Secret: Managed production widget server secret

## Owner Worker: finlip-correspondence-owner
Bind D1: `CORRESPONDENCE_DB` -> `finlip-correspondence`.
* `OWNER_ORIGIN` Text: https://finlip-correspondence-owner.anupok.workers.dev
* `OWNER_LICHESS_ID` Text: finlip
* `OWNER_SESSION_SECRET` Secret: new random 32-byte hex value, used only here.

Disable preview URLs on both. Leave workers.dev enabled. Disable unnecessary
Worker request logging/observability for private correspondence and owner
login. Never paste credentials or receipts into logs or URLs.

Run `python production/build_production.py`, which produces the two
standalone Worker TXT files and matching MJS test modules. Run
`node production/check_production.mjs` (simulated upstream, actual SQLite).
Deploy each artifact to its correct new Worker. Verify owner login, empty
inbox, public disabled, and rejection of public origin owner routes. Only
after user approval set public enabled to true; test the real widget and
one appropriate message, delete any test content, then add website links.
The public reader receipt and withdrawal routes remain operational if new
submissions are paused. Public post links use `/?source=%2Fproject100.html`,
and approved comments can be filtered via `/public?source=%2Fproject100.html`.
The default homepage source is `/`. `/write` supports article submissions.
