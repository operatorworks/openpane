The plan can ship on the current display CLI, paging, and one host transaction. Five gaps would make an implementer stall or emit a surface users cannot update or submit.

## Coverage

| Requirement | Plan | Acceptance |
| --- | --- | --- |
| DTCG replaces palette v1; 12 roles; light/dark; validation; origin-local persistence/recovery; generate TS/CSS; native theme; Flutter documented only | WP1 | `tokens:generate`, `tokens:check`, theme/palette tests, iOS `check`, builtin bytes, corrupt-store recovery |
| Portable catalog, schema, fixtures, versioned id, no React import; small component set; bindings; host-only actions; a11y; token styling; unknown input degrades | WP2 | `tests/protocol/a2ui.test.mjs`, `protocol:check`; negative fixtures keep last-good |
| Official React 0.17.0 over vendored AG-UI; host → activity snapshot → desktop; streaming, replay, actions; ui-primitives mapping; vendor bump only if the encoder gate fails | WP3–WP4 | CLI→SQLite→page identity; schema round-trip; browser harness. **Update encoding and submit ownership are not acceptably specified** |
| MCP Apps: policy + minimal hook, or a justified follow-up | WP5, WP-F3 | Unavailable boundary, no iframe, not reachable from A2UI or the display CLI |
| Linux screenshot tests, pinned browser/fonts, light/dark, reduced motion, baseline update and CI | WP4 | `a2ui:screenshots` in the pinned arm64 image. **Initial baseline commit path is missing** |
| Decisions a/b verbatim in AGENTS.md and openpane docs; reconcile experience, display, cards, executable bundles; hub edit is manual | WP5, overview, handoff | `verify` / `protocol:check`; experience refusal; executable bundle still loads |
| No flags, no IaC, no pairing/attestation, no other repos, no package publish, RN A2UI deferred, shared colors in scope | Overview, WP1, handoff | Handoff gate list |
| Context confirmed; digest recorded; not Blocked on context | Overview JSON | **Status is still Blocked** |
| Open questions classified blocking vs non-blocking | — | **No question list** |
| One session, ordered packages, real npm scripts, gauntlet seats, no PR/merge | Handoff | Command list. **`desktop:build` is not in the evidenced scripts** |

## Findings

**1. Blocking — overview Status and handoff**

The overview says `Status: Blocked` and that panel refinement is in progress. The handoff tells the implementer to read blocking gates, then implement WP1–WP5. Application context is confirmed, and the hub mirror is marked non-blocking. No blocking question is named.

Failure mode: the session stops before WP1, or treats “Blocked” as permission to redesign.

Correction: set `Status: Ready` and delete the refinement sentence. Add an explicit non-blocking question list: no vendor bump unless the packed `@ag-ui/core` encoder rejects the fixture; MCP renderer, experience-code deletion, and Datadog restoration stay in WP-F3/F1/F2; Rust does not parse the display payload unless a desktop struct is found, in which case WP3 always runs the Cargo test.

**2. Blocking — WP3 canonical event vs WP4 client lifecycle**

WP3 turns every accepted batch into a `createSurface` snapshot or a `deleteSurface` tombstone inside `ACTIVITY_SNAPSHOT` (`replace: true`, `content.a2ui_operations`). The probe only showed one inline `createSurface` plus a later `updateDataModel`. Upstream `updateComponents` upserts ids; it does not drop omitted ids. WP4 then hopes the SDK can replace a snapshot, and separately tries to keep pending field edits.

Failure mode: revision 2 is a second `createSurface` for a live id; the processor ignores it or remounts. Omitted ids survive an upsert, so deleted components stay. A full root model write clears typed input on every publish.

Correction: keep one transactional materialized snapshot per surface revision (this is the atomic publish). Also store the normalized op list that produced it. A fresh mount applies one `createSurface` from that snapshot and does not dispatch actions. A live surface applies that revision’s ops only: `updateComponents` upserts, explicit removals for ids no longer present, and `updateDataModel` only for paths the batch changed. `deleteSurface` is the tombstone. Do not send `createSurface` again for a live id.

**3. Blocking — WP2/WP3 action authority**

Select context is host-derived, but the TextField value exists only in the client processor until submit. WP3 also says not to treat client context as authority, and to accept the declared field value. The Button `action.event` shape and the select item id property are not specified. WP4 preserves pending edits with no matching submit payload.

Failure mode: submit sends the agent’s last model and drops keystrokes, or the client supplies an arbitrary context the host forwards. Select fixtures will not match between catalog, host, and renderer.

Correction: the display-action body is `surfaceId`, `sourceComponentId`, `actionName`, and `expectedRevision` only, plus `value` when the name is `submit`. The host checks scope, revision, enabled/visible control, and rate limit. For `submit`, `value` must be a single string within the 2 KiB text cap for that control’s declared `/form` path. For `select`, the host reads a literal `itemId` on that Button from the committed catalog instance and checks that it is a `ListItem` id in that surface; the client does not send it. Catalog action JSON is `{ "event": { "name": "submit" } }` or `{ "event": { "name": "select", "itemId": "<list-item-id>" } }`. Reject `userMessage`, timestamps, and any other context. The host then submits one host-prefixed message through the existing admission path.

**4. Blocking — WP2 validator owner and WP3/WP4 order**

WP3 requires an installed-package React smoke test, but `@a2ui/react` is added in WP4. Ajv 8.20.0 is “in the owning workspace” only if Ajv is used. Host and desktop can each grow a validator.

Failure mode: A2UI packages land on the host, or the host checks a looser schema than `packages/contracts`.

Correction: `packages/contracts` owns Ajv 8.20.0 and the compiled Draft 2020-12 validator; host and desktop import that export only. WP3 depends on WP2 and the vendored activity schema. React install, `Catalog` / `MessageProcessor` / `A2uiSurface` smoke, and both-validator fixture runs, including negative fixtures, belong to WP4 before pixel tests.

**5. Blocking — WP4 screenshots and handoff verify**

Baselines are produced by a `workflow_dispatch` job that never commits. Comparison is fail-closed, and the handoff requires `npm run a2ui:screenshots` before the gauntlet. The plan also folds that comparison into `.github/workflows/verify.yml`, whose evidenced jobs use `ubuntu-24.04-arm` and `npm run setup:browser`, not the pinned Playwright Noble image. `npm run desktop:build` is not among the evidenced root scripts (`build`, `check`, `lint`, `test`, `verify`, `protocol:check`, `setup:browser`).

Failure mode: the first green run is impossible, or baselines are captured on the runner and fail in the container. The desktop bundle gate is a missing script.

Correction: add a comparison job that uses the pinned arm64 image only. Allow `a2ui:screenshots:update` inside that same image for the initial baseline commit and for later fixture additions. The update job still must not push. Cite `npm run build` for the desktop bundle unless the implementer finds a real script and names it in WP4.

**6. Improvement — overview rollback vs WP3 store**

The overview says distinct namespaces so a revert cannot paint new payloads with the old renderer. WP3 rewrites the same display store and leaves old metrics rows on disk with no reader.

Failure mode: an extra protocol “for rollback,” or an in-place table rewrite the old binary misreads.

Correction: one new generation key in the existing store; old rows stay unread and unrendered; no adapter. Overview rollback text should match that.

**7. Improvement — WP3 ids, assets, errors, experience fallback**

A surface id is reserved after delete, while the live cap is 16, with no reuse rule. Image ids are a desktop map in WP4 and a portable asset set in WP2. Rejection categories are unnamed, and redaction does not say whether form values may be logged. Home layout in `docs/customization/agent-experiences.md` is declarative; WP5 says “builtin fallback” without a symbol.

Failure mode: tombstones exhaust the cap or ids are recreated; Flutter and desktop disagree on images; agents see unstable errors; closing the experience loader blanks Home.

Correction: tombstones do not consume the live cap and cannot be recreated. One inventory under `packages/contracts/a2ui/` is what both host and desktop accept. WP2 publishes a fixed error-code set that the CLI returns, with logs limited to category counts. WP5 names the existing builtin layout path to keep, and moves that default into code only if the inventory shows Home is an experience document.

No second architecture is required. The display CLI, paging, contracts package, and host transaction still satisfy the chunk if the snapshot ops, submit body, validator owner, and baseline job are fixed as above.
