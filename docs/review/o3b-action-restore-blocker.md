# O3b stop: action admission can be rolled back independently of its effect

Status: stopped during S3 qualification, before local caller migration.
Owner: OpenPane maintainer.

This is the execution plan's **uncertain action replay** stop condition.
The action-retention ownership assumption must be corrected before freezing
that part of the ports or proceeding to S4. Epoch fencing alone does not
preserve the once-per-published-control reservation across an older UI restore.

## Reproduction

After building, run:

```sh
node --test --test-name-pattern='restoring a snapshot from before action admission' tests/host/shell-server-recovery.test.mjs
```

The fixture uses the public service and SQLite adapter, the host's externally
retained authority and staged maintenance restore, and an independent SQLite
conversation-receipt fixture implementing stable command-ID admission. It does
not call providers or copy/restore the retained conversation receipts.

1. Publish an A2UI surface and save a closed UI snapshot before its control has
   an action reservation.
2. Resume the live UI database, register a visible subscriber and activate the
   control. Retain its admitted command receipt independently of UI SQL.
3. Restore the earlier UI snapshot through maintenance. External authority
   advances to E+1, the service signs its reset, and the original publication ID
   and surface revision remain unchanged.
4. Retry the old-epoch action: it correctly refuses as stale, without dispatch.
5. Register a current-epoch document and activate the same published control
   with a fresh action/request ID, as a newly connected client can do.

Observed: the retained conversation-receipt fixture admits **two different
command IDs**. Required: one admitted command for that published control.
The test fails `2 !== 1`; it remains enabled in the normal test glob.
This is not a same-ID deduplication failure. The retained receipt store correctly
deduplicates exact command IDs; the restored UI generates a different one.

## Source and contract gap

The existing host action store uniquely reserves
`(scope, surface_id, component_id, revision)`. A second action ID for that
control resolves to the original reservation instead of another send.
`a2uiCommandId` in public core derives a command ID from the action/request ID,
not the publication/control identity. The extracted action service retains that
relationship and reservation uniqueness.

The reservation and original operation/command binding live in UI SQL. A UI
snapshot taken before reservation does not contain them. Restoring it cannot
recover the missing binding merely by advancing external recovery authority.
A stale old request is fenced, but the current-epoch fresh-ID path sees an
unreserved control and constructs another command. The authority record holds
recovery metadata, not an effect/control admission index.

The passing restore tests cover reservations/surfaces already present in a
snapshot, stale identity refusal and exactly-once reset activation. They do not
establish preservation of admissions newer than that snapshot. This fixture
exposes that additional case; those earlier results must not be promoted to
complete H5 action acceptance.

## Exact unblock action

Correct the retention/ownership contract for the published-control-to-original-
command binding across UI rollback. Specify which retained authority owns the
binding when UI SQL is older, missing, or reset, and how the service queries it
before admitting a fresh-ID action for an already admitted publication/control.
Possible designs include an independently retained admission index, or a stable
publication/control command identity with authoritative receipt reconciliation.
Any identity change must also specify actor/body conflicts and update the
neutral core and service-wire result correlation together.

The fix must retain scope, terminal/run/visibility and epoch fences; it cannot
silently re-stamp old requests or use a fresh command ID to resolve uncertainty.
Do not solve it by deleting a restored surface, clearing retained conversation
state, weakening the test, adding a feature flag, or importing Crew/Postgres.

Close this fixture and add variants for a lost action reply, restart, compaction,
changed body/actor, and unavailable/missing UI state. A receipt lookup must
recover the original command or return an explicit safe refusal/uncertainty,
with no second admission. Update public storage/conversation ports and their
shared conformance before resuming S4. Keep the original signed publication
and stale-epoch action/ACK rejection proofs.

S4–S6 have not been implemented. The local host still uses its existing sole
UiStore coordinator. The new service/SQLite authority fixtures are isolated;
no second coordinator has been installed in the running host composition.
