# O3b Implementation Approach: `@openpane/shell-server`, Storage Ports, and Local Self-Consumer

*Revision inspected:* `9499c292596a607a404285ad00885f8aeda74b3f` (`origin/main`, O3a `#153`). All paths below are repository-relative. Every new file, module, type, and export is explicitly labeled **Proposed**; existing code is cited from the current checkout. No repository files were modified.

---

## 1. Central Idea

Create the fourth public library package, **Proposed** `@openpane/shell-server` (`packages/shell-server/`), as a Node-only package depending strictly on public `@openpane/core` and `@openpane/shell` (with pinned pure-JS CSS/PNG validation dependencies bundled and licensed, and zero imports of `node:sqlite`, `@openpane/host`, `@openpane/protocol`, React, DOM, Tauri, or service-specific code).

Extract the entire UI appearance selection, signed revision, durable outbox, delivery cohort/paint/placement, prune/compaction/reserved-recovery, experience validation/scoping, A2UI display publication/paging/action, and authoring CLI argv-to-request codec into one coordinator architecture inside `@openpane/shell-server` driven by injected async storage, external authority, signing, authorization, build, source, and conversation ports. Convert `apps/host` into a real local self-consumer of that sole coordinator over a host-owned SQLite reference adapter (`node:sqlite` `DatabaseSync`), a separate local external authority store outside `ui.sqlite`, and a local Ed25519 selection signer—eliminating any parallel revision state while preserving all local desktop/browser, CLI, and A2UI invariants. Close the four-package archive verification gate (`@openpane/core`, `@openpane/shell`, `@openpane/react`, `@openpane/shell-server`) and the Linux durable-restore/cohort slice of H5 (`E -> E+1` reset), while keeping Mac custom-protocol loader and native hardware checks explicitly labeled open.

---

## 2. State Ownership

| Domain | Owner | Persistence & Boundary | Invariants |
| --- | --- | --- | --- |
| **External recovery authority (`recoveryEpoch`)** | **Injected** `AuthorityEpochPort` (frozen in `packages/shell/src/contracts.ts`); local host owns **Proposed** `apps/host/src/ui-authority.ts` (`ui-authority.sqlite`); Crew C2a adapts `RecoveryFence.observeOwnership` | Separate file outside restored `ui.sqlite` (refused if symlink, hardlink, wrong uid/mode, or same `dev`/`ino` as `ui.sqlite` or `host.sqlite`) | Monotonic `>= 1`; never stored in or derived from restored UI DB; missing/regressed authority for an existing profile fails closed; never auto-resets to `0`/`1`. Storage/replay fence only—no pairing, device credentials, attestation, or expiry deadlines. |
| **Selection & release signing keys** | **Injected** `SelectionSignerPort` + trusted `releasePublicKey` config; local host owns **Proposed** `apps/host/src/ui-signer.ts` (`ui-selection.key`, `0o600`) | External to `ui.sqlite`; private key never enters bundles, receipts, logs, or client JS | Ed25519 RFC8032 strict; `releasePublicKey !== selectionPublicKey` enforced at coordinator construction; every emitted `UiRevisionV1` is verified via `@openpane/shell` `verifyUiRevision` before commit. |
| **Durable UI selection, receipts, operations, bundles, shell releases, asset pins, outbox** | **Proposed** `ShellCoordinator` (`packages/shell-server/`) writing exclusively through **Proposed** `UiStorageTransactionPort` / `ShellStoragePort` | Local host: `apps/host/src/ui-sqlite-storage.ts` (`ui.sqlite`); Crew C2a: Postgres tables | Single atomic DB transaction combines CAS selection, signed `UiRevisionV1`, idempotent receipt/operation record, and durable outbox row. `sequence` is monotonic within `recoveryEpoch`; `deliveryGeneration` and durable `outboxPosition` advance on `refresh` even when `sequence` and `signedRevision` stay fixed; `requestEpoch` (compaction) and `recoveryGeneration` (reserved builtin recovery) remain distinct fields and are never renamed to `recoveryEpoch`. |
| **Durable A2UI display surfaces, revisions, receipts, action reservations** | **Proposed** `DisplayCoordinator` & `DisplayActionCoordinator` (`packages/shell-server/display`) writing through **Proposed** `DisplayStoragePort` inside the same `UiStorageTransactionPort` | Local host: same `ui.sqlite` transaction domain (`a2ui_display_*`); Crew C2b: Postgres tables | Independent per-`ConversationScope` surface revisions, tombstones, capacity reservation, and durable action idempotency/UUID binding; shares shared metadata budget & atomic compaction with `ShellCoordinator` without pulling `DatabaseSync` into `@openpane/shell-server` or Crew. |
| **Transient window presence, display snapshot/live cursor leases, in-flight action guard** | **Proposed** `PresenceRegistry` & `DisplayPageLeases` inside `@openpane/shell-server` | In-process memory only (not durable across restarts; restart departs pending participants and resets live display cursors) | Presence mutations are staged in a transaction-scoped **Proposed** `PresenceDraft` and committed to live memory **only after** `storage.transaction` commits, preventing JS-memory/DB divergence on rollback. |
| **Conversation transcripts & execution lane** | Local host `host.sqlite` (`packages/host`); Crew canonical conversation authority | Independent DB (`ui.sqlite` refuses same `dev`/`ino` as `host.sqlite`) | UI selection, restyle, restore, compaction, and `E -> E+1` resets never mutate conversations or emit turns. |
| **Client drafts, attachments, local last-healthy bytes** | Client (`@openpane/react` IndexedDB / native storage keyed by stable origin + installation/profile + scope + viewId) | Client-local only | Preserved across restyles, rollbacks, and `E -> E+1` resets; old-epoch last-healthy bytes are local fallback only, never server selection authority. |

---

## 3. Proposed Types, Interfaces, Modules, and Data Flow

### 3.1 Package Boundary & Bundled Closure

- **Proposed package:** `packages/shell-server/` (`@openpane/shell-server`, `version: "0.0.0"`, `license: "MIT"`, `type: "module"`, `engines: { "node": ">=24.22.3 <25" }`).
- **Runtime `dependencies`:** strictly `{ "@openpane/core": "0.0.0", "@openpane/shell": "0.0.0" }`.
- **Decoupling from internal workspaces:**
  1. `apps/host/src/experience-bundle.ts` currently imports `verifyImageUpload` from `@openpane/host/images` (`packages/host/src/image-input.ts`), which pulls in `jpeg-js` and private host internals. Because experiences permit only `image/png`, **Proposed** `packages/shell-server/src/png.ts` extracts strict PNG chunk/CRC/zlib-inflation/IHDR/dimension/pixel-decode verification using Node built-in `node:zlib` + bundled `pngjs@7.0.0` (MIT).
  2. `apps/host/src/ui-display-store.ts` line 5 imports `ActivitySnapshotEventSchema` from `@openpane/protocol` (`@ag-ui/core`). **Proposed** `DisplayCoordinator` validates every constructed publication with public `@openpane/core` `parseDisplayPublication` (which enforces `ACTIVITY_SNAPSHOT`, `a2ui-surface`, `replace: true`, bounded `a2ui_operations`, and byte limits), removing `@openpane/protocol` from `@openpane/shell-server`; an adapter/host test cross-checks emitted events against `ActivitySnapshotEventSchema`.
  3. `apps/host/src/experience-css.ts` line 146 hardcodes `url("/ui-assets/${digest}/${name}")`. **Proposed** `scopeExperienceCss(css, digest, images, assetBasePath = '/ui-assets')` accepts a validated route prefix (e.g., `/ui-assets` in OpenPane host, `/ui/experiences` in Crew C2).
  4. **Proposed** `scripts/build-shell-server-package.mjs` + **Proposed** `scripts/lib/shell-server-package-inventory.mjs` (mirroring `scripts/build-shell-package.mjs` and `scripts/lib/shell-package-inventory.mjs`) bundles Node-targeted ESM outputs with `external: ['@openpane/core', '@openpane/core/*', '@openpane/shell', 'node:*']`, checks the metafile so **only** pinned, licensed validation dependencies (`postcss@8.5.33`, `postcss-selector-parser@7.1.8`, `postcss-value-parser@4.2.0`, `pngjs@7.0.0`, `nanoid@3.3.20`, `picocolors@1.1.1`, `source-map-js@1.2.2`, `util-deprecate@1.0.2`) are bundled, copies their licenses into `packages/shell-server/licenses/`, and rejects any `node:sqlite`, React, DOM, or service-name import.

### 3.2 Package Exports & Module Map (**All Proposed**)

| Export Entry | Source Module | Responsibility |
| --- | --- | --- |
| `@openpane/shell-server` | `packages/shell-server/src/index.ts` | Core ports, `ShellCoordinator`, `createShellCoordinator`, error/outcome mapping (`ShellServerError`, `toUiOperationOutcome`), signed revision helpers, experience bundle/CSS/PNG validators (`parseExperienceBundle`, `createExperienceBundle`, `scopeExperienceCss`, `readExperienceSource`). |
| `@openpane/shell-server/display` | `packages/shell-server/src/display/index.ts` | `DisplayStoragePort`, `DisplayActionPort`, `DisplayCoordinator`, `DisplayActionCoordinator`, `DisplayPageLeases`, `parseDisplayRequest`. |
| `@openpane/shell-server/cli` | `packages/shell-server/src/cli/index.ts` | `parseUiCliArgs`, `buildUiCliRequest`, `runUiCliWithPorts`, `createFilesystemExperienceSource` (injectable `ExperienceSourcePort`, stdin reader, and executor). |
| `@openpane/shell-server/conformance` | `packages/shell-server/src/conformance/index.ts` | Storage-agnostic `runShellServerConformance`, `runDisplayConformance`, `runRestoreEpochConformance`, plus `createInMemoryConformanceAdapter` for isolated tarball self-check (uses no `node:test`, `playwright`, `axe-core`, or `node:sqlite`). |

### 3.3 Core Ports & Types (**All Proposed**, built on existing `@openpane/core` & `@openpane/shell` types)

```ts
// Reused existing frozen types:
// From @openpane/core: ConversationScope, ExperienceBundle, UiAppearance, UiSelection,
//   ApplyReceipt, DeliveryEnvelope, WindowContext, NativePlacementTarget, UiClientSnapshot,
//   UiContextV1, DisplayActivity, DisplayPublication, DisplayReceipt, DisplaySubscription,
//   DisplayPage, DisplayDelivery, UiProfileIdentity, UiOperationIdentity, UiOperationReceipt,
//   UiOperationOutcome, UiAcknowledgement, UiActionIdentity, UiFeedPosition, UiContentIdentity,
//   ClientCommand, Receipt, SubmitResult, compareUiRevision, uiRevisionDisposition
// From @openpane/shell: UiRevisionV1, ShellContext, ShellFeedEvent, AuthorityEpochPort,
//   ShellObservation, CancellationSignal, ShellArtifactV1, ShellReleaseV1, ShellResource

/** Proposed: Error domain with exhaustive mapping to core UiOperationOutcome & host UiRefusal. */
export type ShellRefusalCode =
  | 'invalid-input' | 'denied' | 'forbidden-scope' | 'wrong-host'
  | 'conflict' | 'stale-revision' | 'stale-epoch' | 'expired'
  | 'busy' | 'capacity' | 'unavailable' | 'not-found' | 'uncertain';

export class ShellServerError extends Error {
  constructor(readonly code: ShellRefusalCode, message: string) { super(message); }
}

/** Proposed: Exhaustive mapping from ShellServerError to core UiOperationOutcome (C2a/O3b shared). */
export function toUiOperationOutcome(error: ShellServerError): UiOperationOutcome;

/** Proposed: Signing port; private key stays outside @openpane/shell-server and outside UI DB. */
export interface SelectionSignerPort {
  readonly selectionPublicKey: string; // 64-char lowercase hex Ed25519 pubkey
  signRevisionBytes(signingBytes: Uint8Array): Promise<string>; // 128-char lowercase hex signature
}

/** Proposed: Injected authorization port (local socket vs Crew owner/overlay policy). */
export interface ShellAuthorizationPort {
  authorize(input: {
    readonly actor: string;
    readonly action:
      | 'context' | 'select-experience' | 'select-executable' | 'refresh'
      | 'restore-builtin' | 'status' | 'watch' | 'acknowledge' | 'paint'
      | 'placement' | 'prune' | 'compact' | 'stage-release'
      | 'display-read' | 'display-write' | 'display-action';
    readonly profile: UiProfileIdentity;
    readonly scope?: ConversationScope;
  }): Promise<void>; // throws ShellServerError('denied' | 'forbidden-scope', ...)
}

/** Proposed: Injected experience source reader (local filesystem dir OR Crew staged dir). */
export interface ExperienceSourcePort {
  readFile(name: string, maxBytes: number): Promise<Uint8Array>;
}

/** Proposed: Injected trusted build/staging port for executable shell releases (never agent-callable). */
export interface ShellBuildPort {
  stageRelease(input: {
    readonly actor: string;
    readonly release: ShellReleaseV1;
    readonly resources: readonly ShellResource[];
  }): Promise<{ readonly artifactHash: string; readonly bytes: number }>;
}

/** Proposed: Durable profile record stored by ShellStorageTx (never cached mutably across txs). */
export interface StoredProfileState {
  readonly version: 1;
  readonly profile: UiProfileIdentity;
  readonly recoveryEpoch: number;          // synced to external AuthorityEpochPort
  readonly requestEpoch: number;           // compaction epoch (distinct from recoveryEpoch)
  readonly recoveryGeneration: number;     // builtin recovery generation (distinct)
  readonly compaction: { readonly fromEpoch: number; readonly toEpoch: number; readonly abandonWaits: boolean } | null;
  readonly shellArtifactHash: string;      // pinned/selected executable ShellArtifactV1 hash
  readonly selection: UiSelection;         // revision === signedRevision.sequence
  readonly healthy: UiAppearance;
  readonly healthyShellArtifactHash: string;
  readonly previousHealthyShellArtifactHash: string;
  readonly signedRevision: UiRevisionV1;   // authoritative signed selection
  readonly outboxPosition: number;         // durable monotonic feed position
  readonly recovery: { readonly requestId: string; readonly requestDigest: string; readonly recoveryEpoch: number; readonly result: ApplyReceipt } | null;
  readonly recoveryNotice: string | null;
}

/** Proposed: Durable outbox record backing watch/reconnect/reset. */
export interface StoredOutboxEvent {
  readonly position: number;
  readonly recoveryEpoch: number;
  readonly kind: 'snapshot' | 'reset' | 'change';
  readonly revision: UiRevisionV1;
  readonly deliveryGeneration: number;
  readonly createdAtMs: number;
}

/** Proposed: Unified transaction boundary usable by sync SQLite (FIFO serialized) & async Postgres. */
export interface UiStorageTransactionPort {
  transaction<T>(mode: 'read' | 'write', run: (tx: UiStorageTx) => Promise<T>): Promise<T>;
  close(): Promise<void> | void;
}

export interface UiStorageTx {
  readonly shell: ShellStorageTx;
  readonly display: DisplayStorageTx;
  metadataUsage(): Promise<{ readonly entries: number; readonly bytes: number }>;
}

export interface ShellStorageTx {
  getProfileState(profile: UiProfileIdentity): Promise<StoredProfileState | null>;
  putProfileState(state: StoredProfileState): Promise<void>;
  appendOutbox(event: Omit<StoredOutboxEvent, 'position'>): Promise<StoredOutboxEvent>;
  readOutboxAfter(profile: UiProfileIdentity, afterPosition: number, limit: number): Promise<{
    readonly floorPosition: number;
    readonly events: readonly StoredOutboxEvent[];
  }>;
  getBundle(digest: string): Promise<{ readonly raw: string; readonly bytes: number } | null>;
  putBundle(digest: string, raw: string, bytes: number, createdAtMs: number): Promise<void>;
  listBundleDigestsByRecency(): Promise<readonly string[]>;
  deleteBundle(digest: string): Promise<void>;
  bundleUsage(): Promise<{ readonly count: number; readonly bytes: number }>;
  getShellRelease(artifactHash: string): Promise<{ readonly release: ShellReleaseV1; readonly bytes: number } | null>;
  putShellRelease(release: ShellReleaseV1, resources: ReadonlyMap<string, Uint8Array>, createdAtMs: number): Promise<void>;
  readShellAsset(artifactHash: string, path: string): Promise<{ readonly mime: string; readonly bytes: Uint8Array } | null>;
  listShellReleaseHashesByRecency(): Promise<readonly string[]>;
  deleteShellRelease(artifactHash: string): Promise<void>;
  getReceipt(profile: UiProfileIdentity, requestId: string): Promise<{ readonly recoveryEpoch: number; readonly requestDigest: string; readonly receipt: ApplyReceipt } | null>;
  putReceipt(profile: UiProfileIdentity, recoveryEpoch: number, receipt: ApplyReceipt, reservedBytes: number): Promise<void>;
  listReceiptsForGeneration(profile: UiProfileIdentity, recoveryEpoch: number, deliveryGeneration: number): Promise<readonly ApplyReceipt[]>;
  listAllReceipts(profile: UiProfileIdentity): Promise<readonly { readonly recoveryEpoch: number; readonly receipt: ApplyReceipt }[]>;
  deleteNonRecoveryReceiptsAndOperations(profile: UiProfileIdentity): Promise<void>;
  getOperation(profile: UiProfileIdentity, operationId: string): Promise<{ readonly recoveryEpoch: number; readonly requestDigest: string; readonly resultJson: string } | null>;
  putOperation(profile: UiProfileIdentity, recoveryEpoch: number, operationId: string, requestDigest: string, resultJson: string): Promise<void>;
  upsertAssetPin(profile: UiProfileIdentity, session: string, digest: string, deliveryGeneration: number, seenMs: number): Promise<void>;
  touchAssetPins(profile: UiProfileIdentity, session: string, seenMs: number): Promise<void>;
  deleteAssetPinsForSession(profile: UiProfileIdentity, session: string): Promise<void>;
  deleteExpiredAssetPins(profile: UiProfileIdentity, olderThanMs: number, keepSessions: ReadonlySet<string>): Promise<void>;
  deleteSupersededAssetPins(profile: UiProfileIdentity, session: string, maxGeneration: number, keepDigest: string | null): Promise<void>;
  listPinnedDigests(profile: UiProfileIdentity): Promise<readonly string[]>;
  countAssetPins(profile: UiProfileIdentity): Promise<number>;
  clearAssetPins(profile: UiProfileIdentity): Promise<void>;
}

/** Proposed: Neutral display storage tx (porting apps/host/src/ui-display-db.ts & ui-display-actions.ts). */
export interface DisplayStorageTx {
  sequence(): Promise<number>;
  usage(scope: ConversationScope): Promise<{ readonly total: number; readonly live: number }>;
  historyBytes(): Promise<number>;
  savePublication(publication: DisplayPublication, inputDigest: string, live: boolean, receiptBytes: number): Promise<void>;
  getReceipt(scope: ConversationScope, publicationId: string): Promise<{ readonly receipt: DisplayReceipt; readonly inputDigest: string } | null>;
  getLatest(scope: ConversationScope, surfaceId: string): Promise<DisplayPublication | null>;
  getPublication(scope: ConversationScope, sequence: number): Promise<DisplayPublication>;
  listRevisionSequencesAfter(scope: ConversationScope, afterSequence: number, limit: number): Promise<readonly number[]>;
  listLatestSurfaceSequencesAtHighWater(scope: ConversationScope, highWater: number, afterSequence: number, limit: number): Promise<readonly number[]>;
  compactHistory(): Promise<void>;
  findAction(scope: ConversationScope, requestId: string, surfaceId: string, componentId: string, revision: number): Promise<StoredDisplayAction | null>;
  countRecentActions(scope: ConversationScope, sinceMs: number): Promise<number>;
  insertAction(record: StoredDisplayAction): Promise<void>;
  bindActionResult(scope: ConversationScope, requestId: string, resultJson: string): Promise<void>;
}

/** Proposed: Public ShellStore / ShellService surface frozen in O3b type tests before C2 consumes it. */
export interface ShellService {
  context(profile: UiProfileIdentity, actor?: string): Promise<ShellContext & { readonly legacy: UiContextV1 }>;
  select(input: SelectInput): Promise<SelectResult>;
  status(identity: UiOperationIdentity, actor?: string): Promise<StatusResult>;
  refresh(input: RefreshInput): Promise<SelectResult>;
  restoreBuiltin(input: RestoreBuiltinInput): Promise<SelectResult>;
  recordPaint(input: PaintInput): Promise<{ readonly observed: true }>;
  acknowledge(input: AcknowledgeInput): Promise<StatusResult>;
  updatePlacement(input: PlacementInput): Promise<StatusResult>;
  watch(observation: ShellObservation, signal: CancellationSignal, actor?: string): AsyncIterable<ShellFeedEvent>;
  prune(input: PruneInput): Promise<{ readonly removedExperiences: readonly string[]; readonly removedShells: readonly string[] }>;
  compact(input: CompactInput): Promise<CompactResult>;
  stageShellRelease(input: StageShellReleaseInput): Promise<{ readonly artifactHash: string; readonly bytes: number }>;
  readExperienceBundle(digest: string): Promise<ExperienceBundle>;
  readExperienceAsset(digest: string, name: string, assetBasePath?: string): Promise<{ readonly mimeType: string; readonly bytes: Uint8Array }>;
  readShellAsset(artifactHash: string, path: string): Promise<{ readonly mime: string; readonly bytes: Uint8Array }>;
  present(input: PresentInput): Promise<UiClientSnapshot>;
  relay(input: RelayInput): Promise<RelayResponse>;
  readonly display: DisplayService;
  close(): Promise<void>;
}
```

### 3.4 Resolving the Sync SQLite vs Async Postgres Transaction Boundary

1. **All storage port methods are `async` (`Promise<T>`)** so Crew's Postgres adapter uses a checked-out pool client with `BEGIN` -> `SELECT ... FROM ui_profile_state ... FOR UPDATE` -> queries -> `COMMIT`/`ROLLBACK`.
2. **Strict No-External-I/O-Inside-Transaction rule:** `ShellCoordinator` performs experience/release parsing, directory reads, CSS/PNG validation, build execution, `watch` waiting, and `DisplayActionPort.submit(...)` **outside** `storage.transaction(...)`. Inside a write transaction, only storage queries, `authority.observeOwnership(profile)`, and fast local Ed25519 `signer.signRevisionBytes(...)` execute.
3. **SQLite reference adapter (`apps/host/src/ui-sqlite-storage.ts`) serialization:** Because `node:sqlite` `DatabaseSync` owns a single connection and throws if a second `BEGIN` enters while an async transaction callback yields a microtask, `SqliteUiStorage` guards every `transaction(mode, run)` with an **in-process FIFO async mutex queue** (`tail = tail.then(...)`). Inside the acquired mutex slot, it executes `BEGIN IMMEDIATE` (for `'write'`) or `BEGIN` (for `'read'`), awaits `run(tx)` where every `tx` method runs synchronously on `DatabaseSync`, executes `COMMIT` on resolve, and executes `ROLLBACK` (if `db.isTransaction`) on rejection before releasing the mutex.
4. **Atomic memory rollback:** Because `ShellCoordinator` reads `StoredProfileState` fresh from `tx.shell.getProfileState(...)` on every transaction (zero cached durable state) and stages transient presence updates in a `PresenceDraft` applied to `PresenceRegistry` only after `transaction(...)` resolves, any SQLite or Postgres rollback restores both durable and transient state identically.

### 3.5 External Authority Bootstrap, Restore Fencing, and Admission Serialization

1. **Local external authority (`apps/host/src/ui-authority.ts`):**
   - Persists `(installation_id, profile_id, recovery_epoch, instance_id)` in `<data-dir>/ui-authority.sqlite` (overridable path option for tests/ops), created `0o600`, validated with `lstatSync` (`isFile()`, `nlink === 1`, owned by `process.getuid()`) and verified distinct (`dev`/`ino`) from both `ui.sqlite` and `host.sqlite`.
   - Implements `AuthorityEpochPort.observeOwnership(profile)`: verifies the store is open, the running instance still matches `instance_id`, and a positive integer `recovery_epoch >= 1` exists for `profile`. If the authority DB/row is missing or closed, throws `ShellServerError('unavailable', 'External UI recovery authority is missing or fenced')`.
   - Exposes explicit operator-only bootstrap/recovery methods outside `AuthorityEpochPort`:
     - `bootstrapNewProfile(profile)`: permitted **only** during host initialization when **both** `ui.sqlite` has no `ui_state` row **and** `ui-authority.sqlite` has no row for `profile`; writes `recovery_epoch = 1`.
     - `advanceEpoch(profile, minEpoch?)`: deliberate operator recovery after restoring an older `ui.sqlite` backup; atomically sets `recovery_epoch = max(current + 1, minEpoch ?? 1)`.
   - **Never initializes an existing profile to `0` or `1`:** If `ui.sqlite` already contains `ui_state` for `(installationId, profileId)` while `ui-authority.sqlite` has no row for it, startup fails closed (builtin fallback stays available in UI, authoring/signing refused until explicit operator recovery).
2. **Admission serialization & `E -> E+1` post-restore fencing in `ShellCoordinator`:**
   - Every authoritative read (`context`, `watch`) and every mutation (`select`, `refresh`, `restoreBuiltin`, `acknowledge`, `recordPaint`, `updatePlacement`, `prune`, `compact`, `display.*`) calls `authority.observeOwnership(profile)` **before** entering storage and **again inside** the serialized write transaction (after acquiring SQLite mutex / Postgres `FOR UPDATE` row lock) before signing `UiRevisionV1` or committing.
   - Comparing observed `E_auth` against `state.recoveryEpoch` (`E_db`):
     - `E_auth < E_db`: **Fail closed** (`ShellServerError('unavailable', 'Authority epoch regressed behind UI state')`)—never sign or mutate.
     - `E_auth === E_db`: Normal steady state; verify `state.signedRevision` matches `E_auth` and `selectionPublicKey`.
     - `E_auth > E_db`: **Atomic Epoch-Reset Reconciliation** inside a single write transaction:
       1. Validate restored `selected`/`healthy`/`previousHealthy` bundles (falling back to builtin if damaged, recording `recoveryNotice`).
       2. Retire all pre-restore receipts/cohorts from `< E_auth` (pending participants -> `departed`, pending placements -> `failed`) and clear pre-restore asset pins and live display page leases.
       3. Keep restored `selection.revision` (`sequence`), bump `deliveryGeneration = next(...)`, set `recoveryEpoch = E_auth`, sign a fresh `UiRevisionV1` at `(installationId, profileId, E_auth, sequence, shellArtifactHash, experienceHash, { core: 1, shell: 1, bridge: 1 })`, verify it with `verifyUiRevision`, persist `StoredProfileState`, and append a durable `kind: 'reset'` outbox event at `outboxPosition = next(...)`.
       4. Clear `PresenceRegistry` sessions bound to `< E_auth` and invalidate `DisplayPageLeases` so live display cursors return `reset` on next poll (retaining all restored A2UI surfaces and tombstones).
   - **Stale-epoch rejection after `E -> E+1`:**
     - Any `select`, `refresh`, `restoreBuiltin`, `prune`, `acknowledge`, `paint`, `placement-*`, or `displayAction` carrying `recoveryEpoch < E_auth` is rejected with `ShellServerError('stale-epoch', ...)` -> `UiOperationOutcome` `{ kind: 'refused', reason: 'stale' }`, even if `sequence` is larger or `deliveryGeneration` numerically matches!
     - `watch({ kind: 'resume', context }, signal)`: verifies `context.revision` signature/profile; if `context.revision.recoveryEpoch > E_auth` refuses; if `context.revision.recoveryEpoch < E_auth` (or cursor precedes outbox floor) emits an authoritative `{ kind: 'reset', context: current }` event—never replaying old-epoch incremental `change` events—which `@openpane/shell` `createTrustedLoader().feed(...)` accepts as `'reset'` while rejecting old-epoch manifests `(E, N)` as `'stale'`.
     - `display.list` with a pre-restore cursor returns `{ kind: 'reset', ... }`, forcing a clean snapshot without resurrecting deleted surfaces or dropping live surfaces.

### 3.6 Data Flow Summary

1. **Authoring / Selection (`apply`, `refresh`, `restoreBuiltin`, executable release select):**
   - CLI / Crew dispatcher -> `@openpane/shell-server/cli` (`parseUiCliArgs` + `ExperienceSourcePort`) -> validated `ExperienceBundle` (outside TX) -> `ShellCoordinator.select` -> `authorization.authorize` -> `authority.observeOwnership` -> `storage.transaction('write')` -> re-check `authority.observeOwnership` + reconcile `E -> E+1` if needed -> replay check `(operationId, requestDigest)` -> epoch/CAS/cohort/capacity checks -> upsert bundle -> supersede prior pending receipts -> freeze cohort -> sign `UiRevisionV1` + `verifyUiRevision` -> persist state + receipt + durable outbox event -> `COMMIT` -> commit `PresenceDraft` -> wake `watch` waiters.
2. **Watch / Reconnect / Paint / Independent Placement / ACK:**
   - Client calls `watch({ kind: 'current' | 'resume', ... }, signal)` -> reads durable outbox / authoritative snapshot -> emits `snapshot` / `reset` / `change` (collapsing skipped intermediate visuals on reconnect to current desired state; bounded subscriber count/queue; slow consumers receive reset/unavailable, never silent drop).
   - Client validates via `@openpane/shell` `createTrustedLoader`, paints, sends `recordPaint` (binding `(recoveryEpoch, sequence, deliveryGeneration, shellArtifactHash, experienceHash)` to `documentIncarnation` and pinning active assets), then sends `acknowledge` (`UiAcknowledgement`). `painted`/`rendered` fails unless matching paint was recorded for that exact incarnation and epoch/generation. Native placement (`placement-reserve`, `childReady`, `placement-idle`, `placement-failed`) updates placement outcome independently of visual paint.
3. **Prune & Reserved Builtin Recovery:**
   - `prune` protects: current selected shell/experience hashes, `previousHealthy`, `healthy`, any hash referenced by an unsettled/pending cohort receipt, and all active `ui_asset_pins`.
   - `restoreBuiltin` uses the reserved recovery slot (`recovery:GENERATION:UUID`), bypasses normal receipt/metadata capacity, allows up to 64 cohort participants, and succeeds even if the currently selected bundle is corrupt/unreadable.
4. **A2UI Display Publication & Action:**
   - `display.publish` / `display.remove` runs inside `storage.transaction('write')` (shared with `ShellCoordinator` capacity/compaction), validates via `@openpane/core/a2ui` + `parseDisplayPublication`, writes `a2ui_display_*`, and wakes watchers.
   - `display.act` checks authorization + current `recoveryEpoch` + live window subscription + surface revision -> TX 1 reserves `(scope, actionId)` + body digest + optional backend UUID mapping (enforcing per-surface/component/revision uniqueness & rate/capacity limits) -> **outside TX**, dispatches via `DisplayActionPort.submit` -> TX 2 binds receipt. Reconciles via `DisplayActionPort.receipt` on retry without ever generating a second command/UUID.

---

## 4. Exact Existing Insertion Points

| Existing File | Exact Location / Symbol | Change in O3b |
| --- | --- | --- |
| `package.json` | `workspaces` (lines 12–31), `scripts.test` (line 37) | Insert `"packages/shell-server"` immediately after `"packages/shell"` (keeping `core -> shell -> shell-server -> apps/host` and independent of `react`); add `tests/shell-server/*.test.mjs` to `scripts.test`. |
| `packages/adapter-tests/package.json` | `dependencies` (lines 19–30) | Add `"@openpane/shell-server": "0.0.0"` to enforce public export & boundary checks. |
| `packages/adapter-tests/tests/library-contracts.test.mjs` | `workspace order` (lines 61–75) + compile tests (lines 26–59) | Extend workspace order assertion to require `core < shell < shell-server < apps/host`; assert `packages/react` never depends on `@openpane/shell-server`; add compile-time type tests freezing `ShellService`, `UiStorageTransactionPort`, `ShellStorageTx`, `DisplayStorageTx`, `SelectionSignerPort`, and `ShellAuthorizationPort`. |
| `packages/adapter-tests/tests/packages.test.mjs` | Export rejection & client boundary tests (lines 61–74) | Add `'@openpane/shell-server'` to private-import rejection list and assert none of `packages/core`, `packages/shell`, `packages/react`, `apps/desktop`, `apps/ios` depend on `@openpane/shell-server`. |
| `scripts/verify-library-packages.mjs` | `packages` (line 16), `inspectManifest` (lines 27–45), pack allowlist/required (lines 50–81), type/runtime checks (lines 113–170) | Expand closure to `['core', 'shell', 'react', 'shell-server']`; enforce Node-only manifest, license inventory, zero `node:sqlite`/service-name leaks; add `tsconfig.server.json` check and invoke **Proposed** `scripts/lib/verify-shell-server-consumer.mjs`. |
| `apps/host/package.json` | `dependencies` (lines 10–24) | Add `"@openpane/shell-server": "0.0.0"`; remove now-redundant direct `postcss` / `postcss-selector-parser` / `postcss-value-parser` if unused elsewhere in `apps/host`. |
| `apps/host/src/experience-css.ts` & `apps/host/src/experience-bundle.ts` | Entire files | Move canonical logic into `packages/shell-server/src/experience-css.ts`, `experience-bundle.ts`, `png.ts`; keep thin re-export/fs wrappers in `apps/host/src/experience-bundle.ts` (if internal host tests import them) delegating to `@openpane/shell-server`. |
| `apps/host/src/ui-store.ts` | `UiStore` (lines 63–560) | Replace duplicated coordinator/SQLite monolith with thin async local facade `openUiStore(...)` (or `UiStore.open(...)`) wiring `SqliteUiStorage`, `LocalAuthorityEpochStore`, `LocalSelectionSigner`, and `@openpane/shell-server`'s `createShellCoordinator`. Keep zero parallel revision state. |
| `apps/host/src/ui-display-store.ts`, `ui-display-db.ts`, `ui-display-actions.ts`, `ui-display-pages.ts`, `ui-display-protocol.ts` | Entire files | Move neutral coordinator, paging, action reservation, and protocol parsing into `packages/shell-server/src/display/`; move SQLite DDL/queries into `apps/host/src/ui-sqlite-storage.ts` implementing `DisplayStorageTx`. |
| `apps/host/src/ui-protocol.ts`, `ui-cli.ts`, `ui-display-cli.ts` | Request codecs & argv parser | Move authoring argv-to-request codec & neutral protocol parsing into `packages/shell-server/src/cli/` and `src/protocol.ts`; retain local socket framing (`ui-frames.ts`), `ui.sock` ownership checks (`ui-control.ts`), and `--data-dir` dispatch in `apps/host/src/ui-cli.ts`. |
| `apps/host/src/server.ts` | `UiStore` construction (lines 304–310), `uiControl` (lines 343–353), `createApi` (lines 354–355), `uiEndpoint` (line 358), `close` | Construct `LocalAuthorityEpochStore` + `LocalSelectionSigner` + `await openUiStore(...)` using the single coordinator; close cleanly on shutdown; keep `hostId`/`owner.directory` policy and `uiFault` fail-closed fallback (builtin remains active if authority or `ui.sqlite` fails). |
| `apps/host/src/ui-endpoint.ts` & `apps/host/src/api.ts` | `uiEndpoint` (lines 10–47), `case 'a2ui-action'` (`api.ts` lines 157–168) | Await `store.readExperienceAsset(...)` / `store.execute(...)` / `store.displayAction(...)`; preserve loopback `Host`/`Origin`/`Content-Type` validation and `400`/`404`/`503` error separation. |
| `tests/host/ui-store.test.mjs`, `ui-display.test.mjs`, `ui-display-socket.test.mjs`, `ui-endpoint.test.mjs`, `extensions/lifecycle.test.mjs`, `tests/application/native-ui-display.test.mjs`, `experience-interaction.test.mjs`, `native-ui-recovery.test.mjs` | Fixture constructors (`new UiStore(...)`, `.context()`, `.bundle(...)`) | Migrate to `await openUiStore(...)` / `await store.context()` / `await store.bundle(...)` so all existing tests exercise the real async coordinator, external authority store, and signed revisions. |
| `docs/architecture/library-contracts.md` | New `## Shell server and storage ports (O3b)` section | Document four-package closure, storage/authority/signing/CLI ports, H5 durable-restore proof status, and remaining open Mac hardware gates. |

---

## 5. Dependency-Ordered Implementation Plan

1. **Scaffold `@openpane/shell-server` package, build pipeline, and inventory**
   - Create **Proposed** `packages/shell-server/package.json`, `tsconfig.json`, `README.md`, `LICENSE`, `THIRD_PARTY_NOTICES.md`.
   - Create **Proposed** `scripts/lib/shell-server-package-inventory.mjs` and **Proposed** `scripts/build-shell-server-package.mjs` (esbuild Node-ESM bundle, strict metafile allowlist, zero `node:sqlite`/service/DOM leaks, copied licenses).
   - Register `packages/shell-server` in root `package.json` `workspaces` (right after `packages/shell`) and `packages/adapter-tests/package.json`.
   - *Gate:* `npm run build --workspace=@openpane/core --workspace=@openpane/shell --workspace=@openpane/shell-server && npm run check --workspace=@openpane/shell-server`.

2. **Extract pure experience CSS, PNG, and bundle validation + `ExperienceSourcePort`**
   - Implement **Proposed** `packages/shell-server/src/png.ts` (strict PNG chunk/CRC/zlib/IHDR/pixel decode using `node:zlib` + bundled `pngjs`), `packages/shell-server/src/experience-css.ts` (adding validated `assetBasePath`), and `packages/shell-server/src/experience-bundle.ts` (`parseExperienceBundle`, `createExperienceBundle`, `readExperienceSource(source)`).
   - Implement **Proposed** `createFilesystemExperienceSource(directory)` in `packages/shell-server/src/cli/fs-source.ts` preserving `realpath`, prefix containment, `O_RDONLY | O_NOFOLLOW | O_NONBLOCK`, regular-file check, and byte caps.
   - Update `apps/host/src/experience-bundle.ts` to delegate to `@openpane/shell-server` and remove its `@openpane/host/images` dependency.
   - *Gate:* `npm run build --workspace=@openpane/shell-server --workspace=@openpane/host-app && node --test tests/host/ui-bundle.test.mjs`.

3. **Define neutral storage, authority, signing, authorization, build, and service contracts**
   - Implement **Proposed** `packages/shell-server/src/ports.ts` (`UiStorageTransactionPort`, `UiStorageTx`, `ShellStorageTx`, `DisplayStorageTx`, `SelectionSignerPort`, `ShellAuthorizationPort`, `ShellBuildPort`, `ExperienceSourcePort`, `ConversationCatalogPort`, `DisplayActionPort`) and **Proposed** `packages/shell-server/src/errors.ts` (`ShellServerError`, `toUiOperationOutcome`).
   - Add compile-time type tests in `packages/adapter-tests/tests/library-contracts.test.mjs` freezing public port signatures and verifying zero Node/DOM leakage into `@openpane/core`/`@openpane/shell` and zero `@openpane/shell-server` leakage into `@openpane/react`.
   - *Gate:* `node --test packages/adapter-tests/tests/library-contracts.test.mjs packages/adapter-tests/tests/packages.test.mjs`.

4. **Implement `ShellCoordinator`, `PresenceRegistry`, signed revisions, and durable outbox**
   - Implement **Proposed** `packages/shell-server/src/presence.ts` (`PresenceRegistry`, `PresenceDraft` commit-after-TX staging) and **Proposed** `packages/shell-server/src/coordinator.ts` (`createShellCoordinator` implementing `context`, `select`, `status`, `refresh`, `restoreBuiltin`, `recordPaint`, `acknowledge`, `updatePlacement`, `watch`, `prune`, `compact`, `stageShellRelease`, `readExperienceBundle`, `readExperienceAsset`, `readShellAsset`, `present`, `relay`).
   - Enforce dual `authority.observeOwnership` admission (pre-TX and inside serialized write TX), atomic `E -> E+1` post-restore reconciliation + `reset` outbox row, stale-epoch refusal, Ed25519 signing + `verifyUiRevision` self-check, `releasePublicKey !== selectionPublicKey`, paint-before-ack, independent placement, frozen cohorts, protected-reference pruning, and reserved builtin recovery.
   - Implement durable outbox `watch(observation, signal)` with bounded subscriber capacity, reconnect catch-up/collapse to current desired state, and `reset` on higher epoch or compacted cursor.
   - *Gate:* Unit tests in **Proposed** `tests/shell-server/coordinator.test.mjs`.

5. **Extract neutral A2UI `DisplayCoordinator`, `DisplayActionCoordinator`, and `DisplayPageLeases`**
   - Implement **Proposed** `packages/shell-server/src/display/{coordinator.ts,actions.ts,pages.ts,protocol.ts,index.ts}` operating purely on `DisplayStorageTx` + shared `UiStorageTransactionPort` + `AuthorityEpochPort` + `DisplayActionPort` + `@openpane/core/a2ui` + `parseDisplayPublication`.
   - Support injectable command-ID / request-UUID mapping in `DisplayActionPort` (so OpenPane retains `a2ui:<requestId>` while Crew C2b binds durable `publicActionId -> UUID` atomically before dispatch).
   - Enforce `recoveryEpoch` fencing on `display.act` and cursor reset on epoch change in `DisplayPageLeases`.
   - *Gate:* Unit tests in **Proposed** `tests/shell-server/display.test.mjs`.

6. **Extract shared CLI argv-to-request codec**
   - Implement **Proposed** `packages/shell-server/src/cli/{argv.ts,runner.ts,fs-source.ts,index.ts}` owning option definitions, strict command/flag validation, request construction (`context`, `targets`, `experience schema/apply/refresh/restore/prune`, `display schema/publish/list/status/remove`, `status`, `wait`, `maintenance compact`), and `wait` polling/deadline behavior over an injected `UiCommandExecutor`.
   - Refactor `apps/host/src/ui-cli.ts` and `apps/host/src/ui-display-cli.ts` into thin local wrappers supplying `--data-dir` / `ui.sock` transport (`requestUi`) and `createFilesystemExperienceSource`.
   - *Gate:* Unit tests in **Proposed** `tests/shell-server/cli.test.mjs`.

7. **Build local SQLite reference adapter, external authority store, signer, and rewire `apps/host`**
   - Implement **Proposed** `apps/host/src/ui-authority.ts` (`LocalAuthorityEpochStore` on `ui-authority.sqlite` with file/uid/inode safety checks, `bootstrapNewProfile`, `advanceEpoch`, and fail-closed `observeOwnership`).
   - Implement **Proposed** `apps/host/src/ui-signer.ts` (`LocalSelectionSigner` persisting Ed25519 key in `ui-selection.key` `0o600`, plus pinned local fixed `shellArtifactHash` derivation for phase-0 local host).
   - Implement **Proposed** `apps/host/src/ui-sqlite-storage.ts` (`SqliteUiStorage` wrapping `DatabaseSync` with FIFO async mutex queue, schema creation for `ui_state`, `ui_outbox`, `ui_bundles`, `ui_shell_releases`, `ui_shell_assets`, `ui_receipts`, `ui_operations`, `ui_asset_pins`, `ui_recovery_notice`, and `a2ui_display_*`).
   - Replace `apps/host/src/ui-store.ts` body with the thin `openUiStore(...)` local self-consumer delegating 100% of logic to `@openpane/shell-server`; update `apps/host/src/server.ts`, `apps/host/src/ui-endpoint.ts`, `apps/host/src/api.ts`, and the 8 test files referencing `UiStore`.
   - *Gate:* Full host UI & application browser tests (`tests/host/ui-*.test.mjs`, `tests/application/experience-*.test.mjs`, `tests/application/native-ui-*.test.mjs`).

8. **Export reusable conformance suite and close four-package archive verification + H5 restore proof**
   - Implement **Proposed** `packages/shell-server/src/conformance/{index.ts,shell.ts,display.ts,restore.ts,memory-adapter.ts}` covering every fault case from `03-shell-contract-and-trust.md` and `04-crew-gateway-and-state.md`: signature/hash/size/path rejection, crash between staging and selection, concurrent CAS conflict, lost response/replay + digest conflict, outbox reconnect/restart, stale/foreign ACK, paint-before-ack, hidden window, independent placement, prune with active references, reserved builtin recovery at capacity, A2UI snapshot/delta/tombstone/action recovery, and H5 `E+1` restored-DB reset (client painted `(E, N)` -> DB restored to earlier sequence -> authority advanced to `E+1` -> authoritative `reset` signed at `(E+1, seq)` -> old-epoch manifest/cursor/action/ACK rejected despite larger sequence or matching generation -> missing authority fails closed -> local drafts/surfaces/conversations preserved).
   - Add **Proposed** `tests/host/shell-server-conformance.test.mjs` running the exact exported conformance suite against real `SqliteUiStorage` + `LocalAuthorityEpochStore` (performing real `ui.sqlite` file copy/restore on disk, real SQLite rollback triggers, and cross-checking `DisplayActivity` against `ActivitySnapshotEventSchema`).
   - Update `scripts/verify-library-packages.mjs` and add **Proposed** `scripts/lib/verify-shell-server-consumer.mjs` to pack all four tarballs (`core`, `shell`, `react`, `shell-server`), install them offline in a disposable external consumer, typecheck pure-ES / DOM-React / Node-server configs, assert zero `node:sqlite` or service leaks, and execute the exported conformance suite + CLI codec + `@openpane/shell` `createTrustedLoader` verification strictly from packed public exports.
   - Update `docs/architecture/library-contracts.md` and record O3b status + open Mac hardware gates honestly.
   - *Gate:* Full `npm run verify`.

---

## 6. Recovery and Migration Implications

- **No backward compatibility / no feature flags:** Because `has_active_users=false` and `backward_compatibility_required=false`, `ui.sqlite` adopts the clean O3b schema (`ui_outbox`, `ui_shell_releases`, `ui_shell_assets`, `recovery_epoch` column on `ui_receipts` / `ui_operations`, and `signedRevision` + `outboxPosition` in `ui_state`) without legacy fallback branches or schema shims. Existing startup corruption recovery (damaged bundle fallback to builtin with `recoveryNotice`, pending participants marked `departed` on restart) is preserved.
- **Bootstrap vs missing authority:** A fresh profile initializes `ui-authority.sqlite` (`recovery_epoch = 1`) and `ui.sqlite` together. If `ui.sqlite` already exists on disk but `ui-authority.sqlite` is missing or lacks that profile, `openUiStore` refuses to start the coordinator and sets `uiFault` so the local host fails closed for authoring while keeping builtin appearance and conversation access intact.
- **Restored DB recovery (`E -> E+1`):** Restoring an older `ui.sqlite` backup without advancing `ui-authority.sqlite` leaves `E_auth === E_db` (or `E_auth < E_db` if authority regressed, which fails closed); once the operator invokes `LocalAuthorityEpochStore.advanceEpoch(profile)` (analogous to Crew's `RecoveryFence` transfer), the next admission atomically reconciles `ui.sqlite` to `E+1`, signs a new `UiRevisionV1`, appends a durable `reset` outbox event, retires pre-restore cohorts/cursors/pins, and rejects stale-epoch manifests, cursors, actions, and ACKs.
- **Content rollback vs schema rollback:** Rolling back an experience or shell release selects retained immutable hashes under a **new** monotonic `sequence` in the current `recoveryEpoch`—never decreasing `sequence` or rewriting replay history. Schema/protocol migrations remain strictly separate from content rollback.
- **Preserved work:** Conversations (`host.sqlite`), A2UI live surfaces/tombstones, and client-local IndexedDB drafts survive restyles, rollbacks, compaction, and `E -> E+1` resets without resending effects.
- **H5 status after O3b:** O3b closes the source-grounded contract review, the clean four-package public-export build, and the SQLite + packed-export durable restored-DB `E+1` / cohort conformance slice. Crew C2a must still run the same conformance suite against Postgres, and macOS custom-protocol loader/native hardware smoke remains an open hardware gate before O4 publication.

---

## 7. Exact Verification Commands and Acceptance Criteria

### 7.1 Fast Local Edit Loop (Linux)
```bash
npm run build --workspace=@openpane/core --workspace=@openpane/shell --workspace=@openpane/shell-server --workspace=@openpane/host-app
npm run lint
node --test \
  packages/adapter-tests/tests/library-contracts.test.mjs \
  packages/adapter-tests/tests/packages.test.mjs \
  tests/shell-server/coordinator.test.mjs \
  tests/shell-server/display.test.mjs \
  tests/shell-server/cli.test.mjs \
  tests/host/shell-server-conformance.test.mjs \
  tests/host/ui-store.test.mjs \
  tests/host/ui-bundle.test.mjs \
  tests/host/ui-display.test.mjs \
  tests/host/ui-display-socket.test.mjs \
  tests/host/ui-display-cli.test.mjs \
  tests/host/ui-control.test.mjs \
  tests/host/ui-endpoint.test.mjs \
  tests/host/ui-wait-deadline.test.mjs \
  tests/application/experience-interaction.test.mjs \
  tests/application/native-ui-display.test.mjs \
  tests/application/native-ui-recovery.test.mjs
```

### 7.2 Full Gate (Run on Spark / Linux before Pushing)
```bash
node scripts/check-toolchain.mjs && npm ci && npm run setup:browser && npm run verify
```
`npm run verify` executes `tokens:check`, `build`, `check`, `lint`, `node scripts/verify-library-packages.mjs` (now packing & verifying all four public packages in an isolated temp consumer), and full `npm test` (including Playwright browser experience tests `tests/application/experience-*.browser.test.mjs` and `tests/application/home-composition.browser.test.mjs`).

*(AG-UI fork `node scripts/verify-agui-fork.mjs` and `npm run a2ui:screenshots` are not triggered unless O3b touches AG-UI fork or A2UI renderer files; run them too if any shared A2UI file changes.)*

### 7.3 Acceptance Criteria
- **Single coordinator:** `apps/host/src/ui-store.ts` owns zero duplicate CAS/replay/cohort/outbox/display logic; all local host UI HTTP, socket, CLI, and A2UI action paths execute through `@openpane/shell-server`.
- **Four-package closure:** `node scripts/verify-library-packages.mjs` packs `@openpane/core`, `@openpane/shell`, `@openpane/react`, and `@openpane/shell-server`; installs offline in an external temp dir; passes pure-ES (`core`+`shell`), strict DOM (`react`), and Node (`shell-server`) TypeScript checks; proves zero `node:sqlite`, React, DOM, `@openpane/host`, `@openpane/protocol`, credential, or service-name leaks; executes `@openpane/shell-server/conformance`, `@openpane/shell-server/cli`, and `@openpane/shell` `createTrustedLoader` verification from packed public exports.
- **SQLite reference + H5 conformance:** `tests/host/shell-server-conformance.test.mjs` passes all conformance cases on real `SqliteUiStorage` + `LocalAuthorityEpochStore`, including real file-level `ui.sqlite` backup/restore -> `E+1` reset, rejection of stale-epoch manifests/cursors/actions/ACKs (with larger sequence and matching generation), fail-closed missing/regressed authority, SQLite rollback restoring both DB and transient presence, paint-before-ack, independent placement, protected prune references, and reserved builtin recovery at full capacity.
- **Open hardware gates (explicitly NOT claimed closed by O3b Linux runs):**
  - macOS custom-protocol loader/activation harness, stable-origin IndexedDB persistence across two signed revisions, native bridge roundtrips (`notify`/`share`/`keychain`), and real Darwin Tauri multi-window runtime smoke (`docs/review/o3a-known-issues.md`).
  - Real Darwin `drainKilledGroup` / `killOwnedGroup` (`tests/host/ui-pup.test.mjs` on macOS) and iOS Xcode Simulator Hermes run (`npm run ios:prepare && npm run ios:run && npm run ios:verify`).
  - Crew Postgres C2a/C2b execution of `@openpane/shell-server/conformance` (awaits O4 pin and Crew C1/C2).

---

## 8. Tradeoff, Credible Rejected Alternative, and Key Uncertainty

### 8.1 Primary Tradeoff
**Async-only storage port + FIFO mutex on SQLite (`SqliteUiStorage`)** trades minor synchronous convenience in local `apps/host` (requiring `openUiStore`, `context`, and `bundle` to become `async`, touching 3 host files and 8 test files) for **one identical transaction/execution model** shared between local SQLite and Crew Postgres, safe `await` of frozen `AuthorityEpochPort.observeOwnership` and `SelectionSignerPort`, and elimination of nested-transaction or interleaved-connection hazards on `DatabaseSync`.

### 8.2 Credible Rejected Alternative
**Alternative:** Ship a synchronous `ShellStore` engine with a separate async wrapper or include `SqliteShellStorage` inside `@openpane/shell-server/sqlite` so `apps/host` keeps synchronous `UiStore` methods.
**Why rejected:**
1. `AuthorityEpochPort.observeOwnership` in `packages/shell/src/contracts.ts` is already frozen as `Promise<{ readonly recoveryEpoch: number }>`, and Postgres `BEGIN`/`SELECT ... FOR UPDATE`/`COMMIT` is inherently async; a synchronous core would force a second coordinator implementation for Crew Postgres (explicitly violating the single-coordinator contract).
2. Putting `node:sqlite` (`DatabaseSync`) inside `@openpane/shell-server` risks leaking `DatabaseSync` into downstream Crew and contradicts `03-shell-contract-and-trust.md` ("OpenPane retains its SQLite reference adapter; Crew owns its Postgres adapter").

### 8.3 Uncertainty That Would Change the Recommendation
**Cross-process / multi-worker presence & `watch` fan-out in Crew C2a/C2b:** This design keeps `PresenceRegistry` and `DisplayPageLeases` in-process memory (matching `apps/host` today, where one host owns a data directory) while backing `watch` and delivery state with the **durable outbox** in `ShellStorageTx`. If Crew deploys **multiple active gateway replicas** concurrently serving the same single-user overlay profile (rather than one active gateway instance per overlay profile fenced by `RecoveryFence`), then transient `PresenceRegistry` (live sessions, `paintedGeneration` checks, and `DisplayPageLeases` issued-cursor sets) would need to move into `ShellStorageTx` / `DisplayStorageTx` (e.g., short-TTL rows in Postgres) so `paint` on Replica A is visible to `acknowledge` on Replica B. Confirming single-active-gateway vs multi-replica concurrency before freezing `ShellStorageTx` in Step 3 would shift `PresenceRegistry` and `DisplayPageLeases` from in-memory tables into `ShellStorageTx` / `DisplayStorageTx` before C2a implements its Postgres schema.
