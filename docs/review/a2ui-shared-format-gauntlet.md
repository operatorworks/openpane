# A2UI shared-format delivery and review

WP1–WP5 are implemented on `feat/a2ui-shared-format`. The correctness checkpoint `ca20d50af04f399df04a386dff9f844b4a6da120` passed full local verification with 5,014 passing tests, 20 skipped, and zero failures. The planned correctness scope completed after the Grok continuation. Maintainability is in progress.

## Delivery

- WP1 shipped DTCG sRGB palette exchange and generated shared roles in `9937887` and `ad6a0a7`. All 24 builtin RGB values are preserved.
- WP2 shipped the React-free catalog, offline validator, assets and portable fixtures in `9a1ae7d`. The SDK gate passed at `079f0b1`.
- WP3 shipped scoped CLI ingress, SQLite revisions and tombstones, AG-UI snapshot delivery and receipt-backed actions in `92192da`. Service wire 17 carries the bounded action request.
- WP4 shipped the scoped custom React renderer and browser and screenshot harnesses in `107eab5`. The 20 PNGs entered at `04b0964`.
- WP5 retired legacy declarative and metrics admission and added the unavailable MCP App boundary in `7bde5a4`. `d6e4f19` verifies archived styles remain inert through the React lifecycle.

## SDK and plan decisions

Matt approved the local Web Core fork from upstream release commit `f30d0c1bf36cdb69e6ed3ed412c17737b7b8575f`. Registry React 0.17.0 qualified with the fork and the desktop-scoped Zod 3.25.76 copy. The existing Zod 4 consumers retain their versions. [Provenance and checksums](../../vendor/a2ui/README.md).

- `pointer-segments.patch` preserves empty segments in reads, writes, reactive signal identities and relative paths.
- `strict-declarations.patch` initializes the optional RPC call ID in the base class and adds `.js` extensions to two legacy type imports.
- `strict-build.patch` enables strict dependency declaration checks in the fork build.

The registry pointer, NodeNext declaration and CSP browser smoke regressions passed. A clean source rebuild reproduced the checked-in tarball at SHA-256 `5d203e8095b69e22bc47696473576c4f4d54ada82316effb1b39e9d431a89df7`.

## Screenshot verification

The reviewed PNGs are in `tests/a2ui/baselines/linux-arm64/`. Playwright 1.65.1 and Chromium 159.0.8154.6 ran in the pinned arm64 container. [Fixture runtime and font details](../../tests/a2ui/README.md).

| Verify run | Result |
| --- | --- |
| [48845567406](https://github.com/operatorworks/openpane/actions/runs/48845567406) | Container checkout ownership failed. A job-local Git trust setting scoped to the checkout fixed it. |
| [48845940639](https://github.com/operatorworks/openpane/actions/runs/48845940639) | Missing-baseline check uploaded 20 candidates, reviewed in both modes and checked by SHA-256 before the PNG-only commit. |
| [48846425108](https://github.com/operatorworks/openpane/actions/runs/48846425108) | Exact comparison found 28 one-level RGB changes on antialiased borders. |
| [48846975893](https://github.com/operatorworks/openpane/actions/runs/48846975893) | All three Linux jobs passed. The read-only comparison after the software rasterization fix at `0b0cb2e` matched all original PNG bytes. `a579465` removed the temporary trigger. |

## Platform verification

- Pinned Node 24.22.3 and npm 11.19.1. Clean `npm ci`, `npm run setup:browser`, `npm run desktop:build`, and strict desktop checking passed during qualification.
- WP3 protocol, CLI, SQLite, native wire and relay coverage passed. The real browser and recorded host verified draft retention, one continuation after a keyboard action, history replay, tombstones and scope switching.
- `cargo test --manifest-path apps/desktop/src-tauri/Cargo.toml` reached existing Apple-only framework imports and linking on Linux after Linux dependencies were installed. The complete isolated Rust wire suite passed 20 cases with the same Serde versions and cross-language fixtures. The full Tauri binary remains unqualified on this Linux host.
- WP5 covered CLI and raw socket refusal, archived bytes with builtin fallback, executable extensions and an inert MCP App boundary alongside escaped tool output.

## Deferred work

| Follow-up title | Proposed acceptance |
| --- | --- |
| WP-F1 — Remove retired experience internals | Delete unreachable manifest, layout, style and placement internals and their dedicated tests. Preserve executable customization, native window controls and recovery. |
| WP-F2 — Restore Datadog metrics through A2UI | Reuse the query and permission path, project results through the portable catalog, use text for unsupported data, and remove remaining legacy display internals. |
| WP-F3 — Qualify MCP Apps isolation and negotiation | Admit verified server-owned resources after explicit activation. Verify opaque-origin sandbox, deny-by-default CSP, exact source binding, scoped messages and teardown in browser and packaged webview. |
| Flutter foundation — Consume the OpenPane A2UI catalog and colors | Pin an OpenPane revision for catalog, schemas, fixtures, assets and DTCG roles. Qualify a Flutter SDK and test tree order, roles, lifecycle, actions and resolved color bytes. |

iOS consumes the shared colors. Native A2UI rendering requires a qualified SDK, equivalent catalog conformance and scoped action admission. The shared Beans docs are assigned separately.

## Verification commands

- `npm ci`, `npm run setup:browser`, `npm run desktop:build`, and `npm run check --workspace apps/desktop` qualified the installed desktop dependencies. `node --test tests/protocol/a2ui-sdk-pin.test.mjs tests/application/a2ui-sdk.browser.test.mjs` checked archive integrity, ESM exports, strict type consumer imports, scoped Zod, React resolution, CSP, the custom catalog, binding updates and action callbacks.
- `npm run build && npm run protocol:check` passed for host transport. The targeted host, native relay, contract, desktop client and browser tests exercised the real CLI, SQLite, exact snapshot identity through the vendored AG-UI encoder, scope, compaction, restart and action admission.
- `npm run tokens:check && npm run verify && npm run protocol:check` and `git diff --check` passed before correctness review at `d6e4f19`. The suite reported 4,990 passed, 20 skipped and zero failures.
- `npm run a2ui:screenshots` ran in read-only mode in Linux arm64 Verify run 48846975893. The workspace is Linux x86_64 without Docker, so the plan's feature-branch bootstrap supplied the required runtime. The image digest, Chromium revision 1255 and Inter font hash are recorded with the fixtures. The 20 PNGs were inspected, committed and checked by SHA-256.
- `cargo test --manifest-path apps/desktop/src-tauri/Cargo.toml` cannot link the complete desktop app on this host. The same Rust wire source and fixtures passed 20 tests in an isolated crate before and after the shared A2UI action test vector. The packaged macOS webview remains outside this Linux verification.

## Review gauntlet

Target `feat/a2ui-shared-format` against merge base `739814af7147e6fb303003a593d72eecf0982fab` from `origin/main`. Opus selected all three requested seats for both passes because the branch spans renderer, protocol, durable authority and dependency boundaries. The planned review used the Opus, Sol and Grok subscription CLIs with `CLAUDE_CODE_OAUTH_TOKEN` removed for each call. No reviewer substitution was used. The historical local artifact directory is `/tmp/openpane-a2ui-gauntlet.K3Icjz`. Its full packets and reports are temporary. The tables, scope mapping and dispositions below preserve the review record.

In the initial attempt, Grok completed catalog, host and decisions packets and the augmented decisions packet. It timed out on the dependencies packet after 600 seconds and again on the identical packet after 720 seconds. The original desktop packet also exceeded Sol's 1,048,576-character input limit on both attempts, and Grok timed out on that packet twice. The desktop split restored Opus and Sol coverage for renderer, native wire and desktop tests. Grok timed out on those split packets and on the augmented catalog, dependencies, host, desktop and native packets. Sol's augmented dependency reply failed request-ID validation. The repeated dependency timeout triggered the skill's stop gate. It was a timeout rather than documented subscriber exhaustion. The outstanding Grok retry for the desktop tests was cancelled at that gate. The continuation below records how the pending scope was restored.

### Coverage limits

- The lead inspected the shared pointer decoder, packaged Web Core model and relative-context handling, exact production renderer, native request decoder and test vectors. The generated Ajv module has no runtime imports. The patched base RPC error constructor assigns the optional call ID supplied by its subclass.
- Host producer and desktop consumer evidence was split between units. The lead traced expected revision, scopes, API actor, active window subscription, command admission, receipt recovery and compaction through the host and native code. Browser and host fixtures exercise the boundary. Full packaged macOS behavior remains platform-limited, and the successful Rust wire probe covers request shape and host identity only.
- The lead traced the CLI discovery prompt, paging, restore and status through their callers. Registry metadata, manifests and source patches were verified in the dependency unit. Prior palette selection follows the specified builtin fallback and retains the raw store for archive export.
- The cross-unit supplements supplied the missing caller excerpts for first-round findings. Remaining seat-specific gaps and proposed checks are retained in the reports. The timeouts above prevent claiming three-seat review coverage on those packets.

The fixes below reflect verified findings from completed reports. A tested remediation commit exists independently of the incomplete pass. The listed findings group duplicates by behavior.

The remediation checkpoint was committed with the tested tree and parent `d6e4f19dbcb55da453212acebd5ad16c304218d8`. The explicit feature-branch push was verified with `git ls-remote`. On that tree, `npm run tokens:check && npm run verify && npm run protocol:check` passed with **5,011 passing, 20 skipped, and zero failures**. The focused rerun passed **130 tests**, and `git diff --check` passed. The baseline PNG hashes still match the successful arm64 comparison. This is the verified remediation checkpoint. At that point the original correctness run still had coverage gaps.

| Correctness packet | SHA-256 prefix | Opus | Sol | Grok |
| --- | --- | --- | --- | --- |
| catalog | `87ea594eb8411f2f` | complete | complete | complete |
| context-catalog | `9305512f4c1d3912` | complete | complete | failed |
| context-decisions | `8886ecb83daff375` | complete | complete | complete |
| context-dependencies | `10ff854d92c501cc` | complete | failed | failed |
| context-desktop | `852e5ba57bfd4df1` | complete | complete | failed |
| context-host | `6ae00bff06cba718` | complete | complete | failed |
| context-native | `7a20f51cdc59b4d5` | complete | complete | failed |
| decisions | `a5781e563a7bebef` | complete | complete | complete |
| dependencies | `3cba7a78c600213a` | complete | complete | failed |
| dependencies-retry | `3cba7a78c600213a` | — | — | failed |
| desktop | `70ee9d3d08bb39fa` | complete | failed | failed |
| desktop-retry | `70ee9d3d08bb39fa` | — | failed | failed |
| host | `abb93a1255867ea5` | complete | complete | complete |
| partition-desktop | `32c671816d6dfa8b` | complete | complete | failed |
| partition-desktop-coverage | `b56d757e210c5d0a` | complete | complete | failed |
| partition-desktop-coverage-retry | `b56d757e210c5d0a` | — | — | failed |
| partition-native | `9158dea0ee6eae7e` | complete | complete | failed |

## Correctness findings and dispositions

| Finding and seats | Disposition and evidence |
| --- | --- |
| Publication body could pass ingress and exceed delivery limit (Opus, Grok) | Rejected as a delivery defect. The real host commit measures the complete canonical publication before saving and refuses oversized values atomically. Paging also measures the complete encoded candidate. Clarified the dual limit in the catalog guide. |
| Aggregate snapshot writes escape the metadata capacity callback (Grok) | Rejected. The callback accounts for separately capped metadata. The database independently sums complete stored snapshots against its 32 MiB cap inside the write transaction. The capacity regression exercises this path directly. |
| Foreign delivery parsed as local (Grok) | Rejected after reproducing the native transport. The desktop already fences scope, subscription and cursor before applying a page. The native main relay refuses foreign replies and the child ignores cached pages for an older cursor. Converting valid foreign replies into local resets broke both behaviors in three native tests, so the proposed parser change was dropped. |
| Page can contain a repeated publication ID or rewrite surface identity (Grok) | Added same-page revision/position/ID checks and snapshot continuation ID checks. The desktop already rejects cross-page revision and position rollback before applying updates. |
| Prior action result has a different ID (Grok) | Enforced UUID syntax for all response IDs. A prior result intentionally identifies the earlier action on the same host-owned control and revision. The response parser binds any receipt to its declared ID and scope, and the client will only retry its own request ID. |
| Content and envelope surface IDs can disagree (Opus) | Rejected as a display defect. The renderer explicitly checks the two IDs and fails that surface locally, leaving sibling rendering and delivery cursor progress intact. |
| Null deletion of a missing array descendant creates a slot, and inherited names prevent valid object writes (Opus, Sol) | Fixed with own-property reads and a missing-array deletion guard. Both cases are covered in the same model-write regression. |
| A complete graph replacement cannot use all 128 final component slots (Sol) | Moved the limit to reachable traversal. Kept the operation count, per-operation size and byte caps. The regression replaces all 128 definitions. |
| The top-level empty key cannot be bound using a bare slash (Sol) | Accepted as the A2UI root convention used by the qualified SDK and plan. Documented this convention separately from preserving empty segments within paths. |
| List relationships and SDK status were absent or stale in the catalog docs (Sol, Opus) | Added relationships to schema annotations and documented the host graph rules and qualified SDK fork. The portable host ingress fixture now runs all seven cases. |
| A window can lose authority while its action is waiting for a prior send to settle (Sol) | Added a fence before each conversation admission attempt. The receipt lookup path can still recover an already-admitted action. The regression withdraws presence between the first and final admission checks. |
| Resolved pre-admission refusal permanently consumes the control (Opus, Sol, Grok) | Leave the original request unbound and retryable on resolved submit refusal. Receipt recovery still precedes a retry. The test exercises `send-awaiting-confirmation` followed by successful admission. |
| Recovered reservations offered an endless retry with a new ID (Opus) | The host returns the original retryable ID only for the same input digest. The desktop offers an explicit retry with that ID and payload. A changed value or another in-flight request never becomes an implicit submission. |
| Receipt binding can fail on capacity after real admission (Opus) | Reserve storage before admission and cap the copied diagnostic, using the receipt identity and state as authority. Binding has no follow-up capacity check. |
| UI capacity and scope refusals lose their actionable reason (Opus) | Map controlled display refusals into typed service errors. |
| Superseded actions and current tombstones permanently consume all 4,096 receipt slots (Opus, Sol, Grok) | Count active or unresolved action reservations, historical publication receipts and live removal reserves against the entry limit. Keep action replay evidence and current receipts under the metadata byte cap. Compaction still discards superseded publications and their receipts. |
| A full database can strand a surface by refusing its tombstone (Sol) | Reserve each live surface's payload and receipt allowance. The regression fills the payload budget and proves ordinary updates fail while removal succeeds. |
| Stored publication and durable receipt can disagree (Sol) | Compare the full receipt identity during delivery. The regression corrupts only the stored publication timestamp and checks that status remains authoritative. |
| Ordinary empty chats acquire a disconnected surface region (Opus) | Leave an empty ready display unchanged on disconnect. |
| Idle transport updates refresh the transcript and reparse the window context (Opus) | Subscribe to cards and delivery-context string independently. Parse only when the context changes. |
| Missing upstream manifests in the consumer check and missing browser setup in the recipe (Opus, Sol) | Check both upstream manifest hashes and the installed React manifest bytes. Add browser setup to the clean qualification recipe. |
| Manual screenshot candidate runs can replace the read-only CI comparison (Sol) | Give candidate runs a distinct workflow concurrency group and job status name. Comparison inputs and the reviewed image inventory keep the pinned runtime. |
| Palette iteration differs from quantization, and canonical bytes lack a fixed vector (Sol) | Validate the same indexed values that are quantized. Test a misleading iterator and independently computed SHA-256 fixture. |
| Retired palette exchange lacks V1 import compatibility (Opus) | Rejected by owner policy. Prior raw palette bytes remain available for recovery export. |
| WP4 still specifies a registry Web Core pin; handoff quotes the stale hub paragraph (Grok) | Corrected the plan to the approved fork and removed the stale replacement quote from the local handoff. |
| Incomplete recovery and paging commands and stale V1 guide heading (Opus, Sol, Grok) | Added exact builtin recovery parameters, paging continuation and reset guidance, and deleted the stale V1 sentence. Source inspection used the CLI option table and host recovery admission checks. |
| Pending receipts never refresh, and model-only revisions discard pending interactions (Opus, Sol) | The host refreshes intermediate receipts without resubmission. The desktop retains unresolved interactions across revisions and keeps the original input and request ID for an explicit check. |
| Wire accepts a field value whose escaped action envelope is too large (Opus, Sol) | Share the exact envelope encoder and byte check between desktop and host. The browser regression verifies an oversize quoted value leaves the control usable and produces no action. |
| Partial deltas show controls before reaching high water (Sol) | Keep the surface visible but inert while paging. A client test covers reactivation when the cursor catches up. |
| Object form binding can point into an SDK-unwritable array index (Sol) | Require the `form` model entry to be an object for editable bindings. Preserve numeric object keys. |
| Late archive export overrides another selection (Sol) | Use a single export generation across all explicit export selections. |
| Full snapshot identity comparison could block recovery after sequence renumbering (Opus) | Rejected. The live database preserves the sequence, position and identity across compaction. Profile change creates a fresh subscription, and a valid epoch-reset replay is exercised directly. |
| Window recovery assertions were vacuous after navigation changes (Opus, Sol) | Verify scope and draft survive reload after the recovery completes. The unmatched legacy view still proves the original input node remains mounted and its stored data is unchanged. |
| Legacy appearance is never acknowledged after startup (Opus) | Rejected. The host normalizes the stored selection to builtin and settles departed participants transactionally. Existing startup and cutover tests exercise this with archived bytes retained. |
| V1 palette selection can remain dangling and reset deletes imported resources (Opus) | Intentional decisions from WP1. The missing selection falls back to builtin with a diagnostic and permits explicit recovery. Full reset clears the active store and preserves raw archived resources. |
| Module-control test describes retired appearance authority (Opus) | Renamed the case to the builtin appearance behavior that it asserts. |
| Portable renderer reuses the revision of rejected ingress operations (Opus) | Skip rejected ingress checkpoints in the positive renderer loop. The separate malformed new publication still proves that renderer fallback is visible. |
| Detached component definitions are unavailable for later reattachment (Sol) | Intentional. WP2 prunes unreachable definitions at the batch boundary and instructs authors to resubmit a detached definition. |
| Array deletion semantics differ from direct Web Core incremental mutation (Sol) | The host owns array deletion and canonicalization. Desktop reconciliation always applies full normalized root models and never replays raw agent operations, which keeps bindings consistent. |
| Retry with no receipt could redispatch an earlier action (Sol) | Rejected against the real conversation admission path. Durable receipt admission precedes every provider execution, the service probes that receipt first, and the same namespaced command ID remains the idempotency key. |
| Native wire parity has no shared golden vectors (Opus, Sol) | TypeScript and Rust now run the same accepted and rejected A2UI action fixture. The isolated Rust suite passed all 20 cases. |
| Local UI qualification prompt tolerates a newline but compares exact bytes (Sol) | Specify exact file bytes in the prompt. |
| Empty surface check misses invisible wrappers (Sol) | Assert no actual surface container as well as no accessible region. |
| Codex SDK turns have no supplied CLI prefix (Sol) | Document launcher and host-operator discovery for those sessions. |
| Rebuilding a focused control loses text selection (Sol) | Restore selection offsets and direction along with focus on the surviving control. |
| Conversation-level CSS overrides primary and secondary A2UI button tones (Sol) | Exclude controls within the A2UI surface from generic conversation button rules. |
| Local handoff still suggested opening a PR and the old review status hid the completed WPs (Grok) | Updated the handoff to stop at the feature push. This report records the completed implementation and the actual review gate. |

## Correctness continuation

The continuation started from `4719711061ec0eff1f6430ca98d0efbf23884c89` with the original pinned merge base. It reuses the completed Opus and Sol reviews and the completed Grok catalog, host and decision reviews. Grok reviewed the outstanding dependency and desktop scope in smaller, sequential packets. The local packets, manifests and reports are temporary artifacts in `/tmp/openpane-a2ui-resume.wcx2ZI`. The subscription runner requests `grok-4.7` with high reasoning effort and removes `CLAUDE_CODE_OAUTH_TOKEN`. No reviewer substitution was used.

The browser/client, first three desktop test packets, all three dependency packets, renderer and native packets completed. The first three shell packets also completed, two on retry. All 15 resumed Grok packets completed. The following dispositions and test changes have been verified.

| Finding and seat | Disposition and evidence |
| --- | --- |
| Wire 17 test probes wire 15 and omits the old host direction (Grok, desktop-browser-01) | Verified in the test body. The release check asserts rejection of a wire-16-only client and a wire-16 host. |
| A2UI compile test can pass when its request variant is missing (Grok, desktop-browser-01) | Verified and corrected with a fully typed request and response. Rejected the companion parser coverage claim: `tests/protocol/display.test.mjs` runs the shared valid and invalid request vectors against `parseServiceRequest`. |
| Browser fixture loop skips rejected ingress checkpoints (Grok, desktop-browser-01) | Rejected. `fixtureCheckpoints` verifies the actual ingress refusal and carries forward the last valid snapshot. Drawing that snapshot should preserve the prior view. A separate malformed delivered snapshot tests the renderer fallback. |
| Cutover browser test omits two saved recovery pointers and computed style (Grok, desktop-browser-01) | Verified test gap. Asserted both pointers resolve to builtin and the archived rule has no effect on the composer. The composer is present in this browser workspace, while the proposed page header belongs to fixed windows. |
| Client test misses stale refresh subscription, selection aliasing, and foreign host invalidation (Grok, desktop-coverage-01) | Verified missing assertions. Send the old generation's initial snapshot after refresh at the same null cursor, mutate the caller's selected scope, and change the profile host with a reply outstanding. Verify stale replies are rejected and the foreign profile shows no publications. |
| Discarded delta acknowledges the old high water and resync reset strands the client (Grok, desktop-coverage-01) | Rejected as a production defect. Native relay uses the return value to send changed presence, and that sends the null recovery cursor. Web delivery reads the new cursor directly. A null cursor requests a fresh snapshot rather than a reset. A second invalid reply intentionally stops automatic retries with the last good publication visible. Added checks for paging before and after the failure and successful explicit refresh. |
| Client paging tests omit key postconditions (Grok, desktop-coverage-01) | Verified. Assert loading and continued paging after the partial snapshot, identical publications and epoch after compaction, and preserved publications, exact cursor and no further paging after the completing delta. |
| Retired experience marked committed without a receipt (Grok, desktop-coverage-02) | Rejected. `UiStore.validateSelection` normalizes all saved experience pointers before the host serves state, and new experience admission is retired. The browser lifetime test injects an unreachable legacy state deliberately to check defensive rendering. Its `committed` attribute describes the mounted builtin frame. No old digest is installed or acknowledged. The real-host cutover test covers startup with a persisted legacy digest. |
| Switching surface identity reuses the old renderer and draft (Grok, desktop-renderer-01) | Rejected against the production entry point. `ConversationView` keys each `SurfaceContent` by host, conversation and surface ID, so another surface or scope remounts the renderer. The browser harness also keys each mounted renderer by surface ID. |
| Retained interaction retries can send an older revision, and a resolved invalid action disables its control indefinitely (Grok, desktop-renderer-01) | Preserved recovery with the original ID, revision and input, as required by the earlier verified receipt finding. The host checks existing durable receipts before enforcing the current revision for new admission, so a status check cannot enqueue a stale action. Verified that resolved invalid or forbidden errors leave a disabled control even when refreshing its value could succeed. These errors now clear the in-flight entry and show the message. The browser test submits a corrected value with a fresh ID on the same revision. |
| Deleted or unrenderable snapshots clear the revision watermark and leave inert retry controls visible (Grok, desktop-renderer-01) | Verified from the renderer lifecycle. The watermark now survives processor disposal and prevents stale props from restoring the surface. Terminal render transitions clear interaction rows. Browser tests replay older props following both deletion and malformed content and assert a removed or unavailable surface without a retry or submit control. |
| Retired appearance fallback never sends a receipt (Grok, desktop-shell-batch-01) | Rejected as the same unreachable legacy delivery covered by desktop-coverage-02. Real host delivery normalizes the selection before it is served. A defensive builtin fallback does not acknowledge an archived digest. |
| Missing or failed palette archive export leaves earlier output available to copy or download (Grok, desktop-shell-batch-01) | Verified from the archive export state transitions. Clear the prior export at the beginning of a new archive request. The request generation continues to prevent late results from overriding a newer selection. The browser regression exports the starter palette, requests a missing archive, and verifies the old JSON is gone. |
| Completed snapshot can leave deferred pages below high water (Grok, desktop-shell-batch-02) | Rejected. `parseDisplayPage` rejects every completing snapshot whose live cursor differs from the captured high water. Revisions written later are normal live changes. The native and browser adapters both parse incoming delivery before applying it. |
| A snapshot newer than a local refresh but containing older surface identity can strand the retained view (Grok, desktop-shell-batch-02) | Rejected. The store uses one authoritative SQLite publication history per host and scope. Compaction preserves publication identity and revision, and a foreign profile clears the retained view. Accepting the proposed rollback would defeat monotonic admission and draft preservation. |
| Disconnect during a partial changes page leaves visible surfaces in a loading state (Grok, desktop-shell-batch-02) | Verified and fixed for views that have surfaces. Added a test that retains the visible publication, reports the disconnect, and resumes with the normal next page on successful transport recovery. Empty views still stay out of ordinary chats. The proposed permanent cursor fence was rejected because it would also prevent the valid automatic recovery path. |
| Controller can send after its last rendered connection state expires or report success after disposal (Grok, desktop-shell-batch-02) | Verified at the callable controller boundary. The controller rechecks application availability, active target, feed connection and agent readiness, and uses the existing session result guard. The fixture verifies zero writes after disconnection and rejects a result delivered after disposal. |
| Malformed delivery context crashes the view hook (Grok, desktop-shell-batch-02) | Rejected after tracing the two producers. Both publish JSON strings from parsed window contexts, and neither backend passes raw text through to the hook. `null` represents unavailable context. |
| Version-1 imported palette selection remains in saved preferences (Grok, desktop-shell-batch-03) | Intentional WP1 behavior. Keep the preference and provide the builtin fallback with a visible missing-selection diagnostic and explicit recovery. The old store remains raw archive data. The proposed automatic rewrite conflicts with the plan's no-migration decision. |
| Completing snapshot may deliver a cursor below its captured high water (Grok, desktop-shell-batch-04) | Duplicate of the rejected shell-batch-02 snapshot finding. `parseDisplayPage` requires equality before a real delivery reaches `DisplayClient`. |
| Completed snapshot may stop fetching below high water (Grok, desktop-shell-batch-05) | Duplicate of the rejected shell-batch-02 snapshot finding. The production parser enforces snapshot cursor equality. |
| Host read-only action fence runs on each admission attempt and could consume a replay (Grok, desktop-shell-batch-05) | Rejected after tracing the sole caller. The fence checks current display presence, scope, revision and control without mutating admission state. Retrying after asynchronous blocker settlement must recheck those conditions. The action handler looks up a durable receipt before calling submit, so replay recovery bypasses the admission hook. The handling of blocker settlement failures predates the branch. |

After the test changes, `npm run tokens:check && npm run verify && npm run protocol:check && git diff --check` passed with Node 24.22.3 and npm 11.19.1. The full suite reported 5,011 passing, 20 skipped and zero failures. The retained arm64 PNGs and harness match the recorded CI comparison inputs, and this checkpoint changes only tests and this report. The local SDK recheck passed all four tests.


The renderer changes passed `npm run build && node --test tests/application/a2ui.browser.test.mjs` (four passing) and `npm run tokens:check && npm run verify && npm run protocol:check && git diff --check` (5,012 passing, 20 skipped, zero failures). The renderer regressions cover interaction and terminal-state behavior. The latest arm64 pixel comparison is still run 48846975893. This host lacks the pinned arm64 runtime, and the baseline PNGs were preserved.

The new native and renderer reports flagged omitted cross-unit source. The original complete catalog and host packets include the full page parser and action authorization code. The shared wire fixture appears in the resumed browser/client packet and runs against both the TypeScript and isolated Rust decoders. The desktop browser and SDK suites also pass through the binding checks and callback path. Native packaged macOS execution remains platform-limited.


The archive fix in `d24c8d2` passed all 13 palette browser cases and full local verification with 5,013 passing, 20 skipped and zero failures. Six focused controller and display tests passed. The first full controller run had a Coworkers browser timeout at its post-reload message selector. The same test passed in isolation and in the full retry. The retry used the same pinned toolchain and commands under `taskset -c 0-3` to reduce test concurrency. It passed with 5,014 tests passing, 20 skipped, zero failures, and a matching protocol report. The shell reports and scope inventory are in the continuation artifacts. These were intermediate remediation checkpoints.


### Correctness continuation coverage

The owner requested targeted reruns for the outstanding Grok dependency and desktop scope. The resumed packets re-partition that scope for Grok and therefore have different hashes from the completed Opus and Sol packets. The original and continuation manifests preserve both sets of hashes. The complete base catalog, host and decision reports remain the coverage for those units. The earlier augmented context manifests and their failures remain recorded above. Sol’s augmented dependency report failed request-ID validation. The owner scoped the continuation to Grok. Sol’s complete base dependency report covers the original file scope. The source rebuild and installed SDK tests verify the supplemental fork evidence, and the local source and browser probes verify palette fallback. No supplemental Sol report is credited.

| Original scope | Resumed Grok scope |
| --- | --- |
| Dependencies and augmented dependency context | `fork-01` covers vendor archives, manifests, license and patches. `manifests-01` covers package manifests, lockfile and the SDK pin test. `theme-ci-01` covers theme, shared roles, primitives and workflow. |
| Desktop renderer and shell | `desktop-renderer-01` covers the renderer, harness and baseline inventory. `desktop-shell-batch-01` through `05` cover application controllers, relay, shell, clients and caller integration. |
| Desktop and native tests | `desktop-browser-01` covers browser and client A2UI tests. `desktop-coverage-01` through `03` and `desktop-coverage-batch-01` cover application regression tests. `native-01` covers native wire and desktop probes. |

| Packet | SHA-256 prefix | Grok result |
| --- | --- | --- |
| desktop-browser-01 | `6976bd20094624b3` | attempt 1 complete (4 findings, 4 context gaps) |
| desktop-coverage-01 | `3bf7306c7567ab25` | attempt 1 complete (3 findings, 5 context gaps) |
| desktop-coverage-02 | `c012e1924b5c9f06` | attempt 1 complete (1 findings, 2 context gaps) |
| desktop-coverage-03 | `2137aa0d0a249690` | attempt 1 complete (0 findings, 0 context gaps) |
| desktop-coverage-batch-01 | `933c867d6bf91d36` | attempt 1 complete (0 findings, 0 context gaps) |
| desktop-renderer-01 | `216cb6e714d22209` | attempt 1 complete (3 findings, 2 context gaps) |
| desktop-shell-batch-01 | `f5e82a626fda1163` | attempt 1 timed out after 960 seconds, then attempt 2 complete (2 findings, 4 context gaps) |
| desktop-shell-batch-02 | `ffb8598d7253e51e` | attempt 1 complete (5 findings, 3 context gaps) |
| desktop-shell-batch-03 | `888dbdbff1719a98` | attempt 1 timed out after 960 seconds, then attempt 2 complete (1 findings, 2 context gaps) |
| desktop-shell-batch-04 | `354371a9b4adb6a4` | attempt 1 complete (1 findings, 4 context gaps) |
| desktop-shell-batch-05 | `97cdaf291895fedd` | attempt 1 complete (2 findings, 3 context gaps) |
| fork-01 | `711be1bd6588a271` | attempt 1 complete (0 findings, 0 context gaps) |
| manifests-01 | `b223b4ae6cb09f05` | attempt 1 complete (0 findings, 0 context gaps) |
| native-01 | `d87ce541f067cef6` | attempt 1 complete (0 findings, 3 context gaps) |
| theme-ci-01 | `b56408d7c8a794ec` | attempt 1 complete (0 findings, 0 context gaps) |


The continuation's scoped probes and source inspection resolved context omissions using the complete page and action contracts, the actual browser and native transport consumers, the fixture generator, the registry SDK smoke test, and the WP1 storage and fallback decisions. Full packaged macOS execution and a fresh Linux arm64 screenshot run are platform-limited. The full local verification commands and all baseline bytes are recorded above.


## Maintainability continuation

The pass began with fresh packets at the verified correctness commit `ca20d50af04f399df04a386dff9f844b4a6da120`, against the same merge base. It uses the three planned subscription seats with the same input hash within each packet. The 20 packets range up to 202,756 characters. The packet inventory, manifests and full reports are temporary artifacts in `/tmp/openpane-a2ui-resume.wcx2ZI/maintainability`.

The two catalog and two decision packets, desktop browser packet, all three desktop coverage packets, renderer, all four shell packets, the fork and the first host packet have complete reports from all three seats. Remaining units are in progress.

| Finding and seats | Disposition and evidence |
| --- | --- |
| Catalog limits, patterns and List hierarchy require synchronized edits (Opus, Sol, Grok, catalog-01) | Verified. Shared portable definitions now own identifier and label patterns, the child limit, and the List relationship. The host and desktop read those definitions. The portable schema continues to own property validation, with the SDK adapter retaining the typed Zod declarations it needs. Added a parity check for both event forms, invalid context and the identifier boundary. |
| SDK REF markers name wider upstream types (Grok, catalog-01) | Rejected as a validation discrepancy. The pinned SDK uses the recognized markers to identify dynamic values, child links and actions. The adjacent strict Zod validators and host offline catalog control admission. Renaming the markers to local definition names would change SDK interpretation. The parity and browser tests verify the narrower contract. |
| Asset manifest dimensions are repeated in desktop JSX and the asset selector can drift (Opus, Sol, Grok, catalog-01) | Verified and reduced. The desktop uses manifest dimensions. The asset test binds catalog identity to the manifest and validates declared dimensions against the declared PNG. A static URL remains the bundler's closed asset selection for CSP and hashed output. |
| The MCP App reference has no consumer or reason to ship (Opus, catalog-01) | Rejected. `SurfaceContent` consumes the brand, and the cutover plan explicitly requires an unavailable host-owned dispatch boundary accepting only a future verified reference. The browser test exercises that boundary and confirms it cannot load resource content. |
| Snapshot decoding validates the raw input twice and obscures the synthesized snapshot check (Opus, Sol, catalog-01) | Verified. Share the decoded-batch application path and document why the derived snapshot is checked. Added a regression that exceeds the total snapshot limit with two individually valid updates. |
| Verbatim license includes an unrelated evaluation-tool notice (Opus, catalog-01) | Verified. Kept upstream's license verbatim and documented which bundled schemas it covers and that the evaluation tool is outside this package. |
| Service action identifier grammar duplicates the catalog grammar (Opus, Sol, catalog-02) | Verified. The portable catalog owns the pattern. The host decoder, action request parser and desktop SDK validator now share the same compiled pattern. The native parser remains covered by the shared request vectors. |
| The command ID namespace is repeated across host admission and receipt decoding (Opus, catalog-02) | Verified. One shared function now derives the client command ID at creation and at each receipt or stored command validation boundary. Kept the existing wire value. |
| Change pages retain a one-variant publication envelope (Opus, catalog-02) | Declined. The wrapper preserves the explicit publication event shape across TypeScript, Rust and existing fixtures. Flattening would change every transport consumer for a small reduction in local nesting. Surface deletion continues through a tombstone publication. |
| Image URL and dimensions duplicate the manifest (Opus, Sol, catalog-02) | Covered by the accepted asset finding in catalog-01. Manifest dimensions drive rendering. A static URL keeps the asset allowlist closed and supports the pinned bundler and CSP. |
| Writable and read-only strings share the SDK DynamicString marker (Grok, catalog-02) | Rejected for the same SDK marker reason as catalog-01. They need the same binding-resolution mechanism and use distinct validators sourced from the portable binding and field definitions. The fixture checks that writable fields are limited to the form paths. |
| The service can report the same error for a zero revision and malformed ID (Grok, catalog-02) | Declined. Both are malformed action identity fields at the same wire boundary. The grammar duplication was fixed separately. |
| The protocol asset test cannot detect the wrong bundled URL (Grok, catalog-02) | Rejected as a coverage gap. The real Chromium fixture decodes the image and fails on unexpected requests. The metadata-backed size and portable ID checks address the duplicated values. |
| Overview describes the plan as unimplemented and points to retired bootstrap instructions (Opus, Sol, decisions-01) | Verified. The overview now links to the implementation ledger and screenshot fixture guide. WP4 labels the original trigger as historical. |
| The Web Core fork decision describes WP4 as if it still named the old registry pin (Opus, decisions-01) | Verified. The decision records the amendment and the overview links directly to the vendor pin and reproducible SDK checks. |
| Deferred architecture work is referenced by unlinked work package IDs (Opus, decisions-01) | Verified. The architecture page links to the scoped follow-up descriptions. Tracker work remains an owner operation. |
| Planning artifacts refer to potentially ephemeral raw logs (Opus, decisions-01) | Verified the raw directory still exists in this environment. Clarified that checked-in reports provide durable evidence and the raw archive is temporary. |
| The WP4 parity wording conflates shared property validation with host-only outcomes (Sol, decisions-01) | Verified. WP4 now names the distinct validator responsibilities. The Button parity test exercises the shared property boundary and host ingress tests exercise scoped publication outcomes. |
| The authoring example lacks a separate root pointer (Grok, decisions-01) | Rejected. The exact guide JSON passed the real offline contract and produced a live Text component with ID `root`. The protocol uses that fixed component ID. Added a sentence explaining pruning from that ID. |
| Palette recovery guide gives conflicting reset behavior and implies raw archive import (Grok, decisions-01) | Verified. The named reset clears the active store and restores safe preferences. The archive stays raw and the guide now explains copying its values into a DTCG starter document. |
| Execution handoff directs readers to restart delivered work (Grok, decisions-01) | Verified. Replaced the start-over directions with the delivered status, current evidence and ongoing screenshot guide. |
| A blank line breaks the correctness findings table (Opus, Sol, decisions-02) | Verified and fixed. Every disposition now renders under the table header. |
| The report mixes historical and current checkpoint status (Opus, decisions-02) | Verified. The lead status states the latest completed pass and test count, and the original stop and intermediate verification are historical. |
| Temporary review paths omit durable cross-packet scope (Opus, Sol, decisions-02) | Verified. Labeled the scratch artifacts temporary and added a scope mapping with checkpoint and packet hashes in the committed report. |
| Sol's invalid augmented dependency response is ambiguous in the completed coverage (Opus, decisions-02) | Verified. The base dependency report remains complete. The supplemental Sol reply is explicitly excluded, with the owner-scoped rerun decision and the independent build and browser evidence recorded. |
| Browser publication setup repeats scope lookup, epoch IDs and wire fields (Opus, Sol, desktop-browser-01) | Verified. One browser support helper now scopes publish and remove against the visible conversation and generates publication IDs. The extension and standalone tests retain their own assertions. |
| Fixture and update locals hide host helpers (Opus, desktop-browser-01) | Verified. Renamed the locals to identify the renderer fixture and updated checkpoint. |
| Archived bundle insertion relies on positional SQLite schema (Opus, desktop-browser-01) | Verified from the actual table definition. The test names every column. |
| The archive cutover test constructs legacy bytes using the live bundle builder (Sol, desktop-browser-01) | Verified. Seeded a frozen copy of the same canonical schema-version-2 bundle. The test verifies retention of those exact bytes after startup. |
| Extension-only metadata tests duplicate the numeric release wire assertion (Opus, Sol, desktop-browser-01) | Verified. Compatibility tests own the numeric release assertion. The extension-only case still exercises the independent wire, SDK, deployment and artifact checks. |
| Expected fixture rejections reuse a previous publication or read an unset prior (Grok, desktop-browser-01) | Verified. Rejected checkpoints carry no publication. A rejection never advances the revision, and unexpected errors retain their cause. Browser and screenshot consumers use only valid publications. A leading-rejection probe proves the first valid result still receives revision one. |
| The browser helper and host test construct the same scoped publications (Grok, desktop-browser-01) | Duplicate of the accepted shared publisher finding from Opus and Sol. |
| Unavailable MCP App presentation can receive an irrelevant dispatch callback (Grok, desktop-browser-01) | Verified. Only the A2UI prop variant accepts dispatch. The unavailable presentation still uses the verified reference and inert output. |
| Key on the unavailable section does not key its parent component (Grok, desktop-browser-01) | Declined. The section intentionally carries the verified reference identity required by WP5, and the boundary owns no resource or interactive state. A future live integration will establish parent identity and teardown tests. |
| Retired experience contrast and gradient paths remain in the runtime (Opus, desktop-coverage-01) | Deferred under WP-F1. The branch disables archived stylesheet staging. Builtin controls still use shared readability validation. Removing the retired paths safely requires inventorying executable customization, native controls and recovery as already scoped. |
| Builtin interaction regression does not assert its module styling premise (Opus, desktop-coverage-01) | Verified. The test now checks that the module control actually has matching foreground and background colors while builtin remains committed. |
| Display client test title claims action coverage and omits idle and old cursor assertions (Opus, Sol, desktop-coverage-01) | Verified. Renamed the state test and added replays of an earlier snapshot and changes page, plus an idle-page identity assertion. |
| A successful partial snapshot after a disconnect leaves paging unavailable (Sol, desktop-coverage-01) | Verified. A valid partial snapshot restores loading while retaining last-good surfaces. Loading now drives paging directly, removing the independent backlog flag. A refresh/disconnect/replay test verifies resumed paging and final ready state. |
| An empty display subscription has no disconnect notice (Grok, desktop-coverage-01) | Intentional. Plain conversations must stay free of surface UI when nothing has been published. The browser test verifies absence of both a labeled region and any surface wrapper. Nonempty views expose disconnect status and can recover normally, including during a partial refresh. |
| The retained gradient, layout and presentation paths lost declarative admission tests (Opus, desktop-coverage-02) | Deferred with the same WP-F1 reachability work as desktop-coverage-01. Preserve executable customization, builtin controls and recovery while removing unreachable pieces. |
| Native relay naming still refers to retired display cards (Opus, desktop-coverage-02) | Verified in the relay and browser consumer. The local transport surface terminology can change without changing the service payload. |
| Palette browser fixtures repeat DTCG token construction (Opus, desktop-coverage-02) | Verified across the exchange and composition suites. The shared test fixture applies the test colors to the supported starter document. |
| Paging readiness is represented by the view, cursor and a backlog flag (Sol, Grok, desktop-coverage-02) | Duplicate of the accepted paging simplification. The loading view now carries the decision, so no wire cursor changes are required. |
| JSON editor regression depends on a hard-coded IndexedDB version (Sol, desktop-coverage-02) | Verified. Read the final saved preferences after reload through the actual export control. |
| Palette exchange test repeats the role inventory (Sol, desktop-coverage-02) | Verified. The test uses the shared role vocabulary for its computed-style projection. |
| A new snapshot with a rollback or changed identity should replace the retained view (Grok, desktop-coverage-02) | Rejected as the same invalid transport scenario covered by correctness shell-batch-02. Host compaction retains identity. Scope changes already clear retained state. |
| Empty display should report a disconnect (Grok, desktop-coverage-02) | Duplicate of the rejected desktop-coverage-01 proposal. Ordinary empty chats have no surface region. |
| Recovered-creation test waits for a Chats selection that was already true (Opus, Sol, desktop-coverage-03) | Verified. Assert the editor is absent during the recovery prompt, then verify the original draft and scope through reload. Removed the vacuous wait and Home-specific fixture names. |
| Legacy recovery test navigates twice and omits the retained route check (Opus, desktop-coverage-03) | Verified. Use one scoped navigation click and verify the original conversation stays selected while the read-only draft is shown. |
| Personalization corruption probes hard-code the current IndexedDB version or store (Opus, Sol, desktop-coverage-03) | Verified. Reuse the existing database version for routine raw opens, reject open errors, and share the active store name. The explicit future version is derived from the supported version. The upgrade test still seeds version 1 deliberately. |
| Version-1 upgrade fixture derives historical preferences from current defaults (Sol, desktop-coverage-03) | Verified. Seed the historical document explicitly and read the archived bytes through the supported export API after reset. The probe verifies the original key and value and the retained palette reference. |
| The archived palette is absent from the active snapshot (Grok, desktop-coverage-03) | Intentional WP1 fallback and raw-export policy. The revised browser test exercises the actual archive export method and verifies that raw storage remains outside the active palette library. |
| Recovery test has a stale Chats wait and redundant second navigation (Grok, desktop-coverage-03) | Duplicates of the accepted Opus and Sol window recovery findings. The updated tests assert editor readiness, recovered draft and scope through reload, and preservation of the original active route. |
| Interaction lifecycle relies on display copy and the order of response and revision arrival (Opus, Sol, desktop-renderer-01) | Verified. Model sending, retryable and settled explicitly. When a terminal result arrives for an older revision, release its local control lock. The browser test holds the response and exercises both arrival orders. A local unresolved action keeps its original request identity. |
| A new durable receipt state could silently appear sent (Opus, desktop-renderer-01) | Verified. Mapped the current receipt state union exhaustively. An abandoned receipt now indicates that checking stopped, without asserting provider execution. |
| Unavailable MCP App branch and key are speculative (Opus, desktop-renderer-01) | Rejected as the same explicit WP5 boundary decision recorded for catalog-01 and desktop-browser-01. The unavailable presentation is scope-limited and tested. |
| A foreign pending interaction should keep the current control permanently blocked across revisions (Grok, desktop-renderer-01) | Rejected. A foreign result settles this local attempt without authority to retry another request. Its UI lock applies to that revision. A new host publication creates a new revision with independent action admission, and the host still fences any earlier attempt. A matching local pending receipt remains recoverable using its original identity. |
| Invalid-fallback fixture also violates its publication envelope and depends on whichever checkpoint passed last (Sol, Grok, desktop-renderer-01) | Verified. Pin the named last-good checkpoint and use the publication helper for fresh sequence and identity. The malformed A2UI operation is the only invalid part. The portable fixture stays focused on host-operated schema inputs. |
| Capture metadata presents the pinned image digest as measured provenance (Sol, desktop-renderer-01) | Verified. The metadata labels the pinned value as the expected image. The CI job and original comparison run provide actual launcher provenance. |
| Retired appearance checks are scattered through staging and reporting (Opus, Sol, desktop-shell-01) | Deferred with WP-F1. The real host normalizes retired state before delivery, and the retained renderer path provides a defensive builtin fallback. The planned cleanup must inventory builtin, executable and native recovery before removing the legacy effect. |
| Palette list repeats the full metadata namespace path (Opus, desktop-shell-01) | Verified. Read each resource's metadata once and use its label, namespace and name in the list and control labels. |
| Surface dispatch eligibility is hidden inside the render map (Opus, desktop-shell-01) | Verified. Derive the dispatcher once from connection, bound window and ready subscription. Removed the non-null assertion and kept the controller's independent admission guard. |
| Display paging keeps a redundant backlog flag (Sol, desktop-shell-01) | Duplicate of the display client simplification verified with partial snapshot and reconnect cases. |
| A slow archive export can replace newer palette feedback (Sol, desktop-shell-01) | Verified from the independent export and feedback counters. Archive failure and missing-store messages now respect the feedback generation while successful JSON still respects the export generation. |
| Defensive rendering of a synthetic retired selection hides restore and skips acknowledgement (Grok, desktop-shell-01) | Duplicate of the rejected correctness claim. Host startup normalizes all saved retired selections before serving them. The local fallback avoids applying or acknowledging archived styles. WP-F1 owns removing unreachable branches. |
| The reset control's description understates the active palette effect for assistive technology (Grok, desktop-shell-01) | Verified that reset clears the active library. Associated the explicit explanation with the button and identified the archived library separately. |
| A2UI command admission duplicates ordinary command lifetime guards and conflates busy with disconnect (Opus, Sol, Grok, desktop-shell-02) | Verified the duplicated host checks and incorrect busy message. Reused the existing target/host guard and gave a busy action the same specific reason as ordinary commands. Kept the distinct A2UI action result and host-owned receipt behavior. |
| The display hook exposes the document incarnation as an ambiguous window ID (Opus, Sol, desktop-shell-02) | Verified and clarified the local name. The two transports serialize already-validated contexts for existing delivery identity comparisons. The view hook memoizes the decode and maps the incarnation to the service request's windowId at dispatch. No second transport state field is needed. |
| Paging backlog and legacy card names remain (Opus, Sol, desktop-shell-02) | Duplicates of the previously verified paging and local transport naming fixes. |
| Repeated client validation failures and host resets have the same terminal message (Sol, Grok, desktop-shell-02) | Verified. Recovery supplies a fixed reason for the triggering path. Kept one bounded automatic retry because malformed transport replies can also become a scoped reset. This prevents an invalid source from repeatedly resetting the cursor. |
| Unavailable conflates a temporary display disconnect with terminal refusal (Opus, desktop-shell-03) | Declined a second connection-state dimension. Nonempty views preserve last-good content with a reason, and the next valid page restores ready or loading as appropriate. Earlier disconnect and partial snapshot tests verify that behavior. |
| Browser and native relay separately decide whether a page needs follow-up (Opus, Sol, desktop-shell-03) | Verified and shared the page-level comparison. Client paging still uses the loading view, while the native broker uses the decoded page to choose poll cadence. |
| Native reply identity looks checked repeatedly (Opus, desktop-shell-03) | The shared decoder validates shape and can generate a scoped reset for malformed input. The broker fences native cache writes, and the receiving display client fences scope, subscription and cursor. Added a comment locating those validation boundaries. |
| Archived export bypasses the storage transaction close and invalid-handle handling (Opus, Grok, desktop-shell-03) | Verified. Both paths use the same transaction-opening checks. Archive read errors reject and the legacy store remains explicitly reserved for raw recovery. |
| Two A2UI SDK export probes look redundant (Opus, desktop-shell-03) | Clarified the distinct Node ESM runtime and strict NodeNext declaration roles. The legacy type entry is part of the verified fix for its missing module extensions. |
| A native relay or appearance report failure can mark independently received surfaces disconnected (Sol, desktop-shell-03) | Verified and isolated relay and appearance reporting errors. The child test retries reporting while a real publication stays ready. Read and presence failures still go through the display connection failure path. |
| IndexedDB write decisions permit several palette mutations to be selected at once (Sol, desktop-shell-03) | Verified. Put, remove and clear are one discriminated mutation. Preference changes remain in the same transaction. |
| Native child appearance failure can be resent for an outdated envelope (Grok, desktop-shell-03) | Verified. Main and child use the same failure-delivery identity rule. A test changes the envelope without changing the visual generation and checks that the old failure is retired. |
| Host admission uses a bare optional callback with nonobvious lifetime (Opus, Sol, desktop-shell-04) | Verified. Named the admission assertion in the host conversation options and documented that it runs before each attempt, including after blocker settlement. Existing actor callers retain their interface. |
| Display disconnect and paging depend on several independent markers (Opus, Sol, desktop-shell-04) | Duplicate of the previously fixed backlog and partial-snapshot cases. Preserved no-surface behavior for ordinary chats. |
| The DTCG starter requires converting hex channels (Opus, desktop-shell-04) | Verified. The approved profile keeps explicit sRGB components. Documented how to convert RGB bytes next to the template instead of extending the profile with aliases or extra fields. |
| A disconnected subscription should remain unavailable until explicitly refreshed (Grok, desktop-shell-04) | Rejected as the same stale-page concern covered in correctness. The transports accept a valid delivery only after successful transport recovery. Keeping the cursor permits automatic recovery while stale scope, subscription and cursor deliveries are still fenced. |
| The host admission assertion should return an ordinary submit rejection (Grok, desktop-shell-04) | Declined after tracing the caller. Authorization or malformed input raises a typed service error. Converting it into a generic submit rejection would make the display layer offer a retryable not-admitted response. The named assertion keeps the existing error semantics. |
| Separate fork and upstream manifest copies have identical bytes (Opus, fork-01) | Verified by byte comparison. Retained the manifest copies as separate archive provenance records and documented that the fork preserves the manifest and package version. |
| Installed React manifest comparison is hidden inside the generic upstream inventory loop (Opus, fork-01) | Verified. Moved it next to the other installed React assertions and kept the provenance loop uniform. |
| Rebuild recipe is manual and checked-in hashes alone do not establish artifact/input equivalence (Opus, Sol, Grok, fork-01) | Verified the input/retained-archive gap and that upstream preparation strips build-only dependencies. Added and ran an isolated rebuild verifier using the pinned source, patch hashes, lock, Node, npm and Prettier. It reproduced the existing archive exactly. Kept the immutable approved artifact instead of rewriting it to embed additional metadata. |
| Installed Zod gate omits the Web Core schema converter (Sol, fork-01) | Verified. Resolve Zod from the installed converter as well as Core, React renderer and desktop. All use the same 3.25.76 resolution. |
| Historic action records retain metadata bytes across compaction (Opus, host-01) | Intentional replay evidence with a hard global metadata byte ceiling. The entry quota charges active or unresolved work. Deleting old terminal records could strand recovery of an admitted action whose response was lost. Kept the existing compaction policy. |
| Tombstone reservation amount is computed independently in SQL and TypeScript (Opus, Sol, host-01) | Verified. The payload cap and tombstone reserve coefficients now have one definition and both SQL totals use the same expression. The capacity tests exercise tombstoning near the limit. |
| Action reservation stores a generic submit result even though only receipts are persisted (Opus, host-01) | Verified. Save and bind a receipt only. Pre-admission rejection remains a retryable reservation with no receipt, and the stored result path rejects an unexpected non-receipt value. |
| Action path uses both storage refusals and service request errors (Opus, host-01) | Declined a cross-layer exception migration. The store reports structured quota and scope refusals. The service boundary maps them into the same typed response vocabulary as action validation errors. Existing tests check those outcomes. |
| Retired CLI commands keep unused flags and recompute the command name (Opus, host-01) | Removed the duplicate command-name expression. Retained recognized former flags so the retired commands can return the explicit retirement diagnostic. |
| Byte budget doubles as JSON node count (Opus, host-01) | Verified. The offline decoder and wire publication parser share a named node-count limit. The existing numeric limits and wire output were preserved. |
| Admission fence re-encodes a reserved action (Sol, host-01) | Verified. Encode and validate once when creating the reservation. At each later admission attempt, recheck service authority and the immutable current publication revision. Receipt recovery still precedes potential re-admission. |
| Each page kind builds separate size-estimate and returned page shapes (Sol, host-01) | Verified. Each branch uses one local page constructor for byte accounting and returned wire shape. Final parser validation remains in place. |
| Display sequence could rewind or leave a partial revision on crash (Grok, host-01) | Rejected against the only save caller. The next sequence is computed and committed with the revision, surface and receipt in one immediate SQLite transaction. Replays leave it unchanged and a refused publication rolls back. Restored the class-level transaction documentation. |
| Republishing or removing a previously deleted ID can bypass accounting (Grok, host-01) | Rejected. The store rejects a retired ID before reaching save. The real store test exercises removal, restart and rejected republishing. The shared reservation formula preserves the live and tombstone accounting. |

The shared catalog changes passed the full repository verification with Node 24.22.3 and npm 11.19.1. The focused contract, SDK and browser test set passed 43 cases. The full rerun passed 5,016 tests with 20 skipped and zero failures. Protocol conformance and whitespace checks passed.


The browser and display checkpoint passed 10 focused browser and client tests, 7 appearance and display tests, and 29 display and native relay tests. The full command set passed with 5,018 tests passing, 20 skipped and zero failures. Screenshot fixture selection still captures the same successful checkpoints. Fresh Linux arm64 pixel comparison remains platform-limited.


The transport naming and palette and window fixture cleanup passed 103 focused cases and three additional archived-data and window recovery checks. Full verification passed again with 5,018 passing, 20 skipped and zero failures. The native relay cleanup changes local names and diagnostics. Wire formats and the Rust request decoder retain their qualified shape.


The interaction lifecycle and shell cleanup passed 13 focused renderer and protocol cases. The synthetic fallback passed publication validation and failed A2UI payload validation as intended. Full verification passed with 5,019 passing tests, 20 skipped and zero failures. The archived export feedback now follows the same ordering as other Settings feedback.


The storage and transport checkpoint passed 30 focused native relay and display cases, the controller admission regression, and the full command set with 5,021 passing tests, 20 skipped and zero failures. The full run exercised the delayed archive-feedback browser case and the real host action path. The native relay test retains ready display state across a failed appearance report and retires the report when its delivery envelope changes.


The first host and pin changes passed 61 focused host, SDK and protocol cases. Full verification passed with 5,021 passing tests, 20 skipped and zero failures. `node vendor/a2ui/verify-rebuild.mjs` against the pinned upstream source archive independently reproduced SHA-256 `5d203e8095b69e22bc47696473576c4f4d54ada82316effb1b39e9d431a89df7`. The installed SDK check confirmed the converter, renderer and core all resolve the desktop Zod 3.25.76 copy.
