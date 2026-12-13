# Proposal: one portable A2UI contract package, host-owned surface state, and an official React renderer

## Central idea

All agent-authored UI becomes **A2UI 1.0 message streams validated and owned by the host**. The streams use one custom catalog, and that catalog and its tokens are defined only by a new data-first package, `packages/a2ui-contract`. It holds:

- the catalog JSON,
- DTCG light/dark tokens,
- golden JSONL streams,
- negative fixtures,
- portable structural and accessibility expectations,
- a pure TypeScript reducer and validator.

The host is the single authority for surface state, replay and action return. Desktop renders with the official `@a2ui/react@0.17.0` and `@a2ui/web_core@0.17.0`. Later, flutter-foundation consumes the same directory and gets semantic parity from the same goldens, not pixel parity.

Everything else declarative is removed outright, with no deprecation, because the owner confirmed there are no users and no compatibility requirement. That covers Experience v2 manifests, the named metrics CUSTOM event, the `display`/`experience` CLI schemas and the `openpane-palette` v1 format. App customization stays executable React/TypeScript.

## Ownership of data and state

| State | Owner | Notes |
|---|---|---|
| Catalog, token values, goldens, expectations | `packages/a2ui-contract` (static data, versioned) | Renderer-independent; Flutter reads the same files |
| Theme runtime palettes (`palettes`, `ThemeColors`) | `packages/theme`, **generated** from contract tokens | Export shape unchanged, so RN 0.86 keeps consuming hex output |
| Surface state per `ConversationScope` (components, data model, revision) | Host: new `apps/host/src/ui-surface-store.ts` | Replaces `ui-display-store.ts`; materialized snapshot plus monotonic revision |
| Validation and admission | Host ingress, using the pure reducer from the contract package | Atomic per publication |
| Live render state | Desktop: one `MessageProcessor` per visible scope | Disposable; always rebuilt from a host snapshot |
| Local input values (TextField bindings) | Desktop renderer data model | Sent to the host only inside an action's resolved context |
| Action admission and delivery to agent | Host | The renderer never talks to the agent |
| User palettes | Desktop `PersonalizationStorage`, now storing DTCG documents | Old v1 entries are cleared |

## Decisions on the open questions

1. **Palette: replacement, not exchange.** A bounded DTCG profile replaces `openpane-palette` v1 as the only palette format, both for theme source and for import/export. Keeping v1 and adding DTCG conversion would leave two formats and nothing to stay compatible with.

2. **DTCG profile `openpane-color-1`:**
   - Top-level groups `light` and `dark`, each with a `color` group using inherited `$type: "color"`.
   - Exactly the 12 roles of the current `PALETTE_ROLES_V1` (renamed `SEMANTIC_COLOR_ROLES`).
   - `$value` is `{colorSpace:"srgb", components:[r,g,b], hex:"#rrggbb"}`. Components must be in [0,1]. `alpha` is forbidden (opaque only). `hex` is required and must equal the rounded components.
   - **No aliases.** Values matching `{…}` or `$ref` are rejected, so every consumer, Flutter included, reads resolved values.
   - User palette metadata (namespace, name, label) goes in root `$extensions["openpane.palette"]`.
   - The 64 KiB / 64-palette limits stay.

3. **Catalog `openpane.core` v1:**
   - Catalog ID `urn:openpane:a2ui:catalog:core:1`. This is an *assumption* that A2UI 1.0 does not constrain the ID's form; the schemas in the packet don't settle it.
   - **No functions.** Any `@call` is rejected.
   - **No mixing.** Basic-catalog components and any other catalog ID are rejected.
   - Components (prop names are final; colors are expressed only as `tone ∈ {neutral, accent, danger}`, never raw colors):

     | Component | Props | ARIA expectation |
     |---|---|---|
     | `Stack` | `direction: row\|column`, `gap: 0–4`, `children` | — |
     | `Card` | `title?`, `child` | `region`, named by title |
     | `Text` | `text` (bindable), `variant: body\|caption\|heading`, `level?: 1–4` | `heading` with level |
     | `Metric` | `label`, `value` (bindable), `unit?`, `trend?: up\|down\|flat`, `tone` | `group`, named by label |
     | `Table` | `columns: [{key,label}]`, `rows` (bindable array, max 200) | `table` plus `columnheader` |
     | `Badge` | `label`, `tone` | — |
     | `Divider` | — | — |
     | `TextField` | `label`, `value` (bindable path) | `textbox`, named |
     | `Button` | `label`, `action: {name, context?}`, `variant: primary\|secondary` | `button`, named |

   - There is no Image or Link component, so no network fetches and no URLs.
   - Proposed caps (numbers are adjustable): 256 KiB per publication, 16 surfaces per scope, 256 components per surface, tree depth 16, 64 KiB data model, 4 KiB per string.

4. **Ingress:** one function, `admitPublication(scope, source, messages)`, for both CLI publications and any provider-native A2UI events. Provider events are routed through it, never passed straight through.

5. **AG-UI binding:** a single projection function, `toAgUiEvent(update)`. It uses `ACTIVITY_SNAPSHOT` with `activityType: "a2ui-surface"` and `content: { a2ui_operations: [...] }` (the AG2 convention) **if the vendored `@ag-ui/core@1.0.4` Event union contains it**. If it doesn't, it uses `CUSTOM` with `name: "openpane.a2ui"` and the identical value shape. This is a mechanical check, not a deferred design choice.

6. **Replay:** the host snapshot is converted to canonical messages by `snapshotToMessages()` in the contract package: `createSurface`, then one `updateComponents` with every component, then `updateDataModel` with path `/` and the full value. The renderer only ever consumes A2UI messages. If a revision gap is detected, the desktop refetches the snapshot.

7. **Action return:**
   - The renderer's action goes to the host.
   - The host validates it: surface exists in this scope, `sourceComponentId` exists and is a `Button` whose `action.name` matches, context size is within caps, and no turn is in flight.
   - If valid, the host submits a user turn containing `userMessage` (or `Action: <name>`) plus a `<openpane-a2ui-action version="1">{json}</openpane-a2ui-action>` envelope.
   - If invalid or busy, the host returns a typed rejection, which the surface shows inline.
   - There is no queuing, and only one action may be in flight per surface.
   - Agent tool use still goes through existing approvals.

8. **MCP Apps: policy plus a minimal hook, no renderer.**
   - `ui://` resources are never rendered.
   - If an MCP tool-result path exists in the host (check: `git grep -n -E "ui://|resourceUri"`), add `classifyMcpUiResource()`, which replaces the resource with a plain-text transcript notice.
   - If no such path exists, the policy is documentation only.
   - Executable iframe apps conflict with "A2UI is the only declarative format" and would need CSP and bridge auditing that is out of scope.

9. **Mobile:** RN consumes only the generated colors. Mobile A2UI rendering is deferred. Whether a mobile metrics-card renderer exists is an *evidence gap*; if one exists it is deleted.

10. **Screenshot tests:** Linux arm64 only, matching `ubuntu-24.04-arm`. Structural and accessibility assertions run on every platform.

## Mapping of existing artifacts

| Existing | Fate |
|---|---|
| Named metrics CUSTOM event; `packages/contracts/src/display.ts` | **Removed.** Replaced by `packages/contracts/src/a2ui.ts`. The metrics use case is migrated as the golden `metrics-card.jsonl` (Card + Metric). |
| `apps/host/src/ui-display-store.ts` | **Replaced** by `ui-surface-store.ts` at a new data path. The legacy file is left untouched on disk and documented, to avoid a destructive cleanup. |
| `apps/desktop/src/application/DisplayCards.tsx` | **Replaced** by `AgentSurfaces.tsx` in the same placement, outside the transcript. |
| `display-state.ts` (`useDisplayScope`, `useDisplayView`) | **Rewritten** as `surface-state.ts` (`useSurfaceScope`, `useSurfaces`), keeping the `selectScope` lifecycle. |
| CLI `display schema`, `display publish`, `experience schema` | **Removed.** New commands: `a2ui catalog`, `a2ui validate --stdin` (offline, stateless), `a2ui publish --scope <json> --stdin`. `context` stays. `targets` stays only if it isn't Experience-specific (*evidence gap*). |
| `server.ts:280` `uiContext` `<openpane-ui version="1">` | **Rewritten** to `version="2"`: A2UI 1.0, the catalog ID, the CLI verbs, scope-exact publication, and the line "A2UI is the only declarative UI format". |
| Experience v2 manifests, including the columns/regions composition in `agent-experiences.md:112` | **Removed** (parser, schema, desktop application). Shell layout customization is done only through executable React/TS bundles. The `ui-enabled` preference and `restoreDefaultView` are removed *if* grep confirms they exist only for experiences. |
| Executable customization bundles | **Unchanged.** |
| `openpane-palette` v1 (`palette.ts`, starter export, IndexedDB entries) | **Replaced** by DTCG `openpane-color-1`. A storage upgrade clears saved palettes and the selection. |

## Types and interfaces

**`packages/a2ui-contract`:**
```ts
export const A2UI_VERSION = '1.0';
export const CATALOG_ID = 'urn:openpane:a2ui:catalog:core:1';
export type SurfaceState = { surfaceId: string; catalogId: typeof CATALOG_ID; components: ReadonlyMap<string, ComponentNode>; dataModel: JsonValue; revision: number };
export type ScopeSurfaces = { readonly surfaces: ReadonlyMap<string, SurfaceState>; readonly revision: number };
export type Diagnostic = { code: DiagnosticCode; messageIndex: number; path: string; detail: string };
export function applyPublication(state: ScopeSurfaces, messages: unknown[], limits: Limits): { ok: true; next: ScopeSurfaces; changed: string[] } | { ok: false; diagnostics: Diagnostic[] }; // pure, atomic
export function snapshotToMessages(s: SurfaceState): A2uiServerMessage[];
export function validateAction(state: ScopeSurfaces, action: unknown): { ok: true; action: A2uiAction } | { ok: false; diagnostics: Diagnostic[] };
export const componentSchemas: Record<ComponentName, ZodType>;  // mirrors catalog.json
```

Contract files:
- `contract/catalog.json` (canonical)
- `contract/tokens.json`
- `contract/goldens/*.jsonl`
- `contract/expectations/*.json`, with the shape `{stream, nodes:[{id, role, name, level?}], dataModel, actions:[{trigger, expect:{name, sourceComponentId, context}}]}`
- `contract/negative/*.jsonl` plus the expected diagnostic code
- `contract/VERSION`
- `README.md`

**`packages/contracts/src/a2ui.ts`:** `A2uiPublication`, `SurfaceSnapshotPage` (reusing the existing cursor/page idiom), `SurfaceDelta {revision, messages}`, `ActionRequest`, `ActionResult = accepted | rejected{reason: busy|stale|invalid}`, and `toAgUiEvent`/`fromAgUiEvent`.

**`packages/theme`:** `parseTokenPalette(value): TokenPaletteV1`, `serializeTokenPalette`, `starterTokenPalette()`. `src/color-tokens.ts` is generated by `scripts/generate-color-tokens.mjs`. `palettes: Readonly<Record<Appearance, ThemeColors>>` keeps its exact shape.

## Control and data flow

```
agent ─"${UI[@]}" a2ui publish --scope S --stdin─▶ host CLI path (existing display-publish plumbing)
  └▶ admitPublication(S, 'cli', msgs) → applyPublication (staged) → ui-surface-store commit (rev+1)
       └▶ relay: toAgUiEvent(delta) ─▶ desktop UiTransport ─▶ per-scope MessageProcessor ─▶ A2uiSurface
provider-native A2UI event ─▶ fromAgUiEvent ─▶ admitPublication(S, 'provider', msgs)   (same path; never passthrough)
desktop mount/reconnect: fetch SurfaceSnapshotPage → snapshotToMessages → processor; gap → refetch
user click ─▶ renderer action ─▶ transport.sendA2uiAction(S, action) ─▶ host validateAction + busy check
  └▶ accepted: user turn (userMessage + envelope) into conversation; rejected: inline status on surface
```

Component implementations are written with `createComponentImplementation`. They read the active `ThemeColors` through the existing palette plumbing (the `contentPalette` path in `ConversationView.tsx:53`), so imported palettes recolor surfaces too. Each surface sits in a React error boundary that shows "Surface <id> failed to render" without affecting the transcript.

## Implementation units (dependency order)

1. **U1 – contract package.**
   - Add `packages/a2ui-contract` with the data files, reducer, validator and Zod mirror.
   - Positive goldens: `metrics-card`, `form-action`, `table`, `data-model-update`, `delete-surface`.
   - Negatives: unknown or basic component, `@call`, wrong version, foreign catalog ID, missing root, dangling child, cycle, update-before-create, bad pointer, oversize.
   - Conformance test: compile `catalog.json` with Ajv (devDependency) and assert that Ajv and the Zod mirror accept or reject every fixture identically. This proves the JSON is the portable truth.
   - Pin `@a2ui/web_core@0.17.0` and a `zod` satisfying `^3.25.76`.
2. **U2 – theme.** Add `tokens.json`, values copied from the current `palettes`. Generate `color-tokens.ts`. Add the DTCG parser and serializer and remove `palette.ts` v1. Tests: profile rejections (alias, alpha, non-sRGB, hex mismatch, missing role), and generated output must be fresh.
3. **U3 – desktop personalization.** `importPalette`/export accept DTCG only. The storage upgrade clears palettes and the selection. How DB versioning works there is an *evidence gap*; if no version mechanism exists, unparsable entries are dropped at `readSnapshot`.
4. **U4 – contracts.** Replace `display.ts` with `a2ui.ts` and add the AG-UI binding. First, `grep -n ACTIVITY_SNAPSHOT` the installed `@ag-ui/core` typings to choose the activity or CUSTOM form.
5. **U5 – host.**
   - Add `ui-surface-store.ts`, the ingress, the action endpoint and the CLI verbs.
   - Rewrite `uiContext`.
   - Delete the Experience v2 host code and `ui-display-store.ts`.
   - Route provider-native events through ingress. The exact provider-stream change point is an *evidence gap*; locate it via the current metrics CUSTOM handling.
   - Add the MCP hook if applicable.
   - Serialize publications per scope.
   - If the store fails to load, discard that scope with a logged diagnostic rather than crashing.
6. **U6 – desktop renderer.** Add `@a2ui/react@0.17.0`. Add `AgentSurfaces.tsx`, `surface-state.ts`, component implementations under `apps/desktop/src/application/a2ui/`, the action wiring with inline rejection states, and the error boundaries. The native-wire and browser-fallback APIs switch from display kinds to the a2ui message kinds. The exact files are an *evidence gap*; find them from `UiTransport` usages.
7. **U7 – Experience v2 removal on desktop.** Delete it, plus `ui-enabled`/`restoreDefaultView` if grep confirms they belong only to experiences.
8. **U8 – browser tests.**
   - Add a Vite fixture page that renders each golden in light and dark.
   - The Node test runner with Playwright asserts the expectations (role/name/level via accessible locators, final data model, and action payloads from triggering expectations).
   - Screenshots: `page.screenshot` with animations disabled, compared using `pngjs` and `pixelmatch` (devDependencies) at a small threshold. The `playwright` library is listed, `@playwright/test` is not, so `toHaveScreenshot` is *assumed* unavailable.
   - Baselines live under `apps/desktop/test/visual/__screenshots__/linux-arm64/`. The comparison skips with an explicit message off linux-arm64.
   - On a mismatch or missing baseline, actual images are written to `test-results/`. Add an `actions/upload-artifact` step with `if: failure()` to the browser job in `.github/workflows/verify.yml`, so the owner can commit CI-generated baselines.
9. **U9 – docs.**
   - Delete `docs/customization/agent-experiences.md` and add `docs/customization/agent-ui.md`, covering A2UI 1.0, the catalog reference, the CLI verbs, scope rules, action semantics and the MCP Apps policy.
   - Update `docs/extensions/customization-guide.md` to say shell/layout customization is React/TS only and manifests are gone.
   - Add `packages/a2ui-contract/README.md`, the consumer guide for Flutter: file meanings, the ARIA-to-semantics mapping, and no pixel parity.
   - Fix links via `git grep -n agent-experiences`.

## Owner-only hub edit (Matt applies it; no agent writes)

Append this to hub `agentui-decisions.md` after the decision at line 55. Lines 15 and 55 stay intact and are refined, not superseded:

```markdown
## 2026-12-11 — Agent-authored UI is A2UI 1.0 (refines lines 15, 55)
- Agent-authored UI uses A2UI protocol 1.0 with openpane's custom catalog `urn:openpane:a2ui:catalog:core:1` (no functions, no basic-catalog mixing). A2UI is the only declarative UI format; there is no openpane config or layout DSL.
- Customization of the app itself (extensions, shell, layout) stays executable React/TypeScript. Experience v2 manifests, the metrics display event and `openpane-palette` v1 are removed.
- The renderer-independent contract (catalog, golden streams, structural/accessibility expectations, DTCG `openpane-color-1` light/dark tokens) lives in `operatorworks/openpane` `packages/a2ui-contract`; flutter-foundation targets semantic parity, not pixel parity. No Flutter desktop migration.
- Host owns surface state, validation, replay and action admission. MCP Apps `ui://` resources are not rendered.
```

## Compatibility, migration and failure

- No compatibility shims, per the owner's confirmation. Old display data and v1 palettes are orphaned or cleared, not converted.
- Publications are atomic. A failure commits nothing, and the CLI exits nonzero with JSON diagnostics (`code`, `messageIndex`, `path`).
- A host restart replays persisted snapshots.
- A desktop reconnect refetches the snapshot.
- Renderer faults are contained per surface.
- Rejected actions show inline and are never silently queued.

## Acceptance checks (user-visible)

1. `"${UI[@]}" a2ui catalog` prints the catalog with version `"1.0"` and its ID. `display schema` and `experience schema` fail as unknown commands.
2. Publishing `metrics-card.jsonl` to a scope shows the card beside that conversation only, and it follows light/dark appearance.
3. Publishing a stream that uses a basic-catalog `Button` or `@call` exits nonzero with a diagnostic, and nothing appears.
4. After restarting host and desktop, the surface reappears with the same data. A `data-model-update` publication changes the rendered value.
5. Submitting `form-action` adds a transcript user turn and the agent receives the envelope. Clicking during a running turn shows "busy" inline.
6. Importing a DTCG palette recolors both the app and the surfaces. Importing a v1 `openpane-palette` file is rejected with a diagnostic.
7. CI on arm64 passes the screenshot and accessibility suites.

## Verification commands

All scripts below are existing root scripts. Workspace-level invocations are an *assumption* about workspace naming.

```bash
npm ci && npm run setup:browser
npm run build && npm run check && npm run lint && npm test
npm run protocol:check && npm run verify
npm ls @a2ui/react @a2ui/web_core zod
git grep -n -E "openpane-palette|display schema|experience schema|PALETTE_ROLES_V1|DisplayCards" -- apps packages docs   # expect no hits
```

## Why this fits, the main tradeoff, the rejected alternative, and the deciding uncertainty

**Why it fits.**
- A portable data contract plus a pure reducer gives Flutter the same truth without sharing code.
- Host ownership makes replay, scoping and action authority enforceable.
- The official React renderer avoids re-implementing A2UI binding and pointer semantics.
- Wholesale removal honors "the only declarative format" without dead compatibility code.

**Main tradeoff.** The catalog exists twice: canonical JSON plus a Zod mirror. The Ajv/Zod conformance test keeps them in lockstep, at the cost of a devDependency and duplicate edits per component change.

**Rejected alternative.** A hand-written openpane A2UI renderer and interpreter, avoiding pre-1.0 `@a2ui/react` churn. Rejected because the brief's packed-artifact evidence confirms 0.17.0 supports protocol 1.0 with public `MessageProcessor`/`A2uiSurface`/`createComponentImplementation`. Parity is secured by the goldens anyway, and a custom renderer would be the largest single source of protocol drift.

**Uncertain fact that would change the recommendation.** It is unverified whether `@a2ui/react` 0.17.0 can run a **custom-catalog-only** processor that rejects, rather than falls back on, unknown or basic components, and whether it surfaces actions to a host callback before any network dispatch. If it can't, I would keep `@a2ui/web_core`'s v1_0 `MessageProcessor` and schemas but replace `@a2ui/react` with a thin openpane surface component (about 200 lines) that walks the processor's state. The contract, host and tests stay unchanged.
