Adopt a host-owned A2UI pipeline: every agent-authored surface uses protocol `"1.0"` and one immutable, versioned OpenPane catalog. The host validates and persists operations; React renders accepted state and returns user actions through the host. App and shell customization remains executable React/TypeScript.

Replace the existing palette format with a bounded DTCG token format. Retire Experience v2 and named metrics publications instead of maintaining compatibility layers. This fits the confirmed absence of active users, backward compatibility requirements, and feature flags.

Everything below is a proposal unless identified as existing evidence. The packet does not contain full schemas, transport implementations, database definitions, or test discovery configuration; those gaps are identified explicitly.

The contract and its ownership would be as follows.

| Owner | State and responsibility |
|---|---|
| Host | Conversation scope, accepted operations, surface revisions, data models, publication deduplication, action validation and delivery status |
| Renderer | Component instances, focus, transient form drafts, loading/error presentation |
| Theme package | DTCG validation, semantic roles, default light/dark tokens, CSS and native color conversion |
| Executable React customization | Shell, extensions, navigation and host application composition |
| Portable contract fixtures | Catalog schemas, golden streams, expected state, structural and accessibility expectations |
| Later Flutter consumer | A separate renderer implementing the same catalog and fixtures; qualification remains later work |

Neither agents nor renderers choose a different conversation scope, dispatch tools directly, or change the shell through A2UI.

**Contract, catalog and tokens**

Use the upstream 1.0 schemas offline, with local copies under proposed `vendor/a2ui/1.0/`. Record their source and revision in `vendor/README.md`; leave the existing AG-UI fork revision unchanged. Validation must never fetch schemas or catalogs during publication or rendering.

Place the portable contract in `packages/contracts`, without React, DOM or Tauri dependencies:

| Proposed file / symbols | Purpose |
|---|---|
| `packages/contracts/src/a2ui.ts`: `A2uiOperation`, `A2uiPublication`, `ValidatedA2uiPublication`, `parseA2uiPublication` | Upstream wire messages and OpenPane transport metadata; successful validation returns an opaque validated value |
| `packages/contracts/src/a2ui-catalog.ts`: `OPENPANE_CATALOG_ID`, `validateCatalogComponent` | Catalog identity and semantic checks |
| `packages/contracts/src/a2ui-state.ts`: `SurfaceState`, `applyA2uiPublication`, `toRenderableSurface` | Pure operation application, binding checks and renderable-state projection |
| `packages/contracts/a2ui/openpane.catalog.v1.json` | Immutable component definitions |
| `packages/contracts/a2ui/fixtures/` | Golden streams and portable expectations |

`A2uiPublication` contains the existing conversation scope and publication ID plus an ordered list of unchanged A2UI operations. This is transport metadata, not another layout language. Infer operation shapes from the pinned upstream schemas rather than reconstructing their JSON fields from the summary.

Propose catalog ID `urn:openpane:a2ui:catalog:1`, subject to checking the upstream catalog identifier constraints. Advertise it through host context and the protocol’s applicable surface/catalog fields. No runtime catalog downloading or agent-defined catalogs.

The initial catalog should be deliberately small:

| Component | Logical props |
|---|---|
| `Column` | Ordered child references; semantic gap |
| `Row` | Ordered child references; semantic gap; wrap |
| `Card` | Optional title; ordered child references |
| `Text` | Text; variant `body`, `heading` or `caption`; semantic tone |
| `Metric` | Label; display value; optional description; semantic tone |
| `Button` | Label; protocol action; semantic variant; disabled |
| `TextField` | Label; bound string value; optional help/error text; required; disabled |
| `Checkbox` | Label; bound boolean value; disabled |
| `Select` | Label; bounded options with stable values; bound selected value; disabled |
| `Divider` | No visual customization props |

These are proposed logical props, to be encoded using the upstream catalog schema. Values may use the protocol’s supported literals and `@path` bindings. Version 1 contains no catalog functions and rejects `@call`, mixed protocol versions, arbitrary CSS, HTML, scripts, image URLs and additional component types. Fields require a writable binding.

`Metric.value` is already formatted display text. That keeps locale and numerical formatting out of the cross-renderer contract. Layout spacing, typography and tones map to host tokens; agents cannot supply colors or pixel dimensions.

Validate JSON-pointer bindings, component IDs, references, catalog props and cycles. Permit incomplete streamed surfaces: `createSurface` can establish a pending surface before its root and referenced children arrive. Preserve the last coherent rendering until the replacement state is complete. A missing required binding makes that revision pending rather than crashing the renderer.

Proposed resource limits are 256 KiB per publication, 128 operations per publication, 16 live surfaces per conversation, 1,000 components per surface and 1 MiB per surface data model. These are new product limits, not upstream requirements.

For themes, replace `openpane-palette` documents with DTCG documents containing `light` and `dark` groups and exactly the existing twelve semantic roles:

`canvas`, `surface`, `raised`, `text`, `muted`, `border`, `controlBorder`, `accent`, `onAccent`, `danger`, `onDanger`, `focus`.

Use inherited `$type: "color"` and required `$value` color objects. Accept opaque sRGB components only; reject aliases, other color spaces and non-opaque alpha in this first profile. Permit `$description` and a documented `$extensions` entry for the token-profile version and display metadata. This remains a bounded DTCG profile, not a theme/layout DSL.

Proposed theme changes:

- Add `packages/theme/tokens/openpane.tokens.json` as the default source.
- Add `packages/theme/src/dtcg.ts` with `parseThemeTokens` and `compileThemeColors`.
- Add `packages/theme/src/native-colors.ts` with `toNativeColors`, returning normalized `#RRGGBB` semantic values for RN 0.86.
- Derive the existing `palettes` export in `color-tokens.ts` from the default tokens, preserving a convenient React API.
- Remove `palette.ts` and its parser after migrating its callers.
- Retain the existing 64 KiB document and 64-resource limits, renamed for token documents.

Native output belongs in the theme package; this session does not add mobile A2UI rendering or Flutter code.

**Host ingress, transport and rendering**

The existing scoped UI CLI is the guaranteed publication path. Keep `display schema`, `display publish --stdin` and target discovery, but make their schemas describe only A2UI publications. Remove the old metrics payload schema and Experience v2 manifest commands. Update the per-turn context at `apps/host/src/server.ts:280` to advertise protocol `"1.0"`, the catalog ID, limits and the exact supplied scope.

All publication paths converge on proposed `apps/host/src/a2ui-ingress.ts`, exposing `acceptA2uiPublication`. Its sequence is:

1. Establish scope from the host’s existing conversation/run context or supplied CLI authority.
2. Enforce byte limits and validate the envelope, upstream messages and catalog.
3. Apply the entire publication to a tentative state.
4. Validate the resulting graph, bindings and resource limits.
5. Commit operations, revision and deduplication information together.
6. Notify subscribers only after persistence succeeds.

A repeated publication ID with identical canonical content returns the original receipt. Reusing it with different content fails. A rejected publication changes no stored state.

Use proposed `apps/host/src/a2ui-store.ts` for this durable state, replacing the responsibilities of `ui-display-store.ts`. Store the accepted operation sequence and current state in the existing host persistence system; do not introduce another database technology. Keep pending and last-renderable state distinguishable. Replay uses the same reducer as live ingestion.

The packet establishes persistence but not its transaction or schema APIs. Atomic commit support is therefore an evidence gap to resolve before implementing the store; separate writes to the log and snapshot would be unacceptable.

For provider events, choose one explicit binding:

- Accept `ACTIVITY_SNAPSHOT` with activity type `a2ui-surface`.
- Read `content.a2ui_operations`.
- Bind scope to the current host run.
- Pass the operations through the same ingress as the CLI.

Do not infer A2UI from arbitrary `CUSTOM` events, text blocks, or unrelated activity snapshots. The AG2 convention is a local integration choice, not an AG-UI guarantee.

The packet does not establish whether provider/native adapters retain these activity events. The first implementation unit must trace that path. If events survive, consume them in the host stream projection. If they are discarded, extend that projection before text serialization. CLI publication remains available independently.

Keep durable UI operations separate from text splitting in `packages/host/src/transcript-parts.ts`. A conversation replay may reconstruct surfaces, but it must not republish operations or execute historical actions. Historical text remains readable after removal of metrics rendering.

Add proposed `packages/protocol/src/a2ui.ts` and export its application transport types from `packages/protocol/src/index.ts`. Keep them separate from the existing upstream `Event` export. The transport needs:

- Scope selection/subscription.
- Snapshot plus revision cursor.
- Incremental updates, including deletion.
- Refresh after a cursor gap.
- Action submission and its receipt.

Add proposed `apps/host/src/a2ui-routes.ts` for browser handlers and `apps/desktop/src/application/a2ui-transport.ts` for the shared desktop client adapter. Both browser and native routes carry the same validated protocol types and call the same host services.

The existing native bridge and browser registration files are absent from the packet. Their exact caller symbols are an evidence gap; these proposed modules identify the integration boundary without inventing existing filenames. Native transport must project these application messages explicitly rather than assuming an AG-UI event automatically reaches React.

For desktop, pin the verified official `@a2ui/react` and `@a2ui/web_core` releases at `0.17.0`, with a compatible Zod peer resolved in the lockfile. Use `MessageProcessor`, `A2uiSurface` and `createComponentImplementation` behind proposed `apps/desktop/src/application/a2ui-renderer.tsx`. Keep upstream SDK APIs out of the portable contract.

Replace `DisplayCards.tsx` with proposed `A2uiSurfaces.tsx`. Update `display-state.ts` and `ConversationView.tsx` to subscribe to surface state for the selected conversation and render surfaces outside the transcript, preserving the existing placement of live display content. Do not turn A2UI into a replacement Home or shell composer.

React receives only host-accepted state. The adapter retains processors by scope, applies coherent updates, and bootstraps them from snapshots on reconnect. Scope changes dispose subscriptions and renderer state. A renderer exception affects its surface and offers a refresh; it does not take down the conversation.

**Action return and recovery**

Add proposed `apps/host/src/a2ui-actions.ts` with `submitA2uiAction`.

A renderer submits the surface/component identity, observed surface revision, a request ID and any draft values for declared writable bindings. This submission is an untrusted action candidate. The host:

1. Confirms the active scope, current source component and declared action.
2. Rejects stale revisions, deleted surfaces and undeclared draft paths.
3. Validates draft values against the field definitions.
4. Resolves context against the canonical model plus accepted field drafts.
5. Constructs the protocol action with `name`, `surfaceId`, `sourceComponentId`, host timestamp, resolved context and optional validated `userMessage`.
6. Records its receipt and passes it to the existing conversation continuation path.

Action names are opaque agent input. They cannot select arbitrary host functions, commands, tools or URLs. Existing approval behavior still governs any resulting agent work.

The conversation continuation API is not supplied, so its exact existing symbol is an evidence gap. The new action module must integrate there rather than creating a second agent execution mechanism.

Keep form drafts renderer-owned until submission. On a stale-action rejection, retain the draft and show a refresh/retry explanation. Deduplicate submissions by request ID. Disable repeated submission while delivery is pending.

Persist action delivery status, but do not automatically resend an action after restart when delivery is uncertain. Show an explicit retry state; replay must never silently create another agent turn.

Persistence failure leaves the previous accepted surface visible and returns an error to the publisher. A cursor gap triggers a fresh snapshot. Invalid agent UI produces a bounded diagnostic while ordinary conversation text continues. `deleteSurface` removes pending/renderable state and invalidates outstanding actions for that surface.

**Removal and migration**

With no compatibility requirement, perform a direct cutover:

| Existing experience | Result |
|---|---|
| Named metrics `CUSTOM` publications and `packages/contracts/src/display.ts` | Remove their publication schema and live renderer; new metrics use A2UI `Metric` |
| Scoped persisted cards in `ui-display-store.ts` | Retire their isolated records; do not convert them into A2UI history |
| Experience v2 shell/layout/style manifests, including Home columns and pane balance | Remove their parser, application path and CLI schema; keep the built-in React shell |
| Agent requests for declarative content | Publish conversation-scoped A2UI |
| Executable full-trust customization bundles | Preserve their React/TypeScript execution and approval path |
| Palette v1 imports and saved resources | Replace with DTCG imports; reset obsolete palette selections |
| Existing conversation text | Preserve; legacy display events receive no live card rendering |

Update `PersonalizationStorage` in `apps/desktop/src/application/personalization-storage.ts` to import, select and remove token documents. Reset retired Experience v2 selections to the built-in view.

Use a narrowly targeted storage upgrade. Do not clear conversations, executable bundles or unrelated preferences. The packet does not reveal store names or database versions, so identifying legacy records precisely is a prerequisite to writing that migration. There is no palette-v1 compatibility parser or automatic Experience-to-A2UI converter.

MCP Apps gets a minimal policy boundary, not an iframe renderer. Add proposed `packages/host/src/external-ui-policy.ts` with `classifyExternalUi`, called where tool-result UI metadata enters the host. Recognize server-owned `ui://` resources as a distinct, currently unsupported UI type; preserve the ordinary textual tool result and expose an unavailable-UI status.

Do not fetch or reinterpret those resources as A2UI. A future MCP Apps renderer would need its own sandbox/CSP and audited JSON-RPC bridge. The current MCP result integration point is another evidence gap; no broader MCP implementation belongs in this session.

**Implementation order and documentation**

Implement this in dependency order:

1. **Resolve bounded integration gaps.** Trace provider event retention, durable storage transactions, native/browser registration, action continuation and legacy storage ownership. Confirm the upstream schema dialect and catalog identifier rules. These are implementation discovery tasks, not questions for the user.
2. **Land the portable contract.** Vendor schemas, define catalog v1, implement offline validation/reduction and establish golden fixtures. Use a validator supporting the vendored dialect; Ajv 8 is the proposed dependency, with its entry point selected from that declared dialect.
3. **Replace theme storage and conversion.** Add DTCG defaults, validation and CSS/native outputs; migrate personalization callers and remove the old parser.
4. **Land host persistence and ingress.** Add the transactional store, idempotency, CLI publication, provider projection and transport messages.
5. **Land React rendering and action return.** Implement catalog components, scope subscriptions, snapshot recovery and host-controlled action continuation.
6. **Remove retired formats.** Delete metrics and Experience v2 application paths and perform targeted storage cleanup after replacement paths work.
7. **Finish browser coverage and docs.** Run the checks below and prepare the single later review gauntlet.

Rewrite `docs/customization/agent-experiences.md` around A2UI publication and remove the manifest/layout examples. Update `docs/extensions/customization-guide.md` to make executable React customization explicit. Add proposed:

- `docs/architecture/a2ui-contract.md`: catalog identity, ownership, transport, actions, limits and recovery.
- `docs/customization/design-tokens.md`: DTCG profile and import/reset behavior.
- `docs/architecture/a2ui-owner-handoff.md`: owner-only hub decision instructions.

The handoff should give the owner these exact replacement decision texts:

At the all-customization decision identified at `agentui-decisions.md:15`:

> Customization of the OpenPane application itself, including extensions and shell, remains executable React/TypeScript.

At the no-hybrid-DSL decision identified at `agentui-decisions.md:55`:

> Agent-authored declarative UI uses A2UI protocol 1.0 with OpenPane’s versioned custom catalog. A2UI is the only declarative agent UI format; OpenPane defines no separate configuration or layout DSL. Agents describe UI in A2UI so any conforming renderer can render it.

The packet provides descriptions and locations, not the complete existing paragraphs; the owner must match those decisions before replacing them. The handoff should also identify the cited plan and architecture passages for owner reconciliation. This session makes no hub, tracker or other-repository writes.

**Acceptance and verification**

Golden fixtures should cover create-with-inline-state, component upserts, JSON-pointer updates, bindings, fragmented construction, surface deletion, invalid versions/catalogs/props, cyclic references, deduplication and action resolution. Assert expected state and compare supported behavior with the official `MessageProcessor`.

Portable expectations should name reading order, heading semantics, labels, field state, action identity and resolved context. They should not prescribe DOM structure or cross-renderer screenshots.

User-visible acceptance checks are:

- A scoped CLI publication displays a light/dark metrics-and-form surface outside the transcript.
- Incremental updates and deletion work without affecting another conversation.
- Switching conversations, reopening and reconnecting reconstruct the same accepted surfaces.
- Keyboard navigation, labels, focus indicators and validation messages work.
- Submitting returns the declared action with host-resolved context to the correct conversation exactly once during normal operation.
- Invalid publications leave the prior UI usable; stale actions preserve drafts and explain retry.
- DTCG import changes semantic colors; reset restores defaults; native output represents the same roles.
- Retired metrics and Experience v2 schemas are unavailable; executable React customization still works.

Use the existing Node test runner, Playwright and Vite fixture approach. Add proposed `tests/a2ui-browser.test.mjs`, a Vite fixture and root script:

`test:a2ui:browser` → `node --test tests/a2ui-browser.test.mjs`

Run Chromium screenshots on the existing `ubuntu-24.04-arm` CI environment, with fixed viewport, fonts, color mode and disabled animations. Include light/dark, form focus/error, pending-surface and recovery states. Use locked PNG comparison dependencies and explicit tolerances; approve baselines only from that Linux environment. Keep accessibility assertions independent of screenshots. These screenshots qualify React presentation, not Flutter pixel parity.

The packet grounds these existing verification commands:

```bash
npm run setup:browser
npm run protocol:check
npm run build
npm run check
npm run lint
npm test
npm run verify
```

The proposed targeted browser command is:

```bash
npm run test:a2ui:browser
```

Wire that browser command into `.github/workflows/verify.yml` after browser setup. Inspect the existing `verify` script and test discovery before wiring checks, so checks already covered by the aggregate are not unnecessarily repeated. Their precise expansion is not in the packet.

This approach fits because it uses the existing scoped CLI and live-display location, preserves the React application model, and gives a later renderer a schema/token/fixture contract independent of React. Its main tradeoff is implementing and testing a bounded host-side reducer alongside the official renderer processor; differential golden tests are necessary to keep their supported semantics aligned.

I rejected retaining Experience v2 and metrics alongside A2UI. That would leave multiple declarative contracts and make semantic parity harder without providing required compatibility.

The uncertain fact most likely to change the renderer recommendation is whether the verified 0.17.0 SDK correctly supports the proposed custom catalog, bindings and incremental lifecycle in practice. If qualification fails, I would replace that SDK integration with a small React renderer for the same host-owned contract. The A2UI-only decision, tokens and transport design would remain.
