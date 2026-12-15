I've read the source and plan files. Nothing in the repository was edited.

# O3b proposal: one async-port coordinator in `@openpane/shell-server` plus a local SQLite reference consumer

## 1. Central idea

All selection, receipt, cohort, paint, placement, display and prune semantics move out of `apps/host/src/ui-store.ts` and the `ui-display-*` files into one coordinator in a new package, `packages/shell-server` (`@openpane/shell-server`). That coordinator is the only code that decides anything about UI state.

The coordinator reaches storage through one async transaction port. Adapters only read and write rows; every policy number (sequence, reservation bytes, tombstone reserve, cohort) is computed by the coordinator and stored. The local SQLite adapter, in `apps/host` and never in the package, satisfies the async port with:
- a FIFO admission lock around one `DatabaseSync` connection;
- a check that fails any transaction which stays open into a later event-loop turn.

That makes the await/transaction boundary something a test can enforce: a SQLite transaction can never stay open across I/O. Postgres can later implement the same port with real awaits.

The recovery epoch comes from an injected `AuthorityEpochPort`. Locally that is a file outside `ui.sqlite` that records a high-water mark. Every selection is signed as a `UiRevisionV1` and appended to a durable feed table in the same transaction. The local host replaces `UiStore` with this coordinator; it does not keep a second revision counter.

## 2. Who owns which state

| State | Owner | Durability |
| --- | --- | --- |
| `recoveryEpoch`, profile identity, selection key, fence high-water | Local authority file `<data-dir>/ui-authority.json` plus key file `ui-selection.key` (both new, mode 0600, outside `ui.sqlite` and `host.sqlite`); in Crew, its `RecoveryFence` | Not part of a UI database restore |
| Selection (sequence, deliveryGeneration, selected/previousHealthy/healthy), request (compaction) `epoch`, builtin `recoveryGeneration`, reserved recovery record | Coordinator, as a profile-state row written with an optimistic version check | Storage |
| Signed `UiRevisionV1` and feed rows `(position, recoveryEpoch, sequence, deliveryGeneration, kind, revision)` | Coordinator, appended in the same transaction as the selection | Storage (bounded feed) |
| Apply receipts (frozen cohorts), prune operation results, bundles, asset pins | Coordinator | Storage |
| A2UI publications, surfaces, receipts, tombstones, action reservations | Coordinator's display service | Same transaction domain |
| Presence sessions, `paintedGeneration`, highest presence, display page snapshots and issued cursors, in-flight action keys, long-poll wake token | Coordinator memory, one writer per profile | Transient, as today |
| Drafts and editor identity | React window storage | Client, never touched by the server |

Two existing counters stay as they are and are not renamed: the request (compaction) `epoch` and the builtin `recoveryGeneration`. `selection.revision` on the existing wire becomes a projection of `UiRevisionV1.sequence`, not a second counter.

## 3. Modules and types (all labeled)

New package `packages/shell-server`. It is Node-only, depends on `@openpane/core` and `@openpane/shell`, and must contain no `node:sqlite` and no React.

- `src/ports.ts` (new):
  ```ts
  export interface ShellStoragePort {
    write<T>(body: (tx: ShellStorageTx) => Promise<T>): Promise<T>;   // serialized; body awaits only tx.* and sync ports
    read<T>(body: (tx: ShellStorageReadTx) => Promise<T>): Promise<T>;
    close(): Promise<void>;
  }
  export interface ShellStorageReadTx {
    profileState(): Promise<{ version: number; value: string } | null>;
    bundle(digest: string): Promise<{ value: string; bytes: number; created: number } | null>;
    bundles(): Promise<readonly { digest: string; bytes: number; created: number }[]>;
    receipt(id: string): Promise<StoredReceipt | null>; receiptsForGeneration(g: number): Promise<StoredReceipt[]>;
    operation(id: string): Promise<StoredOperation | null>;
    metadataUsage(): Promise<{ entries: number; bytes: number }>;   // sums coordinator-computed reserved_bytes only
    assetPins(): Promise<readonly AssetPin[]>;
    feedHead(): Promise<FeedRow | null>; feedAfter(position: number, limit: number): Promise<FeedRow[]>; feedFloor(): Promise<number>;
    display: DisplayReadTx;   // latest, publication, receipt, usage, sequence, revisionsAfter, snapshotRows, action, actionRate
  }
  export interface ShellStorageTx extends ShellStorageReadTx {
    assertAuthority(recoveryEpoch: number): void;          // adapter fence; SQLite re-reads the authority file synchronously
    putProfileState(value: string, expectedVersion: number | null): Promise<void>;   // conflict → ShellStorageError('conflict')
    putBundle(...); deleteBundle(...); putReceipt(...); clearReceipts(...); putOperation(...);
    upsertPin(...); deletePins(...); appendFeed(row: FeedRow): Promise<void>; pruneFeed(keep: number): Promise<void>;
    display: DisplayWriteTx;   // save(publication+surface+receipt+sequence, reservedBytes), compact, reserveAction, bindAction
  }
  export interface RevisionSignerPort { readonly publicKey: string; sign(message: Uint8Array): string }   // synchronous on purpose
  export interface ExecutableIdentityPort { current(): Promise<{ readonly shellArtifactHash: string }> }
  export interface ExperienceSourcePort { read(ref: { kind: 'directory'; path: string }): Promise<unknown> }  // CLI/dispatcher side
  export interface AuthorizationPort { authorize(principal: ShellPrincipal, op: UiRequest['op']): void | Promise<void> }
  export interface ConversationCatalogPort { targets(after: string | null): unknown; checkScope(scope: ConversationScope): boolean }
  export interface ShellServerOptions { profile: UiProfileIdentity; storage; authority: AuthorityEpochPort; signer; executable; authorize; conversations; clock?: () => number }
  ```
- `src/coordinator.ts` (new): `createShellServer(options): Promise<ShellServer>`, exposing:
  - the ten services the brief requires: `context`, `select`, `status`, `refresh`, `restoreBuiltin`, `acknowledge`, `paint`, `watch(observation, signal): AsyncIterable<ShellFeedEvent>`, `prune`, `compact`;
  - the window operations, under their existing names: `state`, `relay`, `placement`;
  - the `display` service;
  - `execute(principal, request: UiRequest)` for transports.

  Receipts and outputs reuse the existing types: core `ApplyReceipt`/`UiOperationReceipt`, and shell `ShellContext`/`ShellFeedEvent`/`UiRevisionV1`.
- `src/epoch.ts` (new): admission, adoption and fencing rules (section 5).
- `src/feed.ts` (new): durable outbox append, retention (proposed 1,024 rows), and `watch` resume/reset.
- `src/display/{service,pages,actions}.ts` (new): moved from `apps/host/src/ui-display-store.ts`, `ui-display-pages.ts` and `ui-display-actions.ts`, rewritten against `DisplayReadTx`/`DisplayWriteTx`.
- `src/protocol.ts` (new): moved `parseUiRequest`, `UiRefusal` and request-epoch helpers from `apps/host/src/ui-protocol.ts` and `ui-display-protocol.ts`, plus one exhaustive refusal → `UiOperationOutcome` mapping.
- `src/argv.ts` (new): pure `parseUiArgv(args) → { request, source?: { kind: 'directory'|'stdin' }, wait? }` and `waitForOutcome(status, limitMs)`. These are extracted from `apps/host/src/ui-cli.ts:25–95` and `ui-display-cli.ts`.
- `src/experience/` (new, export `./experience`): bundle parse/create/digest and CSS scoping moved from `apps/host/src/experience-bundle.ts` and `experience-css.ts`, plus a reference directory `ExperienceSourcePort`.
- `src/conformance/` (new, export `./conformance`): framework-neutral cases `{ name, run(harness) }[]` and `runShellServerConformance({ createStorage, test })`. No in-memory adapter ships.
- Package exports: `.`, `./protocol`, `./argv`, `./experience`, `./conformance`. Third-party dependencies (postcss family, and image decoders if moved) are exact-pinned and license-inventoried.
- Host (existing app):
  - `apps/host/src/ui-sqlite-storage.ts` (new): the SQLite adapter, using the tables from `ui-store.ts:92–99`, `ui-display-db.ts:38–52` and `ui-display-actions.ts:27–32`, plus `ui_feed` and `reserved_bytes` columns.
  - `apps/host/src/ui-authority.ts` (new): implements `AuthorityEpochPort` plus a post-commit high-water checkpoint.
  - `apps/host/src/ui-local.ts` (new): `openLocalShellServer({ directory, hostId, catalog, artifactId })`.
  - `UiStore` and the `ui-display-*.ts` sources are deleted. No compatibility shims are added.

Data flow for `apply`:
1. The CLI uses `parseUiArgv`, reads the source through the filesystem `ExperienceSourcePort`, and sends over the socket.
2. `execute` authorizes the request, then calls `authority.observeOwnership` and `executable.current()`. Both are awaited before the transaction.
3. Inside `storage.write`:
   - check the epoch with `tx.assertAuthority`;
   - replay or conflict on the operation ID and body digest, and check the CAS against `sequence`;
   - check bundle capacity and stage the bundle;
   - supersede older cohorts and freeze the new cohort from in-memory presence;
   - build the next `UiRevisionV1`, sign it synchronously and self-verify with `verifyUiRevision`;
   - write the profile state and receipt, and append the feed row.
4. After commit: apply the in-memory changes, record the high-water checkpoint, and wake listeners.

The in-memory listener is only a wake-up hint. `watch` and `state` read the durable feed and snapshot.

## 4. Await and transaction boundary

- A transaction body may await only `tx.*`. External async ports (authority, executable, authorization) run before the transaction. The signer and `assertAuthority` are synchronous.
- **SQLite:** a FIFO lock, then `BEGIN IMMEDIATE` (or `BEGIN` for reads), then the body, then `COMMIT`. A `setImmediate` sentinel scheduled at `BEGIN` forces a rollback and throws `TransactionCrossedTurn` if it fires before `COMMIT`. All database access goes through the lock, including the asset reads currently at `ui-endpoint.ts:24` (`store.bundle`).
- **Postgres (C2a, documented and checked by conformance):** the same body runs with real awaits. `putProfileState(expectedVersion)` gives a conflict on concurrent writers, and the coordinator retries the whole body up to N times.
- Retrying is safe because the body returns staged in-memory effects that are applied only after commit. This replaces the "restore memory on rollback" logic at `ui-store.ts:143–158`.

## 5. Epoch authority: bootstrap, restore fencing, admission

The local authority file holds `{version, installationId (= hostId), profileId, recoveryEpoch, selectionPublicKey, highWater: {recoveryEpoch, sequence, position, requestEpoch, recoveryGeneration}}`. It is written atomically (temp file, fsync, rename, directory fsync). The high-water mark is checkpointed after each commit that changes a revision or a counter. That makes it a fence only; state is never rebuilt from it.

What the host does at startup, under the existing `ownDirectory` lock:

| Database vs authority | Action |
| --- | --- |
| No UI state and no authority | Bootstrap: write the authority file first (epoch 1, new profile ID, new Ed25519 key), then initialize the database. |
| Authority present, database empty or behind the high-water at the same epoch (restored or lost) | Advance to E+1 and record the reason in `context.fault`. |
| Authority epoch higher than the database (operator ran `advance`) | Adopt the new epoch. |
| Authority epoch lower than the database | Refuse authoring (authority was rolled back). |
| UI state exists but authority is missing | Refuse authoring; serve builtin appearance. Only `ui authority recover` fixes it: it rotates the profile ID and key and starts epoch 1 under the new profile. There is never an automatic reset to zero. |
| Profile mismatch | Refuse. |

Adoption is one transaction. It:
- re-signs the restored selection at `(E+1, restoredSequence+1)` with `deliveryGeneration + 1`;
- appends a `reset` feed row;
- marks pending participants superseded and pending placements failed;
- sets request epoch and `recoveryGeneration` to `max(database, highWater) + 1`.

That last step expires every pre-restore `EPOCH:UUID` request, every `recovery:GEN:UUID` request and every display live cursor without a new agent CLI flag. Old-epoch action reservations are reconciled only through their existing conversation receipt and are never dispatched again.

Admission is serialized as follows:
- The local epoch can change only while the host is stopped. `ownership.ts` holds an exclusive owner lock, and the `ui authority` commands take the same lock.
- `assertAuthority` still re-reads the file inside the transaction.
- In Crew, `assertAuthority` must read its fence row inside the transaction (a C2a requirement that conformance exercises).

Ordinary executable changes, such as a host upgrade with a new `artifactId`, select a new sequence at startup. They do not change the epoch.

## 6. Existing code the plan changes

**Host and package wiring**
- `package.json`: add `packages/shell-server` to workspaces after `packages/shell` (line 14) and before `packages/host`; add `tests/shell-server/*.test.mjs` to the `test` script.
- `apps/host/src/server.ts:305–310`: replace the `UiStore` construction with `openLocalShellServer`. Lines 344–358 (socket, `createApi`, `uiEndpoint`) receive the server.
- `apps/host/src/ui-endpoint.ts:36`: the browser allowlist moves into the local `AuthorizationPort`; line 24 becomes an awaited read.
- `apps/host/src/api.ts:157–161`: the `displayAction` call goes to `server.display.act`.
- `apps/host/src/ui-cli.ts` keeps the socket, stdin and source handling, and adds `ui watch` and `ui authority status|advance|recover`.
- `apps/host/src/main.ts:4` stays the CLI entry point.

**Core and shell**
- `packages/core/src/ui-state.ts`:
  - `UiSelection`, `DeliveryEnvelope` and `UiContextV1` gain `recoveryEpoch`;
  - `UiContextV1` and `UiClientSnapshot` gain `revisionV1: UiRevisionV1 | null`, `cursor` and `selectionPublicKey`;
  - the parsers are updated to match.
- `packages/shell/src/format.ts`: add `unsignedRevisionBytes(unsigned)`. This fixes O3a known issue 13, where signers had to supply a placeholder signature.

**Clients (React, contracts, service client)**
- `packages/react/src/application/ui-connection.ts`: line 153 must order saved context by `(recoveryEpoch, revision)`. Today a saved higher revision beats a fresh E+1 context, which would loop on stale restores. Lines 221, 291 and 327 must carry and check the epoch. On a higher epoch, the connection drops the recovery floor and pending envelopes and re-applies the appearance without reloading, so drafts are untouched.
- `packages/react/src/application/ui-recovery.ts`: `UiRecovery` gains `recoveryEpoch`.
- `packages/contracts/src/service.ts:137` (`A2uiActionRequest`) and its parsers near 325 and 544 gain `recoveryEpoch`. It is passed through `packages/client/src/service-engine.ts:186` and filled by `application-controller.ts:1512` / `ConversationView.tsx:141`.

**Packaging**
- `scripts/verify-library-packages.mjs`: `packages` becomes four. Shell-server is excluded from the neutral esbuild bundle. A Node-only import check is added, along with an assertion that no `node:sqlite` appears in the emitted package and a packed conformance run.
- New `scripts/build-shell-server-package.mjs` and `scripts/lib/shell-server-package-inventory.mjs`.
- `packages/adapter-tests/tests/library-contracts.test.mjs`: add boundaries. React and shell must never import shell-server; shell-server must never import `node:sqlite`, React or host.

## 7. Work order (two reviewable PRs, so extraction and semantic change are reviewed separately)

**PR O3b-1: behavior-preserving extraction**
1. Baseline: run the focused UI tests and record their counts.
2. Create the package skeleton, workspace entry, build and inventory scripts, and boundary tests.
3. Move protocol and argv; the host CLI calls `parseUiArgv`.
4. Move the experience codec and CSS scoping to `./experience`. Resolve the image-verifier seam (uncertainty 2).
5. Write the ports, the SQLite adapter (lock and event-loop-turn check, `reserved_bytes` columns replacing the computed SQL in `displayMetadataUsage`), the coordinator and the display service.
6. Migrate the host: async `open`, delete `UiStore` and the display files, update `tests/host/ui-*.test.mjs` fixtures to the async factory. Existing assertions stay unchanged.
7. Package all four archives in the verifier; the conformance export ships a minimal set of cases.

**PR O3b-2: authority, signing, outbox and H5**

8. Core wire `recoveryEpoch` fields and the shell unsigned-bytes helper.
9. `ui-authority.ts` and the `ui authority` CLI.
10. Coordinator signing, feed, `watch`, adoption and fencing (paint, ACK, state, action, operations).
11. React and contracts epoch handling.
12. The full conformance suite, a negative self-test, the SQLite repository run and the packed run.
13. Docs:
    - update `packages/shell-server/README.md`;
    - update the H5 section of `docs/architecture/library-contracts.md`;
    - document the new context fields, `ui watch` and `ui authority` in `docs/customization/agent-experiences.md`;
    - add a new `docs/review/o3b-known-issues.md`.
14. Live local and Spark qualification (section 9).

Effort is realistically 7–10 focused days, above the 3–5 in the row estimate.

## 8. Recovery and migration

- There is no backward compatibility. A version-1 `ui.sqlite` is refused with a fault telling the operator to move it aside; conversation data is unaffected and builtin appearance stays available. This is acceptable because there are no active users.
- Asset pins and the previous/last-healthy bundles survive adoption. Older-epoch bytes stay available for local recovery but never count as evidence of the current selection.
- Prune protects the selected, previous-healthy and healthy bundles, session pins, and digests in pending current-generation receipts. Builtin recovery keeps its capacity bypass.
- If the whole data directory, authority file included, is restored together, the restore cannot be detected locally. The procedure must be: restore `ui.sqlite` only, or run `ui authority advance` afterwards. This is documented.

## 9. Verification and acceptance

**Conformance cases** (run against SQLite in the repository and from the packed archive):
- **Transactions:** a fault injected at every write leaves no partial selection, receipt or feed row; a transaction that crosses an event-loop turn is rolled back; capacity refusals are atomic.
- **Replay:** the same operation ID and body returns the original receipt across restart; a different body conflicts; a stale CAS refuses.
- **Feed:** gap-free positions; `refresh` advances the feed but not the sequence; a cursor below the floor or from another epoch gets `reset`.
- **Paint:** hidden windows stay pending; a `rendered` ACK requires a matching paint; late or foreign ACKs refuse; placement outcomes are independent of paint.
- **Prune:** protected references hold through supersession, restart and compaction.
- **Builtin recovery:** reserved recovery works at full capacity and with 64 windows.
- **H5 restore sequence:**
  1. Paint (E, s1).
  2. Back up `ui.sqlite`.
  3. Apply and paint (E, s2).
  4. Stop the host by its recorded PID.
  5. Restore the backup and start again.
  6. Expect: the epoch advances to E+1; a reset feed row; `loader.feed` accepts the reset and refuses an old-epoch manifest even with a larger sequence; old cursor, ACK, action, request ID and recovery ID all refuse; old reservations are not redispatched.
  7. In the React test, the draft and editor storage are unchanged and no reload happens.
- **Authority faults:** missing authority, lower authority and profile mismatch all fail closed.
- **Suite self-test:** a deliberately broken adapter (for example, one that drops feed rows) must fail the suite, proving the suite actually checks something.

**Commands:**
- `npm run lint`
- `npm run build && node --test tests/shell-server/*.test.mjs tests/host/ui-store.test.mjs tests/host/ui-display*.test.mjs tests/host/ui-endpoint.test.mjs tests/host/ui-control.test.mjs tests/host/ui-authority.test.mjs tests/application/ui-request.test.mjs` (the `ui-authority` and `shell-server` tests are new)
- `node scripts/verify-library-packages.mjs`
- Full gate: `node scripts/check-toolchain.mjs && npm ci && npm run setup:browser && npm run verify`
- `npm run build && npm run a2ui:screenshots` on Linux arm64 under CI's pinned Playwright Chromium, because the A2UI action request changes.
- The AG-UI fork is untouched, so `node scripts/verify-agui-fork.mjs` is skipped, and the report will say so.
- **Live:** a new `scripts/qualify-shell-server.mjs --out "$(mktemp -d)"`. It:
  - starts a `browser-dev` (recorded, no provider) host as a child and records its PID, stopping only that PID;
  - drives the CLI plus two Playwright contexts through apply, hidden/paint/ACK, refresh, restore-builtin, prune, and backup/restore → E+1;
  - emits a redacted summary of hashes, sequences and outcomes, with no paths or hosts.

  It runs locally, then via `the configured private execution channel` in a temporary checkout after the full gate.

**Acceptance:**
- The host constructs exactly one coordinator, and no revision counter exists outside it.
- All gates pass.
- The packed four-archive consumer runs conformance.

**Stays open, labeled honestly:** Mac loader/native activation, Darwin process gates, iOS, a non-secure overlay loader run, and Crew Postgres conformance (C2a).

## 10. Tradeoffs, rejected alternative, uncertainties

**Tradeoffs:**
- `UiStore` becomes async, which ripples into the endpoint and the tests.
- The SQLite admission lock serializes all UI database reads.

In return, Postgres and SQLite share one coordinator, and the "no transaction across I/O" rule is enforced by a check rather than by convention.

**Rejected alternative:** a generator-effect (sans-IO) coordinator driven synchronously for SQLite and asynchronously for Postgres. It would keep the synchronous API with no lock, but its typing is clumsy, it is harder to review, and the event-loop-turn check gives the same guarantee with ordinary async code.

Also rejected:
- defining ports only and leaving `UiStore` in the host, because Crew would have to reimplement the semantics;
- storing the epoch in `ui.sqlite` or `host.sqlite`, because both get restored.

**Uncertainties that would change the recommendation:**
1. **Async signing in Crew.** If C2a needs async (KMS) signing, the synchronous signer is wrong and the design must become "reserve sequence, sign outside the transaction, commit". Confirm with the C2a owner before freezing the signatures.
2. **Image-verifier seam.** Experience validation depends on `verifyImageUpload` in `packages/host/src/image-input.ts` (pngjs/jpeg-js) and on postcss. If that cannot move into shell-server with clean licensing, the fallback is an injected codec. That would leave Crew without the shared validator and block C2a.
3. **Profile rotation in `ui authority recover`.** Native windows bind by `hostId/profileId` (`window-runtime.ts:47`, which refuses `host-change-with-live-children`). If profile rotation orphans native bindings or drafts, recovery should jump the epoch past the high-water instead of rotating the profile.
4. **Local client and the durable feed.** The local React client still long-polls `state`. It receives the durable snapshot, signed context and cursor, but does not consume `watch` directly; `watch` is exercised by the CLI, conformance and the live script. If reviewers require React to consume `watch`, add a step and about 1–2 days.
5. **Unverified executable hash.** The local `shellArtifactHash` is the installed browser artifact's `artifactId`. It is a fixed-payload identity, not loader-verified executable bytes; executable verification remains C6/O4 work.
