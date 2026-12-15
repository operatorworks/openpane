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
