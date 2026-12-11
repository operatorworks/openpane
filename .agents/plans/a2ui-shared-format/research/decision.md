# Selection record

Predeclared criteria, equally weighted from 1 to 5 after hard constraints pass.

1. Single durable owner and deterministic replay through actual OpenPane call paths.
2. Smallest coherent migration that leaves one agent declarative UI format.
3. Strict trust boundaries, at both validators and action admission.
4. Portability of catalog, tokens and semantic conformance across renderers.
5. Executability in one session with public pinned APIs and realistic tests.

Hard constraints include A2UI 1.0 and official React packages, no flags or compatibility adapters as a default, executable React/TS customization, no pairing/attestation, no external implementation, Linux checks and exact owner-only hub handoff.

## Proposal assessment

All three subscription CLI seats completed the same packet at SHA-256 `88c1fc5a2cd38fb528fa1a6207716171221416b4b519c3fa0a4a26048bea0d90`. See [pass 1](proposals/pass-1/manifest.json). No usage-limit replacements. The original commit and user confirmations still apply. Disposable checks narrowed SDK and fork API uncertainties without changing proposal constraints.

| Seat | Ownership | Migration | Trust | Portability | Executability | Total |
| --- | ---: | ---: | ---: | ---: | ---: | ---: |
| Sol | 5 | 4 | 5 | 5 | 4 | 23 |
| Opus | 4 | 4 | 3 | 5 | 3 | 19 |
| Grok | 4 | 3 | 3 | 3 | 2 | 15 |

Scores compare usable design ideas under fixed constraints. All proposals need editorial repair for exact approved decisions and owner-only hub replacements. Grok's raw non-AG-UI log and omitted generation violate hard requirements, so that architecture is ineligible. Opus and Sol both meet the core architecture with the verified activity branch, official package gate and required docs repair. Their suggested fallback to a hand-built React renderer is outside scope and excluded.

- Sol is the base. The existing contracts package already owns publication types and strict parsing. Sol proposed shared offline validation, atomic apply, narrow renderer candidates with server-resolved actions and the existing scoped CLI names. That combination avoids another public contract workspace and retains the current recovery entry points. Its operation-plus-snapshot proposal is narrowed to immutable canonical batches projected as self-contained activity snapshots over the existing display pages, without a new parallel route family. Provider-native ingress is deferred because the CLI already supports the complete agent workflow. Experience internals are deferred after hard cutover of authoring and activation.
- Opus proposed a separate data-first workspace and latest-state snapshots, plus a custom-only catalog and JSON Schema versus renderer-schema fixture checks. Keep the snapshot projection and parity checks. The proposed wholesale removal, new workspace, and separate write-path adaptation cost more than the evidence justifies. Use the host to derive context and user-facing message text.
- Grok proposed append-only raw operation replay over the existing display pages, without an AG-UI event. Adopt its use of the scoped CLI and reuse of the display relay. Reject raw chronological replay as the only checkpoint mechanism and reject the hex-only DTCG subset, which omits the spec's required components. The plan verifies the activity type with the actual tarball.

The seats converged on host authority, scoped CLI, official React package and deleting competing public formats. They materially differed on where the portable contract lives, what the host persists and replays, and whether A2UI rides in an AG-UI event. Opus proposed materialized snapshots, Sol retained operation history and current state, and Grok made the raw log the sole source. No additional divergence request was required.

## Evidence-driven adjustments

[Upstream and disposable probes](upstream-and-probes.md) records the working custom React component, binding update, AG-UI fork validation, exact image digest and CLI read-only checks. Shared application confirmation is unchanged. The published A2UI component application and font baseline checks are implementation gates.

## Implementation decision for the 0.17.0 SDK gate

Matt approved a local immutable Web Core fork after the registry package
failed the empty-segment pointer and strict TypeScript checks. This supersedes
the registry-only Web Core pin in WP4. Patch the TypeScript source at the
upstream 0.17.0 tag and install a checksummed archive with its provenance in
`vendor/a2ui/`. Use the exact registry React renderer once it passes both
regressions with the fork. Keep the desktop-only shared Zod 3 installation
scoped through the lockfile and preserve existing Zod 4 consumers.
