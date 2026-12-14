# Expense approvals batch; rejections do not

Approving an expense claim sent one email per claim. An administrator working through a
backlog of twelve claims from one person sent that person twelve emails, and there was no
bulk control, so it also cost twelve clicks. We are adding **bulk approve, and deliberately
not bulk reject.** One sweep sends one email per employee, listing what was approved.

The asymmetry is the decision, and it is not squeamishness about destructive actions. A
reject note is **required** (`expense.validators.ts`), because it is written for one specific
claim; a bulk reject would force one sentence across all of them, and "missing receipt" that
is true for three claims and wrong for the fourth is worse than no reason at all. `REJECTED`
is also terminal here — there is no reopen route, and employee edit and delete are
owner-and-`PENDING`-only — so a mistaken bulk reject cannot be undone by anyone, and the
employee re-files every claim from scratch. Against that, bulk reject buys almost nothing:
rejections are rare, so they were never the volume being complained about.

A daily digest job was designed first and discarded. `attendance-digest.job.ts` is the
precedent and it would have worked, but grouping at the moment of the decision beats grouping
on a clock: the email arrives immediately, describes exactly what the administrator just did,
and needs no cron, no digest hour, and no answer to "what about claims approved before the
job existed".

**A batch is best-effort, not all-or-nothing.** Approval resolves an exchange rate against
each claim's own spend date, so one USD claim with no covering rate throws while the other
eleven are fine. All-or-nothing would let one missing rate block eleven correct approvals.

## Consequences

**The batch cannot be a single transaction.** Best-effort requires that a failure not roll
back its neighbours, so it is a loop of per-claim transactions with the email sent once at the
end. Each claim keeps its own audit row, its own `Event`, and its own ledger accrual.

**There is one approval email function, always taking a list.** A single approval is a batch
of one. Two shapes would be two code paths that drift, which is how the claims table came to
print raw ISO timestamps while the report did not. Rejection keeps its own single-claim email.

**The approve note does not survive into bulk.** It is optional, and one note glued to twelve
claims is the same defect that ruled out bulk reject. It stays on single approve.

**The email cannot use the template's money table for a mixed-currency sweep.** `MoneyTable`
carries exactly one `netValue`, and a batch spanning BDT and USD has two totals that must
never be added. Per-currency totals go in `facts` rows instead.

The review queue gains tick boxes and an employee filter rather than fixed per-employee
sections. Because the grouping into one-email-per-employee happens server-side, the screen is
free either way — and a filter still gives the per-employee sweep while also allowing a sweep
of small claims across everybody, which fixed sections would forbid.
