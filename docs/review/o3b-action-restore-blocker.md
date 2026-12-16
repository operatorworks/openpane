Historical O3b working note; superseded. See docs/review/o3b-known-issues.md.

# O3b stop: action admission can be rolled back independently of its effect

Status: ownership decision implemented; original reproduction and retained-journal variants pass. Local caller migration remains a separate gate.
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

## Maintainer decision and resolution

The maintainer classifies the control-to-original-action/command binding as
retained effect-admission state. The host owns `ui-action-admissions.json`
alongside external authority, outside UI snapshots. Core command derivation and
wire action identity remain unchanged. The journal keys controls by exact scope,
surface, publication, component and surface revision, and independently indexes
original action IDs across the profile.

`ShellActionJournalPort` exposes asynchronous action/control lookup and atomic,
durable reserve. All calls require live owner admission; expired asynchronous
callbacks refuse. The host uses the same owner lock and admission exclusion as
authority transitions. Files are owner-only independent regular files, with
ownership, link and mode checks identical to authority. Replace uses a new
exclusive private file, file fsync, rename and parent-directory fsync. Missing,
unsafe or invalid journals fail closed, including during maintenance.

Before dispatch the service durably reserves the original control/action/command
binding. SQL failure after that point intentionally leaves a retained uncertain
admission. An uncertain retry never dispatches another command, including with the original
ID: it queries the authoritative receipt by the retained original command ID.
A missing receipt returns `in-flight` naming the original action ID. A receipt
returns the original result (`prior` for a fresh action ID). The control/action/command binding
is immutable; receipts remain authoritative in the conversation store. A definite
pre-admission rejection durably records retry permission outside UI SQL. Only
the original identity/body can atomically consume that permission, making it
uncertain again before submit. Missing receipts never grant permission.
Same action ID with changed identity/body/actor conflicts. Changed input or actor
for a previously admitted control conflicts. Current visibility/scope/publication
and recovery epoch checks remain in force; exact retained action replay/status
precede ordinary request-epoch expiry. Requests are never re-stamped. The conversation adapter still owns terminal/run admission fences.

Rows have no expiry and are never removed by UI reset, restore, receipt or
selection compaction. The reference journal has a 64 MiB file capacity; new
admissions refuse at capacity rather than evict old bindings. This is a safety
bound, not a retention deadline. A future adapter must preserve both uniqueness
indexes and durability under its authority exclusion. The public runner-neutral
`/conformance` entry qualifies original replay, both collision indexes and
restart retention.

The enabled original reproduction now passes, with variants for lost action
reply, owner restart, compaction, changed body/actor and missing UI SQL followed
by explicit restore. A separate fault fixture rolls SQL back after the retained
write and proves unresolved same/fresh-ID retries never call submit. Missing or
unsafe journal startup refuses. These are public-service/SQLite/retained-file
fixtures with independent conversation receipts; no provider effect is claimed.

The local host still uses the old UiStore until S4 caller migration. Passing
these isolated fixtures does not claim integrated H5 client draft/attachment,
transport, actual paint or native acceptance.
