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

## Optional Lichess reader sign-in (v2, 2026-12-30)

No D1 migration is required: the existing `reader_identities` table associates
a verified Lichess identity with a reader. The production owner bundle and
database schema are unchanged. No changes to the static site or Turnstile are
needed. Guest access remains the default, even in a signed-in browser, unless
the reader explicitly selects writing with their account. Existing receipts
retain their original meaning and are not merged into accounts automatically.
No notifications are added. Readers check My correspondence for replies.
Signed-in conversations remain available on re-login, with optional
90-day backup receipts. Publication consent and chosen attribution stay
independent of the verified identity. A provided email updates the contact
address for that reader's signed-in conversations. Login alone creates no
persistent reader record.

Deploy only the rebuilt public Worker, `FINLIP_Correspondence_Public_Worker.txt`.
Keep existing variables and bindings. Set two additional variables on
**finlip-correspondence**, not the owner or staging Worker:
- `READER_SESSION_SECRET` (Secret): a fresh, independent 32-byte hex value.
- `READER_LOGIN_ENABLED` (Text): `true` after the new script has been deployed.

Do not reuse the owner session secret, and do not paste the new secret into chat.
A Windows PowerShell generator that copies only the new value to the clipboard:
```powershell
$b = New-Object byte[] 32; $r = [Security.Cryptography.RandomNumberGenerator]::Create(); $r.GetBytes($b); $r.Dispose(); Set-Clipboard -Value ([BitConverter]::ToString($b).Replace('-', '').ToLower())
```

OAuth uses Lichess authorization-code PKCE, no requested scopes, and a
separate signed reader cookie (four-hour lifetime). The access token is
used for identity verification only and revoked best-effort immediately;
it is never saved or returned. All reader list, retrieval and mutation
queries constrain the conversation to the verified identity. Guests use
their separate receipt authorization. The public Worker never implements
owner access even for the owner's Lichess identity. Account submission
requires the exact same-origin verification as guest submission, valid
Turnstile and a matching live identity. Reader login can be temporarily
disabled without affecting guest submissions, receipt access, or owner
inbox; re-enable to restore account access. The signed cookie is cleared
on sign-out (individual copied cookies can remain valid until expiry).

Verification before deployment: `node production/check_reader_login.mjs`
(111 checks with real SQLite and simulated OAuth/Turnstile),
`node production/check_production.mjs`, `node --test tests/*.test.mjs
tests/*.test.cjs`, and `python tests/test_correspondence.py`.
After deployment, test one real guest message and one signed-in message,
reader sign-out and sign-in again, another identity's inability to open
the first conversation, owner reply, and consent withdrawal; delete
synthetic conversations afterward. Live OAuth and browser tests still
require actual deployment. Roll back using the previously deployed public
Worker if necessary; no destructive SQL or DB changes are needed.
