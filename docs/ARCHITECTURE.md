# Architecture

This document covers the design decisions behind the Phase 1 build: requirements analysis, system architecture, data model, tenant isolation, packages and feature flags, the grading and report card engine, offline use, the design system and security/data protection. The roadmap and the list of what is not built yet are in [ROADMAP.md](ROADMAP.md).

## 1. Requirements analysis

**Who it is for.** Private and public basic schools in Ghana first (KG, Lower/Upper Primary, JHS), later SHS and schools elsewhere. Many schools have unreliable power and data, staff on low-cost Android phones, a single shared office computer, and parents who are reachable mostly by phone.

**What matters most to a school in Phase 1.**
1. End-of-term report cards. This is the job schools pay for. Every school grades differently (CA/exam splits, number of class tests, "best 2 of 3", BECE aggregates, positions or no positions, custom remarks and conduct ratings), so grading and the report layout must be configuration, not code.
2. A clean student database with guardians, medical notes, class history and IDs in the school's own format.
3. Daily attendance that a teacher can take on a phone with no signal.
4. Branding: the school's name, crest and colours on every screen and report.

**Constraints taken from the brief.** Multi-tenant with strict isolation; one codebase for Basic/Standard/Premium; nothing school-specific, no prices and no grading formulas hard-coded; upgrades and downgrades never lose data; audit trails for sensitive changes; mobile-first; designed with Ghana's Data Protection Act, 2012 (Act 843) and the extra care owed to children's data in mind.

## 2. System architecture

```
Browser / PWA (React 19, Tailwind)          Service worker + IndexedDB queue (offline attendance & marks)
        │  server actions, route handlers           │  POST /api/sync (idempotent batch)
        ▼                                           ▼
Next.js 16 App Router (Node) ── src/server/services/* (all business logic, zod-validated)
        │                                   │
        │ platformDb (owner role)           │ withTenant(schoolId) → sms_app role, RLS on
        ▼                                   ▼
                   PostgreSQL (one database, shared schema, school_id on every tenant row)
File storage (local disk driver; keys prefixed by school id)        PDF: @react-pdf/renderer, server-side
```

* **Modular monolith.** One deployable Next.js app. Modules are folders of services (`students`, `attendance`, `assessment`, `reports`, `portal`, `platform` …) that talk to the database through Drizzle ORM. This is the simplest thing that a small team can run cheaply, and modules can be split out later if needed.
* **Server-first UI.** Pages are React Server Components that call services directly; mutations are server actions validated with zod. Only interactive pieces (registers, mark sheets, template and scheme editors, import wizard) are client components.
* **Pure core logic.** Grading (`src/lib/grading.ts`), pricing (`src/lib/pricing.ts`), feature resolution, ID formats, sync conflict rules and the report model are plain functions with unit tests and no database access, so the same code runs on the server and (for live totals in the mark sheet) in the browser.

## 3. Data model

All tables are in `src/db/schema.ts`. Highlights:

| Area | Tables |
| --- | --- |
| Platform | `features`, `plans`, `plan_features`, `schools` (status pending/active/suspended/rejected, branding, settings jsonb), `subscriptions` (history kept; `ended_at` closes a row), `school_feature_overrides`, `platform_audit_logs` |
| Identity | `users` (`school_id` null for Super Admins; `roles text[]`; lockout fields), `sessions` (hashed tokens), `audit_logs` |
| Academic structure | `academic_years`, `terms` (one current, next-term date), `levels` (link a group of classes to a scheme and report template), `classes` (class teacher, next class for promotion), `subjects`, `class_subjects` (subject teacher) |
| People | `students` (custom fields and medical jsonb, status), `guardians` (+ optional portal `user_id`), `student_guardians` (siblings share guardians), `enrollments` (class history), `student_status_history`, `staff` |
| Daily | `attendance_records` (unique per student/day, `version` for sync), `staff_attendance`, `announcements`, `calendar_events`, `activities`, `activity_memberships` |
| Assessment | `grading_scales` + `grade_bands`, `assessment_schemes` (rules jsonb) + `assessment_components`, `marks` (per component item, versioned), `student_term_records` (remarks, conduct ratings, promotion override), `remark_bank` |
| Reports | `report_templates` (layout jsonb), `report_cards` (immutable data snapshot + layout, draft/published) |
| Sync | `sync_mutations` (idempotency log), `id_sequences` (atomic per-school counters) |

Every tenant table has a non-null `school_id`. History is never overwritten: class moves create enrollment rows, status changes create history rows, package changes create subscription rows, generated report cards keep the exact data and layout they were printed with.

## 4. Tenant isolation

Isolation is enforced by PostgreSQL, not just by application `WHERE` clauses.

* Two database roles. `sms_owner` owns the tables and is used only for migrations, sign-in lookups and Super Admin work (`platformDb`). `sms_app` is a non-owner role without `BYPASSRLS`; **every school-scoped request** runs through `withTenant(schoolId, fn)`, which opens a transaction on the `sms_app` pool and sets `app.school_id` with `set_config(..., true)` (transaction-local, so it cannot leak to the next user of a pooled connection).
* `drizzle/0001_rls.sql` enables row-level security on every tenant table with a policy `USING (school_id = app_current_school()) WITH CHECK (school_id = app_current_school())`. With no tenant set, `app_current_school()` is null and nothing matches.
* `sms_app` has no access at all to `schools`, `plans`, `sessions` or platform audit, and read-only access to `subscriptions` and feature overrides.
* The school id comes from the signed-in session, never from the request.
* Uploaded files are stored under `<school_id>/<random uuid>.<ext>` and served only to signed-in users of that school, after checking file content (magic bytes), size and type.

`tests/integration/tenant-isolation.test.ts` proves it against a real database: a school cannot read, update, delete or insert another school's rows, the app role sees nothing without a tenant and is denied on platform tables, and the setting does not survive the transaction.

**Inside a school** permissions come from roles (`src/lib/rbac.ts`, 12 roles mapped to 26 permissions) and are checked in every page (`requireSchool`) and every action/route (`assertSchool`). Some checks are row-level in the service layer: class teachers take attendance only for their class, subject teachers enter marks only for subjects assigned to them (also enforced for offline sync), parents reach only their own children and only published reports.

## 5. Packages, pricing and feature flags

* Features are codes (`students`, `attendance`, `report_cards`, `parent_portal`, `data_import` …) listed in `src/lib/features.ts` with the phase they ship in. Code checks feature codes, never package names.
* A package (`plans`) is a row: base fee per month, fee per active student per month, optional student limit, trial and grace days, billing cycles (`termly` months and discount, `annual` discount) and its feature list. The Super Admin edits all of this in **Packages & pricing**; nothing is hard-coded. The seed's GHS prices are placeholders.
* A school's features = its package's features ± per-school overrides (pilot a module, switch one off). If the subscription lapses past its grace period, features are paused but no data is touched.
* Changing package closes the current subscription row and opens a new one. Data from modules not in the new package stays in the database and reappears on upgrade.
* `quoteSubscription()` produces the bill: base × months + students × rate × months − cycle discount − school discount, flagging enrolment above the limit. Schools see their estimate and a package comparison under **Subscription**. Online payment is not built (see roadmap).

## 6. Grading and report card engine

**Assessment schemes** (per level, e.g. Upper Primary vs JHS) are data:

* Components with a weight (must total 100), max score, number of items, how items combine (`average`, `sum`, `best` N of M) and a category (continuous / exam) for reporting.
* Rules: pass mark; rounding (round/floor/ceil, decimals); missing marks as zero or excluded; ranking on/off, basis (average, total or aggregate) and method (competition 1-2-2-4 or dense 1-2-2-3), subject positions; BECE-style aggregate (count N best grade points with required subject codes, e.g. English, Maths, Science, Social Studies + best 2); promotion rules (minimum average, maximum failed subjects, must-pass subjects, probation margin, wording).
* Grading scales are bands (min score → grade, point, remark), e.g. the BECE 1–9 scale or A–F.

`src/lib/grading.ts` turns raw marks into subject totals, grades, positions, aggregates and promotion decisions. The mark sheet runs the same function in the browser to show live totals.

**Report templates** are declarative layouts (validated with zod) made of ordered sections: header (logo, motto, contacts), student info (chosen fields, photo), subjects table (chosen columns, including each component, category subtotals, total, grade, position, class average/high/low, remark, teacher), summary (total, average, aggregate, position, class average, subjects passed), attendance, conduct ratings (school's traits and scale), activities, remarks, promotion, next term date, grading key, free text and signature lines. Templates also set paper size, orientation, colours, font size and border style. Schools edit them with a live preview; levels point to a template.

**Generation.** For a class and term the server computes results, merges attendance, remarks, ratings and activities, and stores a **snapshot** (`report_cards.data` + `layout`). Viewing, printing and PDF all render the snapshot through one model (`src/lib/report/model.ts`) used by both the HTML renderer and the PDF renderer, so print and PDF match. Changing marks or the template later never alters an issued report until it is regenerated. Publishing makes reports visible to parents.

## 7. Offline use

* The service worker (`public/sw.js`, production builds) caches static assets, serves school pages network-first with an offline fallback, and caches the class lists the register needs.
* Attendance and marks are written to an IndexedDB queue first (`src/lib/offline/queue.ts`) and shown as "Saved on device". The queue syncs automatically with backoff when online; the header shows Synced / Offline · N saved / Conflicts.
* `POST /api/sync` applies each mutation once (idempotency key per school + client id), in its own savepoint, through the same permission checks as online saves. Records carry a version; an edit based on an old version is applied only if it is newer than the server change (last edit wins by edit time), otherwise it is returned as a conflict with the server value for the teacher to resolve.
* Signing out clears the device's queue and caches, with a warning if unsynced changes would be lost (shared computers).

## 8. Design system

* Tailwind v4 with CSS variables. `--brand` and `--brand-2` are set from each school's colours, so the sidebar, buttons, focus rings and report cards carry the school's identity (white-label). The platform console uses a neutral slate theme.
* Components live in `src/components/ui.tsx` (Button, Card, PageHeader, Badge, Stat, Table, Alert, EmptyState, KeyValue, Avatar) and `src/components/form.tsx` (ActionForm with server-side field errors, Field/Input/Select/Checkbox, ActionButton with confirmation).
* Mobile first: the sidebar collapses to a drawer, registers use large tap targets, tables scroll horizontally. Report cards have print CSS and A4/Letter page setup.
* System font stack (no web font download), minimal JavaScript on most pages, which matters on slow connections.

## 9. Security and data protection (Act 843)

* Passwords hashed with bcrypt (cost 12), strength rules, lockout after 5 failed attempts for 15 minutes, forced change of temporary passwords, sessions as random tokens stored hashed, httpOnly SameSite cookies, 12-hour expiry, all sessions revoked on password reset, suspension or account disable.
* Security headers (X-Frame-Options DENY, nosniff, referrer policy, permissions policy). Server actions only accept same-origin requests.
* Input validated with zod on the server for every write; uploads validated by content; CSV exports neutralise spreadsheet formulas.
* Audit log of who changed what and when (before/after) for students, attendance, marks, grading settings, templates, accounts and settings, plus every data export and import. Platform actions have a separate audit log.
* Data minimisation and purpose: medical details are optional and visible only to staff with student access; parents see only their own children and only published reports. Data stays with the school (the data controller); the platform acts as processor. Exports let a school answer subject access requests and leave the platform.
* Not yet built (tracked in the roadmap): two-factor sign-in, consent records, retention/erasure workflow, per-file access checks beyond school level, IP-level rate limiting, encrypted file storage.
