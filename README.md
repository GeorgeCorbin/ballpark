# Ballpark It

A mobile-first daily Fermi estimation game. Five guesses, 35 seconds each, and an optional reference that trades 15 points for 10 seconds. Next.js App Router, React, TypeScript, Tailwind 4, Lucide, Prisma and PostgreSQL. No account or paid service required.

## Run locally

Requirements: Node 22.12+ and PostgreSQL 16+. From this directory:

```sh
npm ci
cp .env.example .env
# Set DATABASE_URL to your local PostgreSQL database.
# Set SESSION_SECRET and ADMIN_PASSWORD_HASH to enable admin.
npm run db:migrate
npm run db:seed
npm run dev
```

Open http://localhost:3000. A native or containerized PostgreSQL works, bound to localhost with a dedicated database and credentials. Keep local credentials in the ignored `.env`; never reuse production credentials. To create an admin hash, use `node scripts/admin-password.mjs`. Admin access is at `/admin`.

```sh
npm test                  # unit + real PostgreSQL integration tests
npm run test:coverage     # enforce 80% per-file server coverage
npx playwright test       # run against a running localhost:3000 app
npm run build
npm start
```

Playwright uses `/usr/bin/chromium` when present, otherwise its installed Chromium. You can override it with `PLAYWRIGHT_CHROMIUM_EXECUTABLE`; run `npx playwright install chromium` for the bundled browser. It starts a local development server when needed. Integration and browser tests require the seeded question bank; they read today's answers from the database rather than hardcoding them. Use a dedicated test database; tests create temporary anonymous players. `docs/desktop-home.png` and `docs/mobile-home.png` are browser screenshots.

## Architecture

- `lib/game/rules.ts`: centralized ratio scoring, 100-digit decimal arithmetic, date boundaries, streaks, share thresholds.
- `lib/game/service.ts`: PostgreSQL transactions and per-player advisory locks serialize all official mutations. Unique constraints provide a second defense against replay and duplicate rounds. Deadlines survive refreshes and background tabs. References are charged once and cannot extend expired rounds. Request position checks reject stale double-clicks.
- `app/api/game`: validated, same-origin mutations. HttpOnly anonymous cookie identifies server progress. Client clocks are offset from the server. Draft guesses are saved after 250ms of inactivity; expiration uses the latest server-saved valid guess. The UI submits on expiration, and any later request finalizes an overdue round. No background worker is required. Offline unsaved keystrokes cannot be recovered or awarded after the deadline.
- Answers and sources are omitted from active-round responses. Only submitted rounds include answer details. The question bank is server-only.
- `app/api/admin`: scrypt password verification, HMAC-signed eight-hour session, HttpOnly/SameSite cookies, server authorization, shared DB rate limiting, validated editorial workflow, transactional scheduling. Public admin HTML is a sign-in shell; private content requires authentication.
- Every challenge starts at midnight Pacific Time, following daylight saving changes. `RESET_TIME_ZONE` selects the shared IANA calendar (default `America/Los_Angeles`); challenge dates, countdowns, streaks and admin scheduling all use it. Challenge numbers increase with chronological scheduling, and by design the first-ever challenge is numbered **#50** (not #1) so a freshly launched instance reads as an established daily; later challenges increment from there (51, 52, …). This starting number lives in `lib/game/schedule.ts` (`FIRST_CHALLENGE_NUMBER`). Optional future account linkage can extend Player without changing game records.
- `lib/game/schedule.ts`: automatic scheduling. When a day has no challenge, the first request that day picks five approved, eligible, source-verified questions: never-used first, then least recently used, one per category where possible, ordered easy to hard, with no reuse within seven days. It shares the admin scheduling lock, never touches days an admin scheduled, and never generates content. Set `AUTO_SCHEDULE=off` to require admin scheduling; without a challenge (or with fewer than five usable questions) the game shows its unavailable state.
- Valid submitted guesses earn at least 10 points after any reference deduction; missing or invalid guesses earn 0. Raw accuracy remains ratio-based, and previously stored scores are not recalculated.
- `QuestionFeedback` stores one editable thumbs-up/down vote per anonymous player and question, accepted only after that question is revealed. A zero vote removes it. Players can rate on the reveal or completed scorebook; only authenticated admins see aggregate counts. No free text or extra personal information is collected.
- `Event` records power a real rolling-24-hour admin overview. Anonymous active/return metrics refer to browser identities, not verified people. Share actions do not prove delivery. Optional GA4 records custom events without raw guesses.

## Content

The question bank lives in `content/questions.json`: **191 approved, source-checked questions across 10 categories**, written to be light, fun and answerable by gut feel rather than arithmetic. `npm run db:seed` syncs the file into the database on every deploy and makes sure today's challenge exists. Add questions by editing the file. Scheduled questions are locked, so revise one by giving it a new id. The original 30 seed questions are listed under `retired`. See the [question writing guide](docs/QUESTION-GUIDE.md), [completed 300-candidate review](docs/ORIGINAL-300-REVIEW.md) and `docs/CONTENT.md`.

## Deployment and limits

See [Lightsail deployment](docs/DEPLOYMENT.md) for migrations, seed behavior, HTTPS, dedicated Nginx host, PM2, health checks, logs and backups. The Lightsail origin is https://54.157.124.40 and the configured canonical domain is https://ballparkit.xyz (initial registry DNS propagation must complete before certificate issuance); see [the active runbook](deploy/RESUME.md). Operator identity/contact, privacy retention policy and any jurisdiction-specific analytics consent remain deployment responsibilities. No accounts, leaderboards, synthetic player metrics, practice mode or automatically generated questions are included.

## Visual direction

The interface uses an old baseball scorebook theme: navy printing, red pencil, aged paper, spiral bindings, ruled inputs, and five diamond score cells. `components/ScorebookArt.tsx` and `public/baseball-pal.svg` are original flat vector illustrations. `app/scorebook.css` holds the theme separately from base layout styles. The handwriting font is self-hosted Caveat Bold (SIL Open Font License, bundled in `public/fonts/OFL-Caveat.txt`); no runtime font service is required. The focused game screens use `app/play.css` and adapt to the space above a mobile keyboard. See [gameplay layout notes](docs/GAMEPLAY-UX.md) and `docs/previews/compact-*.png` for the current question, reveal, and scorecard previews; the homepage illustrations remain under `docs/previews/baseball-*.png`.

GitHub Actions validates migrations, seed data, unit/integration tests with an 80% per-file server coverage gate, a production build, and browser tests against an isolated PostgreSQL service on every branch push and pull request. See [test scope and commands](docs/TESTING.md).
