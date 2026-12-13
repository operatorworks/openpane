# Review: a2ui-shared-format implementation plan

## Coverage map

| Requirement | Plan location | Acceptance criterion | Gap |
|---|---|---|---|
| 1. DTCG tokens, source-of-truth decision, pipeline, drift check, Flutter notes | WP1 | `tokens:check` in verify; builtin values unchanged; import/recovery tests | Existing value format not cited (F8) |
| 1. Native output and RN consumption | WP1, handoff | `npm run check --workspace=@openpane/ios` | — |
| 2. Catalog: components, props, bindings, actions, a11y, tokens-only styling, unknown handling, versioned URI | WP2 | `tests/protocol/a2ui.test.mjs`, negative fixtures | Action shape underspecified (F2) |
| 2. React-free location and conformance fixtures | WP2 | Copyable without a React import | Host concepts leak into fixtures (F9) |
| 3. Host → AG-UI → React path, emission API, validation on both sides, invalid surfacing | WP3, WP4 | CLI-to-SQLite-to-page identity tests | Transcript placement (F3); native-stream events (F5) |
| 3. Streaming updates, replay/history | WP3, WP4 | Reload/reconnect/restart tests | Ordering against transcript undefined (F3) |
| 3. Vendor AG-UI sufficiency or bump | WP3 | Encode/decode activity fixture with packed core | — |
| 3. Reuse ui-primitives through custom mapping | WP4 | Component mapping list | — |
| 3. npm pins, license, provenance | WP4 | `vendor/a2ui/` record | Zod resolution unchecked (F7) |
| 4. MCP Apps policy plus minimal hook, justified | WP5, WP-F3 | "MCP App unavailable" test | — |
| 5. Linux screenshots: pinned browser and fonts, light/dark, reduced motion, baseline workflow, CI | WP4 | `a2ui:screenshots`, verify.yml job | Baselines cannot be bootstrapped (F1) |
| 6. Verbatim decisions in AGENTS.md and a decisions doc | WP5 | Doc text | — |
| 6. Update contradicting docs | WP5 | Listed docs | — |
| 6. Disposition of each existing declarative format | WP5 table | Refusal/fallback tests | — |
| 6. Removal follow-ups | Handoff WP-F1/F2/F3 | — | — |
| 6. Manual hub step with exact text | Overview, handoff | — | Original sentence not quoted (F10) |
| Open questions classified blocking or non-blocking | — | — | **Missing** (F4) |
| Status Ready, application context not blocking | Overview | — | **Status: Blocked, stale text** (F4) |
| No IaC, flags, pairing, other repos | Overview, handoff | Handoff checklist | — |
| Handoff rules: branch, seats, no Fable/Astra, no PR or merge, no hub edits, no secrets | 06 | — | Push policy unstated (F1) |
| research/ decision, proposals, refinement, dispositions | Referenced only | — | Not in packet; presence unverifiable |

## Findings

### F1 — Blocking — Screenshot baselines cannot be produced on the branch (WP4, 06 handoff)

**Evidence.** Baselines come only from a `workflow_dispatch` job on Linux arm64 in the pinned container. GitHub only dispatches a `workflow_dispatch` workflow if the workflow file exists on the default branch. This branch adds the job, so it cannot be dispatched before merge. The handoff still requires `npm run a2ui:screenshots` to pass before the gauntlet. The comparison job in verify.yml will also fail on the PR because no baselines are committed. The packet does not show the implementer's host architecture or whether Docker is available. The handoff never says whether the implementer may push.

**Failure mode.** The implementer either:
- generates baselines on a non-pinned host, which violates "pinned capture environment only", or
- loops on a red gate, or
- weakens the comparator.

**Correction.**
- Add a missing-baseline bootstrap. When a baseline is absent, the comparison job fails with the code `missing-baseline` and uploads candidate PNGs and metadata as artifacts on the branch's push/PR run. Keep the dispatch job for later updates.
- Allow local generation only when the host is linux/arm64 with the pinned image digest available (`docker run` with the same digest).
- Otherwise the handoff records "screenshots: blocked on baseline bootstrap" as an explicit, non-hidden outcome, and Op copies the reviewed artifacts after pushing.
- State whether the implementer pushes.

### F2 — Blocking — The action interface cannot be implemented as written (WP2 table, WP3 action admission)

**Evidence.**
- Only Button carries `action.event`. ListItem has no action, so no component can emit `select`.
- `submit` "collects a fixed value binding from a declared /form field", but Button has no prop naming that field.
- WP3 says "derive select context server-side" and "accept only the declared bounded local field value". Both depend on declarations the schema never defines.

**Failure mode.** The implementer invents props such as `action.context` (which WP2 forbids as arbitrary), or the two validators disagree, or the host trusts client-supplied context.

**Correction.** Define both in the schema.
- `Button.action = {"event":{"name":"submit","field":"/form/<name>"}}`. `field` must reference a TextField binding on the same surface.
- `{"event":{"name":"select"}}` is valid only when the Button is a descendant of a ListItem. The host derives `itemId` as that ListItem's component ID.
- Add positive and negative fixtures for each rule, and have the WP3 admission tests cite them.

### F3 — Blocking — Inline transcript placement and replay order are undefined (WP3, WP4)

**Evidence.** Surfaces live in the display channel with an "immutable first publication position", which is a display-sequence position. WP4 renders them "inside the default transcript after text/activity", yet WP3 avoids `packages/client` conversation reducers and provider journaling. Nothing ties a display position to a transcript message or turn.

**Failure mode.** Surfaces pile up at the bottom, or interleave differently after a reload or restart. The history requirement fails silently.

**Correction.**
- At first publication, the host records a transcript anchor from server state: the active turn ID, or the last durable transcript entry ID for the exact scope.
- It is stored with the surface and exposed through the page DTO.
- The desktop renders the surface after its anchor and falls back to the end when the anchor is unknown.
- Add a reload test that asserts identical interleaving before and after restart.

### F4 — Blocking — Overview status, gates and open questions are missing (00-overview)

**Evidence.**
- The overview says "Status: Blocked … Panel selection and refinement are in progress."
- The handoff says "verify any blocking gates in the overview", but the overview has no gate list.
- There is no open-questions section, although the request requires each question to be classified as blocking or non-blocking.

**Failure mode.** The implementer halts on "Blocked", or treats the probe gates as optional.

**Correction.**
- Set Status to Ready and remove the stale sentence.
- Add a "Gates" list:
  - SDK catalog and snapshot smoke (F6)
  - AG-UI encode/decode of the envelope
  - baseline bootstrap (F1)
- Add "Open questions", marked non-blocking with recorded assumptions:
  - the Datadog retirement window
  - the hub mirror timing
  - the asset inventory contents

### F5 — Improvement — AG-UI carriage is nominal, and native activity events are unhandled (WP3)

**Evidence.** The request asks for A2UI "carried over AG-UI in conversations". The design uses an AG-UI event envelope inside the display relay. The provider run stream is untouched. The plan does not say what happens if a provider or adapter emits `ACTIVITY_SNAPSHOT`/`a2ui-surface` in the run stream.

**Failure mode.** An unvalidated second path renders content, or the event is dropped with no diagnostic.

**Correction.**
- Record the deviation and its rationale in `ui-format-decisions.md`: host validation, durable paging, and no provider changes.
- In the client conversation path, drop run-stream `a2ui-surface` activities, emit a diagnostic, and add a test for it.
- List native run-stream carriage as a follow-up.

### F6 — Improvement — The SDK install and smoke gate is sequenced after work that depends on it (WP3 prerequisite vs WP4)

**Evidence.** WP3 requires the "installed-package smoke test", but the pins are only added in WP4. The WP2 drift test uses "both validators", and the web_core runtime schemas also arrive in WP4. The "replace snapshot without remount" behavior is only probed in WP4.

**Correction.** Add a short WP2b, run before WP3:
- pin the packages
- check `vendor/a2ui/` provenance
- register a two-component catalog
- run the inline create, binding update and full-snapshot replace smoke under jsdom

Record whether a snapshot can be replaced without a remount. WP4 then consumes that recorded result.

### F7 — Improvement — Zod resolution under workspace hoisting is unchecked (WP4)

**Evidence.** The plan pins `zod@3.25.76` in desktop "preserving distinct versions elsewhere". If `@a2ui/web_core` or `@a2ui/react` is hoisted to the root `node_modules`, it resolves the root zod instead.

**Correction.** Add a check that resolves `zod` from the web_core and react package directories and asserts 3.25.76. Also assert a single React copy, and include this in the WP2b smoke.

### F8 — Improvement — Palette value profile and legacy recovery are underspecified (WP1)

**Evidence.**
- The profile requires alpha = 1 and 8-bit quantization. The packet does not show that all 24 current values are opaque 6-digit hex.
- The plan says "leave legacy bytes recoverable via the existing recovery affordance" while having "no v1 reader".

**Failure mode.** A translucent role, for example a border, fails the profile. Or the implementer quietly adds a v1 parser to make recovery work.

**Correction.**
- WP1 first asserts that the current palettes are opaque 6-digit hex. If not, stop and widen the profile to allow alpha.
- Define recovery as raw-byte export of the old store record with no parsing.
- Make `color-tokens.ts` re-export the generated maps so that existing `palettes` imports (for example in `ConversationView.tsx`) keep working.

### F9 — Improvement — Portable fixtures mix in host semantics (WP2)

**Evidence.** The negative fixtures include "wrong revisions". Expected revision is an OpenPane host concept, not A2UI.

**Failure mode.** The Flutter chunk inherits fixtures it cannot express.

**Correction.**
- Split the fixtures into `fixtures/renderer/`, which is portable, and `fixtures/host-ingress/`, which covers revisions, caps and scope.
- The README states that only `renderer/` is the cross-renderer contract.

### F10 — Improvement — Verification commands and the observability sink are partly unverified (WP3, WP4, handoff)

**Evidence.**
- `npm run desktop:build` does not appear among the cited root scripts.
- `cargo test` is conditional on "if native wire changes", but WP3 adds a `display-action` request through the Tauri route.
- "emit counts labeled by rejection category" names no existing sink.
- "If using Ajv" leaves the client validator undecided under the desktop CSP.

**Correction.**
- Confirm `desktop:build` against `package.json`, or replace it with the real script.
- Make `cargo test` mandatory unless the relay is shown to be opaque.
- Route the rejection counts to the existing host diagnostics/log path. Do not add new telemetry.
- Decide on Ajv 8.20.0 standalone validators generated at build time, covered by `tokens:check`-style drift checking.

### F11 — Improvement — Byte caps vs existing display budgets (WP3)

**Evidence.** The plan sets a 64 KiB normalized snapshot cap "keeping existing display byte budgets", but never states those budgets. The AG-UI envelope adds overhead on top of the snapshot.

**Correction.**
- Cite the existing per-publication limit and set the A2UI cap at or below it after envelope overhead.
- Add a boundary test at exactly the cap and one byte over.
- State that tombstones for deleted surfaces count against a bounded per-conversation limit.

### F12 — Improvement — Hub replacement sentence is reconstructed, not diffed (06 handoff)

**Evidence.** The plan gives the new "Do not revive …" sentence but does not quote the original from hub line 55. Matt cannot tell whether any prohibited item was dropped.

**Correction.** Quote the original sentence verbatim beside its replacement. Mark the only intended change: scoping the DSL prohibition to app/shell and appending the A2UI clause.
