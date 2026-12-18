Historical O3b working note; superseded. See docs/review/o3b-known-issues.md.

# O3b stop: publication integrity and retained receipt parity

Status: maintainer decision implemented; public-owner regression and both adapter integrity suites pass.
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

## Maintainer decision and resolution

Preserve the original DisplayDatabase contract. Schema 5 now stores independent
receipt/input-digest, surface-pointer and global-head rows alongside history.
The four writes share the caller's admitted transaction. Earlier schemas refuse
without mutation; there is no compatibility migration, corruption repair,
authority rotation or discarded publication. The public storage contract states
these obligations explicitly.

SQLite and the independent asynchronous adapter validate publication scope,
sequence, surface pointer, canonical event digest and canonical metadata equality
against the retained receipt. Enumerations include retained receipt identities,
so changing scope/sequence or removing history cannot hide a publication. Status
reads the independent original receipt even when delivery refuses. Compaction
validates before removing superseded history/receipts, preserving current live
surfaces, tombstones, receipts and the independent global head.

The original migrated `delivery refuses a publication` regression passes with
its rejection and retained-status assertions unchanged. The public runner
`runDisplayStorageConformance` qualifies exact insertion replay/CAS, receipts,
latest, historical snapshot, delta, compaction and close/reopen against both
adapters. Additional tests mutate timestamp, event, scope, sequence, surface and
pointer independently and verify publication/latest/snapshot/delta refusal plus
original status across restart and snapshot restore. Faults at publication,
receipt, surface and head writes, after all coupled writes and async commit leave
no fragments and permit the original retry. Existing authority-fenced restore
also checks that the restored publication's original receipt survives E+1.
These storage tests do not establish S4 caller migration or S5/S6 acceptance.
