# O3b stop: publication integrity and retained receipt parity

Status: reproduced while migrating the existing S4 display regression.
Owner: OpenPane maintainer.
Condition: **false source assertion** in display storage/receipt parity.

## Reproduction

After building:

```sh
node --test --test-name-pattern='delivery refuses a publication' tests/host/ui-display.test.mjs
```

The enabled original regression now constructs public `openUiShell`/`UiService`
with disposable current-schema SQLite, retained authority and generated test
release/selection keys. It verifies the signed context, publishes a surface and
successfully reads it. An independent SQLite connection changes only that
publication's `publishedAtMs` by one. Schema and SQLite integrity still pass;
authority, signed selection, event bytes/digest and publication ID are untouched.

Expected, preserving the original assertion: delivery refuses the metadata that
disagrees with the retained publication receipt; status retains the original
receipt. Observed: delivery succeeds. The test fails with `Missing expected
rejection`. The original embedded-owner version, run separately from disposable
scratch without the now-inapplicable signed transport parser, passes the same
metadata mutation and assertion. This is not a missing signed fixture or a
hardware-only gate.

## Source and port gap

`DisplayDatabase.publication` checks scope, sequence, surface ID, event digest
and canonical equality of publication metadata with its separately persisted
receipt. `receipt` remains independently readable when publication metadata is
invalid. The existing test explicitly asserts both behaviors.

The extracted SQLite adapter stores `DisplayPublicationRow` as one JSON value.
Its `receipt` method derives the receipt from that same publication on every
read. Its publication enumeration decodes JSON without the original identity
checks. The service page parser checks shape, which does not detect this valid
metadata change. There is no independent original receipt against which to
reconcile it. The S1 mapping that publication CAS includes retained receipt and
history atomically therefore overstates source parity.

## Exact unblock action

Correct the public display storage contract and reference adapter to retain the
original receipt independently of mutable history, with coupled atomic writes
and explicit retained-head/surface identity validation. Preserve the original
publication/event identity checks and make corruption refuse delivery without
changing the original receipt. Qualify replay/status, snapshot/delta/latest
reads, compaction, restart/restore and failure at each coupled write boundary
against SQLite and the independent async adapter. Specify current-schema
handling explicitly; do not repair or rotate authority or silently discard
publications. A different intended product contract requires an explicit
maintainer correction to this source assertion and its acceptance test.

Keep the enabled regression and its terminal rejection assertion. Do not route
it back through the embedded owner, derive the reference receipt from the same
damaged value, weaken the assertion or introduce a host display coordinator.
After relevant conformance passes, resume the remaining S4 fixture/caller
migration and deletion gate, then S5/S6. No duplicate live owner, uncertain
action replay, authority race or false hidden-window health is claimed here.
