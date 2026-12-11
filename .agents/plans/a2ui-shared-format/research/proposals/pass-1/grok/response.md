Adopt A2UI 1.0 as the only agent-authored UI by replacing the metrics display path with one host-validated operation log against a single in-repo catalog, rendered on desktop by `@a2ui/react` 0.17.0. Executable React/TypeScript customization stays. Semantic DTCG light/dark tokens resolve to the existing 12-role native palette.

No feature flags, no compat shims, no hub writes, no other repos, no Flutter renderer, no mobile A2UI renderer, and no MCP Apps renderer. One implementation session on `feat/a2ui-shared-format` (`739814af7147e6fb303003a593d72eecf0982fab`).

## Central idea

The host is the trust boundary and the source of truth. Agents submit A2UI 1.0 messages through the existing scoped UI CLI. The host validates them offline against one custom catalog, appends them to a per-scope surface log, and replays that log into the desktop React renderer. The catalog and the DTCG token file are the renderer-independent contract. `@a2ui/react` is the desktop implementation of that contract, not the contract itself.

Shell layout and extension code remain ordinary React/TypeScript. Agents do not get a second layout language.

## Decisions

**Palette: replace the authored document, keep the resolved roles.** `openpane-palette` version 1 stops being accepted. A DTCG 2025.10 document becomes the stored and imported palette. `parseOpenPaneTokens` resolves it to `Readonly<Record<Appearance, PaletteColorsV1>>`. `PALETTE_ROLES_V1` and the `palettes` export stay the native color output React and RN 0.86 already consume: `canvas`, `surface`, `raised`, `text`, `muted`, `border`, `controlBorder`, `accent`, `onAccent`, `danger`, `onDanger`, `focus`.

**Token profile.** Root `$description` is `openpane.tokens/v1`. One group per `Appearance`, each with inherited `$type: "color"` and exactly those 12 tokens. Each `$value` is `{ "colorSpace": "srgb", "hex": "#RRGGBB" }`. Reject alpha, component arrays, non-sRGB spaces, aliases, extra tokens, and missing tokens. Aliases are a later profile version, not silent acceptance.

**Assumption:** `Appearance` is `light | dark`. The packet shows `palettes: Readonly<Record<Appearance, ThemeColors>>` and the outcome requires light/dark tokens. The union members are an evidence gap. If more members exist, add one DTCG group per member; the resolver shape does not change.

**Catalog.** One catalog, id `openpane.agent-ui/v1`, advertised only out of band (UI CLI `catalog` and the host `uiContext` string). No basic-catalog mix. No catalog functions, so `@call` is rejected. No color, spacing, or pixel props. Bindings use the A2UI 1.0 `@path` form copied from a schema fragment checked into the repo. The precise JSON production of `@path` is an evidence gap; do not invent a second binding syntax.

Components and props:

| Component | Props | Portable structure |
|---|---|---|
| `Stack` | `children: string[]`, optional `accessibilityLabel` | Group, tree order |
| `Text` | `text` literal or path, `role: "body" \| "heading"` | Text or heading |
| `Metric` | `label`, `value`, optional `description`, optional `tone: "neutral" \| "danger"` | Name, value, and description as text. `danger` uses the palette danger role |
| `Action` | `label` literal or path, `actionName: string` | Button, accessible name is the label |

`updateComponents` remains a flat id map with one root. After every apply, exactly one root id exists in the map. The old metrics field list is an evidence gap. This catalog replaces that publication format; it is not a field-by-field mapping.

**Ingress, AG-UI, replay, React.** Keep the provider stream, native AG-UI wire, `@ag-ui/core` 1.0.4 pin, and `packages/protocol` re-exports unchanged. Project A2UI through the UI CLI into the display store. Replay is the append-only operation log for the selected conversation scope, fed to `MessageProcessor` on scope select. `ACTIVITY_SNAPSHOT` and `a2ui-surface` / `content.a2ui_operations` stay unused.

**Evidence gap:** the packet does not show whether vendored `Event` includes `ACTIVITY_SNAPSHOT`. The README pin is fork `ed2c1d5b63299d3f08676a1418cc2640bbe55fd1` and `@ag-ui/core@1.0.4`.

**Action return is host-owned.** The renderer reports a click. The host checks that the surface is live, the source id is an `Action` in that log, and `actionName` matches that component. The host sets `timestamp` (ISO UTC), `surfaceId`, and `sourceComponentId`, and accepts resolved context only within 8 KiB of JSON. The host ignores renderer-supplied `userMessage` and appends one user message: `A2UI action <name> on <surfaceId> <sourceComponentId>: <canonical JSON context>`. No tool call is dispatched from the button.

**Screenshots.** Linux `ubuntu-24.04-arm` Playwright locks the desktop renderer. Structural and accessibility assertions are the portable contract. Pixel equality with a future Flutter renderer is out of scope.

**MCP Apps.** A deny policy only. Any `ui://` resource is refused. No iframe, CSP bridge, or JSON-RPC `postMessage` renderer.

## Ownership

| State | Owner | Consumers |
|---|---|---|
| Catalog id, component props, golden streams | `packages/contracts` | Host validator, React implementations, later Flutter |
| DTCG document and resolved `PaletteColorsV1` | `packages/theme` | Desktop shell, RN native colors, palette import |
| Surface logs, scope checks, action messages | Host display store and UI CLI | Desktop transport |
| `MessageProcessor`, component implementations, screenshots | Desktop React | The one mounted surface region |
| Executable extension and shell code | Existing React/TypeScript customization | Unchanged |
| Durable transcript text | Existing transcript | Does not store A2UI |
| Hub decision files | Matt, by hand | Not this session |

`ConversationScope` identity for selection is `hostId` and `conversationId`, matching `useDisplayScope`. Store the full canonical scope alongside those keys. Any further scope fields are an evidence gap.

## Control and data flow

1. `apps/host/src/server.ts` keeps injecting `argvPrefix` (`node`, entry, `ui`, `--data-dir`, owner directory) and `ConversationScope`. The instruction text tells the agent to run `catalog` and `surface apply --stdin` for this exact scope, to keep credentials out of UI data, and to use existing approvals.
2. `surface apply --stdin` reads a JSON batch of `createSurface`, `updateComponents`, `updateDataModel`, and `deleteSurface`. Version literal must be `"1.0"`.
3. The host validates the whole batch against the catalog and the current log. Any failure leaves the log unchanged and returns a non-zero CLI error.
4. The host appends the batch to that scope’s surface log and serves it on the existing display relay.
5. `useDisplayScope` selects the scope. Desktop mounts one `MessageProcessor` and `A2uiSurface` per live surface, outside the transcript, where `DisplayCards` render now. Theme colors come from the active resolved palette.
6. An `Action` click calls the host. The host appends one user message. The agent’s later turn can apply more A2UI.

`createSurface` may carry the spec’s inline components and data. The log stores messages as accepted. A second `createSurface` for a live id is rejected until `deleteSurface`. If the checked-in v1.0 schema defines a different lifecycle, follow the schema.

## Existing change points

- `packages/theme/src/palette.ts` — `PALETTE_ROLES_V1`, `parsePaletteDocument`, and the version-1 starter at the `kind: 'openpane-palette'` example. Parser accepts only the DTCG profile and still canonicalizes with `JSON.stringify` of the parsed document.
- `packages/theme/src/color-tokens.ts` — `palettes` is the parser output for the built-in document.
- `apps/desktop/src/application/personalization-storage.ts` — `importPalette` uses that parser. Keep `MAX_PALETTE_BYTES` (64 KiB), `MAX_PALETTES` (64), and `PALETTE_SIZE_DIAGNOSTIC`.
- `packages/contracts/src/display.ts` — remove publication, cursor, and page parsing after callers move to the surface log.
- `apps/host/src/ui-display-store.ts` — persist surface logs in place of scoped cards.
- `apps/host/src/server.ts` around the `uiContext` string — replace the experience-schema and display-schema instructions. Keep argv prefix, scope JSON, approvals, and the credential sentence.
- `apps/desktop/src/application/display-state.ts` — `useDisplayScope` / `useDisplayView` expose surface logs. `DisplayView`’s definition site is an evidence gap; change the real type wherever it lives.
- `apps/desktop/src/application/DisplayCards.tsx` — remove. Its importer is an evidence gap; mount the new view at that same call site, outside the transcript.
- `apps/desktop/src/application/ConversationView.tsx` — wire action return only through a real host send path. `actions` is present, but its type is an evidence gap. If it is not a message send, add a narrow callback on `UiTransport`.
- `docs/customization/agent-experiences.md` — remove `display schema`, `display publish`, and the `columns` / `balance` layout. Document catalog, `surface apply`, and DTCG import.
- `docs/extensions/customization-guide.md` — state that executable bundles remain app customization and that agent UI is A2UI. Leave `npm run setup:browser` in place.
- Root `package.json` — add `@a2ui/react@0.17.0` and `@a2ui/web_core@0.17.0`. Add `zod` at `^3.25.76` only if install fails the peer. Apache-2.0.

Leave `packages/protocol/src/index.ts`, `vendor/`, `packages/host/src/transcript-parts.ts`, and `.github/workflows/verify.yml` unchanged. CI already runs `npm run setup:browser` on `ubuntu-24.04-arm`.

## Proposed files and symbols

- `packages/theme/src/tokens.json` — built-in light/dark document.
- `packages/theme/src/dtcg.ts` — `parseOpenPaneTokens(value: unknown): Readonly<Record<Appearance, PaletteColorsV1>>`.
- `packages/contracts/src/a2ui/catalog.ts` — `OPENPANE_CATALOG_ID`, component definitions, accessibility notes.
- `packages/contracts/src/a2ui/schema-fragment.json` — offline copy of the v1.0 binding and message productions actually used.
- `packages/contracts/src/a2ui/validate.ts` — `validateA2uiBatch(input: unknown, log: readonly SurfaceLog[]): ValidatedA2uiBatch`.
- `packages/contracts/src/a2ui/types.ts` — the four message types plus `HostActionRecord`.
- `packages/contracts/fixtures/a2ui/` — golden create, update components, update data, delete, rejected function, rejected foreign component, rejected bad pointer.
- `apps/host/src/mcp-apps-policy.ts` — `mcpAppUiAllowed(uri: string): boolean`, false for every `ui://` URI.
- `apps/desktop/src/application/A2uiSurfaceView.tsx` — replay into `MessageProcessor` and `A2uiSurface`.
- `apps/desktop/src/application/a2ui-components.tsx` — `createComponentImplementation` for `Stack`, `Text`, `Metric`, and `Action`.
- Playwright test added to the existing Vite browser fixture suite that `npm run verify` already runs. Fixture directory is an evidence gap; do not create a second harness.

`CommonSchemas` is confirmed to exist on `web_core/v1_0`. Its function signature is not in the packet. The host validator is the acceptance gate. Use `MessageProcessor`, `A2uiSurface`, and `createComponentImplementation` only on the desktop side.

JSON pointer updates follow RFC 6901 and stay inside the surface data model. Reject `__proto__` and `constructor` segments.

Surface bounds, chosen for this session because the card store’s limits are not in the packet: 32 live surfaces per scope, 64 KiB canonical log per surface, surface id length 1–128 from `[A-Za-z0-9._-]`.

## What happens to current declarative UI

| Current surface | Disposition |
|---|---|
| Named metrics `CUSTOM` event, `display.ts` publications, `ui-display-store` cards, `DisplayCards` | Remove. Replace with the surface log and `A2uiSurfaceView` |
| UI CLI `display schema`, `display publish --stdin` | Remove. Replace with `catalog` and `surface apply --stdin` |
| Experience v2 columns, panes, balance, transcript style manifests | Remove. Shell layout stays executable React/TypeScript |
| Executable full-trust customization bundles | Keep. They are a different mechanism from Experience v2 |
| `openpane-palette` version 1 | Remove as an authored format. Resolved `PaletteColorsV1` stays |
| Provider AG-UI events and transcript text | Keep. A2UI is not written into either |
| MCP Apps `ui://` | Refuse at the policy hook |

Experience v2’s source files are an evidence gap. Find them from the documented vocabulary (`kind: "columns"`, `primary`, `secondary`, `balance`, `primary-wide`, `even`, `secondary-wide`, `bubbles`) and delete that declarative path only. The packet says it is distinct from executable bundles; confirm that split in code before deleting a shared type. CLI commands named in the current `uiContext` other than experience schema and display schema (`context`, `targets`) are an evidence gap: remove them only when they exist to serve the withdrawn DSL.

## Implementation units

1. **Tokens.** Add `tokens.json`, `parseOpenPaneTokens`, and a Node test that every role resolves to `#RRGGBB` and that aliases, alpha, and the old `openpane-palette` document fail. Point `palettes` and `parsePaletteDocument` at the parser. If the theme package cannot import JSON, keep the JSON file as the portable artifact and a TS object as the runtime copy, with a test that they are deep-equal. No codegen step.
2. **Catalog and validator.** Types, schema fragment, `validateA2uiBatch`, golden fixtures, Node tests. Independent of unit 1.
3. **Host log and CLI.** Depends on unit 2. Change `ui-display-store`, add `surface apply` and `catalog`, rewrite the `server.ts` instruction, enforce the injected scope, and make batch apply atomic.
4. **Host action return.** Depends on unit 3. Validate and append the single user message.
5. **Desktop renderer.** Depends on units 1, 3, and 4. Add the npm packages, register the four components, replace `DisplayCards`, replay on `useDisplayScope`, and paint from `PaletteColorsV1`.
6. **Removals.** Depends on units 3 and 5. Delete metrics and Experience v2 declarative code and the dead CLI schema paths after the new path is the one mounted.
7. **MCP deny hook.** Depends on unit 3. Call `mcpAppUiAllowed` from the host’s UI-resource ingress. That ingress is an evidence gap; if none exists, the module plus a test that a `ui://` URI is denied is the whole deliverable.
8. **Browser checks and local docs.** Depends on unit 5. Structural assertions, Linux screenshots, and the two doc files.
9. **Owner hub text, in the PR description only.** This session does not write the hub.

## Failure and recovery

Invalid JSON, wrong version, foreign component, `@call`, bad pointer, scope mismatch, or oversize batch: store unchanged, CLI error, previous surface still replays.

`deleteSurface` tombstones the id so a later update cannot resurrect it. A new `createSurface` after delete starts a fresh log.

Renderer crash or remount: construct a new `MessageProcessor` and replay the host log. There is no second snapshot format.

Palette import failure: leave stored preferences and the selected digest alone, and return the existing `PersonalizationOutcome` error path. On `readSnapshot`, skip stored palette blobs that fail `parseOpenPaneTokens` instead of failing the shell. `resetPersonalization` remains the local recovery. No active users, so there is no conversion from `openpane-palette`.

Action check failure: send nothing, leave the surface mounted, and surface the failure through the existing conversation error/`storageFailure` path. Do not add a new notification system.

Unknown component at render time: render nothing for that surface. The host should already have rejected it.

## Docs and the owner hub edit

In `docs/customization/agent-experiences.md`, document `openpane.agent-ui/v1`, the four components, `@path` only, `ui catalog`, `ui surface apply --stdin`, exact-scope publication, and DTCG import with the 12 roles. Delete the columns example and `display schema` / `display publish`. State that shell composition is executable React/TypeScript.

In `docs/extensions/customization-guide.md`, state that extension bundles customize the app and do not author agent UI.

Put this in the PR description for Matt to paste. Do not commit it into a hub:

> Decision, 2026-12-11: Agent-authored UI is A2UI protocol 1.0 with the single catalog `openpane.agent-ui/v1`. Openpane has no config or layout DSL. Experience v2 declarative shell, layout, and style manifests are withdrawn. The metrics display publication format is withdrawn. Executable React/TypeScript extension and shell customization remains. Shared visual values are DTCG 2025.10 light/dark tokens resolved to the existing native palette roles. A later Flutter client may implement this catalog and these tokens with semantic parity. This decision does not move the desktop shell to Flutter.

Apply that decision beside the existing all-customization and no-hybrid-DSL decisions in `agentui-decisions.md` (lines 15 and 55). Update `agentui-plan.md` lines 35, 43, 51, and 83, and `agentui-architecture-and-acceptance.md` line 43, so they describe executable customization and name the withdrawn shell DSL. The surrounding sentences are an evidence gap, so this is an insertion of the dated decision, not a blind line replacement. No Beans tracker writes.

## Acceptance and verification

User-visible checks:

- `catalog` prints `openpane.agent-ui/v1` and the four components.
- A golden `createSurface` plus `updateDataModel`, applied with the scoped CLI, shows metrics outside the transcript in the active light or dark palette.
- A foreign component, a function, a wrong version, or a different scope leaves the previous surface in place and fails the CLI.
- `deleteSurface` clears that surface.
- Activating an `Action` adds one host-authored user message and does not invoke a tool.
- Importing a valid DTCG document changes shell colors. Importing `openpane-palette` version 1, or a non-sRGB value, does not.
- An executable customization bundle still loads. The loader path is an evidence gap; run the existing bundle test once it is identified, and do not claim this until that test has been run.
- A `ui://` URI is denied.
- Playwright on `ubuntu-24.04-arm` sees the heading, metric text, and button name for the golden stream, and matches the screenshot baseline. Non-arm local runs assert structure and accessibility only and do not rewrite baselines.

Commands evidenced in root `package.json` and `.github/workflows/verify.yml`:

```bash
npm run check
npm run lint
npm run test
npm run protocol:check
npm run build
npm run setup:browser
npm run verify
```

`protocol:check` should stay green because `packages/protocol` and `vendor/` are unchanged. `setup:browser` is `playwright install --with-deps chromium` (Playwright 1.65.1). `verify` is the `ubuntu-24.04-arm` gate. Snapshot updates happen only on that runner, through the Playwright invocation `verify` already uses. The exact Playwright arguments are an evidence gap; do not add a CI job or a new npm script name.

## Why this fits, and what would change it

This fits a single private user with no compat requirement: delete the extra declarative systems in the same change, keep the CLI and display relay that already avoid provider edits, and leave one catalog file plus one token file that Flutter-foundation can implement later. Desktop stays Tauri and React 19. RN keeps hex roles. Mobile A2UI stays deferred.

The main tradeoff is a host operation log that repeats work `MessageProcessor` could do. That log is what makes validation, replay, and a non-React client share one checked contract.

The rejected alternative is to adopt the AG-UI `ACTIVITY_SNAPSHOT` convention `a2ui-surface` / `content.a2ui_operations` and let `@a2ui/react` validate the stream. The pinned core’s event union is not shown, that convention is outside core AG-UI, and a React-only checker would not be the Flutter contract.

The fact that would change this recommendation is evidence that vendored `@ag-ui/core` 1.0.4 already persists `ACTIVITY_SNAPSHOT` in the transcript relay this app replays. In that case the same validator should run on that native event, and the parallel display log should not be built.
