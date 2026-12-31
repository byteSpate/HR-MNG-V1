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
| Customers visited | Different customers, each once in the period. Completed meetings at the customer, and "I did this" saved as Visit follow-up with an account. Not planned tasks | the visit facts below, and `firstDueOn` of the log |
| Customer visits | Completed meetings at the customer. One customer on one day counts once | `completedMode`, `completedEmployeeIds`, `scheduledAt` |
| Customer meetings | Completed meetings at any place or online | `completedMode`, `completedEmployeeIds`, `scheduledAt` |
| Follow-ups on time | Customer tasks. Not Project tasks, cancelled tasks or "I did this" | `firstDueOn`, `doneMarkedAt` |

Old rows got these facts from the audit log. A row without the fact stays empty and is not counted.
HR sees how many there are. Do not fill them in from the current owner or `updatedAt`.

To change how a KPI is counted, raise its `version`.

**Shared with the team (version 2, 2026-12-31).** "Opportunities won" and "New opportunities" count
for the person in the table, and for everybody of the same Sales Team who works on that account
(`kpi.source.team.ts`). A person with no team gets only their own. "Value of deals won" and the Sales
targets stay with the winner alone, so money is never counted twice.

A counted KPI starts on the first day of the period. HR can choose an earlier day for one KPI
(`KpiLine.countFrom`), for a team whose older work must count too (owner, 2026-12-29). The scorecard says
"Counted from" that day. The older records count in the first month's check. "Progress by month" shows
only the months of the period, so it leaves them out. If an earlier period already counted them, they count twice.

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

Each KPI page has a short list of first steps. See [guides.md](guides.md).
