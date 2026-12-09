# Skuul — multi-school management platform (Phase 1 MVP)

> "Skuul" is a working name. Change it in `src/app/layout.tsx`, `src/app/page.tsx`, `src/app/platform/layout.tsx` and `public/manifest.webmanifest`.

A multi-tenant school management SaaS built for Ghanaian basic schools (KG, Primary, JHS) first. One codebase serves every school and every package (Basic / Standard / Premium); what a school can use is decided by feature flags, not by separate builds.

**Phase 1 is implemented and tested:** school registration and approval, sign-in with 12 roles, student and staff records, classes/subjects/years/terms, daily attendance that works offline, configurable assessment and grading, marks entry (offline), automatic grading and positions, a configurable report card engine with HTML, print and PDF output, a parent portal, school branding and settings, CSV import/export, audit logs, a Super Admin console and package/pricing management.

See [docs/ROADMAP.md](docs/ROADMAP.md) for what is done and what is not, and [docs/ARCHITECTURE.md](docs/ARCHITECTURE.md) for how it works.

## Run it locally

Requirements: Node.js 22+, PostgreSQL 15+ (16 tested).

```bash
npm install
sudo -u postgres psql -f scripts/setup-db.sql   # roles sms_owner / sms_app and databases sms, sms_test
cp .env.example .env                              # adjust if your credentials differ
npm run db:migrate                                # schema + row-level security policies
npm run db:seed                                   # plans, Super Admin and the demo school (about 25 s)
npm run dev                                       # http://localhost:3000
```

`npm run db:seed` can be re-run at any time; it rebuilds the demo schools.

### Demo logins

| Who | School code | Username | Password |
| --- | --- | --- | --- |
| Super Admin | *(leave blank)* | `admin@platform.local` | `ChangeMe!2026` |
| Proprietor | `adom` | `owner` | `Demo@2026` |
| Headteacher | `adom` | `head` | `Demo@2026` |
| School administrator | `adom` | `admin` | `Demo@2026` |
| Class teacher (JHS 2) and subject teacher | `adom` | `teacher` | `Demo@2026` |
| Parent (child in JHS 2) | `adom` | `parent` | `Demo@2026` |
| Pending school (awaiting approval) | `riverside` | `owner` | `Demo@2026` |

The demo school **Adom Hills Academy** has 96 learners in Basic 4–6 and JHS 1–3, a full term of attendance and marks, a primary scheme (class exercises, class tests, project, exam) and a JHS scheme (best 2 of 3 class tests, project, exam, BECE-style aggregate), generated report cards (JHS 2 and Basic 5 published to parents), clubs, announcements and a calendar.

## Scripts

| Command | What it does |
| --- | --- |
| `npm run dev` | Development server |
| `npm run build && npm start` | Production build (the service worker for offline use only registers in production) |
| `npm test` | Unit and integration tests. Integration tests rebuild the `sms_test` database (migrate + seed) first. |
| `npm run typecheck` / `npm run lint` | TypeScript and ESLint |
| `npm run db:generate` | Generate a migration after changing `src/db/schema.ts` (remember the RLS policy and `GRANT` for new tenant tables) |
| `node e2e/offline-attendance.mjs` | Browser check: take attendance offline, reconnect, confirm it synced. Needs `npm i -D playwright` and a Chrome path in `CHROME_PATH`. |

## Project layout

```
src/db/            schema.ts (all tables), index.ts (owner pool + withTenant on the RLS-restricted pool)
drizzle/           SQL migrations; 0001_rls.sql holds the tenant isolation policies
src/lib/           pure logic: grading, pricing, features, rbac, id formats, csv, report layout/model, offline queue
src/server/        session/auth, audit, storage, PDF rendering, services/* (all database work)
src/app/app/       school staff area      src/app/portal/  parent portal
src/app/platform/  Super Admin console    src/app/api/     PDFs, CSV export, files, offline sync
tests/             unit tests + tests/integration (RLS isolation, role scoping, sync, reports, import, subscriptions)
scripts/seed.ts    demo data
```

## Deploying

Any Node host plus managed PostgreSQL. Set `DATABASE_URL` (owner role) and `DATABASE_URL_APP` (the non-owner `sms_app` role, which must not have `BYPASSRLS`), `COOKIE_SECURE=true` behind HTTPS, and a persistent `STORAGE_DIR` for uploaded logos and photos (or implement the S3 driver noted in the roadmap). Run `npm run db:migrate` on each release. Do not load demo data in production: run `SEED_DEMO=false SUPERADMIN_EMAIL=… SUPERADMIN_PASSWORD=… npm run db:seed` once to create the feature list, the three packages and the Super Admin, then set real prices under Packages & pricing.
