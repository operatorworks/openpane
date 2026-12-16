# O3b known issues and open qualification gates

## Display compaction requires intact history

- Severity: important (round 3 opus 3, remaining part).
- Path: packages/shell-server/src/sqlite/index.ts, display.compact.
- Description: scoped publication/receipt reads and metadata accounting now isolate malformed bodies, but global compaction still refuses if any retained display scope has damaged history or receipts.
- Reproduction: publish into two scopes, replace a publication or receipt body in the first with malformed JSON, and compact. The operation refuses atomically; the second scope can still read and publish, and selection, refresh and prune remain available. Covered by shell-server-round3-display.test.mjs.
- Why it is left: existing integrity assertions require global compaction to reject damaged retained publications. Skipping or deleting the damaged scope would weaken fail-closed behavior. The current storage contract exposes global compaction only.
- Suggested follow-up: design explicit scoped compaction with independently validated receipt/surface indexes, scoped accounting and atomic refusal within the requested scope. Preserve the original corrupted scope and its receipts for inspection.

## Startup fallback notice erased by executable reconciliation (resolved overlap)

- Severity: minor (round 3 opus 4; also reported as important within agy 1).
- Path: apps/host/src/ui-shell.ts.
- Description: the former ordinary startup select cleared the visible durable fallback damage notice during an installed executable upgrade. Reserved lifecycle reconciliation now preserves the notice as part of the important startup-capacity fix.
- Reproduction: damage previousHealthy while leaving the selected experience valid, reopen with a new signed installed executable, and read state.fault. The former result was null; shell-server-round3-startup.test.mjs now requires the fallback notice.
- Why it is left: this entry retains the confirmed minor finding for review accounting. The overlapping important finding required preserving the notice; no separate minor-only change was made. This issue is resolved, not an open software defect.
- Suggested follow-up: retain the startup notice regression when changing installed-build policy.

## Real Mac desktop build, runtime and native windows

- Severity: qualification gate.
- Path: apps/desktop.
- Description: real Mac desktop-feature build/runtime and native window behavior remain unqualified by portable tests.
- Reproduction: run the desktop build and exercise native windows, reservations, hidden children, close/reopen, attachment, IME and draft transfer on the target hardware.
- Why it is left: the target hardware/runtime is unavailable in this checkout.
- Suggested follow-up: complete the hardware acceptance run and retain its evidence.

## Signed native loader and custom-protocol harness

- Severity: qualification gate.
- Path: apps/desktop, packages/shell.
- Description: signed native loading and custom-protocol activation require their dedicated native harness.
- Reproduction: activate the signed artifact through the native loader and protocol on target hardware.
- Why it is left: portable host/browser tests cannot qualify native activation.
- Suggested follow-up: run the dedicated signed native harness.

## iOS runtime (deferred)

- Severity: deferred qualification gate.
- Path: apps/ios.
- Description: iOS simulator and Hermes runtime qualification remains deferred.
- Reproduction: build and run the signed recovery, delivery and interaction scenarios in the iOS runtime.
- Why it is left: iOS qualification is deferred outside this work package.
- Suggested follow-up: schedule the iOS runtime acceptance gate separately.

## Configured private overlay origin

- Severity: qualification gate.
- Path: apps/host.
- Description: a configured private overlay origin has not been qualified; local listener tests do not establish that result.
- Reproduction: provision the intended private overlay listener and run the browser integration suite against its matching configured origin.
- Why it is left: no provisioned overlay listener is available. Production origin admission stays restricted.
- Suggested follow-up: qualify the configured origin with the provisioned listener.

## Maintainability follow-up M1: retained journal organization and scan cost

- Severity: minor (maintainability opus 6, remaining part).
- Path: apps/host/src/ui-authority.ts.
- Confirmation: authority, fresh-journal creation and journal replacement each implement durable temporary-file replacement; every journal operation calls readJournal and validates the complete bounded file. The journal contract comment has been moved onto ShellActionJournalPort.
- Why it is left: extracting persistence and introducing cached indexes changes authority lifecycle and failure handling beyond this small-fix pass. The existing 64 MiB bound deliberately refuses admission rather than forgetting effects; repeated validation remains a bounded performance tradeoff, not permission to retire admissions.
- Suggested follow-up: isolate durable replacement and journal ownership with crash/ownership tests before considering indexes. Preserve external authority, definite-rejection retry claims and fail-closed uncertainty.

## Maintainability follow-up M2: unused display publication port

- Severity: minor (maintainability opus 9).
- Path: packages/shell-server/src/display/storage.ts, conformance.ts and adapters.
- Confirmation: DisplayStorageSnapshot.publication is called by storage conformance only; service reads use latest, after and snapshot.
- Why it is left: removing this public method also changes independent adapter qualification. It is separate from the corrected transaction access maps.
- Suggested follow-up: qualify retained history through after/snapshot/latest, then remove the unused port method and adapter exposure together. Keep internal receipt/history integrity checks.

## Maintainability follow-up M3: decode display CLI intents once

- Severity: important (maintainability agy 3); minor (maintainability sol 7).
- Path: packages/shell-server/src/argv.ts, apps/host/src/ui-cli.ts and ui-display-cli.ts.
- Confirmation: decodeUiArgv accepts missing publication IDs and nonnumeric expected revisions into the display intent. An instrumented stdin callback runs before runDisplayCli refuses the nonnumeric revision. The host also serializes and reparses the already decoded context and scope through an untyped flag bag. The unused requestEpochOf, checkRequestEpoch and sameBody exports have been removed.
- Why it is left: the complete remedy is a coordinated typed display-intent and transport change, rather than a second partial validation layer. Invalid input still refuses before any socket request or command admission, but can unnecessarily wait for stdin.
- Suggested follow-up: decode all required IDs, revisions and cursors into discriminated display intents in the shared decoder; pass context/scope directly, leaving body input with the host. Add missing-flag and no-stdin-before-refusal regressions.

## Maintainability follow-up M4: obsolete snapshot change projection

- Severity: minor (maintainability agy 8).
- Path: packages/core/src/ui-state.ts and packages/shell/src/ui-delivery.ts.
- Confirmation: UiClientSnapshot still requires change, while ShellUiClientSnapshot omits it; parseShellUiClientSnapshot inserts change: 0 only to satisfy its private projection parser and immediately strips it. No rendering consumer reads that counter.
- Why it is left: this is an independent shared projection-contract cleanup, outside the recovery and adapter fixes.
- Suggested follow-up: remove the obsolete field and synthetic parser shim together, preserving signed-context checks and wakeToken behavior.

## Maintainability follow-up M5: encode required request authority in types

- Severity: minor (maintainability agy 9).
- Path: apps/host/src/ui-protocol.ts and ui-service.ts.
- Confirmation: UiAuthorizedRequest makes authority optional for every variant, although parseUiRequest requires it for non-query operations and rejects extra query fields. The service retains its runtime missing-authority refusal.
- Why it is left: runtime parsing and admission remain fail-closed; the finding concerns compile-time invalid states and deserves a separate protocol type correction.
- Suggested follow-up: split query and authorized operation variants, with required ShellContext only for operations. Preserve parser rejection and all service authorization checks.
