# Supplies are asset categories that do not track individually

People need to request stationery, and stationery is not an asset. An `Asset` is one row,
one thing, one tag, with custody, a condition at both ends and a return; there is no quantity
anywhere in the model. Recording pens as assets would produce `BS-AST-00131 · Blue pen`
followed by `BS-AST-00132`, and a request for ten of them could not be fulfilled at all,
because fulfilment assigns exactly one asset to one employee.

So a Supply is an `AssetCategory` carrying `tracksIndividually: false`. It can be requested,
approved and fulfilled through the same pipeline, but fulfilment records **a quantity and a
note** and creates **no `Asset` and no `AssetAssignment`**.

## Considered options

A separate `SupplyCategory` table is cleaner in theory — `AssetCategory` now holds rows that
are not about assets — but it duplicates the category CRUD, the classification column and
the request foreign key three times over to express one boolean.

## Consequences

There are now two adjacent booleans on a category and they mean different things.
`isConsumable` means *never expected back* — a mouse, which is still a registered row with a
tag, simply never chased at exit. `tracksIndividually: false` means *no row at all*. A mouse
is consumable **and** individually tracked; a pen is neither. The glossary keeps Consumable
and Supply as separate terms for this reason.

Money for supplies is **not** linked to the request. The request records that ten pens were
issued; the cost arrives later on a supplier invoice covering a month, recorded as an
`OperatingCost` under a new `STATIONERY` category. Pricing each fulfilment would require a
figure nobody types accurately and would then double-count against the real invoice.
