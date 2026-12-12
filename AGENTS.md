# Agent instructions

## Deployment model

OpenPane, Crew and Switchboard run for one user on a private NetBird or Tailscale network. The overlay network is the trust boundary.

- Do not add device pairing, invite links, device credentials, device lists or device revocation. Clients reach the host directly over the overlay network.
- Do not add attestation, attestation renewal or validity deadlines for the host, Crew or their runtimes.
- Do not treat pairing or attestation as acceptance criteria. If a bean, plan or review asks for them, flag it to the owner instead of implementing it.

Pairing was removed once and came back. Keep it out.

Credentials that OpenPane uses to call other services, such as the Crew owner token, stay protected. This rule covers how clients reach OpenPane, not how OpenPane reaches its providers.

## Live experience authoring

Use the per-turn `openpane-ui` CLI prefix and exact ConversationScope for live UI edits or card publication. Read `ui context`, `experience schema` and `display schema` before authoring. Follow [the agent experience guide](docs/customization/agent-experiences.md); keep provider credentials out of bundles and receipts.

## Run before pushing (local-first CI)

CI minutes are a budget. Run the gate locally and push only when it passes. Do heavy runs on the Spark (`ssh spark`), not the shared box.

- Full gate, same command CI runs: `npm ci && npm run verify` (build, workspace checks, lint, tests). Run `npm run setup:browser` once if the theme tests need Chromium.
- Faster loop while editing: `npm run lint`, then `node --test <the test files you touched>`.
- CI runs on pull requests and on pushes to `main`; a new push to a PR cancels its in-flight run. Open a draft PR when you want CI on a branch.
