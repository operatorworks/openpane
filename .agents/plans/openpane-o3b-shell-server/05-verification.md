# 05 — Verification and evidence

All commands in this document are future implementation gates unless explicitly recorded in research. Planning itself changes documentation only. Run heavy builds/tests on the Spark hardware class, in the implementation checkout. No remote machine identifier belongs in evidence. Do not install system packages or use privileged commands. Never use `pkill` or `killall`; stop only processes started by the test/session, using recorded PIDs and awaited exit. Keep raw scratch/logs in temporary storage and redact before committing summaries.

## Fast loop and contract gates

After implementation adds the proposed tests, run from repository root:

```sh
node scripts/check-toolchain.mjs
npm run build
npm run lint
node scripts/build-reference-shell.mjs --check
node --test packages/adapter-tests/tests/library-contracts.test.mjs packages/adapter-tests/tests/packages.test.mjs
node --test tests/host/shell-server-contracts.test.mjs tests/host/shell-server-service.test.mjs tests/host/shell-server-display.test.mjs tests/host/shell-server-recovery.test.mjs
node --test tests/host/ui-store.test.mjs tests/host/ui-display.test.mjs tests/host/ui-display-cli.test.mjs tests/host/ui-display-socket.test.mjs tests/host/ui-endpoint.test.mjs tests/host/ui-control.test.mjs tests/host/ui-wait-deadline.test.mjs
node --test tests/application/shell-server-recovery.test.mjs
node --test tests/desktop/shell/signed-format.test.mjs tests/desktop/shell/browser.test.mjs
node scripts/verify-library-packages.mjs
```

Retain `tests/host/ui-store.test.mjs` as the local facade regression suite even if its imports/fixtures change; it must exercise the new service. Proposed tests are not commands available at baseline. Wire all of them into `npm test`/verify. Record source SHA, archive hashes, toolchain and counts/refusal outcomes without content dumps.

Shared conformance matrix must cover:

| Requirement | Observable assertion |
| --- | --- |
| CAS/replay | Two independent adapter clients race same expected sequence; one winner. Exact retry after lost reply/restart returns same result; changed body/kind conflicts |
| Atomicity | Inject failure after each write and signer/commit boundary; head/result/cohort/outbox all commit or none; crash-staged bytes remain unselected |
| Watch | Snapshot/high-water and tail have no gap; refresh advances cursor at same sequence; restart, compacted cursor, slow consumer and abort have explicit outcomes |
| Paint/placement | Visible registered matching paint precedes painted ACK; hidden/departed/new incarnation and late placement never falsely mark health |
| Recovery/H5 | External E+1 plus older SQL produces signed reset; old larger-sequence manifest/cursor/action/ACK rejected; missing authority fails closed; draft/attachment remains |
| Retention | Selected/healthy/cached/pending refs survive prune; orphan staging collects; capacity cannot delete another scope; reserved builtin recovery works when full |
| Display | A2UI publication/tombstone/action reservation persists across restyle/restart/restore; replay never resends a command; exact scope and terminal fences remain |
| Closure | Four archives install offline outside checkout; every entry imports, public types compile, no Node in browser or private dependencies in published service |

## Real host and Spark browser integration

Create new `tests/host/shell-server-live.test.mjs` (real disposable local host, SQLite, socket and HTTP endpoints with existing recorded/fixture provider patterns from `tests/host/ui-control.test.mjs` and `ui-display-socket.test.mjs`). Create new `tests/library/shell-server-live-browser.mjs` using existing Playwright dependency and production browser build/launcher helpers from shell browser tests. These harnesses must start the real host composition, not call service internals instead of transport.

Define an opt-in real-network mode using environment `OPENPANE_TEST_ORIGIN` supplied privately. The harness must derive allowed origin/Host from trusted test configuration, never disable host/origin checks or broaden the production local listener. Default mode chooses an ephemeral local address internally and never logs it. A non-secure overlay run is only claimed when the actual configured environment reaches the tested listener through the private overlay; if the local-only host cannot serve that origin under current policy, record this as an open integration prerequisite rather than relax the launcher. Loopback browser evidence still closes the local service integration gate; O3a/O4 non-secure overlay delivery stays open separately.

Exact proposed commands on Spark:

```sh
node --test tests/host/shell-server-live.test.mjs
node tests/library/shell-server-live-browser.mjs
```

For the optional preconfigured overlay environment, the second command reads `OPENPANE_TEST_ORIGIN`; never put its value in argv or committed logs. It must not call providers or inherit provider credentials. Test two independent browser contexts with current real application/controller/composer, distinct document incarnations and a third hidden actor. Through the actual UI CLI prefix, read context, experience schema and display schema; publish an A2UI surface using exact scope; apply a bounded fixture experience; verify signed context, resource-ready paint and receipts. Make hidden visible, confirm its paint, refresh at same sequence/new generation, disconnect/reconnect, restart host, restore builtin and prune. Simulate a failed placement honestly; browser inline behavior is not native evidence.

Type unsent text and stage an attachment before apply; start IME composition, supersede candidate, end composition, and verify text/selection/attachment ownership. Restore an older UI DB through maintenance while retaining authority, reconnect the existing client, assert E+1 reset and retained draft. Assert no message submit occurred, no surface loss and no duplicate action. Disable WebCrypto and Service Worker before loader import as the existing packed consumer does. Capture only revision/hash/epoch/sequence/generation/cursor/receipt outcome and bounded timing. Logs and screenshots need a privacy scrub.

If browser dependency is missing, use the pinned browser installation procedure below; do not install Linux desktop system libraries to turn this into a Tauri run. The fixture browser harness must fail visibly on skipped required behavior rather than print success.

## Full local-first gate

```sh
node scripts/check-toolchain.mjs && npm ci && npm run setup:browser && npm run verify
```

`setup:browser` is the repository-required Chromium setup, run once where provisioned; it can request system dependency installation. Under this task's no-privilege rule, use preprovisioned dependencies; if setup cannot complete unprivileged, record the environment blocker and request provisioning outside this task. Do not bypass the check or run privileged package installation. Run the full gate before any later authorized push. This planning session authorizes no push/PR.

If implementation changes the AG-UI fork, additionally run `node scripts/verify-agui-fork.mjs`. If it changes A2UI rendering, additionally run `npm run build && npm run a2ui:screenshots` in the pinned Linux arm64 Playwright environment described by `tests/a2ui/README.md`. Storage-only changes still run display and real renderer regressions; they do not claim screenshot qualification automatically.

## Hardware-only open gates

macOS: open, not run here. Follow `docs/review/o3a-known-issues.md` and `docs/qualification/desktop-macos.md`. A real Mac must build unpacked shell native source and reference app with pinned Tauri closure, then exercise production windows/reservations/draft transfer/close-reopen/hidden child and the epoch-carrying relay. Existing commands: `cargo check --locked --manifest-path apps/desktop/src-tauri/Cargo.toml -j4`, `cargo test --locked --manifest-path apps/desktop/src-tauri/Cargo.toml -j4`, `npm run desktop:bundle`. The missing signed native loader/custom-protocol activation harness needs its own upstream integration and exact runnable smoke command before O4; these Cargo commands cannot prove it.

iOS: open/deferred; Linux Metro build is not Hermes runtime proof. No O3b iOS change is planned. If affected later, use the real Mac/Xcode/simulator procedure in the O3a known issues document. Do not remove its open status based on package tests.

O3b H5 storage proof is local. Crew C2a Postgres restore, O3a Mac loader, O4 artifact publication, C5/C6 native delivery and Q1 joined paid turns remain distinct gates. No paid/live provider run is necessary to validate this storage extraction.

## Refinement acceptance additions

- A read/watch while a write transaction is suspended and then rolled back observes only committed state; all reads use admission → connection order.
- Compaction/restart expires old ordinary apply/prune/display IDs/status, preserves reserved builtin exact replay, current surfaces and action reservations, and permits new request-epoch work.
- Fresh key/state provisioning runs default context/apply/refresh/restore without an enrollment step. Existing missing authority/key fails closed. Active authority plus missing DB refuses until explicit offline restore/reset advances before replacement.
- Crash after reset commit but before authority activation finishes exactly once; no extra reset/outbox or epoch and no authoring while recovering.
- Browser resource tampering tests alter canonical CSS and PNG bytes independently; neither activates or earns paint. Actual fetched fixed module/resources match signed descriptor.
- A display publication wakes a waiting state poll without a fake selection event. O3a transport type fixture and cancel/status/action projection pass.
- The exported conformance suite rejects a deliberately broken adapter dropping outbox writes; this negative control proves the suite detects its central invariant.

The portable-inflate scratch probe actually ran during planning: pako 2.1.0 UMD executed without Node globals, decoded 8,192 bytes from 32 compressed bytes with exact consumed count, and rejected a 1,024-byte output cap. It did not run Chromium or validate the complete PNG pipeline. Full app/build/runtime/restore tests remain proposed gates.

Additional exact implementation gates (after building):

```sh
node --test tests/host/ui-bundle.test.mjs tests/host/extensions/lifecycle.test.mjs tests/protocol/experience.test.mjs tests/application/experience-interaction.test.mjs tests/application/native-ui-recovery.test.mjs tests/application/native-ui-display.test.mjs
CARGO_TARGET_DIR=/tmp/openpane-o3b-cargo cargo check --locked --manifest-path packages/shell/native/Cargo.toml -j4
CARGO_TARGET_DIR=/tmp/openpane-o3b-cargo cargo test --locked --manifest-path packages/shell/native/Cargo.toml -j4
```

Use a task-owned unique CARGO_TARGET_DIR when concurrent sessions exist; do not delete another session's cache. Portable native ui_delivery tests prove floor ordering/schema parsing; desktop-feature broker compilation/runtime remain open on this environment. Add blocked-recheck action race, nested/escaped transaction, cold key/bootstrap, actual loaded-module hash, canonical bundle tamper and lower-counter native relay cases to S4 acceptance. All new browser/native data-flow tests must fail on an intentionally stale epoch, not merely mirror implementation helpers.

Final focused-review build/static-preview regression command:

```sh
node --test tests/customization/build/*.test.mjs tests/application/customization-preview.browser.test.mjs tests/application/frontend-capture.browser.test.mjs tests/desktop/shell/browser.test.mjs
```

Full npm test additionally runs all nine customization-built startBrowserHost suites listed in 04. Require both browser.html and index.html, literal dynamic import inlined into the selected module, valid descriptor on custom output and disconnected builtin mount with bootstrap 404. Real host mode must still refuse unverified resources and compare actual fetched module bytes to descriptor. Static preview success never qualifies Mac/native or signed server adoption.
