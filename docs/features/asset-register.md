# Asset Register

> **Document status.** Written from the implementation as it stands in this repository (branch `main`, documented 2026-08-07). Every statement below is traceable to a file listed in [Files Reviewed](#files-reviewed). Where the code does not answer a question, the document says **"Not identifiable from current implementation."** rather than guessing.
>
> **Scope: phase 1 only.** What is built answers *who holds what*. Making it have financial consequences — recoveries, payroll deductions, book value — is phase 2, designed but **not built**. See [Technical Notes → What phase 2 will add](#what-phase-2-will-add).
>
> Companion documents: [operating-costs.md](operating-costs.md) (the register's sibling module, sharing the same import kernel), [employee.md](employee.md) (custody is held by an `Employee`), [event-logging.md](event-logging.md) (where asset events land), [payroll.md](payroll.md) (the settlement preflight that phase 2 will wire into).

---

## Overview

The Asset Register is the system's record of **company equipment and who is holding it**. A laptop, a monitor, a chair, a software licence — each gets one row, one human-readable tag (`BS-AST-00042`), and a complete custody history from the day it was bought to the day it was written off.

Two design decisions organise the entire module, and almost everything else follows from them:

**1. Status is derived on read, never stored.** Only three states are persisted (`IN_SERVICE`, `LOST`, `RETIRED`) because those are the only three a *person* decides. "Assigned" and "in repair" are not decisions — they are facts about whether an open row exists elsewhere. A stored `status: ASSIGNED` means somebody hands out a laptop, forgets to flip the field, and the register lies with nothing able to detect it. Deriving makes that class of bug unreachable.

**2. Custody is an append-only ledger.** `AssetAssignment` rows are written once and later *closed* by setting the return fields. Nothing else about them is ever updated, and nothing is ever deleted. A single `Asset.currentHolderId` column would have been smaller and is the wrong shape for the same reason `Attendance.correctedBy` needed `AttendanceAudit`: it is overwritten on every handover, and the dispute that matters is always about the *previous* holder — *"I gave it back"*, *"that dent was already there"*.

### The status ladder

`computeAssetStatus` ([asset.status.ts:21-32](../../server/src/modules/asset/asset.status.ts#L21-L32)) resolves five presented statuses from three stored facts:

```text
RETIRED   >  LOST  >  IN_REPAIR  >  ASSIGNED  >  AVAILABLE
   ↑          ↑          ↑             ↑            ↑
 stored    stored    an open       an open      none of
lifecycle lifecycle  AssetRepair   Assignment   the above
```

Critically, it does **not** collapse custody into that one string. `heldBy` is returned independently, so `{ status: "IN_REPAIR", heldBy: {…} }` is a normal response rather than a contradiction — the machine is at the vendor, and the employee is still the person responsible for it.

`IN_SERVICE` is a stored value that is never *presented*. An in-service asset reads as `ASSIGNED` or `AVAILABLE`. The TypeScript type spells the five out explicitly rather than widening to the Prisma enum, so a caller cannot return a status `computeAssetStatus` can never produce ([asset.types.ts:13-18](../../server/src/modules/asset/asset.types.ts#L13-L18)).

### What the module covers

| Area | Built in phase 1 |
| --- | :-: |
| Asset register (CRUD, tags, categories) | ✅ |
| Custody: assign, return, acknowledge | ✅ |
| Asset requests: submit → approve → fulfil | ✅ |
| Repairs: send, receive, open-repair list | ✅ |
| Lifecycle: retire, mark lost | ✅ |
| Photos, invoices, warranties, condition photos | ✅ |
| Bulk import of an existing register, with custody | ✅ |
| Role-scoped visibility and cost-field suppression | ✅ |
| Exit checklist feed (`openAssignmentsFor`) | ✅ exposed, ⛔ no consumer yet |
| Pricing a lost/damaged asset as a debt | ⛔ phase 2 |
| Depreciation / book value | ⛔ phase 2 |

---

## Business Objective

**The problem.** A company of any size accumulates equipment faster than it accumulates records of it. The failure is never dramatic; it is a slow loss of certainty. Nobody can answer *"how many laptops do we own?"*, *"who has the spare monitor?"*, or *"did she return the phone when she left?"* — and by the time anyone asks, the person who knew has gone.

The specific, expensive failure this module exists to prevent: **an employee leaves and nobody knows what they were holding.** The equipment is gone, there is no record that it was ever issued to them, and there is nothing to point at.

| Business problem | How the module addresses it |
| --- | --- |
| "How many laptops do we own, and where are they?" | One row per asset, tag-first, filterable by category, department and free text over name/tag/serial. |
| "Who has this specific machine right now?" | `heldBy` on every read, derived from the single open `AssetAssignment`. A database partial unique index makes two open rows impossible. |
| "She says she returned it; HR says she didn't." | Append-only custody ledger. Every handover and every return is a permanent row recording who did it, when, and in what condition — plus optional condition photographs on both sides. |
| "Was that dent already there?" | `conditionOut` on issue and `conditionIn` on return, both mandatory, plus `CONDITION_OUT` / `CONDITION_IN` photo attachments. |
| "Do employees know what they're accountable for?" | The holder acknowledges receipt themselves. An unacknowledged assignment means *HR says they have it and they have not said so* — and HR gets a dedicated chase list of exactly those. |
| "I need a second monitor." | A request goes to the employee's own reporting manager, who judges the need; HR judges availability at fulfilment. Two different questions, two different people. |
| "Where did the office laptop go?" | Retire and mark-lost are separate, irreversible, note-mandatory acts that raise an event to HR **and Finance**. |
| "We already have a register in a spreadsheet." | A bulk importer that carries **current custody**, not just the list of things. |
| "Should a manager see what a laptop cost?" | `purchaseCost` and `vendor` are **omitted from the response** for roles not entitled to them — not hidden in the UI. |

**What it deliberately does not do in phase 1:** it does not price anything. Returning an item `DAMAGED` creates no debt, no deduction and no charge — pricing damage is a person's judgement about someone's money, and a formula would silently arbitrate a dispute. See [What phase 2 will add](#what-phase-2-will-add).

---

## Functional Requirements

### FR-1 — Asset register

- **FR-1.1** Every asset has a unique, human-readable `assetTag`. It is issued automatically from the shared `IdCounter` mechanism under key `AST`, formatted `BS-AST-00042` — five digits, matching employee codes, because a six-digit asset tag beside a five-digit employee code reads as a different system.
- **FR-1.2** A caller may supply an explicit `assetTag` instead (used by the importer and for pre-labelled stock).
- **FR-1.3** `serialNumber` is unique **when present**. Many rows legitimately have none (furniture, licences) and Postgres permits multiple nulls under a unique constraint.
- **FR-1.4** An asset belongs to a **category** (required) and optionally to a **department** — the *owning cost centre*, explicitly not the holder's department. A laptop bought by Engineering can be lent to Sales without changing which budget owns it.
- **FR-1.5** Acquisition data — `purchaseDate`, `purchaseCost`, `currency` (BDT/USD), `vendor`, `warrantyExpiry` — is all optional.
- **FR-1.6** `location` records where the asset physically sits when nobody has it ("Store room B, shelf 3").
- **FR-1.7** Update writes only the fields that actually changed, and if nothing changed it performs no update and writes no audit row.

### FR-2 — Categories

- **FR-2.1** Categories are a table, not an enum, because HR will add "docking station" and no code branches on the name.
- **FR-2.2** `requiresSerial` is enforced **at create**: a laptop has a serial, a chair does not. A category requiring one refuses an asset without one.
- **FR-2.3** `isConsumable` marks things issued and never expected back (a mouse, a headset). Consumables are excluded from the exit checklist.
- **FR-2.4** `usefulLifeMonths` is stored and seeded but **unused in phase 1**. The column exists now so the importer can carry it and there is no backfill migration later.
- **FR-2.5** Turning `requiresSerial` **on** for an existing category is refused if any asset already in it has no serial — the register must not drift out of the rule it now claims to enforce.
- **FR-2.6** There is **no delete and no deactivate**. A category with history is not removable.
- **FR-2.7** `code` is immutable after creation (`updateCategorySchema` omits it).

### FR-3 — Custody

- **FR-3.1** Assigning an asset creates one `AssetAssignment` with `assignedAt`, `assignedBy` (the acting user), `conditionOut`, optional `issueNote`, and `acknowledgedAt: null`.
- **FR-3.2** An asset with an open assignment cannot be assigned again. The 409 names the current holder; a database partial unique index is the real guarantee behind it.
- **FR-3.3** A `RETIRED` or `LOST` asset cannot be assigned.
- **FR-3.4** Returning closes the **same row** — never creates a new one — by setting `returnedAt`, `returnedTo`, `conditionIn` and an optional `returnNote`. `assignedAt` and `conditionOut` are never touched.
- **FR-3.5** Returning when nobody is holding the asset is a 409.
- **FR-3.6** Returning something `DAMAGED` creates nothing. It raises a `WARNING`-severity event and no more.
- **FR-3.7** The **holder** acknowledges receipt. Only the holder can — a 403 otherwise — and a second press is idempotent, returning the row unchanged rather than erroring.
- **FR-3.8** HR has a chase list of open, unacknowledged assignments, oldest first.

### FR-4 — Asset requests

- **FR-4.1** An employee or manager requests **a category**, not a specific asset — you request "a monitor", not `BS-AST-00042`. Which unit is HR's call at fulfilment.
- **FR-4.2** A reason is mandatory.
- **FR-4.3** The approver is the requester's `reportingManagerId`. If that is null, the request falls to HR / Super Admin. This is attendance's approver rule verbatim: a Reporting Manager is an Employee like any other, so a manager's own request goes to whoever is above them, with no role check and no special case.
- **FR-4.4** Nobody approves their own request, HR/Super Admin can override any approver (so a resigned or slow manager cannot park a request forever), and otherwise the caller must be the resolved approver.
- **FR-4.5** Rejection requires a non-empty note; approval's note is optional.
- **FR-4.6** Only a `PENDING` request can be decided; a second decision is a 409.
- **FR-4.7** The requester may cancel their own request while `PENDING`.
- **FR-4.8** Fulfilment moves an `APPROVED` request to `FULFILLED` and creates the assignment **in the same transaction**. Fulfilling anything not `APPROVED` is a 409.
- **FR-4.9** Fulfilment is an action, not a second approval. If HR has no spare monitor the request stays `APPROVED` and visibly unfulfilled — the honest state, and a useful procurement signal.

### FR-5 — Repairs

- **FR-5.1** Sending an asset for repair records `sentAt`, `sentBy`, `fault` (required), and optional `vendor`, `expectedBack`, `isWarranty`.
- **FR-5.2** A repair does **not** suspend custody. The open assignment and the open repair coexist, because that is what happens: the employee still has the machine on their record, it goes to the vendor for a week, it comes back to them.
- **FR-5.3** One open repair per asset; a second is a 409. A `RETIRED` or `LOST` asset cannot be sent.
- **FR-5.4** Receiving closes the repair with optional `cost`, `currency`, `outcome` and `conditionAfter`. Closing an already-closed repair is a 409.
- **FR-5.5** Repair `cost` is **expense and never capitalised** — it never enters a depreciation base. Capitalising repairs would mean a heavily-repaired old laptop carrying a *higher* book value than a new one.
- **FR-5.6** Repairs emit **no events**. Nobody needs telling that a monitor went to the vendor; the audit rows and the open-repairs list cover it.

### FR-6 — Lifecycle

- **FR-6.1** `retireAsset` (write-off) refuses while somebody still holds it — *"Take the asset back before retiring it"* — because retiring a held asset would silently orphan the open assignment rather than close it.
- **FR-6.2** `markAssetLost` deliberately does **not** check for an open assignment. A lost laptop is lost from somebody's desk; requiring a return first would mean fabricating a handover that never happened.
- **FR-6.3** Both require a note. Retiring is a write-off and marking lost is an accusation; neither should be possible without a sentence saying why.
- **FR-6.4** Both are terminal and irreversible. There is no un-retire and no un-lose. A retired asset cannot be marked lost, and a lost asset cannot be retired.

### FR-7 — Attachments

- **FR-7.1** Asset-level kinds are `PHOTO`, `INVOICE`, `WARRANTY`. Handover-level kinds are `CONDITION_OUT`, `CONDITION_IN`.
- **FR-7.2** A row carries **exactly one** of `assetId` / `assignmentId`, enforced by a database `CHECK` constraint, and the *kind* must agree with which column is set — the `CHECK` alone would happily accept a `CONDITION_OUT` row hanging off an asset.
- **FR-7.3** Condition photos are stored under the **asset's** Cloudinary folder even though the row is assignment-scoped: an assignment is a moment and the asset is the thing, so grouping by asset keeps every photograph of one laptop together.
- **FR-7.4** Only `publicId` is stored, never a URL. Delivery URLs are signed per request and expire after 300 seconds, so a stored URL would be a dead link within minutes.

### FR-8 — Bulk import

- **FR-8.1** Preview parses, validates and **writes nothing**, returning every row plus every issue.
- **FR-8.2** Commit is **all-or-nothing per file**. A partially imported register is worse than an empty one — you cannot tell which rows landed, so re-running duplicates and not re-running leaves gaps.
- **FR-8.3** The import **must carry current custody**. Without `assignedToEmployeeCode`, day one of go-live reports every laptop as available and the first thing HR does is hand out one that is already on somebody's desk.
- **FR-8.4** An imported assignment gets `acknowledgedAt: null` and an `IMPORT` audit action, so migrated custody is visibly migrated rather than passing as a witnessed handover.
- **FR-8.5** Exactly **one** event is emitted for the whole file, never one per row.

### FR-9 — Visibility

- **FR-9.1** Employee sees their own holdings only. Manager sees their own plus their direct reports'. HR / Finance / Super Admin see everything.
- **FR-9.2** Manager scoping is by **open** custody: a manager sees what their team is holding *now*, not everything the team has ever touched.
- **FR-9.3** A privileged account with no `Employee` row sees **nothing** rather than everything — failing closed is the only safe default.
- **FR-9.4** `purchaseCost` and `vendor` are **removed from the response object** for roles outside HR / Finance / Super Admin. `"purchaseCost" in asset` is therefore the honest client-side test, and the UI uses exactly that rather than re-deriving a role check.
- **FR-9.5** An id outside the caller's scope returns **404, never 403**, so an employee probing ids learns nothing about what exists.

---

## User Flow

### A. HR Admin / Super Admin — the register owner

```text
/hr/assets  (or /admin/assets)
│
├─ Filters: status ▾ · category ▾ · search (tag, name or serial)     [Add asset]
│
└─ Tabs ─────────────────────────────────────────────────────────────────
   │
   ├─ REGISTER            every asset, tag-first
   │     BS-AST-00012 · MacBook Pro 14 · Laptop
   │     [Assigned]  Held by Nadia Rahman            SN: C02X…  ৳185,000
   │     → View  ─────────────────────────────► detail sheet (below)
   │
   ├─ UNACKNOWLEDGED (3)  handed over, holder has not confirmed, oldest first
   │
   ├─ OPEN REPAIRS (1)    asset · vendor · fault · sent · expected · warranty
   │
   ├─ REQUESTS            employee · category · reason · status
   │                      PENDING rows carry  [Approve] [Reject]
   │                      (never on your own request — the button is
   │                       suppressed client-side to match the server 403)
   │
   └─ IMPORT              upload → preview → commit  (see flow D)

Detail sheet (click View)
┌──────────────────────────────────────────────────────────┐
│ BS-AST-00012 · MacBook Pro 14        Laptop              │
│ [Assigned]  Held by Nadia Rahman (BS-EMP-00007)          │
│                                       · unacknowledged   │
│ Serial C02X…   Model A2442   Location —   Dept Eng       │
│ Warranty Mar 12, 2027                                    │
│ Purchase cost ৳185,000        Vendor Ryans Computers     │  ← HR/Finance
│ ───────────────────────────────────────────────────────  │     only
│ [Return] [Send for repair] [Retire] [Mark lost]          │
│ ───────────────────────────────────────────────────────  │
│ Photos & documents      ▸ invoice.pdf  ▸ front.jpg       │
│ History  (custody and repairs interleaved, newest first) │
└──────────────────────────────────────────────────────────┘
```

Action buttons appear only when the status permits: **Assign** only when `AVAILABLE`, **Return** only when somebody holds it, **Send for repair** unless already in repair / retired / lost, **Retire** unless already retired, **Mark lost** unless retired or lost.

### B. Employee — "what am I accountable for?"

```text
/employee/assets

  What I'm holding                                [Request an asset]
  ┌──────────────────────────────────────────────────────────────┐
  │ BS-AST-00012 · MacBook Pro 14 │ Laptop │ Aug 1 │ Good │ [Ack] │
  │ BS-AST-00088 · Dell U2419H    │ Monitor│ Aug 1 │ Good │  ✓    │
  └──────────────────────────────────────────────────────────────┘
        Only OPEN custody is listed. Returned items are fetched
        but filtered out of this table.

  My requests
  ┌──────────────────────────────────────────────────────────────┐
  │ Monitor │ "Second screen for QA work" │ [Pending]            │
  │ Phone   │ "On-call rota"              │ [Rejected]           │
  │                                         └ rejection note     │
  └──────────────────────────────────────────────────────────────┘
```

Pressing **Acknowledge** is the employee's own confirmation that they have the item. It is one-way and idempotent.

### C. Reporting Manager — three sections, no tabs

```text
/manager/assets

  What I'm holding        (identical to the employee view, with Acknowledge)
                                                  [Request an asset]
  My team's holdings      (the register, scoped to OPEN custody by
                           me + my direct reports; no purchaseCost column)

  Approvals               (my reports' requests; [Approve] [Reject],
                           never on my own row)
```

### D. Import — upload, preview, commit

```text
   ┌────────┐      ┌───────────────────────────────┐      ┌──────────┐
   │ UPLOAD │ ───► │ PREVIEW  (server writes NOTHING)│ ──► │  COMMIT  │
   └────────┘      └───────────────────────────────┘      └──────────┘
   .xlsx / .csv     every parsed row + every issue,        one transaction,
   first sheet,     inline per row:                        all rows or none
   header required    row 4  serialNumber: Duplicate…
                      row 9  categoryCode: Unknown "LPTP"
                      row 9  assignedAt: cannot be in the future
                    summary: 142 assets · 96 with open custody
                             · 2 departments to create
```

If any issue exists, **Commit** cannot proceed — the server re-validates and returns a 400 carrying the same issue list, which the wizard renders in the same table. The server re-validating at commit is not redundant: another admin's import can land in between.

---

## System Flow

### Assign — the guard order

```text
POST /api/assets/:id/assign     { employeeId, conditionOut, issueNote? }
        │
        │  requireAuth → requireRole(HR_ADMIN, SUPER_ADMIN)
        ▼
  ┌── prisma.$transaction ─────────────────────────────────────────┐
  │  1. asset exists?                        → 404                 │
  │  2. lifecycle === RETIRED?               → 409 "is retired"    │
  │  3. lifecycle === LOST?                  → 409 "marked lost"   │
  │  4. open assignment exists?              → 409 naming holder   │
  │  5. CREATE AssetAssignment (acknowledgedAt: null)              │
  │  6. writeAudit  ASSET_ASSIGNMENT / ASSIGN                      │
  │  7. emitEvent   asset.assigned → holder + their manager + HR   │
  └────────────────────────────────────────────────────────────────┘
                                    │
             the DB partial unique index is the real guarantee:
             CREATE UNIQUE INDEX … ON "AssetAssignment"("assetId")
                                     WHERE "returnedAt" IS NULL
             Step 4 exists only to turn that constraint violation
             into a message naming who is holding the thing.
```

### Request → approve → fulfil

```text
  EMPLOYEE                MANAGER (or HR)              HR
     │                         │                        │
  submit ──── PENDING ────► approve ──── APPROVED ──► fulfil ──► FULFILLED
     │                         │                        │
     │                       reject ───► REJECTED       │  same transaction:
     │                       (note required)            │  ├─ assignAsset(tx)
   cancel ──► CANCELLED                                 │  │   (conditionOut
   (own, while PENDING, no event)                       │  │    hard-coded GOOD)
                                                        │  └─ request → FULFILLED
                                                        │
   Approver resolution:  employee.reportingManagerId ?? HR
   Guards:               never your own · HR overrides anyone
```

`assignAsset` takes an **optional trailing `tx`**. When absent it opens its own transaction; when present it enlists in the caller's. That parameter is required, not an afterthought: `fulfilRequest` must create the assignment and flip the request atomically, and a fulfilled request with no assignment behind it would be a register claiming somebody has a monitor nobody issued.

`fulfilRequest` emits **no event of its own** — `assignAsset` already emitted `asset.assigned` carrying the request id, and a second event would put one fact in the feed twice.

### Import — two passes inside one transaction

```text
  loadImportContext()      categories by code · ACTIVE employees by code
        │                  · departments by name          (all pre-loaded)
        ▼
  runPreview()  ── parse ── missing columns ── in-file duplicates
        │        ── per-row validate ── validateAll (DB uniqueness)
        │
        │  issues.length > 0  ──► 400 with every issue.  Nothing written.
        ▼
  ┌── prisma.$transaction ─────────────────────────────────────────┐
  │  0. bump IdCounter "AST" past the highest EXPLICIT tag in the  │
  │     file, BEFORE generating any auto tag — otherwise an        │
  │     auto-generated tag could collide with an explicit one      │
  │     from the same file                                         │
  │  1. PASS 1 — create every Asset, in file order                 │
  │              (creating departments named but not yet existing) │
  │  2. PASS 2 — create every AssetAssignment                      │
  │              a referenced row routinely appears BELOW the row  │
  │              referencing it, so this cannot be one pass        │
  │  3. emitEvent  asset.imported  ×1 for the whole file           │
  └────────────────────────────────────────────────────────────────┘
```

### Where the module writes

Every mutation writes its `AuditLog` row **inside the same transaction** as the change it records. Events are emitted in that transaction too.

| Action | Audit entity / action | Event |
| --- | --- | --- |
| Create asset | `ASSET` / `CREATE` | — |
| Update asset | `ASSET` / `UPDATE` | — |
| Retire | `ASSET` / `RETIRE` | `asset.retired` → HR + Finance |
| Mark lost | `ASSET` / `MARK_LOST` | `asset.marked_lost` → HR + Finance |
| Assign | `ASSET_ASSIGNMENT` / `ASSIGN` | `asset.assigned` → holder, their manager, HR |
| Return | `ASSET_ASSIGNMENT` / `RETURN` | `asset.returned` (WARNING if damaged) |
| Acknowledge | `ASSET_ASSIGNMENT` / `ACKNOWLEDGE` | `asset.acknowledged` |
| Submit request | `ASSET_REQUEST` / `SUBMIT` | `asset.request.submitted` → **the approver** |
| Approve / Reject | `ASSET_REQUEST` / `APPROVE`\|`REJECT` | `asset.request.approved`\|`rejected` |
| Cancel request | `ASSET_REQUEST` / `CANCEL` | — (no "cancelled" stage in the feed) |
| Fulfil request | `ASSET_REQUEST` / `FULFIL` | — (`assignAsset` already emitted) |
| Send / receive repair | `ASSET_REPAIR` / `SEND_REPAIR`\|`RECEIVE_REPAIR` | — |
| Create category | `ASSET_CATEGORY` / `CREATE` | — |
| Update category | `ASSET_CATEGORY` / `UPDATE` | — |
| Upload attachment | `ASSET`\|`ASSET_ASSIGNMENT` / `CREATE` | — |
| Delete attachment | `ASSET`\|`ASSET_ASSIGNMENT` / `DELETE` | — |
| Import (per row) | `ASSET`, `ASSET_ASSIGNMENT` / `IMPORT` | `asset.imported` ×1 per file |

**Costs are never carried in an event.** A feed line is visible to the subject employee and their manager, and neither is entitled to `purchaseCost` — the same asymmetry the read endpoints enforce by omitting the field.

---

## Features

### F-1 Derived status with independent custody

Covered above. The practical consequence for testers: **changing nothing about an asset row can change its reported status**, because opening or closing a repair or an assignment elsewhere changes the derivation. Every mutation in the UI therefore invalidates the whole `["assets"]` query prefix, not just the row it touched.

### F-2 Append-only custody ledger

One row per handover. Closed, never edited or deleted. `getAsset` returns the full assignment history ordered newest-first, interleaved with repairs into a single timeline in the detail sheet.

### F-3 Acknowledgement as a separate fact

`acknowledgedAt: null` on an open assignment means precisely: *HR says this person has it, and the person has not said so.* It is neither an error nor a workflow block — it is a chase list, exposed at `GET /api/assets/unacknowledged` for HR, oldest first.

It is set only by the holder (403 otherwise) and is idempotent. Imported custody starts unacknowledged by design.

### F-4 Requests routed by the org chart, not by role

`GET /api/assets/requests/:id/approve` and `/reject` carry **no `requireRole`** in the router. That is deliberate: the approver is resolved from `employee.reportingManagerId`, not from the caller's role, so a Reporting Manager approving their report and an HR_ADMIN overriding are both legitimate. The 403 lives in the service where the reporting line is known.

### F-5 Repairs that preserve responsibility

An open repair and an open assignment coexist. Forcing a return-and-reissue would fabricate two custody events that never occurred and make the ledger *less* accurate than the thing it models — and it would let the responsible person off the hook while the machine is out.

The UI reflects this: the "Held by …" line renders whenever there is a holder, `IN_REPAIR` included.

### F-6 Two irreversible decisions, both note-mandatory

Retire (a write-off, allowed for **Finance** as well as HR because disposal is the one asset action with an accounting consequence) and mark-lost (an accusation, **HR only** — Finance can retire but not accuse an asset of being lost). Both notify HR *and* Finance. Both stamp `retiredAt` / `retiredBy` / `retirementNote` — the same three columns serve both, distinguished by `lifecycle`.

### F-7 Attachments with a two-sided guard

The database `CHECK` guarantees exactly one owner column is set; the service guarantees the *kind* matches. Upload order is deliberate everywhere: the parent row is validated **before** `uploadBuffer` is called (uploading first would leave an orphan blob nothing points at), and if the DB write then fails the blob is destroyed in a `catch`. On delete, `destroyAsset` runs **before** the transaction opens — the reverse order can orphan a blob, while this order can at worst leave a row pointing at an already-destroyed asset, which the URL endpoint surfaces as a clean 404. It also keeps the transaction to DB-only work, so a slow Cloudinary call cannot pin a connection-pool slot.

### F-8 An importer that carries custody

Sixteen columns, three required (`categoryCode`, `name`, plus a header row). `assetTag` and `serialNumber` are checked for duplicates **within the file** and **against the database**. Departments named but not existing are reported in the preview summary as `departmentsToCreate` and created at commit — the commit itself is the user's confirmation, not a second prompt.

`assignedToEmployeeCode` and `assignedAt` must appear **together**; either alone is an error. Only `ACTIVE` employees can receive custody — a resigned employee's code resolves to nobody, exactly like an unknown one.

### F-9 Cost visibility by omission

`stripCosts` deletes `purchaseCost` and `vendor` from the object for non-entitled roles. There is exactly one place that rule can drift out of sync with itself, and the client is built to trust it: `AssetTable` renders a Cost column only when `assets.some(a => "purchaseCost" in a)`, and `AssetDetail` gates on `"purchaseCost" in asset`.

### F-10 The exit checklist feed

`openAssignmentsFor(employeeId)` returns a leaver's unreturned, **non-consumable** holdings. It is fully implemented and **has no consumer yet** — phase 2's settlement preflight is its intended caller, where it renders as a **warning, never a blocker**. The reasoning is recorded in the source: unapproved attendance blocks a payroll run because the salary figure itself would be wrong; an unreturned laptop does not block a settlement, because the figure is right and the asset is a separate debt.

---

## User Roles & Permissions

`STAFF_ROLES = [EMPLOYEE, REPORTING_MANAGER]` · `HR_ROLES = [HR_ADMIN, SUPER_ADMIN]` · `DISPOSAL_ROLES = [HR_ADMIN, FINANCE_OFFICER, SUPER_ADMIN]`

| Endpoint | EMPLOYEE | REPORTING_MANAGER | HR_ADMIN | FINANCE_OFFICER | SUPER_ADMIN |
| --- | :-: | :-: | :-: | :-: | :-: |
| `GET /api/assets` | ✅ scoped | ✅ scoped | ✅ all | ✅ all | ✅ all |
| `GET /api/assets/:id` | ✅ scoped | ✅ scoped | ✅ | ✅ | ✅ |
| `POST /api/assets` | ⛔ | ⛔ | ✅ | ⛔ | ✅ |
| `PATCH /api/assets/:id` | ⛔ | ⛔ | ✅ | ⛔ | ✅ |
| `POST /:id/assign` | ⛔ | ⛔ | ✅ | ⛔ | ✅ |
| `POST /:id/return` | ⛔ | ⛔ | ✅ | ⛔ | ✅ |
| `POST /:id/retire` | ⛔ | ⛔ | ✅ | **✅** | ✅ |
| `POST /:id/mark-lost` | ⛔ | ⛔ | ✅ | ⛔ | ✅ |
| `POST /:id/repairs` | ⛔ | ⛔ | ✅ | ⛔ | ✅ |
| `PATCH /repairs/:id/receive` | ⛔ | ⛔ | ✅ | ⛔ | ✅ |
| `GET /repairs` | ⛔ | ⛔ | ✅ | ✅ | ✅ |
| `GET /me` (my holdings) | ✅ | ✅ | ⛔ | ⛔ | ⛔ |
| `GET /unacknowledged` | ⛔ | ⛔ | ✅ | ⛔ | ✅ |
| `POST /assignments/:id/acknowledge` | ✅ own | ✅ own | ⛔ | ⛔ | ⛔ |
| `POST /requests` | ✅ | ✅ | ⛔ | ⛔ | ⛔ |
| `GET /requests` | ✅ own | ✅ own + reports | ✅ all | ✅ all¹ | ✅ all |
| `PATCH /requests/:id/approve` \| `/reject` | ⛔² | ✅ own reports | ✅ any | ⛔² | ✅ any |
| `PATCH /requests/:id/cancel` | ✅ own | ✅ own | ⛔ | ⛔ | ⛔ |
| `POST /requests/:id/fulfil` | ⛔ | ⛔ | ✅ | ⛔ | ✅ |
| `GET /categories` | ✅ | ✅ | ✅ | ✅ | ✅ |
| `POST` \| `PATCH /categories` | ⛔ | ⛔ | ✅ | ⛔ | ✅ |
| `POST /import/preview` \| `/import/commit` | ⛔ | ⛔ | ✅ | ⛔ | ✅ |
| `POST /:id/attachments` | ⛔ | ⛔ | ✅ | ⛔ | ✅ |
| `POST /assignments/:id/attachments` | ⛔ | ⛔ | ✅ | ⛔ | ✅ |
| `GET /attachments/:id/url` | ✅ | ✅ | ✅ | ✅ | ✅ |
| `DELETE /attachments/:id` | ⛔ | ⛔ | ✅ | ⛔ | ✅ |

¹ `GET /requests` carries no `requireRole`, and `listRequests` treats only HR_ADMIN / SUPER_ADMIN as unscoped. A `FINANCE_OFFICER` falls into the non-HR branch, looks up their own `Employee` row, and — having none in the seeded setup — receives `[]`. Not an error path; just an empty list.

² Approve/reject carry no `requireRole`; the 403 comes from `assertCanDecide` in the service. An EMPLOYEE or FINANCE_OFFICER is rejected there because they are neither the resolved approver nor HR.

### Field-level visibility

| Field | EMPLOYEE | REPORTING_MANAGER | HR_ADMIN | FINANCE_OFFICER | SUPER_ADMIN |
| --- | :-: | :-: | :-: | :-: | :-: |
| `purchaseCost` | **absent** | **absent** | ✅ | ✅ | ✅ |
| `vendor` | **absent** | **absent** | ✅ | ✅ | ✅ |

"Absent" means the key is not present on the object at all — not `null`, not `""`. `GET /api/assets/attachments/:id/url` is the one read with **no scoping at all**: any authenticated user who knows an attachment id gets a signed URL for it.

---

## Inputs

### Create / update an asset

`POST /api/assets`, `PATCH /api/assets/:id` (update is `createAssetSchema.partial()`).

| Field | Type | Required | Constraints |
| --- | --- | :-: | --- |
| `categoryId` | uuid | ✅ | must exist |
| `name` | string | ✅ | trimmed, 1–200 |
| `assetTag` | string | ⛔ | trimmed, 1–50; auto-issued if omitted |
| `serialNumber` | string | ⛔ | trimmed, 1–100; **required** if the category says so |
| `model` | string | ⛔ | ≤ 100 |
| `notes` | string | ⛔ | ≤ 2000 |
| `purchaseDate` | `YYYY-MM-DD` | ⛔ | strict regex |
| `purchaseCost` | number | ⛔ | coerced, ≥ 0 |
| `currency` | `BDT` \| `USD` | ⛔ | defaults `BDT` |
| `vendor` | string | ⛔ | ≤ 200 |
| `warrantyExpiry` | `YYYY-MM-DD` | ⛔ | strict regex |
| `departmentId` | uuid | ⛔ | the owning cost centre |
| `location` | string | ⛔ | ≤ 200 |

### Other write bodies

| Endpoint | Body |
| --- | --- |
| `POST /:id/assign` | `{ employeeId: uuid, conditionOut: NEW\|GOOD\|FAIR\|DAMAGED, issueNote?: ≤1000 }` |
| `POST /:id/return` | `{ conditionIn: NEW\|GOOD\|FAIR\|DAMAGED, returnNote?: ≤1000 }` |
| `POST /:id/retire` \| `/mark-lost` | `{ note: 1–1000 }` — **required**, not optional |
| `POST /:id/repairs` | `{ fault: 1–1000, vendor?: ≤200, expectedBack?: YYYY-MM-DD, isWarranty?: boolean }` |
| `PATCH /repairs/:id/receive` | `{ cost?: ≥0, currency?, outcome?: ≤1000, conditionAfter? }` |
| `POST /requests` | `{ categoryId: uuid, reason: 1–1000 }` |
| `PATCH /requests/:id/approve` | `{ note?: ≤1000 }` |
| `PATCH /requests/:id/reject` | `{ note: 1–1000 }` — **required** |
| `POST /requests/:id/fulfil` | `{ assetId: uuid }` |
| `POST /categories` | `{ code: /^[A-Z_]+$/ ≤40, name: 1–100, requiresSerial?, isConsumable?, usefulLifeMonths?: int ≥1 \| null }` |
| `PATCH /categories/:id` | as above, **minus `code`** |

### Query parameters — `GET /api/assets`

| Param | Type | Effect |
| --- | --- | --- |
| `status` | one of the five computed statuses | **Parsed and validated, then ignored.** See [Edge Cases → EC-1](#edge-cases). |
| `categoryId` | uuid | filters |
| `departmentId` | uuid | filters (no UI control sends it) |
| `q` | string ≤100 | case-insensitive `contains` over `name`, `assetTag`, `serialNumber` |

`GET /api/assets/repairs?open=true|false` — anything other than those two literals is treated as `undefined` (all repairs).

### Attachment upload

Multipart. The **file** field is `file`; the **kind** arrives as a multipart *text* field named `kind`, validated on its own rather than as part of a JSON body. Limits come from the shared `DOCUMENT_LIMITS` used by employee documents — one file per request.

### Import file

`.xlsx` or `.csv`, **first worksheet only**, **header row required**. Headers are matched case-insensitively on trimmed text. Wholly blank rows are skipped (they are trailing whitespace from Excel, not rows the user meant).

| Column | Required | Notes |
| --- | :-: | --- |
| `assetTag` | ⛔ | unique in file **and** in the DB; auto-issued if blank |
| `categoryCode` | ✅ | matched case-insensitively against `AssetCategory.code` |
| `name` | ✅ | |
| `serialNumber` | ⛔ | unique in file **and** in the DB; required if the category says so |
| `model`, `vendor`, `location`, `notes` | ⛔ | free text |
| `purchaseDate`, `warrantyExpiry` | ⛔ | strict `YYYY-MM-DD` |
| `purchaseCost` | ⛔ | non-negative number |
| `currency` | ⛔ | `BDT` \| `USD`, upper-cased |
| `departmentName` | ⛔ | resolved case-insensitively; **created at commit** if unknown |
| `assignedToEmployeeCode` | ⛔ | must be an **ACTIVE** employee; requires `assignedAt` |
| `assignedAt` | ⛔ | requires `assignedToEmployeeCode`; not future; not before `purchaseDate` |
| `conditionOut` | ⛔ | defaults `GOOD` |

---

## Outputs

### `GET /api/assets` — one row per asset

```jsonc
{
  "id": "…", "assetTag": "BS-AST-00012", "name": "MacBook Pro 14",
  "serialNumber": "C02X…", "model": "A2442", "notes": null,
  "purchaseDate": "2025-03-12T00:00:00.000Z",
  "purchaseCost": "185000",          // ← ABSENT for employee / manager
  "currency": "BDT",
  "vendor": "Ryans Computers",       // ← ABSENT for employee / manager
  "warrantyExpiry": "2027-03-12T00:00:00.000Z",
  "departmentId": "…", "location": null,
  "lifecycle": "IN_SERVICE",         // stored
  "retiredAt": null, "retiredBy": null, "retirementNote": null,
  "category": { "id": "…", "code": "LAPTOP", "name": "Laptop",
                "requiresSerial": true, "isConsumable": false,
                "usefulLifeMonths": 36 },
  "status": "ASSIGNED",              // ← DERIVED, never stored
  "heldBy": {                        // ← DERIVED, independent of status
    "assignmentId": "…", "employeeId": "…",
    "employeeCode": "BS-EMP-00007", "fullName": "Nadia Rahman",
    "assignedAt": "2026-08-01T…", "conditionOut": "GOOD",
    "acknowledgedAt": null
  }
}
```

`GET /api/assets/:id` returns the same plus `department`, the **full** `assignments` history (newest first, each with the employee), `repairs` (newest first) and `attachments`.

### Import preview

```jsonc
{
  "rows": [ /* every row that parsed AND validated, in file order */ ],
  "issues": [
    { "rowNumber": 4, "column": "serialNumber",
      "message": "Duplicate serialNumber \"C02X…\" in this file (rows 4, 17)" },
    { "rowNumber": 9, "column": "categoryCode",
      "message": "Unknown category code \"LPTP\"" }
  ],
  "summary": { "assets": 142, "assignments": 96, "departmentsToCreate": 2 }
}
```

Issues are sorted by `rowNumber`. A duplicate names **every** offending row, not just the later ones — the user cannot tell which of two identical rows is the mistake without seeing both.

Commit returns `{ assetCount, assignmentCount }`, or a **400** whose `details.issues` is the same array.

### Signed attachment URL

`{ "url": "…", "expiresAt": "…" }` — valid for 300 seconds. Never prefetch or cache it.

---

## Validation Rules

| # | Rule | Where | Failure |
| --- | --- | --- | --- |
| V-1 | Category must exist on create | `createAsset` | 400 "Asset category not found" |
| V-2 | `requiresSerial` category needs a serial | `createAsset` | 400 "A serial number is required for X" |
| V-3 | …and on a category change during update | `updateAsset` | **409** (note: 409 here, 400 on create) |
| V-4 | `assetTag` unique | DB unique index | Prisma P2002 → 500 unless caught |
| V-5 | `serialNumber` unique when present | DB unique index | Prisma P2002 |
| V-6 | Category `code`/`name` unique | caught around the transaction | 409 "A category with this code or name already exists" |
| V-7 | Cannot turn on `requiresSerial` while serial-less assets exist | `updateCategory` | 409 "N asset(s) in this category have no serial number" |
| V-8 | Cannot assign a `RETIRED` / `LOST` asset | `assignAssetIn` | 409 |
| V-9 | Cannot assign an already-held asset | service **+ DB partial unique index** | 409 naming the holder |
| V-10 | Cannot return when nobody holds it | `returnAsset` | 409 "Nobody is currently holding this asset" |
| V-11 | Only the holder acknowledges | `acknowledgeAssignment` | 403 |
| V-12 | Double acknowledge | `acknowledgeAssignment` | **not an error** — idempotent |
| V-13 | Cannot retire while held | `retireAsset` | 409 "Take the asset back before retiring it" |
| V-14 | Marking lost does **not** require a free asset | `markAssetLost` | — (deliberate) |
| V-15 | Retire/mark-lost are terminal | both | 409 on any second transition |
| V-16 | Retire/mark-lost note required | `lifecycleSchema` | 400 "A note is required" |
| V-17 | Nobody decides their own request | `assertCanDecide` | 403 |
| V-18 | Caller must be the resolved approver, or HR | `assertCanDecide` | 403 "You are not the approver for this request" |
| V-19 | Only `PENDING` can be decided | approve/reject | 409 "already been decided" |
| V-20 | Rejection note non-empty after trim | `rejectRequest` | 400 |
| V-21 | Only the requester cancels, only while `PENDING` | `cancelRequest` | 403 / 409 |
| V-22 | Only `APPROVED` can be fulfilled | `fulfilRequest` | 409 |
| V-23 | One open repair per asset | `sendForRepair` | 409 "already has an open repair" |
| V-24 | Cannot send a retired/lost asset for repair | `sendForRepair` | 409 |
| V-25 | Cannot close a closed repair | `receiveFromRepair` | 409 |
| V-26 | Attachment kind must match its owner column | `asset.media.ts` | 400 |
| V-27 | Exactly one owner column | **DB `CHECK`** | constraint violation |
| V-28 | Import: required column present | `runPreview` | issue on the **header row**, once — not once per row |
| V-29 | Import: `uniqueInFile` values | `duplicateIssues` | issue on **every** offending row |
| V-30 | Import: tag/serial not already in the DB | `validateAllRows` | issue per row |
| V-31 | Import: `assignedAt` ⟷ `assignedToEmployeeCode` together | `makeValidateRow` | issue naming the missing one |
| V-32 | Import: `assignedAt` not future, not before `purchaseDate` | `makeValidateRow` | issue |
| V-33 | Import: employee must be **ACTIVE** | `loadImportContext` | "Unknown or inactive employee code" |
| V-34 | Import: any issue blocks the whole commit | `runCommit` | 400, nothing written |
| V-35 | Out-of-scope id | `getAsset` | **404**, never 403 |
| V-36 | Non-privileged account with no `Employee` row | `assetScopeFor` | sees nothing (fails closed) |

The `validateAll` database pass runs **only when the row-by-row pass produced no issues** — handing it half-built rows would produce errors about problems the user never made.

---

## Dependencies

### Internal modules

| Depends on | For |
| --- | --- |
| `auth` | `AccessTokenPayload`, `requireAuth`, `requireRole` |
| `employee` | `Employee` rows (holders), `employeeCode`, `reportingManagerId`, `employmentStatus` |
| `department` | the owning cost centre; the importer **creates** departments at commit |
| `event` | `emitEvent` + the `EventInput` shape |
| `media` | `uploadBuffer`, `destroyAsset`, `signedDocumentUrl`, `assetPublicId`, `assetUpload` (multer) |
| `payroll` | **money helpers only** — `dec`, `round2`, `toMoneyString`. No payroll logic. |
| `utils/audit` | `writeAudit` over the polymorphic `AuditLog` |
| `utils/import` | the whole preview/commit kernel |
| `config/prisma` | the singleton client |

The dependency on `payroll` is one-directional and confined to `payroll.money`. Nothing in payroll reads assets today; phase 2's rule is that **payroll reads assets, assets never write into payroll**.

### Database

`AssetCategory`, `Asset`, `AssetAssignment`, `AssetAttachment`, `AssetRequest`, `AssetRepair`, plus `IdCounter` (key `AST`) and `AuditLog`. Enums: `AssetLifecycle`, `AssetCondition`, `AssetAttachmentKind`, `AssetRequestStatus`, and payroll's `Currency`.

Migration: `20260804141016_asset_management`. It also carries the `PayrollAudit` → `AuditLog` index renames, so that one migration covers two features — a known deviation, recorded in the roadmap.

### External

- **Cloudinary** — attachment storage, via the `media` module.
- **exceljs** — `.xlsx` and `.csv` parsing. One library covers both formats so there is no second parser to keep consistent.
- **PostgreSQL-specific SQL** — the partial unique index and the `CHECK` constraint are hand-written in the migration because Prisma 7.9 supports partial unique indexes only behind the `partialIndexes` preview flag.

### Client

`client/lib/api/assets.ts` (28 functions), `client/lib/api/types.ts` (hand-mirrored — no shared package, deliberate), `client/components/asset/` (11 files, ~2,540 lines). One `AssetPage` component branches on `useSession().user.role` and is rendered by five one-line route files.

---

## Edge Cases

### EC-1 — The register's status filter has no effect *(confirmed)*

The UI's **Status** dropdown sends `?status=AVAILABLE`. The server's `listAssetsQuery` validates it. The controller passes the parsed query straight through:

```ts
const query = listAssetsQuery.parse(req.query)
res.json(await listAssets(req.user!, query))   // asset.controller.ts:75-76
```

But `AssetListFilters` declares `categoryId`, `departmentId`, **`lifecycle`** and `q` — there is no `status` key, and `listAssets` never reads one ([asset.service.ts:227-256](../../server/src/modules/asset/asset.service.ts#L227-L256)). Selecting a status returns the unfiltered list.

TypeScript does not catch it: `query` is a variable rather than an object literal, so excess-property checking does not apply, and every field of `AssetListFilters` is optional so nothing is missing. No test covers it either — the roadmap already records that `listAssets` has no dedicated unit tests.

The mismatch is not accidental in origin: `status` is *derived* and cannot be filtered in a `WHERE` clause without reproducing the derivation in SQL, whereas `lifecycle` is stored and can. Filtering `AVAILABLE` or `ASSIGNED` genuinely requires either a post-fetch filter or an `EXISTS` sub-query. What is missing is that the parameter accepts the derived vocabulary and then silently drops it.

### EC-2 — Seven built endpoints have no UI *(confirmed)*

Present in `client/lib/api/assets.ts`, called by **no component**:

| Function | Server endpoint | Consequence |
| --- | --- | --- |
| `receiveFromRepair` | `PATCH /repairs/:id/receive` | **A repair can be opened from the UI but never closed.** The asset reads `IN_REPAIR` indefinitely. |
| `fulfilAssetRequest` | `POST /requests/:id/fulfil` | An approved request can never reach `FULFILLED` from the UI. |
| `cancelAssetRequest` | `PATCH /requests/:id/cancel` | An employee cannot withdraw their own pending request. |
| `updateAsset` | `PATCH /assets/:id` | Assets can be created but not edited. |
| `createCategory` / `updateCategory` | `POST`/`PATCH /categories` | Categories are seed-only in practice. |
| `deleteAttachment` | `DELETE /attachments/:id` | Uploaded files cannot be removed. |

The gallery lists attachments and issues signed URLs but has no delete control. All seven are fully implemented and tested server-side; the gap is the client.

### EC-3 — Status and custody can disagree, and that is correct

`{ status: "IN_REPAIR", heldBy: {…} }` and `{ status: "RETIRED", heldBy: {…} }` are both reachable. The first is normal. The second arises only via mark-lost (which does not require a free asset) — a lost asset keeps its open assignment forever, because the person it was lost from is exactly who the record should name.

### EC-4 — `AVAILABLE` never carries a holder

`computeAssetStatus` returns `heldBy: null` explicitly in the `AVAILABLE` branch, which is unreachable with a non-null holder anyway — but it is written out so the type cannot be violated by a future edit.

### EC-5 — A retired asset with an open repair

Retiring requires no open *assignment*; it says nothing about repairs. An asset can be retired while at the vendor. The status ladder puts `RETIRED` first, so it reads `RETIRED`, and the open repair remains in `GET /repairs?open=true` forever — and per EC-2 there is no UI to close it.

### EC-6 — Consumables in the exit checklist

Excluded by `asset.category.isConsumable`. A mouse is issued, recorded and never chased. They still appear in `myHoldings` and in the register.

### EC-7 — Import: auto tags colliding with explicit ones

The commit bumps `IdCounter` past the highest `BS-AST-#####` tag appearing explicitly in the file **before** generating any auto tag in the same transaction. A file mixing explicit `BS-AST-00500` with blank tags therefore cannot self-collide.

### EC-8 — Import: a department named in two casings

`departmentsByName` is keyed lower-case and `createdDepartments` caches by lower-case key, so "Engineering" and "engineering" in the same file resolve to **one** created department. The `departmentsToCreate` count in the preview is likewise de-duplicated case-insensitively.

### EC-9 — Import: preview passes, commit fails

`runCommit` re-runs the full preview. Another admin's import landing in between can turn a clean preview into a 400. The wizard renders `error.details.issues` in the same table as the preview issues rather than showing a bare string.

### EC-10 — An empty import file

`presentHeaders` returns an empty set, and `missingColumns` returns `[]` in that case rather than reporting every required column as missing — which would bury the real error. A file with no header row at all throws 400 "The file has no header row" from the parser.

### EC-11 — `assignedAt` exactly equal to `purchaseDate`

Permitted. The check is `<`, so same-day issue on the purchase date passes.

### EC-12 — A manager viewing their own holdings

`assetScopeFor` puts the manager's own `Employee` id into `employeeIds` alongside their reports', so their own holdings appear in both "What I'm holding" and "My team's holdings".

### EC-13 — Finance requesting an asset

`POST /requests` is `STAFF_ROLES` only, so a Finance Officer cannot submit one. They can read `GET /requests`, which returns `[]` for them (see footnote ¹ above).

### EC-14 — An attachment URL is unscoped

`GET /api/assets/attachments/:id/url` requires authentication and nothing else. Any authenticated user with an attachment id — including an employee — receives a signed 5-minute URL. Ids are UUIDs and are not enumerable from a scoped read, but the endpoint itself applies no ownership check.

### EC-15 — Deleting an asset

There is no delete endpoint for assets, categories, assignments, requests or repairs. `AssetAttachment` cascades on asset/assignment delete at the database level, which nothing exercises.

### EC-16 — An out-of-range date is silently rolled over *(confirmed)*

Every date column in this module validates the *shape* `YYYY-MM-DD` with a regex and nothing more. The importer's `parseIsoDate` adds a `Number.isNaN(getTime())` check, which a rolled-over date passes:

```text
"2026-02-31"  →  Tue Mar 03 2026
"2026-04-31"  →  Fri May 01 2026
```

So `purchaseDate`, `warrantyExpiry` or `assignedAt` of `2026-02-31` is accepted and stored as 3 March — by `createAssetSchema` and by the importer alike. The `assignedAt` "not in the future" and "not before `purchaseDate`" checks then run against the **rolled-over** date, not the one typed. The same gap exists in [operating-costs.md → EC-3](operating-costs.md#edge-cases), which is where it is most visible in practice.

### EC-17 — Two currencies in the register

`purchaseCost` carries its own `currency` per asset. Nothing in phase 1 sums asset costs, so no cross-currency total exists to be wrong. Phase 2's book-value report inherits the problem, and the roadmap flags it as an open question.

---

## Technical Notes

### The partial unique index

```sql
CREATE UNIQUE INDEX "AssetAssignment_open_per_asset"
  ON "AssetAssignment" ("assetId")
  WHERE "returnedAt" IS NULL;
```

Hand-written in the migration. *"An asset cannot be in two people's hands at once… without this, a double-submitted handover form puts one laptop on two open records and the register reports it as held by whichever row a query happens to return first."* Prisma 7.9 supports native partial unique indexes only behind the `partialIndexes` preview flag; revisit if it goes stable.

The service's 409 fires *before* the index does. The index is the guarantee; the 409 exists to turn a constraint violation into a message naming who is holding the thing.

### The `CHECK` constraint

```sql
ALTER TABLE "AssetAttachment"
  ADD CONSTRAINT "AssetAttachment_one_owner"
  CHECK (("assetId" IS NULL) <> ("assignmentId" IS NULL));
```

Prisma cannot express "exactly one of these two". A service guard alone would hold only for as long as every future caller remembers it.

### `assignAsset`'s optional `tx`

```ts
export function assignAsset(
  assetId: string, input: AssignInput,
  actor: AccessTokenPayload,
  tx?: Prisma.TransactionClient   // ← required by fulfilRequest, not optional in spirit
): Promise<AssetAssignment> {
  if (tx) return assignAssetIn(tx, assetId, input, actor)
  return prisma.$transaction((t) => assignAssetIn(t, assetId, input, actor))
}
```

Compare the `EventTx` brand in [event-logging.md](event-logging.md), which solves the inverse problem — there, the type system *forbids* passing the global client.

### Two passes in the importer

A referenced row routinely appears below the row referencing it, so assignments cannot be created in the same loop as assets. Pass 2 indexes `createdAssets[i]` positionally against `rows[i]`, which is safe because pass 1 pushes one entry per row in file order.

### The event that has no row to point at

`assetImportedEvent` sets `entityId: "IMPORT"` — a stable sentinel rather than an id, because the import itself has no single row. One event carrying the counts, never 142 feed lines.

### Manager audience: `undefined` vs `null`

`assetAssignedEvent` leaves `managerEmployeeId` **undefined** so `emitEvent` resolves the reporting line — a manager should see what their report is holding. `assetLifecycleEvent` sets it explicitly **null**, suppressing the manager audience: retiring an asset is a decision about a thing, not about a person, even when somebody was holding it. The distinction is documented in [event-logging.md](event-logging.md).

### `AuditLog`, not `AssetAudit`

Assets use the shared polymorphic `writeAudit(tx, entry)` with entities `ASSET`, `ASSET_ASSIGNMENT`, `ASSET_REQUEST`, `ASSET_REPAIR`, `ASSET_CATEGORY`. `AttendanceAudit` remains separate because it has a real FK with `onDelete: Cascade` that a polymorphic table cannot express.

### A stray empty directory

`client/app/(dashboard)$r/assets` exists on disk, contains no files, and is untracked by git (git does not track empty directories). It produces no route and appears to be a shell artifact. Harmless; safe to delete.

### What phase 2 will add

Designed and written up in `docs/superpowers/ROADMAP.md` (Piece 4), explained and **declined by the user on 2026-08-05**. Phase 1 left every seam open deliberately:

1. **`AssetRecovery`** — pricing a missing or damaged item as a debt, with a waiver path. A waived recovery is kept, not deleted: *"we chose not to charge her"* is precisely what an auditor asks about. **The amount is typed by a person, never computed** — book value, replacement cost and original cost are three defensible answers, and a formula here silently arbitrates a dispute about somebody's money.
2. **Wiring recoveries to money** — a `PayrollAdjustment` deduction mid-employment, `Settlement.outstandingDeductions` at exit. The dependency must stay one-directional; `expense.sweep.ts` is the precedent for how.
3. **The book-value report** — straight-line, derived on read, never stored: `bookValue = max(0, purchaseCost × (1 − monthsElapsed / usefulLifeMonths))`. `usefulLifeMonths` is already a column and already seeded. A null cost, date or life reports as `unknown`, **never as zero**.
4. **The settlement exit checklist** — `openAssignmentsFor` already exposed and waiting. A **warning, never a blocker**.

Three questions were asked and set aside: what triggers a pending recovery becoming a deduction; whether book value converts to BDT or reports per currency; and whether marking an asset lost offers to price a recovery in the same dialog.

### Known deferred minors

From the roadmap, all judged non-blocking at final review: the `AuditLog` rename statements landed inside the asset migration; `updateAsset`, `listAssets`, `listCategories`, `createCategory` and `updateCategory` have no dedicated unit tests; and `asset.requests.ts` performs read-only employee lookups on the base Prisma client inside `$transaction` callbacks.

---

## Files Reviewed

### Server — `server/src/modules/asset/`

| File | Lines | Purpose |
| --- | --: | --- |
| `asset.service.ts` | 545 | Register CRUD, tags, categories, retire, mark lost |
| `asset.assignments.ts` | 279 | The custody ledger; `openAssignmentsFor` |
| `asset.requests.ts` | 351 | Request lifecycle and approver resolution |
| `asset.repairs.ts` | 141 | Send/receive repair, open-repairs list |
| `asset.media.ts` | 203 | Attachments over the shared media service |
| `asset.import.ts` | 442 | Column spec, row validator, two-pass writer |
| `asset.events.ts` | 185 | Six event builders |
| `asset.access.ts` | 57 | `assetScopeFor`, `stripCosts`, `canSeeCosts` |
| `asset.status.ts` | 33 | `computeAssetStatus` — pure, no Prisma |
| `asset.types.ts` | 36 | `AssetComputedStatus`, `HeldBy`, `StatusInput` |
| `asset.validators.ts` | 101 | Every Zod schema |
| `asset.controller.ts` | 390 | Thin handlers |
| `asset.routes.ts` | 126 | Router; literal paths before `/:id` |
| `*.test.ts` × 9 | ~1,530 | See [Testing Checklist](#testing-checklist) |

### Server — shared

`server/src/utils/import/{import.run,import.parse,import.types}.ts` (+2 test files) · `server/src/utils/audit.ts` · `server/src/modules/media/{media.service,media.upload}.ts` · `server/src/modules/payroll/payroll.money.ts` · `server/src/modules/event/event.emit.ts` · `server/src/middleware/{requireAuth,requireRole,errorHandler}.ts` · `server/src/app.ts`

### Database files

`server/prisma/schema.prisma:905-1116` · `server/prisma/migrations/20260804141016_asset_management/migration.sql` · `server/prisma/seed.ts:272-299` (eight seeded categories)

### Client files

`client/lib/api/assets.ts` · `client/lib/api/types.ts:703-…` · `client/components/asset/` (11 files) · the five one-line pages under `client/app/(dashboard)/{admin,hr,finance,manager,employee}/assets/` · `client/components/*/nav-config.ts`

### Documentation

`docs/superpowers/specs/2026-08-04-asset-management-phase1-design.md` · `docs/superpowers/plans/2026-08-04-asset-management-phase1.md` · `docs/superpowers/specs/2026-07-30-asset-management-design.md` · `docs/superpowers/ROADMAP.md` · `CLAUDE.md`

**Not parsed:** `docs/HR-Payroll-System-Specification.docx` and `.pdf` are binary and were not read. Nothing in this document is sourced from them.

---

## Testing Checklist

### Automated coverage that exists

Nine Vitest files, ~1,530 lines, all mocking Prisma via `vi.mock("../../config/prisma", …)`. Notable assertions:

- **Access** — fails closed for a privileged-role account with no `Employee` row; manager scoping is by **open** custody only; `stripCosts` does not mutate its argument.
- **Assignments** — 409 on double-assign / retired / lost; return closes the **same row**; return does **not** touch `assignedAt` or `conditionOut`; damaged return creates nothing; acknowledge is idempotent and 403s on someone else's; consumables excluded from `openAssignmentsFor`.
- **Requests** — approver resolution including a manager's own request; 403 on self-approval; HR override; 409 on a non-pending decision; 400 on an empty **and** whitespace-only rejection note; `fulfilRequest` creates exactly one assignment; list scoping per role.
- **Service** — tag padding; serial enforcement; audit row in the same transaction; retire blocked while held; mark-lost **not** blocked; `getAsset` 404s (not 403s) out of scope and scopes the lookup rather than filtering after the fetch.
- **Status** — the precedence ladder, and that `heldBy` survives `IN_REPAIR`.
- **Events** — audience per event; `WARNING` on damaged return; manager audience suppressed on lifecycle events; one event per import.
- **Import** — every validator branch; **both** rows named on a duplicate serial; preview writes nothing; commit writes nothing when one row is bad; `acknowledgedAt: null` + `IMPORT` audit; `IdCounter` bumped past the highest imported tag.
- **Media** — owner column set correctly per kind; 404 before any Cloudinary call; blob destroyed **before** the transaction opens.
- **Routes** — 401 without a token; Finance create 403 but retire 200; manager assign 403; employee import 403; `/me` and `/categories` not matched as `/:id`.

Run: `cd server && npm test`, or `npx vitest run src/modules/asset`.

### Manual QA — register and custody

- [ ] Create an asset in a `requiresSerial` category **without** a serial → 400 naming the category.
- [ ] Create one in `PERIPHERAL` (`requiresSerial: false`) without a serial → 201.
- [ ] Create without `assetTag` → tag is `BS-AST-` + five digits, one higher than the last.
- [ ] Assign to an employee → status flips to `ASSIGNED`, `heldBy` names them, `acknowledgedAt` is null.
- [ ] Assign the same asset again → 409 naming the current holder.
- [ ] As that employee, open `/employee/assets` → the item is listed with an **Acknowledge** button.
- [ ] Press Acknowledge → `acknowledgedAt` set; the row leaves HR's Unacknowledged tab.
- [ ] Press Acknowledge again (via API) → 200, row unchanged, no new audit row.
- [ ] As a *different* employee, acknowledge that assignment → 403.
- [ ] Return `DAMAGED` → the assignment closes, the event severity is `WARNING`, **no charge or debt is created anywhere**.
- [ ] Verify the closed row kept its original `assignedAt` and `conditionOut`.
- [ ] Re-assign the returned asset → a **new** row; the old one is untouched.

### Manual QA — requests

- [ ] Employee with a reporting manager submits → the manager sees it under Approvals; HR sees it too.
- [ ] Employee with **no** reporting manager submits → only HR sees an actionable row.
- [ ] A manager submits → it goes to *their* manager, or to HR if they have none.
- [ ] The approver tries to approve their own → the button is absent in the UI **and** the API 403s.
- [ ] Reject with an empty note → 400. With a whitespace-only note → 400.
- [ ] Approve, then approve again → 409.
- [ ] HR overrides a manager's pending request → allowed.
- [ ] Employee cancels their own pending request **via API** (no UI — see EC-2) → `CANCELLED`, no event.
- [ ] Fulfil an approved request **via API** → one assignment created, request `FULFILLED`, exactly one `asset.assigned` event and **no** second event.
- [ ] Fulfil a `PENDING` request → 409.

### Manual QA — repairs and lifecycle

- [ ] Send a **held** asset for repair → succeeds; status reads `IN_REPAIR`; `heldBy` still names the holder.
- [ ] Send it again → 409.
- [ ] Receive it with a cost **via API** (no UI) → repair closes, status returns to `ASSIGNED`.
- [ ] Retire while held → 409 "Take the asset back before retiring it".
- [ ] Return, then retire with a note → `RETIRED`; event reaches HR **and** Finance.
- [ ] Retire without a note → 400.
- [ ] Mark a **held** asset lost → succeeds; the open assignment stays open.
- [ ] Mark a retired asset lost → 409, and retire a lost asset → 409.
- [ ] As FINANCE_OFFICER: retire → 200; mark-lost → 403; assign → 403; create → 403.

### Manual QA — visibility

- [ ] As EMPLOYEE, `GET /api/assets` → only assets you currently hold.
- [ ] As REPORTING_MANAGER → yours plus your direct reports', **currently held only** (return one and confirm it disappears).
- [ ] Inspect a manager's response body → **no `purchaseCost` key and no `vendor` key at all** (not null — absent).
- [ ] Confirm the register table renders **no Cost column** for a manager.
- [ ] `GET /api/assets/:id` for an asset outside your scope → **404**, not 403.
- [ ] As HR_ADMIN → `purchaseCost` and `vendor` present.

### Manual QA — attachments

- [ ] Upload a `PHOTO` to an asset → 201.
- [ ] Upload a `CONDITION_OUT` to an **asset** → 400 "is a handover attachment".
- [ ] Upload a `PHOTO` to an **assignment** → 400 "is an asset attachment".
- [ ] Upload to a non-existent asset → 404, and confirm nothing reached Cloudinary.
- [ ] Fetch a signed URL, wait > 5 minutes, retry the same URL → expired.
- [ ] Confirm the stored value is a `publicId`, not a URL.

### Manual QA — import

- [ ] Upload a file with no header row → 400 "The file has no header row".
- [ ] Omit the `name` column entirely → **one** issue on row 1, not one per row.
- [ ] Repeat a serial across rows 4 and 17 → issues on **both**, each naming both.
- [ ] Repeat an *empty* serial across many rows → **no** issue.
- [ ] Use a serial already in the database → issue on that row.
- [ ] Set `assignedToEmployeeCode` with no `assignedAt` → issue, and vice versa.
- [ ] Use a resigned employee's code → "Unknown or inactive employee code".
- [ ] Set `assignedAt` tomorrow → issue. Set it before `purchaseDate` → issue. Set it **equal** to `purchaseDate` → accepted.
- [ ] Name a new department → preview reports `departmentsToCreate: 1`; nothing is created yet.
- [ ] Confirm the preview created **zero** rows in every table.
- [ ] Commit a file with one bad row → 400, and confirm **nothing** was written.
- [ ] Commit a clean 3-row file with 2 assignments → `{ assetCount: 3, assignmentCount: 2 }`, two `AssetAssignment` rows with `acknowledgedAt: null`, `IMPORT` audit rows, and **exactly one** `asset.imported` event.
- [ ] Mix an explicit `BS-AST-00500` with blank tags in one file → auto tags start above 500.
- [ ] Include "Engineering" and "engineering" → **one** department created.
- [ ] Upload the same `.csv` and `.xlsx` content → identical previews.

### Regression watch

- [ ] **EC-1**: after any fix, confirm `?status=ASSIGNED` actually filters — and add the test the roadmap notes is missing.
- [ ] **EC-2**: if repair-receive UI is added, confirm an asset can leave `IN_REPAIR` without a database edit.
- [ ] Confirm no code path stores a `status` string on `Asset` — the whole module depends on it staying derived.
- [ ] Confirm no code path updates an `AssetAssignment` other than to close it or acknowledge it.
