# Techno Sales Hub — Revision 2

Status: **approved. Nothing built yet.** Every business question is answered (§17), the six
Opportunity stages in §5.3 are signed off (2026-09-05), and the layout and navigation are
settled (§21, §22). Phase 1 is clear to start.

Written 2026-09-05. This revises `sales-hub-analysis.md` (2026-08-28), which was itself
approved-in-principle but never implemented. **Nothing was built, so nothing has to be
migrated or unpicked.** That is the single luckiest fact about this revision: the changes
below are changes to a plan, not to a running system.

Read `CONTEXT.md` first — sections `## Sales`, `## Weekly Report` and `## Funnel Meeting`.
It is short and it is the vocabulary.

---

## 0. The revision in one page

The first plan had **one module**. This one has **three**, sharing one spine.

| Module | Owns | Answers |
|---|---|---|
| **Techno Sales Hub** | Sales Accounts, Contacts, Communications, Meetings, Minutes, Opportunities, Tasks | *Who are our customers and what deals are live?* |
| **Weekly Report** | Daily work records for Sunday–Thursday, Learning, Documentation, Project work | *What did this employee actually do last week?* |
| **Funnel Meeting** | The Saturday review, management notes, decisions, action items | *What did management decide about it?* |

The rule that makes three modules work instead of three databases:

> **Every business fact has exactly one owner.** The other two modules point at it.
> A meeting date lives in `SalesMeeting` and nowhere else. If the Funnel Meeting changes
> it, it writes to `SalesMeeting` and the audit log records that a funnel meeting did it.

Ten things changed in the Sales Hub itself. Six things are new. Nothing was deleted.

---

## 1. What I understand the revised requirements to say

1. The Sales Hub dashboard becomes **personal first** — my target, my achievement, my
   deals — and stops being only a queue of things to do.
2. Each employee gets a **quarterly target**, and the dashboard shows target against
   achievement, quarter by quarter.
3. An Opportunity is no longer one project with one price. It carries **several products**,
   each with a model, a quantity and a value.
4. An Opportunity gains a **Stage** alongside its Status. Status is the outcome; Stage is
   the position in the process.
5. An Opportunity gains a **Next Step** — the one thing that happens next.
6. Comments on an Opportunity must be a **running history**, not a box that gets overwritten.
7. The **Weekly Report** is a separate module. Sunday to Thursday. Multiple activities per
   account per day. It must not become a second CRM.
8. The **Saturday Funnel Meeting** is a separate module. It reviews last week, records
   management's comments, and changes the real records — never its own copies of them.
9. Nothing gets typed twice. If a meeting exists in the Sales Hub, the Weekly Report
   references it.

---

## 2. Change analysis against the first plan

### 2.1 Keep — unchanged

These were settled in the 28-question session and nothing in the revision touches them.

| Decision | Still valid because |
|---|---|
| **Sales Account**, both words, everywhere | `Account` is still the chart of accounts |
| `User.salesRole` (`SALES_ADMIN` / `SALES_USER`), a JWT claim | Still the only structural change to auth |
| One **Owner** per Sales Account + any number of collaborators | Unchanged by the revision |
| `SalesContact` as a table, with a verification status | Unchanged |
| `SalesCommunication` — call / email / whatsapp / other | **Now doubly load-bearing** — see §8.1. `VISIT` moves out, see M10 |
| `SalesMeeting`, attendees on both sides, optional Opportunity link | The Weekly Report reuses it exactly as §14 and §22 demand |
| Minutes: fixed header, configurable body sections, frozen PDF when sent | Unchanged |
| Lost = a competitor won. Cancelled = nobody won. Both need a reason | The revision restates the same four statuses |
| `BS-OPP-00001` serials from `IdCounter` | Unchanged |
| Active / Inactive / Do Not Contact on the Sales Account | Unchanged |
| Timeline (the story) vs History (field changes) | The Funnel Meeting relies on it |
| The daily reminder cron, derived at run time, deduped against `EmailDispatch` | Now covers action items too. Runs at 00:01, not 08:00 (§24) |
| OEM brand as free text with suggestions | Moves to the line item — see M1 |
| Audit and events reused, never reinvented | §34 and §42 ask for exactly this |
| Software track deferred; only `SalesTrack.NETWORKING` exists | Unchanged |

### 2.2 Modify

| # | Was | Becomes | Why |
|---|---|---|---|
| **M1** | `Opportunity.projectName`, one `oemBrand`, one `model` | `Opportunity.name` + an `OpportunityLine[]` carrying product, model, quantity, value and brand | §4 says an Opportunity may hold several products. One text field cannot |
| **M2** | `OpportunityNote` (remark / customer feedback) | **`SalesComment`**, polymorphic, three kinds, attachable to any sales record | A Sales Account needs its own running list too — labelled **Remarks** there and **Comments** on a deal. §39 also needs management notes on accounts, meetings and projects |
| **M3** | `SalesFollowUp` | **`SalesTask`**, with an `origin` of `SELF` or `FUNNEL_MEETING`, an assigner and a priority | §41 says check for an existing task system before building a second one. There is none in the HR app — but we were about to build one. Building a second beside it is the mistake the requirement warns about |
| **M4** | Dashboard: five actionable rows | A performance strip **above** the same five rows | §1 asks for performance. It also says "useful operationally rather than decorative" — which is what the five rows already are. Both, not either |
| **M5** | `Opportunity.amount` is the only money | `amount` stays the deal value; line values sit beside it as detail | See §5.1 for the rule that stops the two numbers lying to each other |
| **M6** | Four phases | Six | Two new modules |
| **M7** | Opportunity has `status` only | `status` + `stage` + `stageChangedAt` + `closedAt` | §6 and §33. `closedAt` is also what makes quarterly achievement computable |
| **M8** | Nothing recorded a next action on the deal | `nextStep` + `nextStepDueOn` on the Opportunity | §7 |
| **M9** | No targets anywhere | `SalesTarget`: one yearly taka amount per employee, split into quarters with the shortfall carried forward. Changed 2026-09-13; it was one count of deals per quarter | §2 |
| **M10** | A visit was a `SalesCommunication` with `channel = VISIT` | A visit is a **`SalesMeeting`** with `mode = CUSTOMER_SITE`. `VISIT` is removed from `SalesChannel` | OQ2, settled: a visit produces Meeting Minutes. Anything that produces minutes is a meeting, and recording visits in two places is exactly the duplication this revision exists to prevent |

### 2.3 Separate

**Only one thing moves, and it is smaller than it sounds.**

The first plan had no Weekly Report. What it had was `SalesCommunication` — "I called
this account today, here is what was said" — which is the atom the Weekly Report is made
of. The revision does **not** move that row out of the Sales Hub. It stays exactly where
it is, owned by the Sales Hub.

What becomes a separate module is the **weekly view over it**, plus the four kinds of work
the Sales Hub has no home for: Learning, Documentation, Project work and HLD.

So: nothing is removed from the Sales Hub. A new module is added that reads it.

### 2.4 Add

Six new things, in rough order of size:

1. **Weekly Report module** — `WeeklyReport`, `WeeklyActivity`, and a composed weekly view
2. **Funnel Meeting module** — `FunnelMeeting`, plus `SalesComment` rows tagged to it
3. **`OpportunityLine`** — products, models, quantities, values
4. **`OpportunityStage`** — a new enum and two new columns
5. **`SalesTarget`** — yearly targets split into quarters, and computed achievement
6. **`Project`** — internal and client projects, so §18 has something real to point at

---

## 3. What the code says — findings since the first analysis

Five things I checked in the repository for this revision.

### 3.1 There is a dead `Report` table already in the schema

```prisma
model Report {
  id          String   @id @default(uuid())
  employeeId  String
  managerId   String
  content     String     // one text field
  period      String
  submittedAt DateTime @default(now())
}
```

`schema.prisma:985`. **Nothing references it.** No service, no controller, no test, no
client code — I grepped the whole server for `prisma.report` and found nothing. It is a
leftover from the original project spec.

Its shape is one employee, one manager, one period and **one text blob**. That is precisely
the design §19 forbids: *"Do not design the daily report as one large text box containing
everything the employee did."*

**Recommendation (R7):** drop it in the Weekly Report migration. Leaving a dead table with
the right name beside a live one with the same purpose is how a future agent builds against
the wrong one.

### 3.2 There is no `reporting` module, despite `CLAUDE.md`

`server/src/modules/reporting/` contains a single `.gitkeep`. It is an empty scaffold
directory, as is `src/validators/`. `CLAUDE.md` lists `reporting` among the built modules
and simultaneously omits `accounting`, `posting`, `statements`, `depreciation` and
`notification`, which all genuinely exist. That file needs a pass.

### 3.3 There is no target, task or project concept anywhere

I grepped for `target`, `HLD`, `project` and any task/todo table across `src/` and
`prisma/`. Every `target` hit is an announcement audience or an accounting period. There is
no HLD anywhere in the codebase. There is no `Project` model. There is no general task or
reminder table — the closest thing is `SalesFollowUp`, which this plan is about to create.

So §41's instruction — *reuse existing task functionality before building a new system* —
resolves to: **there is nothing to reuse, so build exactly one, and make the funnel
meeting's action items use it.** That is M3.

### 3.4 The company's financial year starts 1 July

```prisma
model FinancialYear {
  startDate DateTime   // 1 Jul, UTC midnight
  endDate   DateTime   // 30 Jun
}
```

So "Q1" is ambiguous in this company in a way it is not in most. Calendar Q1 is
January–March. Financial Q1 is **July–September**. The accounting module already thinks in
financial years. This is a business clarification, not a choice I should make — see **C2**.

### 3.5 Saturday is a working day here

`Shift.weeklyOffDays` is `[5]` in every seed and test. Zero is Sunday, so `[5]` is Friday
and Friday alone. Attendance therefore treats **Saturday as a normal working day**.

The Weekly Report covers Sunday to Thursday. The funnel meeting is on Saturday. That is
coherent — Saturday is the review day, so there is little field activity to report. But it
leaves a real gap: **if an employee visits a customer on a Saturday, the weekly report has
no day to put it on.** See **C7**.

---

## 4. The revised architecture

Three modules. One spine. Three server directories:

```
server/src/modules/
  sales/          # accounts, contacts, communications, meetings, minutes,
                  # opportunities, lines, comments, tasks, targets
  weekly-report/  # weekly reports, daily activities, projects
  funnel/         # funnel meetings, review screen, decisions
```

`sales/` is the only one with no upward dependencies. `weekly-report/` reads `sales/`.
`funnel/` reads both and writes into `sales/` through its services, never straight into
Prisma. That direction is deliberate and it is the whole design:

```
             funnel/          ← decides
            ↙       ↘
  weekly-report/ → sales/     ← records
```

`Project` sits in `weekly-report/` for now. It is a first-class table, so a future project
module can adopt it without a migration. See §8.3.

**Route groups.** The first plan added `/sales` and noted it breaks the documented "five
roles, five route groups" rule. This revision adds `/sales/weekly` and `/sales/funnel`
underneath it rather than two more top-level groups — one nav section, three areas. That
keeps the break to one.

---

## 5. Opportunity, revised

Everything below replaces §4.8 and §4.9 of the first analysis.

```prisma
model Opportunity {
  id                String   @id @default(uuid())
  serial            String   @unique          // BS-OPP-00001
  salesAccountId    String
  meetingId         String?                   // the meeting it came out of
  track             SalesTrack @default(NETWORKING)

  // Was `projectName`. Renamed: §3 calls it the Opportunity Name and the
  // examples are "Routing", "Firewall Upgrade" — not project names.
  name              String

  // The OEM's person handling us. Stays on the Opportunity: it is one
  // relationship per deal, not one per product line.
  oemAccountManager String?

  // The deal value. Nullable on purpose — see the rule below.
  amount            Decimal? @db.Decimal(14, 2)
  // Every deal is in taka (OQ3, settled). The column stays and the UI shows
  // no selector — a control that cannot do anything is a bug, and the enum
  // already exists, so a future USD deal is a UI change and not a migration.
  currency          Currency @default(BDT)
  expectedCloseDate DateTime?

  status            OpportunityStatus @default(ONGOING)
  statusReason      String?            // required for LOST and CANCELLED
  // Set when status leaves ONGOING. This — not updatedAt — is what a
  // quarter's achievement is counted on. See §6.
  closedAt          DateTime?

  stage             OpportunityStage @default(REQUIREMENT_RECEIVED)
  // Stamped on every stage change, so "stuck in OEM Pricing for 40 days"
  // is one indexed comparison rather than a scan of the audit log.
  stageChangedAt    DateTime @default(now())

  nextStep          String?
  nextStepDueOn     DateTime?          // date only, UTC midnight

  // The person running THIS deal — not necessarily the account's Owner.
  // One company can have a firewall deal run by one person and a switching
  // deal run by another. Defaults to the account Owner on create.
  ownerEmployeeId   String
  // Stamped once, when status becomes WON, copied from ownerEmployeeId as it
  // stood that day. Never moves again. This — not ownerEmployeeId — is what
  // a quarter's achievement counts. See §6.
  wonByEmployeeId   String?

  lastActivityAt    DateTime @default(now())
  createdBy         String?
  createdAt         DateTime @default(now())
  updatedAt         DateTime @updatedAt

  lines OpportunityLine[]

  @@index([salesAccountId])
  @@index([status, expectedCloseDate])
  @@index([ownerEmployeeId, status])
  @@index([status, lastActivityAt])
  @@index([status, stage])
  @@index([wonByEmployeeId, closedAt])           // the quarterly achievement query
}
```

**Two owners, and the difference matters** (C3 and OQ4, settled 2026-09-05).

A Sales Account has one **Owner** — the person answerable for the relationship. Each
Opportunity under it has its own **Opportunity Owner** — the person running that particular
deal. They are usually the same person and the form pre-fills it that way, but at a large
company one person may run the firewall deal while another runs the switching deal.

**One rule the service enforces:** an Opportunity Owner must already have access to the
Sales Account — they must be its Owner or one of its assignees. Otherwise a person is made
answerable for a deal they cannot open. Setting an Opportunity Owner who lacks access
offers to add the assignment in the same action rather than failing with a shrug.

### 5.1 Line items — products, models, quantities, values

```prisma
model OpportunityLine {
  id            String   @id @default(uuid())
  opportunityId String
  // Free text, with suggestions from prior values — the same treatment
  // decision 16 gave the OEM brand, for the same reason.
  product       String
  oemBrand      String?
  model         String?
  quantity      Int?
  unitValue     Decimal? @db.Decimal(14, 2)
  lineValue     Decimal? @db.Decimal(14, 2)
  // The profit on this product, as a percent of lineValue, -100 to 100 (C10).
  marginPercent Decimal? @db.Decimal(5, 2)
  note          String?
  order         Int      @default(0)

  @@index([opportunityId, order])
}
```

**The money rule.** Two numbers that can disagree is a defect waiting to happen, and UI
rule 1 in `docs/features/ui.md` exists because faking one caused a real one here. So:

- `Opportunity.amount` is **the** deal value. It is what the dashboard, the funnel and the
  quarterly achievement all read. Nothing else.
- Line values are optional detail. They are shown, and their sum is shown beside them.
- The two are **never silently synchronised**. If they differ, the UI says so plainly and
  offers one button: *set deal value to line total*. A person presses it.
- A line with no value is shown as unpriced, never as `৳0`, and is not summed as zero.
- An Opportunity with no `amount` is unpriced and is **excluded** from a total, with the
  excluded count stated beside the total.

`quantity` is nullable because §4 says quantity applies "for each relevant product" — some
lines are services, not units.

**The margin rule** (C10, settled 2026-09-13). Margin is typed **per product**, as a
percentage of that product's Total price (`lineValue`). A negative percentage is a product
sold at a loss.

- The taka figure is worked out when read (`server/src/modules/sales/sales.margin.ts`),
  never stored, so it follows the price when the price changes.
- No Total price, or no percentage, means **no margin yet**, never ৳0. Total price is never
  calculated from quantity and price per unit, so a margin needs a Total price typed in.
- A deal's margin is its products' margins added up. The deal has no margin field of its
  own; one was added and removed on 2026-09-13, before any data used it.
- Totals (the account's *Margin won*, the overview's two margin tiles) count **won deals
  only**, and name what they left out: products with no margin yet, and won deals with no
  products at all.
- Anyone who works the deal sees and edits its margins. The account total is shown only to
  the people who work the account (`GET /api/sales/accounts/:id/margin`), the same people
  who see its deals.

### 5.2 Status versus Stage — the concepts

Answering §33.1 to §33.3 directly.

**Status** answers: *did we get it?* It is the outcome. Four values, all of which the first
plan already has and none of which change:

`ONGOING` · `WON` · `LOST` · `CANCELLED`

**Stage** answers: *how far along is it, and who are we waiting on?* It only means anything
while the Status is `ONGOING`.

**Why both are needed, in one sentence:** without Stage, `ONGOING` is a single bucket
holding a customer's passing remark and a deal that is signed but unbilled, and no report
can tell them apart.

Concretely, three questions that Status alone cannot answer and Stage can:

1. *How much value is sitting at quotation stage right now?* — the actual funnel number.
2. *Which deals have been waiting on an OEM for over three weeks?* — a chase list.
3. *At which stage do we lose deals?* — the only loss statistic that ever changes behaviour.

Question 3 is why §33.8 matters, and why the answer below is "freeze it, don't clear it".

### 5.3 Recommended Stage model

Six stages. Each one is defined by **who the deal is waiting on**, because that is what
makes a stage actionable rather than decorative.

```prisma
enum OpportunityStage {
  REQUIREMENT_RECEIVED   // Waiting on us to start. The customer has told us what
                         // they need and nothing has been worked out yet.
  SOLUTION_DESIGN        // Waiting on us. Working out what to propose — sizing,
                         // topology, the HLD if one is being written.
  OEM_PRICING            // Waiting on the OEM. Price, availability, special bid.
                         // We cannot quote until this comes back.
  QUOTATION_SUBMITTED    // Waiting on the customer. They have our number.
  NEGOTIATION            // Both sides. They came back; commercial back-and-forth.
  AWAITING_DECISION      // Waiting on the customer. Nothing left for us to do
                         // but chase — their board, their budget, their timing.
}
```

**Why not the longer list in §6.** The examples there include *Requirement Analysis*,
*Customer Review* and *Closing*. I folded them:

- *Requirement Analysis* and *Solution Preparation* are one activity in this business — the
  same engineer, the same week. Two stages would be two clicks recording one fact.
- *Customer Review* and *Awaiting Decision* both mean the ball is in their court. From our
  side there is no difference in what we do about it.
- *Closing* is not a stage. It is `status = WON`. Having it in both places is exactly the
  "two different status systems" §5 warns against.

**Should Stage be Admin-configurable?** §33.5. **Recommendation: no, not in version one.**
Three reasons:

1. Funnel reports need stable buckets. A configurable list means "value at quotation stage"
   changes meaning when someone edits the list, and last quarter's chart silently rewrites.
2. The schema has no settings table at all today. The minutes template introduces the first
   one. A second configurable list doubles a brand-new pattern before it has been used once.
3. The list is not yet agreed. Making it editable is a way of avoiding the decision, and
   the cost lands later, on whoever tries to report on it.

The stage list is an enum. Changing it is a migration, and a migration is the honest cost of
changing what a report means. Revisit after two quarters of real data.

**Which transitions are allowed?** §33.7. **Any stage to any stage, in both directions.**
Deals genuinely go backwards — the customer changes the requirement after we have quoted,
and the deal returns to Solution Design. A forward-only ladder would make people either lie
or stop updating it. What is enforced instead:

- Every change writes an audit entry with before and after.
- `stageChangedAt` is stamped, so time-in-stage is real.
- A stage change on a closed Opportunity is refused. Reopen it first.

**Must an Ongoing Opportunity always have a Stage?** §33.7. **Yes.** It defaults to
`REQUIREMENT_RECEIVED` on create and is never null. An Opportunity exists because a
requirement was found — that is what created it.

**What happens to Stage after Win / Loss / Cancellation?** §33.8. **It freezes at whatever
it was.** It is not cleared and not set to a terminal value. "Lost at Negotiation" and
"Lost at OEM Pricing" are different businesses, and the second one is usually a pricing
problem you can fix. Clearing the field would throw that away permanently. The UI shows it
as *Lost — at Negotiation*, past tense.

**How are Stage changes audited?** §33.6. Through `writeAudit`, like every other field, as
an `OPPORTUNITY` / `UPDATE` entry with `before: { stage }` and `after: { stage }`. A stage
change also emits `sales.opportunity.stage_changed` onto the Timeline, because a stage
change is a story, not just a field edit. Both, for the reason decision 10 settled: History
is field changes, Timeline is what happened.

### 5.4 Next Step

Two columns on the Opportunity: `nextStep` (free text) and `nextStepDueOn` (a date).

**Not an enum.** The examples in §7 span "call customer", "submit HLD" and "wait for
customer feedback" — three different kinds of thing. An enum would be wrong within a month.

**Not its own table.** A Next Step is *the current intention*, and there is exactly one at a
time. The history of previous next steps is already in the audit log, which is what §45
asks for ("what was the previous Next Step?").

**Where it differs from a task:** the Next Step is a note on the deal. A `SalesTask` is a
thing with an owner and a reminder. Setting a Next Step may optionally create a task, and
the UI offers that as a checkbox, unticked by default, and the task goes to whoever ticks it
(§24). Not every next step deserves a reminder email.

### 5.5 Comments — one polymorphic table

Replaces `OpportunityNote`. Answering §8 and §39 together.

**Both a Sales Account and an Opportunity carry a running list of their own** (settled
2026-09-05), and the business calls them different things: a deal has **Comments**, an
account has **Remarks**. Same table, same behaviour, two labels.

That forced one rename. The ordinary kind was called `REMARK`, which would have meant two
things at once — the kind of a comment, and the name of the account panel. It is now
`GENERAL`, and the word *Remark* is free to mean exactly one thing in the interface.

```prisma
enum SalesCommentKind {
  GENERAL            // the employee's own words. Shown as "Comments" on an
                     // Opportunity and "Remarks" on a Sales Account.
  CUSTOMER_FEEDBACK  // what the customer said
  MANAGEMENT_NOTE    // written by management, usually in a funnel meeting
}

model SalesComment {
  id       String @id @default(uuid())
  // Polymorphic, exactly as AuditLog and Event are.
  // "SALES_ACCOUNT" | "OPPORTUNITY" | "SALES_MEETING" | "SALES_TASK"
  //   | "PROJECT" | "WEEKLY_REPORT"
  entity   String
  entityId String
  kind     SalesCommentKind
  body     String

  authorEmployeeId String
  // Set when the comment was written during a Saturday review. This is what
  // makes "what did management say about this deal last week" one query.
  funnelMeetingId  String?

  createdAt DateTime @default(now())
  updatedAt DateTime @updatedAt

  @@index([entity, entityId, createdAt])
  @@index([funnelMeetingId, createdAt])
}
```

**Answering §8's question directly:** multiple chronological entries, *and* they appear on
the Timeline. Not a single editable field. An author may correct their own comment and that
correction is audited; writing a new comment never destroys an old one. §39's "do not simply
overwrite the previous week's comment every Saturday" is structurally impossible here.

**Where each list appears:**

| Page | Panel label | Kinds shown | Who may write |
|---|---|---|---|
| Sales Account | **Remarks** | `GENERAL`, `MANAGEMENT_NOTE` | anyone with access to the account; management notes are admin-only |
| Opportunity | **Comments** | all three | same |
| Meeting | Notes | `GENERAL`, `MANAGEMENT_NOTE` | same |
| Project | Notes | `GENERAL`, `MANAGEMENT_NOTE` | same |

`CUSTOMER_FEEDBACK` is offered only on an Opportunity, because feedback is always about a
specific deal. Nothing prevents the row existing elsewhere — the table is polymorphic — but
no form creates one, which is the honest way to say "not yet needed".

**One rule worth stating now, because it is the kind of thing that gets "tidied" later:**
the account panel says *Remarks* and the deal panel says *Comments*, and they must not be
made consistent with each other. That is the business's own vocabulary, and renaming a
primary label is a decision rather than a commit — the standing rule in
`docs/features/ui.md`.

---

## 6. Targets and achievement

> **Changed 2026-09-13.** A target used to be a quarterly count of deals (C1). It is now a
> **yearly amount of deal value in taka**, split into quarters, with a shortfall carried
> forward (C9). This section describes what is built. The old reading survives only as C1
> in §17.

The quarters are still **calendar quarters**: January to March is Q1 (C2, settled
2026-09-05).

That decision is worth a sentence, because it is a deliberate mismatch: the ledger runs on
a financial year starting 1 July, and sales does not. Anything that ever puts a sales figure
beside an accounting figure has to say which year it means. The column is named
`calendarYear` so nobody has to guess.

```prisma
model SalesTarget {
  id           String  @id @default(uuid())
  employeeId   String
  // Calendar, not financial. Named so it cannot be mistaken for the ledger's
  // year, which starts in July.
  calendarYear Int
  // Taka of deal value to win in the year.
  amount       Decimal @db.Decimal(14, 2)
  // 1-4. Somebody who joins in July starts in Q3 and is not measured
  // against the quarters before they arrived.
  startQuarter Int     @default(1)
  note         String?
  setBy        String?
  createdAt    DateTime @default(now())
  updatedAt    DateTime @updatedAt

  @@unique([employeeId, calendarYear])
  @@index([calendarYear])
}
```

One row per person per year, set by a Sales Admin (§11). Absent means no target was set:
the page shows *Not set*, never a target of ৳0.

**How each quarter's target is worked out.** Never stored; computed in
`server/src/modules/sales/target.plan.ts` every time it is read.

1. **Share** = the yearly amount divided by the quarters from `startQuarter` to Q4. Each
   share is rounded down to the paisa and Q4 takes what is left, so the shares always add
   up to exactly the yearly amount.
2. **A quarter's target** = its share plus the **shortfall carried** from the quarter before.
3. A shortfall is carried **only once its quarter has ended**. The quarter after the current
   one shows its share and "plus any shortfall", because the current shortfall is not a
   fact yet.
4. **Extra carries nothing.** Winning more than a quarter's target never lowers the next
   one. It counts towards the year only.
5. **The Q4 shortfall stops at the year end.** Each year starts fresh.
6. **The team** is each person's plan worked out first, then added up. Carrying is per
   person: one person's extra never covers another's shortfall.

Example: a yearly target of ৳40L from Q1. Q1 wins ৳13L (ahead by ৳3L). Q2 wins ৳7L (short by
৳3L). Q3's target is ৳10L + ৳3L = ৳13L.

Changing the amount or the start quarter reworks every quarter from the new numbers. The
audit log keeps the old and new values.

**Achievement is computed, never stored.** It is the value of the Opportunities where
`wonByEmployeeId` is the person, `status` is `WON`, and `closedAt` falls inside the quarter,
in office-local time. A won deal with no price adds nothing to the value; it is counted and
named beside it ("1 with no price yet"), never summed as ৳0. The number of deals won is
shown too, as its own tile.

That is what `wonByEmployeeId`, `closedAt` and their index exist for.

**Credit is per deal, and it is frozen** (C3, settled 2026-09-05). Two decisions in one:

1. The deal is credited to whoever was running **that deal**, not to whoever owns the
   account. If Rahim runs the firewall deal at Karim's account and wins it, Rahim closed a
   deal.
2. Credit is stamped at the moment of winning and never moves. Handing an account over next
   year changes who works it from then on; it does not rewrite who closed what last March.

A target is a personal scoreboard, and a scoreboard that rewrites itself when someone
reorganises the team is a scoreboard nobody trusts.

**An unpriced won deal** adds nothing to the value measured against the target. That is the
cost of measuring money: a deal nobody has priced cannot count towards a taka target. The
page names such deals rather than hiding them, so the fix (type the price) is obvious.

Two consequences remain:

1. **Reopening a won deal moves a past quarter's figure**, and through the carry, the
   targets of the quarters after it. Decision 18 allows reopening. Because achievement is
   live rather than snapshotted, the numbers move, and the audit log explains why. Freezing
   them at quarter end would hide a correction, which is worse. Accepted, and stated on the
   page under the quarter table.
2. **Who gets credited for a deal is settled** (C3): the person who ran *that deal*, stamped
   at the moment of winning and never moved afterwards.

---

## 7. The revised dashboard

Two bands. The performance band is new; the five action rows are the ones already agreed.

### Band 1: my quarter and year

Changed 2026-09-13 with C9 and C10. The page titles it "My quarter and year". The tiles sit
in three labelled groups, each tile with an icon (§23):

| Group | Tile | Source |
|---|---|---|
| This quarter | Quarterly Target | this quarter's target from §6 (share plus carry), or *Not set* |
| This quarter | Quarterly Achievement | value won this quarter; unpriced wins named, not summed |
| This quarter | Deals Won | count of deals won this quarter |
| This quarter | Against Target | percent of the quarter's target, and short by / ahead by. Only with a target |
| This quarter | Margin Won | product margins on deals won this quarter (§5.1) |
| This year | Yearly Target | the yearly amount, or *Not set* |
| This year | Yearly Achievement | value won this year, and its percent of the yearly target |
| This year | Yearly Margin | product margins on deals won this year |
| Pipeline | Ongoing | count, and value excluding unpriced |
| Pipeline | Lost | count, this quarter |
| Pipeline | Cancelled | count, this quarter |
| Pipeline | Total Opportunities | count, all time |
| Pipeline | Accounts Worked On | see the definition below |

That is 12 tiles, and 13 once a target is set. The team view puts "Team" in front of the
labels.

Then the quarter table: **Quarter / Target / Won / Result / Deals**. The target cell shows
any amount carried in, or "plus any shortfall" while the quarter before is still running.
Result says *short by*, *ahead by* or *to go*. A quarter with no target shows a dash; a
quarter that has not started shows dashes for Won and Deals.

**"Accounts worked on"** (C4, settled 2026-09-05): the number of distinct Sales Accounts I
recorded activity against in the period — a communication, a meeting, or an opportunity
change. *Worked on* is an action, so it is counted from actions and not from assignments.
An account assigned to me that I never touched does not count.

Shown as **this quarter, with the all-time figure beside it in smaller type.** One number
tells you how busy the quarter was; the other tells you how wide the person's experience
is. Neither answers the other's question, and both are one query.

### Band 2 — what needs doing

Unchanged from the first plan, and this is the half that makes the page operational rather
than decorative:

| Row | Query |
|---|---|
| Meetings today and this week | `SalesMeeting` SCHEDULED in range |
| Tasks due or overdue | `SalesTask` PENDING with `dueOn <= today` |
| Opportunities closing in 30 days | ONGOING with `expectedCloseDate` in range |
| Accounts with no verified contact | no `SalesContact` at VERIFIED |
| Opportunities quiet for 30+ days | ONGOING with `lastActivityAt` older than 30 days |

One row is added to Band 2 by this revision:

| Deals stuck in one stage for 21+ days | ONGOING with `stageChangedAt` older than 21 days |

That row is the reason Stage is worth having at all.

### The admin view

Same two bands, with a person selector and an "everyone" roll-up. A Sales Admin's default
view is the team; each row names the employee. The server sends presentation-ready payloads
(`TableCell[][]`, `DashboardStat[]`) and picks the tone, as the house pattern requires.

---

## 8. The Weekly Report module

### 8.1 The composition rule — the most important paragraph in this document

The Weekly Report is **mostly a view, partly a table**.

Work the Sales Hub already records appears in the week automatically. The employee does not
re-enter it. Work the Sales Hub has no home for gets its own row.

| Activity type from §20 | Where the fact actually lives | Weekly Report does |
|---|---|---|
| Customer Call | `SalesCommunication` (channel `CALL`) | shows it |
| Email / Text | `SalesCommunication` (channel `EMAIL`) | shows it |
| Visit | `SalesMeeting` (mode `CUSTOMER_SITE`) | shows it — a visit is a meeting, see M10 |
| Meeting | `SalesMeeting` | shows it — date, status and account all read from the source |
| Requirement received / updated | `Opportunity` created or changed | shows it |
| Project work | **`WeeklyActivity`** | owns it |
| HLD | **`WeeklyActivity`** | owns it |
| Documentation / mail work | **`WeeklyActivity`** | owns it |
| Learning | **`WeeklyActivity`** | owns it |

**One entry point, correct destination.** The weekly report page has a single *Add activity*
button. What it writes depends on what you pick:

1. Pick **Customer Call** → it writes a `SalesCommunication`. The call appears in the Sales
   Account's Timeline, because that is where a call belongs.
2. Pick **Meeting** → it opens the Sales Hub meeting form. One meeting, one record, one
   calendar entry, one reminder.
3. Pick **Requirement** → it opens the Opportunity form, pre-filled with the account.
4. Pick **Learning** → it writes a `WeeklyActivity`, and nothing else in the system changes.

This is the answer to §26 and §27. The employee enters a fact once, in a form that happens
to be on the weekly report page, and the fact goes where it belongs.

**Rejected alternative:** derive the entire report and have no table at all. It fails because
Learning, Documentation and Project work have nowhere to live, and because §19's structure
needs an explicit per-day row for them.

**Also rejected:** give the Weekly Report its own meeting and account tables. That is the
second CRM §46 forbids.

### 8.2 Data model

```prisma
enum WeeklyReportStatus {
  DRAFT
  SUBMITTED
}

model WeeklyReport {
  id         String @id @default(uuid())
  employeeId String
  // The Sunday of the week, date-only at UTC midnight — the house convention
  // that leave and attendance already follow.
  weekStart  DateTime
  status     WeeklyReportStatus @default(DRAFT)
  summary    String?            // the employee's own note on the week

  submittedAt DateTime?
  // The rendered PDF, frozen on submit. Same treatment decision 27 gave the
  // meeting minutes, for the same reason: what management read must not
  // change under them.
  pdfPublicId String?

  createdAt DateTime @default(now())
  updatedAt DateTime @updatedAt

  activities WeeklyActivity[]

  @@unique([employeeId, weekStart])
  @@index([weekStart, status])
  @@index([employeeId, weekStart])
}

enum WeeklyActivityKind {
  PROJECT_WORK
  HLD
  DOCUMENTATION
  LEARNING
  OTHER
}

model WeeklyActivity {
  id             String   @id @default(uuid())
  weeklyReportId String
  // Date-only. Must fall inside the report's Sunday-Thursday window.
  activityDate   DateTime
  kind           WeeklyActivityKind

  // All optional links. Nothing here copies a name, a date or a status —
  // it stores an id and reads the source.
  salesAccountId String?
  opportunityId  String?
  projectId      String?

  summary String            // one line, required
  details String?
  createdBy String?
  createdAt DateTime @default(now())
  updatedAt DateTime @updatedAt

  @@index([weeklyReportId, activityDate])
  @@index([salesAccountId, activityDate])
  @@index([projectId, activityDate])
}
```

`WeeklyReport` rows are created lazily — the first time an employee opens the week, or the
first time they add anything to it. There is no job creating empty reports for everyone.

**Submitting freezes the PDF, not the data.** The underlying communications, meetings and
opportunities stay live and editable, because they are the business record. What management
read on Saturday is preserved as a rendered PDF, exactly as a sent minutes document is.
This resolves the tension between "one source of truth" and "management needs a fixed copy"
without duplicating a single field.

### 8.3 Projects

§18 needs project work to point at something. Nothing in the schema is a project.

```prisma
enum ProjectKind {
  INTERNAL   // ours
  CLIENT     // received from a Sales Account
}

enum ProjectStatus {
  ACTIVE
  ON_HOLD
  COMPLETED
  CANCELLED
}

model Project {
  id             String @id @default(uuid())
  name           String
  kind           ProjectKind
  // Required when kind is CLIENT, enforced in the service.
  salesAccountId String?
  // The deal it came from, when there was one.
  opportunityId  String?
  status         ProjectStatus @default(ACTIVE)
  description    String?
  createdBy      String?
  createdAt      DateTime @default(now())
  updatedAt      DateTime @updatedAt

  @@index([kind, status])
  @@index([salesAccountId])
}
```

**Who creates projects.** A Sales Admin. Employees select from the list. If any employee can
create one ad hoc, "Rising Group Firewall" exists three times inside a month and no report
about it means anything.

**A won deal is not automatically a project.** A `WON` Opportunity offers a one-click
*create project from this* that carries the account and opportunity links across. It does not
happen by itself, because not every won deal is a project and the ones that are do not
always start when the deal closes.

This table lives in `weekly-report/` today. It is deliberately not named `SalesProject`,
because internal projects have nothing to do with sales, and a future project module should
be able to adopt this table without a rename.

### 8.4 The employee's week

One page. Five day columns, Sunday to Thursday. Each column shows, in order:

1. Meetings that day, read from `SalesMeeting`, with their real status
2. Communications that day, grouped by Sales Account
3. Opportunities created or changed that day
4. Tasks completed that day
5. This report's own activities — project work, HLD, documentation, learning

Accounts group the first three, so a day with three accounts reads as three blocks, which is
what §19 and §20 ask for. Multiple activities per account per day are the normal case, not a
special one.

A weekly summary box at the top. A *Submit* button that freezes the PDF. After submitting,
the employee can still see everything; adding a new activity to a submitted week reopens it
to `DRAFT` and the old PDF is kept, so the change is visible rather than silent.

### 8.5 The administrative view

Filters, per §29, and only ones that do something:

Employee · Week · Sales Account · Activity type · Project · Opportunity · Status
(draft or submitted)

Deliberately **not** included: a free-text search box, because no endpoint here does text
search, and a control that cannot do anything is a bug (UI rule 3).

### 8.6 The PDF

`utils/pdf.ts`, the shared puppeteer browser, `src/templates/brand/` for the letterhead —
the same path payslips, attendance reports and expense reports already use. A new
`weekly-report.html` template beside them.

Layout: employee block, week range, then one section per day, then the week's totals.
Empty days are printed as empty rather than omitted, so a five-day page is always a
five-day page.

---

## 9. The Saturday Funnel Meeting

### 9.1 What it is, and what it must never become

It is a **review and decision layer**. It owns exactly two kinds of new fact:

1. Management's comments — `SalesComment` rows with `kind = MANAGEMENT_NOTE`
2. The record that a review happened, when, and who was there

Everything else it touches belongs to another table, and it writes to that table.

### 9.2 Data model

```prisma
enum FunnelMeetingStatus {
  SCHEDULED
  IN_PROGRESS
  COMPLETED
}

model FunnelMeeting {
  id        String @id @default(uuid())
  // The Sunday of the week being reviewed. One review per week.
  weekStart DateTime @unique
  // The Saturday it was actually held on.
  heldOn    DateTime
  status    FunnelMeetingStatus @default(SCHEDULED)
  notes     String?

  conductedBy String?
  createdAt   DateTime @default(now())
  updatedAt   DateTime @updatedAt

  attendees FunnelMeetingAttendee[]

  @@index([heldOn])
}

model FunnelMeetingAttendee {
  id              String @id @default(uuid())
  funnelMeetingId String
  employeeId      String

  @@unique([funnelMeetingId, employeeId])
}
```

Two tables. That is the entire module's own storage. Everything else it shows is a query
and everything else it changes is somebody else's row.

### 9.3 How last week's data is retrieved — §48.1 to §48.3

The review screen for `weekStart = S` runs a fixed set of range queries. Nothing is copied
into the funnel meeting, and no summary number is ever typed by a person:

| Panel | Query |
|---|---|
| Accounts contacted | distinct `salesAccountId` on `SalesCommunication` with `occurredAt` in the week |
| Meetings held | `SalesMeeting` COMPLETED in the week |
| Meetings scheduled | `SalesMeeting` SCHEDULED with `scheduledAt` after the week |
| Requirements received | `Opportunity` with `createdAt` in the week |
| Opportunities worked on | `Opportunity` with `lastActivityAt` in the week |
| Weekly report activity | `WeeklyActivity` in the week, by employee |
| Tasks completed / still open | `SalesTask` |
| Previous management notes | `SalesComment` with `kind = MANAGEMENT_NOTE`, by entity |

§43's example — *"8 accounts contacted, 3 meetings, 2 requirements, 4 opportunities
updated"* — is eight counts from that table, per employee, and every one of them drills
through to the real rows.

### 9.4 Changes made during the meeting — §40, §42, §48.8, §48.9

The mechanism is one line, and it needs **no new schema**:

```ts
// Inside the funnel module, calling the sales service — never Prisma directly.
await updateOpportunity(tx, id, { expectedCloseDate: newDate }, {
  actor,
  note: `Funnel meeting ${format(meeting.heldOn)}`,
})
```

`AuditLog.note` is an existing nullable column. `writeAudit` already carries it. So a change
made in the Saturday review produces exactly one audit row, on the authoritative record,
carrying before, after, who, when — and a note saying where the decision came from.

`§42`'s worked example, end to end:

| Field | Value |
|---|---|
| entity | `OPPORTUNITY` |
| entityId | the opportunity's id |
| action | `UPDATE` |
| before | `{ "expectedCloseDate": "2026-09-15" }` |
| after | `{ "expectedCloseDate": "2026-09-30" }` |
| changedBy | the manager's user id |
| changedAt | the timestamp |
| note | `Funnel meeting 5 Sep 2026` |

There is **no closing date stored on the funnel meeting**. There is one closing date in the
system and the funnel meeting changed it.

### 9.5 Action items — §41, §48.6, §48.7

§41 asks whether existing task or reminder functionality can be reused. I checked: **there
is none in the HR application.** The nearest thing is `SalesFollowUp`, which this plan is
about to create.

So the answer is not "build a new one" and not "reuse an old one" — it is **build exactly
one and let both use it.** That is M3:

```prisma
enum SalesTaskOrigin {
  SELF            // the employee planned it — the old "Follow-up"
  FUNNEL_MEETING  // management assigned it — an "Action Item"
}

enum SalesTaskPriority { LOW  NORMAL  HIGH }

enum SalesTaskStatus { PENDING  DONE  CANCELLED }

model SalesTask {
  id     String @id @default(uuid())
  origin SalesTaskOrigin @default(SELF)

  // What it is about. All optional, at least one required by the service.
  salesAccountId String?
  opportunityId  String?
  meetingId      String?
  projectId      String?
  // Set when it came out of a Saturday review.
  funnelMeetingId String?

  title  String
  detail String?
  dueOn  DateTime          // date only, UTC midnight
  priority SalesTaskPriority @default(NORMAL)

  assignedToEmployeeId String
  assignedByEmployeeId String?

  status      SalesTaskStatus @default(PENDING)
  outcome     String?
  completedAt DateTime?
  completedBy String?

  createdAt DateTime @default(now())
  updatedAt DateTime @updatedAt

  @@index([status, dueOn])
  @@index([assignedToEmployeeId, status, dueOn])
  @@index([funnelMeetingId])
  @@index([salesAccountId, status])
}
```

One table, two words in the interface. A row with `origin = SELF` is called a **Follow-up**
— you set it yourself. A row with `origin = FUNNEL_MEETING` is called an **Action Item** —
management gave it to you. They are socially different and mechanically identical, and one
reminder job covers both.

Decision 21 survives: completing a follow-up offers the next one with today + 15 days
pre-filled, and the interval is chosen per task, never stored as a company setting.

### 9.6 History — §45, §48.5, §48.10

Everything §45 asks for is answerable without a single new table:

| Question | Answered by |
|---|---|
| What did management say about this deal last week? | `SalesComment` where entity/entityId, `funnelMeetingId` set |
| What action was assigned? | `SalesTask` where `funnelMeetingId` |
| Was it completed? | that task's `status` and `completedAt` |
| Was the closing date changed? | `AuditLog` for the opportunity, `note` naming the meeting |
| What was the previous Next Step? | `AuditLog` before/after on `nextStep` |
| Which opportunities come up every week? | count of `SalesComment` grouped by entityId |
| What changed between two funnel meetings? | `AuditLog` between the two `heldOn` dates |

The last row is worth a screen of its own: *changes since last Saturday*, built from the
audit log alone. It is the cheapest useful thing in this module.

### 9.7 The review screen — §44, §48.14

One page per funnel meeting, three tabs:

1. **Opportunities** — every ONGOING opportunity, grouped by stage, showing account, name,
   line summary, value, stage, days in stage, expected close, owner, next step, last week's
   activity, and the last management note. Each row expands in place to add a comment,
   change the stage, move the date, set the next step, or create an action item. **Every one
   of those controls writes to the authoritative record.**
2. **By employee** — §43's summary counts, per person, each drilling through.
3. **Action items** — what was assigned last week, and what happened to it. This tab is the
   reason to hold the meeting rather than a reason to have held it.

Explicitly not built: a grid that looks like the spreadsheet. §44 says so, and the record kit
already owns what a list of records looks like.

---

## 10. Who owns which fact

The integration map, in one table. This is the contract between the three modules.

| Fact | Owner | Weekly Report | Funnel Meeting |
|---|---|---|---|
| Company name and details | `SalesAccount` | reads | reads |
| A call, an email, a visit | `SalesCommunication` | **writes** and reads | reads |
| A meeting, its date and status | `SalesMeeting` | reads, links | reads, **may change the date** |
| Minutes | `SalesMeetingMinutes` | reads | reads |
| Deal, value, status, stage, next step | `Opportunity` | reads, may create | reads, **may change** |
| Products, models, quantities | `OpportunityLine` | reads | reads |
| Remarks, feedback, management notes | `SalesComment` | reads | **writes** |
| Follow-ups and action items | `SalesTask` | reads | **writes** |
| Projects | `Project` | **writes** | reads |
| Learning, HLD, documentation | `WeeklyActivity` | **owns** | reads |
| Quarterly targets | `SalesTarget` | — | reads |
| The review itself | `FunnelMeeting` | — | **owns** |

**Changed on 2027-01-02.** The next step of an Opportunity is now a `SalesTask` (`Opportunity.nextStepTaskId`),
so the Opportunity page, the Funnel and Tasks show one job. What the customer needs is one `SalesChallenge`,
shown on the account, the Opportunity and the Funnel. The page editors are shared, in
`client/components/sales/shared/deal-facts.tsx`. A task or log is deleted softly (`deletedAt`), and every
reader must leave those rows out.

Read the "writes" cells: three modules, and every fact has exactly one of them.

---

## 11. Permissions

`salesRole` from the first plan is unchanged. What is new is who can do the new things.

| Action | SALES_USER | SALES_ADMIN | REPORTING_MANAGER | SUPER_ADMIN |
|---|---|---|---|---|
| See my dashboard | ✅ | ✅ | — | ✅ |
| See anyone's dashboard | — | ✅ | direct reports | ✅ |
| Set a quarterly target | — | ✅ | — | ✅ |
| See my own target | ✅ | ✅ | — | ✅ |
| Create / edit an Opportunity | assigned accounts | ✅ all | — | ✅ |
| Change Stage or Next Step | assigned accounts | ✅ all | — | ✅ |
| Write a GENERAL comment or remark | ✅ | ✅ | — | ✅ |
| Write CUSTOMER_FEEDBACK on a deal | ✅ | ✅ | — | ✅ |
| Write a MANAGEMENT_NOTE | — | ✅ | — | ✅ |
| Write my weekly report | ✅ | ✅ | — | ✅ |
| Read someone's weekly report | — | ✅ sales team | direct reports | ✅ |
| Submit my weekly report | ✅ | ✅ | — | ✅ |
| Download a weekly report PDF | own | ✅ | direct reports | ✅ |
| Create / conduct a funnel meeting | — | ✅ | — | ✅ |
| Read a past funnel meeting | own items only | ✅ | direct reports | ✅ |
| Assign an action item to someone else | — | ✅ | — | ✅ |
| Complete an action item | if assigned to me | ✅ | — | ✅ |
| Create a Project | — | ✅ | — | ✅ |

**§48.12 — what employees see after the meeting.** Their own action items, and the
management notes written against records they are assigned to. Not the whole review, and
not other people's numbers. A manager's comment about your deal is addressed to you; the
team roll-up is not.

Two points needing confirmation: whether `REPORTING_MANAGER` should reach weekly reports
without a `salesRole` (I have said yes, via `Employee.reportingManagerId`, which exists),
and whether `HR_ADMIN` should see weekly reports at all (I have said no). See **C6**.

---

## 12. Schema changes, complete

**New enums:** `OpportunityStage`, `SalesCommentKind`, `SalesTaskOrigin`,
`SalesTaskPriority`, `SalesTaskStatus`, `WeeklyReportStatus`, `WeeklyActivityKind`,
`ProjectKind`, `ProjectStatus`, `FunnelMeetingStatus`, and `SalesMeetingMode`:

```prisma
enum SalesMeetingMode {
  CUSTOMER_SITE   // a visit — at their place
  OUR_OFFICE
  ONLINE
}

enum SalesChannel {
  CALL
  EMAIL
  WHATSAPP
  OTHER
  // VISIT was here. It moved: a visit produces Meeting Minutes, so it is a
  // SalesMeeting. See M10.
}
```

**Carried over unchanged from the first plan:** `SalesRole`, `SalesAccountStatus`,
`SalesContactStatus`, `SalesMeetingStatus`, `SalesMeetingSide`,
`SalesSectionKind`, `SalesTrack`, `OpportunityStatus`.

**New tables (18 in total across the three modules):**

*Sales Hub* — `SalesAccount`, `SalesAccountAssignment`, `SalesContact`,
`SalesCommunication`, `SalesMeeting`, `SalesMeetingAttendee`, `SalesMeetingMinutes`,
`SalesMinutesSection`, `SalesMinutesPreparer`, `SalesMinutesTemplate`, `Opportunity`,
**`OpportunityLine`**, **`SalesComment`**, **`SalesTask`**, **`SalesTarget`**

*Weekly Report* — **`WeeklyReport`**, **`WeeklyActivity`**, **`Project`**

*Funnel* — **`FunnelMeeting`**, **`FunnelMeetingAttendee`**

Bold are new in this revision. `SalesComment` replaces `OpportunityNote` and `SalesTask`
replaces `SalesFollowUp`; neither ever existed, so neither is a migration.

**Changed:** `User.salesRole` (unchanged from the first plan).

**Dropped:** `model Report` — dead, unreferenced, wrong shape. See R7.

**One index cannot be expressed in Prisma** and goes in the migration SQL by hand, as
already noted for `SalesContact`:

```sql
CREATE UNIQUE INDEX "SalesContact_one_primary"
  ON "SalesContact" ("salesAccountId") WHERE "isPrimary";
```

**Audit entity strings** — `AuditLog.entity` is a `String` with a TS union in front of it,
not a Prisma enum, so these are a deploy and not a migration. New values:
`SALES_ACCOUNT`, `SALES_CONTACT`, `SALES_COMMUNICATION`, `SALES_MEETING`, `SALES_MINUTES`,
`OPPORTUNITY`, `OPPORTUNITY_LINE`, `SALES_TASK`, `SALES_TARGET`, `WEEKLY_REPORT`,
`WEEKLY_ACTIVITY`, `PROJECT`, `FUNNEL_MEETING`. No new `AuditAction` values are needed.

**Event types** — same, a TS union. Added to the first plan's list:
`sales.opportunity.stage_changed`, `sales.opportunity.next_step_changed`,
`sales.task.assigned`, `weekly.report.submitted`, `funnel.meeting.completed`,
`funnel.note.added`.

**Dispatch kinds** — `SALES_DAILY_EMAIL` (one per person per day, meetings and tasks
together) and `SALES_MEETING_CHANGED` (added, moved, cancelled), which replace the earlier
`SALES_MEETING_REMINDER` / `SALES_TASK_DUE` pair (§24); later `WEEKLY_REPORT_NOT_SUBMITTED`
and `FUNNEL_MEETING_REMINDER`.

---

## 13. Backend and API changes

`server/src/modules/sales/` follows the house file convention exactly — types, validators,
utils, service, controller, routes, colocated tests. Same for the two new modules.

**Route groups, by module:**

```
/api/sales/accounts                 CRUD, assign, status
/api/sales/accounts/:id/contacts    CRUD, verify
/api/sales/accounts/:id/communications
/api/sales/accounts/:id/timeline
/api/sales/meetings                 CRUD, complete, cancel
/api/sales/meetings/:id/minutes     CRUD, send, pdf
/api/sales/opportunities            CRUD, status, stage, next-step
/api/sales/opportunities/:id/lines  CRUD
/api/sales/comments                 create, list by entity, edit own
/api/sales/tasks                    CRUD, complete
/api/sales/targets                  list, set        (SALES_ADMIN)
/api/sales/dashboard                both bands
/api/sales/suggestions/oem          the free-text helper

/api/weekly-reports                 my week, list, submit
/api/weekly-reports/:id/activities  CRUD
/api/weekly-reports/:id/pdf
/api/projects                       list, CRUD       (create is SALES_ADMIN)

/api/funnel/meetings                CRUD, complete
/api/funnel/meetings/:id/review     the composed review payload
/api/funnel/meetings/:id/changes    what changed since the last one
```

**One new cron job**, at **00:01** office time (changed from 08:00 on 2026-09-13, see §24),
so the day's email is waiting when people wake and they can prepare before coming in:

```ts
cron.schedule("1 0 * * *", () => guard("sales daily email", runSalesDailyEmail), {
  timezone: env.APP_TIMEZONE,
})
```

It derives its work at run time — today's scheduled meetings, today's and overdue tasks —
and sends each person one email, skipping anyone who already has a `SALES_DAILY_EMAIL`
`EmailDispatch` row for that day. Nothing is pre-enqueued, so a cancelled meeting needs no
special handling: it simply is not found. Changes made later in the day are sent straight
away instead (§24).

A second schedule, Thursday evening, nudges anyone whose weekly report is still `DRAFT`.
Recommended, not required — see **R9**.

**The funnel module never touches Prisma directly.** It calls sales services, which own the
audit calls. That is what keeps §42 true by construction rather than by discipline.

---

## 14. Frontend changes

`/sales` gains three areas under one nav section:

```
/sales                      dashboard — both bands
/sales/accounts             list, detail, timeline, history
/sales/opportunities        the funnel list, filters by stage and status
/sales/meetings             calendar and list
/sales/tasks                follow-ups and action items, one list, filterable by origin
/sales/minutes              the editor and the template settings
/sales/weekly               my week, and the admin list
/sales/funnel               this Saturday's review, and past reviews
```

Everything is built from `components/dashboard/record-kit.tsx` — `PanelTable` for lists,
`PanelAlert` for server refusals shown verbatim, `PanelNotice` for writes that landed,
`PageHeader` at the top of every page. No new primitives unless shadcn genuinely lacks one.

Three things the UI rules make non-negotiable here:

1. **Unpriced is not zero.** An opportunity with no amount, a quarter with no target, an
   employee with no achievement — all three render as an explicit absence.
2. **Loading, empty and broken are three screens**, each with its own copy. "No
   opportunities at this stage" and "the funnel endpoint is down" are different facts.
3. **Filters stay hidden while the first page loads.** A count next to a skeleton reads as
   an answer.

New client types mirror the server by hand in `lib/api/types.ts`, as the house rule says.
That now includes the `OpportunityStage` union — one more thing to keep in sync manually.

---

## 15. Audit and edit strategy — §34

No new audit system. `writeAudit(tx, entry)` inside the same transaction as the change, on
every table above.

**Who may edit what:**

- An employee may edit records they own or are assigned to, including their own comments
  and their own weekly report. §34 requires this and it is kept.
- Editing never deletes. Comments are append-only in the interface; correcting one is an
  audited update, not an overwrite.
- A Sales Admin may edit anything, and every such edit is audited and named. That was
  decision 14 and it does not change.
- A submitted weekly report can be added to; doing so returns it to `DRAFT`, keeps the old
  PDF, and is audited. Nothing silently changes under a manager who already read it.
- Historical audit rows are never editable by anyone. That was a binding constraint in the
  original requirements and nothing here relaxes it.

**Timeline versus History**, unchanged from decision 10: the Timeline is what happened
(events, communications, comments); History is what changed on a row, field by field.

---

## 16. Edge cases

The first analysis listed fifteen and they all still hold. Twelve more come from this
revision.

| # | Case | Handling |
|---|---|---|
| 16 | Line values sum to a different figure than `amount` | Both shown, difference stated, one button to reconcile. Never silently synced |
| 17 | A won deal is reopened after the quarter closed | Achievement recomputes. The audit explains it. Stated on the dashboard rather than hidden |
| 18 | An Opportunity is reassigned mid-quarter | Achievement follows the current owner. See **C3** |
| 19 | A won Opportunity has no amount | Counted in the deal count, excluded from the value, and the excluded count is shown |
| 20 | An employee has no target for the quarter | Shows achievement and a dash. Never a target of zero, never 0% |
| 21 | Stage changed on a closed Opportunity | Refused. Reopen it first |
| 22 | Two people edit the same weekly report | Only the owner and an admin can. Last write wins, both audited |
| 23 | A weekly report for a week with a public holiday | Days are printed as empty, not omitted. `Holiday` is read so the day is labelled |
| 24 | An employee joins or leaves mid-week | The report covers only days inside their employment. `joiningDate` and `lastWorkingDay` both exist |
| 25 | A funnel meeting is held on a different day | `heldOn` is a real date; `weekStart` is what it reviews. A Sunday review of last week is legal |
| 26 | Two funnel meetings for one week | Blocked — `weekStart` is unique |
| 27 | An action item outlives its funnel meeting | It is a `SalesTask` with its own life. Deleting a funnel meeting is not offered |
| 28 | A project is deleted with weekly activity against it | Refused. Projects are cancelled, never deleted, like everything else here |

---

## 17. Business clarifications still required

Nine were raised, and the first analysis left four open before them. **All thirteen are now
settled** (2026-09-05). Nothing in this plan is waiting on a business answer. Two more were
settled on 2026-09-13 (C9, C10), and C9 replaced C1.

### Settled

- **C1 — superseded by C9 on 2026-09-13.** It said a target was a quarterly count of deals,
  not an amount of money. Kept here so the history of the decision is readable.
- **C9 — A target is a yearly amount of deal value in taka** (2026-09-13, replaces C1). A
  Sales Admin sets one amount per person per year, with a start quarter for mid-year
  joiners. It is split equally into quarters; an ended quarter's shortfall is added to the
  next, extra never lowers a target, and each year starts fresh. See §6.
- **C10 — Margin is typed per product** (2026-09-13), as a percent of the product's Total
  price. A deal's margin is its products' added up; totals count won deals only. See §5.1.
- **C2 — Calendar quarters.** January–March is Q1. Deliberately not the financial year,
  which starts 1 July and governs the ledger. The column is `calendarYear` so the two can
  never be quietly confused.
- **C6 — Weekly reports are read by** the employee, a Sales Admin, the employee's reporting
  manager, and Super Admin. Not HR Admin. **Changed 2026-09-15 (§26):** reporting managers
  do not read them.
- **C7 — Saturday is a working day and the funnel meeting happens on it.** No special
  handling. The Weekly Report stays Sunday–Thursday. Work done on a Saturday is recorded in
  the Sales Hub as normal and appears on the account's Timeline and in the funnel review;
  it just does not sit in a weekly report column. Accepted as-is rather than complicated.
  **Changed 2026-09-15 (§26):** the Saturday before the week is an optional day in the report.
- **C8 — The Weekly Report is for Sales Hub people only**, scoped by `salesRole`. Widening
  it to every employee later needs a permission change and a nav entry, not a migration.

- **C3 and OQ4 — each deal has its own owner, and credit is frozen at the win.** An
  Opportunity carries `ownerEmployeeId`, defaulting to the account Owner but changeable, so
  one company can have two deals run by two people. `wonByEmployeeId` is stamped when the
  deal is won and never moves. See §5 and §6.
- **C4 — "Accounts worked on" counts accounts I did something with**, this quarter, with the
  all-time figure beside it.
- **C5 — an HLD is work an employee reports doing**, not a document with its own review and
  approval. It stays a `WeeklyActivity` kind in Phase 5. If that changes later it becomes an
  attachment on the Opportunity, which is a Phase 2 shape, not a Phase 5 one.
- **OQ1 — `SUPER_ADMIN` gets Sales Hub access with no `salesRole` set**, treated as a Sales
  Admin. Someone has to be able to grant the first one.
- **OQ2 — a visit is a meeting.** It produces Meeting Minutes, so it is a `SalesMeeting`
  with `mode = CUSTOMER_SITE`, and `VISIT` leaves `SalesChannel`. See M10.
- **OQ3 — every deal is in taka.** The `currency` column stays, defaulting to BDT, and the
  UI shows no selector. A future USD deal is then a UI change rather than a migration.

### What is still genuinely undecided

Nothing that blocks work. Two things worth revisiting once there is real data:

- **The six stages in §5.3 are approved** (2026-09-05). They stay an enum, so changing them
  later is a migration — the honest cost of changing what a past funnel chart means.
- **Whether the Weekly Report widens beyond sales** (C8 says no, for now). A permission
  change and a nav entry when it does.

---

## 18. Revised phased plan

Six phases. Each one ends shippable.

**Phase 1 — Sales Accounts and access.** Unchanged from the first plan.
`SalesRole`, `User.salesRole`, the JWT claim, `requireSales`, the grant toggle on the
employee page. `SalesAccount`, `SalesAccountAssignment`, `SalesContact`,
`SalesCommunication`. Timeline and History. The `/sales` route group.
*Blocked by nothing. Can start on approval of this document.*

**Phase 2 — Opportunities, stages and targets.** The part that replaces the spreadsheet.
`Opportunity` with stage and next step, `OpportunityLine`, `SalesComment`, `SalesTarget`,
the `BS-OPP-00001` counter, OEM suggestions, the funnel list, and the dashboard — both
bands.
*Unblocked. The six stages are approved.*

**Phase 3 — Meetings and tasks.**
`SalesMeeting`, `SalesMeetingAttendee`, `SalesTask` (`SELF` tasks in this phase;
`FUNNEL_MEETING` ones arrive with Phase 6), the 00:01 daily email, the meeting-change
emails, and the meetings and tasks screens.
*Unblocked. A visit is a meeting with `mode = CUSTOMER_SITE`. Every decision is settled:
see §24 (2026-09-13).*

**Phase 4 — Minutes.**
`SalesMeetingMinutes`, sections, preparers, `SalesMinutesTemplate` and the settings page,
the PDF, the send step with its frozen copies, and the requirement fork that creates an
Opportunity.
*Settled on 2026-09-14 against the four real minutes documents: see §25.*

**Phase 5 — Weekly Report.**
`WeeklyReport`, `WeeklyActivity`, `Project`, the composed week view, the single *Add
activity* entry point, the admin list, the PDF.
*Settled on 2026-09-15 against three real weekly reports: see §26, which drops `Project` and
`WeeklyActivity`'s kinds, and makes the Saturday before the week an optional day.*

**Phase 6 — Funnel Meeting.**
`FunnelMeeting`, attendees, the review screen and its three tabs, management notes, action
items, the changes-since-last-Saturday view.
*Needs Phases 2, 3 and 5. It reviews what they record.*

**Not in any phase:** the Software department workflow. Only `SalesTrack.NETWORKING` exists,
and nothing behind that door is built.

---

## 19. Recommendations

Beyond the requirements. Recommendations, not approved requirements.

- **R1 — OEM suggestions.** Free text with suggestions from prior values. *Already approved.*
  Now also applies to `OpportunityLine.product` and `.model`.
- **R2 — Action items as structured rows.** Superseded and upgraded: they are `SalesTask`
  rows, tracked, with reminders. §41 asked for this.
- **R3 — Super Admin included by default.** *Approved (OQ1).*
- **R4 — Exit flow reassignment.** An employee leaving should be blocked from exiting while
  holding Sales Accounts, with a reassignment step. Otherwise the accounts go silent —
  nobody receives the reminders. Touches the employee module.
- **R5 — Duplicate account names blocked** case-insensitively at create, naming the existing
  owner.
- **R6 — Minutes sections auto-numbered** from `order`, never typed. One real sample document
  had two sections numbered "3.".
- **R7 — Drop `model Report`.** Dead, unreferenced, and its one-text-box shape is exactly
  what §19 forbids. Leaving it beside a live weekly report table invites a future agent to
  build against the wrong one.
- **R8 — A "changes since last Saturday" screen**, built from the audit log alone. Cheapest
  useful thing in the funnel module, and it is what makes the review fast.
- **R9 — A Thursday-evening nudge** to anyone whose weekly report is still `DRAFT`, so
  Saturday's review is not conducted against half a week. One more cron entry, one more
  `DispatchKind`.
- **R11 — A column picker on the opportunities list only.** Seven columns by default,
  the rest available. That one list is wide enough to earn the control; no other table is,
  and a picker over a five-column table is furniture.
- **R10 — Fix `CLAUDE.md` in the same pass.** It lists a `reporting` module that is an empty
  `.gitkeep`, omits five modules that exist, and documents a "five roles, five route groups"
  rule that `/sales` breaks.

---

## 20. Risks

- **This is now three modules, not one.** The integration table in §10 is the contract, and
  it is the thing to check any pull request against. The failure mode is a well-meaning
  commit that copies a meeting date into the weekly report "to save a join".
- **The funnel module writes through sales services, never Prisma.** If that boundary is
  crossed once, §42 stops being true and the audit trail loses the funnel meeting's name.
- **Achievement is live, not snapshotted.** Past quarters can move. This is the right call
  and it must be stated on the page, not discovered.
- **Stage is an enum on purpose.** Changing it is a migration and it rewrites the meaning of
  every past funnel chart. That is a feature, not a limitation — but it means the six values
  in §5.3 deserve a real decision now rather than a shrug.
- **15-minute access lag** on granting or revoking `salesRole`. Inherent to the token design,
  already true of `role`.
- **No browser automation in this environment.** Frontend work here can be compiled, linted
  and reasoned about, but not seen. No screenshot in this repository is a real screenshot.

---

## 21. Design — the Sales Hub as a place of its own

Decisions D1–D7, settled 2026-09-05. This replaces the single line in §4 that said
`/sales` would be a sixth route group under `(dashboard)`.

### What "a different layout" turned out to mean

Not a different design. **A different place.**

The brief asked for the hub not to be "the same dashboard layout", and then chose the
existing shell, the existing sidebar and the existing palette. Those are not in conflict,
and the resolution is worth writing down because it will look like a contradiction to
whoever reads this next:

> The Sales Hub is not another item bolted into the HR sidebar. It is its own section,
> with its own navigation, behind its own door. Same furniture, own room.

Today the five role dashboards are one application wearing five nav lists. The Sales Hub
is the first thing that is genuinely a second area — you go *to* it, and you can tell you
are in it.

### The shell (D1, D2)

`DashboardShell` is reused as-is: the sidebar, the header with its notification bell, help
trigger and account menu, and the content column. The hub supplies its own `navGroups` and
its own `rootHref` of `/sales`, exactly as `/hr` and `/finance` do.

Route shape:

```
app/(sales)/sales/            dashboard — the landing page
app/(sales)/sales/accounts/
app/(sales)/sales/opportunities/
app/(sales)/sales/meetings/
app/(sales)/sales/tasks/
app/(sales)/sales/minutes/
app/(sales)/sales/weekly/
app/(sales)/sales/funnel/
```

A route group of its own — `(sales)`, not `(dashboard)` — because the layout differs and
because the access rule differs: every `(dashboard)` group is entered by a `role`, and this
one is entered by a `salesRole`. `client/proxy.ts` gains one more prefix to guard, and the
guard remains what it already is: a cookie-presence check for UX only, with the real
enforcement server-side.

### The way in, and the way back (D3)

**In:** a card on the role dashboard, shown only to people whose token carries a
`salesRole`. Not a nav item — a nav item is easy to miss the first time, and this is a door
to somewhere else rather than another page in the same list.

**Back:** the hub's own sidebar footer carries one item, *Back to <role> dashboard*, whose
destination is computed from the person's `role` — `/hr`, `/admin`, `/finance`, `/manager`
or `/employee`. Not from browser history, which is empty on a fresh tab and wrong after a
refresh. Five doors lead in; each person's leads back to their own.

### Colour (D5)

The palette does not change. One thing does: **the hub's sidebar is a lighter black.**

| | Dashboard | Sales Hub |
|---|---|---|
| Sidebar gradient | `#17191C` → `#0B0D0F` | `#242830` → `#14171C` |

Same temperature, same white text, same contrast. It is the cheapest possible signal that
you are somewhere else, and it survives a glance at a screenshot. Everything else — page
background `#F4F6F9`, text `#1C2733`, hairline `#E4E9EF`, `TONE` — is untouched, and no
new palette enters the codebase. That last part is deliberate: two colour systems already
run side by side here and dark mode is half-supported because of it. A third would make
that worse in exchange for a look nobody asked for.

### The landing page (D6)

`/sales` is the personal dashboard from §7 — target, achievement, the quarter, then what
needs doing today. Not the accounts list. The brief asked for the dashboard to be personal
and operational, and a list of customers answers neither question.

### Width, and the twelve-column problem

Worth stating plainly, because the choice has a cost. The shell gives a 236px sidebar and
caps content at 1220px, so a page has about 984px to work with. The opportunities table
wants twelve columns: account, deal, products, value, stage, days in stage, expected close,
owner, next step, last activity, status and actions. That does not fit, and pretending it
does produces a table nobody can read.

Three things handle it, none of which need a different shell:

1. **The hub raises its own content cap** to 1600px from `lg` up, rather than only at `2xl`
   as the role dashboards do. On a normal laptop that is the whole difference.
2. **The table scrolls inside its own container**, with the account-and-deal column sticky
   so a row never loses its identity. `overflow-x: auto` on the container is already the
   house rule; the page body still never scrolls sideways.
3. **A column picker on the opportunities list only** (R11) — a default set of seven, with
   the rest available. Not on every table. This is the one list wide enough to earn it.

### Phone (D7)

Required, and mostly already solved. `record-kit.tsx` and `data-table.tsx` both drop the
table below `md` and render a stacked card list instead. The sidebar is already
`collapsible="offcanvas"`, so it becomes a drawer behind the header's hamburger. Building
from the kit gets all of this for free — which is the reason the rule exists.

What still needs deliberate work on a phone, and is not free:

- **The funnel review screen.** Three tabs of dense comparison. It is a Saturday
  desk activity, so on a phone it degrades to the opportunity list with a note box rather
  than trying to reproduce the review table.
- **The weekly report's five day columns**, which become five stacked day sections.
- **Logging a call or a visit**, which is the one thing someone genuinely does standing in
  a customer's lobby. That form gets designed phone-first, not desktop-first, and it is the
  only screen in the hub that does.

### They settle (D4)

A sales person opens the hub in the morning and works in it. The HR dashboard is for
punching in, and for leave or a payslip every few weeks. So the way back stays quiet — one
item in the sidebar footer — and the hub does **not** duplicate HR notifications. The
header's existing notification bell already follows the person rather than the section, so
nothing is lost by leaving it alone.

---

## 22. Navigation — two levels, one route per thing

A change to how the sidebar works, introduced here and rolled back through the role
dashboards later (D8, 2026-09-05).

### The problem it fixes

Today one nav item means one route, and a route that holds several things holds them as
tabs inside a single page. `/employee/assets` is one `page.tsx` carrying *My Requests*,
*Asset Recoveries* and *What I'm Holding*. Three different questions, one URL. You cannot
link a colleague to the second one, the browser back button does not move between them, and
the page has to load all three to show one.

The fix: **each of those is its own route, and the nav item that used to hold them becomes
a group that expands.**

### The type change

```ts
export type NavItem = {
  label: string
  href: string
  icon: IconName
  /** Present only where an item genuinely holds several different pages. */
  children?: NavChild[]
}

export type NavChild = {
  label: string
  href: string
  /** Hidden unless the viewer holds this. Absent means everyone sees it. */
  requires?: SalesRole
}
```

`components/ui/sidebar.tsx` already exports `SidebarMenuSub`, `SidebarMenuSubItem` and
`SidebarMenuSubButton`. They are vendored and unused. Nothing new gets installed.

### Four rules

1. **A parent expands; it does not navigate.** Giving every parent its own page means
   writing overview pages that exist only to hold links. The `href` stays on the type for
   the items that have no children, and a parent with children ignores it.
2. **A child is a different page, not a filter.** *Closed Deals* earns its own route because
   it answers a different question with different columns — who won it, and why we lost.
   *Closing this month* does not: that is the funnel list with a filter, and it belongs in
   the filter bar where a person can change it. A nav entry that is secretly a preset filter
   is how a sidebar grows to thirty items nobody reads.
3. **Never a single child.** An item with one child is worse than a plain link — it hides a
   page behind a click for no reason.
4. **Two levels, and no more.** A third level is a page that should have been split.

### Badges still come from the payload

The existing rule holds: counts are keyed by `href` from the dashboard payload, never
written as literals in the nav config. With children, **a parent's badge is the sum of its
children's**, computed once from that same payload. A parent badge that disagrees with its
children is the exact defect the no-literals rule was written to prevent.

### Expanded state

The group containing the current route opens on load. Others stay closed, and a person may
open any of them. Nothing is persisted — one remembered accordion is not worth a storage
key that can come back empty and render a nav that looks broken.

### The nav config becomes a function

`navGroups` is a constant today. The Sales Hub needs `Team Reports` for admins and managers
only, and a whole Setup group for Sales Admins only, so it becomes:

```ts
export function navGroups(salesRole: SalesRole): NavGroup[]
```

Filtering happens once, where the tree is built, rather than in the Sidebar component. A
hidden nav item is not access control — the server still refuses the route.

### The Sales Hub tree

Four items have children and four do not, because four of them genuinely hold several
things and four do not. Symmetry here would mean inventing pages.

**Sales**

| Item | Children |
|---|---|
| Dashboard `/sales` | — |
| Accounts | All Accounts `/sales/accounts` · Contacts `/sales/accounts/contacts` · Communication Log `/sales/accounts/communications` |
| Opportunities | Funnel `/sales/opportunities` · Closed Deals `/sales/opportunities/closed` |
| Meetings | Calendar `/sales/meetings` · Meeting Minutes `/sales/meetings/minutes` |
| Tasks | My Follow-ups `/sales/tasks` · Action Items `/sales/tasks/actions` |

**Reporting**

| Item | Children |
|---|---|
| Weekly Report | This Week `/sales/weekly` · Past Weeks `/sales/weekly/history` · Team Reports `/sales/weekly/team` *(admin)* |
| Funnel Meeting | This Saturday `/sales/funnel` · Past Reviews `/sales/funnel/history` |

**Setup** *(Sales Admin only)*

| Item | Children |
|---|---|
| Targets `/sales/targets` | — |
| Projects `/sales/projects` | — |
| Settings | Minutes Template `/sales/settings/minutes-template` · Hub Access `/sales/settings/access` |

Then the footer item from §21: **Back to <role> dashboard**.

### Rolling it back to the role dashboards

Not in this work. The type change is additive — `children` is optional, so every existing
nav config keeps compiling and rendering exactly as it does now. When the employee assets
page is split later, it is three routes and one nav change, with no migration and no
coordination with this module.

One thing that split must respect when it happens: **route slugs are not renamed silently**
(`docs/features/ui.md`). `/employee/assets` must keep meaning something — it becomes the
first child rather than a dead URL.

---

## 23. Visual style: icons, colour and grouping

Settled 2026-09-13, after a page-by-page review in the browser. It sits on top of §21 (the
palette does not change) and `docs/features/ui.md` (every rule there still applies). Every
new Sales Hub screen follows this section. When a screen here and this section disagree,
fix the screen.

### The two rules everything else comes from

1. **One icon family: remixicon.** It is what the whole app uses (`components.json`). No
   second library, no emoji, no hand-drawn SVG. An icon is always `aria-hidden` when text
   beside it already says the same thing.
2. **Colour means something, or it is not used.** Only the four tones in
   `components/dashboard/types.ts` (`tones`):

   | Tone | Means | Examples |
   |---|---|---|
   | green `#1E7A3C` on `#E3F3E8` | good, done, won | Won status, a target met |
   | yellow `#9A6B10` on `#FBF0D9` | needs a look | a queue with items in it, Cancelled |
   | red `#B03A3A` on `#FBE4E4` | a problem | Lost, behind target, a loss |
   | neutral `#17191C` on `#ECEEF1` | nothing to say | everything else |

   No colour per tile for decoration, no gradients, no new palette. **The server chooses the
   tone** (`dashboard.tone.ts`), so a threshold lives in one place. Where a thing has a
   tone, its icon wears it; where it has none, the icon stays grey (`#33373D` on `#F1F4F8`).

### Icons are chosen by meaning, not by component

The server never names an icon component. It sends a **meaning** and the client maps it.
Both maps are partial on purpose: an unknown meaning renders no icon, never a question mark.

**Overview tiles:** the stat's `icon` field, mapped by `STAT_ICON` in
`components/dashboard/stat-card.tsx`.

| Meaning | Icon | Used by |
|---|---|---|
| `target` | `RiFocus3Line` | Quarterly Target, Yearly Target |
| `won` | `RiTrophyLine` | Quarterly Achievement, Yearly Achievement |
| `deals` | `RiCheckboxCircleLine` | Deals Won |
| `progress` | `RiLineChartLine` | Against Target |
| `margin` | `RiPercentLine` | Margin Won, Yearly Margin |
| `open` | `RiTimeLine` | Ongoing |
| `lost` | `RiCloseCircleLine` | Lost |
| `cancelled` | `RiForbidLine` | Cancelled |
| `total` | `RiStackLine` | Total Opportunities |
| `accounts` | `RiBuilding2Line` | Accounts Worked On |

**"What needs doing" rows:** keyed by the row's own `key`, mapped by `ACTION_ICON` in
`components/sales/sales-dashboard.tsx`: `closing` `RiCalendarEventLine`, `unverified`
`RiUserSearchLine`, `quiet` `RiZzzLine`, `stuck` `RiHourglassLine`. The icon square and the
count both wear the row's server-chosen tone.

A new tile or row adds its meaning to the right map in the same change. The role dashboards
send no `icon`, so their cards are unchanged.

### The overview is grouped into three labelled rows

The server sets each stat's `group`, in order; the page draws consecutive stats with the
same `group` as one labelled row. The page decides nothing.

| Group | Tiles, in order |
|---|---|
| This quarter | Quarterly Target, Quarterly Achievement, Deals Won, Against Target (only with a target), Margin Won |
| This year | Yearly Target, Yearly Achievement, Yearly Margin |
| Pipeline | Ongoing, Lost, Cancelled, Total Opportunities, Accounts Worked On |

Each row is `auto-fit` from `xl` up, so a group of three fills its row and a group of five
never leaves one tile alone below it. Team view labels carry "Team" in front, as before.

### The stage bar

`components/sales/stage-bar.tsx` shows how far along the funnel a deal is: six segments,
filled up to its stage. It goes wherever a deal's stage is shown (the Opportunities list
and the deal page today).

- Open deal: ink `#17191C`. Won: green. Lost: red. Cancelled: grey `#8A94A2`. Empty
  segments: the hairline `#E4E9EF`.
- A closed deal keeps the stage it ended at, the same rule as `stageSentence`.
- It is `role="img"` with an `aria-label` such as "Lost at stage 5 of 6: Negotiation",
  because six coloured bars mean nothing to a screen reader.

### Page layout

**Account page:** the left column is what you act on (Contacts, then Opportunities); the
right column is the record (Timeline, Remarks, History). A new panel goes on the side that
matches its job.

### Still the rules from ui.md

- **Absence is never a number.** "Not set", "No margin yet", "No price yet" and a dash,
  never `৳0` or `0%` for something nobody measured.
- **Motion:** the existing vocabulary only (300ms entrances, capped stagger, 1-2px hover
  lift, all behind `motion-reduce:`). Nothing new.
- **No dark mode** until the hex palette moves to tokens.
- **Ask before renaming** a route, a nav label, a tile label or a form field.

### Reviewed and not built yet

Agreed as the direction on 2026-09-13; build them with the rules above when they are picked
up. None renames anything.

1. **Initials badges.** An account's initials ("BG") in a grey square on the account lists,
   and owners and collaborators as initials circles like the header's.
2. **Status colours on accounts:** Active green, Inactive yellow, Do Not Contact red, and
   "Needs a new owner" in yellow.
3. **Expected close date:** yellow within 30 days, red once passed. Tone from the server.
4. **Header chips with icons** on the deal and account pages (owner, stage, value, margin,
   close date), and a key-figures strip on the account header (open deals, pipeline value,
   margin won).
5. **Timeline icons by type:** note `RiChat3Line`, management note `RiShieldUserLine` in
   yellow, call `RiPhoneLine`, instead of one lightning icon for every entry.
6. **Mark Won / Lost / Cancelled** buttons with icons and a hint of their tone on hover.
7. **A thin progress bar** under Against Target and Yearly Achievement, from real numbers.
8. **Lost tile** red when above zero; a margin that is a loss in red. Tone from the server.
9. **The Opportunities list:** value column right-aligned, and the filter panel shrunk to
   one row.

### What not to do

- A different colour for every tile, gradients, glow, or emoji.
- A second icon family, or an icon chosen by the server by component name.
- A colour that carries no meaning, or a meaning with no colour when a tone exists.
- A new grey. `#7A8698` and `#A5AFBE` were removed for failing WCAG AA (`ui.md`).

---

## 24. Phase 3: meetings and tasks, settled

Settled with the owner on 2026-09-13, over three rounds of questions. This is what Phase 3
builds. Where it differs from earlier sections, this section wins, and the earlier text now
points here.

Two earlier decisions change:

- **The daily email runs at 00:01, not 08:00.** People read it in the morning and can
  prepare for a meeting before they come in. §2.1, §5.4 and §13 now say so.
- **First-plan decision 20** said a meeting reminder goes to the Owner only. It now goes to
  every attendee on our side.

### Meetings

1. **Who schedules.** Anyone who works the account (its owner, its collaborators, Sales
   Admins) creates, edits, reschedules and cancels its meetings: the same write gate as a
   deal (`requireAccountAccess`). Rescheduling is changing the time, and the Timeline records
   it. There is no RESCHEDULED status (first plan §4.5).
2. **Fields.** Required: title, date and start time, and `mode` (`CUSTOMER_SITE`, the
   default; `OUR_OFFICE`; `ONLINE`). Optional: end time, place (the link, for an online
   meeting), notes, and one Opportunity. The table is the first plan's `SalesMeeting`, plus
   `mode` (§12) and an `outcome` note.
3. **Attendees.** Our side: any employee with Sales Hub access; whoever schedules the
   meeting is added by default. Their side: saved contacts of that account, or a typed name
   and designation. `SalesMeetingAttendee` as in the first plan.
4. **Ending.** *Completed* takes an optional outcome note (full minutes are Phase 4).
   *Cancelled* needs a reason. A cancelled meeting can go back to *Scheduled*; a completed
   one cannot be reopened, and later corrections go in its notes.
5. **Screen.** `/sales/meetings` is a list grouped by day: Today, This week, Later, Past. A
   calendar grid can come later.
6. **Timeline.** Scheduling, rescheduling, completing and cancelling appear on the
   account's Timeline, and on the deal's when one is linked.

### Tasks

`SalesTask` exactly as §9.5, with these rules for Phase 3. A task is the first plan's
follow-up (`SalesFollowUp`, first plan §4.10), renamed and widened by M3.

7. **Your tasks are your own.** Everyone, Sales Admins included, creates tasks only for
   themselves: `assignedToEmployeeId` is the creator and `origin` is `SELF`. Giving a task to
   someone else arrives with the Saturday funnel meeting (Phase 6, `FUNNEL_MEETING`), and so
   does "tell me when someone gives me a task".
8. **Always tied to an account.** `salesAccountId` is required in this phase; a deal or a
   meeting is optional on top, so every task shows on an account's Timeline.
9. **Fields.** Title, optional detail, due date (date only, UTC midnight, the house
   convention), priority (`LOW`, `NORMAL` by default, `HIGH`).
10. **Ending.** *Done* takes an optional outcome note, then offers to create the next
    follow-up with the due date pre-filled as today plus 15 days (first-plan decision 21).
    *Cancelled* needs a reason. The owner can reopen a done or cancelled task. Every change
    is in History.
11. **From a deal's Next step.** Saving a Next step offers an unticked box, *also create a
    task*. The task goes to whoever ticks it, with the Next step's text and date (§5.4).
12. **Columns that wait.** `projectId` and `funnelMeetingId` exist now with no relation,
    the same way `Opportunity.meetingId` waited for this phase. Phases 5 and 6 add the
    relations without a backfill.
13. **Screen.** `/sales/tasks` is one list, filterable by status, by due (overdue, today,
    this week) and by origin.

### Reminders

14. **The daily email, at 00:01** office time (`APP_TIMEZONE`), scheduled in
    `server/src/jobs/index.ts`. Each person gets **one** email: the meetings they attend on
    our side that day, and their tasks due that day or overdue. Overdue tasks appear every
    day until they are done or cancelled.
15. **No email on a day with nothing on.** An empty email every day teaches people to
    ignore the real ones.
16. **Days off.** No email on the person's weekly day off (their shift's `weeklyOffDays`) or
    on a company holiday (the attendance holiday calendar, working-day overrides included).
    The next working day's email includes anything that fell due in between.
17. **Changes during the day.** Attendees get an email and an in-app notification straight
    away when they are added to a meeting, when its time changes, and when it is cancelled,
    for a meeting on any date. The 00:01 email cannot know about a meeting created or
    cancelled at 10:00.
18. **The daily email is email only**, not also in the bell. The overview's *What needs
    doing* rows already show today's meetings and tasks inside the app.
19. **Sending.** Through `server/src/utils/mailer.ts` (Brevo over SMTP in production), with
    two new dispatch kinds: `SALES_DAILY_EMAIL` and `SALES_MEETING_CHANGED`. The daily run
    skips anyone who already has a `SALES_DAILY_EMAIL` row for that day, so a restart never
    sends twice.

### Access and screens

20. **Who sees what.** Meetings: anyone who can see the account, the same rule as the
    Timeline. Tasks: their owner, the people who work the account, and Sales Admins.
21. **Nav.** Two new Sales sidebar entries, **Meetings** and **Tasks**, each with a count
    badge from the dashboard payload (badges never carry literals).
22. **Overview.** The two missing *What needs doing* rows arrive: *Meetings today and this
    week* (`SalesMeeting` SCHEDULED in range) and *Tasks due or overdue* (`SalesTask` PENDING
    with `dueOn` on or before today). `notBuilt` becomes empty and the "not built yet"
    notice goes away.
23. **Style.** Everything follows §23: remixicon icons chosen by meaning, colour only for
    meaning, absence never shown as a number.

### Audit and events

`SALES_MEETING` and `SALES_TASK` join the audit entity union. The meeting events
(`sales.meeting.scheduled`, `sales.meeting.rescheduled`, `sales.meeting.completed`,
`sales.meeting.cancelled`) and `sales.task.created` and `sales.task.completed` join the
event union. Both are TypeScript unions in front of `String` columns, so adding them is a
deploy, not a migration (§12). `sales.task.assigned` waits for Phase 6.

---

## 25. Phase 4: meeting minutes, settled

Settled with the owner on 2026-09-14, over three rounds of questions, after reading the four
real minutes documents the team wrote in Word in August 2026 (APS Group, UniMed UniHealth
Pharmaceuticals, MIST, Rising Group). Where this differs from the first plan
(`sales-hub-analysis.md` §4.6, §4.7, §11) or earlier sections here, this section wins.

"Minutes" here means **meeting minutes** (MOM): the written record of a meeting, sent to
the customer. Phase 4 moves that Word document into the Sales Hub.

### What changes from the first plan

- The header is **read live from the meeting**, not typed into the minutes (decision 4).
  The first plan's `title`, `arrangedBy`, `heldOn`, `heldFrom`, `heldTo`, `location` and
  `meetingWith` columns are dropped; only `purpose` and a "meeting with" extra line stay.
- The fork is asked **only when the meeting has no deal** (decision 6).
- Sending is **record-only**, and one button both freezes the copy and downloads it
  (decisions 7 and 29). A document can be sent more than once, so sends move to their own
  table (decision 8).
- Sections gain **numbered sub-topics** and **bold**, because the real documents have both
  (decision 18).
- Next Steps rows can become the writer's own **tasks**, which did not exist when the first
  plan was written (decision 5).
- Reading is narrowed to the people who work the account (decision 27).

### Writing minutes

1. **The outcome note stays.** Completing a meeting still asks "How did it go?". The
   minutes' Meeting Outcome section starts with that note, and can be rewritten.
2. **Optional.** Minutes are written only where they are useful. Decision 25 makes the gaps
   visible; nothing blocks completing a meeting.
3. **Only for a Completed meeting.** After *Mark completed*, the dialog offers **Write the
   minutes**.
4. **The header comes from the meeting.** Live from the meeting and its account until the
   minutes are sent; each sent PDF freezes it. The minutes add only what the meeting lacks:
   **Purpose** (typed, optional) and an optional extra line for Meeting With.
5. **Next Steps rows and tasks.** Each Next Steps row has an *Also make it a task for me*
   tick. It makes a task for the writer only (tasks stay self-only until Phase 6). A row's
   Status is typed text and is not kept in step with the task.
6. **The requirement fork**, asked only when the meeting has no deal linked:
   - *Requirement found* opens the new-deal form, pre-filled with the account and the
     meeting's title, and linked to the meeting as its origin (`Opportunity.meetingId`).
     The deal exists only once that form is saved.
   - *Not found* opens the task form: "Follow up with <account>", due in 15 days.
   - The answer is required before the first send, and can be changed until then. After
     the first send it is fixed.
7. **Who writes.** Whoever can change the meeting: the account's owner, its collaborators
   and Sales Admins. **Prepared by** starts with the writer; anyone in the hub can be added.
8. **The editor** is a full page, `/sales/meetings/minutes/<id>`, with a **Save** button.
   Leaving with unsaved changes asks first. Two people editing at once: the last save wins,
   and History shows both.
9. **Deleting.** A minutes document can be deleted until it is first sent. After that it
   stays, as a record.

### The document

Every choice here copies the four real documents.

10. **Name.** Screens say **Meeting Minutes**, buttons say "minutes" (*Write the minutes*).
    Not "MOM".
11. **Header layout.** A list with bold labels, as in the APS, MIST and Rising documents.
    **No logo and no seal**: none of the four has either.
12. **Header lines.**

    | Line | Source |
    |---|---|
    | Title: *Meeting Minutes – <account>* | the account |
    | Subtitle | the meeting's title |
    | Date, Time (*11:00 AM – 12:00 PM*) | the meeting |
    | Location | the meeting's place; "Online" for an online meeting |
    | Meeting With | the account, plus the optional typed line (for example "IT Department") |
    | On Behalf Of | the company name (decision 13) |
    | Arranged by | whoever scheduled the meeting |
    | Purpose | typed, optional |

13. **Company name.** The existing `COMPANY_NAME` setting, which payslips, statements and
    every email already print. The name to print is **Bytespate Limited**. Dev has
    `ByteSpate`; production must be set when Phase 4 ships, and that change shows on
    payslips and emails too.
14. **Attendees.** From the meeting, grouped as the documents do: *From <account>* first,
    then *From <company>*, each "Name (Designation)". Someone who did not come is removed
    from the meeting; removing sends no email.
15. **Prepared by.** Name, HR job title and company, with an optional extra line per person
    on each document (the documents use titles like "Pre-Sales Engineer (Cloud &
    Cybersecurity)").
16. **File name.** *Meeting Minutes – <account> – <24 Aug 2026>.pdf*.

### Sections

17. **The default template**, from the documents: 1 Meeting Summary, 2 Key Discussion
    Points, 3 Next Steps, 4 Meeting Outcome. Sections are **numbered automatically** (the
    first plan's R6: one sample had two sections numbered "3."). Extra sections, such as
    Client Feedback or Future Business Opportunity, are added to one document without
    touching the template.
18. **What a section holds:** paragraphs; bullets two levels deep (• and o); numbered
    sub-topics (1., 2., 3.1) each with its own bullets or paragraph; the Next Steps table;
    and **bold**. Only bold: no colours, sizes or fonts.
    *Changed by the owner on 2026-09-15:* a fifth kind, **Formatted text**, has a Word-style
    toolbar: bold, italic, underline, strikethrough, bullet and numbered lists with sub-lists,
    sub-headings, links, highlight colour, text alignment, horizontal lines, simple tables,
    clear formatting, undo and redo. Any text section of one document can be switched to it,
    keeping what was typed; the Next Steps table cannot. The other kinds stay as they are.
19. **Next Steps** is a table by default: SL, Action Item, Responsible Person/Team, Status.
    Responsible is typed freely, because the documents name teams ("Bytespate Limited",
    "Both Parties"), not one person.
20. **One template** for everyone, on a settings page, edited by anyone in the hub. Changes
    reach new minutes only, and the change log records who made each one. *Changed by the
    owner on 2026-09-15:* it was Sales Admins only, but the format changes often and waiting
    for an admin slowed people down.
21. **What the template can change:** section names, order, adding and removing sections,
    and each section's kind. The **Next Steps columns are fixed**, because the task tick
    reads them.

### Sending

22. **Record-only.** The app does not email the customer. People send the PDF from their
    own mailbox.
23. **Two buttons.** **Preview** gives a PDF marked "DRAFT" across it. **Download for
    sending** does three things at once: saves the final copy to Cloudinary, marks the
    minutes sent, and downloads that same file. The kept copy is therefore exactly what was
    sent.
24. **A send records** who pressed the button, when, and an optional **Sent to** note (for
    example "Md. Salim Reza, by email").
25. **Sending again** is allowed after edits. Each send keeps its own frozen copy, and all
    of them are listed.

### Access, screens and reminders

26. **Minutes on the account and deal pages** live on the meeting's own row in the Meetings
    panel: *Write the minutes* on a completed meeting without them, *Minutes · Draft*, or
    *Minutes · Sent 24 Aug*. No new panel.
27. **Who reads minutes:** the people who work the account, and Sales Admins, the same as
    deals and tasks. People who can only view the account see that minutes exist, not
    their content.
28. **The Meeting Minutes page**, `/sales/meetings/minutes`: at the top, **Waiting for
    minutes** (decision 29's meetings); below, every minutes document with its date,
    account, meeting, Prepared by and status: **Draft**, **Sent** (with the date) or
    **Edited after sending** (it may need sending again). Filters: Mine only and status.
29. **The reminder row.** The overview's *What needs doing* gains **Meetings with no
    minutes**: meetings completed in the last 7 days, where the person was on our side,
    with no minutes started. The team view counts everyone's. The same number is the badge
    on Meeting Minutes in the menu.
30. **The template lives on Sales Settings**, `/sales/settings`, a new page for everyone in
    the hub (changed 2026-09-15; it was Sales Admins only). The minutes template is its first
    section; later hub settings join it there, and each says who may change it.
31. **The 00:01 email is unchanged.** It stays about the day's meetings and tasks; missing
    minutes are the overview row's job.
32. **The menu stays flat.** **Meeting Minutes** goes right after Meetings, carrying
    decision 29's badge. **Sales Settings** is a new item at the end of the Sales list,
    shown to everyone in the hub (changed 2026-09-15; it was Sales Admins only). No existing
    menu label changes, and §22's tree (Meetings
    as a group with "Calendar", a Setup group) is not adopted for this phase.

### History, Timeline and notifications

33. **Timeline:** *Minutes written* and *Minutes sent* on the account's Timeline, and on the
    deal's when one is linked.
34. **No email and no bell** when minutes are sent. The attendees were at the meeting.
35. **History** has one line per save ("Minutes edited by …") and one per send, not a
    word-by-word comparison. The sent copies are the exact versions.

### Not in Phase 4

36. **The existing Word minutes stay outside.** Phase 4 starts with new meetings. Uploading
    an old PDF as a sent copy could come later, if the old ones are needed in the app.

Also not in this phase: emailing minutes from the app, tracking Next Steps rows as action
items (the funnel meeting's job in Phase 6), several templates, and word-by-word history.

### Data, in outline

The first plan's models, changed as above:

- `SalesMeetingMinutes`: `meetingId` (unique), `purpose?`, `meetingWithNote?`,
  `requirementFound?`, `createdBy`, timestamps. No header copies.
- `SalesMinutesSection`: `order`, `heading`, `kind` (paragraph, bullets, sub-topics, table),
  `content` as JSON. A Next Steps row carries `sl`, `actionItem`, `responsible`, `status`
  and, when ticked, the `taskId` it made.
- `SalesMinutesPreparer`: `employeeId`, `titleExtra?`.
- `SalesMinutesSend` (new): `sentAt`, `sentBy`, `sentTo?`, the Cloudinary file id.
- `SalesMinutesTemplate`: one row, the first settings table in the schema.
- `SALES_MINUTES` joins the audit entity union, and `sales.minutes.written` and
  `sales.minutes.sent` the event union. No new email kind.

---

## 26. Phase 5: the Weekly Report, settled

Settled with the owner on 2026-09-15, over five rounds of questions, after reading three real
weekly reports the team keeps in Excel (the week of 5–10 Sep 2026). Where this differs from §8,
§11, §17 (C5 to C8), §18 or §22, this section wins.

### What the real reports show

- One row is **one Sales Account on one day**. The columns are nearly the same in all three:
  Date, Account, what was done ("Visited"), Requirement, Pending Task, Challenges, Gap and Next
  step. One sheet adds **Project**, which is the deal's name ("GPU server" for MIST), and
  **Application**: Yes or No, is there a software requirement.
- The week runs from the **Saturday before** (office work, "discussion") to Thursday.
- Most of each row is already in the Sales Hub: the call or meeting, the deal and its products,
  the open tasks, the deal's Next step. Only Challenges and Gap have no home yet.
- No sheet has Learning, HLD or Documentation rows.
- Typing slips the hub prevents: a 3 Aug date inside the September week, several calls in one
  cell, "x" and "N/A" as fillers.

### What changes from §8 and §17

- The **PDF is the team's sheet**: one row per account per day (decision 7). The app keeps
  §8.4's day columns.
- **The Saturday before the week is an optional day** (decision 2). This changes C7.
- **Reporting managers do not read weekly reports** (decision 1). This changes C6 and §11.
- **No `Project` table.** In the team's words a project is the deal (decision 13). §8.3 is
  dropped, and `SalesTask.projectId` stays unused.
- **No kinds and no weekly summary.** Other work is a day and the person's own words
  (decisions 11 and 13). §8.2's `WeeklyActivityKind` and `summary` are dropped.
- **R9 is adopted**, with a late mark added (decisions 3 and 4).
- **The deal gains Software needed** (decision 9).

### Who and when

1. **Only Sales Users write a weekly report.** Sales Admins and Super Admin read everyone's,
   and each Sales User reads their own. Reporting managers and HR Admin do not.
2. **The week is Sunday to Thursday.** The Saturday before it shows only when something
   happened that day, or someone adds to it.
3. **Due by midnight Thursday**, office time. At **16:00 on Thursday**, anyone whose week is
   not submitted gets one reminder email. When Thursday is a holiday, the deadline and the
   reminder move to the last working day before it.
4. **Late.** A report first submitted after the deadline reads **"Submitted late"**, with the
   date. A week submitted on time, then reopened and submitted again, keeps its on-time mark;
   its PDF says "Updated <date>".
5. **Any past week since joining** can be added to. Adding to a submitted week reopens it to
   Draft and keeps the old PDF. Future days are refused. A week of only leave or holidays can
   be submitted, and nothing is required before Submit.

### What the week shows

6. **An account appears on a day** when the person, that day:
   - logged a call, email or message;
   - had a meeting, shown with its real status, so a cancelled one reads as cancelled;
   - created or changed a deal;
   - finished a task.

   To add an account by hand, they log the call through *Add activity*, and the call also
   goes on the account's Timeline (§8.1).
7. **In the app** each day is a column (§8.4). **In the PDF** each account on each day is one
   row, with these columns:

   | Column | Comes from |
   |---|---|
   | Date, Account | The day, and the account |
   | Project | Each open deal's name on that account, one line per deal |
   | Visited | The calls and meetings logged that day for that account |
   | Requirement | The deal's products; with no deal, "No open requirement" |
   | Pending Task | The person's open tasks on that account |
   | Challenges | Typed in the report, per account per day |
   | Gap | Typed in the report, per account per day |
   | Application | The deal's Software needed, Yes or No |
   | Next step | The deal's Next step; with no deal, typed in the report |

8. **Challenges** is the salesperson's own obstacle ("he was sick and absent"). **Gap** is a
   shortfall on our company's side ("we went after the enlistment date", "they asked for a
   company profile we could not provide"). Both are typed and optional.
9. **Next step and Software needed belong to the deal.** Changing either on the report page
   saves to the deal itself, through the deal's own services and History, and only where the
   person could already change that deal. Software needed is a new Yes/No on the Opportunity,
   blank until someone sets it.
10. **A typed Next step can become a task** (*Make it a task*), due one week out by default.
    It then shows under Pending Task until it is done.
11. **Other work** is a date and the person's own words, on any day, for work with no
    account: an office discussion, learning, an HLD, documentation.
12. **Holidays and approved leave are labelled**, and printed in a different colour, so an
    empty day is explained.
13. **No Projects list, and no note for the whole week.**

### Screens

14. **Menu:** *Weekly Report* right after Tasks. Tabs **My Week** and **Past Weeks** for Sales
    Users; **All Reports** for Sales Admins and Super Admin.
15. **All Reports** lists every Sales User for the chosen week: Not started, Draft, Submitted
    or Submitted late. Its filters are week and status. An admin opens a week read-only and
    downloads its PDF, and cannot change it.
16. **Overview:** a Sales User sees "This week's report: Draft" or "Submitted", with no menu
    badge. Admins see "Last week's reports not submitted: N", and N is the badge on *Weekly
    Report*.

### The PDF

17. **Kept on every Submit**, every copy, as the minutes' sent copies are. PDF only; no Excel
    export.
18. **Eye-catching, in the brand colours** (the logo's red, green and black), with the logo:
    - a header band with the logo, "Weekly Report", the name, designation, the week and a
      status badge;
    - a strip of the week's real counts: accounts worked on, calls and messages, meetings,
      deals changed, tasks done;
    - each day as a coloured band with its rows, and holiday and leave days in a different
      colour;
    - the deal name in bold, and Application as a Yes or No badge;
    - Other work under its day;
    - page numbers and the submitted time in the footer.

    A **sample PDF with made-up rows is approved by the owner first**.

### Not in Phase 5

Projects as delivery work, kinds for Other work, a weekly note, reporting-manager access,
reports for anyone but Sales Users, an Excel export, and admins changing a report.

### Data, in outline

- `WeeklyReport`: `employeeId`, `weekStart` (the Sunday, UTC midnight), `status` (Draft,
  Submitted), `firstSubmittedAt?`, `submittedLate`, `lastSubmittedAt?`. Unique on
  `(employeeId, weekStart)`, and created the first time the week is written to.
- `WeeklyReportCopy`: each kept PDF, with `submittedAt`, the Cloudinary file id and the file
  name.
- `WeeklyAccountNote`: `weeklyReportId`, `date`, `salesAccountId`, `challenges?`, `gap?`,
  `nextStep?` (only when the account has no open deal) and `taskId?`. Unique on
  `(weeklyReportId, date, salesAccountId)`.
- `WeeklyOtherWork`: `weeklyReportId`, `date`, `text`.
- `Opportunity.softwareNeeded`: Boolean, null until set.
- `WEEKLY_REPORT` joins the audit entities, and `SALES_WEEKLY_REMINDER` joins `DispatchKind`.
- §8.2's `WeeklyActivity` and `WeeklyActivityKind`, and §8.3's `Project`, `ProjectKind` and
  `ProjectStatus`, are not built.

---

## 27. Phase 6: the Funnel, settled

Settled with the owner on 2026-09-17, from a screenshot of the funnel spreadsheet
in use today. **This section overturns parts of §9 and §11** — see 27.16.

### 27.1 What it is

A standing, per-employee list of every deal we have quoted, laid out in the
columns of the sheet the team already uses, on screen and editable in place.
Each Saturday the Sales Admin walks it person by person.

The Weekly Report (§26) and the Funnel answer different questions. The Weekly
Report is about **the employee** — what they did, what they did not do, how the
week went. The Funnel is about **the deals and what is blocking them** — price,
the competitor, the customer's silence.

### 27.2 What goes in, and when

A deal joins the funnel when its stage reaches `QUOTATION_SUBMITTED`, and it
**never leaves**. Not when it is won, not when it is lost, not when it is
cancelled, and not if somebody moves it back to an earlier stage. The funnel is
the record of what we offered, so a deal dropping out of it would erase the
offer.

Nothing else is a condition. There is no separate "add to funnel" action.

### 27.3 Three new tables

- **`FunnelMeeting`** — one Saturday review. Carries the week being reviewed, the
  date it was actually held, a status (Scheduled, Completed), who ran it, and a
  free note for the week.
- **`FunnelMeetingAttendee`** — who was in the room.
- **`FunnelMeetingReview`** — the per-person "reviewed" tick. **Separate from
  attendance on purpose**: a person can be absent and their deals still reviewed,
  and a person can attend without their own funnel being walked.

### 27.4 Five new fields on `Opportunity`

| Field | Why |
|---|---|
| `useCase` | The sheet's Use Case column. Free text with suggestions from prior values, like `oemBrand`. A closed list would be wrong within a month. |
| `offeredOn` | The date we quoted. Stamped when the stage first reaches `QUOTATION_SUBMITTED`, and editable afterwards, because the real offer date is sometimes earlier than the day somebody updated the system. |
| `lostToPartner` | Who won it. |
| `lostToAmount` | What they won it at. |
| `lostToProduct` | What they sold instead. |

The last three are asked for when the status becomes `LOST`. All five are
nullable: "not asked yet" and "there is no answer" are different facts.

### 27.5 Two dormant columns finally used

`SalesTask.funnelMeetingId` and `SalesComment.funnelMeetingId` were added in
earlier phases and have sat null since. Phase 6 is what they were for. Both
already carry their index, so this is a relation change, not a backfill.

`SalesTaskOrigin.FUNNEL_MEETING` and `SalesCommentKind.MANAGEMENT_NOTE` also
already exist. Neither enum changes.

### 27.6 The grid

The owner's fifteen columns, in the owner's order, under the owner's headings:

1. S/N — screen position, not stored. Renumbers when the list is filtered or
   sorted, exactly as the sheet does.
2. Date — `offeredOn`.
3. Account
4. Project Name — kept as the heading, though the field is `Opportunity.name`,
   renamed in phase 1. A glossary note sits behind the `?` so nobody concludes a
   Project table exists. It does not.
5. Use Case
6. Brand — summarised from the deal's lines.
7. Model — summarised from the deal's lines.
8. Quantity
9. Amount
10. Deal Status
11. Stage
12. Tentative Closing Date
13. Lost To — partner, amount, product
14. Next Step
15. Remarks

One row per deal. Brand, Model and Quantity are summarised from
`OpportunityLine`: one line shows its value, several show the first plus "+N
more", and the full list sits in the row detail.

Newest offer first by default.

Closing dates print as month and year — "Oct 2026" — because that is the
precision the business actually has, and a false day number reads as a promise.

### 27.7 Editing

Click a cell, type, it saves when you click away. **Every edit writes to the real
deal**, never to a funnel copy. There is one record of a deal and this is a view
onto it.

An edit made inside a meeting writes an audit row whose note names that meeting,
and shows on the account Timeline worded as coming from the funnel meeting, so
"who changed the amount, and why" has an answer.

### 27.8 Remarks

The remarks on a row are **the deal's existing `SalesComment` rows**, newest
first. No new remarks field is added — the account-level and deal-level comment
split was settled in the original sales spec, and this uses it.

Above them sits one **derived** line naming the product and the offer date: "We
have offered <product> on <date>". It is composed when the row is read and
**never stored**. Storing it would need an author, and inventing one would be a
fake record.

### 27.9 Filters and sorting

Four filters: deal status, account, hide Lost and Cancelled, and changed in the
last week.

Sorting on Date, Deal Status, Amount, Tentative Closing Date and Account.

**Both are given to employees as well as admins.** A control only one role gets
is a control the other role asks for within a week.

### 27.10 Two totals, both labelled

- **Quoted** — every row in view.
- **Still open** — the rows that are neither Lost nor Cancelled.

Two labelled figures rather than one ambiguous one. The sheet's own Grand Total
adds the Lost rows in, checked by hand against the screenshot
(35,536.00 + 67,157.89 + 47,200 + 98,000 + 2,868,431.50 + 630,265.26 =
3,746,590.65), so a single "Total" would mean different things to different
readers.

### 27.11 The meeting

An admin opens a meeting for a week. Attendees are ticked. Each person's funnel
is walked and marked reviewed. A note can be written for the week.

A meeting can be completed, and reopened. **Completed takes no new notes or
action items, and locks nothing already written.** Reopening is normal rather
than an exception — a meeting gets completed and then somebody remembers
something.

### 27.12 Who may do what

| | Employee | Sales Admin |
|---|---|---|
| See own funnel | yes | yes |
| See another person's funnel | no | yes |
| Edit deal facts | on accounts they work | any |
| Write a management note | **no** | yes |
| Create an action item | **no** | yes, and only inside a meeting |
| Open, complete or reopen a meeting | no | yes |

Deal facts follow the access rules already in `sales.access.ts`. Nothing new is
invented for them.

### 27.13 Action items

**This is the one genuine behaviour change in phase 6.** Until now every task was
made by a person for themselves — `task.service.ts` hardcodes `origin: "SELF"`,
`assignedToEmployeeId: access.employeeId` and `assignedByEmployeeId: null`, and
refuses a change where `task.assignedToEmployeeId !== employeeId`.

A funnel action item is the first task one person assigns to another. It:

- can only be made by an admin, and only from inside a meeting;
- defaults to due next Saturday;
- carries `origin: FUNNEL_MEETING`, the assigner, and the meeting id;
- shows in the assignee's task list and on their overview;
- goes out in the **existing** 00:01 daily task email (§24.14). No new email.

### 27.14 Screens and menu

One menu item, **Funnel**, after Weekly Report, at `/sales/funnel`.

- An employee lands on their own grid.
- An admin lands on a team list — one line per person with their deal count,
  their two totals, and whether they have been reviewed this week — and opens a
  person from there.

An overview row and a nav badge, like every other phase.

### 27.15 The red closing date is derived

In the sheet, a slipped closing date is coloured red by hand. Nothing stores
that. The audit log already records every change to `expectedCloseDate`, so "this
date has moved" is read from the audit log and shown. No new column.

### 27.16 What this overturns

Three earlier decisions are wrong and are replaced:

1. **§9: "Explicitly not built: a grid that looks like the spreadsheet."**
   Reversed. The owner asked for exactly that, on screen, in their format: "no
   files needed just so that we can see on the format I shared in the app".
2. **§9's three tabs grouped by stage.** Replaced by one running list per person.
3. **§11's Reporting Manager row for the funnel.** Sales reporting managers do
   not take part. Sales Admin and the employee, and nobody else.

### 27.17 Not built

- No PDF and no export of any kind.
- No reminder job for the meeting.
- No Reporting Manager access.
- No team-wide combined grid. An admin views one person at a time, which is how
  the meeting is actually run.

### 27.18 File organisation

Phase 6 is the first phase built in sub-modules, ahead of the wider tidy-up in
§28.

Server, `src/modules/sales/funnel/`: `funnel.types.ts`, `funnel.validators.ts`,
`funnel.dates.ts`, `funnel.rows.ts`, `funnel.service.ts`, `funnel.edit.ts`,
`funnel.meeting.ts`, `funnel.actions.ts`, `funnel.controller.ts`,
`funnel.routes.ts` — mounted by a single `router.use("/funnel", funnelRouter)`
line in `sales.routes.ts`.

Client, `components/sales/funnel/`: `funnel-page.tsx`, `funnel-grid.tsx`,
`funnel-cell.tsx`, `funnel-filters.tsx`, `funnel-row-detail.tsx`,
`funnel-team.tsx`, `funnel-meeting.tsx`, plus `lib/api/funnel.ts` and
`lib/api/funnel-keys.ts`. Types stay in `lib/api/types.ts`, per `CLAUDE.md`.

Two rules: the funnel never writes into `sales.controller.ts` or
`sales.validators.ts`, and no file passes about 350 lines. **Nothing existing
moves in phase 6** — that is §28.

## 28. Phase 7: sub-modules for the sales code

Settled 2026-09-17, while planning Phase 6. Nothing here is built in Phase 6 — that phase
only sets the pattern, in `funnel/`. This section is the work of moving what is already
there.

### Why

The sales module is 71 files in one flat folder, 39 of them not tests. Two of those files
are shared by every phase and have grown with each one: `sales.controller.ts` at 531 lines
and `sales.validators.ts` at 452. Every new phase has added handlers to the first and Zod
schemas to the second, so the two files nobody owns are the two that keep growing. The
client has the same shape: 26 components in one folder, 10,852 lines, with
`minutes-editor.tsx` at 1,502 and `weekly-page.tsx` at 1,069.

The cost is not tidiness. It is that a person, or an agent, reading the module cannot tell
which files belong together, and that two phases editing the same controller conflict for no
reason.

### The target, server

```
modules/sales/
  accounts/       account.service, contact.service, communication.service, history.present
  opportunities/  opportunity.service, opportunity.line.service, opportunity.present, sales.margin
  meetings/       meeting.service, meeting.present
  minutes/        minutes.service, minutes.content, minutes.pdf, minutes.send,
                  minutes.template.service, minutes.waiting
  tasks/          task.service, task.present
  weekly/         weekly.service, weekly.compose, weekly.dates, weekly.pdf, weekly.reminders,
                  weekly.submit, weekly.controller
  targets/        target.service, target.plan, sales.quarters
  dashboard/      dashboard.service
  comments/       comment.service
  funnel/         phase 6, already in this shape
```

Seven files stay at the module root, because they are genuinely shared and not one
feature's: `sales.access.ts`, `sales.eligibility.ts`, `sales.serial.ts`, `sales.mailer.ts`,
`sales.reminders.ts`, `sales.types.ts` and `sales.routes.ts`.

`sales.controller.ts` and `sales.validators.ts` do not survive. Each folder gets its own
`<name>.controller.ts` and `<name>.validators.ts`, and `sales.routes.ts` becomes a list of
`router.use(...)` lines, one per folder. That is the whole point of the phase: the two files
that grow with every feature stop existing.

### The target, client

```
components/sales/
  accounts/ opportunities/ meetings/ minutes/ tasks/ weekly/ funnel/ dashboard/ shared/
```

`lib/api/sales.ts` becomes `lib/api/sales/<feature>.ts`, with the query keys beside each.
`lib/api/types.ts` stays one file: `CLAUDE.md` names it as the single hand-mirror of the
server's types, and splitting it is a separate decision, not a side effect of this one.

The four components over 900 lines are split while they move. A 1,500-line editor is not
made better by being moved into a folder called `minutes/`.

### Rules for doing it

1. **Moves only.** No behaviour changes, no renamed exports, no "while I am here" fixes. A
   phase that mixes moves with edits cannot be reviewed.
2. **A test moves with the file it tests**, in the same commit.
3. **One folder per commit**, with the full suite run after each. A failure then names the
   folder that caused it.
4. **The API paths do not change.** This is invisible from outside the server.
5. **Splitting a large component is its own commit**, separate from the move, for the same
   reason as rule 1.

### What this is not

Not a rewrite, not a chance to change the module convention in `CLAUDE.md`, and not a
dependency of anything. Phase 6 ships without it. If it is never done, the funnel is still
organised and everything else is exactly as unorganised as it is today.

## 29. Shared work, quarters and the Forecast (2026-12-20)

What changed, and which earlier section it replaces.

- **The Owner and the collaborators have the same power** over an account's Opportunities:
  quotes, Projects, adding a collaborator, asking to remove one. Giving the account to a new
  Owner stays with the Owner.
- **The Funnel is shared.** It holds every quoted Opportunity on the accounts a person owns or
  works on, whoever the Opportunity Owner is (`funnel.members.ts`). The target strip still
  counts only what the person owns, because a Won counts for one person. On the team list a
  shared Opportunity shows on each person's row, so the rows must not be added together.
- **The Funnel shows quoted Opportunities and take-outs only.** Before Quotation is on the
  Opportunities page. The daily log is on Tasks and Logs.
- **One quarter filter**, on the Funnel and the Opportunities page. It filters by expected
  closing date at once, and offers this year and the next two.
- **The Forecast** is worked out from the sales stage in `sales.forecast.ts`. Its totals cover
  the whole filtered view, not the loaded rows.
- **The Edit Sales Account box has one Save.** The account's fields and its collaborators are
  saved together or not at all (`account.save.ts`).
- **The two stages are separate.** The table of which sales stage fits which Technical Stage
  is gone (it replaced the spec of 2026-11-05).
- **Stages and closings have real dates.** `OpportunityStageEntry` holds the day each stage was
  reached (`stage.entries.ts`). Anyone who works the account can backdate a stage, add a missed
  one or correct a date. Only a Sales Admin can backdate Won, Lost or Cancelled
  (`closed-date.ts`), because the Won day decides the quarter. A past day is stored as noon in
  the office. A Won date cannot move before `SALES_GO_LIVE` once there is a customer PO or a
  supplier bill.

## 30. Won sales and delivery

When marking a Networking sale Won, choose **Products only** or **A solution**. A solution
or an Application sale starts a project immediately. **Won Projects** lists every win.
Use **Choose type** for older wins marked **Not sorted**.

On a product page, tick each delivery and record when its warranty or licence ends.
Starting a project carries those ticks over. Only an untouched Networking project can
go back to Product. Recorded work, deliveries or money can prevent a correction.

Application projects have Overview, Scope, Plan, Changes, Daily Log and Support tabs.
Plan groups tasks by milestone. Agreeing a change leaves the price, budget and finish
date alone. Support records go-live, support end and next renewal dates.

## 31. Contacts: Champion and Economic Buyer

On the Contacts page you can add, see, edit and delete people. Mark each person as a
**Champion**, an **Economic Buyer**, both or neither. Use **What do these roles mean?** to
learn the two words. Filter the list by role or by account.

Click a person to see everything about them. Deleting a person takes them off all lists.
Old meetings still show their name. The account's Contacts tab shows a short list and a
**Manage in Contacts** link.

## 32. Sales Manager

A Sales Manager sees all accounts and can change them. They can change owners, add and remove
collaborators, run the Funnel meeting and set past Won dates. They can own accounts, have a
target and write a Daily Log.

They cannot change permission switches, correct a wrong Won, Lost or Cancelled, see the
customer payments list, read or write Management Notes, set their own target, or open costing
and BOQ links. HR gives the role from the employee page.

## 33. The Overview is a menu of pages (2026-12-27)

**Overview** opens a small menu. Each page loads only its own part.

| Page | Address | Who sees it in the menu |
|---|---|---|
| Summary | `/sales` | Everyone in the hub |
| What needs doing | `/sales/overview/to-do` | Everyone in the hub |
| Targets | `/sales/overview/targets` | Everyone in the hub |
| Team | `/sales/overview/team` | Sales Admin, Sales Manager, and a Sales User who may see the team |
| Heatmap | `/sales/overview/heatmap` | Everyone in the hub |
| Payments | `/sales/overview/payments` | Sales Admin |

The person chosen on one page stays chosen on the others until the hub is closed or reloaded.

**What each page shows**

- **Summary:** won against the yearly target, the five most urgent lines of work, won each month by
  track, money still open by forecast, each person against target, and how Opportunities ended.
- **What needs doing:** lines with work, most urgent first. A line opens its first 20 records in
  place. Lines with nothing are under "All clear". The team view also shows the work of each person.
- **Targets:** target and won for each quarter, each yearly target with **Set** or **Change**, and margin.
- **Team:** always everybody. This quarter, open money, and a table to sort.
- **Heatmap:** groups, then products, then accounts.
- **Payments:** money owed by how late it is. A bar filters the invoices.

Charts and tables here show money in lakh (`lakh()` in `client/lib/sales-overview.ts`). Payments
also shows the exact amount. A Won Opportunity with no price is named beside the total, never added
as ৳0. What each chart color means is in `DESIGN.md`, "Color".

`GET /api/sales/dashboard?part=` takes `charts`, `actions`, `targets` or `team`. Without `part`
it sends everything the old page used, for a browser that still has it open.
`GET /api/sales/dashboard/work?key=&employeeId=` is the list behind one line, and
`GET /api/sales/dashboard/workload` is the work of each person (team view only). The count, the list
and the work of each person use one rule each, in `work.dashboard.ts`, so they always agree. The hub menu asks for
`actions` only, because it needs the counts. `GET /api/sales/dashboard/people` fills the person
picker and is refused for anyone who may not see the team.

A Sales target can be used in a KPI. See "Value of deals won" in `kpi.md`.

## 34. App team and network team (2026-12-31)

`Employee.salesTeam` says which team a person sells for. HR sets it on the employee page. Empty means
both. `sales.team.ts` holds the one rule, and everything below uses it.

- **Funnel:** ongoing, quoted Opportunities only: the ones the person owns, and their team's on shared
  accounts. Won, Lost and Cancelled ones leave. So the "Lost to" fields are no longer on the page; the
  reason asked for when marking Lost says who won.
- **Won Projects:** two sections, **Development** (app team) and **Deployment** (network team). A Sales
  Admin, a Sales Manager and somebody with no team see both. Others see their own, and any Won one they own.
- **Hand-over:** the new Owner must be in the app team.
- **Weekly funnel report:** `/sales/funnel/weekly`, for Sales Admins and Sales Managers. An email goes
  every Thursday at 20:00 to each Super Admin and Sales Admin (`weekly-funnel-email.job.ts`). It covers
  Sunday to Thursday by the day the work was saved. Friday and Saturday belong to the next week.

**Correcting a stage.** Each saved stage has **Edit** (stage and date) and **Delete**. The stage with the
newest date is the one the Opportunity is in. The only Technical Stage cannot be deleted. The last sales
stage of a Won Opportunity follows the Won date. Deleting the last quote stage takes it out of the
Funnel only when it has no quote.
