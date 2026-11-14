# Automated tests and coverage

Run tests only against a dedicated PostgreSQL test database with today's reviewed seed challenge. Never point test commands at production. Set `DATABASE_URL` and `APP_URL=http://localhost:3000`, migrate, and seed before running:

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

- Decimal-safe ratio scoring, ranges, penalty floors, reset boundaries and streaks.
- Real PostgreSQL concurrency for official games, reference claims, duplicate submissions and rate limiting; saved drafts and authoritative deadline expiry.
- Request schemas, hostile origins, forged scores, active-answer privacy, invalid JSON, and safe outage responses.
- Persistent anonymous cookies, secure production options, tampered/expired admin sessions, secret rotation and scrypt passwords.
- Source verification, publication eligibility, valid calendar dates, distinct scheduled questions, immutable scheduled content, draft edits and chronological scheduling.
- Complete five-question browser games, refresh recovery, automatic timeouts, compact layouts, WCAG checks, and spoiler-free native/clipboard sharing.

Mocks isolate browser APIs, Next's request cookie store, and one deliberate database-outage test. Database transaction and scheduling tests use PostgreSQL rather than mocked Prisma outcomes. Fixtures are explicitly unpublished test content and are cleaned up after each suite.

Line counts are coarse in this repository's compact source files. The separate per-file branch gate helps catch missing decision paths; a high percentage is not proof of correctness or an excuse to add tests with no useful assertions.
