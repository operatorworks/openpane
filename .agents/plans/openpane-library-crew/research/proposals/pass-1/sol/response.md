Use Crew as the sole conversation and execution authority, and extract OpenPane’s existing application into reusable libraries. First ship a working Crew-owned application using those libraries at build time—Option A phase 0—then replace its compiled application payload with Crew-served, content-addressed executable shell bundles—Option D. Live AIM authoring changes the **experience revision**, while executable application upgrades change the **shell revision**. Both preserve conversation identity and durable state.

This is one independent implementation proposal based exclusively on the packet. No tools, skills, model CLIs, tests, edits, commits, pushes, or PR operations were performed. Independent Opus/Sol/Grok proposals, refinement, and the full `implementation-plan` procedure remain unperformed; their outputs must not be represented as existing evidence.

1. **Keep three revision domains and one authority**

   Crew owns users, members, conversations, canonical messages, approvals, execution admission, and provider access. OpenPane supplies presentation, client state machinery, experience validation, A2UI rendering, shell delivery contracts, and native-window coordination.

   | Domain | Owner and proposed state | Meaning |
   |---|---|---|
   | Executable shell | Crew gateway; immutable artifact hash plus monotonically increasing selection revision | Which application code clients execute |
   | Experience | Crew-backed UI store; existing selection revision, delivery generation, receipts, and recovery generation | Bounded visual/layout data applied across the application |
   | A2UI surface | Crew-backed display store; exact `ConversationScope`, surface ID, revision and publication sequence | Conversation-local rendered data |
   | Conversation execution | Existing Crew service and its selected execution lane | Exactly one authority admits and completes turns |
   | Draft/editor ownership | Existing reservation and writer-generation protocol, extracted into the library | Exactly one writable editor during native handoff |
   | Window geometry | Native client | Actual native placement; reported separately from visual adoption |

   These are separate counters, not one global UI version. An AIM experience apply does not rebuild executable code, start another agent runner, or reset conversations, drafts, approvals, or A2UI surfaces.

   The existing `UiStore.select()` behavior in `apps/host/src/ui-store.ts:207` is the starting point for experience idempotency, stale-revision checks, capacity, participant receipts, and recovery. Its SQLite implementation must not become a second persistence authority inside Crew.

2. **Extract the application, with closed package dependencies**

   The following paths and symbols are **proposed/new** unless identified below as existing.

   | Package and proposed entry | Responsibility | Dependencies |
   |---|---|---|
   | `packages/core/src/index.ts` — `@openpane/core` | Contracts, decoders, protocol, client stores/journals, scope identity, experience/display types, transport and persistence ports | No React, native runtime, Crew, or provider imports |
   | `packages/react/src/index.ts` — `@openpane/react` | Existing theme/primitives, application controllers and views, experience cascade, A2UI renderer | Core; shell interfaces where required |
   | `packages/shell/src/index.ts` — `@openpane/shell` | Artifact format, revision manifest, loader lifecycle, `NativeBridge`, compatibility and adoption contracts | Core |
   | `packages/shell-server/src/index.ts` — `@openpane/shell-server` | Artifact serving, experience/display control service, subscriptions, receipt coordination; injected persistence/auth | Core and shell |

   Move generic behavior out of existing `packages/contracts`, `packages/protocol`, `packages/client`, theme/primitives, and `apps/desktop`. Migrate repository callers, then remove superseded public package entry points. There are no compatibility aliases or feature flags.

   Keep application composition explicit:

   - Proposed `createOpenPaneApplication()` in React accepts transport, UI-control, persistence, and native ports.
   - Proposed `createUiControlService()` in shell-server accepts a persistence implementation and application authorization callbacks.
   - Proposed `NativeBridge` exposes `keychain`, `notify`, `openWindow`, and `share`. Credential access uses application-owned, namespaced handles; provider secrets are never returned to shell content.
   - The browser implementation advertises unavailable native capabilities honestly.

   Existing `apps/host` remains the optional local host, including SQLite and direct provider execution. Keep `openpane --ssh`. Retire the React Native iOS stub; its exact path is an evidence gap in this packet.

   Move the Crew-specific adapter and workspace ownership from `extensions/crew` into Crew. In particular, eliminate the distributed runtime dependency on the relative desktop and host build directories shown in `extensions/crew/run.mjs:18–19`. Generic OpenPane packages never import Crew. Switchboard remains server-side.

   Publish retained commit-named tarballs with source revision/tree, SHA-256, npm integrity, notices, and a pin record. Crew’s proposed `vendor/openpane/openpane.json` follows the existing Switchboard precedent. A clean consumer must install and build without either repository’s workspace paths.

3. **Rework PR #148 before making extraction depend on it**

   Preserve PR #148’s A2UI work while restoring the live experience functionality retired by `7bde5a4`. Do not merge the fetched `789dc02` unchanged.

   The exact existing change points are:

   - `apps/host/src/ui-cli.ts`: retain functioning `experience apply`, `refresh`, and `prune`, rather than the retirement branch shown at PR line 55.
   - `apps/host/src/server.ts`: retain the per-turn `<openpane-ui>` injection, exact `ConversationScope`, and instructions to read context plus **both** schemas.
   - `apps/host/src/ui-store.ts`: preserve experience selection and recovery semantics.
   - `apps/host/src/ui-display-store.ts` and `packages/contracts/src/display.ts` from PR #148: retain scope validation, surface revisions, publication ordering, and bounded A2UI decoding.
   - `apps/desktop/src/application/window-runtime.ts`: preserve presentation delivery checks and native placement coordination.

   Proposed ordering is:

   1. Validate and commit experience selection independently of display publication.
   2. Render application base styles, then the selected experience stylesheet and semantic tokens.
   3. Render A2UI conversation surfaces using that same theme context, with their own validated surface state.
   4. Confirm a painted experience frame before applying its native chat-placement policy.
   5. Record visual adoption and native placement separately.

   A2UI publication must not select an experience or mutate global chrome. Experience application must not erase A2UI surfaces. Concurrent operations carry their own expected revisions and are acknowledged independently; neither operation invents an ordering dependency on the other.

4. **Use Crew’s trusted application lane for authoring**

   Do not copy OpenPane’s direct Codex CLI injection into ordinary Crew member turns. The packet establishes that ordinary Codex execution is read-only, and that trusted application conversations cannot also use legacy member-turn admission.

   The proposed Crew application creates **new shell conversations in the trusted application lane from their first turn**. The normal conversation composer sends the canonical user request into that lane. Its final reply appears in the same visible conversation. The shell does not run a separate authoring agent or call the local OpenPane provider loop.

   Existing legacy conversations remain readable. The shell starts a fresh authoring-capable conversation instead of silently transferring legacy native history. This is a deliberate scope boundary, not a compatibility layer. With no active users, demo qualification can use a fresh conversation without migrating historical engine sessions.

   Proposed Crew modules:

   - `src/service/openpane/application.ts`: `createOpenPaneTrustedApplication()`.
   - `src/service/openpane/authoring.ts`: `OpenPaneAuthoringDispatcher`.
   - `src/service/openpane/store.ts`: PostgreSQL implementation of the extracted UI persistence port.
   - `src/service/openpane/conversation-output.ts`: canonical request/reply projection.
   - `packages/client/src/openpane.ts`: portable UI commands, observations and receipts.
   - `apps/web/src/crew-transport.ts`: Crew-owned implementation of the OpenPane transport ports.

   Integrate through existing `src/service/trusted-context.ts`, `src/service/trusted-runner.ts`, and the application policy in `src/service/codex.ts`. Preserve their admission, claim, dispatch, release, checkpoint, cancellation and commit checks.

   The canonical request/reply projection is a required implementation gate: admission records the user request once, and trusted completion records the assistant reply and completion identity atomically with the durable completion outcome. Recovery must not produce a second visible reply. The packet does not expose enough implementation detail to identify the precise existing transaction hook; verify that hook before proceeding. Do not implement an asynchronous mirror that can silently diverge.

   **Authoring transport.** Register a proposed `openpane_ui` application tool. It accepts a strictly validated argument vector and optional bounded input. The server supplies a fresh per-turn logical `argvPrefix` and exact scope inside `<openpane-ui>`; the tool validates them and dispatches in-process. It never invokes a shell.

   Direct local OpenPane turns retain their actual Node/CLI prefix. Crew turns receive an explicit statement that their prefix is executed through the registered application tool.

   The dispatcher requires successful reads of:

   - `ui context`;
   - `experience schema`;
   - `display schema`;

   before allowing authoring effects for that claim. After a stale context or generation change, the agent reads them again.

   Add a proposed bounded asset-staging tool, `openpane_ui_asset_write`, because trusted tool arguments are capped at 16,384 bytes. It writes chunks to a server-owned staging namespace, not arbitrary filesystem paths. `experience apply` resolves those staged assets into the normal validated experience bundle. Staging has no visual effect; only a committed apply creates a revision.

   Scope staging by owner, conversation and authoring operation. Recover or discard abandoned staging through existing explicit maintenance operations, without new validity deadlines. Preserve the trusted lane’s existing limits; do not silently increase them. Authorizing the one application tool must not make arbitrary shell, filesystem, frontend-tool infrastructure, or provider access available.

   `docs/frontend-tools.md` is not a dependency: its client-executor feature is expressly undelivered. Authoring handlers run in Crew’s backend.

5. **Make the phase-0 result a real Crew application**

   Add proposed Crew entry points:

   - `apps/web/`: Crew application composition using the extracted React library.
   - `apps/desktop-tauri/`: the macOS executable and native bridge.
   - `apps/desktop-tauri/src-tauri/src/chat_windows.rs`: adapted native reservation/window implementation.
   - `apps/desktop-tauri/src-tauri/src/native_bridge.rs`: application-specific native commands.

   Phase 0 compiles the application payload into these clients. It already uses Crew conversations, the trusted authoring lane, experience apply, A2UI and real native chat windows.

   The existing SwiftUI `apps/apple/Mac/CrewMacApp.swift` is not sufficient: its single `WindowGroup` does not implement the requested delivery model. The new Tauri executable becomes the Mac application used for this demo. Update Mac packaging and launch documentation accordingly, without a runtime feature flag. Existing Apple iOS work remains outside this migration; no SwiftUI A2UI/CrewKit or WKWebView shell is added.

   Reuse Crew’s invitation pairing and credential semantics without changing their protocol. The actual credential/bootstrap APIs are absent from the packet, so connecting the new clients is an engineering verification gate. The library remains auth-neutral; no OpenPane pairing, device credentials, lists, revocation, attestation, or new authentication deadlines are introduced.

6. **Then deliver executable shells through Crew**

   Proposed shared types in `packages/shell/src/manifest.ts`:

   ```ts
   interface ShellManifest {
     formatVersion: number;
     entrySha256: string;
     shellApiVersion: number;
     experienceSchemaVersion: number;
     displaySchemaVersion: number;
   }

   interface ShellSelection {
     revision: number;
     artifactSha256: string;
     previousHealthySha256: string | null;
   }

   interface ClientAdoption {
     clientId: string;
     windowId: string;
     shellRevision: number;
     artifactSha256: string;
     experienceRevision: number;
     deliveryGeneration: number;
     visual: "pending" | "painted" | "failed";
   }
   ```

   These are proposed shapes, not existing interfaces. Artifact identity covers canonical manifest bytes and executable content; the packaging specification must define this precisely.

   Build the shell as one closed executable module with bundled runtime dependencies and embedded assets. Its proposed lifecycle is `mount`, `checkpoint`, and `dispose`. No runtime workspace imports or arbitrary dependency fetching are permitted.

   Proposed gateway endpoints:

   - `GET /v1/openpane/shell/selection`
   - `GET /v1/openpane/shell/artifacts/:sha256`
   - `GET /v1/openpane/ui/context`
   - `POST /v1/openpane/ui/commands`
   - `GET /v1/openpane/ui/observations`

   Integrate them at existing `src/service/gateway.ts`, preserving the existing authentication and owner-resolution boundary. Exact request/observation transport details must follow the portable client’s established conventions when inspected.

   **Loader choice:** keep a small packaged loader in browser and Tauri clients. It retrieves the selected artifact through Crew-owned transport, verifies its hash, checks compatibility, then executes the verified, closed module. Browser execution uses a loader-created module URL; native execution uses verified cached content through a loader-controlled origin. Application code receives transport capabilities, not bearer tokens embedded in HTML or manifests.

   This is a proposed loading mechanism, not proven Tauri functionality. Qualify the actual macOS origin, module execution, CSP, navigation restrictions and bridge permissions before committing to it. In particular, the existing `WebviewUrl::External(target)` path in `chat_windows.rs:1094` cannot simply be assumed to work with the proposed verified-cache origin.

   Signing should cover the immutable manifest/artifact identity using a release key outside the repositories; clients pin the corresponding verification key in the loader. It adds provenance alongside content addressing. It does not protect against an authorized compromised owner or gateway.

   Native capabilities are granted only to the final admitted loader/content origin and intended window labels. Restrict navigation and deny unrelated window creation, preserving the intent of the existing native code. Specify CSP for the loader and gateway-delivered content; do not assume the desktop build’s CSP automatically covers either.

   Executable publication is a release operation. The live authoring tool applies bounded experience data, not executable shell code.

7. **Preserve native-window and editor behavior**

   Extract the existing reservation state machine rather than replacing it with `window.open()`:

   `assigned → requested → source-saved → transfer-committed → source-released → target-ready`

   Preserve failure and inline recovery paths, `transitionId`, `bindingRevision`, and `writerGeneration` from existing `window-context.ts`.

   Applying AIM uses the existing example’s `chats: separate`, native titlebar, and requested geometry. Once the main window has painted the experience, it becomes the buddy-list/catalog window and opens the active chat through the reservation protocol. Subsequent chat opens use the same native path.

   A window is successful only when its exact scope is attached, its writer ownership is valid, and its selected experience has painted. Creating a WebView alone is insufficient.

   Native creation failure produces an honest inline fallback and a failed placement receipt. Browser clients remain inline with the existing honest notice. Neither may report native placement success.

   Existing chat geometry changes remain deferred unless the user or an explicit placement operation requests repositioning. The recording may show Matt moving or tiling actual windows.

8. **Make adoption, failure and recovery durable**

   Experience apply commits the immutable bundle and selection before notifying clients. Request-ID replay returns the same receipt; changed input under the same ID conflicts. Stale expected revisions fail without overwriting newer work.

   Every connected window reports its shell identity, experience revision and delivery generation. Hidden windows remain pending until they paint. A late client retrieves current selection on connection. Disconnected clients adopt current state on reconnect; they are not counted as having painted while offline.

   Keep these outcomes distinct:

   - selection committed;
   - visual adoption pending or complete;
   - native placement pending, complete, deferred or failed.

   Partial adoption must remain visible in the receipt and the agent’s reply.

   Shell executable adoption is more disruptive. Before replacing application code, checkpoint durable drafts and surface subscriptions, drain the old editor writer, and only then dispose and mount the new shell. Rehydrate by stable scope and journal cursor. Never replay approval or tool effects during mounting.

   A failed shell candidate returns to the previous healthy artifact hash. A failed experience uses existing experience recovery, without changing executable selection. Preserve a loader-level recovery action so broken application code cannot remove recovery access.

   Add Crew PostgreSQL migrations for immutable artifacts, shell selection, UI selection, operations/receipts, participants and staging. The next migration number is unknown; allocate it during implementation. Do not transplant host-specific SQLite identity or retain two writable stores.

   No infrastructure change is required by this proposal: it uses Crew’s existing gateway and persistence. If implementation introduces infrastructure, provide matching Terraform and Pulumi Go changes in the same unit.

9. **Deliver dependency-ordered, stackable packages**

   Estimates below are planning assumptions in focused engineering days, excluding external approval waits. They are not deadlines.

   | Unit | Repository and scope | Dependency and acceptance | Effort / readiness |
   |---|---|---|---|
   | 0 | Both: planning artifacts and pointers | Complete independent Opus/Sol/Grok proposals and refinement; preserve evidence and unresolved gates | 1–2; documentation only |
   | 1 | OpenPane: rework #148 | Experience apply/refresh/prune and A2UI coexist; direct authoring instructions remain complete | 2–4; local live styling preserved |
   | 2 | OpenPane: core/react extraction | Existing app becomes a consumer; remove duplicate implementations and old public entry points | 4–7; reusable UI |
   | 3 | OpenPane: shell/shell-server extraction | Injected persistence/auth; closed package graph; publish qualified immutable tarballs and pin evidence | 3–5; consumer handoff |
   | 4 | Crew: persistence, portable adapter and trusted authoring | Unit 3 pins; canonical user/reply integration; no legacy workflow admission for trusted conversations | 4–7; real backend authoring |
   | 5 | Crew: browser and bundled Tauri application | Units 3–4; unchanged pairing; real buddy list and native handoff | 4–7; Option A phase-0 rehearsal |
   | 6 | OpenPane: executable format and verified loader | Qualified origin/CSP/bridge behavior; checkpoint and rollback contracts | 3–5; D delivery foundation |
   | 7 | Crew: gateway artifact delivery and adoption | Updated qualified pins from unit 6; authenticated serving; PostgreSQL selection and recovery | 3–5; Option D candidate |
   | 8 | Both: qualification and recording readiness | Clean consumer, real turns, multiple clients/windows, recovery and actual Mac evidence | 3–5; recordable only after gates pass |

   Keep intermediate units buildable without feature flags. Phase 0 is the actual application composition; Option D replaces its compiled payload with the verified loader.

   The five stale Crew CI failures are a **separate dependency requiring Matt’s authorization**. Do not include their repairs opportunistically in these units, and do not add a recovery barrier to `recovery_github_reviews`. The baseline cannot support a claim of a green full integration release gate.

10. **Use explicit acceptance and commands**

   The following commands are grounded in the supplied package scripts. They are future execution commands; none ran during planning.

   OpenPane:

   ```sh
   npm run verify
   ```

   Crew:

   ```sh
   npm run build
   npm test
   npm run test:codex
   npm run test:trusted
   npm run test:api
   npm run check:openapi
   npm run test:integration
   ```

   The supplied verification documentation also supports:

   ```sh
   scripts/verify --mode fixture
   ```

   Route/schema work must update generated API material before `check:openapi` passes. Full integration remains blocked until the separately authorized CI repairs are qualified.

   Add the following **new script contracts** during implementation; they do not exist in the supplied evidence:

   | Proposed command | Required coverage |
   |---|---|
   | OpenPane `npm run test:package-consumer` | Install retained tarballs in an isolated consumer; verify package closure and production browser build |
   | Crew `npm run build:shell` | Build the closed executable artifact and revision manifest |
   | Crew `npm run test:shell` | Revision independence, canonical output, reconnect, concurrent adoption, A2UI preservation and rollback |
   | Crew `npm run verify:shell:mac` | Native package build, effective origins/capabilities, real windows, writer handoff and recovery |
   | Crew `npm run test:live:shell` | Small real Crew turns applying AIM and verifying adoption without secret output |

   Exact underlying Mac toolchain commands cannot be grounded from the packet. Unit 5 must define them and wire the native check into the release process; an npm script name alone is not evidence of native qualification.

   Later live testing on Spark uses `LIVE_KEYS_WRAPPER`, outside the repository. Its calling convention is unspecified, so this plan does not invent an executable invocation. Keep credentials and secret values out of logs, artifacts, bundles, receipts and committed material.

   Required behavior:

   - From the normal Crew application, the visible user submits “turn yourself into AOL Instant Messenger.”
   - The same canonical conversation shows authoring progress and the real reply.
   - The agent reads context and both schemas, authors the experience, and applies it through Crew.
   - The complete application adopts the new experience without manual activation.
   - Existing drafts, approvals and A2UI surfaces survive.
   - The buddy list and two or three functioning chats occupy separate native windows on Matt’s Mac.
   - Each chat can send a real turn and receive its response.
   - Moving or tiling those windows demonstrates real desktop behavior.
   - Another connected client adopts the same experience; browser placement remains honestly inline.
   - Reconnect, a failed native open, stale apply, failed shell adoption and hash rollback have recorded outcomes.

   Spark evidence covers the backend, browser and protocol. It cannot establish macOS native correctness. Recording readiness requires evidence from the packaged application on a real Mac.

   Record the actual transformation latency. Capture a landscape master at the highest available resolution, readable text and cursor, with two or three raw takes and up to 60fps when practical. No fake playback, composited windows, off-camera transformation steps, or manual theme activation. The reveal timing is an editorial aspiration, not an execution deadline.

11. **Document and publish the plan separately from implementation**

   Proposed planning files:

   - OpenPane `.agents/plans/openpane-library-crew/README.md`
   - OpenPane `.agents/plans/openpane-library-crew/implementation.md`
   - OpenPane `.agents/plans/openpane-library-crew/evidence.md`
   - OpenPane `.agents/plans/openpane-library-crew/proposals/opus.md`
   - OpenPane `.agents/plans/openpane-library-crew/proposals/sol.md`
   - OpenPane `.agents/plans/openpane-library-crew/proposals/grok.md`
   - OpenPane `.agents/plans/openpane-library-crew/refinement.md`
   - Crew root README: short pointer to the supplied [OpenPane plan location](https://github.com/operatorworks/openpane/tree/plan/openpane-library-crew/.agents/plans/openpane-library-crew).

   Populate proposal files only from actual independent CLI runs. Do not use fable or astra. Context inputs remain read-only and outside committed content. Preserve baselines `739814a` and `9d6aea13`, fetched PR head `789dc02`, and the supplied context hashes in the evidence record.

   A subsequent authorized documentation session commits and pushes only planning material on `plan/openpane-library-crew` in both repositories, using Matt Spurlin `<mattsp1290@gmail.com>`. No main changes, PR creation, tracker writes, or PR #148 modifications occur during planning. Exclude private infrastructure identifiers, tokens, home paths and unrelated private names.

   Implementation occurs in a separate session, with the requested `review-gauntlet` using opus/sol/grok. PRs follow that work; Matt merges them.

12. **Fit, tradeoff, alternative and remaining decisions**

   This approach fits A→D because extraction produces a usable Crew application before remote executable delivery adds another failure domain. It preserves the existing experience and native-window machinery while giving Crew ownership of authoring and durable state.

   The main tradeoff is the trusted lane’s conversation boundary and bounded execution model. It is more deliberate work than injecting instructions into ordinary member turns, but the latter has no demonstrated tool authority and risks creating a second execution path. Trusted output is buffered: show durable tool/application progress while it runs, and do not promise streamed final assistant prose without separately implementing it.

   A credible rejected alternative is to extend legacy member execution with backend UI tools. That could retain existing native conversation sessions, but the packet does not establish a delivered general tool seam with the trusted lane’s authorization and recovery guarantees. It would enlarge execution-authority work before proving the demo. Native SwiftUI A2UI/CrewKit is excluded by the fixed architecture, and Flutter remains deferred.

   The uncertain fact most likely to change the recommendation is whether trusted-lane requests and replies can participate cleanly in Crew’s canonical conversation transaction and observation model. If that cannot be established, pause unit 4 and design one backend-owned tool seam within the existing member authority. Do not run both lanes for one conversation.

   Other engineering gates—Tauri loading origin, credential bootstrap, package closure, and bounded authoring size—require investigation, not new product decisions.

   Still-open Matt-only decisions are:

   - Whether to authorize the separate repair of the five existing Crew CI failures.
   - When to provide access to the real Mac recording environment for package qualification.

   All fixed choices remain settled: OpenPane name/repository, tarballs and pin records, unchanged Crew pairing, auth-neutral libraries, protected provider credentials, retained SSH launcher, retired RN stub, no compatibility layer or feature flags, and no additional pairing or attestation system.
