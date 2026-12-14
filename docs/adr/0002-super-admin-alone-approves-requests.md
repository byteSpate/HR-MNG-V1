# Super Admin alone approves requests, replacing the reporting-manager routing

Asset requests were routed to `employee.reportingManagerId`, falling back to HR — attendance
and leave use the same rule, and the reasoning was that "does this person need a second
monitor?" is a judgement a manager has and HR does not. We are replacing it: **Super Admin
approves every request, of every kind, and nobody else can.** What changed is the stakes.
Approval used to mean "hand them one from the cupboard" and moved no money; now it can mean
"go and buy a laptop", and that purchase reaches the ledger through capitalisation. Authority
to commit company money sits at the top, not with each reporting manager.

## Consequences

`resolveApprover` becomes dead code, and the `asset.request.submitted` event currently
targets the resolved approver — that notification must be repointed at Super Admin or new
requests will notify nobody.

Reporting Managers keep **visibility** of their reports' requests and lose the decision. An
advisory endorsement was considered and rejected: a signal that gates nothing gets ignored
and then misleads everyone who assumes it means something.

**Super Admin is now a single point of failure for every request, including a request for
pens.** This was raised and accepted deliberately. Two mitigations were offered and declined
for now — approval by HR below a value threshold, and letting HR decide the `REPAIR` and
`RETURN` kinds, which commit no money. If the bottleneck bites, the second is the one to
reach for: it keys off `kind`, which the model already knows, rather than off an amount the
request does not carry.
