Focused follow-up on a refined selected implementation plan. Do not implement, use tools, delegate, invoke skills, or edit files. Verify whether the revised action service boundary and crash-safe admission, snapshot reconciliation, and screenshot bootstrap close the material gaps. Flag only remaining material issues (priority, evidence, correction), and say No material findings if there are none. Keep the underlying host-owned display architecture and the approved scope. Do not re-open stylistic preferences. Limit output to 650 words.

Verified supplemental repository evidence: apps/host/src/api.ts case submit calls host.conversation(scope,actor).submit(command); host local-host.ts:440-502 calls SqliteStore.admit before provider dispatch and returns the existing command receipt for duplicates. Its ConversationPort.receipt looks up actor-owned commands. UiStore uses ui.sqlite, existing synchronous transaction/readTransaction callbacks, and tracks WindowContext and display subscriptions through state/relay. Native child UI relay is only needed for display paging, while chat clients already use the conversation service to send prompts. Root desktop:build exists. Both catalog and AG-UI SDK disposable probes now include the actual pinned package bytes. Use the revised numbered plan below as authoritative.


===== research/request.md =====

Invoke $implementation-plan with plan name "a2ui-shared-format" for the repository at /workspace/op-sessions/openpane (GitHub operatorworks/openpane). You are on branch feat/a2ui-shared-format, created off origin/main. Do NOT ask the user any questions: every answer you need is below. Planning only. Do not implement code, do not open a PR, do not merge, and do not provision anything.

## Hard rules for this run
- Use the Claude, Codex and Grok subscription CLIs for the three panel seats exactly as the skill describes (opus, sol, grok). CLAUDE_CODE_OAUTH_TOKEN is already unset in this environment so the claude CLI uses the real claude.ai subscription login; keep it unset. Never print any token.
- Do NOT use the Fable or Astra models anywhere (no extra Fable/Astra plan reviews).
- Write the plan to /workspace/op-sessions/openpane/.agents/plans/a2ui-shared-format/ (00-overview.md, numbered work files, NN-execution-handoff.md, plus research/ with brief, decision, proposals, refinement and dispositions per the skill). Look at .agents/plans/extensions-nav-crew-coworkers for this repo's plan conventions.
- When the plan is finished, run: git add .agents/plans/a2ui-shared-format && git commit (message like "plan: a2ui-shared-format implementation plan") && git push -u origin feat/a2ui-shared-format. Do NOT open a pull request. Do not commit anything else. Do not push to main.
- Never put tokens, passwords or real secrets in the plan or research files.
- NEVER check out, modify, or run mutating commands in the beans hub at /home/box/.beans/hub (shared; hand edits have broken it before). Read-only inspection with cat/grep and read-only bn commands (bn show/list/doc list/status) is fine. Do not run bn sync, bn update, bn create etc.

## Application context (user-confirmed by Matt Spurlin, the owner, on 2026-12-11T00:00:00-05:00)
- has_active_users: false
- backward_compatibility_required: false
- feature_flags policy: Matt said no feature flags (ship it). Both booleans are false, so record feature_flags as "not-applicable" and note in the text beside the JSON that the policy is no feature flags.
- confirmed_at: 2026-12-11T00:00:00-05:00. Compute confirmation_digest exactly as plan-format.md specifies. Treat these as confirmed by the user. Do not leave the plan Blocked on application context.

## Standing rules from Matt that apply
- AGENTS.md in openpane forbids device pairing, invite links, device credentials, attestation. Do not add any; a plan must not make them acceptance criteria.
- Any IaC in operatorworks must support both Terraform and Pulumi Go. This chunk has no IaC, state that in the plan.
- Matt prefers charmbracelet for Go CLIs (not relevant here, no Go work expected).

## Goal
Adopt A2UI 1.0 (https://a2ui.org/, released Nov 17 2026, Apache-2.0; a streaming JSON component-catalog format for agent-authored UI, with official React and Flutter renderers; check https://a2ui.org/renderers/ and the spec pages with web access for the real 1.0 message types, catalog mechanism, data-model binding, actions, and the exact npm package names/versions of the official React renderer, and how custom catalogs are defined/validated) as THE format agents use to describe UI in openpane. Rationale from research (/home/box/research-partner/ideas.md ideas #3 and #4, read them): one custom A2UI catalog is the shared contract that openpane's React UI and, later, flutter-foundation (https://github.com/mattsp1290/flutter-foundation, a Flutter client foundation by the same owner) both implement; W3C DTCG design tokens back it; AG-UI can carry A2UI; MCP Apps (sandboxed HTML) remain as an escape hatch for free-form content. Expectation: "mostly the same" across renderers, NOT pixel-identical.

## First-chunk scope (openpane repo only)
1. Convert openpane's palette v1 JSON (12 color roles; see packages/theme/src/palette.ts, color-tokens.ts, docs/extensions/customization-guide.md and docs/design/theme.md for the V1 palette file contract and light/dark pairs) into W3C DTCG design tokens (Design Tokens Format Module, check the current stable spec for $type/$value/$description/groups/aliases/color value format). Decide: DTCG as the source of truth with generated palette/CSS variables/theme (--aui-color-*) and a native-theme output, vs DTCG as an export/import format alongside the palette v1 file. Since there are no active users and no back-compat required, prefer replacing palette v1 file handling with DTCG if that is cleaner, but justify the decision and keep the 12 semantic roles, light/dark pairs, validation and origin-local persistence/recovery behavior intact. Define the token pipeline (source tokens -> generated TS/CSS for desktop DOM and RN native -> checks that generated files are up to date), and consider how flutter-foundation's semantic tokens will consume the same tokens later (document only).
2. Define a custom A2UI catalog spec (JSON Schema) in openpane as the shared contract other renderers will implement. Decide the concrete component list (keep it small and justified, informed by the existing packages/ui-primitives components such as Button, Text, Surface, TextField, plus layout containers, lists, cards, images, etc.), props, data-binding and action rules, which actions are allowed (no arbitrary code, no network/navigation escapes, no credentials; actions route to host-controlled handlers), accessibility requirements (44px targets, labels, focus), theming via semantic token names only, validation behavior for unknown components/props (degrade safely), and a versioned catalog id/URI. Put the catalog + schema + fixtures (golden A2UI message streams and expected tree/descriptions) in a shared location a second renderer can consume without importing React (e.g. a packages/a2ui-catalog or packages/contracts subfolder; decide). Include conformance fixtures.
3. Render A2UI in openpane's React desktop UI using the official A2UI React renderer, carried over AG-UI in conversations. openpane vendors an AG-UI fork under vendor/ag-ui (tarballs, provenance, qualification evidence; inspect vendor/README.md and vendor/ag-ui/*/README.md, provenance.json and manifests). Investigate how AG-UI carries A2UI (AG-UI has generative-UI support and A2UI integration; check docs.ag-ui.com / a2ui.org for how A2UI messages ride as events, e.g. custom/activity/tool-result events) and design the exact path host -> AG-UI -> React: how an agent emits A2UI (via a tool, activity event, or structured message), how packages/host and packages/client/packages/protocol transport it, how apps/desktop renders it inline in a conversation, how user actions flow back to the agent through the host, and how streaming updates and replays/history work. Confirm vendored AG-UI package versions suffice or document a vendor-bump work item with provenance requirements (see vendor/README.md rules). Must reuse packages/ui-primitives for visual styling where the official renderer allows custom component mapping, so rendered A2UI looks native to openpane.
4. MCP Apps (sandboxed HTML) as the escape hatch for free-form content: scope only what is needed to DEFINE the policy and a minimal hook (sandboxed iframe, CSP, no host credentials, explicit user-visible boundary, message channel limits), and decide whether a minimal working sandboxed renderer lands in this chunk or is designed-only with a follow-up bean. Justify. Check how it relates to existing frontend tools and the executable-UI / agent experiences system (docs/customization/agent-experiences.md, the "openpane-ui" CLI, experience schema, display schema, cards).
5. Screenshot tests for the React renderer: deterministic screenshot tests (decide tool: Playwright component/browser tests vs existing repo test infra; check what the repo already uses, e.g. tests/ and apps/desktop; must run on Linux CI, with pinned browser/fonts, light and dark themes, reduced motion, and committed baselines handled sensibly) rendering each catalog fixture. State exactly how baselines are generated and updated and how this is wired to CI (all GitHub Actions run on Linux).
6. Record decisions (approved wording, use verbatim):
   a. "Agent-authored UI uses A2UI 1.0 with openpane's custom catalog. A2UI is the only allowed declarative UI format. There is still no openpane-specific config or layout DSL."
   b. "Customization of the app itself (extensions, shell) stays React/TypeScript. Agents describe UI in A2UI, which any renderer can draw."
   These narrow the earlier decisions "No config/layout DSL" and "All customization is React/TypeScript". The plan must record them in openpane's own repo docs: AGENTS.md (a short section) and a decisions doc inside openpane docs (decide path, e.g. docs/architecture/ui-format-decisions.md or the most fitting existing doc), and must update any existing openpane docs that describe agent-authored UI formats (docs/customization/agent-experiences.md, display/experience schemas, customization guide) so they do not contradict "A2UI is the only allowed declarative UI format". IMPORTANT: investigate what existing agent-authored declarative formats openpane has today (experience schema, display schema, cards, executable UI bundles, 'openpane-ui display schema'); the plan must say whether each is replaced by A2UI, kept because it is executable React/TS customization (allowed per decision b), or migrated, and reconcile this with decision (a). Since there are no users and no back-compat, prefer deleting superseded declarative formats over keeping adapters, but only if it fits this chunk; otherwise create a clearly scoped follow-up with an explicit removal work package.
   The canonical decisions doc docs/agentui-decisions.md lives in the beans hub project at /home/box/.beans/hub/projects/agentui/docs/ (read-only for you). Investigation by Op: bn (the beans CLI) has doc subcommands list/new/backlinks only; there is NO bn doc edit/update command, and docs there are plain markdown files committed in the hub git repo. The plan must NOT edit the hub. The plan should (i) record the decision wording in openpane's own docs, (ii) include in the execution handoff and overview a clearly marked manual step for Matt: how to update agentui-decisions.md in the hub (give the exact replacement text for the two decision lines "All customization is React/TypeScript, not the earlier proposed hybrid layout/config language." at "Final user decisions", and the "Do not revive ... a config-first/hybrid layout DSL ..." sentence, plus an added bullet for the A2UI decision), so Matt or the beans owner can apply it through the proper hub workflow. You may check bn --help read-only to confirm there is no better mechanism, and mention any alternative such as a bn request or handoff as an option only, not to be run by the plan or implementer.

## Non-goals
- flutter-foundation catalog implementation and any cross-renderer (React vs Flutter) screenshot comparison: that is the NEXT chunk; this plan should only make them straightforward (portable catalog, tokens, fixtures, renderer-agnostic conformance expectations). Document the contract the next chunk will implement.
- Moving openpane desktop to Flutter (decided: not now).
- Pixel-identical rendering across renderers (Taffy / custom painter): out of scope, deferred.
- iOS React Native A2UI rendering: decide and justify whether any of it is trivially in scope (for example, consuming the shared tokens in the native theme is likely trivially in scope; a native A2UI renderer is probably not). If not in scope, say so and describe what a follow-up needs.
- Device pairing, attestation (forbidden by AGENTS.md).
- Any change to crew, switchboard or latchlane repos.
- No real production credentials, no publishing packages.

## Background to read first (all local on this box)
- /workspace/op-sessions/openpane (this repo): AGENTS.md, CLAUDE.md, README.md, package.json, docs/**, packages/{theme,ui-primitives,client,contracts,host,protocol,sdk}, apps/{desktop,host,ios}, vendor/README.md and vendor/ag-ui, tests/, scripts/, .agents/plans/extensions-nav-crew-coworkers (plan format example). Stack: Tauri 2 + React 19/Vite desktop, React Native 0.86 iOS, Node 24 TypeScript host. packages/ui-primitives has desktop.tsx/native.tsx; the extension SDK is full-trust React/TypeScript.
- Research notes: /home/box/research-partner/ideas.md (ideas #3 and #4).
- Read-only reference of the hub decision record: /home/box/.beans/hub/projects/agentui/docs/agentui-decisions.md and the sibling docs in that folder (agentui-architecture-and-acceptance.md, agentui-plan.md etc.) to find every place that states the two superseded decisions so the manual-step text is complete.
- Web: you may use web search/fetch for a2ui.org, the A2UI GitHub repo, npm, docs.ag-ui.com, and the W3C DTCG spec to get real, current, verifiable facts. Cite URLs and versions in research/. If A2UI 1.0 details cannot be verified, say so in the plan and mark the assumption rather than inventing APIs.

## Things the plan must decide and document (do not leave them as questions for Matt unless truly blocking)
- Final package/file layout for tokens, catalog, fixtures, renderer integration and tests; npm dependency pins (exact versions) and license/provenance handling for A2UI packages (Apache-2.0) in line with vendor/README.md and dependency rules in the repo.
- The AG-UI transport design for A2UI (event type(s), host emission API for agents, size limits, validation on host before forwarding and again on the client, how invalid messages are surfaced).
- Security model: A2UI is data not code; no script execution; allowed actions; URL/image policy (no remote fetch of untrusted URLs or document the allowlist); how actions are authorized by the host; no credentials in surfaces.
- Token pipeline and generated-file checks; catalog versioning.
- Work packages in dependency order with exact verification commands (use the repo's real npm scripts; check package.json), definition of done. Size for ONE implementation session followed by one review-gauntlet cycle; keep packages clearly ordered and don't sprawl. If something is too large (for example MCP Apps renderer, legacy format removal), split it explicitly into a follow-up and say so.
- Open questions for Matt: classify each as blocking or non-blocking per the plan format; prefer to decide and record the assumption.

## Handoff (put this in the NN-execution-handoff.md)
A SEPARATE, fresh Codex CLI session will implement this plan on the SAME branch (feat/a2ui-shared-format, in /workspace/op-sessions/openpane), working through the work packages in order and committing as it goes, then run $review-gauntlet to review the result. After that, Op (the orchestrating agent) will open a pull request for Matt to review and merge; agents never merge. The handoff must tell the implementer: stay on feat/a2ui-shared-format, read the plan end to end, run the listed verification commands per package, run $review-gauntlet at the end with seats opus,sol,grok (run with CLAUDE_CODE_OAUTH_TOKEN unset), do not use Fable or Astra models, do not open a PR or merge, never edit the beans hub, never print or commit secrets, and surface the manual hub-doc step for Matt in the final summary.

## When finished
Print a short summary: key design choices, work packages, catalog components, A2UI flow host->AG-UI->React, token pipeline, tests, how the hub decision doc will be updated, the final plan file list, open questions (blocking vs non-blocking), whether Status is Ready, and the commit SHA that was pushed.


===== research/brief.md =====

# Shared proposal brief

Target operatorworks/openpane, feat/a2ui-shared-format at 739814af7147e6fb303003a593d72eecf0982fab. Initial index and worktree clean, including no relevant dirty or untracked inputs. Planning only. Matt confirmed on 2026-12-11T00:00:00-05:00 that there are no active users, no backward compatibility requirement, and no feature flags. Single user over private overlay. No pairing, device credentials, attestation, production credentials, package publication, infrastructure, or edits to any other repo or shared Beans hub. IaC absent. No user questions. Scope one implementation session and one later review gauntlet.

## Outcome

Adopt A2UI protocol 1.0 as the sole declarative agent UI. Preserve executable React/TypeScript app customization. Use one versioned renderer-independent custom catalog with golden streams, portable structural/accessibility expectations and semantic DTCG light/dark tokens. Later flutter-foundation implements the same contract with semantic parity. Desktop stays Tauri/React 19, RN 0.86 consumes native color output, and mobile A2UI rendering is deferred unless trivial. Decide palette replacement vs exchange, catalog and props, validated host ingress/AG-UI/replay/React, host-controlled action return, Linux screenshot tests, and minimal MCP Apps policy/hook vs renderer. Map existing declarative experiences, metrics cards, CLI schemas and executable bundles with explicit removal or migration. Include implementation instructions for local docs and an owner-only exact hub decision edit. Research ideas #3/#4 support shared tokens and renderer-agnostic contract, with no Flutter desktop migration or pixel parity.

Approved decisions:

- Agent-authored UI uses A2UI 1.0 with openpane's custom catalog. A2UI is the only allowed declarative UI format. There is still no openpane-specific config or layout DSL.
- Customization of the app itself (extensions, shell) stays React/TypeScript. Agents describe UI in A2UI, which any renderer can draw.

## Upstream evidence

- [A2UI v1.0 schemas](https://a2ui.org/specification/v1.0/schemas/), [messages](https://a2ui.org/reference/messages/), [catalog authoring](https://a2ui.org/guides/authoring-components/) and [SDKs](https://a2ui.org/concepts/sdks/). Wire version literal is "1.0". createSurface can initialize inline, updateComponents upserts flat IDs with root, updateDataModel applies JSON pointer updates, deleteSurface removes. Bindings use @path, functions @call. Action includes name, surfaceId, sourceComponentId, timestamp, resolved context and optional userMessage. Catalog definition includes component definitions and optional functions, with an ID advertised out of band. Validate offline. Reject mixing/functions if unnecessary.
- [Registry React](https://www.npmjs.com/package/@a2ui/react/v/0.17.0) and [registry core](https://www.npmjs.com/package/@a2ui/web_core/v/0.17.0). npm view and disposable npm pack verified both official 0.17.0, Apache-2.0, React 19 compatible, React Zod ^3.25.76 peer. Packed README confirms protocol 1.0 support and public MessageProcessor, A2uiSurface, createComponentImplementation, CommonSchemas from web_core/v1_0. Some older renderer index crawls list 1.0 as planned. Installed artifacts are stronger React evidence. Flutter implementation qualification belongs to later work.
- [AG-UI events](https://docs.ag-ui.com/concepts/events), [AG2 transport](https://docs.ag2.ai/docs/user-guide/a2ui/server/) document ACTIVITY_SNAPSHOT and the integration convention a2ui-surface/content.a2ui_operations. This convention is separate from core AG-UI and OpenPane can choose an explicit local binding. Inspect whether native adapter events are retained or need app transport projection.
- [DTCG Format 2025.10](https://www.designtokens.org/tr/2025.10/format/) defines groups, inherited $type, required token $value, optional $description and aliases. Color object uses colorSpace and components with optional alpha/hex. Choose a bounded opaque sRGB profile and deliberate alias policy.
- [MCP Apps](https://apps.extensions.modelcontextprotocol.io/api/documents/overview.html) uses server-owned ui:// resources, sandboxed iframe/CSP and audited JSON-RPC postMessage bridge. [Flutter foundation](https://github.com/mattsp1290/flutter-foundation) is a prospective consumer.

## Local decision record evidence

Hub agentui-decisions.md lines 15 and 55 contain the all-customization and no-hybrid-DSL decisions. Hub agentui-plan.md lines 35, 43, 51, 83 and agentui-architecture-and-acceptance.md line 43 discuss executable customization and no shell DSL. Owner workflow only. No hub or tracker writes.
.github/workflows/verify.yml:19:    runs-on: ubuntu-24.04-arm
.github/workflows/verify.yml:33:        run: npm run setup:browser
.github/workflows/verify.yml:38:    runs-on: ubuntu-24.04-arm
apps/host/src/server.ts:280:                ...(uiCli ? { uiContext: (scope: ConversationScope) => `<openpane-ui version="1">\nThis host provides a UI CLI. argvPrefix: ${JSON.stringify([uiCli.node, uiCli.entry, 'ui', '--data-dir', owner.directory])}\nConversationScope: ${canonicalJson(scope)}\nAppend context, experience schema, display schema or targets to argvPrefix to discover the contract. Author visual data in the user-requested workspace and apply through this CLI, with existing approvals. Publish display data only to this exact scope. Keep provider credentials out of UI data.\n</openpane-ui>` } : {}) });
docs/customization/agent-experiences.md:29:"${UI[@]}" display schema
docs/customization/agent-experiences.md:37:`display schema` stays unscoped. Do not replace the supplied scope with a
docs/customization/agent-experiences.md:112:Alternatively, use `{"kind":"columns","primary":["conversation"],"secondary":["extensions","status"],"balance":"primary-wide"}` for Home. Regions are nonempty and pane kinds are unique across the entire composition. Other balance values are `even` and `secondary-wide`; `transcript` can also be `bubbles`. Panes show actual host data and keep ordinary routes to omitted capabilities. A separate-chat main's conversation pane shows placement status; browser fallback can show the real inline editor.
docs/customization/agent-experiences.md:182:Any agent can publish a normalized event with `display publish --stdin`, the
docs/customization/agent-experiences.md:183:same explicit scope and publication ID. `display schema` describes the named
docs/extensions/customization-guide.md:48:npm run setup:browser
package.json:40:    "setup:browser": "playwright install --with-deps chromium",
package.json:63:    "playwright": "1.65.1",
packages/theme/src/color-tokens.ts:9:export const palettes: Readonly<Record<Appearance, ThemeColors>> = {
packages/theme/src/palette.ts:3:export const PALETTE_ROLES_V1 = ['canvas', 'surface', 'raised', 'text', 'muted', 'border', 'controlBorder', 'accent', 'onAccent', 'danger', 'onDanger', 'focus'] as const satisfies readonly (keyof ThemeColors)[];
packages/theme/src/palette.ts:4:type MissingRole = Exclude<keyof ThemeColors, typeof PALETTE_ROLES_V1[number]>;
packages/theme/src/palette.ts:7:export type PaletteColorsV1 = Readonly<Record<typeof PALETTE_ROLES_V1[number], string>>;
packages/theme/src/palette.ts:28:  const input = record(value, PALETTE_ROLES_V1, path);
packages/theme/src/palette.ts:29:  const color = (role: typeof PALETTE_ROLES_V1[number]) => {
packages/theme/src/palette.ts:36:export function parsePaletteDocument(value: unknown): PaletteDocumentV1 {
packages/theme/src/palette.ts:48:  return JSON.stringify(parsePaletteDocument(document));
packages/theme/src/palette.ts:51:  return parsePaletteDocument({ kind: 'openpane-palette', version: 1, namespace: 'my-palette', name: 'starter', label: 'My palette', colors: palettes });
vendor/README.md:46:`https://raw.githubusercontent.com/mattsp1290/agentui/661216eab627be33067951ffad7a1691127a80fe/vendor/ag-ui/ed2c1d5b63299d3f08676a1418cc2640bbe55fd1/ag-ui-core-1.0.4.tgz`,
packages/host/src/transcript-parts.ts:1:export function messageParts(text: string): string[] {
apps/desktop/src/application/personalization-storage.ts:6:export const MAX_PALETTE_BYTES = 64 * 1024;
apps/desktop/src/application/personalization-storage.ts:7:export const MAX_PALETTES = 64;
apps/desktop/src/application/personalization-storage.ts:8:export const PALETTE_SIZE_DIAGNOSTIC = 'Palette JSON must be at most 64 KiB.';
apps/desktop/src/application/personalization-storage.ts:9:export type SavedPreferences =
apps/desktop/src/application/personalization-storage.ts:13:export type PaletteResource = { readonly key: IDBValidKey } & (
apps/desktop/src/application/personalization-storage.ts:16:export interface PersonalizationSnapshot { readonly preferences: SavedPreferences; readonly palettes: readonly PaletteResource[] }
apps/desktop/src/application/personalization-storage.ts:17:export type PersonalizationOutcome =
apps/desktop/src/application/personalization-storage.ts:74:export class PersonalizationStorage {
apps/desktop/src/application/personalization-storage.ts:94:  setBlocked(blocked: boolean): void { this.blocked = blocked; }
apps/desktop/src/application/personalization-storage.ts:95:  invalidateReads(): void { this.readToken++; }
apps/desktop/src/application/personalization-storage.ts:159:  async readSnapshot(): Promise<PersonalizationSnapshot> {
apps/desktop/src/application/personalization-storage.ts:188:  patchPreferences(patch: PreferencePatch): Promise<PersonalizationOutcome> {
apps/desktop/src/application/personalization-storage.ts:195:  replacePreferences({ expectedEpoch, expectedRevision, document }: { readonly expectedEpoch: number; readonly expectedRevision: number; readonly document: DesktopPrefere
apps/desktop/src/application/personalization-storage.ts:206:  async importPalette(text: string): Promise<PersonalizationOutcome> {
apps/desktop/src/application/personalization-storage.ts:221:  async selectPalette(digest: PaletteDigest | null): Promise<PersonalizationOutcome> {
apps/desktop/src/application/personalization-storage.ts:242:  removePalette(key: IDBValidKey): Promise<PersonalizationOutcome> {
apps/desktop/src/application/personalization-storage.ts:252:  resetAppearance(): Promise<PersonalizationOutcome> {
apps/desktop/src/application/personalization-storage.ts:260:  restoreDefaultView(): Promise<PersonalizationOutcome> { return this.patchPreferences({ kind: 'ui-enabled', enabled: false }); }
apps/desktop/src/application/personalization-storage.ts:261:  resetPersonalization(): Promise<PersonalizationOutcome> {
apps/desktop/src/application/personalization-storage.ts:274:  close(): void {
packages/protocol/src/index.ts:1:export type { AgentCapabilities, Event, RunAgentInput } from '@ag-ui/core';
packages/protocol/src/index.ts:4:export type BackendAvailability =
apps/desktop/src/application/display-state.ts:8:export const DisplayTransportContext = createContext<UiTransport | null>(null);
apps/desktop/src/application/display-state.ts:10:export function useDisplayScope(scope: ConversationScope | null): void {
apps/desktop/src/application/display-state.ts:12:  useEffect(() => { transport?.selectScope(scope); return () => transport?.selectScope(null); }, [transport, scope?.hostId, scope?.conversationId]);
apps/desktop/src/application/display-state.ts:14:export function useDisplayView(scope: ConversationScope): { readonly view: DisplayView; readonly refresh: () => void } {
apps/desktop/src/application/ConversationView.tsx:48:export function ConversationStatus({ active }: { readonly active: OpenConversation }) {
apps/desktop/src/application/ConversationView.tsx:53:export function ConversationView({ contentPalette = palettes, actions, active, enabled, storageFailure, observation = null, continuation = null, permissionState, agent = 'record
apps/desktop/src/application/ConversationView.tsx:82:  useEffect(() => {
apps/desktop/src/application/ConversationView.tsx:91:  useEffect(() => {
apps/desktop/src/application/ConversationView.tsx:96:  useEffect(() => {

The current live display is a strictly typed named metrics CUSTOM event. packages/contracts/src/display.ts parses publications, cursors and pages. apps/host/src/ui-display-store.ts persists scoped cards; apps/desktop/src/application/DisplayCards.tsx renders them outside the transcript. Existing UI CLI includes a scoped per-turn prefix in apps/host/src/server.ts, so it offers an alternative to provider changes. Experience v2 is a manifest-based declarative shell/layout/style system, distinct from executable full-trust customization bundles. Provider stream and durable transcript, native wire, browser API and display relay integration require concrete placement. Browser infrastructure uses Node test runner plus Playwright, Vite browser fixtures and Linux ubuntu-24.04-arm CI. Root npm scripts build/check/lint/test/verify/protocol:check/setup:browser. Vendor README retains AG-UI fork revision ed2c1d5b63299d3f08676a1418cc2640bbe55fd1 and @ag-ui/core@1.0.4.


===== research/upstream-and-probes.md =====

# Upstream evidence and disposable checks

- A2UI protocol 1.0 is current. The November 17 date was supplied by the owner; the plan uses the verified protocol version, independent of announcement date. The [old renderers URL](https://a2ui.org/renderers/) redirects to the [SDK table](https://a2ui.org/concepts/sdks/), which lists both React and Flutter protocol 1.0. Older indexed material predates current renderer packages. The [message reference](https://a2ui.org/reference/messages/), [1.0 schemas](https://a2ui.org/specification/v1.0/schemas/), [catalog guide](https://a2ui.org/guides/defining-a-catalog/) and [action reference](https://a2ui.org/concepts/actions/) identify wire version, lifecycle, flattened component IDs, catalog matching and action envelope.
- Exact registry names and versions are [@a2ui/react 0.17.0](https://www.npmjs.com/package/@a2ui/react/v/0.17.0) and [@a2ui/web_core 0.17.0](https://www.npmjs.com/package/@a2ui/web_core/v/0.17.0). Both packed manifests report Apache-2.0. React peers include React 19 and Zod 3. The packaged README specifies `new Catalog(id, '1.0', [components], [])`, `createComponentImplementation` and `A2uiSurface`. `MessageProcessor` provides lifecycle, bindings and renderer input. The same upstream protocol supports RPC, functions and mixed catalogs, which the OpenPane profile excludes.
- A disposable Node 24.22.3 install used those exact packages with React/React DOM 19.3.1 and Zod 3.25.76. A custom-only Catalog, MessageProcessor and A2uiSurface mounted through React DOM under jsdom. Inline createSurface with a bound Text showed the expected text. updateDataModel updated it. The preceding SSR probe reported a missing getServerSnapshot, so the plan uses a client-side render harness. This did not qualify browser layout, native webview, action wiring or the whole catalog.
- In the same scratch install, the repo's committed AG-UI core tarball exported `EventType.ACTIVITY_SNAPSHOT` and `ActivitySnapshotEventSchema` from its public `/schemas` entry. Its activity schema, general EventSchema and EventSchemas all accepted a representative `a2ui-surface` snapshot with `replace: true` and `content.a2ui_operations`. [AG-UI event reference](https://docs.ag-ui.com/concepts/events), [AG2 transport](https://docs.ag2.ai/docs/user-guide/a2ui/server/). This does not qualify vendor encoder round-trip or OpenPane page/replay integrations. Use the pinned tarball, without bump unless an integration gate fails.
- [DTCG Format 2025.10](https://www.designtokens.org/tr/2025.10/format/) and [Color 2025.10](https://www.designtokens.org/tr/2025.10/color/) are the format and color contracts. OpenPane's deliberately narrower exchange profile is documented in WP1.
- [MCP Apps overview](https://apps.extensions.modelcontextprotocol.io/api/documents/overview.html) describes the server resource, sandboxing, CSP and postMessage bridge. OpenPane initially exposes an unavailable boundary only.
- The Microsoft registry returned a Linux arm64 child image at `mcr.microsoft.com/playwright@sha256:56be08aca06bf736a928da2e3235a3b63ef71ee97313beb18c6019fea791aba4` under the [1.65.1-noble manifest](https://mcr.microsoft.com/v2/playwright/manifests/v1.65.1-noble). Manifest existence and architecture were verified without running an image. Playwright and the browser image match the repo's exact version. [Fontsource Inter 5.3.1](https://www.npmjs.com/package/@fontsource/inter/v/5.3.1) registry metadata reports OFL-1.1.
- `bn doc --help` showed list, new and backlinks. There is no edit command in that interface. All hub inspection used local read-only paths. `git push --dry-run -u origin feat/a2ui-shared-format` succeeded without creating a ref. The plan directory is ignored by repo convention, so explicitly force-add that directory only.

## Additional package checks during refinement

- The upstream React and web_core npm Git tags at 0.17.0 both identify [f30d0c1bf36cdb69e6ed3ed412c17737b7b8575f](https://github.com/a2ui-project/a2ui/tree/f30d0c1bf36cdb69e6ed3ed412c17737b7b8575f). The [schema directory at that commit](https://github.com/a2ui-project/a2ui/tree/f30d0c1bf36cdb69e6ed3ed412c17737b7b8575f/specification/v1_0/json) is the vendoring source. Registry integrity is a separate check.

| Schema | SHA-256 |
| --- | --- |
| agent_to_renderer.json | 2f575f783fdda0e4d175fe5d331661655e4a4901613262322792dae7e823761d |
| renderer_to_agent.json | 58ecde02101f0f37566b5e238dc6ef6af628c3ff312fce0e17ab7670b7215465 |
| catalog_definition.json | 836a48b2deb7ae76c3b68cb4e79c2faa24cba36d4d5396474894796797364d44 |
| common_types.json | c4e78305be1de73eecb37f8179ba169730250611703683af291b18135a6430dc |

- Ajv 8.20.0 compiled those schemas in a disposable runtime. A Text-only custom catalog passed its meta-schema and bound to the local catalog resolution key. The wire validator accepted its create message and refused unknown props. The meta-schema explicitly reserves the component name Surface. The plan calls that component Panel and renders it with the existing Surface primitive.
- The committed AG-UI encoder tarball encoded a representative tombstone ActivitySnapshotEvent as SSE. Decoding its data reproduced the object and passed ActivitySnapshotEventSchema.
- In the disposable React DOM harness, replay emitted no actions. A Button with an A2UI event and bound context fired one callback carrying name, source component ID, surface ID and resolved context. Refeeding createSurface at the same ID left the prior label mounted. This supports explicit data-only updates and full processor rebuild on graph replacement.


===== 00-overview.md =====

# A2UI shared format

Status: Blocked

No implementation has occurred. The selected implementation is documented. The action service route and durable admission design are in focused panel refinement.

## Application context

```json
{
  "application_context": {
    "has_active_users": false,
    "backward_compatibility_required": false,
    "feature_flags": "not-applicable",
    "confirmation_digest": "88f169ad3840f371aa0dac4717981d5ef94f123e934f3ab0d95c0048065509b4",
    "confirmed_at": "2026-12-11T00:00:00-05:00"
  }
}
```

Matt Spurlin confirmed this context. The policy is no feature flags.

## Scope and success

This feature changes desktop agent display, contracts, host display transport, shared themes, legacy authoring and Linux verification. It introduces one scoped agent surface format backed by the official A2UI 1.0 React renderer and a small portable catalog. It preserves React/TypeScript customization of the app itself. No IaC, infrastructure, Go, other repository changes, device pairing, invite links, device credentials, attestation, native A2UI renderer or package publication. Flutter is the next chunk. Renderers should be recognizably similar with platform-native affordances.

Default DTCG light/dark colors generate TS maps and CSS variables while imports retain origin-local validation, content identity, selection and recovery. The initial 12 role values on both modes stay identical. A valid scoped CLI stream flows through host validation and durable AG-UI activity snapshots, then existing display paging and relay, client validation and official React rendering inside the conversation. A click follows the scoped reverse path and a host-authorized continuation. Reconnect, restart, revision conflict, invalid messages, stale actions and legacy content behavior all have explicit tests. The test suite covers every component in light and dark on Linux.

Read [selection and coverage](research/decision.md) and [source evidence](research/brief.md). Verify that the pinned official SDK maps the catalog through its public API and that vendored AG-UI accepts the exact envelope before integrating. If an integration gate fails, stop the affected work and record missing evidence. A shared catalog or Flutter implementation in another repo is unnecessary for local completion. Rollback is a branch revert plus recovery of archived old UI state from the profile snapshot if explicitly needed. Keep old and new display namespaces distinct so rollback cannot activate new payloads in the old renderer.

## Integration gates and open questions

- Confirm generated offline validation and installed React 19, Zod 3 and custom catalog smoke together before host integration. Test non-React fixture use independently of desktop.
- Confirm exact native/browser action request and durable receipt behavior before UI action wiring. The committed AG-UI snapshot schema and encoder passed disposable checks. Verify the full app page/relay round-trip.
- Generate reviewed PNGs in the pinned Linux arm64 environment and compare them before the gauntlet. Use the feature-branch bootstrap job if needed.
- There are no blocking product questions for Matt. Hub mirror timing, later restoration of the retired Datadog display workflow, and future Flutter and MCP Apps qualification are non-blocking. WP2 chooses a small packaged image inventory. No upstream capability delivery is required for this chunk.

## Manual owner step

Matt mirrors the two approved decisions into the canonical Beans hub record as a separate owner action. In `projects/agentui/docs/agentui-decisions.md`, replace the existing all-customization bullet under Final user decisions with the first bullet below and add the second.

- Customization of the app itself (extensions, shell) stays React/TypeScript. Agents describe UI in A2UI, which any renderer can draw.
- Agent-authored UI uses A2UI 1.0 with openpane's custom catalog. A2UI is the only allowed declarative UI format. There is still no openpane-specific config or layout DSL.

Replace the existing prohibition sentence under Superseded approaches with the following sentence pair.

> Do not revive React Native desktop, a config-first/hybrid layout DSL for app or shell customization, independent per-device customization versions, forced reloads that interrupt work, or importing arbitrary pre-existing harness histories without a new request. Agent-authored declarative conversation UI uses A2UI 1.0 with openpane's custom catalog.

The [execution handoff](06-execution-handoff.md#manual-hub-step-for-matt) identifies sibling text to align. The shared hub is read-only to planning and implementation. The manual mirror is non-blocking.

## Work files

- [01 Tokens](01-tokens.md) defines DTCG, generation, import and recovery.
- [02 Catalog](02-catalog.md) defines the portable schema, actions and semantic fixtures.
- [03 Host and transport](03-host-and-transport.md) defines ingress, AG-UI delivery, replay and action admission.
- [04 Desktop verification](04-desktop-verification.md) defines official renderer integration and screenshots.
- [05 Policy and cutover](05-policy-and-cutover.md) records local decisions, retires legacy authoring and defines the MCP Apps hook.
- [06 Execution handoff](06-execution-handoff.md) defines gates, follow-ups and the owner-only hub step.


===== 01-tokens.md =====

# WP1 — Shared color tokens

Replace the JSON exchange and persistence document with the OpenPane color profile of DTCG 2025.10. Use checked-in source tokens and existing platform theme adapters. An additional import/export format would leave two authoring contracts for the same 24 values.

- Add `packages/theme/tokens/default.tokens.json` and `packages/theme/tokens/README.md`. Use `color.light` and `color.dark` groups with inherited `$type: "color"`. Each group has exactly canvas, surface, raised, text, muted, border, controlBorder, accent, onAccent, danger, onDanger and focus. Use `$description` for human descriptions and top-level `$extensions["org.operatorworks.openpane.palette"]` for namespace, name and label. Keep their current grammar and label normalization.
- A value is a DTCG sRGB object with three finite [0,1] components and optional alpha equal to 1. Permit optional consistent hex and omit it in canonical output. Quantize each channel with Math.round(x * 255), canonicalize to channel/255, and map the result to lower-case six-digit hex internally. Document this 8-bit opaque profile. Reject aliases, $extends and external $ref explicitly in this profile. DTCG supports references, but the complete 24-value exchange requires no resolver or resource loading.
- Add `scripts/generate-color-tokens.mjs` and generated `packages/theme/src/generated/color-tokens.ts` and `packages/ui-primitives/src/generated/default-colors.css`. TypeScript output contains the role list and complete light/dark maps. CSS output has equivalent custom properties keyed to the actual mapping in `packages/ui-primitives/src/desktop.tsx:17`. Keep `toCssVariables` as the runtime projection so the selected palette applies to A2UI and ordinary UI together. Use CSS for built-in defaults in the primitive stylesheet and runtime variables for scope overrides. The same generated TypeScript maps feed native `useTheme` and its primitives. Add root `tokens:generate` and `tokens:check`, with the latter doing an in-memory byte comparison and running in verify.
- Change `packages/theme/src/palette.ts` and its desktop personalization/storage consumers, `templates/customization/review-palette.json` and both palette docs. All 24 current values are opaque six-digit hex in color-tokens.ts. Keep the existing palettes export via the generated maps, the 64 KiB import cap and the 64-palette library cap. Use fixed serialization order and normalized DTCG bytes for the WebCrypto digest. In IndexedDB openpane-personalization, upgrade version 1 to 2 and add palettes-dtcg. Keep the preferences store and missing-selection fallback. Leave the old palettes store readable only as raw recovery export, without a v1 parser. Reset only the active store and preferences. New export/import preserves draft and last-good state on parse, digest, quota or persistence failure. Explicit import and selection remain separate. Keep native static consumption and desktop origin-local behavior. No v1 reader or automatic migration.
- Document future Flutter mapping from the same DTCG role names plus light/dark modes to Flutter theme extensions, with an equality test on resolved channel bytes and no pixel-parity requirement.

Run `npm run tokens:generate && npm run tokens:check && npm run build`, `node --test tests/theme/*.test.mjs tests/application/palette-exchange.browser.test.mjs` after `npm run setup:browser`, and `npm run check --workspace=@openpane/ios`. Verify exact existing builtin values, generated output drift, duplicate/reordered imports, explicit activation, restart/local origin isolation, corrupt-store recovery and separate platform consumption.


===== 02-catalog.md =====

# WP2 — Portable catalog and conformance

Add React-free `packages/contracts/a2ui/` with `catalog.json`, `schemas/`, `fixtures/`, `README.md` and release/source notices. New `packages/contracts/src/a2ui.ts` exposes scope-independent decoding and acceptance rules via an explicit package export. Use stable catalog ID and schema $id `https://operatorworks.github.io/openpane/a2ui/catalog/v1/catalog.json` as an identity. Bundle all resources locally and never fetch IDs. An incompatible change gets a new catalog URI. Serve the ID to agents via display schema and bind it at surface creation. Use a single catalog without Basic Catalog fallback or per-component catalog overrides.

| Component | Properties and behavior |
| --- | --- |
| Column, Row | Required ordered child ID list, fixed semantic gaps. Row wraps at narrow widths |
| Text | Required literal or bound plain text, optional body/heading/muted variant |
| Panel | One child ID, uses primitive Surface and surface tokens |
| Card | Plain title and one child ID, uses Surface and a heading |
| List, ListItem | Ordered list of ListItem IDs and one child ID per ListItem. Real list semantics, no dynamic templates in this chunk |
| TextField | Required plain label and absolute writable string binding in /form, optional placeholder. Single line, no password type or autofocus |
| Button | Required plain label and action.event, optional primary/secondary tone and literal/bound disabled boolean |
| Image | Static packaged asset ID from the closed portable assets/manifest.json inventory alongside the catalog, with a single checked-in PNG for the first fixture, required alt including explicit empty alt for purely decorative assets |

Use the upstream catalog definition and Draft 2020-12. Panel maps to the Surface primitive because upstream reserves Surface. Include protocolVersion, catalogId, components, empty functions, and $defs.anyComponent with the component union plus false $defs.anyFunction. Keep the catalog $id and register it under the upstream offline resolution key https://a2ui.org/specification/v1_0/catalog.json. Use narrow schema definitions for literals or `{"@path":"/name"}`. Require actual A2UI `"version":"1.0"` and event action syntax. Support createSurface, updateComponents, updateDataModel and deleteSurface, including inline initialization and root pointer updates. Limit tree to one root, unique IDs, one parent, no cycles and valid references at committed batch boundaries. Preserve child order. Allow empty initial create while awaiting root and show a status placeholder. updateComponents upserts complete component definitions. Keep only nodes reachable from root in committed trees. Reattaching a pruned node requires sending its definition again. updateDataModel with omitted path or / replaces the model. Null at a non-root path deletes the key. Cover these rules in fixtures. Permit only own-property RFC6901 paths, forbid prototype-metaproperty segments, and enforce scalar types at bindings. Reject function calls, extensions, arbitrary component props, styles, URLs, raw HTML, markdown, model-sync metadata and userMessage. Catalog styling uses semantic primitives and tokens only. Bound input and model values, including edit length; no secrets or file fields. No data or code is loaded from a surface-provided URL.

Only `submit` and `select` agent event names. Submit is `{"event":{"name":"submit","context":{"value":{"@path":"/form/<field>"}}}}` with a matching TextField binding on the same surface. Select is `{"event":{"name":"select","context":{"itemId":"<id>"}}}` with a literal. Field keys and item IDs are 1–64 letters, digits, underscores or hyphens. Empty labels, undeclared fields, additional context keys and unknown actions fail validation. Assert keyboard activation, labels on actual controls, list and heading semantics, visible focus, 44 CSS px targets, stable focus across updates, and accessible unavailable messages for rejected/deleted surfaces.

Add golden JSONL or JSON streams and expected JSON tree/order, visible strings, accessibility names/roles and action shapes. Include every component, initial and incremental updates, deletion, unknown-type/prop rejection, invalid paths, cyclic graph and action rejection. Place portable fixtures in fixtures/renderer and request revisions, limits and routing cases in fixtures/host-ingress. Negative fixtures include expected error codes and last-good outcome. Keep screenshot PNGs with desktop tests only. Copying the catalog, schemas, assets and fixture files to another language must require no React import.

Add `tests/protocol/a2ui.test.mjs` under the current root glob. Verify locally bundled schemas and stateful validator using `npm run build && node --test tests/protocol/a2ui.test.mjs && npm run protocol:check`. Pin upstream schema source revision/hash and license. The contracts workspace owns Ajv 8.20.0 for build-time standalone validators and import the generated pure validators in host and client. Keep packaged CSP intact.


===== 03-host-and-transport.md =====

# WP3 — Agent publication, delivery and actions

Prerequisites WP2 including its installed-package smoke test. Use the existing conversation-scoped display channel as the durable carrier. Keep its paging, wakeups, relay, storage limits and idempotency, and replace its metrics payload with an AG-UI ActivitySnapshotEvent validated with the public ActivitySnapshotEventSchema from @ag-ui/core/schemas. Reuse `apps/host/src/server.ts` turn context plus `ui-cli.ts` and `ui-display-cli.ts`. Agent calls `ui display schema` for the portable schema and then `ui display publish --scope-json ... --publication-id ... --expected-revision ... --stdin` with a bounded JSON array of native A2UI messages. Use revision zero for create, current positive revision for updates and deletes, and require one surface per batch. Separate calls allow incremental publication during the run. Per-turn prefix and exact ConversationScope follow AGENTS.md, including the existing local execution/approval boundaries. No provider changes or prose parsing.

- Proposed event carries `type: ACTIVITY_SNAPSHOT`, `activityType: a2ui-surface`, `replace: true`, a stable scoped surface `messageId`, and `content.a2ui_operations` with a self-contained v1.0 snapshot. Host canonicalizes accepted operations into a createSurface with full components and dataModel, or a deleteSurface tombstone. Use published batch IDs as idempotency keys and host revision separately. Explicit expected surface revision prevents concurrent overwrites. Each surface lives under the exact conversation scope and an immutable first publication position. Reserve a surface ID for its lifetime within the conversation, including after deletion. Order by first sequence within the display region, independent of text message order.
- In `apps/host/src/ui-display-protocol.ts`, `ui-display-store.ts`, `ui-display-db.ts` and `ui-display-pages.ts`, change the payload path from immutable per-publication cards to immutable sequenced revisions with a transactionally maintained latest revision per surface. Reuse display receipt and epoch semantics. Digest canonical input for retry, reject different bytes under the same id, compare expected revision and validate against the previous state before commit. Never emit an invalid partial batch. Snapshot paging exposes latest state (including stable position); delta paging uses immutable revisions and ordered cursors. Preserve same-scope validation and reset/reconnect logic through `apps/host/src/ui-protocol.ts`, desktop UI connection and native relay. `packages/protocol/src/index.ts` gets a narrow activity-envelope helper over the vendor SDK; `packages/contracts/src/display.ts` and `ui-state.ts` define app delivery. Avoid changes to provider run journaling or `packages/client` conversation reducers since the desktop channel already owns display paging. Confirm native and browser service paths using existing display integration tests.
- Caps: 64 KiB entire batch or normalized snapshot including model and components, 32 messages per batch, 128 components, 16 tree/JSON levels, 16 live surfaces per conversation, 2 KiB per text, 4 KiB per action and 10 actions per 10 seconds per scope. Count the complete encoded publication within the 64 KiB cap, below the existing 128 KiB stored record cap. Keep the 512 KiB and eight-item page ceilings and database budgets. Cap lifetime surface IDs including tombstones at 128 per scope. Return capacity without changing state. Existing maintenance compaction may discard superseded delivery revisions after advancing the epoch to force fresh snapshots. Preserve current states, tombstones and receipts under existing retention rules. Use existing bounded identifiers and reject foreign scopes. Return stable redacted errors to the CLI using invalid-input, conflict, forbidden-scope, capacity and unavailable. Use a bounded path/index and reason code for schema errors, never submitted values. Ignore provider-native activities for this renderer because they bypass display ingress. Reuse existing host UI observability with categorical outcomes and no payloads. For an unparseable page do not advance the cursor, attempt one snapshot reset, then show unavailable with last-good inert content. For a valid envelope with an invalid individual surface, advance the page cursor and isolate the surface as unavailable until a new valid revision.
- Add a narrow `a2ui-action` ServiceRequest via the existing browser/native conversation service in packages/contracts/src/service.ts, packages/client/src/service-engine.ts and apps/host/src/api.ts. Use the existing service principal in main and native chat windows, and bump SERVICE_WIRE_VERSION with native compatibility. The request carries scope, window and display subscription identity, surface ID, component ID, revision, request UUID and an optional bounded text value. Check host UiStore active presence, subscription and exact scope. Check existing Host/Origin and relay context, source component, enabled/visible state, action name and schema, enforce rate limits and reject repeated/stale/mismatched requests. Do not accept userMessage, timestamp or context as authority. Derive select context server-side, accept only the declared bounded local field value for submit, and never forward the model wholesale. For a new ID, check the current surface and atomically reserve scope, request ID, candidate digest and normalized send command in the UI database. Use a host timestamp and the A2UI 1.0 action envelope encoded as escaped JSON after a fixed host-authored text prefix in the existing version-1 send command. Set clientCommandId to the namespaced request ID. Only the reservation winner calls LocalHost.conversation(scope, actor).submit(command) outside the UI transaction. The conversation store admits durably before provider execution. Bind the resulting receipt or terminal refusal to the reservation. An authorized duplicate checks the digest and reservation before fresh revision checks, then queries the existing scoped command receipt when needed. A changed digest is a conflict. On restart, a reservation without a send receipt reports uncertainty and never auto-dispatches. The user can click again with a fresh request ID. Busy, paused, missing provider and unsupported input reuse existing refusal semantics. Test failure before reservation, before submit, after durable submit admission and before storing the resulting receipt.
- Treat old persisted metrics rows as unsupported display generation. Leave legacy data recoverable on disk but exclude it from the new store and rendering, with no format adapter. Keep ordinary conversation history intact. Retire the Datadog display CLI and raw metrics renderer in this change. WP-F2 restores Datadog display using A2UI Text/List presentation through the existing query pipeline.

Run `npm run build && npm run protocol:check`, `node --test tests/protocol/display.test.mjs tests/host/ui-display*.test.mjs tests/application/display-client.test.mjs tests/application/native-ui-display.test.mjs` after converting those cases, and `cargo test --manifest-path apps/desktop/src-tauri/Cargo.toml` for the action wire and compatibility version. Prove CLI-to-SQLite-to-page event identity, reload/reconnect/restart, exact scope and duplicate receipts, valid and invalid operations, action revalidation and unchanged text history. Confirm the packed core schema actually encodes and decodes the activity fixture. The disposable core schema check passed, so no vendor bump is planned. If its actual encoder/schema fails, stop downstream and qualify an immutable fork pin with source SHA, tarball SHA-256, manifests, license/notice, npm integrity and retained qualification evidence per vendor/README.md. Do not modify upstream.


===== 04-desktop-verification.md =====

# WP4 — Desktop rendering and deterministic verification

As the final gate of WP2, pin desktop dependencies `@a2ui/react@0.17.0`, `@a2ui/web_core@0.17.0`, and scoped Zod 3 peer `zod@3.25.76`. Preserve the distinct versions elsewhere in the monorepo. Record source and artifact identity, lockfile npm integrity, license and applicable notices under new `vendor/a2ui/` plus vendor/README.md. Use registry artifacts with exact workspace versions and lockfile. No repack is needed for public registry packages. Verify ESM/type exports and CSP. Resolve Zod from both installed package directories and assert 3.25.76, and resolve one React copy. Smoke-test custom catalog creation, binding update and action callback.

- In new `apps/desktop/src/application/a2ui/`, register the custom catalog using new Catalog(id, '1.0', components, []) from @a2ui/web_core and runtime component schemas. Treat shared catalog JSON Schema as canonical, and run all checked-in fixtures through both validators to detect drift. Use core MessageProcessor and React A2uiSurface with createComponentImplementation, mapping Text, Button, Panel and TextField to @openpane/ui-primitives and restricted native DOM for layout and list semantics. Mount no Basic Catalog markdown/link renderer. Use narrow prop projections and a closed asset map.
- Replace the current DisplayCards slot in `ConversationView.tsx` with labeled conversation surfaces in a labeled inline region after transcript text/activity and before the composer. Order surfaces by first publication sequence across reloads. Keep one processor per mounted scoped surface. Feed a full initial snapshot. Ignore duplicate or older revisions. For data-only revisions inject updateDataModel at / on the existing processor. Preserve draft values only if the canonical field and its binding are unchanged. For a component graph change, construct a fresh processor from the full snapshot, so removed nodes cannot survive. Restore focus by component ID when it still refers to the same focusable field or button. Otherwise return focus to the surface heading if focus was inside. Preserve eligible drafts by overlaying only those values. Full snapshots reconcile skipped revisions after reset. Repeated createSurface on the same processor does not replace a surface in 0.17.0. Keep incomplete/invalid entries inert and locally isolate rendering exceptions. Scope change, deletion and unmount dispose listeners and release state. History load renders state with no action dispatch. Current interactive surfaces surface pending/refused results, and action controls disable for stale or disconnected state.
- Add `tests/application/a2ui.browser.test.mjs` for functional Vite or host browser harness using existing Node tests and Playwright. Test streaming create/edit/update/delete, refresh, scope switch, keyboard interaction, user-only actions, fallback, no unexpected requests and axe checks. Screenshot harness lives under new `tests/a2ui/` and consumes the same desktop adapter and positive fixture final states plus named update/deletion checkpoints and invalid fallback. Use Playwright 1.65.1's Chromium revision, pinned `@fontsource/inter@5.3.1` OFL WOFF2, Linux arm64 CI in the Playwright 1.65.1 Noble image pinned to the arm64 digest in [upstream evidence](research/upstream-and-probes.md), 1024×768 viewport, DPR 1, UTC, en-US, frozen time, reduced motion, both color schemes, offline external requests, fixed fixture assets, no caret or animations, and await document.fonts.ready and stable geometry. Capture surface bounds, use pinned pngjs@7.0.0 and pixelmatch@8.0.0 with threshold zero and antialias pixels included under pinned runtime, and save actual/diff on failure.
- Proposed root scripts `a2ui:screenshots` and `a2ui:screenshots:update` run the same harness with update opt-in. Generate baselines on Linux arm64 using a dedicated job with the same pinned Playwright container and pinned Node/npm setup as the comparison job, via a manual `workflow_dispatch` generation job that uploads candidate PNGs and capture metadata as artifacts. Use a workflow input to select fixture IDs or generate all, and run `npm run a2ui:screenshots:update` after the same build. The job never commits or pushes. Add a scoped feature-branch push trigger to the existing Verify workflow for first-time bootstrap. With missing baselines it uploads candidate PNGs and metadata and fails with missing-baseline. The implementer may push only its feature branch for the bootstrap, and removes the temporary push trigger after committing reviewed baselines. Download, inspect both modes, copy to `tests/a2ui/baselines/linux-arm64/`, and commit only scoped PNGs. Record runtime version, font integrity and any image digest in the test README. CI runs read-only comparisons after checkout, pinned Node setup, npm ci and npm run build in that same container in `.github/workflows/verify.yml`. Keep actual/diff artifacts separate and out of Git. Do not regenerate baselines to hide regressions.

Run `npm run setup:browser && npm run verify && npm run a2ui:screenshots`. Compare screenshots in the pinned Linux arm64 image only. Use the same mounted checkout, Node 24.22.3 and npm 11.19.1 for capture and comparison. From the checkout run npm ci, npm run build, then npm run a2ui:screenshots or npm run a2ui:screenshots:update. Write candidate and diff artifacts under test-results/a2ui. Run `npm run desktop:build` and exercise browser fixture without native or provider credentials. Treat Tauri-specific portions as separately qualified by native relay tests.


Shared pinned Linux arm64 invocation for the comparison. Use the same invocation with `a2ui:screenshots:update` for generation.

```sh
docker run --rm --platform linux/arm64 --ipc=host   --mount "type=bind,source=$PWD,target=/work" --workdir /work   mcr.microsoft.com/playwright@sha256:56be08aca06bf736a928da2e3235a3b63ef71ee97313beb18c6019fea791aba4   npx --yes --package=node@24.22.3 --package=npm@11.19.1 -c 'node scripts/check-toolchain.mjs && npm ci && npm run build && npm run a2ui:screenshots'
```

Use the feature branch Linux arm64 bootstrap job if the local runtime cannot run the pinned environment. Record matching browser revision, CPU architecture and font hash in capture metadata. Missing infrastructure or missing committed baselines blocks the screenshot acceptance gate.


===== 05-policy-and-cutover.md =====

# WP5 — Authoring policy, cutover and MCP Apps hook

Record both decisions verbatim in a short AGENTS.md section and in new `docs/architecture/ui-format-decisions.md`.

> Agent-authored UI uses A2UI 1.0 with openpane's custom catalog. A2UI is the only allowed declarative UI format. There is still no openpane-specific config or layout DSL.

> Customization of the app itself (extensions, shell) stays React/TypeScript. Agents describe UI in A2UI, which any renderer can draw.

| Existing contract | Cutover |
| --- | --- |
| `ui display schema`, publish/list/status/remove | Schema advertises A2UI 1.0, catalog, scope and limits. CLI publishes A2UI batches and exposes scoped status/removal. Existing paging is delivery metadata |
| `MetricsCardV1`, metrics CUSTOM, Datadog card | Remove old public schema, generic publication and React card rendering. See WP3 for Datadog transition. No old reader |
| `experience schema`, manifest v2, presentation/style CSS and placement | This contains an actual bespoke declarative shell layout and styling language. Close agent authoring at both CLI and host handlers, stop loading old active declarative experiences and select builtin fallback. Keep normal app preferences and built-in window placement. `experience schema` may provide a retirement response pointing to A2UI and executable customization, with no authorable schema. Follow-up WP-F1 deletes unreachable validators, runtime branches, persistence and fixtures after inventory |
| Full-trust executable UI bundles, SDK and extensions | Keep existing React/TypeScript runtime entry and build/recovery mechanism. Declarative package metadata and preferences describe identity/activation, so they remain outside agent-authored surface semantics. Agents can still edit executable app customization through its existing explicit full-trust process |
| Frontend tools | Keep extension-controlled tool lifecycle and result/approval paths. A2UI actions are scoped conversation interactions and cannot invoke those capabilities directly |

Update `docs/customization/agent-experiences.md`, `docs/extensions/customization-guide.md`, `docs/design/theme.md` and `docs/development/frontend-tools.md` as applicable. Follow `apps/host/src/ui-protocol.ts`, `ui-cli.ts`, `experience-bundle.ts`, `experience-css.ts` and desktop `ExperienceScope.tsx`, `experience-state.ts` to inventory live admission and activation. Preserve builtin recovery and executable customization. Replace tests for former supported agent layout with refusal/recovery tests. Keep enough archived bytes for owner recovery without activating legacy markup. Do not introduce a compatibility flag.

## MCP Apps escape hatch

Define policy and a host-owned unavailable card/hook at the conversation surface dispatch boundary, keyed only by a verified tool/resource reference supplied by future host integration. Test that it shows “MCP App unavailable” and ordinary tool output, creates no iframe/network traffic, and cannot be requested through the A2UI catalog or agent display CLI. Leave negotiation, resource fetch, and executable rendering to WP-F3. This keeps executable content isolation out of the first implementation session.

WP-F3 admits only a server-owned `ui://` resource attached to a tool result from the configured originating MCP server. Use explicit user activation and visible app/server label, a separate opaque-origin sandboxed iframe with scripts only, no same-origin, popups, navigation, forms or downloads, and deny-by-default CSP including no network by default. Bind a JSON-RPC channel to the exact iframe source and an instance-scoped handshake. Permit initialization, bounded resize and scoped typed messages only initially, reject unknown methods and rate-limit, and destroy the channel on unmount. Any tool bridge requires independent host approvals and scope authorization. Never send host cookies, provider credentials, frontend tool bindings or Tauri capabilities. Qualify browser and packaged webview isolation before enabling.

Verify `npm run verify` and `npm run protocol:check`. Test former experience CLI and raw socket refusal, old active state fallback, valid executable extension still loading, A2UI-only authorable schema, no metrics rendering of old content, and missing MCP App boundary rendering.


===== 06-execution-handoff.md =====

# Execution handoff

A separate fresh Codex CLI session implements in `/workspace/op-sessions/openpane` on `feat/a2ui-shared-format`. Read the entire plan and verify any blocking gates in the overview. Stay on that branch. Work through WP1–WP5 in order, run each work file’s verification commands and commit verified work as it goes. Catalog work depends on role vocabulary, host work depends on validation, renderer and browser checks depend on host and SDK smoke, and cutover must land before the complete branch is considered verified. Implement in one session followed by one review gauntlet cycle.

Before the gauntlet, verify `npm run tokens:check && npm run verify && npm run protocol:check && npm run a2ui:screenshots && git diff --check` with pinned Node/npm and Linux browser inputs. Run the affected Tauri checks for action service wire changes. Run screenshots in the pinned WP4 container or Linux CI. The feature branch push is permitted for baseline bootstrap and the gauntlet checkpoints only. All valid fixtures render in two modes, both validators accept only the shared contract, invalid operations leave state safe, history replays without side effects, RN uses shared color values, and every agent-facing declarative path other than A2UI is retired. No new flags, no IaC, no device pairing or attestation, and no changes to other repos.

Then run $review-gauntlet with seats opus,sol,grok, using the Claude, Codex and Grok subscription CLIs and `CLAUDE_CODE_OAUTH_TOKEN` unset. Do not use Fable or Astra. Never print or commit secrets. Do not open a PR or merge. Op opens the PR after implementation and gauntlet for Matt to review and merge. Never edit or mutate the shared Beans hub. Surface the owner-only step below in the final summary.

## Manual hub step for Matt

In the owner's proper shared-hub workflow, edit `projects/agentui/docs/agentui-decisions.md`. Replace the “All customization is React/TypeScript, not the earlier proposed hybrid layout/config language.” bullet under “Final user decisions” with these two exact bullets.

- Customization of the app itself (extensions, shell) stays React/TypeScript. Agents describe UI in A2UI, which any renderer can draw.
- Agent-authored UI uses A2UI 1.0 with openpane's custom catalog. A2UI is the only allowed declarative UI format. There is still no openpane-specific config or layout DSL.

Replace the current sentence under “Superseded approaches” with the text below it.

> Do not revive React Native desktop, a config-first/hybrid layout DSL, independent per-device customization versions, forced reloads that interrupt work, or importing arbitrary pre-existing harness histories without a new request.

Replacement text follows.

> Do not revive React Native desktop, a config-first/hybrid layout DSL for app or shell customization, independent per-device customization versions, forced reloads that interrupt work, or importing arbitrary pre-existing harness histories without a new request. Agent-authored declarative conversation UI uses A2UI 1.0 with openpane's custom catalog.

Align sibling `agentui-plan.md` lines 35, 43, 51 and 83 and `agentui-architecture-and-acceptance.md` line 43 in the same owner workflow. Scope existing React/TypeScript-only and no-JSON/YAML layout wording to app/shell customization, keep the retired config-first approach rejected in the historical summary, and cross-link the A2UI decision for conversation surfaces. The plan and implementer never run a hub write. A separate owner handoff/request is optional. The hub mirror is non-blocking for OpenPane delivery.

## Follow-ups

- WP-F1 removes unreachable experience manifest/placement/style code and tests after the admission cutover, preserving separately owned executable customization, native window controls and recovery.
- WP-F2 restores the retired metrics workflow through existing Datadog query and permissions, with a portable A2UI presentation or ordinary text for unsupported data. Delete stale metrics parser and view internals at cutover where feasible and remove any remaining dead internals in WP-F2.
- WP-F3 implements MCP Apps sandbox and MCP negotiation only after the host policy is demonstrably enforceable. Also revisit controlled richer content, declarative charts and app isolation there if required.
- Matt owns the prospective flutter-foundation follow-up. Consume a pinned OpenPane revision’s catalog/schema/fixtures/assets and DTCG tokens, map to native components and semantic colors, and verify tree/order, roles, lifecycle and action shapes. Revalidate Flutter SDK 1.0 support against a usable package pin. Visual similarity is the target. Cross-renderer screenshots and pixel equality are out of this chunk.
- A later RN A2UI renderer needs a qualified native implementation, a connected client, equivalent catalog conformance and native action admission. Shared colors ship now.

These follow-ups are proposed beans for the owner to file through the normal workflow if desired. The implementation session reports the titles and acceptance above without creating tracker items.
