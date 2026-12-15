# @openpane/shell-server

Node service and storage boundary for one shell selection coordinator. This
package is under construction; the contracts are being qualified before the
service and SQLite adapter are introduced. The root entry has no SQLite import.

Storage transactions and coherent reads run inside profile admission. Lock order
is admission then connection. Every repository call returns a promise; callers
must await it. An adapter invalidates its transaction when the callback settles,
rejects nesting, and drains before close. No automatic callback retry is allowed.
Authority is supplied through shell's AuthorityEpochPort and retained outside
restored SQL. Recovery admission is restricted to an exact durable staged target.

Request compaction epoch, recovery epoch, builtin recovery generation, selection
sequence, delivery generation, display sequence and feed position are independent.
Core owns neutral identities; shell owns signed contexts. A selection does not
prove paint. Provider credentials belong to host adapters, never these records.

Retained action admission is supplied through `ShellActionJournalPort` under the
same active-owner exclusion as authority observation and SQL commits. Its
immutable control/action/command binding lives outside restorable UI state;
reserve must be durable before returning. Never evict bindings on restore or
compaction. Unresolved retries query the original command receipt and never
submit again. Only a durable definite rejection permits an atomic retry claim,
using the original identity and command. A claim becomes uncertain before
submission; a crash never grants retry permission. Action replay/status precede
ordinary request retirement while retaining recovery and scope fences. The host reference retains rows indefinitely with a 64 MiB file
capacity that refuses new admissions. Missing retained state fails closed.
`runActionJournalConformance` from `/conformance` accepts a disposable journal
owner/reopen harness and a valid service-produced admission row, without a test
runner dependency.

Selection accepts a verified candidate, an opaque source reference, or retained
`shellArtifactHash` and nullable `experienceHash`. Source requests authorize and
replay their persisted original intent before building. Retained hash selection
reverifies the stored release signature, resources and experience, then uses the
ordinary selection transaction to advance the current sequence. Artifact content
retains its verified release envelope for this purpose.

Display storage schema 7 retains publication receipts independently of history and indexes publication/receipt scope, receipt sequence and capacity accounting outside the JSON body, so malformed bodies cannot poison unrelated conversations.
`insertPublication` writes history, the original receipt/input digest, the surface
pointer and the global sequence in one transaction. Publication, latest,
snapshot and delta reads check scope, sequence, surface pointer, event digest and
canonical metadata equality against that receipt. Damage refuses delivery;
status still returns the original retained receipt. Nothing repairs corruption
or rotates authority. Compaction removes superseded history and receipts while
preserving each current surface/tombstone, its receipt and the global head.
Older layouts refuse opening; retain them for explicit offline recovery with
matching code. No active-user migration is supported.
`runDisplayStorageConformance` from `/conformance` accepts an admitted disposable
store, reopen callback and two valid consecutive publication rows. Independent
adapter fixtures additionally inject coupled-write/commit failures and corrupt
history, then exercise delivery/status across restart and snapshot restoration.

Custom adapters can implement `ShellConnection` and use `createTransactionStore`
for admission checks, connection serialization, read-only snapshots, escaped
operation detection and transaction rollback. Repository methods do not commit
independently. The public conformance entry includes service, interaction,
display-storage and retained action-journal runners. The offline four-archive
consumer qualifies SQLite and a separate asynchronous Map adapter through real
close/reopen boundaries.

Delivery receipts carry neutral `UiDeliveryIdentity`; rendering aliases must
agree with it and shell admission checks the whole identity against the signed
context. Display subscriptions, pages and cursors carry installation, profile
and recovery epoch independently of request compaction epoch. An E+1 snapshot
invalidates previous subscriptions and pending display/paint authority while
conversation drafts and attachment stores retain ownership.

Administrative mutations are recovery-fenced too: `compact` requires both
`expectedRecoveryEpoch` and `expectedRequestEpoch`; `relay.main` requires its
originating `recoveryEpoch`. The service checks these inside admission and the
transaction before exact replay or any mutable effect.
