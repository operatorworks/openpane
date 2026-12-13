# UI format decisions

OpenPane has three explicit UI domains:

- **Shell bundle:** trusted executable React/TypeScript supplying application
  components and backend integration. Extensions use the same trusted code path.
- **Experience:** bounded whole-app visual/layout data: theme, scoped stylesheet,
  local assets and Home/transcript/window policy. Agents apply these live with
  `experience apply`, refresh selected bytes, restore builtin appearance, inspect
  status/wait and safely prune unused bundles.
- **A2UI surface:** conversation-scoped data rendered inside the shell. A2UI 1.0
  with the OpenPane custom catalog is the only conversation surface format.
  Surfaces cannot change app appearance or window policy, or publish shell code.

The [portable catalog](../../packages/contracts/a2ui/README.md) defines component
properties, ordering, bindings, actions and packaged assets. Host ingress
validates each exact-scope update before committing an AG-UI activity snapshot.
Desktop validates it before rendering. Surface revision, actions and terminal
state remain independent of profile-wide appearance selection. Restyling
preserves existing surfaces and action reservations without replaying effects.

Experience validation permits bounded tokens, semantic CSS and local assets;
it supplies no arbitrary executable layout language. Recovery stays outside
authored styles. The application projects shared DTCG color roles into its
native theme adapters and surface renderer. Read `ui context`, `experience
schema` and `display schema` using the per-turn prefix before either authoring
path. See the [authoring guide](../customization/agent-experiences.md).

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
