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
submit again. The host reference retains rows indefinitely with a 64 MiB file
capacity that refuses new admissions. Missing retained state fails closed.
`runActionJournalConformance` from `/conformance` accepts a disposable journal
owner/reopen harness and a valid service-produced admission row, without a test
runner dependency.
