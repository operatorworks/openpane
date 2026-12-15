Recommend extracting the existing UI coordinator into **`@openpane/shell-server`**, then making the local host its first consumer. Selection, replay, receipts, delivery cohorts, A2UI storage and the durable feed must share one storage transaction. Recovery authority stays outside that database.

I investigated checkout `9499c292596a607a404285ad00885f8aeda74b3f` and the six specified source-plan files through `git show`. Repository files remain unchanged. No implementation, tests, external publication or provisioning occurred.

In this plan, **existing** identifies current source/types; **proposed** identifies new files, exports or interfaces.

1. **Freeze the package boundary and ownership before moving behavior.**

   The extraction starts from these existing insertion points:

   | Existing source | Evidence and intended extraction |
   |---|---|
   | `apps/host/src/ui-store.ts`: constructor, `transaction`, `select`, `execute` | One database currently owns selection, replay, capacity, frozen cohorts, supersession, paint, ACKs and builtin recovery. |
   | `apps/host/src/ui-display-store.ts`: `Options`, `execute` | Publication semantics already use the caller’s transaction. Replace concrete database access with ports. |
   | `apps/host/src/ui-display-db.ts`: `DisplayDatabase` | Owns publication history, receipts, surface heads and tombstones. Move SQL into the SQLite adapter. |
   | `apps/host/src/ui-display-pages.ts`: `DisplayPages.read` | Contains direct SQL despite being a paging service. Extract its queries into storage operations. |
   | `apps/host/src/ui-display-actions.ts`: `act`, `dispatch`, `bind` | Already separates durable reservation from asynchronous conversation submission. Preserve that boundary. |
   | `packages/shell/src/contracts.ts` | Already owns signed context/feed, transport and `AuthorityEpochPort`; do not redeclare them. |
   | `packages/core/src/recovery.ts` | Already owns profile, epoch, revision, operation, ACK and action identities. Reuse them. |

   State ownership will be:

   | State | Owner |
   |---|---|
   | Active ownership and monotonic `recoveryEpoch` | Injected external authority; never restored with UI SQL |
   | Signed desired revision, sequence, delivery generation, receipts, cohorts, pins and outbox | Sole shell-server coordinator through transactional storage |
   | Surface revisions, publication history, tombstones and action reservations | Extracted display service in that same transaction domain |
   | Drafts, attachments, selection and conversation command journal | Existing React store/window storage |
   | Native editor reservations and binding revisions | Existing native/window coordinator |
   | Host/Origin admission, provider execution and protected credentials | Host adapters |

   Keep request-compaction `epoch`, builtin `recoveryGeneration`, `recoveryEpoch`, selection sequence, delivery generation and surface revision distinct.

2. **Introduce explicit asynchronous ports with a bounded transaction contract.**

   Create these **proposed files**:

   | Proposed file | Responsibility |
   |---|---|
   | `packages/shell-server/src/ports.ts` | Storage, authorization, ownership admission, source, build and signing interfaces |
   | `packages/shell-server/src/service.ts` | Sole selection/delivery coordinator |
   | `packages/shell-server/src/display.ts` | Publication/CAS/tombstone semantics |
   | `packages/shell-server/src/display-pages.ts` | Snapshot/high-water paging |
   | `packages/shell-server/src/display-actions.ts` | Reservation and uncertain-submit reconciliation |
   | `packages/shell-server/src/codec.ts` | Shared request and argv semantics |
   | `packages/shell-server/src/experience.ts` | Existing bundle validation and CSS/resource semantics |
   | `packages/shell-server/src/sqlite.ts` | SQLite reference storage implementation |
   | `packages/shell-server/src/conformance.ts` | Public adapter conformance suite |
   | `packages/shell-server/src/index.ts` | Public exports |
   | `packages/shell-server/package.json`, `tsconfig.json`, `README.md`, `LICENSE` | Node-only package definition and contract documentation |

   The **proposed public interfaces** are:

   ```ts
   interface UiStoragePort {
     read<T>(run: (tx: UiReadTransaction) => Promise<T>): Promise<T>;
     write<T>(run: (tx: UiWriteTransaction) => Promise<T>): Promise<T>;
   }

   interface OwnershipAdmissionPort extends AuthorityEpochPort {
     withOwnership<T>(
       profile: UiProfileIdentity,
       run: (ownership: { readonly recoveryEpoch: number }) => Promise<T>,
     ): Promise<T>;
   }
   ```

   `UiReadTransaction` and `UiWriteTransaction` are **proposed** typed repositories for profile state, immutable content, operation records, delivery participants, pins, outbox, display publications and action reservations. They expose no SQL, `DatabaseSync`, connection handles or host service types.

   `withOwnership` must exclude ownership transfer/recovery until its callback finishes. Calling existing `observeOwnership` twice would leave a race; it is insufficient as the admission lock.

   The other **proposed ports** are:

   - `AuthorizationPort`: distinguishes trusted authoring, client observation/recovery and exact-scope display/action admission.
   - `ExperienceSourcePort`: bounded source reads; local files and future staged directories implement it.
   - `BuildPort`: prepares validated immutable content outside database transactions. `refresh` remains redelivery, not an executable rebuild.
   - `SelectionSigningPort`: synchronous, local signing of canonical revision bytes. Release private keys stay outside the running service.
   - `ConversationAdmissionPort`: stable request identity, receipt lookup and submit with a final admission check.

   **SQLite/async decision:** the reference adapter serializes every use of its connection, opens `BEGIN IMMEDIATE`, awaits the transaction callback and commits before releasing the connection. Awaited operations inside that callback are storage operations only. Builds, source reads, network calls and conversation submission occur outside it. A transaction object becomes unusable after completion.

   Future Postgres can implement the same contract using one checked-out connection and a profile-row lock. No Postgres implementation belongs in O3b.

   Acceptance: delayed Promise-based adapter tests prove callers await every storage operation and cannot interleave a read or write on the SQLite connection during a transaction.

3. **Move selection semantics once and add the durable outbox.**

   The **proposed `ShellService`** exposes:

   - `context(profile)`
   - `select(request)`
   - `status(identity)`
   - `refresh(request)`
   - `restoreBuiltin(request)`
   - `acknowledge(ack)`
   - `watch(observation, signal)`
   - `prune(request)`

   Requests reuse existing `UiOperationIdentity`. Selection CAS uses existing `UiRevisionReference`, including epoch and sequence—not sequence alone. A **proposed `ShellOperationStatus`** combines the existing operation receipt with delivery status and frozen participants. “Committed” describes durable selection; it never implies paint.

   Data flow for apply:

   1. Validate argv/request structure and authorize the source operation.
   2. Read/build/validate immutable content outside the transaction.
   3. Acquire ownership admission.
   4. Open the storage write transaction and verify the admitted epoch against stored state.
   5. Check operation identity/body digest. Exact replay returns the original admission result; changed input conflicts.
   6. Check CAS, capacities and protected references.
   7. Freeze the current cohort; supersede pending older deliveries.
   8. Allocate sequence/delivery generation, sign using existing `revisionSigningBytes`, and write content references, selection, receipt, participants and outbox atomically.
   9. Commit, then issue an in-memory wakeup.

   Existing `UiStore.notify()` and `change` are wakeups only; they cannot remain delivery authority. Add durable outbox rows keyed by profile, recovery epoch and feed position.

   Preserve these invariants:

   - Apply—including identical content—and content rollback advance sequence.
   - Refresh retains the exact signed revision and advances delivery generation and feed position.
   - Operation identity includes recovery epoch; compaction does not erase that boundary.
   - Signing or any SQL failure leaves selection, receipt, cohort and outbox unchanged.
   - Memory/cache publication happens after commit. Rollback cannot leave speculative session or selection state visible.
   - Unknown commit results reconcile using the original identity. They never cause a new request ID.

   `watch` obtains its snapshot and high-water position in one read transaction. It installs a wakeup subscription and rechecks durable state before waiting, closing the snapshot-to-subscription race. Reconnect may skip obsolete visuals and reset to current desired state. Retention gaps, invalid cursors and higher epochs produce an authoritative reset. Slow consumers get a bounded reset/unavailable outcome.

4. **Implement external local authority and a deliberate restore protocol.**

   Add **proposed `apps/host/src/ui-authority.ts`**. It implements `OwnershipAdmissionPort` using a separately configured, privately retained authority directory.

   Existing `apps/host/src/ownership.ts` supplies a useful SQLite exclusive-lock pattern, but its `owner.sqlite` contains no durable recovery authority. Do not silently reinterpret it.

   The proposed authority record contains installation/profile identity, recovery epoch, phase and current process-instance identity. It contains no device credentials, enrollment state or validity deadline. A lifetime lock excludes another owner; a service admission queue excludes maintenance transitions.

   Define these **proposed operator commands** in existing `apps/host/src/host-main.ts`:

   - `ui-authority init`: fresh installation only.
   - `ui-authority adopt`: explicit offline adoption of the current UI schema/profile.
   - `ui-authority restore`: fenced restoration using a stable recovery operation ID and snapshot digest.

   Bootstrap is restartable:

   - Persist an `initializing` authority record first.
   - Initialize the UI database with the same identity and epoch.
   - Mark authority active after the database commit.
   - Interrupted initialization resumes that exact record. It never generates another identity.

   Restore is ordered:

   - Acquire authority and host-directory ownership; refuse while another host owns them.
   - Validate the snapshot before changing authority.
   - Persist `recovering` and epoch `E+1` outside UI SQL.
   - Install the snapshot through a temporary database and atomic replacement.
   - In one UI transaction, adopt `E+1`, retire old cohorts/cursors, clear paint confirmations, validate retained content, sign the reset revision and append its outbox event.
   - Mark authority active only after reconciliation completes.

   Repeating the same recovery operation resumes it; it does not repeatedly increment the epoch. Crash tests cover each boundary.

   Missing authority on an existing profile refuses authoring. Authority behind stored state also refuses. Lost authority requires deliberate operator recovery from a proven retained epoch, or a new installation identity; it never initializes to zero.

   Ordinary restart preserves epoch and replay history. **This design requires restores to use the fenced maintenance path.** Arbitrary replacement of UI database files cannot be reliably detected by `observeOwnership` alone.

5. **Preserve display semantics and reserve recovery capacity.**

   Extract existing `UiDisplayStore`, `DisplayPages` and `DisplayActions` behavior into the proposed package modules. Keep their SQL in `sqlite.ts`.

   Preserve:

   - Exact `ConversationScope`.
   - Independent surface revisions and display sequence.
   - `ACTIVITY_SNAPSHOT`, `activityType: a2ui-surface`, `replace: true`.
   - Snapshot high-water consistency, tombstones and lifetime surface limits.
   - Per-control action uniqueness, body digests, rate limits and reservation-before-submit.
   - Current window/scope/publication checks immediately before conversation admission.

   Add recovery identity to display request/cursor envelopes and action admission, updating existing core display codecs. Do not rename existing `DisplayCursor.epoch`; it remains the request-compaction fence. An old recovery epoch must fail even when surface revision and compaction counters match.

   Action dispatch remains two-stage: reserve and commit, submit outside SQL using the reserved identity, then bind the resulting receipt in another transaction. Recovery may reconcile an existing trusted submission; it must not dispatch an old-epoch action as a new effect. The future Crew UUID mapping belongs behind `ConversationAdmissionPort`.

   Prune computes a protected dependency graph covering selected, last healthy, previous healthy, pending delivery, acknowledged cached and staged-in-use references. Extend protection to shell artifacts and their assets.

   Preserve existing reserved builtin recovery behavior from `UiStore.select`. Reserve bounded storage for its receipt and reset/outbox event as well as participant updates. Normal receipt, content or outbox capacity must not consume that reserve. Recovery success still requires working storage; physical disk exhaustion is not promised away.

6. **Carry signed identity through actual paint and independent placement.**

   Existing `packages/react/src/application/ExperienceScope.tsx` stages resources, defers composition, validates the candidate and waits for visible frames. Existing `UiConnection.confirmPaint` sends paint before rendered ACK. Preserve this path.

   Add a **proposed shell-owned `ShellDeliverySnapshot`** containing signed `ShellContext` plus neutral presentation data. Keep signed context out of core to avoid a core→shell dependency. Any retained `UiSelection` view is derived from that context and cannot be separately persisted or incremented.

   Update existing:

   - `packages/react/src/application/ui-connection.ts`
   - `packages/react/src/application/native-ui-relay.ts`
   - `packages/react/src/application/ui-recovery.ts`
   - `packages/react/src/application/window-runtime.ts`
   - `packages/react/src/application/ExperienceScope.tsx`

   Full delivery comparisons use installation/profile, recovery epoch, sequence, both hashes, delivery generation and document incarnation. Use existing trusted-loader verification before accepting signed contexts and experiences.

   Preserve separate paint and ACK admission by adding **proposed `UiPaintReport`** and typed `ShellRequestMap.paint`. A painted ACK requires that document’s matching visible paint report. Placement additionally requires the existing transition/binding/target evidence; paint cannot manufacture placement success.

   Higher-epoch reset cancels obsolete candidates and confirmation attempts, retires old cohorts and refreshes surfaces. It preserves drafts, attachments, selection, editor ownership and pending conversation commands. Last-healthy bytes from an older epoch remain local fallback only.

   Acceptance includes hidden/pending, departed, failed, unsupported, superseded and zero-client outcomes. A newly connected window adopts current state without joining an earlier frozen receipt.

7. **Replace the host coordinator and CLI semantics together.**

   In existing `apps/host/src/server.ts`, replace construction near `new UiStore(...)` with one SQLite adapter, one authority adapter and one `ShellService`. Update shutdown to drain admitted work before closing storage and releasing authority.

   Change existing `api.ts` and `ui-endpoint.ts` to consume that service. After migrating tests and callers, remove the old `ui-store.ts` coordinator and moved display implementations. Do not leave a mirrored revision store or fallback coordinator.

   Keep host endpoint policy local:

   - Existing loopback Host/Origin/content-type rules remain host-owned.
   - Browser routes do not gain general authoring authority.
   - Local socket and runtime authorization stay injected.
   - Provider credentials and owner tokens remain outside browser data and receipts.

   Move argument validation and request construction from existing `ui-cli.ts`, `ui-display-cli.ts`, `ui-protocol.ts` and `ui-display-protocol.ts` into proposed `codec.ts`. Host wrappers retain socket resolution, bounded stdin and output formatting.

   Add a **proposed `--ui-context-json` flag** carrying the signed context for authoring and operation reconciliation. Preserve the original epoch when retrying status/wait; never silently stamp an old operation with newly fetched authority. Retain distinct request-compaction IDs and builtin recovery IDs.

   Update the existing per-turn hint in `server.ts` and `docs/customization/agent-experiences.md`. Continue requiring the exact CLI prefix, ConversationScope and context/both-schema reads.

   Move bundle validation from existing `experience-bundle.ts` into the package. Its private `@openpane/host/images` dependency must not leak into the public archive: move the necessary reusable PNG validation primitive into the package and have the host reuse it. Preserve bounded decompression and existing CSS/PNG rejection behavior.

8. **Add restartable schema adoption and four-package closure.**

   No compatibility wire, aliases or feature flags are needed. Nevertheless, conversion must be deliberate.

   Proposed offline adoption preserves existing profile identity, request-compaction epoch, builtin recovery generation, valid bundles, current surfaces, tombstones and action reservations. It establishes the external authority and a newly signed baseline. Legacy records lacking recovery identity are retired from new-effect admission; they are not assigned invented replay authority. Conversation databases and client draft stores remain untouched.

   Use an explicit schema version and transactional conversion. Interrupted adoption resumes its external initialization record. Unsupported schemas fail visibly rather than being silently reset.

   Update existing root `package.json`, `package-lock.json`, host manifests and adapter-test manifest. Build order must satisfy core → shell → shell-server → host; React may consume core/shell and never server code.

   Add **proposed `scripts/build-shell-server-package.mjs`** and **proposed `scripts/lib/shell-server-package-inventory.mjs`**. Export package root, `/sqlite`, `/experience` and `/conformance` deliberately. The root port declarations must not expose `DatabaseSync`.

   Extend existing `scripts/verify-library-packages.mjs` to four archives. Its current “neutral imports” handling must explicitly exclude Node server entries from browser/ES-only compilation and compile them separately under Node types.

   Inspect emitted archives, runtime imports, dependency closure, licenses and source maps. No private workspace dependencies, provider runtimes, credentials, repository aliases or absolute personal paths may enter them. Packing for verification is temporary; O4 publication remains separate.

9. **Prove behavior through packed public exports.**

   Add these **proposed tests**:

   - `tests/host/shell-server.test.mjs`
   - `tests/host/shell-server-sqlite.test.mjs`
   - `tests/host/shell-server-recovery.test.mjs`
   - `tests/application/shell-server-recovery.browser.test.mjs`

   Proposed `/conformance` exports `runShellServerConformance` and `ShellServerConformanceHarness`. The harness supplies storage construction, restart, fault injection, snapshot/restore and authority advancement. It uses public package exports; host compatibility tests exercise the actual local consumer.

   Required acceptance cases:

   | Proof | Required result |
   |---|---|
   | Transaction faults | Failure at content, selection, receipt, participant or outbox write leaves no partial commit or speculative memory state |
   | Concurrency/replay | One CAS winner; conflicting body refuses; lost response and restart return the original operation |
   | Async boundary | Delayed storage awaits preserve isolation; no nested or escaped transaction use |
   | Feed/restart | Lost wakeup cannot lose delivery; refresh advances feed without sequence change; gaps reset |
   | Paint/placement | Real visible resource-ready paint is distinct from placement; wrong incarnation/hash/generation cannot confirm |
   | Recovery/H5 | Restore older DB, advance external E→E+1, reject old manifests/cursors/actions/ACKs, preserve drafts and pending command identity |
   | Display | Restyle/restart retains surfaces, tombstones and reserved actions; uncertain submit does not duplicate |
   | Capacity/prune | Protected bytes survive supersession/restart; normal exhaustion still permits reserved builtin recovery |
   | Local integration | CLI, HTTP and action paths use the same extracted coordinator |

   Extend existing `packages/adapter-tests/tests/library-contracts.test.mjs` and `tests/desktop/shell/signed-format.test.mjs` for the public type/build and identity additions. H5 closes only after both packed-export and restored-database proofs pass.

10. **Run verification on the exact candidate; retain hardware gates honestly.**

    These commands are future implementation verification, not commands run during this proposal.

    Fast loop after building changed packages:

    ```sh
    npm run lint
    node --test tests/host/shell-server*.test.mjs tests/host/ui-store.test.mjs tests/host/ui-display*.test.mjs tests/host/ui-endpoint.test.mjs tests/host/ui-control.test.mjs
    node --test packages/adapter-tests/tests/library-contracts.test.mjs tests/desktop/shell/signed-format.test.mjs
    node --test tests/application/shell-server-recovery.browser.test.mjs tests/application/experience-*.browser.test.mjs tests/application/native-ui-display.test.mjs tests/application/native-ui-recovery.test.mjs
    node scripts/verify-library-packages.mjs
    ```

    Migrate existing tests to public exports before removing their old implementation files.

    Run heavy verification on Spark, from an isolated checkout of the exact candidate:

    ```sh
    git rev-parse HEAD
    node scripts/check-toolchain.mjs
    npm ci
    npm run verify
    ```

    The required pre-push bootstrap/gate remains:

    ```sh
    node scripts/check-toolchain.mjs && npm ci && npm run setup:browser && npm run verify
    ```

    Existing `setup:browser` uses `--with-deps`. Under the no-privileged-install constraint, use preprovisioned browser dependencies; stop if it requires OS provisioning. User-space browser download is:

    ```sh
    npx --no-install playwright install chromium
    ```

    For affected A2UI rendering, run in the already provisioned Linux arm64 Playwright environment pinned by `tests/a2ui/README.md`:

    ```sh
    npm run build
    npm run a2ui:screenshots
    ```

    If the AG-UI fork changes:

    ```sh
    node scripts/verify-agui-fork.mjs
    ```

    Add **proposed `tests/proof/shell-server-live.mjs`**, with these exact proposed invocations:

    ```sh
    node tests/proof/shell-server-live.mjs --mode local
    node tests/proof/shell-server-live.mjs --mode overlay
    ```

    Local mode exercises the actual host consumer. Overlay mode uses packed exports and SQLite in a disposable, overlay-bound reference harness with configured canonical Host/Origin policy. Private connection settings come from process configuration and are not printed. It must run in a real non-secure browser context with WebCrypto and Service Worker unavailable, using two independent browser contexts plus a third document actor. Prove apply, refresh, hidden/pending, reconnect, lost response, restart, restore and actual paint. Native placement remains protocol evidence here.

    The harness records child PIDs and stops only its own processes. It makes no provider call. Evidence contains source/archive hashes, ordered identities, receipt outcomes and timings—not addresses, machine identities, credentials or transcripts.

    Real Mac signed-loader/custom-protocol activation remains an open O3a/H4 gate. Existing Cargo/build commands cannot prove the missing activation harness. O3b must not claim native qualification or authorize O4 publication. Crew integration and paid joined live turns remain later work.

The tradeoff is a larger extraction now: the asynchronous ports, authority admission and client identity changes must land together to preserve one coordinator. It buys a meaningful Postgres seam and reusable conformance instead of downstream reimplementation.

A credible rejected alternative is wrapping `UiStore.execute` behind an injected database object. That is cheaper initially, but leaves direct SQL in paging/actions, synchronous transaction assumptions, volatile feed authority and host-private types in the reusable boundary.

Two uncertainties can change the recommendation. If recovery must detect arbitrary out-of-band database replacement, the external authority needs a stronger independently retained commit/checkpoint protocol. If signing must use a remote asynchronous signer, replace synchronous in-transaction signing with prepare/sign/revalidate-CAS; do not await that network service while holding SQLite’s write transaction.
