Historical O3b working note; superseded. See docs/review/o3b-known-issues.md.

# S1 source parity and transaction boundary

The storage contract describes one domain, with no SQL or host service wire
imports in its public declarations. Core owns neutral profile, operation,
revision, action and acknowledgement identities; shell owns signed contexts,
release descriptors and authority observation. Request compaction epoch,
recovery epoch, builtin recovery generation, selection sequence, delivery
generation, display sequence and outbox position remain independent.

| Existing owner | Public boundary for extraction |
| --- | --- |
| UiStore selection and state | Profile get/CAS, verified content, operation digest/result/reserved bytes |
| UiStore receipt writes and expiry | Delivery slots, operation delivery update, bounded operation enumeration |
| UiStore presence and logical-window history | Presence get/list/put/depart and highest sequence per broker/label |
| UiStore pinAssets/prune | Content usage, protected dependency pins, bounded unreferenced enumeration |
| UiStore state notifications | Durable outbox snapshot/tail; wakeups are hints only |
| DisplayDatabase save/receipt/history | Publication CAS includes head, history, receipt and surface pointer atomically |
| DisplayDatabase capacity | Metadata/history/tombstone accounting, combined with selection metadata |
| DisplayPages snapshot/issued | Transactional leases retain issued continuation positions, scope and independent epoch fences |
| DisplayActions reserve/bind/rate | UI projection, receipt bind and rate query; retained action/control-to-command ownership is external to UI SQL |
| External authority admission journal | Durable action-ID and exact published-control uniqueness before dispatch, independent of UI restore and compaction |
| UiStore native placement and relay | Frozen transition slots, exact binding report and document incarnation |

Source review found and corrected omissions in the provisional contract:
operation enumeration for restart/compaction, receipt growth reservation,
logical-window presence high-water, display paging issuance and native relay
binding reports. Action authorization resolves the trusted actor separately from the request body. Read-only snapshots omit every corresponding mutation.
Bounded enumeration must refuse overflow rather than silently omit protected
references. Publication insertion includes its receipt and tombstone reserve;
an adapter cannot write a publication without those coupled records.

All reads take admission before the same connection queue as writes. Ordinary
admission encloses authority observation through commit. Recovery admission is
restricted to the persisted profile, target epoch, restore identity and staged
snapshot digest. No authority transition can proceed outside that exclusion.
The transaction guard rejects nesting and expired callbacks, drains outstanding
repository calls before rollback and drains admitted work on close.

The existing host remains the only runtime coordinator until S4 migrates all
callers. These ports do not establish service semantics, SQL recovery, online
adoption, native activation or H5 durable restore acceptance. Those require the
subsequent units and their fault/integration tests.

The maintainer's action-restore decision moves effect-admission ownership to
`ShellActionJournalPort`. Its immutable binding includes scope, publication,
surface/component/revision, original action/request/command and trusted actor/body
digests. Active-owner exclusion encloses journal writes, UI transactions and
final conversation reservation; authority transitions use that same exclusion.
UI SQL remains the display/result projection, and authoritative conversation
receipts reconcile the original command. Unresolved retries do not dispatch.
Journal retention and runner-neutral qualification are documented in the action
restore decision and package README. Local caller migration remains outstanding.

A continuation source-port probe reopened startup recovery parity. The extracted
owner does not implement `UiStore.validateSelection`'s unavailable selected and
fallback content recovery, and its local context projection reports no fault.
The enabled public-service/SQLite reproduction and exact stop/unblock are in
[o3b-content-recovery-blocker.md](o3b-content-recovery-blocker.md). The broad
selection/state row in the table above must not be read as acceptance of that
missing behavior. The real host now imports the public service, but old files
and fixture migration/deletion remain incomplete at this stop.

Startup content recovery now validates the selected/fallback closure atomically
and projects a durable notice; its original reproductions and repair/fault
variants pass. The signed external consumer and four-archive Node gate also
pass. S4 source-port migration then exposed a distinct native terminal-visual
reconciliation omission. See
[o3b-child-failure-parity-blocker.md](o3b-child-failure-parity-blocker.md)
for the enabled migrated regression and exact stop/unblock action. The broad
native placement/relay mapping above does not establish this missing parity.

The native child terminal-result decision is now implemented and its six public
owner order/identity/paint regressions pass. Subsequent migration of the existing
display-integrity regression exposed a separate false source assertion: the
SQLite adapter derives receipts from mutable publication history and accepts
metadata that the original owner refuses against its retained receipt. See
[o3b-display-integrity-blocker.md](o3b-display-integrity-blocker.md) for the enabled
reproduction and required storage-contract correction. The display CAS/receipt
row above remains provisional at this stop.

The display integrity decision is now implemented with independent retained
receipts, surface pointers and global head in schema 5. Both adapters pass the
public display conformance and corruption/rollback qualification; the original
public-owner rejection assertion remains enabled. See the updated display
integrity decision for evidence and the remaining stage boundaries.
