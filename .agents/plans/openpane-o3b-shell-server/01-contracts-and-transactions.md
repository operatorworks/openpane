# 01 — Contracts before storage logic

Goal: freeze the Node service/storage boundary before migrating callers. Prerequisite: baseline O3a public formats and a clean build. Proposed names below are new unless identified as existing. Use `packages/shell/src/contracts.ts` and `packages/core/src/recovery.ts` as the existing identity owners.

## Package surface

Create `packages/shell-server/{package.json,tsconfig.json,README.md,LICENSE,src/}`. Export `.` (service/types/codecs), `/sqlite` (Node SQLite adapter) and `/conformance` (portable adapter contract runner). Runtime dependencies are public core/shell plus any explicitly bundled/qualified validator closure; no host/protocol/React/Crew private imports. Node builtins stay external. `node:sqlite` is reachable only through `/sqlite`. Conformance exports functions/fixtures without importing `node:test` or shipping test-only dependencies; callers choose their runner.

New `src/contracts.ts` declares `ShellService`, `ShellServer`, `ShellStore`, `ShellTransaction`, `ShellAdmissionPort`, `ShellRecoveryAdmissionPort`, `ShellRecoveryController`, `SelectionSigningPort`, `ShellSourcePort`, `ShellBuildPort`, `ShellAuthorizationPort`, `ShellClock` and `ShellLimits`. Reuse existing `AuthorityEpochPort` directly. Do not redeclare bridge/loader/native ports.

| Proposed API | Input and result |
| --- | --- |
| `context(profile)` | `UiProfileIdentity` → `ShellContext` with signed `UiRevisionV1` and position/generation metadata |
| `select(request)` | `UiOperationIdentity`, expected sequence, validated retained artifact/experience references → `ShellOperationResult` |
| `status(identity)` | exact `UiOperationIdentity` → original durable operation result or explicit stale/not_found |
| `refresh(request)` | identity and expected sequence → result, same signed selection, new generation/position |
| `restoreBuiltin(request)` | identity, expected sequence and expected builtin recovery generation → reserved recovery result |
| `acknowledge(ack)` | existing `UiAcknowledgement` plus service-validated frozen cohort membership → operation receipt/current cohort result |
| `watch(request, signal)` | existing `ShellObservation` → `AsyncIterable<ShellFeedEvent>`; abort stops observation only |
| `prune(request)` | identity and bounded keep count → durable removed-hash result |

`ShellOperationResult` contains existing `UiOperationReceipt`, canonical request digest and durable cohort/detail result; do not overload the minimal core receipt with local-only placement fields. Existing `ApplyReceipt` cohort slots/outcomes supply the extracted detail shape. Include signed context in deliveries; reference operation epoch through its identity. Add typed ancillary `present`, `recordPaint`, placement reserve/idle/failure and relay methods for current host behavior. They update the same service, not a second engine.

`ShellSourcePort` reads bounded immutable bytes from an opaque source reference; filesystem and staged-directory implementations are host adapters. `ShellBuildPort` returns a verified immutable candidate and never chooses a revision. `SelectionSigningPort.sign` is synchronous/local and signs existing `revisionSigningBytes` only; no private key appears in requests or receipts. Release verification uses a configured public key and O3a codecs; the online selection signer cannot bless a new executable without a release signature. Local fixed executable identity is a verified descriptor of the built reference payload, not a dummy digest.

`ShellAuthorizationPort` admits operations and exact conversation scope from trusted host configuration. It never trusts body-supplied owner identity. Existing local socket/HTTP admission stays host-owned. Use the shared portable shell /experience parser and scoped resource transformer; never silently omit image validation to close the package graph.

## Transaction and admission contract

Use `ShellStore.transaction<T>(profile, run: (tx: ShellTransaction) => Promise<T>): Promise<T>` and a coherent `readSnapshot` operation. Every read (including status, content/assets, watch snapshots and tail reads) takes the same connection mutex and its own read transaction; no read may see another callback's uncommitted writes. Lock order is admission → connection, never the reverse. A suspended transaction that later rolls back must emit no context/event to a concurrent reader. All transaction repository methods return promises. SQLite executes statements synchronously behind these promises, holding a connection mutex from BEGIN through COMMIT/ROLLBACK. Postgres can await driver operations. Do not pass a Promise to the old synchronous `databaseTransaction` callback. No nested BEGIN or callback auto-retry; retries reuse the original operation identity only after status reconciliation.

`ShellTransaction` groups typed repositories for profile/selection, immutable content metadata/bytes or durable references, operation replay/results, delivery cohorts/presence/pins, outbox, and display publications/surfaces/action reservations. Expose bounded keyed get/put/list/CAS primitives, not an unrestricted SQL string port or a high-level adapter-specific `select` engine. Define row types in new `src/storage.ts` before service logic. Every mutation uses the transaction object; no backdoor connection writes.

Freeze the following proposed transaction methods and row records in S1 (all return promises; all keys include profile, and epoch where shown):

| Repository methods | Records and isolation |
| --- | --- |
| `profile.get`, `profile.compareAndSet(expected, next)` | `ShellProfileRow`; compare expected epoch/sequence/generation under row/SQLite write lock; zero changed rows is conflict |
| `content.get`, `content.putVerified`, `content.listUnreferenced`, `content.remove` | `ShellContentRow`; content hash/type/bytes/created, immutable except same-hash repair after full verification |
| `operations.get`, `operations.insert`, `operations.updateDelivery` | `ShellOperationRow`; key epoch/operation ID, digest/kind/admitted sequence/detail; insert uniqueness is authoritative |
| `deliveries.list`, `deliveries.put`, `deliveries.supersede` | `ShellDeliveryRow`; epoch/generation/slot, exact incarnation and paint/visual/placement evidence |
| `presence.get`, `presence.list`, `presence.put`, `presence.depart` | `ShellPresenceRow`; bounded monotonic per-document presence, active epoch, visible/capabilities; restarted process retires prior presence |
| `pins.list`, `pins.put`, `pins.release` | `ShellPinRow`; exact owner/reference/generation/dependency; protected references computed in same transaction as prune |
| `outbox.append`, `outbox.readAfter`, `outbox.compact` | `ShellOutboxRow`; epoch/position/context, bounded reads, explicit retention floor; snapshot reads head and high-water together |
| `display.*` | `DisplayStorageTransaction`: extract every query from DisplayDatabase/DisplayPages/DisplayActions, including current head, receipts, history/high-water, tombstone accounting, action reserve/result and rate/capacity queries; no direct SQL in semantic modules |

Read-only views omit mutation methods. Transaction objects become invalid after callback completion. Port tests exercise escaped calls, nested transactions, delayed promises and close/drain. SQLite must not autocommit an escaped call. Full row schemas and display method signatures are S1 outputs reviewed before S2; do not defer the transaction shape to a downstream Crew adapter.

`ShellAdmissionPort.run(profile, callback)` holds active-owner admission while callback observes existing `AuthorityEpochPort`, runs and commits a transaction. Host authority advance/restore must take the same exclusion boundary. Merely calling `observeOwnership` twice does not prove atomic fencing. Crew later adapts its recovery admission without a new authority. Local implementation uses the existing exclusive owner lifecycle plus a service mutex; no other writer may advance authority while a service transaction is admitted.

Inside admission/transaction: read fresh state, reject foreign/stale authority, find replay and compare digest, check CAS/capacity, derive signed next context, insert selection/result/cohort/outbox atomically. Publish wakeup after commit only. State cached outside SQL cannot remain authoritative across awaits or rollback. Signing failure rolls back everything; builds/network/filesystem reads happen before admission.

Operation key is `(installationId, profileId, recoveryEpoch, operationId)` plus canonical digest including operation kind and semantic body. Retain the existing `EPOCH:UUID` grammar for ordinary operationId and `recovery:GENERATION:UUID` for reserved builtin restore. Request-compaction epoch and builtin recovery generation remain profile fields independent of recoveryEpoch. Validate active recovery authority first, then the appropriate request-ID fence before lookup, then exact replay/body comparison before CAS. The reserved recovery record remains replayable for its matching generation even after the generation increments on its own successful restore; new IDs with the retired generation refuse. Replay of that reserved ID precedes the generation check, but still requires current recoveryEpoch. Status follows the same ordinary/retired recovery distinction. Current-epoch exact replay preserves the original admission identity/context/digest and returns its current durable delivery detail; it never allocates another operation or revision. Same key with changed body or kind conflicts. Stale epochs refuse before replay can affect current state; historical old-epoch lookup, if exposed for diagnostics, cannot imply current health or execute an action. Missing row after unknown commit remains uncertain until reconciled; never invent a new operation ID automatically.

Errors: freeze an exhaustive mapping to core refused reasons `denied/conflict/busy/stale/limit/not_found`, with invalid input rejected before admission and infrastructure/unknown commit reported unavailable/uncertain. Do not turn disk errors into not_found. Logs contain bounded codes, operation identity, epoch, sequence, generation and hashes, never bundle/CSS/conversation content or credentials.

Acceptance: new `tests/host/shell-server-contracts.test.mjs` and public type fixtures compile all ports; an asynchronous fake adapter proves awaited repository calls and rollback; importing `@openpane/shell-server` does not open a DB. Browser/core package boundary checks reject server/Node imports. Verify with build and commands in [05](05-verification.md).

## Transport projection and ancillary contracts

`ShellService` returns richer `ShellOperationResult` to authoring/status clients. Its O3a transport adapter projects only the existing `UiOperationReceipt` where that contract requires it:

| Existing transport route | Service mapping |
| --- | --- |
| `request.context` | service context, exact `ShellContext` |
| `request.status` | service status → `.receipt` |
| `request.acknowledge` | service acknowledge → `.receipt` |
| `request.action` | neutral display-action reservation/admission → corresponding `.receipt`; preserve action operation identity |
| `observe` | service watch, same signed context/reset semantics |
| `cancel` | return current known operation receipt; never reverse a committed selection or dispatch a new action; missing/stale identity returns matching refusal |

Add a type fixture assigning these handlers to existing `ShellTransport`, including correlated request signatures. A genuinely pending build may stop before admission when its own signal is cancelled; observer disconnect cannot cancel a committed operation.

Set Node package `engines.node` to the existing qualified `>=24.22.3 <25` floor. Shell-server root imports no SQLite module; `/sqlite` alone may import `node:sqlite`. Private `@openpane/contracts/service` types/parsers from DisplayActions must not leak: move neutral display action request/result shapes and bounded decoding to core, and inject a core-shaped conversation receipt/submit port. Host service wire imports those shapes and retains its service-response parser at the adapter edge.

Portable experience parsing/scoping ownership is amended in [04](04-local-consumer-and-packaging.md): it lives at browser-safe shell `/experience`, and shell-server consumes it. Do not maintain two parsers with different accepted bytes.

Core neutral delivery composition remains acyclic: evolve existing `DeliveryEnvelope`, `ApplyReceipt` and `PlacementTransition`/parsers in `packages/core/src/ui-state.ts` and `ui-receipt.ts` to carry existing core `UiDeliveryIdentity` plus request ID/cohort detail. Core does not import `UiRevisionV1`. Shell-owned signed envelope parsers check every neutral delivery identity against `ShellContext`; legacy rendering aliases can be derived projections only, never another stored head. Do not delete core DeliveryEnvelope while leaving core receipt parsers depending on it. Local `installationId` is existing `hostId` throughout scope/window/native bindings.

For O3a signer ergonomics, either pass the documented 128-hex placeholder signature before `revisionSigningBytes`, or add an explicitly unsigned signing-byte helper with equivalence tests. No signed-byte/domain change is permitted. Call `loader.feed(...)` bound on its loader object; do not destructure its current receiver-dependent method.

## Restricted recovery API (S1 contract)

Add proposed `ShellRecoveryMarker` with profile, targetRecoveryEpoch, restoreId, targetSnapshotDigest, staged target reference and installation phase. Add proposed `ShellRecoveryAdmissionPort.pending(profile): Promise<ShellRecoveryMarker | null>` and `reconcile<T>(profile, run: (input: {marker: ShellRecoveryMarker; tx: ShellTransaction}) => Promise<T>): Promise<T>`. The adapter's restricted reconcile acquires exclusive recovery ownership, validates/installs the exact staged target and opens the one transaction handed to domain reset logic; the callback must not open a nested transaction. It rejects ordinary active profiles. `pending` is a trusted in-process startup/maintenance read, not a client authority query.

Add proposed `ShellRecoveryController.reconcileRecovery(profile): Promise<ShellContext>`. `createShellService` is an awaited factory returning `ShellServer` with `service: ShellService`, restricted `recovery: ShellRecoveryController`, and drain/close. The factory invokes the controller for pending initialization/recovery before returning a usable service. The offline maintenance command uses this same controller after durable staging/marker creation; Crew can supply its own recovery admission without copying reset semantics. Export these Node types for adapters, but put no recovery method in ShellTransport, shared authoring argv or ui.sock.

Every ShellStore read/write transaction runs inside normal or restricted admission using the same profile exclusion. The adapter receives a synchronous `assertAdmitted` guard from composition and fails before touching the connection without the proper active scope. All display publish/compact/paint/presence/pin writes follow this rule. Admission uses active AsyncLocalStorage scope to reject nested admission immediately; do not hold an outer admission around all of DisplayActions.act through port.submit, which would reenter withAdmission. Reserve/bind each have short scopes; final conversation reservation has its own withAdmission scope. Add tests for ordinary admission refused while pending, restricted reconcile refused while active, nested admission/transaction rejection and no unauthorized connection access.

Operation-ID grammar scope: EPOCH:UUID applies to ordinary selection/refresh/prune and display publication IDs, whose replay rows compaction may retire. A2UI public action IDs remain stable UUIDs and their durable reservation/result rows survive compaction. For ShellTransport action/status, bind that UUID once in the profile/epoch operation journal to exact scope/surface/component/body and the original conversation command; a different scope/body conflicts. Status identifies UUID action entries through that journal rather than applying the selection request-ID grammar. Action replay may reconcile the retained original command after compaction, never dispatch anew; recoveryEpoch still fences old action admission. Cover the selection/action/recovery grammars separately in type and replay tests.
