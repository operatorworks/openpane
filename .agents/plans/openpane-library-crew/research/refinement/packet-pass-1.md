Improve this selected implementation design while preserving the user's outcome and constraints. Trace it as a coding agent would. Identify concrete corrections to ownership, interfaces, sequencing, compatibility, error/recovery, observability, or verification. Prefer a smaller coherent correction. Propose another architecture only if evidence shows this one cannot satisfy a hard constraint. Do not implement, use tools, delegate, invoke skills, or edit files. All evidence is in this packet; identify gaps instead of inventing facts.
Map every explicit requirement to a plan location and acceptance criterion; flag missing coverage. Return findings with priority (blocking/improvement), plan location, supporting evidence/gap, implementing-agent failure mode and correction. Omit style-only preferences. If none, say No material findings after coverage. Check cross-repo ownership/pins/blocking consistently. Limit response to material findings plus concise coverage; no need to reproduce the plan.

# Request and fixed decisions (portable transcription)
Write an IMPLEMENTATION PLAN only. Do not implement code, merge, or open PRs. Use implementation-plan fully, with independent Opus, Sol and Grok CLI proposals and refinement. Never use fable or astra.
Goal: openpane becomes the library consumed by crew. Matt records Crew's own app on his Mac. In a real conversation the user asks “turn yourself into AOL Instant Messenger”; the agent restyles the whole app live with no off-camera steps, then each chat opens in a native window. Quality and real behavior outweigh speed. Buddy list plus two or three real chats must be visible, moved/tiled. No fake playback, manual theme activation, or composited windows.
Architecture already chosen: Option A phase 0 then Option D. Extract publishable TypeScript @openpane/core, @openpane/react, @openpane/shell (bundle format, revision manifest, NativeBridge keychain/notify/openWindow/share), @openpane/shell-server. Crew gateway serves versioned content-addressed executable shell bundles. Thin browser and macOS Tauri clients; Tauri creates native per-chat windows. Agent experience apply creates a new revision adopted by every connected client, through Crew. Option B native SwiftUI A2UI/CrewKit and iOS WKWebView shell are later/out of scope. Flutter deferred.
Rework openpane PR #148 at 789dc02; do not merge as-is: 7bde5a4 retires experience apply/refresh/prune. Preserve live experience styling alongside A2UI conversation surfaces and specify ordering. Do not modify PR during planning.
Main has examples/experiences/aim-classic with chats: separate; native pop-outs in chat_windows.rs; browser stays inline with honest notice. Direct Codex turns receive <openpane-ui> with exact scope/prefix. Read ui context, experience schema, display schema before authoring, as documented.
Crew baseline 9d6aea13 has native Apple apps, single WindowGroup, no web UI. Switchboard and AG-UI tarballs pinned by commit. Five stale tests/fixtures leave integration CI red: dependency only, fix waits on Matt's go-ahead, do not perform it here.
Defaults: keep openpane --ssh local launcher; retire React Native iOS stub; keep Crew invitation pairing unchanged and library auth-neutral. No new pairing, device lists/credentials/revocation/attestation or deadlines. Provider credentials stay protected. Keep openpane name/repo. Tarballs plus pin file, following Crew Switchboard precedent. No active users, no backward compatibility, no feature flags (confirmed by user). Any IaC requires Terraform and Pulumi Go parity.
Security: executable UI trust boundary is private NetBird/Tailscale overlay and single owner; consider signing, content addressing and rollback by hash. Live testing later on Spark with credentials: small real turns applying AIM through Crew plus multi-window verification, no secrets printed. Wrapper location supplied privately by user; refer portably as LIVE_KEYS_WRAPPER (outside repo).
Split stackable PR-sized packages across both repos, ordering/acceptance/rough effort/demo readiness. Later execution in separate session uses review-gauntlet with opus/sol/grok; PRs afterwards, Matt merges. List only still-open Matt-only questions clearly.
Primary plan .agents/plans/openpane-library-crew in openpane. Short crew README pointer to https://github.com/operatorworks/openpane/tree/plan/openpane-library-crew/.agents/plans/openpane-library-crew . Commit docs in both repos as Matt Spurlin <mattsp1290@gmail.com>, push plan/openpane-library-crew in both, no main/PR. Committed content excludes private names, hosts/IPs/tokens/home paths. Baseline openpane 739814a, crew 9d6aea13. Context inputs are read-only and remain outside committed packet; this transcription replaces private local paths and unrelated names with portable identifiers.

# Grounding brief

Planning date: 2026-12-12. Source baselines: openpane `739814af7147e6fb303003a593d72eecf0982fab`, crew `9d6aea13f42ec101a850b5037344e893c977b6c0`. PR #148 fetched read-only at `789dc02fe97e77cbc9683f5ffd2daf4ab4907bb4`. Both worktrees initially clean (`git status --short` empty); relevant dirty/untracked inventory empty, SHA-256 of empty inventory `e3b0c44298fc1c149afbf4c8996fb92427ae41e4649b934ca495991b7852b855`. New plan directory had no existing plan. Applicable OpenPane AGENTS.md supplied and read; no nested or Crew AGENTS.md found. Repository docs and Beans references exist; no tracker writes authorized or performed. Use proposed handoffs in this plan, not externally filed requests.

## Context inventory
- `crew-aim-demo-feasibility.md`: 11048 bytes; SHA-256 `5ee398f5e043f378f536286a601e8df1eee7d4f8d74a07240cbe9baa7b4bf214`; read in full.
- `crew-ci-savant-audit.md`: 6963 bytes; SHA-256 `46cbf6358efdbb7fb28aae5ad5ec7612fbb447ff8f59da941c3ede1803c45663`; read in full.
- `demo-recording-spec.md`: 24056 bytes; SHA-256 `f4be0474bf99120ed4d327bed464c89a997a323be66ad2b19b050feb74a12e3a`; read in full.
- `openpane-library-options.md`: 42381 bytes; SHA-256 `4d82bd5129b86112a641d6abaad83c33ca6cced750972cdcba8a61284605c51d`; read in full.

## Source conclusions and context reconciliation
Options input recommends B, but current explicit request supersedes that with A→D and resolves section 11 questions (local launcher, RN, auth, naming, distribution, Flutter). No re-asking. Demo input section 7.1 requires normal Crew → visible request → live buddy list → 2–3 native chats → wide desktop, landscape master at highest available resolution, cursor and readable UI; raw takes 2–3, up to 60fps when practical. Its 6–11-second reveal is an editorial aspiration, not permission to fake latency. Platform marketing specs and unrelated projects are not implementation contracts and need no current validation for this plan.
CI audit: five failures include notification-route coverage drift; recovery_github_reviews trigger exemption; v41 text fixture calling maintenance admission whose table arrives at migration 145; actual-service aggregator; codex conflict→command_conflict assertion drift. Three small fixes reportedly verified in scratch, maintenance fix not verified. Do not add a recovery barrier to recovery_github_reviews. No audit reproduction performed here. Matt must authorize separate CI repair; full integration release gate cannot pass on baseline.
Crew: src/service owns Postgres/Temporal gateway/run authority, packages/client portable commands/observations, apps/apple native UI only. No production web UI. docs/frontend-tools.md is a proposed contract, not delivered infrastructure. TrustedContextStore is real but alternative lane, mutually exclusive with legacy member turns; output is buffered. Ordinary Codex is read-only with no arbitrary shell, so the existing direct OpenPane CLI injection cannot simply be copied. A viable Crew authoring loop needs a deliberate backend-owned integration and visible canonical user request/reply, with no second execution authority.
OpenPane: packages/contracts and protocol pure types/decoders, packages/client store and journals, theme/primitives, apps/desktop rich React controllers and native shell, apps/host SQLite UI control and direct provider loop, extensions/crew remote service adapter + credentials. Extract rather than duplicate the app. Keep Switchboard server-side and local host optional. Avoid dependency cycle: move Crew-specific adapter/workspace ownership to Crew; no Crew import in generic OpenPane packages. Distribution runtime graph must close over tarballs, not workspace paths.
Shell (executable app), experience (bounded visual/layout data), and A2UI (conversation data) need distinct version/revision domains; shell restyle must not reset conversations, drafts, approvals or live surfaces. Existing native editor handoff has durable reservations and explicit phases; preserve single writer semantics.

## Applicable instructions
Overlay network is trust boundary for one owner. Add no pairing/invites/device management/attestation. Existing Crew pairing stays unchanged by explicit user decision; OpenPane library injects app-owned transport/auth and owns no service credentials. Every live edit later uses per-turn prefix and exact ConversationScope, after reading context and both schemas. No credentials in UI bundles/receipts. Proposed files/symbols must be marked new. No backwards shims or feature flags. Any infrastructure change in both Terraform and Pulumi Go. Planning artifacts only in this session.

## Evidence gaps / implementation gates
No implementation tests or live calls run in planning. macOS native runtime cannot be proved on Linux Spark; require real Mac package evidence in addition to Spark live backend/browser and protocol/multi-client tests. Need verify Tauri remote URL capability exposure on Mac, origin/loading security, package closure from clean consumer, Crew agent integration limits and dual revision adoption. No published OpenPane four-package pin yet; required consumer handoff blocked until implementation publishes qualified immutable artifacts. No request filing claimed.

## External contracts consulted
Tauri capabilities: https://v2.tauri.app/security/capabilities/ (checked 2026-12-12): permissions scoped per windows/webviews, remote access explicit; validate final loading origin and effective scopes. Tauri CSP: https://v2.tauri.app/security/csp/ (same date): CSP constrains script/style/resources; do not assume a local build policy protects server-delivered HTML. Final policy must cover gateway responses and native loader. Signing is integrity/provenance, not safety against a compromised authorized owner/gateway.

## Selected source evidence (all omitted excerpts remain in research/brief.md)

### openpane:apps/host/src/server.ts:275
```text
275:               } catch { throw new Error(`Codex CLI is unavailable. Install Codex ${CODEX_RUNTIME.version}, run codex login, and restart this host.`); }
276:               if (version !== `codex-cli ${CODEX_RUNTIME.version}`) throw new Error(`Unsupported Codex version ${version}. This app requires Codex ${CODEX_RUNTIME.version}. Install that version and restart this host.`);
277:               if (startup.kind === 'desktop') await promisify(execFile)(provider.executable ?? 'codex', ['login', 'status'], { timeout: 5000, maxBuffer: 4096, env });
278:               const codex = createCodexDriver({ cwd: provider.cwd, version: CODEX_RUNTIME.version,
279:                 ...(provider.executable ? { executable: provider.executable } : {}), env, append, readImage,
280:                 ...(uiCli ? { uiContext: (scope: ConversationScope) => `<openpane-ui version="1">\nThis host provides a UI CLI. argvPrefix: ${JSON.stringify([uiCli.node, uiCli.entry, 'ui', '--data-dir', owner.directory])}\nConversationScope: ${canonicalJson(scope)}\nAppend context, experience schema, display schema or targets to argvPrefix to discover the contract. Author visual data in the user-requested workspace and apply through this CLI, with existing approvals. Publish display data only to this exact scope. Keep provider credentials out of UI data.\n</openpane-ui>` } : {}) });
281:               driver = codex;
282:               break;
283:             }
284:           }
285:           drivers.push(driver);
286:           if ('ready' in driver) await driver.ready();
287:           if ('models' in driver) {
288:             discovered = await driver.models();
```

### openpane:examples/experiences/aim-classic/experience.json:151
```text
151:     "density": "compact"
152:   },
153:   "presentation": {
154:     "navigation": "rail",
155:     "chats": "separate",
156:     "chatWindow": {
157:       "width": 600,
158:       "height": 660,
159:       "titlebar": "native",
160:       "title": "agent-and-conversation"
161:     },
162:     "home": {
163:       "kind": "stack",
164:       "panes": [
165:         "agents",
166:         "conversations"
167:       ]
168:     },
169:     "transcript": "lines"
170:   },
171:   "stylesheet": "style.css",
172:   "assets": [
173:     {
174:       "name": "style.css",
175:       "mimeType": "text/css",
```

### crew:apps/apple/Mac/CrewMacApp.swift:1
```text
1: import SwiftUI
2: 
3: @main struct CrewMacApp: App {
4:     @NSApplicationDelegateAdaptor(CrewAppDelegate.self) private var delegate
5:     @State private var application = CrewApplication()
6:     @Environment(\.scenePhase) private var phase
7:     var body: some Scene {
8:         WindowGroup { CrewApplicationView(application: application).frame(minWidth: 700, minHeight: 600) }
9:             .defaultSize(width: 1100, height: 780)
10:             .commands { SidebarCommands() }
11:             .onChange(of: phase) { _, value in
12:                 if value == .background { Task { await application.background() } }
13:                 else if value == .active { Task { await application.foreground() } }
14:             }
15:     }
16: }
```

### crew:src/service/trusted-context.ts:12
```text
12: const snapshotSchema = z.strictObject({ scope: text(256), version: text(256), text: text(65_536) });
13: export type TrustedKey = z.infer<typeof keySchema>;
14: export type ContextSnapshot = z.infer<typeof snapshotSchema>;
15: export type TrustedClaim = TrustedKey & { requestId: string; generation: number; token: string };
16: export type AuthorizationPhase = "open" | "submit" | "dispatch" | "release" | "output" | "receipt";
17: export interface Authorization {
18:   ownerId: string; conversationId: string; scope: string; version: string;
19:   phase: AuthorizationPhase; requestId?: string; toolName?: string; arguments?: unknown; operationId?: string;
20: }
21: export interface RegisteredTool {
22:   name: string; description: string; inputSchema: Record<string, unknown>;
23:   kind: "read" | "effect"; maxArgumentBytes: number; maxResultBytes: number; deadlineMs: number;
24:   execute(input: { args: unknown; operationId: string; signal: AbortSignal; authority: Authorization }): Promise<unknown>;
25: }
26: export interface TrustedApplication {
27:   /** Immutable deployment identifier. Change when tool implementation/policy changes. */
28:   id: string;
29:   tools: readonly RegisteredTool[];
30:   /** Mandatory, fresh application policy check. Anything except true denies. */
31:   authorize(input: Authorization): Promise<boolean>;
32: }
33: export class TrustedContextError extends Error {
34:   readonly code: "denied" | "conflict" | "busy" | "stale" | "uncertain" | "limit" | "not_found";
35:   constructor(code: TrustedContextError["code"]) {
36:     super(`Trusted application ${code}`); this.name = "TrustedContextError"; this.code = code;
37:   }
38: }
39: export { canonical };
40: function freezeJson<T>(value: T): T {
```

### crew:src/service/trusted-context.ts:49
```text
49:     if (!trustedToolName.test(tool.name) || names.has(tool.name)) throw new TrustedContextError("conflict");
50:     names.add(tool.name); text(2048).parse(tool.description);
51:     if (tool.kind !== "read" && tool.kind !== "effect") throw new TrustedContextError("conflict");
52:     for (const [n,max] of [[tool.maxArgumentBytes,16_384],[tool.maxResultBytes,65_536],[tool.deadlineMs,30_000]]) {
53:       if (!Number.isInteger(n) || n < 1 || n > max) throw new TrustedContextError("limit");
54:     }
55:     if (tool.inputSchema.type !== "object" || tool.inputSchema.additionalProperties !== false || Buffer.byteLength(canonical(tool.inputSchema)) > 16_384) throw new TrustedContextError("limit");
56:     z.fromJSONSchema(tool.inputSchema); // Unsupported schemas fail during registration.
57:     const { execute: _, ...manifest } = tool;
58:     return manifest;
59:   });
60: }
61: interface SessionRow {
62:   owner_id: string; member_id:string; conversation_id: string; generation: number; native_thread_id: string;
63:   phase: "active" | "draining" | "deleted"; scope: string; context_version: string;
```

### crew:src/service/codex.ts:68
```text
68:   "threadId" | "runId" | "text" | "context" | "binding" | "checkpoint" | "signal" | "tools" |
69:   "dispatch" | "withNativeWrite" | "releaseBudget" | "onToolDelivered">;
70: 
71: const codexSandbox = "read-only" as const;
72: const codexSubagents = "off" as const;
73: 
74: function applicationPolicy(input: CodexApplicationInput, catalog: CodexModelPolicy) {
75:   return {
76:     instructions: "You are a trusted application assistant. Use only the registered application tools.\n" + input.context,
77:     tools: input.tools.map(({ name, description, inputSchema }) => ({ name, description, inputSchema: z.record(z.string(),z.unknown()).parse(JSON.parse(canonical(inputSchema))) })),
78:     builtInTools: [], sandbox: codexSandbox, subagents: codexSubagents,
79:     configArgs: codexTrustedConfigArgs, catalog,
80:   };
81: }
```

### crew:src/service/codex.ts:360
```text
360:         },
361:       },
362:       instructions: execution.lane === "application" ? execution.policy.instructions :
363:         "You are a BirbCrew coworker." + (member?.projectContext ? "\n" + member.projectContext : ""),
364:       ...(execution.lane === "application" ? { tools: execution.policy.tools } : member?.hold ? { tools: [{
365:         name: member.hold.tool,
366:         description: member.hold.tool === "record_work_item" ? "Ask the owner to record a work item." : "Ask the owner to choose the next step.",
367:         inputSchema: toolSchema(member.hold.tool),
368:       }] } : {}),
369:       builtInTools: execution.lane === "application" ? execution.policy.builtInTools : ["view_image", "request_user_input"],
370:       subagents: codexSubagents,
371:       route,
372:       ...(prior && { resume: { session: prior.session, ...(prior.fingerprint && { expectedHistory: prior.fingerprint }) } }),
373:     };
```

### crew:docs/trusted-application-context.md:21
```text
21:   process still runs each registered tool handler and the model request (see
22:   [native confinement](verification.md#native-confinement)).
23:   Codex uses app-server dynamic tools in the `application` namespace. It disables
24:   native shell, image, plan, user-input, web, plugin, and subagent capabilities.
25:   A native unsupported-tool refusal may finish as a harmless reply without
26:   invoking an application handler.
27: - Native checkpoints bind engine, owner/conversation scope, version, generation,
28:   context and tool manifest. Rotation creates a fresh engine-native session;
29:   old transcripts are **not** summarized into the new context. Cold restoration
30:   requires the matching checkpoint and, for Claude/Codex, the private volume.
31:   Missing/mismatched restoration fails; it does not silently create a replacement.
32: - One PostgreSQL-backed queue keeps the logical conversation and request IDs
33:   stable across generations. This is an alternative execution lane for a
34:   conversation with **no legacy member turns**, not a second lane alongside the
35:   old Temporal `submitTurn` workflow. Legacy turn admission rejects conversations
36:   attached to this seam. Do not start that workflow for a trusted conversation.
37: - This initial lane is bounded to 1,024 accepted requests per conversation,
38:   16 tool calls per request, a 170-second native turn deadline, 4 MiB checkpoints
39:   and 64 KiB final replies.
40:   It does not implement the separate unlimited-conversation/rollover request.
```

### crew:docs/frontend-tools.md:1
```text
1: # Frontend tools
2: 
3: A frontend tool is a tool whose handler runs in the owner's client, the AgentUI
4: desktop or iOS app, while a member's native agent waits for its result. Crew stores
5: the definitions, offers each call to one executor, records exactly one result per call
6: and hands the complete batch back to the native turn. Crew never runs the handler.
7: 
8: This document is the contract for that feature. It specifies the public API additions,
9: the durable states of a call and a batch, and how Crew uses Switchboard's frontend
10: restore contract. It adds only optional fields and new routes. Existing text submit and
11: observation semantics stay strict and unchanged. Bean `crew-lfk7` owns it. `crew-1rcl`
12: implements storage and the routes. `crew-avzm` integrates the native side and qualifies
13: it. Nothing here is implemented or advertised yet.
14: 
15: ## Status and gating
16: 
17: The `frontendTools` capability is **proposed, not advertised**. Crew must not return it
18: from `GET /v1/capabilities` until all of these hold.
```

### openpane PR148:apps/host/src/ui-cli.ts:50
```text
50:   let request: unknown;
51:   switch (commandName) {
52:     case 'targets': request = { op: 'targets', after: values.after ?? null }; break;
53:     case 'context': request = { op: 'context' }; break;
54:     case 'experience schema': request = { op: 'schema' }; break;
55:     case 'experience apply': case 'experience refresh': case 'experience prune':
56:       throw new UiRefusal('invalid-input', RETIRED_EXPERIENCE);
57:     case 'experience restore':
58:       if (!values.builtin) throw new UiRefusal('invalid-input', 'Restore requires --builtin');
59:       request = { op: 'restore', requestId: requestId(), expectedRevision: expectedRevision(), expectedRecoveryGeneration: integer(values['expected-recovery-generation']) }; break;
60:     case 'maintenance compact': request = { op: 'compact', expectedEpoch: integer(values['expected-epoch']), abandonWaits: values['abandon-waits'] === true }; break;
```

### openpane PR148:apps/host/src/ui-display-store.ts:15
```text
15:   readonly epoch: () => number;
16:   readonly checkScope: (scope: ConversationScope) => boolean;
17:   readonly transaction: <T>(run: () => T) => T;
18:   readonly readTransaction: <T>(run: () => T) => T;
19:   readonly capacity: (bytes: number, entries: number) => void;
20:   readonly notify: () => void;
21: }
22: 
23: export class UiDisplayStore {
24:   private readonly data: DisplayDatabase;
25:   private readonly pages: DisplayPages;
26:   constructor(private readonly options: Options) {
27:     this.data = new DisplayDatabase(options.db);
28:     this.pages = new DisplayPages(this.data, options.epoch, scope => this.checkScope(scope));
29:   }
30:   private checkScope(scope: ConversationScope): void {
31:     if (scope.hostId !== this.options.hostId) throw new UiRefusal('forbidden-scope', 'Display scope belongs to another host');
32:     if (!this.options.checkScope(scope)) throw new UiRefusal('unavailable', 'Display conversation is unavailable');
33:   }
34:   latest(scope: ConversationScope, surfaceId: string) {
35:     this.checkScope(scope);
36:     return this.data.latest(scope, surfaceId);
37:   }
38:   read(subscription: DisplaySubscription, options?: { readonly items?: number; readonly bytes?: number }) {
39:     return this.options.readTransaction(() => this.pages.read(subscription, options));
40:   }
```

## Additional implementation evidence verified after proposal packet
Crew `apps/apple/README.md` says root package is Linux-only and Mac clients install separately; new workbench/Tauri need standalone manifests/locks. OpenPane native `main.rs:96-116` validates loopback-only host URL; `chat_windows.rs:1332-1348` grants per-origin/window capability, so do not broadly relax it. `editor-bindings.ts:transferEditor` transaction moves draft/image/view ownership under binding and view locks. `trusted-context.ts:437-445` stores checkpoint/completed reply and offers authorized result read, with no call to the ordinary observation append path; atomic canonical projection is required new work. AIM manifest is 3,879 bytes, CSS 5,269 bytes, total 9,148 bytes before packing; limits still require bounded serialized staging. Wrapper was inspected without executing: executes supplied argv after sourcing private keys, including OpenAI; Crew profile variable mapping stays private. No tests/live calls were run.

Existing commands: OpenPane npm run verify = build/check/lint/test. Crew npm run build = build:client/build-native/typecheck; npm test; npm run test:codex; test:trusted; test:api; test:observers; check:openapi; scripts/verify --mode fixture; scripts/test-native-foundations accepts test file arguments and owns disposable Postgres. All proposed scripts in plan are explicitly new.

Selected rationale (provider-independent): use existing Crew trusted application lane for new first-party conversations; add atomic canonical output projection rather than expand legacy member tool supervisor. Prove compiled Crew phase 0 before dynamic executable delivery. Three independent proposals completed. Preserve exact argv-dispatch semantics, no new pairing, native source shared, signed immutable artifacts and honest pending receipts. Whole-app experience apply is bounded data, owner release controls executable code.


===== 00-overview.md =====
# OpenPane library consumed by Crew

Status: Blocked — complete Crew adoption and demo qualification require the explicit handoffs below. Initial OpenPane work packages are defined and can start in a separately authorized implementation session. Implementation has not occurred. This branch contains planning documents only; no PRs, merges, releases or live provider calls were performed.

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
| H4 Mac qualification | Matt coordinates environment | C5/C6/Q1 native/demo gate | Frozen packaged Mac client against live Spark Crew, 2–3 native functioning chats and evidence |

Crew is the intended first consumer; it imports no OpenPane library today. Other languages/platforms are prospective only. No new repository requested. H1/H2 are ordered implementation outputs; H3/H4 require external owner action. Marking them blocking does not prevent independent OpenPane planning/work.

## Open questions only Matt can answer

- **Blocking final integration:** when should the separately scoped Crew CI repair receive go-ahead? Do not perform it within these work packages.
- **Blocking Mac/demo qualification:** when is the recording Mac available for the joined packaged-client/live-Spark test? No remote access assumed.
- **Non-blocking implementation, before recording/publication:** narration/silent text, music, final end-card wording and external signing/notarization expectations if the demo build will be distributed beyond Matt's own Mac. Default rehearsal is local packaged build and typed request; no publication authorized.

All architecture, naming, distribution, local-launcher, pairing, RN and deferred-platform choices are already settled.

## Review coverage and snapshot

All three independent proposals completed through Opus/Claude CLI, Sol/Codex CLI and Grok/Cursor CLI. No usage-limit replacements. A PATH-scoped invocation selected an already installed genuine Cursor CLI after discovering the default command was a different executable; no login/config/install changes.

Constructive refinement pending. The final exact packet SHA-256 and reviewed numbered-file inventory will be recorded in `research/refinement/snapshot.json`; later local corrections will be listed separately. Planning status remains Blocked on the handoffs even when panel refinement completes. No implementation test has been passed or live behavior claimed during planning.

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


===== 01-readiness-and-a2ui.md =====
# 01 — Readiness and preserve experience authoring

## Gate G0: independent prerequisites

Owner: Matt. This is a plan, not permission to repair Crew CI or merge #148. Initial OpenPane packages can proceed after planning review; Crew adoption/release is blocked by the handoffs in [the overview](00-overview.md).

Baseline Crew integration failures come from the supplied CI audit, not from an experiment in this session:

| Check | Drift | Required external evidence |
| --- | --- | --- |
| consumer-contract | `tests/service/integration-api.test.ts` omits notification routes | Correct coverage or deliberate exclusion, passing contract check |
| native-service | `tests/service/content-erasure.test.ts` expects a recovery barrier on `recovery_github_reviews` | Correct exemption; never add the barrier that would prevent valid restored-phase writes |
| text-members | `tests/service/text-member-contract.test.ts` v41 fixture reaches maintenance admission requiring migration 145 | Deliberately chosen fixture repair or justified production change; isolated migration test passes |
| actual-service | Aggregates native-service | Upstream job and aggregator green |
| codex fixture | `tests/service/codex-registration.test.ts` expects `conflict` instead of `command_conflict` | Updated contract assertion passes |

CI repair is separate owner-authorized work, excluded from every implementation PR here. Do not quietly copy a scratch patch or waive these failures. Record the authorized repair commit and the actual green integration workflow URL when available. A flaky Temporal startup from a different run is not proof the five failures are environmental. Baseline reports may distinguish pre-existing failures; release still requires green relevant checks.

## O1: rework PR #148 before extraction (2–4 engineering days)

Existing source: OpenPane `739814a`; PR head `789dc02`; destructive policy change `7bde5a4`. Future work revises the existing PR under review; this session changes neither its branch nor metadata. Matt merges only after its revised behavior is qualified. No dependency pin may point at #148 as currently written.

Keep A2UI catalog, schemas, validator/reducer, forked SDK pin, action fences, terminal inertness and snapshot recovery. Rework retirement in `apps/host/src/ui-cli.ts`, `ui-protocol.ts`, `ui-store.ts`, `ui-endpoint.ts`, `server.ts`; frontend `ExperienceScope.tsx`, `experience-state.ts`, `personalization-storage.ts`, `use-personalization.tsx`, window policy and affected tests. Restore experience assets and discovery in addition to command acceptance. Replace tests whose expected result is inert archived styling or `RETIRED_EXPERIENCE` with positive coexistence tests. Do not broadly revert later A2UI correctness fixes.

Coexistence has three explicit domains:

- A shell bundle is full-trust executable React/TypeScript, built from pinned libraries. It supplies application components and fixed backend integration.
- An experience is bounded visual/layout data: theme, scoped stylesheet, local assets and Home/transcript/window policy. `experience apply`, `refresh`, `prune`, builtin restore, status/wait remain real. Applying a revised experience does not require arbitrary JavaScript execution by a conversation surface.
- An A2UI surface is scoped conversation data rendered inside that shell. Its surface revision, actions and terminal state are independent of the profile-wide desired appearance. A2UI cannot mutate window policy or publish executable shell code.

Revised `docs/architecture/ui-format-decisions.md` must state that A2UI is the conversation surface format, while whole-app experiences remain an agent authoring path. Revise `docs/customization/agent-experiences.md`, examples and `<openpane-ui>` hint to teach both paths. Agent reads `ui context`, `experience schema`, `display schema` first, uses exact per-turn scope/prefix, and preserves idempotency/expected revision. Keep recovery controls outside authored styles.

Acceptance: a real browser test applies AIM Classic and another non-AIM experience, sees actual Home/layout/CSS change, preserves an existing A2UI card and its action revision, then refreshes, restores builtin, and prunes safely. Test stale revision, exact replay, conflicting body, restart and lost response. A surface action admitted before restyle cannot execute twice after it. A hostile surface cannot change app appearance. Existing main experience tests are restored, not blanket-skipped.

Run `npm ci`, `npm run verify` using Node 24.22.3/npm 11.19.1. Extend existing `tests/host/ui-control.test.mjs`, `tests/host/ui-store.test.mjs`, `tests/protocol/experience.test.mjs`, `tests/application/experience-live.browser.test.mjs`, `tests/application/window-runtime.browser.test.mjs`; retain #148's `tests/application/a2ui-cutover.browser.test.mjs` for revised coexistence semantics. Full `npm run verify` is authoritative; do not invoke browser files directly without their existing harness setup. Mac qualification is additionally required in [07](07-macos-shell.md).

Ordering: O1 revised source and tests settle before O2 moves modules, so reviewers can distinguish policy correction from extraction. O2 may be prepared against O1's frozen reviewed head but must not publish until Matt merges it. If main advances, rebase/research affected paths; never treat old line numbers as current APIs.


===== 02-packages-and-distribution.md =====
# 02 — Option A phase 0: real consumable packages

## O2: extract generic core and React (4–7 engineering days, two stackable PRs)

Prerequisite: revised O1. Existing parents: `packages/`, `apps/desktop/src/application/`, `apps/desktop/src/shell/`, `packages/client/`, `packages/contracts/`, `packages/theme/`, `packages/ui-primitives/`. New package directories: `packages/core`, `packages/react`. All API names below are proposed, not already exported.

`@openpane/core` owns environment-neutral conversation scope/types, decoders/reducers, receipt/uncertainty vocabulary, A2UI catalog/schema/fixtures/validator and token data. Export `/a2ui` and `/tokens` explicitly. No React, DOM, Tauri, Node, Crew names or provider drivers in its compilation environment.

`@openpane/react` owns conversation UI, composer, approvals, A2UI renderer, inherited theme, Home panes, experience application and generic controller/window coordination. Extract from `ConversationView.tsx`, `Composer.tsx`, `DisplayCards.tsx`, `application-controller.ts`, `BrowserApplication.tsx`, `ExperienceScope.tsx`, `window-runtime.ts`, `window-coordinator.ts` and their dependencies. Replace app-private coupling with injected source/storage/window ports; do not publish wrappers that still import app source. Keep browser/Tauri loading and service branding in app entries. Move core client-store internals where ownership fits; do not create a duplicate journal.

Proposed `ConversationSource` binds explicit `ConversationScope` to list/open/observe/send/decide/cancel/status and display read/action operations, with declared capabilities and cancellation signals. Map it to existing `createConversationStore`, `ConversationActions` and command recovery. Expose all user-visible operations the retained UI calls. Unsupported features return typed unavailability; they never become inert controls. Scope and run authority are required parameters, never “currently active conversation.” Observation disconnect cancels observation only. Host owns command execution; client stores exact pending command identity for reconciliation.

Publish new packages with declarations, runtime JavaScript, CSS/assets/catalog/licenses. React is an exact-qualified peer range and only one React instance is installed. Internal dependencies either fold into the four public packages or ship as explicitly pinned closure artifacts; no `file:../../packages`, source aliases or undeclared private workspace dependency may survive in packed manifests. Keep internal workspaces only where they are real consumers of these exports. No backward re-export shims are required. Update downstream callers before deleting old entries, update lockfile in the same PR, and retain strict ambient-boundary tests under `packages/adapter-tests`.

Acceptance: OpenPane reference app builds using public exports; a clean temp consumer outside the monorepo installs only emitted archives and declared peers, imports every documented entry, bundles/render-tests a conversation, A2UI and theme, and passes pure-ES core and DOM React compilation. Pack-list test rejects credentials, native transcripts, tests-only dependencies, unrelated apps and build caches. Node-only code never appears in browser output. Use `npm run verify` and a proposed `node scripts/verify-library-packages.mjs` (new under `scripts/`) that packs and installs in a disposable consumer. New verification must inspect `npm pack --dry-run --json`, runtime imports and resolved dependency closure, not just TypeScript aliases.

## C1: move Crew adapter ownership and adopt pins (2–3 days)

Prerequisite: O2's qualified immutable archives; O3 supplies shell packages before final adoption. Crew adds proposed `packages/openpane-source/` and retains its own `packages/client/`. Move service-specific transport, operations, workspace views and credential lookup from OpenPane `extensions/crew/` into Crew-owned code, converting to the new source port. The old extension's `run.mjs` boots a second OpenPane host without `uiCli`; it is not the target runtime. Crew workbench must talk to Crew's authority directly.

Avoid circular staging: first OpenPane public packages exclude the in-repo Crew extension from their artifact graph; Crew imports those packages and owns the adapter. Delete the old extension/workspace references and `vendor/crew-client` only after Crew adapter tests pass, in O5. The optional OpenPane `--ssh` launcher remains useful for local agents without a mandatory Crew dependency. If the owner later wants it to load a Crew extension, it can install the independently Crew-owned artifact; do not hardwire it into OpenPane core.

## O4/C1 release contract (1–2 days OpenPane + 1 day Crew)

New OpenPane `scripts/pack-library.mjs` and release documentation produce a same-source set of four tarballs, including O3 shell/server. New Crew `vendor/openpane/<source-revision>/` and `scripts/vendor-openpane.mjs` follow actual `vendor/switchboard/switchboard.json` precedent (the precedent is not literally named pin.json). Proposed `pin.json` records source repo/commit/tree, Node/npm, package names/versions, archive SHA-256, npm integrity, license notices, public contract versions, native source checksum and qualified test evidence. Lockfile and dependencies change together. Consumers never resolve sibling working directories or floating branches.

First deliverable/unblock evidence: immutable archive set available at reviewed merged OpenPane commit, with all hashes and clean consumer result. Crew verifies bytes before install; offline reinstall uses retained tarballs. A pack rebuild gets its own archive hash; byte reproducibility is not assumed. OpenPane keeps its repository/name. No registry or new repository is needed. No release publication happens during planning.

Crew root package explicitly targets Linux. New `apps/workbench` and `apps/desktop` need self-contained package manifests/lockfiles and portable dependency installation for Mac, following the separation already documented for `apps/apple`. Do not tell Matt to run root Crew `npm ci` on macOS or remove the server's OS guard. Add path-filter coverage for new apps, packages, scripts and release pins in Crew CI. C1 verification: `npm ci`, `npm run build`, `npm run typecheck`, `node scripts/verify-client-package.mjs`, proposed pin verifier, then isolated workbench install/build.


===== 03-shell-contract-and-trust.md =====
# 03 — Shell contracts, executable trust and recovery

## O3: shell format and server library (4–6 engineering days; two PRs)

Prerequisite: O2 public type boundaries. New `packages/shell/` and `packages/shell-server/` under existing `packages/`. `@openpane/shell` has browser-safe codecs/client interfaces and separately addressed native source assets. `@openpane/shell-server` is Node-only, with injected durable storage, build runner and authorization. It imports no Crew Postgres schema, credentials or routing policy. OpenPane retains its SQLite reference adapter; Crew owns its Postgres adapter. Extract semantics from `apps/host/src/ui-store.ts` and revised #148 display storage, rather than adding a second local revision coordinator.

## Proposed type and ownership contract

| Domain | Identity | Writer and invariant |
| --- | --- | --- |
| Executable shell | `ShellArtifactV1`: format version, entry path, ordered asset descriptors `{path,mime,bytes,sha256}`, library pin digest, bridge ABI | Trusted build worker writes immutable content-addressed bytes; no remote dependencies |
| Visual experience | Existing validated ExperienceBundle and digest | Agent authoring produces bounded tokens/CSS/layout/assets; no scripts |
| Desired UI | `UiRevisionV1`: installation/profile ID, monotonically increasing sequence, shell artifact hash, experience hash or builtin, contract versions, signature | One durable server transaction selects a revision with expected sequence and idempotency key |
| Surface | exact ConversationScope, surface ID, publication ID, independent surface revision | Conversation's backend display store validates A2UI and actions |
| Applied UI | revision + artifact/experience hashes + document incarnation + visual/placement outcomes | Each actual client window reports its own result; selection never implies paint |
| Bridge | `NativeBridgeV1` with `capabilities`, `keychain`, `notify`, `openWindow`, `share` | Native app owns methods and validates callers; browser reports unsupported capabilities |

Use the existing canonical JSON/digest rules with a format-specific domain separator. Reject unknown mandatory versions, duplicate/unsafe paths, symlinks, redirects, type mismatches and assets outside the manifest. Freeze limits in O3 schemas/tests: proposed 32 MiB shell total, 256 assets, 8 MiB per asset; retain experience manifest/CSS/PNG limits from discovery. These are format capacities, not new auth deadlines. Archive verification caps decompressed bytes as well as compressed input.

A new UI revision is a manifest selecting immutable shell and experience bytes. `experience apply` always advances that manifest sequence, even when the executable hash is unchanged. `refresh` keeps the selected content/sequence but increments delivery generation, as main does. An owner-reviewed shell release builds a new executable hash and then selects a new revision. Agents do not publish executable code. A rollback selects retained old content hashes in a NEW sequence; it never decreases the sequence or resets replay history. Surface revision and request epoch are separate fields.

Proposed `ShellStore` transactions combine compare-and-set selection, durable operation receipt and revision-change outbox. Expose `context`, `select`, `status`, `refresh`, `restoreBuiltin`, `acknowledge`, `watch`, `prune`; freeze exact signatures in O3 type tests before C2 uses them. Reads/notifications carry installation/profile/sequence. Watch reconnect gets full current state plus cursor, never trusts an in-memory broadcast as the only delivery record. Late ACKs from another profile/incarnation/revision cannot mark current delivery healthy.

Keep live windows on the last verified usable revision until the candidate is completely validated. Acknowledge actual paint after layout and resource readiness, and placement separately. Hidden, departed, pending, failed, unsupported and superseded are explicit outcomes. New windows join current desired state but do not rewrite an earlier receipt's frozen cohort. Structural changes wait for IME composition to end; newer apply/restore cancels older candidates. Preserve draft/selection/attachment and editor identity outside component instance lifetimes.

## Executable UI trust policy

The private overlay and single owner are the trust boundary. Crew's gateway supplies executable application code, so a compromised authorized gateway/build worker can compromise connected UI. Content hashes prevent undetected byte substitution; they do not establish code safety. A signature from that same compromised authority does not repair the trust boundary. Keep provider credentials out of bundles, source maps, logs, receipts and JS storage.

Use signed manifests (proposed Ed25519, one owner-managed signing key) binding sequence, profile, exact asset list/digests and bridge ABI. Keep private signing material in server configuration and verification public key in native bootstrap/configuration; no pairing, host attestation, validity deadlines or per-device keys. Key replacement is an explicit owner configuration operation. Browser bootstrap trusts the overlay gateway origin and its configured trust root; a root supplied by a compromised origin is not an independent trust guarantee. Tampered hashes/signatures refuse before activation, leaving previous healthy content.

For browser, gateway serves a small trusted loader; verify manifest and asset bytes before executing candidate modules, or serve a verified immutable module tree with a loader-enforced digest map. Final implementation must demonstrate that checking after import is impossible. No external script/import/font URLs or arbitrary dynamic imports; build plugin validates the complete import graph. For native, a bundled recovery loader verifies/downloads content before loading it from a stable app-owned origin. Use a manifest-backed asset handler, stable origin/IndexedDB across revisions and narrow registered bridge commands. This keeps gateway code supply while avoiding broad remote-origin IPC grants. Mac probe in O3/O7 must qualify module/resource loading and storage behavior; if it cannot, stop and review a concrete constrained alternative instead of wildcarding remote capabilities.

Apply CSP to actual served browser HTML AND native asset responses: closed executable sources, no eval, no arbitrary network/frame/base/object navigation; stylesheet/resources restricted to validated experience assets. Add write-route Origin checks and reject cross-site form writes. Cache hashes as immutable; context/desired selection is no-store; bad cache entries are purged and refetched with size caps, no silent acceptance. Existing Tauri `.remote(...)`/navigation rules in `chat_windows.rs` and loopback-only `--host-url` parser in `main.rs` require deliberate adaptation, not removal. [Tauri capability rules](https://v2.tauri.app/security/capabilities/) scope native exposure per window/webview; [CSP guidance](https://v2.tauri.app/security/csp/) informs resource restrictions. The server response policy must be tested independently of build-time Tauri config.

`keychain` accepts only app-owned named slots, never arbitrary service/account lookup. Provider credentials and Crew's backend owner token are excluded. Notification/share receive bounded user content; no arbitrary process launch or filesystem access. `openWindow` takes a typed ConversationScope, geometry/policy and idempotent transition ID, not a URL or script. Validate installation/profile/window role and single editor reservation in native code. A browser bridge returns unsupported for native windows, retaining the existing honest inline notice.

Recovery belongs to the trusted loader/native menu, not candidate React: builtin appearance, last healthy revision, hash rollback and connection diagnostics remain reachable when JS fails. Preserve saved work; recovery never sends a conversation message. Prune cannot remove selected, last healthy, acknowledged cached dependency or pending-delivery references; enforce capacity and explicit retention instead of silently evicting needed rollback bytes. Rollback cannot undo full-trust code's external effects or a database migration. Keep protocol/schema migration rollback separate from content rollback.

Verification: `npm run verify`; proposed package/format conformance tests install emitted shell/server tarballs. Fault cases: signature/hash/size/path rejection, crash between content staging and selection, concurrent select conflict, lost response/replay, outbox restart, stale client ACK, hidden window, newer revision during IME, offline reconnect, bad boot and recovery, prune with active references. No production implementation or disposable runtime probe was run during planning.


===== 04-crew-gateway-and-state.md =====
# 04 — Crew gateway and durable UI state

## C2: durable UI state and conversation surfaces (4–7 engineering days; two PRs)

Prerequisites: O3/O4 qualified four-package artifacts, C1 pin, independently authorized CI repair for final integration qualification. Proposed files under existing `src/service/`: `ui-gateway.ts`, `ui-store.ts`, `ui-postgres.ts`; proposed next migration(s) under `src/service/sql/`, allocated after the actual latest migration at implementation time (baseline ends at 151). Exact names/numbers settle before writing code.

`createGateway` in `src/service/gateway.ts` currently authenticates bearer before routing. Add explicit UI route dispatch without weakening existing `/v1` auth. New `/ui` app entry and UI read/write/event routes are proposed. Phase 0 serves the fixed compiled payload; C6 later enables the verified loader and `/ui/assets/<hash>/<path>` artifact routes. The gateway's trusted deployment configuration maps this single overlay installation to its one owner; it must not take owner ID, tool catalog, credentials or authority from a prompt/body. The browser uses same-origin app endpoints; a server-side adapter supplies protected owner credentials if it calls existing owner API. No owner token goes into browser JS, URLs or bundles. Existing Apple invitation/device routes and policy remain untouched; the new shell adds no enrollment or device-management flow. A deployment binds the UI listener only to the intended overlay/private interface and proves it is not publicly exposed. This is host deployment policy, injected through auth-neutral OpenPane interfaces.

For UI writes verify same-origin requests and bounded JSON; reject untrusted Origin, cross-site form submissions and arbitrary fetch destinations. Authenticated backend authoring reaches the same service through the fixed CLI/tool facade in [06](06-agent-authoring.md), not an unauthenticated publish endpoint. Static immutable bundle reads convey no authority to mutate desired selection. Large bundles travel through bounded asset/build storage operations, not a trusted tool JSON argument. Serve correct MIME, size and CSP; refuse traversal or missing manifest entries.

Postgres owns: content-addressed artifact/experience metadata and retained bytes or private blob references; profile desired selection with monotonic sequence; operation receipts; last healthy references; delivery participants; revision outbox. Select and receipt/outbox commit atomically. Immutable assets stage and validate before selection; crash leaves an unselected candidate, never a partially selected tree. Cleanup distinguishes staged orphan assets from pinned selections. A unique `(owner,profile,operationId)` plus body digest makes exact retries read their original receipt; different body conflicts. Compare-and-set uses the expected UI sequence. Persist recovery generation separately. Restore after database recovery fences old epochs and requires reconciliation of uncertain operations before new authoring.

Clients subscribe to a durable UI revision feed, separate from per-conversation AG-UI. Reconnect starts with a current snapshot/high-water cursor; gaps reset from authoritative state. An offline client adopts current desired state after reconnect rather than replaying intermediate visuals. Bound subscribers/queue/retained feed; slow consumers receive reset/unavailable, never silent event loss reported as successful adoption. UI instance identity keys storage to gateway installation/profile, not mutable UI hash.

Port #148 `UiDisplayStore` behavior through a storage interface; do not import its SQLite `DatabaseSync` into Crew. Crew Postgres owns per-conversation A2UI publications, receipts, snapshot paging/tombstones and action admission. Preserve `ACTIVITY_SNAPSHOT` with `activityType: a2ui-surface`, `replace: true`, `content.a2ui_operations`. Reuse core validators and package-owned conformance cases. Delivery must join a coherent conversation snapshot/high-water and later changes; reconnect cannot clear an active surface or resurrect a deleted one. Extend `observation.ts` or an explicitly scoped display feed with reset semantics before the UI advertises surfaces; do not just forward whichever events happen to be live.

Action admission validates owner + exact ConversationScope + surface ID + expected surface revision + allowed action. A new code/appearance revision cannot retry, widen or terminally reactivate an action. Durable action IDs/body digests suppress duplicates; ambiguous acknowledgements require status reconciliation with the same ID. Current run/connection/terminal fences from #148 remain effective. Receiving an A2UI JSON batch never executes shell code, opens windows or supplies styles/URLs.

Compatibility/migrations: no old-client compatibility or feature flags; publish exact bridge/catalog/format versions in capability discovery and refuse unsupported mandatory versions visibly. New tables use Crew's migration, maintenance, audit and recovery conventions. Recovery/erasure coverage must include new content-bearing tables and events. Hash-only global audit/telemetry holds operation ID, sequence, digest, state and bounded refusal code; never prompt, CSS, tool content or credentials. Do not add host/runtime attestation. Test new state against database restore and content erasure without reintroducing the audited trigger bug.

Acceptance: two independent clients fetch the same immutable shell, a selected experience is adopted by both, restart preserves selection/receipts, stale CAS and conflicting replay refuse, hidden client stays pending until actually painted, and a reconnecting client catches up. A surface published before restyle survives it and gateway restart; stale/duplicate/terminal actions refuse. Capacity refuses cleanly without pruning another conversation. Unauthorized origins and credential-bearing artifact fixtures fail.

Verification on Linux with disposable Postgres/Temporal: `npm run build`, `npm run typecheck`, `npm run check:openapi`, `npm run test:api`, `npm run test:observers`, `npm run test:trusted`; use `scripts/test-native-foundations <new-ui-test-files>` where only Postgres is needed. New `tests/service/ui-*.test.ts` and fixtures extend the contract/integration workflow, with commands added in the implementing PR. Keep test DB credentials private to harness; do not paste connection strings in evidence. Full `scripts/verify --mode fixture` and relevant integration jobs are release gates after external CI repair, not claimed passed here.


===== 05-crew-workbench.md =====
# 05 — Crew's first-party workbench, first at build time

## C3: compose a real Crew application (3–5 engineering days)

Prerequisites: C1 pin/source adapter and C2 UI state/source contracts. New `apps/workbench/` under Crew's existing `apps/`, with its own portable npm manifest/lockfile, Vite entry, application composition and tests. It imports built public OpenPane exports; it contains Crew identity, navigation, workspace and integration adapter. It does not start `apps/host`, load OpenPane's old `extensions/crew/run.mjs`, or dispatch through an OpenPane local provider. Crew remains authoritative for every real chat.

Phase 0 is a working first-party app with a fixed compiled payload: browser assets served by Crew gateway; Tauri embeds this same compiled payload. It proves the extracted kit before mutable executable delivery. C6 later replaces delivery with the verified loader; no temporary feature flag or permanent second application implementation. O3's manifest/bridge types can be used before dynamic artifact selection is exposed.

Proposed source adapter maps explicit `{hostId,conversationId}` to a stable Crew installation ID and canonical Crew conversation UUID. It owns no second server journal. List/open use actual owner-scoped member/conversation APIs and paginate fully; existing device API is job-oriented and cannot be assumed to provide equivalent Codex conversation semantics. Discovery reports qualified model/engine/capability, no fake “online” status. The buddy list derives from real configured agents and conversations. Only authored navigation layout changes; actual application actions remain live.

New authoring-capable conversations use C4's trusted lane from their first turn. Historical member-lane conversations can be shown without silently migrating native sessions; explain their actual capabilities and offer an explicit new conversation. No dual-lane admission for one conversation, hidden auxiliary authoring chat or off-camera terminal activation. The visible composer, durable user message, tool progress, final reply and receipt belong to the same logical conversation.

Expose send, cancellation, approvals/human answers, command status/reconciliation, transcript observation/reset, A2UI surface actions and draft persistence through typed ports. Enable controls only when qualified; display typed unsupported states for capabilities the trusted lane does not supply. No fake approval cards or synthetic provider output. Preserve existing client uncertainty semantics: lost acknowledgement retains exact request identity/body; observation reconnect does not submit; auto-retry cannot duplicate a request. A failed storage write disables sending with the draft still recoverable.

Keep controllers/stores, draft/attachment data, subscription cursors and editor bindings outside experience-driven component remounts. `ConversationView.tsx` currently depends on app-private controllers and experience hooks; phase-0 acceptance must exercise this dependency closure, not a toy component imported alongside a separate Crew UI. Test IME during restyle, disabled/active send, keyboard/focus, accessibility and reduced motion. Brand the app Crew because Crew owns its source, transport and launch artifact; keep OpenPane attribution in about/license material.

Browser acceptance: normal Crew appearance → typed request → real progress → full-app AIM buddy list/line transcript. Two independent browsers paint the selected experience without reload or losing drafts/A2UI. Browser reports “Separate chat windows require a supported desktop launcher” and remains inline; it never claims native window success. New native chats are verified in [07](07-macos-shell.md).

Verification: isolated `npm --prefix apps/workbench ci` and `npm --prefix apps/workbench run build` (new scripts established by C3), package consumer check, browser tests run by proposed `npm --prefix apps/workbench test`. Tests use the actual gateway and source adapter with deterministic providers for offline correctness, clearly labelled fixtures. They do not count as live provider qualification. Include initial app deployment smoke test before C6's executable loading. Root Crew `npm run build` remains the Linux service build.


===== 06-agent-authoring.md =====
# 06 — Agent authoring through Crew's existing trusted lane

## C4: trusted UI application and canonical conversation projection (4–7 engineering days; two PRs)

Prerequisites: C2 state/contracts and C3 composer/source integration. Existing `src/service/trusted-context.ts`, `trusted-runner.ts`, `trusted-native.ts`, `codex.ts`, `observation.ts`; proposed `ui-application.ts`, `ui-authoring.ts`, `ui-conversation-output.ts` under existing Crew `src/service/`. New first-party conversations attach to `TrustedContextStore` before their first request. Never submit them to legacy Temporal member turns. Backend schedules `runTrustedRequest` using only owner/conversation key; provider credentials stay in existing private profiles. Start with the qualified Codex trusted driver, preserving exact configured model, native confinement, empty built-ins, generation checks and usage metering. Additional engines require their own qualification; no fallback model.

The current trusted lane buffers replies and is not integrated with ordinary AG-UI transcript publication. This is required implementation, not assumed existing behavior. On admitted submit, persist canonical user text once in the conversation output ledger keyed by request ID, in the same transaction as trusted request admission. On trusted completion, persist the assistant message and run outcome atomically with trusted completion/checkpoint, after authorization recheck. Inject a narrow transactional output hook rather than asynchronously mirroring SQL after the fact. Extend observation snapshot/reset/tail and receipt adapters to read these committed messages. Resume with stable message IDs and no duplicate final reply; metadata/progress may stream while final prose stays buffered. Generation rotation, erasure and failure must fence content consistently across both ledgers. Do not expose private tool results or context text in observation/audit.

Register at most three proposed tools so the existing eight-tool application cap remains unchanged:

- `openpane_ui` executes allowlisted UI commands as a structured argv vector, not an arbitrary shell command.
- `openpane_ui_asset_write` stages bounded experience manifest/CSS/PNG chunks under a server-owned workspace identity. No absolute paths, traversal, arbitrary files or executable content.
- Optional read-only `openpane_ui_asset_read` retrieves staged/current authoring inputs with bounded paging if the first tool's read operations do not cover it. Omit it if redundant.

Each Crew turn receives a fresh `<openpane-ui>` context item with exact ConversationScope and an explicit argv prefix. Unlike direct OpenPane's real Node CLI prefix, Crew's prefix names the registered argv dispatcher; the hint states precisely how to invoke it. Preserve `openpane-ui` command vocabulary and semantics: the real CLI and this dispatcher parse into the same typed request/service, so documentation and future operator recovery do not diverge. Do not pretend the agent has unrestricted terminal access. Keep the canonical user message separate from the hint.

The agent must read `ui context`, `experience schema`, `display schema` before authoring. Enforce the read prerequisites on the current trusted claim; a stale/generation-changed context requires rediscovery. Scope is backend-bound; supplied scope must match, and omission cannot select the active window. Applying appearance is profile-wide by design, but authority comes from this exact conversation's registered application. Display publications remain strictly conversation-scoped. Context returns selected hashes, revision, epoch and recovery generation without credentials.

Stage authoring inputs with proposed 8 KiB raw chunks; validate serialized arguments remain within existing 16,384-byte tool cap, base64 overhead included. Read results stay within 65,536 bytes, each operation under 30 seconds, whole turn under existing 170 seconds and 16 calls. AIM's existing manifest/CSS total 9,148 bytes before packaging, so it is a useful seed, not proof every authoring sequence fits. Embed/serve the example as a documented authoring seed, read through bounded discovery; the agent must actually apply or edit it in response to the visible request. No prompt-specific keyword interceptor or canned success response. Include a second unrelated restyle request proving this is a general authoring path.

`experience apply --directory` resolves only the staged virtual directory. Both the CLI and tool dispatch share validation and return the same revision receipt. The service-derived operation ID supplies idempotency; no new ID on an ambiguous effect. Persist the operation-to-request binding before selection. Retry returns original receipt after fresh authorization. If a trusted tool outcome is uncertain, status reconciliation looks up this binding instead of reapplying. A tool may return committed/pending immediately; `wait` is a separate bounded read so slow/hidden windows cannot exhaust the effect deadline. Agent reports pending/failed/departed windows honestly.

Executable shell publication is an owner release operation from reviewed Crew source. The agent authoring tools accept bounded experience and A2UI data only. This satisfies the live whole-app restyle without adding a remote code-writing/build service. Shell code updates use C6's artifact pipeline. The trusted tool registry cannot be supplied by a browser, prompt or A2UI batch. Crew's proposed frontendTools/client-executor work and its Switchboard dependency remain outside scope.

Tests: trusted request never enters legacy workflow; exact prompt appears once; completion/snapshot atomicity; generation invalidation during apply; crash after selection before trusted acknowledgement; duplicate call/status recovery; malformed/oversized chunk; wrong scope; unknown argv; missing discovery; no credential or built-in shell access; bounded calls/deadline failure leaves current UI healthy. `npm run test:trusted`, `npm run test:codex`, C2 UI tests and actual observation integration prove canonical content. New test fixtures under `tests/service/` exercise real dispatcher/services, not a canned renderer.

Live acceptance later: through the normal Crew composer, a small real Codex turn reads discovery and applies AIM. Save redacted evidence of request/message identity, selected revision and per-window outcomes. A second real non-AIM edit demonstrates no fixed demo trigger. Turn count and budget caps are set before launching; stop after a failed prerequisite rather than repeatedly spending provider calls. Do not claim live calls were run while planning.


===== 07-macos-shell.md =====
# 07 — Native chat windows, then server-delivered executable shells

## C5/O3-native: shared native runtime and Crew Mac app (4–7 engineering days)

Prerequisites: O3 bridge contract, C3 app and C4 authoring; phase-0 browser works. Existing OpenPane `apps/desktop/src-tauri/src/chat_windows.rs`, `chat_window_records.rs`, `chat_window_storage.rs`, `chat_windows/`, `keychain.rs`, `main.rs`; frontend `window-context.ts`, `window-runtime.ts`, `window-coordinator.ts`, `editor-bindings.ts`, `native-ui-relay.ts`.

Extract generic native window/storage primitives into a proposed Rust library source artifact owned by OpenPane under new `packages/shell/native/` (existing parent `packages/`). Include that source and its Cargo metadata/license in the shell tarball; pin its digest with the npm artifact set. Crew's proposed `apps/desktop/src-tauri/` consumes those exact extracted sources via the vendoring script, not copied/edited forks or a sibling Git path. OpenPane reference app consumes the same crate. Keep provider setup and local host supervision in OpenPane app, Crew auth/transport/branding in Crew app. Cross-package/native source tests must qualify an unpacked tarball, not only workspace paths.

First ship the compiled C3 UI in Crew's new Tauri app, with standalone portable JS dependency install/build. It is the Crew-owned Mac app for the demo, alongside the existing SwiftUI apps. Do not add windows to `apps/apple/Mac/CrewMacApp.swift` as a substitute for this chosen architecture. Later Option B/CrewKit and iOS WKWebView remain deferred. Proposed `apps/desktop/package.json` defines `build`, `tauri:bundle`, `verify:mac`; root Crew remains Linux-only.

Preserve reservation protocol: assigned → requested → source-saved → transfer-committed → source-released → target-ready, with explicit failed/inline-ready paths. Keep transition ID, binding revision, writer generation, per-view drafts/images and recovery grants. Source saves and relinquishes ownership before target becomes writable. Duplicate opens focus the existing exact-scope window; foreign scope/window label/origin is refused. Main becomes the buddy list/catalog after AIM paints; active/new chat placement follows committed policy. The native `openWindow` bridge is a typed front door into this coordinator, not an independent generic WebView creator.

Keep a stable app-owned storage origin across revisions. Local IndexedDB keys include installation/profile, exact scope and view identity; content hash is not a storage namespace. A hash in the origin would strand drafts on each release. Native broker/window labels stay scoped to installation and canonical conversation. Make existing `ChatWindows` origin-based records work with the stable loader origin; tests prove no collision between two configured installations. Browser is inline with truthful notice and no popup pretending to be native.

AIM uses current `600×660`, native titlebar, compact gray/beveled styling and line transcript. macOS traffic lights remain native; CSS cannot recreate Windows titlebar controls. Reuse the existing example's assets/semantic styling, then verify whole-app chrome, Home, transcript, controls and detached windows with readable Mac fonts. Keep keyboard navigation, contrast, focus and recovery usable. Do not rename synthetic fixture chats to look like live people.

Acceptance on a real Mac: apply from a real Crew turn while an editor has an unsent draft; buddy list plus 2–3 native chat windows exist, move/tile independently and send real messages to the intended scopes. Repeated buddy clicks do not create duplicate editors. Close/reopen, main window close, hidden child, gateway outage, native creation failure and relaunch retain drafts and honest placement state. Apply a second experience and builtin restore while children exist; geometry policy and pending IME do not destroy work. Linux protocol tests cannot substitute for this evidence.

## C6: Option D artifact loading and adoption (3–5 engineering days, after phase 0)

Prerequisites: working C3–C5 compiled app; O3/O4 format/server/native archive pin and security tests; C2 Postgres state. Crew adds proposed `scripts/build-shell.mjs`, `scripts/select-shell.mjs`, `src/service/ui-artifacts.ts` and trusted-loader entry under `apps/workbench/`. Browser and Tauri now fetch versioned, content-addressed code built from reviewed Crew source and pinned OpenPane packages. Publish/select requires the configured owner release path; the agent's experience operation selects a new manifest revision with the same executable hash and new visual hash.

Remove the temporary fixed-payload mounting entry after loader qualification, keeping a minimal bundled recovery loader and builtin recovery UI. This is delivery migration, not a parallel client architecture or feature flag. Implement C2's asset/selection endpoints and durable notification outbox here if not needed by phase 0. Browser loads verified modules; native downloads and verifies before executing from its manifest-backed stable origin. Define/export loader ABI mount/checkpoint/dispose with version refusal and no hidden compatibility adapters.

When executable content changes, each live window checkpoints drafts/attachments/cursors, waits for IME completion and single-writer transition safety, then disposes/remounts. Superseding revisions cancel earlier candidates; no forced timeout that discards composition. Every connected window eventually adopts the current desired compatible revision when safe, reporting pending while deferred. New windows choose current desired verified content. Do not defer adoption silently until next launch. Rollback selects old retained hashes under a new sequence, and the trusted loader stays operable if React crashes. Restore surfaces and command state without resending any effects.

Mac qualification must specifically prove custom protocol MIME/module imports/CSP, storage origin persistence, denied navigation/iframes/new-window URLs, scoped IPC, app-namespaced keychain and recovery menu. Existing `main.rs` accepts only loopback `--host-url`; do not loosen that reference launcher to arbitrary remote URLs. Crew's loader gets a configured overlay endpoint through its own validated application configuration. Effective capability permissions must admit only the expected local loader origin/window roles. Remote gateway content gets no wildcard IPC.

Future commands: `npm --prefix apps/workbench run build`, `npm --prefix apps/desktop ci`, `npm --prefix apps/desktop run tauri:bundle`, `npm --prefix apps/desktop run verify:mac`. C5 must define those scripts and pin the actual macOS Rust/Xcode/Tauri toolchain; current planning does not claim they exist. Run native Cargo tests against the shared source on Mac and OpenPane `npm run desktop:package` only if that command exists at implementation head; otherwise use the verified current package script, never invent a passed command. A Linux-only package pass is not Mac qualification.


===== 08-qualification-and-demo.md =====
# 08 — Qualification and recording readiness

## Q1: qualify both repositories and real behavior (3–5 engineering days)

Prerequisites: all implementation packages, qualified immutable pin set, separately authorized Crew CI repair, actual Mac access. Execute in a separate session; use review-gauntlet with opus, sol and grok seats before opening PRs. Matt merges reviewed PRs. Do not use fable or astra.

## Layered evidence

| Environment | Procedure | Required observations |
| --- | --- | --- |
| Clean package consumer | Install exact four tarballs and native sources without sibling checkout | Types/runtime/CSS/catalog/asset closure, notices and source pin all match |
| OpenPane Linux | `npm ci`, `npm run verify` | Reference app/local host still work, pure core boundary, experience/A2UI coexist, retained `--ssh` launcher |
| Crew Linux fixtures | `npm ci`, `npm run build`, `npm run typecheck`, `npm test`, `npm run test:trusted`, `npm run test:codex`, `npm run test:api`, `npm run test:observers`, `npm run check:openapi`, `scripts/verify --mode fixture` | Single run authority, atomic user/reply projection, UI revision/receipt/action/reconnect and recovery tests |
| Spark live backend/browser | Small real provider turns through Crew and two independent clients | Real AIM apply and non-AIM edit, exact scope, selected manifest, actual paints, no manual activation |
| Spark multi-window protocol | Three client/window actors with distinct document IDs; real browser contexts where possible | Cohort receipts, hidden/pending/offline/reconnect/supersede and failed placement; no claim of native Mac evidence |
| Packaged macOS | C5/C6 verified build commands and real Tauri windows, connected to Spark Crew | Verified executable loading, native titlebars/placement, draft/writer safety, 2–3 working chats and cross-client adoption |

The Spark live gate and Mac native gate are both mandatory. The same candidate Crew gateway on Spark can serve the Mac thin shell for the live multi-window journey. If a Mac cannot connect during that run, Spark evidence remains partial; do the joined live journey later. No Linux Tauri port or browser popup feature is part of this plan.

## Live run procedure (future, not performed)

Use the supplied private wrapper through a local `LIVE_KEYS_WRAPPER` environment variable. Its actual location is retained in the private session instructions, not this repository. Invocation contract: `"$LIVE_KEYS_WRAPPER" node tests/proof/openpane-aim.mts` from Crew, after implementing that proposed harness under existing `tests/proof/`. The wrapper provides OpenAI credentials to the child without printing them; privately map the needed credential into the existing Crew profile resolver. Do not assume it configures every Crew profile variable. Never print environment, source credential files, set shell tracing, or put credentials in argv, fixtures or reports.

Start a disposable isolated Crew state/DB/Temporal configuration on Spark; do not mutate an existing production profile. Record source revisions, package/asset hashes, model identifier, bounded token/call budget and redacted result codes. Use synthetic neutral chat content. One initial real turn asks exactly “turn yourself into AOL Instant Messenger” through the actual UI/normal submission endpoint. Observe discovery calls, staged experience, committed apply, per-window paint/placement and final real reply. One small follow-up authors a different visible edit; use fixtures for repeated failure cases. Initial budget: two successful live turns, with at most one diagnostic retry after fixing a concrete issue; no repeated paid-loop probing. Reconcile uncertain requests before any retry.

Before each live authoring operation the agent reads current context and both schemas, then uses the supplied prefix and exact ConversationScope. Evidence must link the visible canonical user request to the backend trusted request, effect operation, selected revision and actual clients. Capture input→selection→paint→placement timing without retaining prompt/provider dumps. Screenshots and logs remain private until manually scrubbed; committed summary contains hashes/status, not home paths, network addresses, names or content-bearing transcripts.

Inject faults through fixtures first: lost select reply, stale revision, duplicate operation/action, reconnect during active A2UI, tampered code/hash/signature, unsupported bridge, failed native open, child crash, hidden window, IME apply/supersede, gateway restart and hash rollback. Test no duplicate message, decision or provider turn. For actual Mac multi-window, verify writer identity and send/reply in each real chat; a screenshot of three empty WebViews is insufficient.

## Demo-readiness checklist

- [ ] Matt-authorized external CI repair has a commit and relevant green workflow evidence; no baseline failure waived.
- [ ] Revised #148 preserves authoring and A2UI; all four packages are consumed from qualified immutable pins.
- [ ] Crew-owned browser and packaged Mac app use Crew's one execution authority; no hidden OpenPane host.
- [ ] Normal appearance is visible before the typed/spoken request; typed is the default reproducible path.
- [ ] Agent applies the change live from that request; no terminal step, manual theme activation or keyword-triggered canned response.
- [ ] Entire app becomes a recognizable AIM buddy list with real data and live controls; A2UI/drafts/approvals survive.
- [ ] Buddy list plus two or three independent native chat windows remain visible; each sends a real turn and receives its intended response.
- [ ] Move/tile the actual windows; native traffic lights/titlebars behave normally.
- [ ] Another connected client adopts the same revision; browser inline limitation is truthful.
- [ ] Restore builtin and rollback by retained hash work without deleting messages/drafts or retrying effects.
- [ ] Matt rehearses on his Mac using the exact candidate artifact and Spark gateway; actual reveal latency is recorded honestly.
- [ ] Stage uses neutral demo names/data; notifications, private paths, addresses, tokens and personal content are out of frame.
- [ ] Capture landscape at highest practical resolution with readable UI/cursor, up to 60 fps if smooth; retain 2–3 raw takes. Show request, reveal, pop-outs and wide desktop. Do not shorten real behavior by secretly applying off camera.
- [ ] Editorial targets from supplied spec: about 25–30 seconds, square/vertical/landscape cuts possible; timing is not a correctness deadline. Captions/crops and any publishing need Matt's separate sign-off and are outside this implementation.

Nothing above was run in planning. No claim of demo readiness until evidence is recorded for the exact frozen candidate and both environments.


===== 09-execution-handoff.md =====
# 09 — Execution handoff

Implementation has not occurred. Execute later in isolated branches/worktrees, preserving unrelated edits. Re-read current instructions, source and baselines before starting. This plan authorizes no CI repair, deployment, release, PR or merge on its own. The later session uses review-gauntlet (opus, sol, grok); open implementation PRs after review, and Matt merges.

## Dependency-ordered stack

One row is a coherent work package; split the explicitly marked rows into the stated PRs. Estimates are focused engineering days, not deadlines; Mac access and owner decisions add waiting time.

| Order / ID | Repo / PR boundary | Prerequisites | Acceptance and verification | Effort |
| --- | --- | --- | --- | --- |
| O1 | OpenPane: rework existing #148 | Matt reviews changed policy; no merge as-is | [01](01-readiness-and-a2ui.md): positive experience/A2UI coexistence and `npm run verify` | 2–4 |
| O2a | OpenPane: core extraction | O1 reviewed source | [02](02-packages-and-distribution.md): pure ES core, public imports, no service/ambient leaks | 2–3 |
| O2b | OpenPane: React extraction and reference consumers | O2a | Actual app/controller/composer/theme/surface behavior from packed exports; `npm run verify` | 2–4 |
| O3a | OpenPane: shell format/bridge/native source contract | O2a/b | [03](03-shell-contract-and-trust.md), [07](07-macos-shell.md): closed asset graph, signature/hash/version tests, extracted native crate | 2–3 |
| O3b | OpenPane: shell-server/storage ports and local self-consumer | O3a | SQLite reference uses one coordinator; transaction/replay/recovery/paint tests | 2–3 |
| O4 | OpenPane: qualified release artifact set | O1 merged by Matt, O2/O3 | Four same-source tarballs/native source with digest/integrity/notices and clean consumer proof | 1–2 |
| C1 | Crew: vendor pin + source adapter ownership | O4 published usable merged pin | [02](02-packages-and-distribution.md): offline install, client contract verification, no sibling paths | 2–3 |
| C2a | Crew: Postgres UI selection/receipt/feed adapter | C1 | [04](04-crew-gateway-and-state.md): atomic CAS/outbox/restart, injected auth, recovery/erasure tests | 2–3 |
| C2b | Crew: A2UI publications/actions/observation | C2a | Surface snapshot/reconnect/tombstones/action fences; API/schema checks | 2–4 |
| C3 | Crew: compiled browser workbench | C1/C2 | [05](05-crew-workbench.md): real source, normal UI, drafts/approval capability states, two browsers | 3–5 |
| C4a | Crew: canonical trusted conversation output/admission | C2; C3 port definitions | [06](06-agent-authoring.md): same request/reply projected atomically, never dual lane | 2–3 |
| C4b | Crew: UI dispatcher/staging/per-turn hint | C4a, C3 | Real discovery/apply/status, budget/uncertainty tests and small Spark live turn | 2–4 |
| C5 | Crew + OpenPane native artifact qualification: compiled Mac client | O3 native pin, C3/C4 | [07](07-macos-shell.md): real Mac per-chat windows and single editor, standalone Mac install/build | 4–7 |
| C6 | Crew: Option D gateway artifacts + verified loaders | Working phase-0 C3–C5, O3/O4 | Signed/hash-checked server code, live revision adoption/checkpoint/recovery, Mac security gates | 3–5 |
| O5 | OpenPane: delete moved Crew integration + RN stub | C1 adapter qualified; reference consumers pass | Remove `extensions/crew`, `vendor/crew-client`, `apps/ios`, workspaces/build/CI/docs references; `--ssh` still launches local providers; `npm run verify` | 1–2 |
| Q1 | Both: qualification evidence/docs | All above; external CI repair; Mac | [08](08-qualification-and-demo.md): all relevant integration green, Spark real turns + real Mac demo checklist | 3–5 |

O3a/O3b combined effort is 4–6 days. Indicative total is 35–60 focused engineering days across roughly 16–18 reviewable implementation PRs plus the #148 rework; do not turn this into a rushed demo deadline. Integration failures or library seam discoveries can change effort. Quality gates determine readiness.

Parallelism: types/contracts first. After O2a, React and server extraction can be prepared in separate worktrees only against frozen port definitions; O3/public artifacts reconcile before release. After C1/C2 contracts settle, C3 view composition and C4 trusted projection can proceed independently, then integrate. Native contract/source extraction can begin with O3, but Mac acceptance waits for real Crew UI. C6 starts only after a usable Option A phase-0 app exists. O5 cannot delete an adapter before Crew owns/test-consumes it. Do not interleave extraction and #148 semantic reversal in one review.

## External dependency/request map

These are proposed planning handoffs, not filed/accepted tracker requests. The repositories reference Beans; use their current canonical tracker for implementation status later, without creating hub files in source. No new repository is needed.

| Handoff / owner | Canonical planning location | Consumer, affected packages | Blocking status / exact unblock evidence |
| --- | --- | --- | --- |
| H1 OpenPane library release / OpenPane maintainer, Matt merges | [02 release contract](02-packages-and-distribution.md) | Crew demonstrated target (currently consumes no OpenPane library); C1–C6/Q1 | Blocks Crew adoption: reviewed merged source + four retained archives/native source + pin hashes/integrities/notices + clean consumer report |
| H2 #148 coexistence / OpenPane maintainer, Matt merges | [01](01-readiness-and-a2ui.md), [existing PR](https://github.com/operatorworks/openpane/pull/148) | OpenPane and Crew authoring; O2–O4/C4 | Blocks extraction publication: revised tested PR source/commit with no experience retirement, merged by Matt |
| H3 Crew CI repair / Matt authorization, separate Crew implementation owner | [01 gate G0](01-readiness-and-a2ui.md) (supplied audit retained privately) | Crew current integration baseline; Q1/release | Blocks final integration readiness: Matt's go-ahead, independently reviewed repair commit, relevant integration jobs green; excluded work here |
| H4 Mac qualification / Matt coordinates machine/access | [07](07-macos-shell.md), [08](08-qualification-and-demo.md) | Actual Crew Tauri client; C5/C6/Q1 | Blocks native/demo readiness: exact packaged candidate on Mac, joined live Spark run with 2–3 native functioning chats and redacted evidence |

No downstream consumer besides Crew is claimed demonstrated. Flutter, SwiftUI/CrewKit and iOS WKWebView are future consumers/phases only. Creating a request later does not establish a usable pin or qualification.

## O5 cleanup and regression details

Remove the React Native stub at `apps/ios` and corresponding native project, primitive native entry usage, root workspace/scripts/lock/dependency references and stale iOS update claims. Keep native Apple CrewKit apps untouched. Remove old OpenPane Crew adapter/vendor assets and service-specific docs/fixtures/build hooks only after C1 migration. Update boundary tests to enforce no Crew imports in generic published packages; no old-name compatibility aliases. Keep `extensions/coworkers` working via public packages and keep provider-token protection. Keep local/SSH OpenPane launcher, browser fallback, builtin restore and shared native window implementation qualified. No pairing or attestation acceptance item may be added during cleanup.

## Stop/go rules and definition of done

Stop the affected package when a source assertion is false, package closure fails, canonical trusted output cannot share a transaction, effective native origin/security is unqualified, or an external blocker lacks evidence. Record owner and exact unblock action. Do not work around these gates with playback, manual activation, a second agent runtime or disabled tests.

Done means reviewed merged source/pins consumed in Crew; real browser and native clients share desired revisions; ordinary visible request triggers real agent authoring through Crew; independent native windows preserve drafts and intended chat identity; A2UI stays live; recovery/rollback retain work; fixture/integration/live/Mac evidence passes for the frozen candidate; all [demo checklist](08-qualification-and-demo.md) items are checked. Evidence reports hash/sequence/receipt/outcome and never credentials or private infrastructure. The implementation session may prepare PRs after the requested gauntlet; Matt controls merge and recording/publication.

Deferred: Option B native SwiftUI A2UI renderer/CrewKit adoption, iOS WKWebView shell, Flutter, Rust shared conversation core, browser pop-outs, Linux Tauri port, frontend-tools executor, arbitrary agent-authored executable JS, registry distribution and changes to Crew invitation pairing. No IaC required; any later listener/TLS/deployment infrastructure must ship Terraform and Pulumi Go parity in the same package with equivalent validation.
