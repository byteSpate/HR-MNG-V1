# The UI

> **Document status.** Written from the implementation on branch
> `feat/asset-requests-backend` as of 2026-08-18. Part One describes the system
> as it stands; every claim is traceable to a file named beside it. Part Two is
> a record of the UI pass carried out in the August 2026 session — what changed,
> why, and what is still unverified.
>
> Companion documents: [dashboard.md](dashboard.md) for the payload the shell
> renders, [event-logging.md](event-logging.md) for the activity feed.

---

## Part One — How the UI works

### The shape of it

Five roles, one application, one shell.

```text
app/(auth)/…                 login, forgot, reset, change-password
app/(dashboard)/admin/…      SUPER_ADMIN
app/(dashboard)/hr/…         HR_ADMIN
app/(dashboard)/finance/…    FINANCE_OFFICER
app/(dashboard)/manager/…    REPORTING_MANAGER
app/(dashboard)/employee/…   EMPLOYEE
```

The five dashboard groups are **not five applications**. Each group's
`layout.tsx` renders the same `DashboardShell` with a different `nav-config.ts`
and `rootHref`. The route segment (`/hr/assets` vs `/finance/assets`) is a
namespace, not a fork: both mount the same page component, and what differs is
what the server returns to that caller.

Four layers, from the URL inward:

| Layer | Lives in | Job |
| --- | --- | --- |
| Route | `app/(dashboard)/<role>/<page>/page.tsx` | A thin file that mounts one component |
| Page | `components/<feature>/<feature>-page.tsx` | Queries, state, the page's own composition |
| Kit | `components/dashboard/*` | The vocabulary every page is built from |
| Primitives | `components/ui/*` | shadcn/ui, `base-nova` style, neutral base |

A route file that contains layout is a smell — the composition belongs to the
feature component, so `/hr/assets` and `/admin/assets` cannot drift.

### The shell

`components/dashboard/dashboard-shell.tsx`:

- `SidebarProvider` with `--sidebar-width: 236px` overridden **by inline style**,
  not by editing the vendored primitive — the next `shadcn add` would undo that.
- `Sidebar` + `Header`, then `<main>` capped at `max-w-[1220px]`, widening to
  `1600px` at `2xl`.
- Deliberately **not** `SidebarInset`: that renders its own `<main>`, and nesting
  `<main>` is invalid HTML.
- `HelpProvider` wraps everything once, so the help panel exists above the page
  rather than per-page.

### Navigation, and why badges have no literals

`NavItem` in `components/dashboard/types.ts` carries `label`, `href`, `icon` —
**and no `badge`**. Counts arrive in the dashboard payload keyed by `href`:

```ts
badges: {
  "/admin/payroll":    queue.total,
  "/admin/attendance": attendanceBacklog,
  "/admin/assets":     assetQueue,
}
```

The same number feeds the stat card and the nav badge, counted once
(`dashboard.admin.ts:155`). Two sources drift, and the one that drifts is
always the one nobody is looking at.

Icons are referenced **by name**, not by component reference
(`components/dashboard/icons.ts`). The nav config flows from a Server Component
layout into the client `Sidebar` as props, and a function value cannot cross
that boundary; a string key resolved by a lookup table inside the client
component can.

### The page grammar

Nearly every page reads top to bottom in the same order:

```text
PageHeader        kicker · title · sub · optional cta · optional aside
filters           FilterBar, or bare FilterSelects, or nothing
body              PanelTable, or cards, or tabs containing either
footnote          what this page deliberately does not do
```

`PageHeader` (`page-header.tsx`) takes `cta` **and** `onCta`. Until `onCta`
existed the button rendered with no handler, so every page passing `cta` got a
primary action that did nothing. `aside` renders *beside* the cta rather than
instead of it — operating costs needs a month stepper and a "Record a bill"
button at once.

### The record kit — the four states of a list

`components/dashboard/record-kit.tsx` began as `settings/settings-shared.tsx`
for six reference-data panels and moved when the employee directory became its
second consumer. It answers one question: **what does a list of records look
like while it is loading, empty, or broken?**

`PanelTable` holds all four states in one place:

| State | What renders |
| --- | --- |
| Loading | A skeleton on the **same grid template** as the real table, so nothing shifts when data lands |
| Error | An icon, "This list could not be loaded", "Nothing has changed", and a Retry |
| Empty | A title, a body, and an action — supplied by the caller, because empty has more than one cause |
| Rows | `DataTable` |

The empty state takes `emptyTitle` / `emptyBody` / `emptyAction` from the caller
precisely because *a filter that went too narrow* and *a system nobody has used
yet* are different facts and deserve different sentences. `activity-page.tsx`
shows the pattern:

```tsx
emptyTitle={filtersActive ? "Nothing matches" : "Nothing has happened yet"}
```

Before this component existed, every panel rendered a one-row table reading
"Loading…" and nothing at all for empty or failed — which made a dead endpoint
and an empty table look identical.

#### The other kit pieces

- **`PanelAlert`** — a refusal from the server, rendered **verbatim**. The API
  writes its refusals to be read by a person ("This department is still in use
  by 4 employees, 2 announcements and 1 asset"); every count in that sentence is
  information the client does not have, so restating it could only lose it.
- **`PanelNotice`** — a write that *already landed* and changed something
  elsewhere. Separate from `PanelAlert` on purpose: nothing failed, there is
  nothing to retry, so it must not read as an error.
- **`RowActions`** — quiet until hover. Actions used to be two underlined links
  per row with the second permanently red; on a table where every row carries a
  delete, a red word on every line is the loudest thing on screen and the thing
  you least want clicked. Five kinds: `edit`, `delete`, `link` (a real anchor,
  so middle-click works), `custom`, `locked` (a row the server refuses to
  remove, with the reason in a `title`).
- **`ConfirmDialog` vs `ConfirmDeleteDialog`** — kept separate because the
  delete one is red, says "cannot be undone", and carries a bin glyph, none of
  which is true of an action you could simply do again.
- **`Field` / `FormError` / `DialogActions`** — the hint slot below a control is
  where every "this is fixed and here is why" sentence lives, so it belongs to
  the field rather than being a paragraph that follows one. `DialogActions`
  marks both buttons `type="button"` explicitly: inside a `<form>` the default
  is `submit`, which would make Cancel submit and run the primary action twice.

### Colour, and the honest note about it

The app runs **two palettes at once**, and this is worth knowing before editing
anything:

1. **shadcn tokens** — `app/globals.css`, oklch, neutral base, `--radius: 0.45rem`,
   with a `.dark` block defined. Used by `components/ui/*`.
2. **A hand-picked hex palette** — used by everything in `components/dashboard/*`
   and the feature pages.

The dashboard palette is written as Tailwind class strings (`text-[#5F6B7C]`)
rather than raw style objects so Tailwind's scanner still sees the candidates:

```ts
export const TONE = {
  muted:  "text-[#5F6B7C]",   // secondary prose
  line:   "border-[#E4E9EF]", // the hairline everything is drawn with
  danger: "text-[#B03A3A]",   // refusals, destructive actions
  notice: "text-[#8A5E0C]",   // a write that already happened
}
```

Every grey in that set clears WCAG AA against white at the size it is used at.
Two greys were removed for failing: `#7A8698` (3.7:1) and `#A5AFBE` (2.2:1 —
unreadable rather than quiet, now `#6B7789` at 4.5:1).

**Consequence to be aware of:** because the dashboard layer is hex and the
primitives are tokens, the `.dark` block in `globals.css` would only re-theme
half the app. Dark mode is effectively not supported, and adding it means
migrating the hex palette to tokens first.

`Tone` is four values — `green | yellow | red | neutral` — with one mapping
table in `types.ts`, consumed by `Tag`. Tone is chosen **server-side** for
dashboard payloads (`toneFor.aging`, `toneFor.blockers`), so ageing thresholds
live in one place rather than in five components.

### Typography and icons

- Headings `Geist`, body `Inter`, both self-hosted via `next/font/google`.
- **`Noto Sans Bengali`** is loaded deliberately: neither Geist nor Inter carries
  Bengali glyphs, so without it the browser falls back to whatever the OS has —
  three typefaces with three metrics.
- Icons are **remixicon** (`iconLibrary` in `components.json`). Always
  `aria-hidden` when the adjacent text already says it.

### How data reaches a page

```text
useSession()  → access token, in memory only, never localStorage
apiFetch()    → credentials: "include" for the refresh cookie; throws ApiError
useQuery()    → TanStack Query, keyed so mutations can invalidate by prefix
```

Dashboards are an exception worth naming: the server sends **presentation-ready**
payloads — `TableCell[][]`, `DashboardStat[]`, `ChartBar[]` — rather than raw
records. `TableCell` is effectively a wire format:

```ts
type TableCell = {
  text?, sub?, weight?    // a text cell
  tag?, tone?             // a Tag instead
  icon?                   // an AuditEntity name, resolved client-side
  node?                   // the escape hatch: a per-row action button
}
```

The `icon` map (`data-table.tsx:21`) is **deliberately partial**: an entity with
no entry renders no icon, so a new entity added server-side degrades to the old
look instead of to a question-mark box.

### Motion

`tw-animate-css` is imported in `globals.css` and is the only motion library —
the dialogs already used it, so nothing new was added for the announcements
work. The vocabulary in use:

- Entrance: `animate-in fade-in-0 slide-in-from-bottom-1 fill-mode-backwards`,
  300ms. `fill-mode-backwards` matters — without it a delayed card flashes at
  full opacity before its turn.
- Stagger: `Math.min(index, 6) * 40ms`, **capped**, so a long list's last card
  does not wait on the first twenty.
- Hover: a 1–2px lift plus a tinted shadow, on `transition-[…] duration-180
  ease-out`.
- **Every one of them is guarded by `motion-reduce:`**, and the non-motion
  affordance (border, shadow) still answers hover, so nothing carrying meaning
  is lost.

### The rules that keep it honest

These are not style preferences; each one exists because its absence caused a
specific defect in this repo.

1. **Never fake a number.** No synthesised sparklines, no `৳0` for a month
   nobody was paid in, no `0%` for a roster with no working days. A fake number
   is indistinguishable from a real one. `Stat.bars` is *absent* rather than an
   array of zeros.
2. **Loading, empty and broken are three different screens.** Collapsing any two
   of them hides a dead endpoint.
3. **A control that cannot do anything is a bug.** A search box over an endpoint
   with no text search, a status filter the server ignores, a `cta` with no
   handler — all the same defect.
4. **Hide filters while the first page is loading.** A count beside a skeleton
   reads as a real answer.
5. **One count, two consumers.** Never a literal in a nav config.
6. **Say what is not built.** The activity page ends with a sentence stating
   that scheduled reports do not exist, rather than leaving an absence somebody
   reads as a bug.
7. **Never render mock data behind a real-looking chrome.** See Part Two.

### Known rough edges

- `SubpageData` still lives in `types.ts` and is imported by `data-table.tsx`
  for a `Pick<>`, though the mock subpage it was named for is deleted. Harmless,
  misleadingly named.
- `PageHeader`'s `kicker` is an all-caps eyebrow on every page; it repeats the
  section name the sidebar already highlights. Flagged during the session as a
  craft-floor violation, **not** changed — it is app-wide and out of scope for
  the pages being worked.
- Nav badge coverage is uneven: admin has three (`/admin/payroll`,
  `/admin/attendance`, `/admin/assets`) and manager two
  (`/manager/approvals`, `/manager/leave`), but HR has only `/hr/leave` —
  despite HR owning the asset register — Finance only `/finance/expenses`, and
  Employee has `badges: {}`, none at all.
- The nav label still reads **"Reports"** for a page now titled **"Activity"**.
  Renaming a primary nav label is not a silent change; it needs a decision.

---

## Part Two — The UI pass of August 2026

### What was asked, and what shipped

Twelve commits, oldest first. All local on `feat/asset-requests-backend`;
nothing pushed.

| Commit | What |
| --- | --- |
| `0f87a99` | Asset request rows driven by the server-derived `stage`, not `status` |
| `7d7b3d0` | Dashboard: formatted the activity stamp, row icons, the assets badge |
| `fd989be` | **P0** — the finance claims table never rendered the amount |
| `339d959` | HR leave dates given the same voice as the rest |
| `b21fb02` | Named the shift-definition dialog apart from the assignment one |
| `8721b1b` | Deleted the five dead role mock-data files |
| `2430696` | Replaced the fabricated reports page with the real activity log |
| `1e017aa` | Server: severity filter on the activity log |
| `fefe6af` | Activity given one home; the admin panel given a real queue |
| `fab0656` | Confirm before deleting an announcement; use the shared kit |
| `f82e149` | **Redesign** — announcements read as notices, not table rows |
| `913c6a9` | The audience named plainly; icons and motion across announcements |

#### The three that mattered most

**`fd989be` — the amount that was never on screen.** The finance claims table
built its cell as `{ text: money(...), tag: c.currency }`. `CellBody` returns
early on `tag`, so the amount was computed, sent over the wire, and thrown away
on render. A claims table with no amounts. A test existed and asserted the
broken shape — `toEqual({ text: "$80", tag: "USD" })` — encoding the intent
while asserting a cell that never rendered. The test was updated with the
reasoning inline rather than deleted.

**`2430696` — the fabricated reports page.** `/reports` rendered a
`SubpageData` mock: five invented reports owned by four people who do not work
here, under a stat reading *"Data freshness: Live · Synced 4 min ago"*
describing a sync that does not exist. Two real "View all" links on the
dashboard pointed straight into it, so genuine activity led to fabricated
activity. `server/src/modules/reporting/` contains a `.gitkeep` and nothing
else, so the page could not be wired to reports; it was wired to
`GET /api/events`, which is real and already feeds the notification bell.

**`fefe6af` — the admin panel that duplicated the log.** The admin dashboard's
wide table repeated the events log column for column — same headers, same rows,
one labelled "recent" and the other "all". It now answers what a landing page
should: *what is waiting on you*, oldest first, across both approval queues,
matching the shape HR and Finance already use.

### Where the judgement calls landed

- **`activity-page.tsx` does not use `FilterBar`** despite being a filtered
  list. `FilterBar` leads with a search box, and the events endpoint has no text
  search. A search field that cannot search is the same defect as a status
  filter the server ignores, so it uses bare `FilterSelect`s instead.
- **Announcements went from a table to cards.** A table is right when rows are
  compared column by column; announcements are read one at a time, and their
  state (draft / scheduled / published) is the primary fact. State is now
  carried visually — a dashed border for draft, an accent left rule for
  scheduled — rather than by a status column.
- **Motion was built against the local guidance, on request.** Operate mode
  discourages page-load motion outright: *"Product loads into a task; users
  don't want to watch it load."* It was asked for, so it was built, but kept to
  300ms with a capped stagger rather than an orchestrated sequence.
- **Nav labels were not renamed.** "Reports" → "Activity" is a change to a
  primary navigation label, which is on the never-change-silently list.

### What went wrong

Recorded because the failure modes are repeatable, not for atonement.

**Shell-scripting source surgery destroyed a file.** A `node -e` one-liner with
the regex `/\/\*\*[\s\S]*?const whenFormat…/` matched from the *first* `/**` in
`dashboard.admin.ts` and deleted the imports and several card builders. Restored
with `git checkout HEAD --` and redone with the Edit tool. A follow-up `node -e`
splice then mangled a template literal through bash escaping (`what: ,`).
**Rule taken from it: edit source with the editing tool, never with a shell
regex.**

**A refactor was delivered where a redesign was asked for.** The first
announcements pass added shared components and a confirm dialog — real
improvements, and not what was requested. The user's correction ("I ask for
redesign in announcements page, idk what u did") was right, and the actual
redesign followed in `f82e149`.

**Two claims were made and had to be walked back.** That all five dashboards
carried the raw-ISO date bug (only admin did), and that `manager.ts:141-142` was
a defect (it is `YYYY-MM-DD` wire format for `getWeeklySummary`, correct as
written).

**Backend work was planned that already existed.** A full frontend plan was
written around a `availableCountFor` stopgap before discovering that seventeen
commits (`118818d`..`25bd28b`) had already shipped the real `stage` derivation.
Checking the log before planning would have saved the detour.

### What is not verified

**Nothing in this pass has been seen rendered.** This environment has no browser
automation — only `WebFetch`, which returns markdown with no viewport and no
session. Everything visual is reasoned from the code:

- the accent gold `#C79A2E` on scheduled announcement cards
- the dashed draft border
- the 40ms stagger, in motion
- the asset tab underline at narrow widths

What *was* verified on every commit: `next build` compiles, `npm run lint` is
clean, the impeccable detector returns `[]`, and `npm test` passes server-side
(~1470 tests).

### Still open

1. **Two "Approved" asset request rows showed no action buttons** in a
   screenshot. Traced four times — `kind` is `NOT NULL DEFAULT 'NEW_ITEM'`, and
   `onFulfil` / `onAddAsset` / `onMarkOrdered` are all passed at
   `asset-page.tsx:1093-1095`. Unreproduced; a hard reload was requested and
   never reported back.
2. **A production hole, unrelated to the UI:** `AssetCategory.classification` is
   live as `NOT NULL` with no default while the deployed code predates it, so
   `POST /api/assets/categories` 500s until this branch ships.
3. **Nothing is pushed.** Twelve UI commits sit on the local branch.

## Design system (Phase 3, November 2026)

> The rules (which step, size or corner to use for what) are in `DESIGN.md` at the root of the repo.
> This part lists the pieces and what checks them.

**December 2026: one scale for space, corners, heights and shadows.** The app follows Atlassian's
spacing scale. About 600 values off the scale were moved to the nearest step in one pass. What changed
on screen: buttons, fields and lists are all 36 px high (44 px on a touch screen), cards and controls
have a 6 px corner, fields are white, a phone list has lines between rows and no box inside a box, and
labels on number cards go to a second line and are not cut.

One set of named sizes and colors. Pages no longer pick their own.

- **Sizes** (in `app/globals.css` `@theme`): `text-caption` 12, `text-body-sm` 13, `text-body` 14, `text-lead` 15, `text-title-sm` 16, `text-title` 18, `text-heading` 22, `text-display` 28. Nothing is under 12. Four big sizes are for the landing page, sign-in page, clock and 404 only: `text-stat` 32, `text-hero-sm` 40, `text-hero` 60, `text-giant` 80 (`BIG_SCALE` in `lib/design/tokens.ts`).
- **Colors**: 23 names, for example `text-ink`, `text-ink-muted`, `border-line`, `bg-surface-subtle`, `text-danger`. Source of truth: `lib/design/tokens.ts`. A test checks every text and background pair for WCAG AA.
- **Pieces** (`components/ds/`): `Heading` (levels `display`, `page`, `section`, `card`, `label`, `hero`), `Text`, `Icon`, `Img`, `AppDialog` and its frame parts, `Amount`, `ScrollTable`, `LinesList`, `FormRow`. `dialogWidthClass("sm|md|lg|xl")` sets a dialog width.
- **How to add a page**: start from `PageHeader` and the record kit. Use `Heading` for headings, named sizes and colors for everything else. Never write `text-[12px]`, `bg-[#fff]`, a raw `<h1>`, or a raw `<img>`.
- **Enforcement**: ESLint rules (errors) and `npm run check:design` (debt must stay at 0). `node tools/design-areas.mjs [folder]` shows debt per file.
- **Phone rules**: inputs are 16px on a phone, tap targets grow on touch screens (`pointer-coarse:`), tab strips fade the cut-off end and keep the open tab in view.
- **Phone audit**: `npm run audit:mobile` (see `tools/README.txt`).
