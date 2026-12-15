I found 4 blocking issues and 6 improvements. All the files the plan names exist, and the symbols it relies on are real: `revisionSigningBytes`, `validateClosedExecutable`, `loader.feed`, `AuthorityEpochPort`, the `ownDirectory` owner lock, `DisplayCursor.epoch`, and the `tests/host/*.test.mjs` glob that picks up the new tests. The selected architecture can meet every hard constraint, so the corrections below are local fixes, not a redesign. I edited nothing in the repository.

## Coverage map

| Requirement | Plan location | Acceptance criterion in plan | Status |
|---|---|---|---|
| Create `packages/shell-server/` with `.`, `/sqlite`, `/conformance` entries | 01 Package surface; 04 Build | Four archives install offline; every entry imports (05 Closure) | Covered; verifier design wrong (I4) |
| `ShellStore` transactions (CAS + receipt + outbox in one commit) | 01 Transaction contract | Async fake adapter; fault after each write (05 Atomicity) | Covered; dirty-read hole (B1) |
| context/select/status/refresh/restoreBuiltin/acknowledge/watch/prune | 01 API table; 02 | `shell-server-service.test.mjs` | Covered; O3a `ShellTransport` `action`/`cancel` not mapped (I1) |
| `recoveryEpoch` ordering; higher epoch forces reset | 01 operation key; 03 | H5 test through `loader.feed` | Covered; request-ID/compaction fence missing (B3) |
| `AuthorityEpochPort` kept outside the restored UI database | 03 External authority | Startup truth table; crash checkpoints | Partial (B4, I5) |
| Actual paint separate from placement; truthful hidden/departed/etc. | 02 | 05 Paint/placement row | Covered |
| Prune keeps protected references; reserved builtin recovery | 02; 05 Retention | Conformance row | Covered; compaction semantics missing (B3) |
| Fault cases from source 03 | 03 Restore/H5; 05 | Injection points listed | Covered |
| Storage port usable by future Crew Postgres | 01 (async repositories) | Async fake adapter conformance | Covered |
| Extract from `UiStore`; no second coordinator | 02; 04; 06 Definition of done | Old coordinator writes gone | Covered |
| One argv codec; injected auth/build/source/signing ports | 01; 02 | Shared conformance | Covered; operation-ID grammar unspecified (B3) |
| Durable outbox; watch gets snapshot + cursor | 02 | 05 Watch row | Covered for the service; host wire mapping missing (I2) |
| Local host uses the extracted service; experiences and A2UI coexist | 04 | Host regressions + live harness | Covered; local key provisioning missing (B2) |
| Conformance runs from packed public exports | 04; 05 | External consumer | Covered; closure details missing (I3, I4) |
| H5 gate | 00; 03; 05 | Restored database E+1 test; public-export build | Covered; draft-evidence location unclear (I7) |
| Live testing on the Spark | 05 | Two commands + overlay opt-in | Covered |
| macOS/iOS checks marked open | 05 Hardware | Open status with commands | Covered |
| Standing assumptions, no pairing/attestation, process safety | 00; 05; 06 | Explicit text | Covered |

## Blocking findings

**B1: dirty reads on the shared SQLite connection.**
- **Location:** 01 "Transaction and admission contract" (`readSnapshot`); 03 "Adapter and schema" ("coherent reads use the same connection safely").
- **Evidence:** The host uses one `DatabaseSync` connection (`apps/host/src/ui-store.ts:63-90`, `journal_mode=DELETE`). The plan holds `BEGIN IMMEDIATE` across awaits, for example during signing or authority observation.
- **Failure mode:** A read or watch issued while another transaction is suspended runs on the same connection, so it sees that transaction's uncommitted rows. If the transaction then rolls back, a client may already have received a signed context that never committed.
- **Correction:**
  - `readSnapshot` and every watch or status read take the same connection mutex and run inside their own `BEGIN`…`COMMIT`.
  - Freeze the lock order: admission, then connection. Never acquire admission while holding the connection.
  - Add a conformance case: a read during a suspended transaction that later rolls back never sees its writes, and watch emits nothing for it. Run it against both the SQLite adapter and the async fake.

**B2: local signing keys and release are not provisioned, so default apply may stop working.**
- **Location:** 04 "Signed local delivery and saved work"; 06 S4.
- **Evidence:**
  - Every `UiRevisionV1` carries a `shellArtifactHash` and a signature.
  - `createTrustedLoader` throws when the release and selection keys are equal (`packages/shell/src/loader.ts`).
  - No key-provisioning code exists: `scripts/openpane-setup.mjs` and the launch scripts have nothing for it.
  - The plan's own rule ("If no qualified release exists, refuse executable selection and use builtin") doesn't say whether experience apply survives.
  - AGENTS.md requires apply/refresh/prune and builtin restore to keep working.
- **Failure mode:** A fresh `./openpane` run has no selection key or release, so every apply is refused. Or the implementer invents a sentinel, which the plan forbids.
- **Correction:** Add a provisioning section and an S4 acceptance test:
  - `scripts/build-reference-shell.mjs` signs the release descriptor with an owner release key kept in a configured owner-only location outside the data directory. It creates the key on first build if absent, never inside the repo or `dist`.
  - The host creates the selection key on first start under the owner directory, owner-only, and leaves it out of UI snapshot/restore, as with the authority file.
  - State that a missing release refuses only a change of executable. Experience apply and builtin restore still sign against the verified fixed descriptor.
  - Test: built checkout plus a fresh temporary data directory → `ui context` returns a signed context, then apply, refresh and restore all commit.

**B3: the operation-ID format and its interaction with compaction are not specified.**
- **Location:** 01 operation key; 02 "One argv/request codec"; 03 schema (`shell_operations`).
- **Evidence:**
  - Request IDs are `EPOCH:UUID` (`apps/host/src/ui-protocol.ts:19-27`) and restore IDs are `recovery:GEN:UUID` (`ui-store.ts` select).
  - `compact` deletes `ui_receipts` and `ui_operations` and relies on `checkRequestEpoch` to stop old IDs (`ui-store.ts` execute `compact`).
  - The documented CLI uses `--request-id 'EPOCH:UUID'` (`docs/customization/agent-experiences.md:95-181`).
  - The plan's key is `(installationId, profileId, recoveryEpoch, operationId)` and never says whether the epoch prefix survives.
- **Failure mode:** After `maintenance compact` deletes operation rows, a retry of an earlier operation within the same recovery epoch finds no replay row. It then runs as a new apply and creates a duplicate revision.
- **Correction:** Freeze in S1:
  - `operationId` keeps the existing grammars. The service checks it against the profile row's compaction epoch or builtin recovery generation before looking up replay.
  - Compaction deletes only operation and delivery rows from earlier compaction epochs. It keeps the reserved recovery row and sets the outbox retention floor explicitly.
  - Test: compact, then retry the pre-compaction operation → `stale`, never re-executed.

**B4: the authority bootstrap rules miss the case where the database is absent.**
- **Location:** 03 "External authority lifecycle", startup truth table.
- **Evidence:** `UiStore` today creates `ui.sqlite` with `O_CREAT` when it is missing (`ui-store.ts:66-70`). The plan covers authority equal to, greater than, or less than the database epoch, and missing authority. It does not cover authority present with the database missing. It is also unclear whether host start performs "explicit fresh-profile initialization".
- **Failure mode:** The implementer keeps `O_CREAT`, which produces a fresh database at epoch E, sequence 0, under existing authority E. Clients holding E/N contexts make `loader.feed` reject every new context as stale. Or, if the implementer reads "explicit" strictly, first run fails and the existing host tests break.
- **Correction:** Complete the table:
  - No authority and no database: host start initializes, writing an initializing marker, creating the database at E=1, then marking authority active.
  - Authority active but database absent: startup already holds the exclusive owner lock, so it advances to E+1 before creating the database and emits a signed reset plus a fault notice.
  - Database present but authority absent: refuse.
  - Add a fixture test for each case.

## Improvements

**I1: O3a `ShellTransport` routes are not mapped to service methods.**
- **Location:** 01 API table.
- **Evidence:** `ShellRequestMap` has `context`, `status`, `acknowledge` and `action`, and `ShellTransport` has `observe` and `cancel` (`packages/shell/src/contracts.ts:65-85`). The O3a contract tests already pin these handlers (`packages/adapter-tests/tests/library-contracts.test.mjs:41`). The plan's `status` returns `ShellOperationResult`, but the transport expects `UiOperationReceipt`.
- **Failure mode:** Crew gets a service that cannot back the public transport, and `cancel` has no semantics.
- **Correction:**
  - Add a route → service method → projection table.
  - Define `cancel`: it returns the current receipt, never reverses a committed operation, and returns `not_found` or `stale` otherwise.
  - Map `action` onto the display action reservation.
  - Add a type fixture proving a service-backed handler object satisfies `ShellTransport['request']`.

**I2: the host wire mapping for watch, and the volatile `change` token, are missing.**
- **Location:** 02 outbox paragraph; 04 React changes.
- **Evidence:** React long-polls with `after: this.snapshot.state?.change` (`packages/react/src/application/ui-connection.ts:215`). `UiStore.notify()` fires for display, ACK and placement changes, but outbox rows exist only for select/refresh/restore/reset.
- **Failure mode:** If the implementer swaps `change` for the outbox position, display and ACK updates wait for the 2 s poll timeout. If they add outbox rows for display changes, feed-position semantics break.
- **Correction:**
  - The `state` request carries the client's last `ShellContext`, and the reply carries a `ShellFeedEvent` computed with the service's watch semantics.
  - Keep a separate process-scoped wake token (instance nonce plus counter) as a hint for display, ACK and placement only. It is never signed and never used for ordering.
  - Add a regression test for a display publish waking a waiting poll.

**I3: the package closure has gaps.**
- **Location:** 02 Display; 04 Build and distribution.
- **Evidence:**
  - `apps/host/src/ui-display-actions.ts` imports the private `@openpane/contracts/service` (`ServiceRequest`, `parseServiceResponse`, `A2uiActionResult`). The plan mentions only `@openpane/protocol`.
  - `experience-css.ts` needs `postcss` 8.5.33, `postcss-selector-parser` 7.1.8 and `postcss-value-parser` 4.2.0, plus their transitive dependencies. The plan names only `pngjs`.
  - `node:sqlite` needs an `engines.node` floor matching `scripts/check-toolchain.mjs`.
- **Correction:** List these explicitly in S1/S5:
  - Move the A2UI action request/result types into core or shell-server.
  - Declare or bundle the pinned PostCSS closure with its licenses and add it to the verifier's allowlist.
  - Set `engines.node`.

**I4: the four-package verifier needs a Node/browser partition.**
- **Location:** 04 Build; 05 Closure row.
- **Evidence:** In `scripts/verify-library-packages.mjs` (lines 16 and 113-150), every non-React entry goes into a `platform:'neutral'` esbuild bundle and a `types: []` tsc run that includes `@ts-expect-error void process`. `all-entries.mjs` is then bundled into the Chromium reference consumer.
- **Failure mode:** Adding `'shell-server'` to the existing `packages` list breaks the neutral and browser checks, or tempts the implementer to weaken them.
- **Correction:**
  - Keep the browser-safe set (core, shell, react) unchanged.
  - Add a Node set with its own `platform:'node'` import, a Node-typed tsc run and a `/conformance` run.
  - Assert that the browser bundles contain no shell-server entry.
  - Assert that the shell-server root entry never loads `node:sqlite`.

**I5: the source of `installationId` is not defined.**
- **Location:** 01 and 03.
- **Evidence:** The host's `hostId` comes from the conversation database (`apps/host/src/server.ts:304`). `profileId` is a random UUID in the restorable `ui_state` (`ui-store.ts` `initial()`). `WindowContext` and `ConversationScope` both carry `hostId`.
- **Failure mode:** The implementer mints a new UUID, so revisions and window scopes diverge. Worse, "operator recovery establishes a new installation identity" would orphan every conversation scope.
- **Correction:**
  - `installationId` is the existing conversation-database `hostId`.
  - `profileId` is the existing UI profile ID, recorded in the authority file at initialization.
  - Operator recovery may mint a new `profileId` only.

**I6: drop `ui maintenance adopt` and the legacy migration.**
- **Location:** 03 schema and adopt paragraphs.
- **Evidence:** The owner set `has_active_users=false` and `backward_compatibility_required=false`.
- **Correction:**
  - A pre-O3b `ui.sqlite` (no `shell_*` schema) refuses with a "move `ui.sqlite` aside" fault.
  - Delete the adopt marker path and the retired-record import, and their tests.
  - Keep only fresh-schema creation.
  - This removes a crash-resume state machine with no consumer.

**I7: the H5 draft-retention evidence is in the wrong test.**
- **Location:** 03 "Restore/H5 conformance".
- **Problem:** That section asks a host-only Node test to prove "a real client draft/attachment checkpoint", but drafts live in client storage.
- **Correction:** Assign the draft/attachment H5 criterion to:
  - a React `ui-connection` reset unit test (higher epoch invalidates candidate/ACK/cohort state while keeping editor, draft and attachment stores);
  - and `tests/library/shell-server-live-browser.mjs`.

  The host test keeps the server-side checks: rejecting old contexts, cursors, actions and ACKs, and never re-dispatching an action.
