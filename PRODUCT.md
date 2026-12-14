# Product

<!-- impeccable:product-schema 1 -->

## Platform

web

## Users

byteSpate's HR system serves one organization, and five confirmed roles inside it (the Prisma `Role`
enum, mirrored by hand in `client/lib/api/types.ts`, mapped 1:1 to the route groups
`/admin`, `/hr`, `/finance`, `/manager`, `/employee`):

- **HR admins** — run the people record end to end: employees, departments, leave policy,
  attendance corrections, assets, announcements. The heaviest daily users of the system.
- **Finance officers** — run payroll, expense reimbursement, final settlements, operating
  costs and exchange rates. Their work is money that leaves the company, so it is
  reviewed, signed off, and traceable.
- **Reporting managers** — approve their own team's leave and attendance and read team
  reports. They enter the system to clear a queue, not to browse.
- **Employees** — punch in and out, request leave, file expense claims, read payslips,
  acknowledge assigned assets, read announcements. The largest group by headcount and the
  lightest by session length.
- **Super admins** — user accounts and system settings on top of the HR admin surface.

**Usage scene (confirmed).** Mixed, and the split is by role, not by preference. HR,
finance and managers work at desks on dense tables, payroll runs and month-grid views.
Employees mostly use a phone: punch, leave request, payslip, announcement. Design work has
to serve both scenes honestly rather than treating mobile as a courtesy fallback of the
admin layout.

## Product Purpose

A single system of record for employment, time, and money in one company: who works here,
what they are owed, what they were actually paid, what they hold, and what it all cost.

It exists because these facts were previously spread across spreadsheets and per-person
memory, where an attendance figure that is wrong by one day is a payslip that is wrong by
real money, and where nobody can answer "who approved this, and when" months later.

Success is that every consequential number — a payslip, a leave balance, a settlement, an
asset in someone's custody — can be traced back to the human who approved it and the
record that produced it, without anybody reconstructing it from memory.

## Positioning

Three things a neighboring HR tool could not truthfully copy without rebuilding:

- **Bangladesh Labour Act leave, in the schema rather than in a config screen.** Statutory
  leave types and their accrual bases are modeled as law, not as preferences. Earned-leave
  balances are permitted to read negative, deliberately, because the statute allows the
  situation and hiding it would be a lie.
- **Attendance status derived on read, never stored.** A row exists only when something
  happened. Absence, leave, holidays and weekly offs are computed at query time, so a
  retroactive approval silently re-labels the day and payroll self-corrects — no backfill
  job, no window where a granted day is still being deducted.
- **No auto-approval anywhere.** Every closed attendance day, every payroll run, every
  settlement is signed off by a named human. The audit trail is the product, not a
  compliance afterthought.

## Operating Context

- **The month is the unit.** Payroll, attendance summaries, operating costs and reporting
  all close monthly; the system's rhythm is a month-end that must be right before it is
  fast.
- **Two currencies, always.** BDT and USD coexist with stored exchange rates. Money is
  computed server-side as Decimal and transported as strings; the client formats and never
  parses for arithmetic (`client/lib/money.ts`). A figure is never shown without its
  currency — a bare `2,910.00` in a two-currency system is one screenshot away from a
  serious misunderstanding.
- **Documents leave the system.** Payslips and reports render to PDF (puppeteer, server-
  side), so the printed artifact is part of the product, not an export afterthought.
- **Bulk data arrives as spreadsheets.** A shared Excel/CSV import kernel
  (`server/src/utils/import/`) backs the asset register and operating costs, with a
  per-row preview that writes nothing and an all-or-nothing commit. Users expect to see
  what will happen before it happens.
- **Approval queues are the manager's whole session.** Managers and HR arrive with a
  backlog, clear it, and leave.

## Capabilities and Constraints

**Built and shipped** (backend modules under `server/src/modules/`, ~1470 tests): auth &
RBAC, employee, department, leave, attendance, payroll, expense, settlement, announcement,
event, media, dashboard, reporting, asset register (phase 1), operating costs. The client
has five role dashboards plus login and change-password; module pages are being wired from
mock data to live data.

**Stack.** Express 5 + TypeScript + Prisma 7 + PostgreSQL on the server; Next.js 16 App
Router + React 19 + Tailwind v4 + shadcn/ui (`base-nova` style, `neutral` base, remixicon)
+ TanStack Query on the client. Two independent projects, not a monorepo.

**Binding constraints (user-confirmed):**

1. **Bangladesh Labour Act leave rules** are legally fixed, not configurable preferences.
2. **Dual currency BDT + USD** — every amount carries its currency; the client never does
   money arithmetic.
3. **Named-human sign-off and audit trail** — no auto-approval path anywhere; every
   consequential action records who did it and why. `AuditLog` is polymorphic across
   payroll, expenses, settlements, employees, assets and costs; `AttendanceAudit` is
   deliberately separate because it needs a real cascading FK.

**Structural constraints:**

- **Single-tenant.** No company/tenant column exists anywhere in the schema. This is one
  organization's system, and there is no plan on record to change that.
- **No shared validation package** between client and server, deliberately. Zod schemas and
  TypeScript types are duplicated by hand on each side.
- **`docs/` and `*.md` are gitignored** — this repo keeps a code-only main branch, so this
  file, like every other document here, is local-only and never committed.

**Explicitly undecided:**

- **Localization.** English UI ships now; Bangla is possible later and was not ruled out.
  Treat it as an open decision: avoid layouts that break under longer strings or a second
  script, but do not build bilingual machinery until it is asked for.
- **The marketing landing page.** `client/components/landing/` holds a complete landing
  page transcribed from an approved design, wired to no route. Its status was not
  confirmed. Leave it in place; do not build on it, delete it, or treat it as an intended
  surface until the user says.
- **Deferred product scope** is written up in `docs/superpowers/ROADMAP.md` (historical
  expense importer, asset phase 2, total-spend report). Read it before starting any of
  them; it carries the open questions, not just the intent.

## Brand Commitments

- **Name: byteSpate** (`client/app/layout.tsx` metadata), the company's own name. The
  logo lives in `client/public/brand/` (red outer frame, green inner frame, black
  wordmark with a red S). "PeopleCore" was a prototype name; the owner asked on
  2026-12-09 that it never appear anywhere again.
- **Colours (2026-12-09):** green from the logo leads; red means a problem only, never
  decoration. Three themes people pick from their account menu: Deep green (default),
  Logo green, Light menu.

## Evidence on Hand

- **Real, in-repo:** the specification (`docs/HR-Payroll-System-Specification.pdf`/`.docx`),
  eight written feature documents in `docs/features/` traced line by line to the
  implementation, and worked payroll examples whose every number comes from a passing test.
- **A seeded dataset** with realistic employees, structures and runs backs local work.
- **Does not exist — never invent it:** customers, testimonials, logos, case studies,
  press, pricing, headcount figures, uptime or adoption numbers. This is a single
  organization's internal system with no external proof to cite.

## Product Principles

1. **Right beats fast at month-end.** When correctness and speed conflict in a payroll,
   attendance or settlement flow, correctness wins and the UI shows its work.
2. **Every number is attributable.** If a figure is on screen, the user should be able to
   reach who approved it and what produced it. Never present a derived number as if it
   were self-evident.
3. **Preview before commit.** Consequential and bulk actions show exactly what will happen
   before anything is written. This is already the import kernel's contract; it is the
   product's posture generally.
4. **Two audiences, one system.** The dense admin scene and the phone-sized employee scene
   are both first-class. Neither is a scaled version of the other.
5. **Show money honestly.** Always with its currency, never recomputed client-side, and
   negative when it is negative.

## Accessibility & Inclusion

No formal standard has been set by the user. Two product-specific needs are established:
mobile use by employees who are not desk workers, and English strings that may later need
to accommodate Bangla. Treat WCAG AA contrast and full keyboard operation of the admin
tables as the working floor until the user sets a different bar.
