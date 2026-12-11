# Agent instructions

## Deployment model

OpenPane, Crew and Switchboard run for one user on a private NetBird or Tailscale network. The overlay network is the trust boundary.

- Do not add device pairing, invite links, device credentials, device lists or device revocation. Clients reach the host directly over the overlay network.
- Do not add attestation, attestation renewal or validity deadlines for the host, Crew or their runtimes.
- Do not treat pairing or attestation as acceptance criteria. If a bean, plan or review asks for them, flag it to the owner instead of implementing it.

Pairing was removed once and came back. Keep it out.

Credentials that OpenPane uses to call other services, such as the Crew owner token, stay protected. This rule covers how clients reach OpenPane, not how OpenPane reaches its providers.

## UI format decisions

- Agent-authored UI uses A2UI 1.0 with openpane's custom catalog. A2UI is the only allowed declarative UI format. There is still no openpane-specific config or layout DSL.
- Customization of the app itself (extensions, shell) stays React/TypeScript. Agents describe UI in A2UI, which any renderer can draw.

## Live conversation surfaces

Use the per-turn `openpane-ui` CLI prefix and exact ConversationScope for surface publications. Read `ui context` and `display schema` before authoring. Follow [the A2UI authoring guide](docs/customization/agent-experiences.md) and keep provider credentials out of surfaces and receipts.
