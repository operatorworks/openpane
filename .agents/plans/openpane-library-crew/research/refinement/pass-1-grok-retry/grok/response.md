The selected design can satisfy the outcome. Option A phase 0, then Option D, stays the architecture. The corrections below close contract and sequencing holes that would make an implementing agent miss live restyle, native chats, or the trust boundary.

## Findings

### 1. Blocking — Browser `/ui` cannot sit behind bearer auth
**Plan:** `04` gateway dispatch; `00` auth-neutral library; `03` overlay trust boundary.  
**Evidence:** `createGateway` authenticates a bearer before routing. The plan also forbids putting the owner token in browser JS, URLs, or bundles, and adds no pairing or new credentials.  
**Failure mode:** The agent wraps `/ui` in the existing bearer middleware and the browser cannot load the app, or the agent removes bearer checks for all routes and weakens `/v1`.  
**Correction:** Keep bearer auth on existing `/v1` only. Serve `/ui` documents, verified assets, revision reads, and browser conversation calls on the overlay-bound listener, with same-origin write checks. The server-side adapter is what attaches the owner credential when calling owner APIs. The browser gets no new cookie, bearer, or device identity.

### 2. Blocking — C3 acceptance requires the C4 lane, and the default APIs are the wrong lane
**Plan:** `05` C3 acceptance and “list/open use member/conversation APIs”; `09` order and the note that C3 and C4 proceed independently; `06` trusted-lane exclusivity.  
**Evidence:** Trusted context is mutually exclusive with legacy member turns. Legacy admission rejects a trusted conversation. Output is buffered until the new projection exists. A conversation that already has member turns cannot be moved later.  
**Failure mode:** The C3 agent wires the composer to legacy `submitTurn`, then C4 cannot attach that chat. Or C3 fakes the AIM restyle to meet an acceptance line that only the authoring tools can satisfy. The buddy list’s sendable chats are then not conversations that can send.  
**Correction:** New workbench conversations are created already attached to `TrustedContextStore`, in the same transaction as creation, and never submitted to Temporal. Until C4a, those rows are visible and non-sending. Member-lane history stays readable and explicitly non-sendable. C3 acceptance is a production build served by the Crew gateway, fixture-selected experience fan-out to two browsers, draft retention, and the honest inline notice. The typed “turn yourself into AOL Instant Messenger” path, with both browsers painting it, is C4b acceptance. Fixture selection is a test seam, not a theme control.

### 3. Blocking — Phase 0 has no shell identity, and a restyle can take the executable remount path
**Plan:** `03` `UiRevisionV1`; `04` C2 acceptance (“fetch the same immutable shell”) versus C6 asset routes; `05` phase 0; `07` C6 dispose/remount.  
**Evidence:** Every desired revision includes a shell artifact hash. Asset routes and the verified loader are C6. C6 remounts when executable content changes. Experience apply is required to keep drafts, and C5 applies AIM while an editor holds an unsent draft.  
**Failure mode:** Apply is blocked until C6, or phase 0 uses a null or “latest” hash. Any experience revision then disposes windows and drops the draft. Tests hit Vite while Spark serves a gateway without that build.  
**Correction:** The phase-0 shell digest is the hash of the workbench production build. Experience apply advances sequence with that fixed digest and a new experience hash. The gateway `/ui` entry serves that build. Dispose/remount runs only when the verified shell hash changes. Experience-only adoption updates tokens, CSS, and layout in place, then applies window policy through the existing reservation coordinator after IME and single-writer idle.

### 4. Blocking — Native CSP and the Crew API origin disagree
**Plan:** `03` CSP (“no arbitrary network”); `07` stable app-owned origin and loopback-only OpenPane `--host-url`.  
**Evidence:** Tauri content must load from a stable local origin so remote gateway HTML does not receive IPC. Conversation traffic still has to reach the overlay gateway. OpenPane `main.rs` allows only loopback host URLs.  
**Failure mode:** The shared CSP blocks native send, or the agent allows arbitrary network and widens OpenPane’s host URL parser.  
**Correction:** Browser `connect-src` is `'self'`. The Crew loader’s `connect-src` is only the configured overlay origin. Navigation, frames, objects, and dynamic script stay closed. Experience and shell bytes are verified and then read from the stable origin. OpenPane’s launcher keeps the loopback parser; Crew passes its endpoint through its own config into an injected origin check.

### 5. Blocking — Authoring interface mixes host CLI, filesystem hints, and an unsigned manifest
**Plan:** `01` CLI commands; `06` shared vocabulary and `<openpane-ui>` hint; `03` signed `UiRevisionV1`; `04` display `hostId` check.  
**Evidence:** The host hint passes a Node `--data-dir` prefix and tells the model to write a user workspace. `ui-cli.ts` includes `maintenance compact` beside experience commands. Display storage rejects a scope whose `hostId` is not the store host. Trusted `scope` is a 256-character string; `Authorization` also has `conversationId`. The agent tool cannot hold the signing key.  
**Failure mode:** The model emits host paths or compact, Crew apply disagrees with the host parser, display writes are forbidden or cross conversations, or the loader rejects unsigned revisions.  
**Correction:** One typed request parser, two exposed sets. Crew tools are `context`, both schemas, `targets`, experience `apply` / `refresh` / `prune` / `restore`, `status`, and `wait`. Compact, provider, and message-sending commands stay off the tool schema and off Crew discovery. The Crew hint names the registered tool and the staged virtual directory and does not include `--data-dir`. `hostId` is the deployment installation id; `conversationId` is the Crew conversation id; both are taken from the trusted claim. Model-supplied scope must match. The server `select` transaction signs the manifest with the configured key. Tool arguments that contain key or signature material are refused.

### 6. Blocking — Two revision engines, a package cycle, and keychain extraction
**Plan:** `02` package contents; `03` `ShellStore` versus `04` Crew `ui-store.ts`; `07` extract list including `keychain.rs`.  
**Evidence:** `03` says C2 uses frozen shell signatures. `04` restates CAS, receipts, and outbox as Crew-owned behavior. React is assigned the window coordinator and experience application; shell is assigned the bridge and loader. `keychain.rs` is in the shared extract set, while the bridge may name only app-owned slots and must not see provider or owner tokens.  
**Failure mode:** Crew reimplements selection and drifts from the OpenPane host. React and shell import each other, or `ExperienceScope` fetches a stylesheet around the verifier. Provider accounts move into the JS bridge, or OpenPane login breaks because the only keychain API was narrowed.  
**Correction:** `@openpane/shell-server` owns select, refresh, restore, prune, receipts, and outbox. Crew’s Postgres module is the injected storage port, and the shell-server conformance suite runs against it. Dependency direction is core, then shell codecs and bridge types, then shell-server; React may depend on those types and receives already-verified experience objects. Shell does not import React. Shell-facing keychain slots stay in the shared bridge. Provider credential storage stays in the OpenPane app process.

### 7. Blocking — Pin scope can fork native code or stall on later evidence
**Plan:** `02` C1 prerequisite versus `09` C1; `02` pin fields; `07` C5 “Crew + OpenPane”; `00` H1.  
**Evidence:** Switchboard and AG-UI are already commit-pinned. Crew must consume unpacked native source, not an edited fork. H1’s unblock evidence is a merged four-package archive plus a clean consumer report. The pin field list also asks for qualified test evidence before any Crew package exists.  
**Failure mode:** C1 vendors core and React only. C5 patches Rust under `vendor/`. A lockfile refresh moves Switchboard or AG-UI. O4 waits for Spark or Mac evidence, which waits on the pin.  
**Correction:** C1 consumes one O4 pin of all four tarballs plus native source. O4 records package `npm run verify` and the clean-consumer result only. Spark, integration, and Mac evidence are Q1 records on later pin revisions. C5 native fixes land in OpenPane, then a new pin, then Crew vendors that pin with no source edits. Workbench and desktop resolve the same integrity. Existing Switchboard and AG-UI commit pins stay unchanged. C5 is two repo-local PRs, not one cross-repo change.

### 8. Blocking — Refresh does not change the field clients are told to watch
**Plan:** `03` refresh and watch payload.  
**Evidence:** Refresh keeps sequence and increments delivery generation. The same section says reads and notifications carry installation, profile, and sequence.  
**Failure mode:** Connected clients ignore refresh because sequence is unchanged. Adoption happens only after reconnect, so a restored refresh command does not restyle live clients.  
**Correction:** Snapshots and watch events include delivery generation and both content hashes. ACK identity includes generation. A late ACK for another generation cannot mark the current generation healthy.

### 9. Blocking — Start gates and green commands are wider than the baseline
**Plan:** `04` C2 prerequisites; `03` “Mac probe in O3”; `09` C4b acceptance; `01` G0.  
**Evidence:** The five red integration failures are excluded until Matt authorizes H3. H4 is the only Mac access. No live calls were run. `09` still puts a Spark live turn on C4b, and `04` lists CI repair as a C2 prerequisite.  
**Failure mode:** C2 waits on H3 or edits the five known-bad tests. O4 waits on a Mac probe. C4b spends the two-turn live budget before the packaged client exists.  
**Correction:** H3 blocks only Q1’s full integration workflow. C2–C6 acceptance runs new `tests/service/ui-*.test.ts` files and `scripts/test-native-foundations` for Postgres-only cases. Those PRs do not modify the five failing tests. O3 on Linux is format, signature, and storage conformance; the Mac loading probe is a C6 stop gate. C4b acceptance is dispatcher and fixture evidence. The only live turns are Q1’s two successful turns plus one diagnostic retry.

### 10. Improvement — Projection and receipt vocabularies can still split
**Plan:** `06` observation extension; `02` receipt vocabulary; `04` shared `/v1` behavior.  
**Evidence:** Trusted completion does not append to ordinary observation. Trusted errors are `denied`, `conflict`, `busy`, `stale`, `uncertain`, `limit`, and `not_found`. Apple apps keep their current observation clients and are not part of this rewrite.  
**Failure mode:** The canonical user text is persisted, but the workbench reads the old buffered path and shows nothing. Uncertain becomes a generic failure and the client resubmits. A shared observation schema change breaks the existing Apple app.  
**Correction:** Trusted-lane snapshot, tail, and reset read the new ledger in the same transaction as admission and completion. Legacy member observation payloads stay byte-stable. Publish one map from trusted and UI receipt codes onto the core pending, uncertain, and refused vocabulary, and reconcile uncertain by operation id. New UI capability versions are advertised on `/ui`, not as new required `/v1` fields.

## Coverage

| Requirement | Plan | Acceptance |
| --- | --- | --- |
| A phase 0, then D; four packages; tarballs and pin; Crew is the consumer | `00`, `02`, `09` | Clean consumer and H1 |
| #148 at `789dc02` reworked; `7bde5a4` not merged; experience and A2UI coexist | `01`, H2 | Browser coexistence test and `npm run verify` |
| AIM seed, separate chats, native windows, browser inline notice | `07`, `08` | Mac: 2–3 chats, move/tile, real send |
| Live sentence, discovery before apply, no fake playback or manual theme | `06`, `08` | Q1 linked request, revision, paint |
| Trusted lane, one authority, canonical user/reply | `06` | Dual-lane refusal and atomic projection tests |
| Every client adopts a new revision; hash rollback; signing considered | `03`, `08` | CAS, ACK, rollback tests; see findings 3 and 8 |
| Overlay trust, bounded bridge, credentials out of bundles | `03`, `04` | Pack list and bridge tests; see findings 1, 4, and 6 |
| `--ssh` launcher kept; RN stub removed; pairing unchanged; auth-neutral | `02`, `09` O5 | Launcher and boundary tests |
| No flags, no compatibility shims, IaC parity if any infra appears | `00`, `09` | Stop rule |
| Five CI failures excluded until Matt | `01`, H3 | See finding 9 |
| Spark live via `LIVE_KEYS_WRAPPER`; Mac evidence separate | `08`, H4 | Q1 checklist |
| Stacked PRs, effort, gauntlet opus/sol/grok, Matt merges | `09` | Q1 |
| Switchboard-style pins; baselines `739814a` and `9d6aea13` | `02`, `00` | See finding 7 |
| Option B, iOS WKWebView, Flutter, frontend-tools deferred | `09` | Deferred list |

Matt-only questions in `00` match the unsettled items: CI go-ahead, Mac availability, and non-blocking recording/publication choices. Settled launcher, RN, auth, naming, distribution, and Flutter choices are not reopened.

Planning publication (Crew README pointer, doc commits, `plan/openpane-library-crew`) is outside O1–Q1. Numeric experience ceilings are deferred to the schema at O1; the frozen constants must admit the 9,148-byte AIM seed. No second architecture is required.
