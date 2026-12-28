# CLAUDE.md

This file provides guidance to Claude Code (claude.ai/code) when working with code in this repository.

## Project overview

HR & Payroll management system: two independent projects (not a monorepo — no shared `packages/`), each with its own `package.json`, `node_modules`, and CLAUDE.md scope:

- `server/` — Express 5 + TypeScript API, Prisma 7 ORM, PostgreSQL (hosted on Supabase, DB connectivity only — no Supabase SDK/Auth).
- `client/` — Next.js 16 (App Router) + React 19 frontend, currently 5 role-based dashboards built against **mock data**, with a real auth/session layer being wired in (see Current state below).

Roles (defined once as the Prisma `Role` enum in `server`, hand-mirrored as a TS union in `client/lib/api/types.ts` — keep both in sync manually when it changes): `SUPER_ADMIN, HR_ADMIN, FINANCE_OFFICER, REPORTING_MANAGER, EMPLOYEE`, mapped 1:1 to the route groups `/admin`, `/hr`, `/finance`, `/manager`, `/employee`.

## Commands

### server/
```bash
npm run dev              # tsx watch src/index.ts
npm run build             # tsc -> dist/
npm start                 # node dist/index.js
npm test                  # tsc --noEmit && vitest run
npx vitest run <path>      # run a single test file
npm run prisma:generate    # prisma generate -> src/generated/prisma
npm run prisma:migrate     # prisma migrate dev  (INTERACTIVE — see below)
```

**`prisma migrate dev` cannot run in a non-interactive shell.** It prompts to
confirm data-loss warnings and exits with *"Prisma Migrate has detected that
the environment is non-interactive"* — even with `--create-only`, and Prisma 7
removed `--skip-generate`. Two of the existing migrations have hand-rounded
timestamps (`20260729180000_bd_labour_act_leave`) because they were written
this way. The working recipe:

```bash
cd server
mkdir -p prisma/migrations/$(date +%Y%m%d%H%M%S)_<name>
npx prisma migrate status   # confirm no drift FIRST — the diff below trusts it
npx prisma migrate diff --from-config-datasource --to-schema prisma/schema.prisma \
  --script --output prisma/migrations/<dir>/migration.sql
# read the SQL, then:
npx prisma migrate deploy
npm run prisma:generate
```

`--from-config-datasource` diffs the **live database** against the schema, so
it is only correct when `migrate status` reports every prior migration applied;
otherwise the diff silently folds two migrations into one. Prisma 7 renamed the
flags: `--to-schema`, not `--to-schema-datamodel`, and there is no
`--shadow-database-url`.

### client/
```bash
npm run dev     # next dev
npm run build   # next build
npm start       # next start
npm run lint    # eslint
```

There is no root-level package.json — always `cd server` or `cd client` first (or use `npm --prefix`).

### CI

`.github/workflows/ci.yml` runs on every PR and on `main`: server build and tests, database
tests on a throwaway PostgreSQL, and client lint, tests and build. Unit tests get their
settings from `server/vitest.config.ts`, so they need no `.env` and cannot reach a real database.
Test servers listen on 127.0.0.1 only (`server/src/test/supertest.testkit.ts`). Before that,
another program on a Mac could answer a route test, so a random one failed with a 404 or
`ECONNRESET`. If you see that again, it is a new problem: look for the cause.

### Deployment

```bash
bash server/scripts/deploy.sh      # test, sync reza, push to Heroku, verify /health
DRY_RUN=1 bash server/scripts/deploy.sh   # print the pushes without making them
```

Heroku app `hr-payroll-server`, buildpacks `heroku-community/chrome-for-testing` then
`heroku/nodejs` — order matters. `server/` is pushed as a `git subtree split`, so Heroku
sees it as the repo root; there is no monorepo buildpack and no GitHub integration.

The deploy script requires `HEAD` to equal `origin/main` before it will proceed, since it runs
tests against your checkout but deploys `origin/main`; this guard prevents accidental
deployments from feature branches.

Two non-obvious deployment facts:

- **`CHROME_PATH` must be set as a config var.** The chrome-for-testing buildpack exports
  only `PATH`; puppeteer reads `CHROME_PATH`, and `PUPPETEER_SKIP_DOWNLOAD=true` means
  there is no bundled Chromium to fall back to. Without it every PDF render throws.
- **`ATTENDANCE_GO_LIVE` must move whenever the database is reset.** The seed creates no
  attendance records, so any earlier date derives ABSENT for every employee for every
  working day since.

Auth is cross-site (Vercel client, Heroku API), so `client/next.config.ts` rewrites
`/api/auth/*` through the Next server to keep the refresh cookie first-party. This needs
`API_ORIGIN` **and** `NEXT_PUBLIC_API_URL` set on Vercel.

**Email goes out through Brevo over SMTP** (confirmed by the owner 2026-09-13; this note
used to say no SMTP was configured, which was stale). Settings are `SMTP_HOST`,
`SMTP_PORT` (587), `SMTP_USER`, `SMTP_PASS` and `EMAIL_FROM`, set as Heroku config vars.
Every email goes through `server/src/utils/mailer.ts` and writes an `EmailDispatch` row;
new email kinds are added to its `DispatchKind` union.

## Architecture

### server/ (Express + Prisma)

Module-per-feature layout under `src/modules/<name>/`, each following this file convention (established by the auth module, the first one being built out):
- `<name>.types.ts` — shared TS interfaces for the module
- `<name>.validators.ts` — Zod request-body schemas + inferred types
- `<name>.utils.ts` — pure helper functions (hashing, token generation, etc.)
- `<name>.service.ts` — business logic, talks to Prisma directly
- `<name>.controller.ts` + `<name>.routes.ts` — Express handlers/routing, mounted in `src/app.ts`
- `<name>.*.test.ts` colocated next to the file it tests

**Exception — `modules/sales/`** (Sales Hub phase 7). Sales is split into per-feature folders (`accounts/ opportunities/ meetings/ minutes/ tasks/ weekly/ targets/ dashboard/ comments/ funnel/`), each with its own `<name>.controller.ts`, `<name>.validators.ts` and `<name>.routes.ts` following the convention above. `sales.routes.ts` is only `router.use(...)` lines; each folder router is mounted at `/` with full paths, **in an order that matters** (a literal path such as `/minutes/waiting` must precede `/minutes/:id`, and the shadow check for that is a route-table snapshot, not a test). There are no barrel files: import the file you mean. The module root keeps only what is genuinely shared: `sales.access`, `sales.eligibility`, `sales.serial`, `sales.mailer`, `sales.reminders`, `sales.types`, `sales.margin`, `sales.primitives`, `sales.routes`. New sales work goes in the folder it belongs to, never back into a shared controller or validators file. Other modules keep the flat layout above.

Cross-cutting pieces live outside `modules/`:
- `src/config/env.ts` — Zod-validated `process.env`, the only place env vars should be read from
- `src/config/prisma.ts` — the single `PrismaClient` singleton; nothing should call `new PrismaClient()` elsewhere
- `src/middleware/errorHandler.ts` — `AppError` class + centralized error middleware; all thrown errors in services should be `AppError` instances so this middleware can produce a consistent `{ error: string }` JSON shape
- `src/middleware/requireAuth.ts` / `requireRole.ts` — the RBAC pattern is a single middleware pair reading the JWT role claim, checked against route-level `requireRole(...)` calls — deliberately not scattered per-route role checks
- `src/types/express.d.ts` — augments `Express.Request` with `user: AccessTokenPayload`
- `src/generated/prisma/` — generated Prisma client output, gitignored, regenerate with `prisma:generate`
- `src/templates/` — cross-module email and PDF templates (`email.ts`, `payslip.html`, `statements.html`)
- `src/jobs/index.ts` — the node-cron schedules, in `APP_TIMEZONE`: 22:05 auto check-out, 22:10 daily attendance report, 09:00 approvals digest, 09:30 missing check-out nudge. New scheduled work is added here, wrapped in its `guard(...)`
- `src/utils/` — shared code: `audit.ts` (`writeAudit`), `mailer.ts` (the one way mail leaves), `pdf.ts`, and the `import/` kernel
- `src/validators/` — top-level validators, distinct from per-module validators

Auth design (the pattern to follow for anything else needing tokens/sessions):
- Access token: short-lived JWT (`JWT_ACCESS_EXPIRY=15m`), returned in the JSON body only, never stored server-side.
- Refresh token: opaque random token, **hashed** before storage in the `RefreshToken` table (rotation + revocation need a checkable record — a bare re-signed JWT can't detect reuse). Transported as an httpOnly, `sameSite=lax` cookie, never exposed to JS.
- Password reset follows the same opaque-token-hashed-in-DB pattern (`PasswordResetToken`), and never reveals whether an email exists in responses.
- If `SMTP_HOST` is unset (a local dev machine), every email, reset links included, is logged to the server console instead of sent, and its `EmailDispatch` row is still written. This is an intentional dev-mode fallback, not a bug. Production has `SMTP_HOST` set (Brevo).
- Frontend route protection (`client/proxy.ts`, Next.js 16's rename of `middleware.ts`) is UX-only (cookie-presence check, running in the Node.js runtime by default in Next.js 16 — not Edge); the real enforcement is server-side `requireAuth` + `requireRole` on every protected Express route.
- This cookie-presence check only works in dev because the API (`localhost:4000`) and client (`localhost:3000`) share the same host — cookies ignore port, and with no explicit `domain` attribute the cookie is host-only, scoped to whichever host the API responded from. Two deployment cases to distinguish: (1) **same registrable domain** (e.g. `api.example.com` / `app.example.com`, same-*site* per the `sameSite` spec, so `sameSite: "lax"` does NOT block the cookie on client→API fetches) — this only needs an explicit cookie `domain: ".example.com"` on the `Set-Cookie` response so the browser also attaches it to requests aimed at `app.example.com`, where `client/proxy.ts` runs; (2) **different registrable domains** (e.g. `app.vercel.app` / `api.fly.dev`, genuinely cross-*site*) — a `Set-Cookie` from `api.fly.dev` can never be scoped to `vercel.app` at all (the `domain` attribute only accepts the response's own domain or a parent of it), so `client/proxy.ts`'s presence check structurally cannot work here regardless of `sameSite`/`secure` — that topology needs a different route-protection mechanism (e.g. the Next app calling its own API route to validate the session) rather than a cookie tweak.

Testing: Vitest + Supertest. Service/unit tests mock the Prisma client (`vi.mock("../../config/prisma", ...)`) rather than hitting a real database — there is no automated integration-test DB in this phase; DB-backed testing is a manual smoke test against the real Supabase instance.

### client/ (Next.js App Router)

- Route groups: `app/(auth)/login` and `app/(dashboard)/{admin,hr,finance,manager,employee}`, each dashboard group with its own `layout.tsx` that renders the shared `DashboardShell` from `components/dashboard/` with a role-specific `nav-config.ts`. The five groups are **one application, not five**: `/hr/assets` and `/admin/assets` mount the same page component, and only the server's answer differs.
- `components/ui/` is shadcn/ui (`base-nova` style, `neutral` base color, remixicon icon set) — check `components.json` before hand-rolling a primitive that shadcn already provides.
- `lib/api/` is the fetch layer to the Express backend: `client.ts` (fetch wrapper + `ApiError`, sends `credentials: "include"` for the refresh cookie), `types.ts` (hand-mirrored server types), and one file per backend module (e.g. `auth.ts`).
- `lib/auth/session-context.tsx` — `SessionProvider`/`useSession()`, holds the access token in memory only (never localStorage), attempts a silent `/api/auth/refresh` on mount using the refresh cookie.
- **The mock-data phase is over.** The per-role `components/*/data.ts` files and the
  `SubpageData` mock pages are deleted (`8721b1b`, `2430696`); every dashboard page reads
  live data through TanStack Query. Do not add a `data.ts` back, and do not build a page
  against invented rows — see the UI rules below.
- **`client/AGENTS.md` (imported by `client/CLAUDE.md`) is load-bearing**: this Next.js version has breaking changes vs. training data — read `node_modules/next/dist/docs/` for the relevant guide before writing Next.js-specific code (routing, server actions, config, etc.).

#### UI system

**`docs/features/ui.md` is the full write-up** — the shell, the record kit, the palette,
the motion vocabulary, and a record of the August 2026 UI pass. Read it before any
non-trivial frontend work. The parts that will bite you if you don't:

**`DESIGN.md` (repo root) is the design guide. Every time you make or change a page:**

1. Read `DESIGN.md` first. It has the spacing steps, grid, screen sizes, text, corners and heights.
2. After the change, use the `frontend-design` skill. It takes pictures of the real page at 390,
   768 and 1440 px and measures them. Look at the pictures and fix what is wrong, without being asked.
3. Say which pages and sizes you looked at.

Two hooks in `.claude/settings.json` remind you of this. Emails follow
`docs/features/email-design.md` instead.

Also read the canvas in `taste/hr-mng-app` if it is on this computer (it is not in git): its `:root` values, header rules
and the pieces of the kinds the work needs. It shows the app's look as live code (palette,
Sora + Public Sans, type scale, the dark welcome band, buttons, tags, side menu, table).

- **Build from the kit, not from scratch.** `components/dashboard/record-kit.tsx` owns what
  a list of records looks like while loading, empty, or broken (`PanelTable`), plus
  `PanelAlert` (a server refusal, shown **verbatim** — the API's sentences carry counts the
  client does not have), `PanelNotice` (a write that already landed; must not read as an
  error), `RowActions`, `Field`, and the two confirm dialogs. `PageHeader` is the top of
  every page.
- **One design system (Phase 3, November 2026).** Pages use named sizes (`text-caption`
  12 up to `text-display` 28) and named colors (`text-ink-muted`, `border-line`,
  `bg-surface-subtle`, ...), defined in `app/globals.css` and `lib/design/tokens.ts`. Four big
  sizes (`text-stat`, `text-hero-sm`, `text-hero`, `text-giant`) are for
  sign-in, clock and 404 only. Use the pieces in `components/ds/` (`Heading`, `Text`, `Icon`,
  `Img`, `AppDialog`, `Amount`, `ScrollTable`, `LinesList`, `FormRow`). Never write
  `text-[12px]`, `bg-[#fff]`, a raw `<h1>`, or a raw `<img>`: ESLint errors and
  `npm run check:design` (debt must stay 0) stop it. The bullet below about two palettes
  is the history. Full notes are in `docs/features/ui.md`.
- **One scale for space, corners, heights and shadows (December 2026).** The values are `SPACE`,
  `RADIUS`, `CONTROL`, `PAGE_WIDTH` and `SHADOWS` in `lib/design/tokens.ts`. Allowed spacing steps:
  0, 0.5, 1, 1.5, 2, 3, 4, 5, 6, 8, 10, 12, 16, 20. Never `p-2.5`, `gap-7`, `rounded-[4px]`,
  `text-sm`, `shadow-md` or `h-auto py-2` on a button. `npm run check:design` names the file and line.
- **Two palettes run at once.** shadcn oklch tokens in `components/ui/*`; a hand-picked hex
  palette (`TONE` in `record-kit.tsx`) everywhere else, written as Tailwind class strings so
  the scanner sees them. Consequence: the `.dark` block in `globals.css` would re-theme only
  half the app, so **dark mode is effectively unsupported** until the hex palette moves to
  tokens. Every grey in `TONE` clears WCAG AA; `#7A8698` (3.7:1) and `#A5AFBE` (2.2:1) were
  removed for failing.
- **Tone is chosen server-side** (`toneFor.aging`, `toneFor.blockers`), so thresholds live in
  one place rather than in five components. Dashboards send presentation-ready payloads —
  `TableCell[][]`, `DashboardStat[]` — not raw records.
- **Nav badges carry no literals.** Counts come from the dashboard payload keyed by `href`,
  counted once and used by both the card and the badge.
- **Motion**: `tw-animate-css` only (already imported). Entrances 300ms with
  `fill-mode-backwards`, stagger capped (`Math.min(i, 6) * 40ms`), hover lifts 1–2px — and
  every one guarded by `motion-reduce:`, with the border/shadow still answering hover.

Six rules, each of which exists because its absence caused a real defect here:

1. **Never fake a number.** No synthesised sparklines, no `৳0` for a month nobody was paid
   in, no `0%` for a roster with no working days. `Stat.bars` is *absent*, never zeroed.
2. **Loading, empty and broken are three different screens.** Collapsing any two hides a
   dead endpoint. Empty needs caller-supplied copy: a too-narrow filter and an unused system
   are different facts.
3. **A control that cannot do anything is a bug** — a search box over an endpoint with no
   text search, a status filter the server ignores, a `cta` with no `onCta`.
4. **Hide filters while the first page loads.** A count beside a skeleton reads as an answer.
5. **Say what is not built.** `/reports` once rendered five invented reports under "Synced 4
   min ago" describing a sync that does not exist, with two real dashboard links pointing
   into it. It now states plainly that scheduled reports are not built.
6. **Never rename silently**: route slugs, primary nav labels, form field names or order,
   the brand logo, legal copy. (Live example: the nav still reads "Reports" for a page now
   titled "Activity" — that rename needs a decision, not a commit.)

**User manual.** Every page has an entry in `client/lib/help/manual/areas/<area>.ts`
(the accounting guides are shared in `areas/accounting.ts`). `npm run lint` runs
`check:manual` and fails on a page with no entry, a guide or menu line that names a
removed page, an em-dash, a step over 30 words, or a README that is out of date.
When you change what a page does, change its guide in the same commit, then run
`npm run manual:readme`. The manual part of the root `README.md` is generated. Do not
edit it by hand. Steps name buttons exactly as they are on screen, in `**bold**`.

#### Easy English (the whole app)

The owner asked for this on 2026-09-24. Many people who use this app do not speak English
as a first language. Every word they see must be easy to understand.

This covers **everything a user reads**: page titles, buttons, labels, hints, empty screens,
error messages (including error text sent by the server), emails, PDFs, and the help and
guide pages.

- **Short sentences.** One idea in each sentence.
- **Common words.** "Use", not "utilise". "About", not "regarding". "Stop", not "cease".
  "Money still owed", not "outstanding balance" when a plain phrase works.
- **Say what happens.** A button says what it does ("Save", "Send for approval").
  A message says what happened ("Saved").
- **Errors say two things:** what went wrong, and what to do next.
  "This invoice is already approved. To change it, add a credit note." Not "Invalid state".
- **No jargon when a plain word works.** Real account names (from the chart of accounts)
  and real document names (Invoice, Receipt) stay as they are. Explain them once, in the
  help page, in plain words.
- **No idioms, no clever phrasing, no em-dashes.**
- **Numbers, names and amounts stay exact.** Easy English never means vague.

When you change a page, rewrite the hard text on that page into easy English. Do not rename
nav labels, route slugs or form field names without asking (rule 6 above still applies).

Also write to the owner in easy English: in chat, in plans, and in summaries.

**Check user-facing changes in a real browser** with the `verify` skill
(`.claude/skills/verify/`). It starts the app on a throwaway local database, never the one in
`server/.env`. If a session has no browser tool, say the change was not seen. Never imply a
visual check happened.

## Current state (as of 2026-08-05)

**Everything below is built, merged and passing.** The earlier note here described an
Auth & RBAC slice as "in progress" — that shipped long ago, along with everything after
it. Modules live in `server/src/modules/`: auth, employee, department, leave, attendance,
payroll, expense, settlement, announcement, event, media, dashboard, reporting, **asset**
(phase 1, PR #13), **cost** (operating costs, PR #14). Backend suite is ~1470 tests.

Two pieces of shared infrastructure were added during the asset work and are meant to be
reused rather than reinvented:

- **`server/src/utils/audit.ts`** — `writeAudit(tx, entry)` over the polymorphic `AuditLog`
  table. This was `PayrollAudit` until it was renamed; it audits payroll, expenses,
  settlements, employee records, assets and costs. **`AttendanceAudit` is deliberately
  separate** — it has a real FK with `onDelete: Cascade` that a polymorphic table cannot
  express.
- **`server/src/utils/import/`** — a domain-agnostic Excel/CSV import kernel: parsing,
  in-file uniqueness checking, two-pass writes, a per-row preview that writes nothing, and
  an all-or-nothing commit. Consumers supply only a column spec, a row validator and a
  writer. Used by the asset register and operating costs; a third consumer (historical
  expenses) is planned.

**Deferred work is written up in `docs/superpowers/ROADMAP.md`** — historical expense
importer, asset phase 2 (recoveries, payroll/settlement wiring, book value), and the
total-spend report. That file carries the reasoning and the open questions for each; read
it before starting any of them.

**Frontend, as of 2026-08-18.** Asset requests (backend + UI) and a twelve-commit UI pass
sit **local and unpushed** on `feat/asset-requests-backend`; `docs/features/ui.md` records
what changed and why. Two things a future agent should know rather than rediscover:

- **A production hole is open until this branch ships.** `AssetCategory.classification` is
  live as `NOT NULL` with no default while the deployed code predates it, so
  `POST /api/assets/categories` 500s in production.
- **One unreproduced report**: two `APPROVED` asset request rows rendered with no action
  buttons in a user screenshot. The chain was traced (`kind` is `NOT NULL DEFAULT
  'NEW_ITEM'`; all three handlers are passed at `asset-page.tsx:1093-1095`) and nothing was
  found. Possibly a stale bundle. Treat as open.

Other standing facts:

- No shared validation package between client/server (deliberate) — the server has the Zod
  schemas, and the TS types are copied by hand into `client/lib/api/types.ts`. The client does not use Zod.
- **Docs are in git since 2026-12-14** (the repo is PUBLIC). This file, `AGENTS.md`,
  `CONTEXT.md`, `DESIGN.md`, `PRODUCT.md`, `docs/adr`, `docs/agents`, `docs/features`,
  `docs/performance` and `docs/superpowers/ROADMAP.md` are committed. Private notes stay
  local through the "Docs kept on this computer only" block in `.gitignore`: client files,
  the original spec, backlogs, the database runbook, plans and specs. Never commit client
  documents or the owner's messages. Old plans and specs were moved out of the repo to
  `/home/reza/byteSpate/HR-MNG-V1-docs-archive`.
- **Local `main` tracks `origin/main`** (`byteSpate/HR-MNG-V1`) and is routinely behind it;
  `git fetch origin` before branching. The `reza` remote (`rezaulrht/hr`) is the **Heroku
  deploy source** and is fast-forwarded from `origin/main` by `server/scripts/deploy.sh`,
  not by hand. Branch new work from `origin/main` explicitly.

## Performance work

**Before any performance task, read `docs/performance/rules-and-deferred-work.md`.**
It has the safety rules and the list of work that was left out on purpose, each with
the number that would bring it back. The plans are in `docs/superpowers/plans/`
(`2026-10-01-performance-phase-1.md` and `-phase-2.md`). The reasons and the measurements
are in `docs/performance/optimization-plan-update-2026-10-01.md`.

The four rules that matter most:

- **An agent asks permission before it touches production.** That means any `heroku`
  command, any deploy, and any production query. The agent says what it will run and
  why, then waits for a yes. One yes covers that one action. The owner can also run the
  step by hand. When the owner types `/release`, that is the yes for one merge and one
  deploy of the branch it was typed on, inside the limits in `.claude/skills/release/`.
- **Measure before and after, the same way.** Trust query counts and ratios. Local timing
  is a laptop talking to Seoul. Production is Virginia talking to Tokyo.
- **Payroll is money.** A payroll change needs a parity check (same payslips as before)
  and the full payroll tests before the commit.
- **A migration in a branch reaches production when the branch is merged**, because the
  `Procfile` release step runs `prisma migrate deploy`. Add an index only when an
  `EXPLAIN` plan shows a gain.

## Agent skills

### Issue tracker

GitHub Issues on `origin` (`byteSpate/HR-MNG-V1`), via the `gh` CLI. See `docs/agents/issue-tracker.md`.

### Triage labels

The five canonical labels, unaliased (`needs-triage`, `needs-info`, `ready-for-agent`,
`ready-for-human`, `wontfix`). See `docs/agents/triage-labels.md`.

### Domain docs

Single-context — `CONTEXT.md` + `docs/adr/` at the repo root, both created lazily by
`/domain-modeling`. See `docs/agents/domain.md`.
