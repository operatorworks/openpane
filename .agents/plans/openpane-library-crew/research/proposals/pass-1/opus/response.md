# Proposal: Crew-hosted dual-revision shell with a backend-owned OpenPane UI trusted application

This is a planning-only proposal. Nothing was executed. Claims outside the embedded evidence are marked **Assumption** or **Gap**.

## 1. Central idea

Crew becomes the single authority for three separate version domains:

| Domain | What it is | Who can change it | How clients adopt it |
|---|---|---|---|
| **Shell revision** | An executable, content-addressed bundle (JS/CSS/HTML) built from `@openpane/react` and Crew's client adapter | Only a release/publish script run by the owner. **Never the agent.** | On explicit reload or next launch, after drafts are flushed. Never in the middle of a turn. |
| **Experience revision** | Bounded visual and layout data that follows the existing experience schema (for example `aim-classic`) | The agent, through Crew's backend-owned trusted application `openpane-ui` | Live, in place, on every connected client, with no reload |
| **A2UI display publications** | Conversation-scoped surfaces | The agent, publishing to the exact ConversationScope | Live, per surface revision |

The "turn yourself into AOL Instant Messenger" moment works as follows:

1. The agent creates a new **experience** revision inside a real Crew conversation, using tools that run inside Crew's existing execution authority.
2. Every client restyles in place.
3. `presentation.chats: "separate"` drives the native per-chat window placement in the Tauri client.

The agent never produces executable code. That keeps the executable trust surface fixed at owner-published shell digests. Rollback is by hash.

## 2. Data and state ownership

- **Crew Postgres** (new migrations; numbering **Assumption**: placed after the current head):
  - `ui_shell_bundles` (digest, manifest, bytes)
  - `ui_shell_selection` (single row: revision, digest, previous digest)
  - `ui_experience_bundles`
  - `ui_experience_selection` (revision, deliveryGeneration, selected digest or builtin, previousHealthy, recoveryGeneration)
  - `ui_experience_operations` (requestId → requestDigest and receipt; this keeps the existing idempotency semantics from `openpane:apps/host/src/ui-store.ts:209-216`)
  - `ui_experience_drafts`, keyed by trusted request, with a TTL
  - `ui_receipt_participants`
  - A2UI display publications stay in their own tables. Their storage is ported from PR148 `ui-display-store.ts`.
- **`@openpane/shell-server`** owns no storage. It defines the ports, the revision rules and the HTTP handlers. Crew and OpenPane's local host each implement the ports.
- **Clients** own only ephemeral render state and local draft persistence through `NativeBridge`. Conversations, approvals and surfaces are always server state. The client re-derives them after any reload.
- **Credentials**:
  - The Tauri client holds the credential from Crew's existing invitation pairing in Keychain. JavaScript never sees it; the bridge proxies requests.
  - Provider credentials stay in Crew's service. They never appear in bundles, drafts, receipts or tool results.
  - The library is auth-neutral and exposes an `Authorizer` port.

## 3. Types, interfaces and module boundaries (all new unless noted)

**`@openpane/core`** (moved from `packages/contracts`, `packages/protocol`, `packages/client`):
- `ConversationScope`, display decoders and `canonicalJson`/`digestOf` (existing, moved).
- `ExperienceBundle` and `validateExperience()`, moved out of `apps/host`.
- `ExperienceSelection` and `ApplyReceipt` (existing shapes, moved).
- `UiRevisionSnapshot = { shell: {revision, digest}, experience: {revision, deliveryGeneration, digest | 'builtin'} }`.

**`@openpane/shell`**:
- `ShellManifest = { format: 1, entry, files: [{path, sha256, bytes, mime}], supports: { experienceSchema: number[], a2ui: '1.0', bridge: 1 }, source: {repo, commit} }`. The digest is `sha256(canonicalJson(manifest))`.
- `NativeBridge { keychain, notify, openWindow(PlacementRequest), share, request(path, init) }`, plus `BrowserBridge` and `TauriBridge`.
- `PlacementTransition` is generalised from `NativeReservation`. It keeps the same phases: `assigned → requested → source-saved → transfer-committed → source-released → target-ready | inline-ready | failed` (`window-context.ts:8-17`).
- `openpane-shell build` CLI, which produces a bundle tarball and manifest.

**`@openpane/react`**:
- Theme, primitives and the rich controllers from `apps/desktop`, with no Tauri imports.
- `PresentationCoordinator`, split out of `window-runtime.ts:401-426`.
- `AppearanceLayers`, which enforces the CSS cascade order `@layer shell, experience, a2ui, safety`. Experience CSS cannot hide or restyle approval controls or the honesty notices.

**`@openpane/shell-server`**:
- `createUiHandlers({ shells: ShellRegistry, experiences: ExperienceRegistry, receipts: ReceiptSink, events: RevisionEvents, authorize: Authorizer })`.
- `ExperienceRevisionService.apply/refresh/restore/prune` is a storage-agnostic port of `ui-store.ts:207-257`. It covers stale-revision, cohort capacity, superseding of pending participants, and the chat-placement transitions for `separate`.
- It sets security headers on every response.

**`openpane-native-shell`** (new Rust crate):
- Extracted from `chat_windows.rs`.
- Registers a custom-scheme loader `crew-shell://<digest>/…` that fetches each file through Rust with the Keychain credential and verifies its sha256 before serving it.
- Creates per-chat windows, pins navigation as in `chat_windows.rs:1103-1112`, and adds a per-window capability scoped only to the verified origin.

**Dependency direction**: core ← react ← shell. shell-server depends only on core. No generic package imports anything from Crew.

## 4. Control flow

**Experience apply, inside a turn.** The conversation is attached to the trusted lane, and its context carries `<openpane-ui version="2">` with the exact ConversationScope and the tool names (no argvPrefix).

1. The agent calls `ui_context`, then `experience_schema`, then `display_schema`. These are `read` tools.
2. The agent calls `experience_draft_put` one or more times. Each call carries a chunk of at most 12 KiB, because `trusted-context.ts:52` caps tool arguments at 16 KiB.
3. The agent calls `experience_validate`, then `experience_apply`. These are `effect` tools.
4. `TrustedApplication.authorize()` (`trusted-context.ts:31`) denies `experience_apply` and `display_publish` unless all three reads already happened under the same `requestId`. This turns the documented "read before authoring" rule into an enforced one.
5. The apply runs `ExperienceRevisionService.apply` in one Postgres transaction. The `requestId` is derived from the trusted `operationId`, so an `uncertain` retry replays the stored receipt.
6. The gateway fans out `UiRevisionSnapshot` over `GET /v1/ui/events` (SSE, through the existing fanout).
7. Each client fetches the content-addressed experience and swaps only the `experience` layer and presentation. Its React conversation tree is not remounted. It then posts the painted or failed result to `POST /v1/ui/receipts/{requestId}/participants`.
8. `experience_apply` waits up to about 20 s, within the 30 s tool deadline, and returns honest counts (painted, pending, failed). The buffered reply is committed into the same visible conversation.

**Ordering rules:**
- On client connect: resolve and verify the shell, then the experience, then conversation data and A2UI surfaces.
- Experience apply and display publish are separate transactions with separate revision counters. Neither bumps or invalidates the other.
- At apply time the gateway refuses an experience whose schema version is not in the active shell's `supports.experienceSchema` (`incompatible-shell`).
- Publishing a new shell revalidates the current experience. If it is incompatible, the publish is refused unless `--restore-builtin` is passed explicitly.

**Separate chats:**
- When the main window sees `chats: separate`, `PresentationCoordinator` runs `PlacementTransition` for each active chat through `NativeBridge.openWindow`.
- Single-writer is preserved: the source stays the writer until `transfer-committed`.
- In the browser, chats stay inline with the existing honest notice.

## 5. Exact change points

### OpenPane (baseline 739814a)

- `apps/host/src/ui-cli.ts:37`: keep apply, refresh and prune. Revert PR148's `ui-cli.ts:55-56` retirement.
- `apps/host/src/server.ts:280`: one merged context block covering the experience workflow and A2UI `display publish`. This replaces PR148's `server.ts:280`.
- `apps/host/src/ui-store.ts:207-257`: move the `select()` logic into `ExperienceRevisionService`. The host keeps a SQLite port adapter, which makes the host the first port consumer and proves there are no Crew dependencies.
- `apps/desktop/src/application/window-runtime.ts:401-426` and `window-context.ts:1-20`: split the logic into `@openpane/react` and `@openpane/shell`.
- `apps/desktop/src-tauri/src/chat_windows.rs:1084-1120`: move into the crate. `WebviewUrl::External` becomes a verified custom-scheme URL for gateway-hosted shells.
- `extensions/crew/run.mjs` and `extensions/crew/**`: deleted. Adapter ownership moves to Crew.
- The React Native iOS stub is retired.
- `examples/experiences/aim-classic/experience.json:153-170` stays as the validation fixture.

### Crew (baseline 9d6aea13)

- `src/service/gateway.ts:223`: add a `ui` option.
- `gateway.ts:265`:
  - Add a pre-auth branch serving only a constant, data-free browser loader at `GET /ui`.
  - After the bearer check, add the `/v1/ui/*` routes.
  - At `:274`, add the `openpaneShell` capability.
- New files:
  - `src/service/ui/store.ts`: the ports implementation.
  - `src/service/ui/authoring.ts`: the `openpaneUiApplication: TrustedApplication`.
  - `apps/shell/`: the Crew shell source, using `packages/client` as transport.
  - `apps/desktop/`: the Tauri client.
  - `vendor/openpane/` with `openpane.json` and a README, mirroring `vendor/switchboard/README.md`.
  - `scripts/shell-publish`, `scripts/shell-select`, `scripts/ui-restore` and `scripts/live-aim`.
  - `docs/openpane-ui.md`.
- `docs/trusted-application-context.md`: add a section on the `openpane-ui` application.
- `apps/apple/**`: unchanged.
- `codex.ts` and `trusted-runner.ts`: no changes expected. To be verified in CR-5.

## 6. Dependency-ordered PR units

| # | Repo | Unit | Depends on | Effort | Demo readiness |
|---|---|---|---|---|---|
| OP-1 | openpane | Rework of #148 on a new stacked branch from 789dc02, dropping 7bde5a4. A2UI and experience coexist, with a merged context, the ordering spec and interleave tests | — | M | — |
| OP-2 | openpane | Extract `@openpane/core` | OP-1 | L | — |
| OP-3 | openpane | Extract `@openpane/react` (controllers, `PresentationCoordinator`, cascade layers) | OP-2 | XL | — |
| OP-4 | openpane | `@openpane/shell` (manifest, `NativeBridge`, `PlacementTransition`, build CLI) | OP-3 | L | — |
| OP-5 | openpane | `@openpane/shell-server`, with the host converted to ports | OP-2 | L | Local host is a self-consumer |
| OP-6 | openpane | `openpane-native-shell` crate; OpenPane desktop consumes it | OP-4 | L | — |
| OP-7 | openpane | Delete `extensions/crew` and the RN stub | OP-5 | S | — |
| OP-8 | openpane | Release artifacts: four npm tarballs, a `.crate`, a pin JSON (commit, tree, sha256, integrity, notices), and a clean-consumer test | OP-4..7 | M | Unblocks Crew |
| CR-1 | crew | Vendor tarballs and pin; `file:` dependencies | OP-8 | S | — |
| CR-2 | crew | Migrations, UI store, gateway routes, OpenAPI | CR-1 | L | — |
| CR-3 | crew | `apps/shell` with the Crew adapter (conversations, approvals, drafts), plus publish/select scripts | CR-2 | L | Browser shows Crew |
| CR-4 | crew | `openpane-ui` trusted application and authoring context | CR-2 | L | Agent restyles the browser |
| CR-5 | crew | Tauri client: custom-scheme loader, existing pairing redemption, per-chat windows | CR-3, OP-6 | XL | **Demo-capable** |
| CR-6 | crew | Multi-client adoption tests and the Spark live harness | CR-4, CR-5 | M | Qualified |
| CI | crew | The five stale tests/fixtures | **Matt's go-ahead** | S–M | Release gate only |

Each unit is executed later with review-gauntlet (opus/sol/grok). Matt merges.

## 7. Migration, failure and recovery

- **Migration**: there are no users and no compatibility shims or flags. The OpenPane host's SQLite UI tables may be recreated. Crew's tables are new.
- **Stale or conflicting apply**: the apply returns `stale-revision` or `conflict`, and the agent re-reads `ui_context`. Replay with the same digest returns the stored receipt.
- **Client paint or validation failure**: the participant is marked `failed` and the client reverts to `previousHealthy`. Recovery is either the client menu item "Restore default appearance" or `scripts/ui-restore`. Both use the existing recovery-generation restore.
- **Bad shell**: `scripts/shell-select --digest <sha256>` selects any retained digest. Pruning never removes the selected digest, the previous digest, or the last 8 digests.
- **Placement failure**: the transition ends in `failed` or `inline-ready`, and the chat stays inline with a notice. No second writer is ever created.
- **Gateway restart**: clients reconnect over SSE, receive a full snapshot and resume.
- **Infrastructure**: none is planned. Anything added later needs Terraform and Pulumi Go parity.

## 8. Security

- **Trust boundary**: the overlay network plus a single owner. No pairing changes, no device management and no attestation are added.
- **Shell code**: only owner-published, content-addressed bundles are executable.
  - Tauri verifies each file's hash before execution.
  - The browser loader fetches with `Authorization`, verifies the hashes, and loads verified content from blob URLs.
- **CSP**, sent by the gateway on every shell and experience response:
  - `default-src 'self'; script-src 'self' blob:; style-src 'self'; img-src 'self' data:; connect-src 'self'; frame-ancestors 'none'`
  - Experience stylesheets are served same-origin by digest, never inline.
- **Tauri**: remote access is limited to the verified scheme, and capabilities are scoped per window, as the Tauri capability docs require. This must be validated on a Mac.
- **Signing**: recommended to defer. Content addressing plus publish-only-by-owner-script gives integrity and rollback by hash. Signing adds provenance against a compromised gateway, but it brings key custody. This deferral is recorded as a deliberate choice.

## 9. Acceptance and commands

- **OpenPane**: `npm run verify`. The new test globs (`tests/packages/**`, clean consumer) must be added to the `test` script.
- **Crew**:
  - `npm run build && npm test && npm run test:trusted && npm run test:api && npm run check:openapi`
  - New: `npm run test:ui` for multi-client adoption, A2UI/experience interleave, and the read-before-apply denial.
  - `npm run test:integration` is expected to stay red until the CI unit lands.
- **Live (Spark)**: `LIVE_KEYS_WRAPPER scripts/live-aim`. This runs small real turns that apply AIM through Crew, with two browser clients and one protocol client adopting the change. Evidence is redacted and no secrets are printed.
- **Mac**: a real-package checklist covering the packaged app, verified load, and three native chat windows moved and tiled.
- **User-visible demo**:
  1. Crew opens normally.
  2. The visible request is typed.
  3. The buddy list restyles live.
  4. The agent's visible reply appears.
  5. Two or three real chats open as native windows and are moved and tiled.
- **Plan docs**:
  - Written under `.agents/plans/openpane-library-crew/` in openpane. Crew gets a README pointer.
  - Before committing, scrub with `git grep -nE '/home/|/Users/|([0-9]{1,3}\.){3}[0-9]{1,3}|tskey-|ghp_' -- .agents README.md`.
  - Commit under the requested author identity and push `plan/openpane-library-crew` in both repos. No main, no PR.

## 10. Fit, tradeoff, rejected alternative, decisive uncertainty

**Fit**: This reuses Crew's real trusted-lane machinery:
- authorize phases
- `read`/`effect` tools
- durable operation IDs
- Codex shell disabled (`codex.ts:74-80`, `trusted-context.ts:26-32`)

So no second execution authority is created, and the OpenPane revision semantics are ported rather than reinvented.

**Tradeoffs**:
- The trusted lane is mutually exclusive with legacy turns. The request therefore happens in an "Appearance" conversation attached to that lane, not in an arbitrary coworker chat.
- Output is buffered, so the reply arrives after the apply.
- Budgets are tight: 16 tool calls and 16 KiB per argument.
- Quality depends on the agent authoring AIM from schema and docs alone, without copying the example.

**Rejected alternative**: adding OpenPane tools to the member lane next to the hold tool (`codex.ts:364-368`), dispatched through Temporal `submitTurn`.
- It would allow any coworker conversation to restyle.
- But it widens the blast radius into the core turn workflow and mixes "ask owner" hold semantics with effects.
- Agent-authored executable shells and client-executed frontend tools (`docs/frontend-tools.md`, still unimplemented) are rejected as well. They would make the client a writer.

**Uncertain facts that would change the recommendation (Gap)**:
1. Whether trusted-lane conversations already appear, with the canonical user message and reply, in Crew's normal observation and conversation APIs used by `packages/client`.
2. Whether the authored AIM bundle fits within the 16-call budget. This is unknown because the size of `aim-classic` is not in the packet.

If either fails, switch to the member-lane backend tools.

Other gaps: Tauri custom-scheme and capability behaviour on macOS, ConversationScope field mapping for Crew, and migration numbering.

## 11. Open questions only Matt can answer

1. Is it acceptable that the AIM request is made in a dedicated trusted-lane "Appearance" conversation, rather than in an ordinary coworker conversation? If not, the member-lane alternative is chosen.
2. Should the Tauri client ship alongside the SwiftUI Mac app (name and bundle ID), and is a locally signed build enough for the recording, or is Developer ID notarization required?
3. Go-ahead for the separate repair of the five stale CI tests/fixtures. It gates only the integration release check.
