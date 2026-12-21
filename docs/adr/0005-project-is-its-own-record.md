# A Project is its own record, one per Won Opportunity, started by hand

[ADR 0006](0006-won-sales-carry-a-type.md) replaces the manual start rule for new wins.

Revision §26 dropped the Project table and let "Project" mean the Opportunity itself. On
2026-09-28 the owner reversed that: the delivery work after a Win (team, milestones, what is
done, daily log) needs a record of its own. We made it exactly one Project per Opportunity,
started with a button on a Won Opportunity rather than made automatically, because some Won
Opportunities (a box sale) need no delivery work and an automatic Project would leave empty
rows to cancel. Money stays in the Opportunity's Money section, not on the Project, so the
2026-09-24 "one money page" decision holds.

## Considered Options

- One Project covering several Opportunities (the Networking one and its Hand-over software
  one): rejected. Each has its own owner, team and money; the account's Projects tab shows
  them side by side instead.
- A separate task system for Projects: rejected. Project Tasks are `SalesTask` rows with a
  `projectId`, so one person's to-dos stay in one list with one set of reminders.
