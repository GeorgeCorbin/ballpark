# Private Ballpark It analytics

Dashboard: https://analytics.ballparkit.xyz. Cloudflare Access allows only the explicitly authorized owner email, using an email one-time PIN and an eight-hour session. Umami then requires username `admin`; retrieve `BALLPARK_UMAMI_ADMIN_PASSWORD` from Doppler project `ballpark`, config `prd`. Never paste it in chat or commit it. There are no public dashboard share links configured.

## Architecture and costs

Umami 3.5.0 is pinned by container digest. It runs on the existing $12/month Lightsail instance, with its own PostgreSQL database and role. No additional instance, managed database, paid analytics subscription, or paid Cloudflare plan is added. Existing bandwidth, storage, and GitHub Actions allowances still apply; exceeding their existing quotas could cost money. Reassess capacity before enabling recordings or significantly increasing traffic. Session replay is disabled and no tracker script is installed.

The Umami container binds only `127.0.0.1:3002`, with 512 MB RAM and 0.75 CPU limits. Cloudflare Tunnel has a 128 MB / 0.25 CPU limit. The tunnel validates the Access JWT audience at the connector as well as Cloudflare's edge policy. No inbound analytics firewall port or public-IP proxy route is created. Existing Ballpark Nginx and gameplay stay independent.

Gameplay events are written transactionally with their authoritative server actions. Every minute `ballpark-analytics-sync` projects an allowlisted, sanitized 90-day view into the dedicated Umami website. HMAC-derived event IDs make retries idempotent; daily keyed session IDs avoid sending the persistent game identifier to Umami. No IP, user agent, geography, email, guess, answer, full URL/referrer, click ID, or arbitrary UTM value is exported. Pseudonymous IDs are not a guarantee of legal anonymity. The administrator's email is necessarily processed by Cloudflare Access for dashboard authentication.

The projection is bounded at 200,000 input rows per source and fails without changing the dashboard beyond that threshold. Each sync has an advisory lock, transaction, 15-second SQL timeout, 55-second service timeout, and 192 MB memory limit. It reconciles exclusions and deletes analytics older than 90 days. App performance does not depend on external analytics HTTP requests. A failed sync leaves the previous successful dashboard data available.

## Reading the metrics

Select the **Ballpark It · server-confirmed** website in Umami. Set its display timezone to America/Los_Angeles when comparing daily challenges. Filter Events by the event names below; Event data includes `source`, `round`, `score`, and reference status where applicable. Acquisition also appears under UTM Source / Referrer, with fixed category labels rather than literal referring websites.

| Metric | Definition / limitation |
| --- | --- |
| Visitors / Sessions | Anonymous browser-day identities, not people. The same player on different days counts separately. Cookies cleared or different devices cannot be joined. |
| Pageviews | One recorded homepage visit per browser per Pacific date. These are deliberately daily visits, not every rendered page or reload. |
| Acquisition | First known daily landing source: direct, scorecard, selected search/social sources, newsletter or other. Raw UTM strings and referral paths never leave the browser. Withheld referrers look direct; labels can be spoofed. Regional search hosts outside the allowlist appear as other. |
| `game_started` | A new official game created by the server. Reloads and repeated starts do not add another event. |
| `game_completed` | All five rounds finished and the total committed by the server. No client score or completion claim is trusted. |
| `question_started` / `question_completed` | Server-confirmed round lifecycle. Group by `round` for progression. |
| `round_abandoned` | An unfinished game after its challenge's Pacific date closes. `question` shows the actual question text; `question_id` allows grouping the same question across days, and `challenge_date` / `challenge_number` identify its lineup. `round` identifies its position; `stage` distinguishes answering from after-reveal. It is not counted during the active day. It is inferred abandonment, not proof of why the visitor left. The event is dated at the closing reset, so compare closed challenge cohorts rather than dividing today's abandonment by today's starts. |
| `reference_used` | Server-confirmed one-time reference activation; retries do not duplicate it. |
| `result_shared` | Browser reports successful copy/native-share action for a completed game; the server checks completion. It does not prove delivery, recipient engagement or posting. Repeated deliberate share actions count separately. |
| `share_link_referral` | At most one arrival per browser/day carrying the generic `?ref=scorecard` tag. No sender identity is embedded. The tag can be removed or copied manually. |
| `returning_player` | Once per visiting browser/day when an earlier visit or game exists. Uses the existing essential game cookie, not fingerprinting. It does not identify the same human across devices. |
| Completion rate | Compare starts and completions for closed challenges. Today's cohort is unfinished; totals over arbitrary time windows may include completions of games started earlier. |

Tracking begins at `BALLPARK_ANALYTICS_STARTED_AT`; no historical source attribution is invented or backfilled. The first day is a partial observation window: games started before launch may complete after launch. Automated clients identified by user agent, `navigator.webdriver`, a signed-secret test header, and authenticated admin sessions are excluded. DNT/GPC opt-outs are sticky for the browser identity and are removed from the next projection. Anonymous bot detection and client-reported source/share metadata cannot be perfect. Essential scores remain in the game database even when optional analytics is excluded.

## Operations

- Install/update analytics: dispatch `Deploy Ballpark to Lightsail`, operation `analytics`. Ordinary redeploys reuse secrets from Doppler. Initial tunnel credential transport uses an RSA-OAEP/AES-GCM envelope encrypted for the existing deployment key; never pass a plaintext token as a workflow input.
- Deploy app: normal `deploy` operation migrates the game database, passes analytics flags, excludes its live smoke-test identity, and starts the sync timer. The runtime disables previously optional GA when private analytics is enabled.
- Check: `docker ps`, `systemctl status ballpark-analytics-sync.timer`, `journalctl -u ballpark-analytics-sync.service`, and `/var/lib/ballpark-analytics/status.json`. A last-sync age above five minutes warrants investigation. Logs contain aggregate counts and sanitized error types only; Docker logs rotate at 2 × 10 MB.
- Inspect listener: `ss -ltn` must show only `127.0.0.1:3002`, never `0.0.0.0:3002` or `[::]:3002`.
- Back up both PostgreSQL databases (`ballpark`, `ballpark_umami`) using `pg_dump -Fc`, encrypt the backups, and store off-host under a defined retention policy. Encrypted daily and pre-deploy local backups and disposable restore drills are now configured for both databases; see DEPLOYMENT.md. An off-host backup service has not been purchased or provisioned. Keep Doppler recovery access and Cloudflare configuration separately.
- Upgrade only after checking the Umami SQL schema and exporter integration tests; the feed intentionally writes a small, version-pinned subset of Umami tables for deduplication and privacy.
- Roll back analytics independently: stop `ballpark-analytics-sync.timer` and the two named containers; remove only the analytics CNAME/tunnel route if retiring the service. Disable `ANALYTICS_ENABLED` in Doppler and redeploy. Do not delete either database as part of rollback. Never open port 3002 to fix an Access login issue.

## Validation

CI tests source sanitization, admin/bot/privacy exclusions, immutable attribution, referral deduplication, daily returns, live API integration, and server coverage. Python tests use a disposable PostgreSQL database to verify repeat syncs, exclusion reconciliation, closed-round abandonment and removal of related event data. Browser tests cover both share APIs and the generic referral URL. No synthetic counts are kept in production analytics.

## Launch verification

Initial analytics installation and app rollout succeeded on 2026-11-14 Pacific time. The live five-question smoke test passed and removed its excluded test identity. Authenticated Cloudflare service-token requests reached Umami's heartbeat and login page with HTTP 200; the temporary verification token and policy were then deleted. Final Access inspection confirmed exactly one allow policy for the owner email and required JWT validation at the tunnel connector. Logged-out requests redirect to Cloudflare Access. The owner's interactive email-PIN login must be performed by the owner, not automated by an agent.

To inspect drop-offs in Umami, open the website's **Event data**, select `round_abandoned`, and inspect the `question` property. Use `stage` to distinguish leaving before submission (`answering`) from leaving after seeing the answer (`after_reveal`). Filter by `challenge_date` for a particular lineup. Counts describe where unfinished games stopped, not why they stopped. They become final after midnight Pacific. The question labels also populate existing retained abandonment records on the next sync.
