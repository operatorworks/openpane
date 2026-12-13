# Agent instructions

## Deployment model

OpenPane, Crew and Switchboard run for one user on a private NetBird or Tailscale network. The overlay network is the trust boundary.

- Do not add device pairing, invite links, device credentials, device lists or device revocation. Clients reach the host directly over the overlay network.
- Do not add attestation, attestation renewal or validity deadlines for the host, Crew or their runtimes.
- Do not treat pairing or attestation as acceptance criteria. If a bean, plan or review asks for them, flag it to the owner instead of implementing it.

Pairing was removed once and came back. Keep it out.

Credentials that OpenPane uses to call other services, such as the Crew owner token, stay protected. This rule covers how clients reach OpenPane, not how OpenPane reaches its providers.

## UI format decisions

- The shell and extensions are trusted executable React/TypeScript.
- Experiences are bounded whole-app visual/layout data: theme, scoped stylesheet,
  local assets and Home/transcript/window policy. Keep apply/refresh/prune,
  builtin restore and status/wait working alongside conversation surfaces.
- Agent-authored conversation surfaces use only A2UI 1.0 with OpenPane's custom
  catalog. A surface cannot change app appearance, window policy or shell code.

## Live experience and surface authoring

Use the per-turn `openpane-ui` CLI prefix and exact ConversationScope. Read
`ui context`, `experience schema` and `display schema` before authoring. Follow
[the authoring guide](docs/customization/agent-experiences.md). Keep provider
credentials out of bundles, surfaces and receipts.
