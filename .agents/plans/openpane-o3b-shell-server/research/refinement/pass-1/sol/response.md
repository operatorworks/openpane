The selected architecture remains viable. I found three blocking contract gaps and one sequencing improvement; none requires another coordinator or a different architecture.

All plan locations below are relative to `.agents/plans/openpane-o3b-shell-server/`.

**Requirement coverage map**

| Explicit requirement | Plan location | Acceptance criterion / coverage |
|---|---|---|
| O3b based on O3a; numbered, executable plan with named files/types/work order | `00-overview.md`; `01`–`06` | Baseline recorded; proposed symbols identified; S1–S6 have prerequisites and gates. |
| No active users, no backward compatibility, no feature flags | `00` application context; `03` migration | Confirmed assumptions recorded; single migration without dual coordinators. |
| Extract existing `UiStore` semantics; one SQLite coordinator and shared display transaction domain | `02`; `03` adapter/schema; `04` host composition | Existing host tests exercise the extracted service; old mutable selection owner removed. |
| Async storage/transaction port suitable for future Postgres | `01` transaction contract | Async fault adapter plus SQLite prove awaiting, rollback, isolation and transaction lifetime. |
| Inject authorization, source, build, signing and external authority | `01` package surface/admission; `03` authority; `04` composition | Public type fixtures and dependency boundaries; authority remains host policy. |
| `context`, `select`, `status`, `refresh`, `restoreBuiltin`, `acknowledge`, `watch`, `prune` | `01` API table; `02`; `05` matrix | Signed context, CAS/replay, reserved recovery, truthful ACKs, durable observation and protected prune references. |
| Atomic selection/result/cohort/outbox; restart and lost-reply replay | `01`; `03` conformance; `05` atomicity | Fault injection and fresh-connection inspection prove all-or-none persistence. Compaction needs correction below. |
| Signed recovery ordering and H5 public-export/build review | `00` gates; `01`; `03`; `05` | External E+1 reset rejects stale manifest/cursor/action/ACK without draft loss. Recovery admission needs correction below. |
| Frozen cohorts; actual paint independent of placement | `02` receipt modules; `05` paint/placement | Hidden/departed/new incarnations and late placement cannot fabricate health. |
| Refresh versus apply/rollback/builtin semantics | `02` selection semantics | Refresh retains signed selection; other selections advance sequence; recovery counters remain distinct. |
| Prune retention, staging cleanup, capacity and builtin recovery reserve | `01` repositories; `02`; `05` retention | Selected/healthy/cached/pending references survive; full normal capacity cannot consume recovery reserve. |
| A2UI publications, tombstones, paging and action replay | `02` display semantics; `05` display | Same transaction domain, independent surface revisions, exact scope, preserved reservations and no duplicate send. |
| Shared argv/request codec and existing authoring workflows | `02` argv; `04` migration | Context/schemas/apply/refresh/restore/status/wait/prune/display remain available with exact ConversationScope. |
| Trusted shell/extensions, bounded experiences, A2UI-only conversation surfaces | `00` scope; `02` display; `04` validation | Existing validators and coexistence tests remain effective. |
| Client signed identity migration; IME, drafts, attachments and native relay | `04` delivery; `05` browser integration | Higher epoch retires pending delivery state while preserving saved work. Resource verification needs correction below. |
| Real fixed executable identity; release key separate from online selection key | `01`; `04` signed delivery | Real closure/signature gate; no dummy identity. Build/serving connection needs clarification below. |
| Four packed public packages; core never imports shell; browser never imports Node | `01`; `04` distribution; `05` closure | Offline external consumer imports every entry and runs public conformance. |
| Exact local/Spark integration and local-first verification commands | `05` | Commands and proposed harnesses named; actual transport, application, paint and restore exercised without provider calls. |
| macOS/iOS and missing native-loader qualification honestly open | `00`; `05` hardware gates; `06` | Linux success cannot close hardware, native publication or downstream gates. |
| Overlay trust boundary; no pairing, attestation or device management; protected provider credentials | `00`; `03`; `04` | Explicit exclusions and host-owned authorization/configuration. |
| Errors, uncertainty and bounded observability | `01` errors; `05` evidence | Exhaustive refusal mapping, stable-identity reconciliation and content-free diagnostic fields. |
| Process safety, temporary scratch, privacy, no privileged installs | `05`; `06` safety | Recorded-PID cleanup only; no broad process termination or credential-bearing evidence. |
| Planning-only scope; configured-author commit, no push/PR/branch changes; private completion summary ending `PLAN-DONE` | `06` planning delivery, plus lead’s request | Lead-owned delivery checks. No delivery commands were executed here. |
| Three-seat skill process, agy substitution, bounded retries and Blocked-on-failure | `00` review coverage | Lead-owned evidence; other seats’ reports and research decisions were intentionally not inspected. |

**Findings**

1. **Blocking — define admission for initialization and recovery reconciliation.**

   **Plan location:** `01-contracts-and-transactions.md:49`; `03-sqlite-and-recovery.md:28`–`34`.

   **Evidence:** `packages/shell/src/contracts.ts` requires `AuthorityEpochPort.observeOwnership` to verify the active phase/current instance. The plan leaves authority marked initializing/adopting/recovering until SQL conversion or reset commits, while ordinary service transactions require active-owner admission. No internal reconciliation admission is defined. The stated startup rule “authority == DB epoch resumes normally” also omits a recovering marker left after reset commit but before activation.

   **Implementing-agent failure mode:** Startup cannot admit its reset transaction, or the implementer weakens ordinary ownership checks to make recovery proceed. A crash after reset commit can also produce another reset or leave startup permanently blocked.

   **Proposed correction:** Specify a host-only reconciliation entry under exclusive ownership, restricted to the persisted marker’s identity, target epoch and restore operation. Ordinary authoring remains closed. Reconciliation must recognize an already committed reset, finish durable activation, then expose normal admission.

   **Acceptance:** Crash/restart tests cover initial adoption and every restore transition, especially reset-commit-before-active-marker. Each resumes without duplicate reset/outbox rows, extra epoch advancement or premature authoring.

2. **Blocking — preserve the request-compaction replay fence explicitly.**

   **Plan location:** `01-contracts-and-transactions.md:40,53`; `02-service-and-display.md:21,27`; `03-sqlite-and-recovery.md:13`.

   **Evidence:** The proposed operation key contains recoveryEpoch and operationId, but no specified request-compaction validation. `packages/core/src/recovery.ts:15` likewise supplies no request epoch. Existing `apps/host/src/ui-store.ts:451` advances the independent request epoch when deleting replay records; prune validates that epoch before replay lookup at line 480. `tests/host/ui-store.test.mjs:334` verifies expired status after compaction.

   **Implementing-agent failure mode:** Compaction removes an operation’s replay row while recoveryEpoch remains unchanged. An old request, particularly prune without selection CAS, can then be accepted as new work. The plan preserves the counter in prose without specifying its admission interface.

   **Proposed correction:** Retain the existing epoch-prefixed operation-ID fence, or explicitly include an independent request epoch in request envelopes. Define typed `compact` behavior, validation order and the reserved builtin-recovery exception. RecoveryEpoch must not substitute for request compaction.

   **Acceptance:** After compaction and restart, replay old select/prune/display requests and status queries. They must refuse as expired/stale without mutations; reserved recovery replay and current-epoch operations must retain their documented behavior.

3. **Blocking — complete the browser’s verified-experience resource path.**

   **Plan location:** `04-local-consumer-and-packaging.md:13,19,21`; `05-verification.md:48`–`50`.

   **Evidence:** `packages/shell/src/loader.ts:63` requires a complete canonical bundle and an injected trusted parser validating CSS and images. Current snapshots carry only manifest/digest. `apps/desktop/src/application/experience-resources.ts` loads PNG and CSS URLs directly, and `apps/host/src/ui-endpoint.ts:28` serves rewritten CSS rather than the original signed stylesheet bytes. The existing full parser in `apps/host/src/experience-bundle.ts` imports Node facilities; moving it into Node-only shell-server does not supply the browser parser.

   **Implementing-agent failure mode:** Signed metadata is verified while the actual stylesheet/images bypass verification, or browser code imports server validation and breaks package boundaries. Hashing the rewritten CSS against the original descriptor would also reject valid delivery.

   **Proposed correction:** Name the bounded canonical-bundle read interface, browser parser ownership and concrete migration of `experience-resources.ts`/`ExperienceStager`. Verify original bundle bytes first; derive applied resources from those verified bytes, including deterministic CSS rewriting and resource cleanup. Freeze that interface before client migration.

   **Acceptance:** Through the real host/browser harness, independently tamper with stylesheet and PNG responses. Neither may become active or receive a painted ACK; the prior usable experience and drafts remain intact. Browser output must contain no shell-server/Node imports.

4. **Improvement — move the reference closure probe into S1 and bind its output to the served payload.**

   **Plan location:** `04-local-consumer-and-packaging.md:23`–`25`; `06-execution-handoff.md:9,12`; `05` command list.

   **Evidence gap:** S1 requires the real reference closure probe, but its proposed build script appears in the later local-consumer work. No exact probe command or build/serving hookup is specified. Existing `apps/desktop/vite.config.mjs` produces multiple HTML entries, and root `package.json` still invokes that browser build.

   **Implementing-agent failure mode:** The implementer postpones the prerequisite or signs a closed probe artifact while the running reference app serves a different Vite payload.

   **Proposed correction:** Assign the build script and exact closure command to S1. Name how its verified descriptor/resources enter the actual host artifact path. Keep fixed loading and deferred native activation as planned.

   **Acceptance:** Integration evidence establishes that the reference payload actually loaded belongs to the descriptor named by signed context; an independently built unused probe cannot satisfy this gate.

All seven selected file hashes matched the supplied snapshot. HEAD and tracked/index state remained unchanged. Runtime tests were not run because dependencies and generated build outputs are absent. No repository files were edited.
