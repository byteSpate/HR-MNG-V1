# KPI

Each person has a scorecard for a period. It holds targets that add up to 100 marks, and shows what
they reached. Code: `server/src/modules/kpi/` and `client/components/kpi/`.

## Who can do what

| Person | Can do |
|---|---|
| HR Admin, Super Admin | Set targets, accept results, check months, save the final score. Never for themselves |
| Super Admin | Also opens a final score again |
| Reporting Manager | Reads the scorecards of the people who report to them now |
| Everyone | Reads their own started scorecard, adds results by hand, answers a check |

`kpi.access.ts` holds these rules. Every page, list and file goes through it.

## The rules of the numbers

- A period starts and ends at midnight in Dhaka. The end is not included.
- One KPI never gives more than 100% of its marks.
- No result is not 0. Marks without a result are never moved to another KPI.
- A percentage is one total divided by another. Percentages are never averaged.
- Work with due dates: on time 100%, 1 to 15 days late 70%, later 40%, nothing 0%.
- Ratings start at exactly 90, 75, 60 and 40, so 89.6 is "Exceeds".

## KPIs that the app counts

`kpi.metrics.ts` lists them and `kpi.sources.ts` reads them. A source returns records, never a bare
number, so the list behind a number always matches it.

| KPI | What counts | The fact it reads, which later edits cannot move |
|---|---|---|
| Opportunities won | Deals that are Won now | `wonByEmployeeId`, `closedAt` |
| Value of deals won | The prices of those deals, added up in taka. No price adds 0 | `wonByEmployeeId`, `closedAt`, `amount` |
| New opportunities | Deals added, but not a hand-over copy | `firstOwnerEmployeeId`, `createdAt` |
| Customer visits | Completed meetings at the customer. One customer on one day counts once | `completedMode`, `completedEmployeeIds`, `scheduledAt` |
| Follow-ups on time | Customer tasks. Not Project tasks, cancelled tasks or "I did this" | `firstDueOn`, `doneMarkedAt` |

Old rows got these facts from the audit log. A row without the fact stays empty and is not counted.
HR sees how many there are. Do not fill them in from the current owner or `updatedAt`.

To change how a KPI is counted, raise its `version`.

## The link to the Sales target

`kpi.sales-target.ts` is the only link to the target on the Sales overview, and it only reads. It is
for the KPI "Value of deals won".

- It suggests an amount: the part of the yearly target that belongs to the KPI dates. HR presses
  "Use this amount" or writes another one.
- A Sales target never changes a KPI target. When Sales changes it, HR sees a notice, then changes
  the KPI or keeps it (audit action `KEEP_TARGET`).
- The missed amount that Sales carries to the next quarter is left out. If it were used, a person
  could lose marks twice for one bad quarter.
- Everybody who sees the scorecard sees the total. The price of one deal goes only to a person who
  can open that deal in the Sales Hub.

## Final scores

A check or a final score saves a full copy of the lines and the records behind them (`kpi.snapshot.ts`).
A final score is read from that copy, so later changes in Sales do not move it.

## Not connected on purpose

KPI does not read quotations, attendance, leave, payroll or accounting. A rating changes no salary or bonus.

## Step guides ("Start here")

Each KPI page has a short list of first steps for the person who reads it. **Show me** lights the real
place on the page and says what to do. A step gets its tick when the work is really done, with or
without the guide. **Not now** puts the list away, and the `?` in the header brings it back. The words
are in English and Bangla. Button names stay in English, because that is what is on the screen.

- **Lists:** `client/lib/guides/guides.ts`. A guide is only data: steps, and for each step the places
  (`at`) with their words. A stop with `press` waits until the next place opens or the work is saved.
- **Places:** `data-guide="name"` on the element. **Rules:** `client/lib/guides/run.ts`.
  **Which steps can be shown now:** `client/lib/guides/kpi-states.ts`.
- **Saved work:** a form calls `useGuide()?.done("step")` after the server accepted it.
- **Server:** `server/src/modules/guide/`, table `GuideMark` (one row for each finished step) and
  `GuideSetting` (the language). Step names must be the same on both sides; a client test checks it.
- **A new feature** needs a new list, the same step names on the server, `data-guide` names, and
  `<StartHere guide="..." />` on its page. It needs no new guide code.
