# Roadmap and status

Status as of 9 December 2026. "Built" means it works end to end against the database, is reachable from the UI, and is covered by tests or was checked in a browser. Nothing below "Not built" is shown to users as working; later-phase modules appear in the menu under **Coming next** and open an explanation page.

## Phase 1 MVP: built

| Module | What works |
| --- | --- |
| Platform | School self-registration (pending), Super Admin approve/reject/suspend/reactivate, starter configuration on approval, package assignment with history, per-school feature overrides, package and price editor, platform dashboard and audit log |
| Sign-in and accounts | School code + username sign-in, 12 roles, lockout, temporary passwords with forced change, password reset by admins, staff and parent accounts linked to records, disable/enable |
| School setup and branding | Profile, logo upload, brand colours applied everywhere, motto, contacts, student/staff ID formats, attendance codes, custom student fields, term label, head's title and name |
| Academic structure | Years and terms (current term, next-term date), levels, classes with class teacher and next class, subjects, subject teachers per class, end-of-year promotion using results with history |
| Students | Admission with guardians (siblings share guardians), duplicate detection, photo, medical notes, custom fields, profile with attendance and results, class change and status changes with history, search and filters, CSV export |
| Staff | Records, qualifications, teaching/non-teaching, login creation, staff attendance |
| Attendance | Daily register per class on phone or desktop, mark-all, works offline with automatic sync and conflict handling, monthly register, dashboard trend, parent view |
| Assessment | Grading scales, assessment schemes (weights, items, average/sum/best-of, rounding, missing marks, ranking, BECE-style aggregate, promotion rules), marks entry per class and subject with live totals, offline marks |
| Results and report cards | Class broadsheet, subject analysis, remarks and conduct ratings (with remark bank), template editor with live preview, generate/regenerate, publish/unpublish, single and bulk PDF, print view |
| Parent portal | Children overview, term attendance with absences and late days, published report cards (view, PDF), announcements, calendar |
| Communication | Announcements (all/parents/staff), school calendar, clubs and activities with roles and achievements on reports |
| Data | CSV export of students, staff and attendance; CSV student import with preview, validation, duplicate flags and skipped-row report; audit log viewer |
| Subscription | Current package, estimated bill at current enrolment, package comparison, history; usage paused (data kept) after trial/grace expiry |

Tests: 69 automated tests (`npm test`) covering grading, pricing, ID formats, sync rules, CSV, and against a real PostgreSQL database: tenant isolation, role scoping for teachers and parents, concurrent ID generation, offline sync idempotency and conflicts, report generation, CSV import and package changes. A browser check (`e2e/offline-attendance.mjs`) takes attendance offline and confirms it syncs.

## Phase 1: known gaps (not built yet)

These are within Phase 1's spirit but were not done in this build. None of them is presented as working in the app.

1. **Payments.** No Mobile Money or card checkout and no invoices/receipts. Billing is recorded by the Super Admin (status, paid-until date, note).
2. **Notifications.** No SMS or email sending (password resets, absence alerts, report-ready notices). Temporary passwords are shown to the admin to pass on.
3. **Imports beyond students.** Staff, marks and attendance cannot be imported yet; import accepts CSV only (Excel users save as CSV).
4. **Self-service for parents.** Parents cannot register or reset their own password; the school creates parent accounts.
5. **Two-factor sign-in** for admins and the Super Admin, and IP-based rate limiting (only per-account lockout exists).
6. **Act 843 tooling.** No consent records, retention schedule or erasure/anonymisation workflow; no data processing agreement template. Exports exist for access requests.
7. **File storage.** Local-disk driver only. An S3/GCS driver is needed for multi-server hosting. Files are restricted per school, not per record.
8. **Offline scope.** Only attendance and marks can be entered offline. A user must sign in online first; other forms need a connection.
9. **Report PDFs.** Built-in Helvetica font only; WebP photos show as a placeholder in PDFs (PNG/JPEG work).
10. **Custom domains / subdomains** per school. Branding is per school; all schools share one address and sign in with their school code.
11. **Deployment.** Not deployed anywhere yet; no Dockerfile or CI pipeline in the repository.
12. **Staff permissions per school.** Roles map to fixed permissions; schools cannot yet define their own roles.

## Phase 2 (planned)

Student accounts and portal; assignments and submissions; digital classroom (notes, files, links by subject/week); parent-teacher messaging with SMS fallback; enhanced analytics (trends across terms, teacher/subject performance, attendance risk); fees and billing for schools (fee items, invoices, MoMo payments, receipts, arrears) if prioritised; timetable; SMS/email notification service; payments for subscriptions.

## Phase 3 (planned)

Online examinations with question banks and auto-marking; AI study assistant limited to school materials; advanced analytics (cohorts, BECE prediction, custom dashboards); SHS support (programmes, electives, WASSCE grading); native Android app wrapper; open API for integrations.

## Suggested next steps

1. Deploy a staging environment (managed PostgreSQL with the two roles, persistent storage) and pilot with one or two schools.
2. Mobile Money payments for subscriptions and SMS notifications, which schools will ask for first.
3. Two-factor sign-in and the Act 843 tooling before onboarding schools at scale.
4. Marks import from spreadsheets, since many teachers already keep marks in Excel.
