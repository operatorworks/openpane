Historical O3b working note; superseded. See docs/review/o3b-known-issues.md.

# Public owner qualification against the remaining UiStore regressions

The remaining 49 UiStore tests now use the public asynchronous service and
explicit originating signed contexts. Corruption tests use separate SQLite
connections. No embedded owner or private service database handle remains in
these fixtures. Existing paint, refusal, rollback, capacity and restart
assertions remain enabled.

The migration exposed clear source behavior that the extracted owner omitted.
Following the standing maintainer decision, the port preserves it:

- Presence admission order determines frozen receipt order. SQLite preserves
  that order across updates. Replaced or expired documents leave pending
  participants departed and release their pins. A resumed main renews its
  reported children before expiry. Relay requires its registered main context;
  siblings already admitted survive another child's capacity refusal.
- A failed main paint also terminalizes its unresolved placement. A painted
  source may reserve after becoming hidden, while paint and idle confirmation
  still require visibility. Exact superseded reservations return their
  retained result without creating an effect.
- Identical immutable content can be reapplied to repair damaged stored bytes.
  Capacity checks run after the replacement within the same transaction, so
  refusal rolls back everything. Experience capacity remains 16 independently
  of executable resources. Operation accounting uses reserved bytes, and
  reserved builtin recovery remains available at full ordinary capacity.
- Compaction retires ordinary delivery rows with their operations, preserving
  restart integrity. Reserved builtin recovery does not require abandoning
  ordinary waits; superseded reserved records expire. Pending ordinary work
  still requires explicit abandonment. Pins identify a document's content,
  avoiding redundant pins for repeated refreshes of identical content.
- Unsupported content and stale operation diagnostics retain their original
  caller meaning. Restore validates the caller's expected profile before replay.

The storage contract exposes removal of an operation and its delivery rows;
SQLite and the independent asynchronous adapter implement both. SQLite schema
5 records independent operation capacity. There are no active users and no
layout migration or corruption repair. This retains the external recovery
authority and action admission journal.

The public owner, service and display group passes all 84 tests, including all
49 former UiStore regressions. The five embedded coordinator/display files
have been deleted after this qualification.
Hardware-only native checks remain separate from portable owner qualification.
