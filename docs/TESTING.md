# Automated tests and coverage

Run tests only against a dedicated PostgreSQL test database with the seeded question bank. Today's challenge is scheduled automatically, so tests read its answers from the database instead of hardcoding them. Never point test commands at production. Set `DATABASE_URL` and `APP_URL=http://localhost:3000`, migrate, and seed before running:

```sh
npm run db:migrate
npm run db:seed
npm run test:coverage
npm run build
PLAYWRIGHT_SERVER_COMMAND='npm run start' npm run test:e2e
```

GitHub Actions runs on pushes to every branch, pull requests, and manual dispatch. Its disposable PostgreSQL service contains only test data. Browser checks use the production build, not a second development build.

## Coverage gate

V8 coverage includes **every file in `lib/**/*.ts` and `app/api/**/route.ts`**, including files not imported by tests. Each file must meet **80% lines, statements, functions, and branches**; an untested endpoint cannot hide behind other files' averages. Reports include HTML (`coverage/index.html`), LCOV, JSON summary, and a console table. CI uploads the `server-coverage` artifact even when the gate fails.

This is server and business-logic coverage, not a claim of whole-application or frontend percentage coverage. Generated Prisma/Next files, UI components, static pages and deployment scripts are outside that percentage. The UI is checked separately with production-browser gameplay, responsive-layout, accessibility and sharing tests. Browser failures upload their diagnostic files. No screenshots count toward the V8 percentage.

## What the tests protect

- Decimal-safe ratio scoring, ranges and penalty floors; Pacific midnight boundaries, 23/25-hour DST days, leap/year boundaries, configurable IANA zones, 25-hour countdowns, and streaks.
- Real PostgreSQL challenge selection and one-result enforcement across Pacific midnight, including the spring DST change; controlled unscheduled days when auto-scheduling is off.
- Automatic scheduling: least-recently-used, category-spread, easy-to-hard selection; the seven-day repeat window; idempotent creation; a too-small pool; and filling an unscheduled day on a player's first request.
- Real PostgreSQL concurrency for official games, reference claims, duplicate submissions and rate limiting; saved drafts and authoritative deadline expiry.
- Request schemas, hostile origins, forged scores, active-answer privacy, invalid JSON, and safe outage responses.
- Persistent anonymous cookies, secure production options, tampered/expired admin sessions, secret rotation and scrypt passwords.
- Source verification, publication eligibility, valid calendar dates, distinct scheduled questions, immutable scheduled content, draft edits and chronological scheduling.
- Complete five-question browser games, refresh recovery, automatic timeouts, compact layouts, WCAG checks, spoiler-free native/clipboard sharing, and live homepage rollover.
- Unchanged question/control geometry on focus, visual viewport resizing and panning, layout viewport resizing, and keyboard dismissal at three mobile widths; longest reviewed question/reference at 320×360 and 375×360.
- Visible page-turn geometry at multiple frames and uninterrupted answering during slowed playback; homepage animation triggered once on entering view, finite playback, no horizontal overflow, and reduced-motion support.
- Post-game review against real saved rounds, including all five questions, exact guesses, and reference deductions. Controlled browser fixtures also check source ranges versus reported values, focus on each new question, keyboard-sized controls, the six-pixel bar, reduced-motion timer cues, review accessibility and dismissal, and reopening after refresh.
- Public metadata and contact links: configured/fallback URL origins, trailing separators, crawler exclusions, safe JSON-LD serialization, distinct server-rendered canonicals, valid image URLs, visible FAQ answers matching structured data, and the narrow mobile suggestion button.

Mocks isolate browser APIs, Next's request cookie store, and one deliberate database-outage test. The feedback preview suite also uses controlled API responses to exercise known large values, ranges and urgent timer states; the complete-game suite verifies the review against real saved rounds. Database transaction and scheduling tests use PostgreSQL rather than mocked Prisma outcomes. Database fixtures are explicitly unpublished test content and are cleaned up after each suite.

Line counts are coarse in this repository's compact source files. The separate per-file branch gate helps catch missing decision paths; a high percentage is not proof of correctness or an excuse to add tests with no useful assertions.

Release-gate tests (`python -m unittest discover -s tests -p release_test.py`) ensure only a successful main push from this repository can auto-deploy, its exact tested SHA is selected, newer main commits suppress older releases, and maintenance operations cannot be selected by an automatic event. Recovery tests (`python -m unittest discover -s tests -p recovery_test.py`) check that tampered backups are rejected before decryption, failed backups never delete earlier ones, restore checks only use new disposable `ballpark_restore_check_*` databases, rollback only targets saved snapshots under `/srv/ballpark-releases` and never restores a database, and snapshots refuse an unexpected app directory. CI runs these alongside analytics reconciliation tests. The deployment workflow rechecks current main immediately before production changes.

Question-feedback integration tests exercise reveal authorization, independent player identities, invalid votes, cross-origin rejection, retry/change/removal semantics, persistence, authenticated aggregate counts, and cascade cleanup. Scoring tests verify the 10-point valid-guess floor after reference deductions, saved-draft timeouts, zero for unanswered rounds, and preservation of historical stored scores. Browser tests exercise rating on reveal and in the final scorebook, reload recovery and keyboard/touch operation.

- Question suggestions: validation, origin/body limits, hashed rate limits, durable deduplicated storage, private admin visibility, accessible modal interactions and failure/retry states.
