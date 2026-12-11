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
