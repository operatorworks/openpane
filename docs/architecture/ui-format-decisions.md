# UI format decisions

> Agent-authored UI uses A2UI 1.0 with openpane's custom catalog. A2UI is the only allowed declarative UI format. There is still no openpane-specific config or layout DSL.

> Customization of the app itself (extensions, shell) stays React/TypeScript. Agents describe UI in A2UI, which any renderer can draw.

The [portable catalog](../../packages/contracts/a2ui/README.md) defines component
properties, ordering, bindings, actions and packaged assets. Host ingress
validates each scoped update before committing an AG-UI activity snapshot.
Desktop checks the snapshot before rendering. The application projects shared
DTCG color roles into its native theme adapters and the desktop surface renderer.
[Authoring guide](../customization/agent-experiences.md).

OpenPane preserves archived experience bytes for recovery and selects builtin
appearance when opening a profile with a retired declarative selection.
Executable extension activation and native window preferences use their
existing mechanisms. The [follow-up scope](../../.agents/plans/a2ui-shared-format/06-execution-handoff.md#follow-ups) covers removal of retired internals in WP-F1 and restoring Datadog metrics through A2UI in WP-F2.

## MCP Apps

A configured server's verified tool and resource reference is the only source
for a future MCP App boundary. OpenPane displays “MCP App unavailable” alongside
ordinary tool output. Fetching the resource, running its code and negotiating an
app channel are deferred to [WP-F3](../../.agents/plans/a2ui-shared-format/06-execution-handoff.md#follow-ups).

The future app requires explicit user activation and visible app and server
identity. It uses an opaque-origin iframe with scripts enabled, deny-by-default
CSP and an instance-scoped handshake with exact source identity. The host allows
only bounded initialization, resize and approved message types. Teardown revokes
the channel. Provider credentials and app capabilities stay with the host.
Browser and packaged webview isolation require independent qualification.
