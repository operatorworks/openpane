Historical O3b working note; superseded. See docs/review/o3b-known-issues.md.

# Display caller source parity

The migrated public-owner display regressions retain independently observed SQL
faults, receipt/revision/tombstone assertions and serialized page budgets. Their
requests now carry original signed authority. Action fixtures use the public
neutral identity and asynchronous final conversation admission.

Preserved further clear source behaviors:

- Current-schema unrelated retained tables remain intact across restart. Schema
  4 still requires every shell table, rejects unknown shell tables and refuses a
  second legacy selection head or any older layout. No legacy selection adoption
  or table deletion occurs.
- Public display reads accept a reduced item/byte budget bounded by the core
  maxima. Exact continuation bytes count toward that budget. An operation whose
  budget cannot encode a page explicitly refuses; it never exceeds the budget.
- Action receipt reconciliation still requires current visible presence and the
  exact subscription. The extracted action replay path previously bypassed that
  check before returning a known reservation. It now validates presence before
  replay while retaining original command identity and never redispatching.

The earlier explicit retained-journal maintainer decision supersedes the old
fixture's retry-after-unknown-submit behavior. An unresolved retained admission
returns in-flight for original/fresh IDs, and changed admitted input conflicts.
Tests now assert zero redispatch after that uncertainty. They do not weaken the
source visibility, surface, scope or terminal admission fences.

Semantic A2UI batch errors also retain their original invalid-input/capacity
classification through explicit public error types; infrastructure errors remain
unavailable. The 53-test public display, integrity and adapter group passes,
including the original enabled corruption rejection and retained-status checks.
