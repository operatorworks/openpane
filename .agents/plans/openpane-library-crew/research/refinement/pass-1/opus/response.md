# Review: OpenPane library consumed by Crew

The A→D architecture can satisfy every hard constraint. I see no need for a different architecture. Six findings would make an implementing agent fail or stall. Five improvements close real gaps in ownership, security or evidence. All corrections fit inside the existing package structure.

## Blocking findings

**B1. The per-turn `<openpane-ui>` hint can reset the conversation on every turn.**
- **Location:** 06 C4, the "fresh `<openpane-ui>` context item" each turn.
- **Evidence:** In `codex.ts:76`, trusted instructions are built from policy plus `input.context`. Per `trusted-application-context.md:27-31`, checkpoints bind context and version, and "Rotation creates a fresh engine-native session; old transcripts are **not** summarized." Nothing in the packet shows a per-turn hidden input channel in the trusted lane.
- **Failure mode:** An agent puts the hint into `ContextSnapshot`. Each turn then rotates the session, wipes chat history, and may hit missing/mismatched restoration failures.
- **Correction:**
  - Keep the hint stable per conversation. Scope and dispatcher prefix are invariant, so they can live in one context version set at attach time.
  - Keep revision, hashes and epoch in `ui context` read results only.
  - If the hint truly must be per-turn, C4a must first prove the trusted runner has a non-canonical per-turn input slot that does not change context version. Otherwise stop.
  - Add an acceptance test: two consecutive UI turns, the second recalls the first, and generation/version are unchanged.

**B2. There is no proof the authoring loop fits the trusted lane's limits.**
- **Location:** 06, staging and discovery paragraphs.
- **Evidence:** Limits are 16 calls per request, 64 KiB per result, 16 KiB per argument, 170 s per turn. The required reads are context, experience schema and display schema. Schema sizes are not measured anywhere in the packet. The AIM seed alone is about 3 chunks after base64. Apply and status/wait add more calls.
- **Failure mode:**
  - Schema results exceed 64 KiB and need paging.
  - Read pages plus reading the seed plus writing it back plus apply/wait exceed 16 calls.
  - The live AIM turn dies mid-authoring after paid calls.
- **Correction:**
  - In C4b, measure serialized sizes of context and both schemas at the O1 head.
  - Add a budget table to 06 with a margin target, e.g. ≤11 of 16 calls.
  - Add a general `experience stage --from-example <name>` server-side copy into the staging directory. The agent then edits and applies it. This is generic, not a keyword trigger, and avoids a read-then-rewrite round trip.
  - Enforce "schema read" as all pages read, not first page only.
  - Add fixture tests at the exact cap.

**B3. The native app's transport to the gateway is undefined and conflicts with the Origin policy.**
- **Location:** 04 ("browser uses same-origin app endpoints"; reject untrusted Origin), 07 C5/C6 (stable app-owned origin), 03 (bridge limited to keychain/notify/openWindow/share).
- **Evidence:** C5 embeds the payload and C6 serves from an app-owned custom origin. Crew API, SSE and AG-UI calls from that origin to the overlay gateway are cross-origin, and likely mixed-content (custom scheme → `http://`) in WKWebView. No CORS allowlist, proxy or bridge method is specified.
- **Failure mode:** The Mac client either cannot reach Crew, or the agent loosens Origin checks or adds a wildcard. That weakens 04's write-protection rule.
- **Correction:** Choose one design in O3a and freeze it in `NativeBridgeV1` or the loader ABI:
  - (a) a Rust-side proxy under the app origin, limited to the fixed gateway endpoint from validated app config, including streaming; or
  - (b) an exact app-origin CORS allowlist plus HTTPS on the overlay.

  Add the matching Mac acceptance items: send, observe, reconnect and SSE from the native window.

**B4. The Mac probe is required in O3, but the plan's Mac access only starts at C5.**
- **Location:** 03 ("Mac probe in O3/O7 must qualify…"), 09 H4 row (C5/C6/Q1 only).
- **Evidence:** There is no O7 package. The native loader design (custom protocol MIME, module imports, CSP, storage origin) is frozen into the O4 pinned artifact before any Mac run.
- **Failure mode:** The stop condition ("if it cannot, stop and review") is hit at C5/C6, after release and Crew adoption. That forces an O-side re-release and a pin-bump cascade.
- **Correction:**
  - Rename the probe to O3a.
  - Make a Mac smoke of OpenPane's reference Tauri app, consuming the extracted crate and custom-protocol loader, an O3a acceptance item.
  - Extend H4 to cover O3a.
  - O4 must not freeze until that probe passes.

**B5. The browser verified loader needs a secure context that the plan never establishes.**
- **Location:** 03 browser loader, C6.
- **Evidence:** Verify-before-execute in a browser needs one of: WebCrypto (`crypto.subtle`), a Service Worker, or import-map integrity. The first two require a secure context. The plan never says the overlay gateway is HTTPS, and 09 defers TLS/listener infrastructure.
- **Failure mode:** Over plain-HTTP overlay addresses `crypto.subtle` is undefined. The agent ships check-after-import or drops verification.
- **Correction:**
  - O3a picks one: HTTPS on the overlay, which pulls the Terraform/Pulumi Go parity rule in if it is infrastructure; or a bundled JS SHA-256/Ed25519 plus import-map integrity, with no Service Worker dependency.
  - Spark browser acceptance proves which path is active.

**B6. Internal ID and prerequisite contradictions would stall or misorder work.**
- **Location:** 02 C1, 09 C1, 04 C2, 09 C2a.
- **Evidence:**
  - 02 says C1 needs "O2's archives; O3 … before final adoption." 09 says C1 needs the merged O4.
  - 04 lists the CI repair as a C2 prerequisite. 09 and H3 make it gate only Q1.
  - The C5 row says "Crew + OpenPane" without a PR boundary.
- **Failure mode:** C2 is blocked on Matt's CI go-ahead. Crew work cannot overlap with OpenPane merges at all. A Mac-found native fix has no defined PR route.
- **Correction:**
  - Make 09 canonical; CI repair gates Q1 only.
  - Allow Crew C1–C4 on a recorded candidate pin built from frozen, unmerged OpenPane heads. Swap to the merged O4 pin in a dedicated pin-bump PR before C5 qualification.
  - Define "OpenPane patch release → Crew pin-bump PR" as the standard loop for native fixes.
  - Split C5 into an optional OpenPane native-fix PR and the Crew C5 PR.

## Improvements

**I1. Shared CLI/dispatcher and display-store logic have no owning package.**
- **Location:** 03, 04, 06.
- **Evidence:** The argv parser lives in app code (`apps/host/src/ui-cli.ts`). `UiDisplayStore` is app SQLite. 06 requires the CLI and dispatcher to "parse into the same typed request/service." 04 says Crew "ports" display behavior. `--directory` assumes a real filesystem.
- **Failure mode:** Crew reimplements parsing and display semantics, and they drift.
- **Correction:** O3b exports from `@openpane/shell-server`:
  - the argv→typed request codec;
  - display/experience service semantics behind storage and directory-source ports;
  - the conformance suite.

  Crew supplies Postgres and virtual-staging adapters only.

**I2. Trusted-lane chats drop the member's identity, so the buddy list misrepresents who you are talking to.**
- **Location:** 05, 06.
- **Evidence:** `codex.ts:76` (generic trusted instructions) vs `codex.ts:363` (member `projectContext`). Per-member identity is not carried anywhere.
- **Failure mode:** "Buddies" derived from real agents all answer as the same generic assistant.
- **Correction:** The C4a attach step writes member identity and `projectContext` into the stable context snapshot (bounded to 64 KiB), alongside B1's hint. Test that two buddies produce member-specific instructions.

**I3. DNS rebinding and cross-origin reads are not covered.**
- **Location:** 04.
- **Evidence:** There are no bearer tokens on `/ui`; trust is the overlay plus Origin checks on writes only. A public page in Matt's browser can rebind to the overlay address and read transcripts or the SSE stream.
- **Correction:**
  - Add a `Host` allowlist for all `/ui` routes.
  - Check Origin on all non-immutable reads, SSE and WebSocket upgrades.
  - Add fixture tests for a rebound Host.

**I4. The signature adds nothing about who released executable code.**
- **Location:** 03.
- **Evidence:** The gateway signs every revision automatically, including agent applies, with a single online key. "Owner release controls executable code" is not enforced cryptographically.
- **Correction:**
  - Sign `ShellArtifactV1` with an owner release key used only in the owner's build path.
  - The gateway manifest key signs selections.
  - Loaders require a release signature on any referenced shell hash.
  - This is still no device keys or pairing. If declined, state explicitly that signing is integrity-only.

**I5. The native crate's dependency closure is unpinned.**
- **Location:** 02/07.
- **Evidence:** Only a "native source checksum" is pinned. Crate dependency versions (Tauri and others) must resolve compatibly in Crew's standalone `apps/desktop` `Cargo.lock`.
- **Correction:**
  - Ship the crate's `Cargo.toml` and a reference lock.
  - Pin the Tauri/Rust versions in the shell artifact's `pin.json` contract.
  - The clean-consumer test includes a Cargo build from the unpacked tarball.

**I6. The requesting chat's in-flight turn during apply is untested.**
- **Location:** 07 acceptance.
- **Gap:** The chat containing the request is relocated into a native window when `chats: separate` commits, while its turn is still streaming.
- **Correction:** Add acceptance that the requesting conversation's reply, receipt and draft land once, in the relocated window.

**I7. It is unclear which process receives live credentials.**
- **Location:** 08 live procedure.
- **Evidence:** `"$LIVE_KEYS_WRAPPER" node tests/proof/openpane-aim.mts` gives credentials to the harness. The real turn executes in the gateway and worker processes.
- **Correction:**
  - The harness spawns the disposable gateway, workers and Codex runtime as its children, bound to the overlay interface for the Mac.
  - Clients and the browser never inherit the environment.
  - Make "the gateway resolved the credential via the existing profile resolver" a redacted evidence item.

**I8. Demo readiness is not stated per package, and runtime cross-feed ordering is unspecified.**
- **Location:** 09 table, 01 coexistence.
- **Gaps:**
  - The table has no demo-readiness column.
  - Nothing says whether the full demo journey is first possible at C5 (compiled) or only at C6.
  - Apply and A2UI publication within one turn travel on separate feeds with no ordering rule.
- **Correction:**
  - Add a demo-readiness column to the 09 table.
  - State the rule: surfaces must render valid under either revision, and no causal dependency on feed order.

**I9. Several required planning deliverables are absent from the packet.**
- **Gaps:**
  - The Crew README pointer is not described.
  - Author identity and the `plan/openpane-library-crew` push in both repos are not recorded.
  - "Spark" appears throughout the committed docs. Confirm it is not a private host name; otherwise use a portable identifier such as `LIVE_BACKEND`.
- **Correction:** Add these items to `snapshot.json` or the 09 checklist.

## Coverage

| Requirement | Plan location / acceptance | Status |
|---|---|---|
| A phase 0 → D; four packages | 02, 03, 07 C6 | Covered; B4, B5 |
| Tarballs + pin, Switchboard precedent, no sibling paths | 02 O4/C1 | Covered; B6, I5 |
| Gateway content-addressed shell bundles, thin browser and Tauri | 03, 04, 07 C6 | Covered; B3, B5 |
| Live apply → new revision adopted by every client | 03, 04 acceptance, 08 | Covered |
| Native per-chat windows, 2–3 real chats moved/tiled | 07 C5, 08 checklist | Covered; I2, I6 |
| No fake playback, manual activation or composites | 06, 08 checklist | Covered |
| #148 rework, coexistence, ordering | 01 O1 | PR ordering covered; runtime ordering in I8 |
| Read context and both schemas, exact scope/prefix | 06 | Covered; B1, B2 |
| Browser inline with honest notice | 05, 07 | Covered |
| CI dependency only, not repaired | 01 G0, H3 | Covered; B6 |
| `--ssh` kept, RN retired, pairing unchanged, auth-neutral | 02, 04, 09 O5 | Covered; I3 |
| Credentials protected; signing, hashes, rollback | 03 | Covered; I4 |
| Deferred B / iOS / Flutter; IaC parity | 00, 09 | Covered; B5 may trigger IaC parity |
| Spark live + `LIVE_KEYS_WRAPPER`, no secrets | 08 | Covered; I7 |
| Stack ordering, acceptance, effort, demo readiness | 09 | Demo-readiness column missing (I8) |
| Review gauntlet opus/sol/grok, no fable/astra, Matt merges | 08, 09 | Covered |
| Matt-only questions | 00 | Covered; H4 timing must extend to O3a (B4) |
| README pointer, commit/push, privacy scrub | — | Missing (I9) |
