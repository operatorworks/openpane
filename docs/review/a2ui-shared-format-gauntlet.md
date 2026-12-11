# A2UI shared format implementation and gauntlet status

The implementation stopped at the WP2 SDK qualification gate. Plan commit
`17cbb5c` is the approved scope on `feat/a2ui-shared-format`.

## Delivered work

The checkout had no effective Git author or committer configuration. The
implementation commits reused the Codex identity from the approved plan commit
through per-command environment variables. Git configuration stayed intact.

- **WP1** (`9937887`) replaced the desktop palette exchange with the opaque 8-bit sRGB DTCG
  profile. Generated TypeScript and CSS preserve all 24 builtin values. The
  origin-local version 2 store keeps preferences and exports legacy palette rows
  as raw recovery data. Desktop requires explicit activation of a saved palette.
  React Native consumes the shared builtin maps. The browser consumer fixture
  update is in `ad6a0a7`.
- **WP2, offline portion** (`9a1ae7d`) added the portable catalog, source-pinned schema
  bundle, packaged test image, renderer and ingress fixtures, and a React-free
  standalone validator and surface state reducer. The host and client do not
  use these contracts yet. The SDK pins and draft renderer remained in the
  qualification workspace because the SDK gate failed.
- **WP3–WP5** did not start. Host publication, transport, action admission,
  desktop rendering and screenshots remain pending. The policy and authoring
  cutover, metrics retirement and MCP Apps unavailable hook remain pending.

## SDK stop gate

The exact registry artifacts `@a2ui/react@0.17.0` and
`@a2ui/web_core@0.17.0` both resolved Zod 3.25.76 and one React 19.3.1
installation. The public ESM imports worked. A Chromium smoke probe using a
custom-only catalog in a page without eval permission rendered the initial
surface, updated its data model and emitted one submit event with the edited
field value.

| Finding | Reproduction and actual result | Disposition |
| --- | --- | --- |
| The pinned SDK resolves an accepted RFC 6901 path to the wrong key | Use a Text binding to `/empty//label` with model `{"empty":{"":{"label":"RFC pointer"},"label":"Different key"}}`. The shared validator accepts the batch and resolves `RFC pointer`. The SDK `DataModel.get('/empty//label')` and the Chromium renderer both return `Different key`. The SDK removes the empty path segment. | Verified gate failure. Preserve the approved path semantics and require an SDK pin or approved renderer qualification that preserves them. |
| The pinned web core declarations fail desktop type checking | With the exact SDK packages installed, `npm run check --workspace=@openpane/desktop` fails with TS2415 in `src/errors.d.ts` and TS2835 twice in `src/v0_8/types/types.d.ts`. A clean consumer with `tsc --noEmit --strict --exactOptionalPropertyTypes --module NodeNext --target ES2023 type-exports.ts` independently reproduces all three errors from the public imports. | Verified gate failure. Qualify compatible declarations under the existing desktop settings alongside the binding fix. |

Qualification artifacts are in `/tmp/openpane-a2ui-sdk-gate.oXc8eo`, including
the isolated package manifest, `type-exports.mjs`, `type-exports.ts` and
`sdk-qualification.log`.

## Verification and review

| Command | Result |
| --- | --- |
| `node scripts/check-toolchain.mjs` | Passed with Node 24.22.3 and npm 11.19.1. |
| `npm run tokens:generate && npm run tokens:check && npm run build` | Passed. |
| `npm run setup:browser` | Passed with Playwright 1.65.1 Chromium. |
| `node --test tests/theme/*.test.mjs tests/application/palette-exchange.browser.test.mjs tests/application/personalization.browser.test.mjs` | 107 passed after browser installation and a completed build. |
| `npm run check --workspace=@openpane/ios` | Passed. |
| `npm run build && node --test tests/protocol/a2ui.test.mjs && npm run protocol:check` | Passed. All 30 offline A2UI cases passed. |
| `npm run verify` | The initial run passed build, type checking and lint. Its test phase reported 5,014 passes, 55 failures and 20 skips. See the rerun notes below. |
| Fresh `npm run build && npm run check && npm run lint && npm run protocol:check` with the paired toolchain | Passed at `ad6a0a7`. |
| `node --test --test-concurrency=4` on the 11 files with initial failures | All 171 cases passed on the rebuilt branch, including every case reported as failed in the initial run. |
| Token drift probe in a scratch directory | An altered generated stylesheet failed the byte comparison. Regenerating it restored a passing comparison. |
| `git diff --check` and `git diff --cached --check` | Passed. |

Three browser cases in the initial run still used the legacy palette shape.
Those fixtures were converted and their two test files passed all 25 cases.
One agent-routing timeout passed on isolated retry. The other 51 failures
came from customization npm preparation and MCP source revision checks.
Customization preparation resolves npm next to `process.execPath`, where the
machine's default npm was 11.21.1 even though the shell used 11.19.1. A private
toolchain now pairs Node 24.22.3 and npm 11.19.1. The revision checks failed
because a checkpoint changed HEAD during the run. The subsequent build and
reruns kept HEAD fixed.

No screenshot baselines were generated. The machine is x86_64 and had no
running Docker daemon. The planned fallback is the feature-branch Linux arm64
CI bootstrap once the SDK qualifies and the screenshot harness exists.

The required pre-gauntlet chain could not complete because it depends on the
gated renderer and its screenshot command. The correctness and maintainability
passes did not start. There are no planner or seat reports, review findings,
seat replacements or gauntlet checkpoints. The findings above are
implementation qualification results.

## Decisions and deferred work

The approved scope assumes no active users or backward compatibility requirement
and adds no feature flags. The owner accepted retiring the metrics card in
WP3. Flutter and iOS A2UI rendering are deferred. Native shared colors shipped
in WP1. The shared Beans documentation is assigned separately.

| Follow-up title | Proposed acceptance |
| --- | --- |
| **WP-F1 — Remove retired experience internals** | After admission cutover, remove unreachable experience manifest, placement and style internals and their tests. Preserve executable customization, native window controls and recovery. |
| **WP-F2 — Restore Datadog metrics through A2UI** | Reuse the existing Datadog query and permission path. Present results through the portable catalog and use ordinary text for unsupported data. Remove remaining legacy metrics display internals. |
| **WP-F3 — Qualify MCP Apps isolation and negotiation** | Admit server-owned resources from configured MCP tools after explicit activation. Verify opaque-origin isolation, deny-by-default CSP, exact source binding, scoped bounded messages and teardown in browser and packaged webview. |
| **Flutter foundation — Consume the OpenPane A2UI catalog and colors** | Pin an OpenPane revision for catalog, schemas, fixtures, assets and DTCG roles. Requalify a pinned Flutter A2UI 1.0 SDK and verify native tree order, roles, lifecycle, actions and resolved color bytes. |

A later iOS renderer also needs a qualified native implementation, a connected
client, catalog conformance and native action admission.
