# A2UI shared format

Status: Ready

No implementation has occurred. The plan selects offline catalog validation, durable display snapshots and host-authorized action continuation.

## Application context

```json
{
  "application_context": {
    "has_active_users": false,
    "backward_compatibility_required": false,
    "feature_flags": "not-applicable",
    "confirmation_digest": "88f169ad3840f371aa0dac4717981d5ef94f123e934f3ab0d95c0048065509b4",
    "confirmed_at": "2026-12-11T00:00:00-05:00"
  }
}
```

Matt Spurlin confirmed this context. The policy is no feature flags.

## Scope and success

This feature changes desktop agent display, contracts, host display transport, shared themes, legacy authoring and Linux verification. It introduces one scoped agent surface format backed by the official A2UI 1.0 React renderer and a small portable catalog. It preserves React/TypeScript customization of the app itself. No IaC, infrastructure, Go, other repository changes, device pairing, invite links, device credentials, attestation, native A2UI renderer or package publication. Flutter is the next chunk. Renderers should be recognizably similar with platform-native affordances.

Default DTCG light/dark colors generate TS maps and CSS variables while imports retain origin-local validation, content identity, selection and recovery. The initial 12 role values on both modes stay identical. A valid scoped CLI stream flows through host validation and durable AG-UI activity snapshots, then existing display paging and relay, client validation and official React rendering inside the conversation. A click follows the scoped reverse path and a host-authorized continuation. Reconnect, restart, revision conflict, invalid messages, stale actions and legacy content behavior all have explicit tests. The test suite covers every component in light and dark on Linux.

Read [selection and coverage](research/decision.md) and [source evidence](research/brief.md). Verify that the pinned official SDK maps the catalog through its public API and that vendored AG-UI accepts the exact envelope before integrating. If an integration gate fails, stop the affected work and record missing evidence. The [approved Web Core fork](research/decision.md) cleared the SDK gate after the registry artifact failed. A shared catalog or Flutter implementation in another repo is unnecessary for local completion. Rollback is a branch revert plus recovery of archived old UI state from the profile snapshot if explicitly needed. Keep old and new display namespaces distinct so rollback cannot activate new payloads in the old renderer.

## Integration gates and open questions

- Confirm generated offline validation and installed React 19, Zod 3 and custom catalog smoke together before host integration. Test non-React fixture use independently of desktop.
- Confirm exact native/browser action request and durable receipt behavior before UI action wiring. The committed AG-UI snapshot schema and encoder passed disposable checks. Verify the full app page/relay round-trip.
- Generate reviewed PNGs in the pinned Linux arm64 environment and compare them before the gauntlet. Use the feature-branch bootstrap job if needed.
- There are no blocking product questions for Matt. Hub mirror timing, later restoration of the retired Datadog display workflow, and future Flutter and MCP Apps qualification are non-blocking. WP2 chooses a small packaged image inventory. No upstream capability delivery is required for this chunk.

## Review coverage

Opus, Sol and Grok completed proposals, constructive refinement and a focused follow-up through the three subscription CLIs. No seat used a replacement. The final reviewed packet SHA-256 is `41473cc9034ea0e3b3df6412f36ee6755f99182409732ebf3da78723a791211a`. The final plan incorporates the receipt lookup and screenshot bootstrap sequencing corrections recorded in [dispositions](research/refinement/dispositions.md). The packet’s provisional status predates final verification.

## Manual owner step

Matt mirrors the two approved decisions into the canonical Beans hub record as a separate owner action. In `projects/agentui/docs/agentui-decisions.md`, replace the existing all-customization bullet under Final user decisions with the first bullet below and add the second.

- Customization of the app itself (extensions, shell) stays React/TypeScript. Agents describe UI in A2UI, which any renderer can draw.
- Agent-authored UI uses A2UI 1.0 with openpane's custom catalog. A2UI is the only allowed declarative UI format. There is still no openpane-specific config or layout DSL.

Replace the existing prohibition sentence under Superseded approaches with the following sentence pair.

> Do not revive React Native desktop, a config-first/hybrid layout DSL for app or shell customization, independent per-device customization versions, forced reloads that interrupt work, or importing arbitrary pre-existing harness histories without a new request. Agent-authored declarative conversation UI uses A2UI 1.0 with openpane's custom catalog.

The [execution handoff](06-execution-handoff.md#manual-hub-step-for-matt) identifies sibling text to align. The shared hub is read-only to planning and implementation. The manual mirror is non-blocking.

## Work files

- [01 Tokens](01-tokens.md) defines DTCG, generation, import and recovery.
- [02 Catalog](02-catalog.md) defines the portable schema, actions and semantic fixtures.
- [03 Host and transport](03-host-and-transport.md) defines ingress, AG-UI delivery, replay and action admission.
- [04 Desktop verification](04-desktop-verification.md) defines official renderer integration and screenshots.
- [05 Policy and cutover](05-policy-and-cutover.md) records local decisions, retires legacy authoring and defines the MCP Apps hook.
- [06 Execution handoff](06-execution-handoff.md) defines gates, follow-ups and the owner-only hub step.
