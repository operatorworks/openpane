# WP5 — Authoring policy, cutover and MCP Apps hook

Record both decisions verbatim in a short AGENTS.md section and in new `docs/architecture/ui-format-decisions.md`.

> Agent-authored UI uses A2UI 1.0 with openpane's custom catalog. A2UI is the only allowed declarative UI format. There is still no openpane-specific config or layout DSL.

> Customization of the app itself (extensions, shell) stays React/TypeScript. Agents describe UI in A2UI, which any renderer can draw.

| Existing contract | Cutover |
| --- | --- |
| `ui display schema`, publish/list/status/remove | Schema advertises A2UI 1.0, catalog, scope and limits. CLI publishes A2UI batches and exposes scoped status/removal. Existing paging is delivery metadata |
| `MetricsCardV1`, metrics CUSTOM, Datadog card | Remove old public schema, generic publication and React card rendering. See WP3 for Datadog transition. No old reader |
| `experience schema`, manifest v2, presentation/style CSS and placement | This contains an actual bespoke declarative shell layout and styling language. Close agent authoring at both CLI and host handlers, stop loading old active declarative experiences and select builtin fallback. Keep normal app preferences and built-in window placement. Keep the source-defined fallback via the existing HomeSurface and homeLayout code path. `experience schema` returns a retirement diagnostic pointing to A2UI and executable customization without returning an authorable schema. Follow-up WP-F1 deletes unreachable validators, runtime branches, persistence and fixtures after inventory |
| Full-trust executable UI bundles, SDK and extensions | Keep existing React/TypeScript runtime entry and build/recovery mechanism. Declarative package metadata and preferences describe identity/activation, so they remain outside agent-authored surface semantics. Agents can still edit executable app customization through its existing explicit full-trust process |
| Frontend tools | Keep extension-controlled tool lifecycle and result/approval paths. A2UI actions are scoped conversation interactions and cannot invoke those capabilities directly |

Update AGENTS.md live-authoring instructions and the turn prompt to use context and display schema for A2UI surfaces. Update `docs/customization/agent-experiences.md`, `docs/extensions/customization-guide.md`, `docs/design/theme.md` and `docs/development/frontend-tools.md` as applicable. Follow `apps/host/src/ui-protocol.ts`, `ui-cli.ts`, `experience-bundle.ts`, `experience-css.ts` and desktop `ExperienceScope.tsx`, `experience-state.ts` to inventory live admission and activation. Preserve builtin recovery and executable customization. Replace tests for former supported agent layout with refusal/recovery tests. Keep enough archived bytes for owner recovery without activating legacy markup. Do not introduce a compatibility flag.

## MCP Apps escape hatch

Define policy and a host-owned unavailable card/hook at the conversation surface dispatch boundary, keyed only by a verified tool/resource reference supplied by future host integration. Test that it shows “MCP App unavailable” and ordinary tool output, creates no iframe/network traffic, and cannot be requested through the A2UI catalog or agent display CLI. Leave negotiation, resource fetch, and executable rendering to WP-F3. This keeps executable content isolation out of the first implementation session.

WP-F3 admits only a server-owned `ui://` resource attached to a tool result from the configured originating MCP server. Use explicit user activation and visible app/server label, a separate opaque-origin sandboxed iframe with scripts only, no same-origin, popups, navigation, forms or downloads, and deny-by-default CSP including no network by default. Bind a JSON-RPC channel to the exact iframe source and an instance-scoped handshake. Permit initialization, bounded resize and scoped typed messages only initially, reject unknown methods and rate-limit, and destroy the channel on unmount. Any tool bridge requires independent host approvals and scope authorization. Never send host cookies, provider credentials, frontend tool bindings or Tauri capabilities. Qualify browser and packaged webview isolation before enabling.

Verify `npm run verify` and `npm run protocol:check`. Test former experience CLI and raw socket refusal, old active state fallback, valid executable extension still loading, A2UI-only authorable schema, no metrics rendering of old content, and missing MCP App boundary rendering.
