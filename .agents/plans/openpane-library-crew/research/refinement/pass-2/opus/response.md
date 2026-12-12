# Focused follow-up: revised selected design

## Prior failure modes: closure check

These items are closed in the snapshot:

- **Stable per-turn context.** 06 binds the attach-time hint and preserves checkpoint identity. Revision, epoch and hash data move to `ui context`.
- **Bounded discovery and staging.** 06 caps the run at 11 of 16 calls and uses 8 KiB chunks. Exact-cap fixtures are required, and a projection fallback exists if discovery does not fit.
- **C3/C4 and native release sequencing.** The handoff is defined by 05/06/09, the C5 upstream-fix loop and O3a's independent Mac smoke. H1 has no cycle.
- **Fixed phase-0 hash.** 05 requires a real `ShellArtifactV1` digest, never null or "latest".
- **Rust streaming transport.** 03 and 07 define typed routes, abort, backpressure and no redirects.
- **Closed browser module.** 03 requires one closed ESM module, verified before import via Blob URL. It does not depend on WebCrypto or a Service Worker, and the insecure-context Spark run is required.
- **Two signatures.** 03 separates the release key from the selection key and freezes the encodings in O3a. It honestly states that a compromised origin is not an independent root.
- **Generation-fenced output and atomic projection.** 06 covers this, and 09 has a stop rule if the transaction cannot be shared.
- **Durable A2UI UUID mapping.** 04 persists the map before dispatch and does not advertise actions before C4a.
- **Refresh generation in feed and ACK identity.** Covered in 03.
- **Shared engine.** Crew Postgres implements the shell-server port rather than a second engine.
- **Overlay bootstrap.** 04 dispatches `/ui` before bearer auth, checks Host/Origin, and keeps tokens out of JS.
- **Live budget.** 08 allows at most five successful turns plus one diagnostic retry.
- **Docs-only closure.** Covered in 09.

User requirements remain covered as decided:

- A then D architecture.
- Four packages, distributed as tarballs plus a pin.
- #148 reworked, not merged as-is, with stated coexistence and ordering.
- Native per-chat Tauri windows, with an honest browser inline fallback.
- Trust boundary handled through hashes, signatures and rollback by hash.
- Spark live testing plus real Mac testing, using the wrapper without printing secrets.
- Option B and iOS deferred.
- RN iOS stub retired, `--ssh` launcher kept, pairing unchanged.
- No users, compatibility or feature flags.
- IaC parity stated as conditional.
- CI repair excluded and gated on Matt.
- Stacked packages with effort estimates; the 38–65 day total matches the row sums.
- Open questions for Matt are labelled.

## Remaining material findings

### 1. Recovery epoch is missing from the signed, ordered revision identity

**Evidence.** In 03, `UiRevisionV1` contains profile, sequence, hashes and contract versions. The selection signature covers hashes, sequence and profile. Reads, notifications and ACKs carry sequence plus delivery generation. However, 04 says "Persist recovery generation separately. Restore after database recovery fences old epochs." 03 also forbids sequences from decreasing.

**Failure mode.** A Postgres restore can rewind the profile sequence. A native client whose last healthy state is a higher pre-restore sequence would have two outcomes:
- It either refuses the restored server's newer selections as stale and remains stuck.
- Or it accepts a re-issued sequence N that names different content, while both copies of N carry valid signatures.

Late ACKs from the pre-restore cohort could then mark post-restore delivery healthy. This contradicts 03's rule that late ACKs from another incarnation cannot mark current delivery healthy, and 04's restore-fencing acceptance.

**Correction.** Add `recoveryEpoch` to `UiRevisionV1`, its signed canonical form, feed cursors and ACK identity. Clients order revisions by `(recoveryEpoch, sequence)`. On an epoch advance, a client resets from the authoritative snapshot and keeps its last-healthy bytes only as a local recovery option. Add a restore fixture covering this case.

**Owner:** O3a format freeze, and C2a for the Postgres adapter.

### 2. React↔shell type dependency conflicts with O2b→O3a ordering

**Evidence.**
- 03 says "React may import core and shell types but shell never imports React."
- 02 and 09 make O2b, the React extraction including window coordination and the experience application port, a prerequisite of O3a, which creates `@openpane/shell`.
- 03 says React receives verified experiences "through the loader/UI port". Both `NativeBridgeV1.openWindow` and `ShellTransport` are shell-owned.

**Failure mode.** O2b cannot type its window, transport or verified-experience ports against a package that does not exist yet. Two outcomes follow:
- React defines duplicate port types that shell later re-declares, which drift and fail the "one documented entry" consumer check.
- Or O2b must be reopened after O3a, which breaks the stated one-review-per-concern ordering.

**Correction.** Pick one ownership rule and state it in 02 and 03.
- **Recommended:** freeze the `WindowPort`, `ShellTransport`, `NativeBridgeV1` and `VerifiedExperience` interface types in `@openpane/core` during O2a. Shell implements them, and React consumes them from core, so React never imports shell.
- **Alternative:** move bridge and transport types into O2a's frozen contract set and reconcile both packages only at O4.

**Owner:** O2a/O3a OpenPane maintainer.

### 3. The live-run budget does not cover the Spark-partial-then-joined path

**Evidence.**
- 08 says: "If a Mac cannot connect during that run, Spark evidence remains partial; do the joined live journey later."
- The budget is defined as a single "Joined-run budget" of at most five turns plus one retry.
- C4b says live acceptance is "deferred to Q1's one recorded budget", and C5 says Q1 repeats the joined journey within "its recorded budget".

**Failure mode.** A Spark-only run followed by a later joined run spends roughly twice the stated cap, with no recorded authority for the second run. This contradicts "keep live calls small" and "stop after a failed prerequisite".

**Correction.** Choose one of two rules and state it in 08:
- Do not start paid turns until the Mac is connected to the Spark gateway, keeping a single joined run.
- Or define an explicit total cap across both runs. For example, a Spark-only run may use at most the AIM turn plus the unrelated restyle, and these count against the same total. The later joined run gets only the remaining budget.

**Owner:** Q1 plan text.

### Minor consistency fix (non-blocking)

In 09, the C5 prerequisite says "O3 native pin", while 07 says "qualified O4 native pin". Pins exist only from O4, so change the 09 row to O4.

## External gates that remain (not design defects)

H1 through H4 are correctly modelled as blocking with exact unblock evidence:
- H1: qualified four-package pin.
- H2: merged #148 rework.
- H3: Matt-authorized Crew CI repair.
- H4: Mac access for the O3a smoke and the joined Q1 run.

Custom-scheme module, CSP and storage qualification on macOS remains unproven by design, with a stop-and-review rule. No planned test, build or live turn has run. Nothing in this review asserts otherwise.

After findings 1–3 are corrected, the snapshot has no remaining material design contradictions.
