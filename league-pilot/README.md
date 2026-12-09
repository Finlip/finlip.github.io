# FINLIP Antichess League — Pilot 0

Separate Cloudflare Worker; only finlip and miladlouak0 may sign in and participate. It does not change the existing FINLIP Worker or historical archive. No participant accounts or token values are stored in GitHub.

## Deploy

From the existing Cloudflare account (Free plan supports SQLite-backed Durable Objects):

1. Open Workers & Pages → Create application → import a Git repository.
2. Connect GitHub and select Finlip/finlip.github.io, main branch.
3. Use Worker name `finlip-league-pilot` and root directory `league-pilot`. Build command can be blank; deploy command `npx wrangler deploy`. Do not deploy over the existing FINLIP API Worker.
4. Deploy. The Wrangler configuration creates the separate SQLite-backed Durable Object binding and migration.
5. Open the assigned workers.dev HTTPS URL. `/health` returns a simple health response; the root is the sign-in page. No separate OAuth app registration or client secret is required by Lichess PKCE.
6. Share the root URL privately with the two invited players. Do not link from the public homepage until tested.

Alternative from a terminal: cd league-pilot; npm install; npx wrangler login; npm run deploy.

## Pilot calendar and controls

- Registration starts with both players signing in and pressing Join Pilot 0. The second registration starts the seven-day clock.
- Two fixed-colour fixtures, 900 seconds plus 15 seconds increment, rated antichess. Either can be played first.
- Propose, counter-propose, accept, mutually reschedule. Three-hour reservations prevent conflicts between the two fixtures.
- After 48 hours, unfinished unscheduled fixtures receive three options on different UTC dates and at different UTC clock times. Select at least one by hour 72. Mutual alternatives are allowed. The pilot does not yet infer preferred times from playing history.
- Check in between ten minutes before and fifteen minutes after the agreed time. Both check-ins authorize creation and acceptance of that specific challenge. Either can press Create challenge once both are ready. Open the tracked link on Lichess to play.
- The worker checks the unique game ID and verifies variant, clock, rating, colours and actual players before adding any game result. It polls approximately every two minutes.
- The pilot closes when both results are resolved, or adjudicates eligible unfinished fixtures after the seven-day deadline. No-shows at agreed times are adjudicated after the check-in window. If both check in but there is a technical problem, or an API outcome is uncertain, the system records an exception instead of inventing a result.
- UTC is the scheduling reference; display times are converted to the browser's local timezone. Full-scale scheduling, notifications, multiple divisions, promotion/relegation, eligibility and rating snapshots are outside this pilot.
- The OAuth scope is challenge:write only. PKCE flow expires after ten minutes; server-side session records expire after eight days or are deleted on sign-out. Lichess itself issues the OAuth token; a player can revoke the grant from their Lichess account. No player token is sent to the frontend.

## Test checklist

1. Deploy and verify /health. Sign in independently on two devices, check allowed usernames and automatic fixture creation.
2. Propose a time, counter-propose, accept, reschedule. Verify both dashboards update on refresh.
3. Check in together and create a challenge; verify Lichess shows rated 15+15 antichess and the expected colours. Play on Lichess. Check that the result appears on both dashboards and cannot be submitted twice.
4. Leave the second fixture unscheduled for 48 hours to exercise automatic options; verify separate dates and time-of-day, vote, and play or test adjudication.
5. Confirm a normal non-league game never enters the standings. Check final standings remain visible after closure.
6. Verify sign-out and account allowlist. Review any unresolved technical exceptions before expanding.

Code syntax, 24 simulated UTC start-hour scheduling cases, automatic adjudication outcomes and fixed-colour result validation have been checked in a JavaScript harness. Live Cloudflare deployment, Lichess OAuth and rated challenge acceptance have not been tested yet. This is not the January production league.
