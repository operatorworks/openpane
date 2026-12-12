# OpenPane library consumed by Crew

Status: Blocked — complete Crew adoption and demo qualification require the explicit handoffs below. Initial OpenPane work packages are defined and can start in a separately authorized implementation session. Implementation has not occurred. This branch contains planning documents only; no PRs, merges, releases or live Crew integration turns were performed. Only the required planning-panel inference ran.

## Application context

```json
{
  "application_context": {
    "has_active_users": false,
    "backward_compatibility_required": false,
    "feature_flags": "not-appropriate",
    "confirmation_digest": "c4a65ffbc3a39abd0323f1493d436b0a88c484195b46ac1beb65d1c719a4a32a",
    "confirmed_at": "2026-12-12T15:03:56Z"
  }
}
```

The user supplied these standing answers in the current request; `confirmed_at` records capture in this planning turn. No active users, backward compatibility or feature flags. Replace obsolete package/API surfaces after migrating repository callers; preserve actual drafts, receipts and conversation authority across live revisions because that is required product behavior, not a compatibility promise.

## Outcome and selected design

Crew owns a first-party browser and macOS Tauri application composed from OpenPane libraries. In its ordinary visible conversation, Matt asks “turn yourself into AOL Instant Messenger”; the real Crew agent reads UI discovery, authors/applies an experience, and the whole app becomes an AIM buddy list. Two or three actual chats open in separate native windows, send real turns, and can be moved/tiled. Every connected client adopts the selected UI revision; browsers stay honestly inline. No off-camera activation, fake playback or composited windows.

Execute Option A phase 0, then Option D. First extract `@openpane/core`, `@openpane/react`, `@openpane/shell` and `@openpane/shell-server`, distribute tarballs plus pin provenance, and prove a compiled first-party Crew client. Then Crew gateway serves versioned content-addressed executable shell bundles to thin browser/Tauri loaders. A signed manifest selects shell code and bounded visual experience hashes; agent `experience apply` produces a new desired UI revision without rebuilding code or resetting conversations. A2UI remains conversation-scoped data inside the themed app. New UI conversations use Crew's existing trusted application lane with canonical message projection; never two execution authorities for one conversation.

The selected base is the first-party trusted-conversation approach, chosen for explicit ownership, existing durable authorization/receipt machinery, package closure, and an independently useful phase-0 app. [Decision record](research/decision.md) compares all three proposals and explains adopted corrections/rejected alternatives. Proposals converge on the fixed architecture but differ materially on authoring-lane integration; they are not three different top-level product architectures.

## Target flow

```mermaid
flowchart LR
  Agent[Real Crew trusted agent turn] --> UI[Backend UI argv dispatcher]
  UI --> State[Crew Postgres selection / receipts / outbox]
  Release[Reviewed Crew shell build] --> Bundles[Immutable signed shell / experience assets]
  State --> Desired[Desired revision manifest]
  Bundles --> Desired
  Desired --> Browser[Browser verified loader]
  Desired --> Mac[Crew Tauri verified loader]
  Mac --> Windows[Buddy list + native chat windows]
  Browser --> API[Crew conversation / A2UI APIs]
  Mac --> API
  API --> Authority[One Crew execution lane per conversation]
```

## Findings that drive the work

Verified sources: OpenPane `739814af7147e6fb303003a593d72eecf0982fab`, Crew `9d6aea13f42ec101a850b5037344e893c977b6c0`; #148 fetched read-only at `789dc02fe97e77cbc9683f5ffd2daf4ab4907bb4`. Both working trees initially clean. All four supplied context files read in full; hashes and excerpts are in [research brief](research/brief.md).

- Main already has `examples/experiences/aim-classic/experience.json`: separate native chats, 600×660 native titlebar, agent/conversation Home and line transcript. `chat_windows.rs` has a durable editor/window reservation machine worth preserving.
- PR #148's `7bde5a4` rejects experience apply/refresh/prune and removes declarative assets. Rework the PR before extraction publication; never merge it as-is. Preserve its A2UI correctness work while restoring whole-app authoring and explicit dual discovery.
- Direct OpenPane Codex gets a per-turn CLI prefix and exact scope. Crew ordinary Codex cannot run that CLI as arbitrary shell. Trusted application execution is real but mutually exclusive with legacy member turns, and its output is buffered. Canonical transcript integration is required new work.
- Crew has no web UI on this baseline, and its SwiftUI Mac app has one WindowGroup. The demo is Crew's new first-party Tauri app; relabelling an OpenPane app is insufficient.
- Existing Crew integration CI has five stale tests/fixtures. Their repair waits on Matt's separate go-ahead and is excluded here. Full integration qualification cannot be waived.

Change type: substantial package extraction plus first-party app/backend integration and delivery model change. Affected areas: OpenPane packages/local host/React/native runtime/build/release/tests/docs; Crew gateway/Postgres/trusted output/client/workbench/Tauri/pins/tests/docs. No production code is changed by this plan.

## Fixed scope, boundaries and risks

Keep OpenPane name/repo and local `--ssh` launcher; retire its RN iOS stub. Keep Crew invitation pairing unchanged; library is auth-neutral and adds no pairing/device lists/credentials/revocation/attestation or validity deadlines. Private NetBird/Tailscale overlay and single owner are the trust boundary; provider credentials and backend owner tokens remain protected. Executable UI is full-trust code: hashing/signing does not make compromised owner code safe. Native bridge is bounded keychain/notify/openWindow/share, never arbitrary process/filesystem access.

Deferred: Option B native SwiftUI A2UI/CrewKit adoption, iOS WKWebView shell, Flutter, browser pop-outs/Linux Tauri port, frontend-tools executor and arbitrary agent-authored executable JS. Existing Apple apps are not rewritten. No IaC needed; any infrastructure introduced later requires Terraform and Pulumi Go parity. No active users/compatibility/flags; no product decision above is reopened.

Principal engineering gates: packed dependency closure; atomic trusted request/reply projection; compatible revision adoption during IME/editor handoff; verified pre-execution native loading/CSP at stable origin; live Spark evidence plus separate real Mac native evidence. Follow [03](03-shell-contract-and-trust.md) for failure/recovery/hash rollback; do not treat selection or a created WebView as painted/placed success.

## External handoffs and stop/go gates

Canonical proposed handoffs and exact acceptance contracts are in [09](09-execution-handoff.md). They are local planning requests, not filed tracker items or proof of acceptance.

| ID | Owner | Blocked work | Unblock evidence |
| --- | --- | --- | --- |
| H1 qualified four-package/native pin | OpenPane maintainer; Matt merges | Crew C1 onward | Merged source + retained archives/hash/integrity/notices + clean consumer report |
| H2 revised #148 | OpenPane maintainer; Matt merges | Extraction publication | Tested coexistence commit replacing retirement, merged PR |
| H3 baseline CI repair | Matt authorizes separate Crew work | Final integration/release Q1 | Separate repair commit and relevant green integration workflow |
| H4 Mac qualification | Matt coordinates environment | O3a/O4 early native smoke; C5/C6/Q1 native/demo gate | Frozen packaged Mac client against live Spark Crew, 2–3 native functioning chats and evidence |

Crew is the intended first consumer; it imports no OpenPane library today. Other languages/platforms are prospective only. No new repository requested. H1/H2 are ordered implementation outputs; H3/H4 require external owner action. Marking them blocking does not prevent independent OpenPane planning/work.

H5 is a technical contract-verification blocker owned by the OpenPane O2a/O3a maintainer and Crew C2a implementer, not a new Matt product decision: review and qualify the post-snapshot recoveryEpoch and early shell type-export corrections before format freeze/O4 publication. See 03, 04 and 09 for exact fixtures/unblock evidence.

## Open questions only Matt can answer

- **Blocking final integration:** when should the separately scoped Crew CI repair receive go-ahead? Do not perform it within these work packages.
- **Blocking Mac/demo qualification:** when is a Mac available for the early O3a native loader smoke and later joined packaged-client/live-Spark test? No remote access assumed.
- **Non-blocking implementation, before recording/publication:** narration/silent text, music, final end-card wording and external signing/notarization expectations if the demo build will be distributed beyond Matt's own Mac. Default rehearsal is local packaged build and typed request; no publication authorized.

All architecture, naming, distribution, local-launcher, pairing, RN and deferred-platform choices are already settled.

## Review coverage and snapshot

All three independent proposals completed through Opus/Claude CLI, Sol/Codex CLI and Grok/Cursor CLI. No usage-limit replacements. A PATH-scoped invocation selected an already installed genuine Cursor CLI after discovering the default command was a different executable; no login/config/install changes.

All three proposals, first constructive refinements and the single focused follow-up completed through their CLIs; no native replacements. Grok first refinement required one identical-packet timeout retry. The final reviewed packet SHA-256 is `5098c27a15b8a6fbbf07fbeb68306ae9830bcd3ff3a8a220544d6ed08c9193be`. [Snapshot receipt](research/refinement/snapshot.json) inventories the exact reviewed files and distinguishes final post-snapshot corrections; [dispositions](research/refinement/dispositions.md) record every finding. Those corrections add signed recoveryEpoch, freeze shell type contracts before React, and reconcile Q1-only live calls/phase-0 durable feeds. They were not rerun through another follow-up; H5 requires contract review/conformance before format publication. Planning status remains Blocked on the handoffs even when panel refinement completes. No implementation test has been passed or live behavior claimed during planning.

## Document map

| File | Purpose |
| --- | --- |
| [01](01-readiness-and-a2ui.md) | External CI readiness and rework #148 without losing restyling |
| [02](02-packages-and-distribution.md) | Core/React extraction, adapter ownership, tarballs and pin closure |
| [03](03-shell-contract-and-trust.md) | Typed shell/revision/bridge/storage boundaries, trust and recovery |
| [04](04-crew-gateway-and-state.md) | Crew state/feed/A2UI/gateway integration |
| [05](05-crew-workbench.md) | First-party compiled phase-0 UI and real source |
| [06](06-agent-authoring.md) | Trusted agent loop, per-turn discovery and canonical messages |
| [07](07-macos-shell.md) | Shared native windows then Option D verified delivery |
| [08](08-qualification-and-demo.md) | Fixture/live/Mac qualification and recording checklist |
| [09](09-execution-handoff.md) | Stack order, effort, handoffs, cleanup and definition of done |

First implementation action: O1 in [01](01-readiness-and-a2ui.md), rework the retirement in #148 while retaining its A2UI behavior. Resolve H3/H4 with Matt alongside independent OpenPane work. Do not repair CI, deploy, merge or open implementation PRs in this planning session.
