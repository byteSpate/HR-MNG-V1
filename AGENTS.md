# AGENTS.md

This file provides guidance to Codex (Codex.ai/code) when working with code in this repository.

## Project overview

HR & Payroll management system: two independent projects (not a monorepo — no shared `packages/`), each with its own `package.json`, `node_modules`, and AGENTS.md scope:

- `server/` — Express 5 + TypeScript API, Prisma 7 ORM, PostgreSQL (hosted on Supabase, DB connectivity only — no Supabase SDK/Auth).
- `client/` — Next.js 16 (App Router) + React 19 frontend, currently 5 role-based dashboards built against **mock data**, with a real auth/session layer being wired in (see Current state below).

Roles (defined once as the Prisma `Role` enum in `server`, hand-mirrored as a TS union in `client/lib/api/types.ts` — keep both in sync manually when it changes): `SUPER_ADMIN, HR_ADMIN, FINANCE_OFFICER, REPORTING_MANAGER, EMPLOYEE`, mapped 1:1 to the route groups `/admin`, `/hr`, `/finance`, `/manager`, `/employee`.

## Web pages

Before you make or change a page in `client/`, read `DESIGN.md` (repo root). After the change, follow
`.claude/skills/frontend-design/SKILL.md`: take pictures of the real page at phone, tablet and desktop
size, look at them, and fix what is wrong.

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

## Architecture

### server/ (Express + Prisma)

Module-per-feature layout under `src/modules/<name>/`, each following this file convention (established by the auth module, the first one being built out):
- `<name>.types.ts` — shared TS interfaces for the module
- `<name>.validators.ts` — Zod request-body schemas + inferred types
- `<name>.utils.ts` — pure helper functions (hashing, token generation, etc.)
- `<name>.service.ts` — business logic, talks to Prisma directly
- `<name>.controller.ts` + `<name>.routes.ts` — Express handlers/routing, mounted in `src/app.ts`
- `<name>.*.test.ts` colocated next to the file it tests

Cross-cutting pieces live outside `modules/`:
- `src/config/env.ts` — Zod-validated `process.env`, the only place env vars should be read from
- `src/config/prisma.ts` — the single `PrismaClient` singleton; nothing should call `new PrismaClient()` elsewhere
- `src/middleware/errorHandler.ts` — `AppError` class + centralized error middleware; all thrown errors in services should be `AppError` instances so this middleware can produce a consistent `{ error: string }` JSON shape
- `src/middleware/requireAuth.ts` / `requireRole.ts` — the RBAC pattern is a single middleware pair reading the JWT role claim, checked against route-level `requireRole(...)` calls — deliberately not scattered per-route role checks
- `src/types/express.d.ts` — augments `Express.Request` with `user: AccessTokenPayload`
- `src/generated/prisma/` — generated Prisma client output, gitignored, regenerate with `prisma:generate`
- `src/templates/`, `src/validators/` (top-level, distinct from per-module validators), `src/jobs/`, `src/utils/` — currently empty scaffold directories (`.gitkeep` only), reserved for cross-module email/PDF templates, shared cron jobs (node-cron), and shared utils respectively

Auth design (the pattern to follow for anything else needing tokens/sessions):
- Access token: short-lived JWT (`JWT_ACCESS_EXPIRY=15m`), returned in the JSON body only, never stored server-side.
- Refresh token: opaque random token, **hashed** before storage in the `RefreshToken` table (rotation + revocation need a checkable record — a bare re-signed JWT can't detect reuse). Transported as an httpOnly, `sameSite=lax` cookie, never exposed to JS.
- Password reset follows the same opaque-token-hashed-in-DB pattern (`PasswordResetToken`), and never reveals whether an email exists in responses.
- If `SMTP_HOST` is unset, reset links are logged to the server console instead of emailed — this is intentional dev-mode fallback, not a bug.
- Frontend route protection (`client/proxy.ts`, Next.js 16's rename of `middleware.ts`) is UX-only (cookie-presence check, running in the Node.js runtime by default in Next.js 16 — not Edge); the real enforcement is server-side `requireAuth` + `requireRole` on every protected Express route.
- This cookie-presence check only works in dev because the API (`localhost:4000`) and client (`localhost:3000`) share the same host — cookies ignore port, and with no explicit `domain` attribute the cookie is host-only, scoped to whichever host the API responded from. Two deployment cases to distinguish: (1) **same registrable domain** (e.g. `api.example.com` / `app.example.com`, same-*site* per the `sameSite` spec, so `sameSite: "lax"` does NOT block the cookie on client→API fetches) — this only needs an explicit cookie `domain: ".example.com"` on the `Set-Cookie` response so the browser also attaches it to requests aimed at `app.example.com`, where `client/proxy.ts` runs; (2) **different registrable domains** (e.g. `app.vercel.app` / `api.fly.dev`, genuinely cross-*site*) — a `Set-Cookie` from `api.fly.dev` can never be scoped to `vercel.app` at all (the `domain` attribute only accepts the response's own domain or a parent of it), so `client/proxy.ts`'s presence check structurally cannot work here regardless of `sameSite`/`secure` — that topology needs a different route-protection mechanism (e.g. the Next app calling its own API route to validate the session) rather than a cookie tweak.

Testing: Vitest + Supertest. Service/unit tests mock the Prisma client (`vi.mock("../../config/prisma", ...)`) rather than hitting a real database — there is no automated integration-test DB in this phase; DB-backed testing is a manual smoke test against the real Supabase instance.

### client/ (Next.js App Router)

- Route groups: `app/(auth)/login` and `app/(dashboard)/{admin,hr,finance,manager,employee}`, each dashboard group with its own `layout.tsx` that renders the shared `Sidebar`/`Header` from `components/dashboard/` with role-specific `nav-config.ts` and `data.ts` (see `components/admin/` for the reference implementation other roles follow).
- `components/ui/` is shadcn/ui (`base-nova` style, `neutral` base color, remixicon icon set) — check `components.json` before hand-rolling a primitive that shadcn already provides.
- `lib/api/` is the fetch layer to the Express backend: `client.ts` (fetch wrapper + `ApiError`, sends `credentials: "include"` for the refresh cookie), `types.ts` (hand-mirrored server types), and one file per backend module (e.g. `auth.ts`).
- `lib/auth/session-context.tsx` — `SessionProvider`/`useSession()`, holds the access token in memory only (never localStorage), attempts a silent `/api/auth/refresh` on mount using the refresh cookie.
- Dashboard pages currently render **static mock data** (see `components/*/data.ts` per role) — this is deliberate scope for the current phase; wiring each module (Employee, Leave, Attendance, Payroll, Reporting) to live data is later, separate work from the auth/session plumbing.
- **`client/AGENTS.md` (imported by `client/AGENTS.md`) is load-bearing**: this Next.js version has breaking changes vs. training data — read `node_modules/next/dist/docs/` for the relevant guide before writing Next.js-specific code (routing, server actions, config, etc.).

## Current state / in-progress work

An Auth & RBAC vertical slice is actively being implemented per `docs/superpowers/plans/2026-07-27-auth-rbac.md` (a 14-task TDD plan: DB schema → Express skeleton → auth utils/validators/service/controller → frontend API client → session context → login wiring). Check that plan file and its checkbox state before assuming the auth backend doesn't exist yet — `server/prisma/schema.prisma` and `server/src/**` may be empty scaffolding or partially built depending on how far execution has progressed. Key facts baked into that plan worth knowing regardless of progress:
- The Prisma schema is comprehensive (User, Employee, Department, Leave*, Attendance, Payroll*, ExpenseClaim, Settlement, Report, Announcement) even though only Auth is being wired to real logic first.
- `RefreshToken` and `PasswordResetToken` models are additive beyond the original spec, added because rotation/revocation and token-based reset are meaningless without a revocable DB record.
- No shared validation package between client/server (confirmed deliberate, not an oversight) — Zod schemas are duplicated by hand on each side.
