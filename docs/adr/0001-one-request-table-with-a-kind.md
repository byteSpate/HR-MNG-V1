# One request table with a kind, not three tables

Employees make three shapes of ask about company property — give me a new thing, fix my
thing, take my thing back — and we model all three as rows in `AssetRequest` discriminated
by a `kind` column, rather than as three tables. The deciding requirement was a single
tracking view spanning every ask a person has made; three tables would mean three queries,
three status enums and three UIs free to drift apart. A fourth kind for services was
considered and rejected: recurring spend is already modelled as a `CostCommitment`, and a
service request would have closed in a `FULFILLED` state recording nothing checkable.

## Consequences

The kinds carry genuinely different data, so `categoryId` (required today) and a new
`assetId` both become nullable, with validity depending on `kind` and enforced by a database
`CHECK` per kind. That is deliberate and is not a sign the table wants splitting. The
precedent is `AssetAttachment`, which already uses a `CHECK` to guarantee exactly one of
`assetId` / `assignmentId` is set.

Quantity applies only to Supply requests. A request for a registered Asset stays strictly
one-to-one — two monitors is two requests — because fulfilment writes a single
`fulfilledAssetId` and an assignment is one asset to one person.
