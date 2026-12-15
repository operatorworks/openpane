# O3b — Shell server, storage ports and local self-consumer

Status: Ready

Implementation has not occurred. Baseline: `9499c292596a607a404285ad00885f8aeda74b3f`, O3a merged as #153. This is an architectural extraction with new durable recovery/feed behavior, affecting host UI storage, public Node packaging, portable experience verification, fixed/custom browser builds and epoch-aware native relay contracts.

## Application context

```json
{
  "application_context": {
    "has_active_users": false,
    "backward_compatibility_required": false,
    "feature_flags": "not-applicable",
    "confirmed_at": "2026-12-15T00:00:00Z",
    "confirmation_digest": "0a9a2fbdff01d49d9b6273f6da0e74cc43f55d28f38a59273101b75f0a25f8b8"
  }
}
```

The owner supplied both false answers and no feature flags in this request. The timestamp records the supplied UTC date at day precision; it is not an inferred clock time. There is no old-client compatibility requirement. Retain saved work and A2UI behavior; no feature flags or dual coordinators.

## Outcome and scope

Create `@openpane/shell-server` under the existing `packages/` parent. Move the semantics of `UiStore` into one service with injected storage transactions. The local host consumes that service through one SQLite adapter using its existing UI database and shared display/action transaction domain. Crew can later implement the same ports with Postgres without importing SQLite or copying the coordinator.

Measurable acceptance:

- Selection CAS, exact replay/body conflict, signed context and durable outbox commit atomically; lost replies and process restart do not create another revision.
- Refresh preserves selected signed revision but increments delivery generation and feed position. Restore builtin and retained-hash rollback create new selections; builtin recovery remains available at normal capacity.
- Each frozen document cohort records actual paint separately from placement; hidden/departed/failed/unsupported/superseded outcomes remain truthful.
- Externally retained recovery authority fences restored SQL, retires old cohorts/cursors and rejects stale manifests/actions/ACKs while preserving drafts.
- Selected, healthy, cached and pending-delivery dependency references survive prune; abandoned staging can be collected safely.
- A clean external consumer installs four archives and runs shared conformance through public exports; the real local host uses that exact service, with experience and A2UI coexistence.

Non-goals: Crew changes/Postgres implementation, O4 publication, new native loader/custom protocol, provider runtime changes, iOS work, pairing/device lists/credentials/revocation, attestation/deadlines, feature flags, Linux Tauri port, paid Q1 turns. Protect outbound provider/owner credentials. Shell/extensions remain trusted executable code; experiences remain bounded data; conversation surfaces remain A2UI 1.0 in the custom catalog.

## Findings and design

`apps/host/src/ui-store.ts:63` owns one SQLite connection; its display and action stores share it. `transaction` rolls back memory as well as SQL. `select` already owns replay, capacity, cohorts and supersession. Its `change` counter/listeners are volatile, so they cannot be promoted to a durable feed unchanged. Existing request epoch, builtin recovery generation, UI revision, delivery generation, display revision and native reservation identity are separate counters.

O3a supplies signed `UiRevisionV1`, loader checks and `AuthorityEpochPort` in `packages/shell`. It does not supply durable storage/admission or a native activation harness. Preserve those codecs and public ownership rather than defining server copies.

Selected approach: one asynchronous domain service over explicit transaction-scoped repositories; one local SQLite adapter and admission owner. Filesystem/build/staging runs before SQL; only bounded validation/signing and repository operations occur during the short transaction. The adapter supplies serialization, atomic commit and rollback; the service owns CAS/replay/outbox/cohort semantics. See [decision](research/decision.md) for scoring and alternatives.

Before: host CLI/HTTP → `UiStore` → embedded SQLite + volatile notification.
After: host CLI/HTTP → shared request codec/service → `ShellStore.transaction` → one SQLite connection and shared display/action tables + durable outbox. Watch wakeups only accelerate durable reads. React consumes signed context and epoch-aware delivery, never imports the Node package.

## Gates, risks and review coverage

Opus/Claude CLI, Sol/Codex CLI and the user-requested agy substitute completed independent proposals, constructive refinement and the single focused follow-up. Agy completed refinement after one corrected argument retry and focused review after one timeout retry; incomplete partial output was not counted. No native replacements were used. Final reviewed packet SHA-256: `8662ecf60a599ca72b0c2ac245148c335e664702baf1e3dec7db63f05af91359`, with [reviewed hashes](research/refinement/snapshot-focused.json). Later local corrections (exact staged restore target, recovery API, build inputs/callers and admission/dispatch details) are identified in [dispositions](research/refinement/dispositions.md); they are not claimed as another panel-reviewed snapshot. [Final inventory](research/refinement/final-snapshot.json) records the delivered numbered files. A missing required seat keeps this plan Blocked. No tests described below have passed merely by being planned.

Implementation gate H5: before freezing server ports, verify existing core → shell → React public-export ordering and source-grounded epoch identity; after implementation prove restored DB E+1 reset/stale rejection/draft retention. OpenPane maintainer owns O3b proof; Crew C2a owner owns later Postgres restore proof. Publication remains blocked by O3a's missing Mac loader integration and native smoke; Linux results cannot close it.

Restore requires exclusive host maintenance admission. An arbitrary replacement of a live database is not a supported restore path. Missing external authority refuses authoring until deliberate operator recovery. If the host cannot serialize authority transitions and commits, stop before implementing the service and resolve that boundary with the maintainer.

No external write/request is authorized here. The canonical H5/H4 handoff is source branch `origin/plan/openpane-library-crew`, `.agents/plans/openpane-library-crew/09-execution-handoff.md`. Crew is the intended prospective consumer, not demonstrated package reuse. O3b can finish without Crew implementation; O4 and later adoption remain separately gated.

## Document map

- [01](01-contracts-and-transactions.md): public ports, identity and transaction rules.
- [02](02-service-and-display.md): extracted selection/display/request semantics.
- [03](03-sqlite-and-recovery.md): single SQLite reference adapter, authority and restore.
- [04](04-local-consumer-and-packaging.md): host/React migration and public archive closure.
- [05](05-verification.md): deterministic, real-host, Spark and hardware gates.
- [06](06-execution-handoff.md): dependency order, stop conditions and done.

## Planning readiness

No unresolved planning blocker remains. All implementation, integration, package closure and hardware gates remain prospective; Ready authorizes starting S1, not publication or a claim of passing runtime tests.
