Privacy-scrubbed copy of the CLI packet. Exact private packet hash is recorded in provenance; personal paths/author details are omitted here.

Improve this selected implementation design while preserving the user's outcome and constraints. Trace it as a coding agent would. Identify concrete corrections to ownership, interfaces, sequencing, compatibility, error/recovery, observability or verification. Prefer a smaller coherent correction. Propose another architecture only if evidence shows this one cannot satisfy a hard constraint. Use the actual checkout and normal tools to verify claims. Return findings WITHOUT editing repository files or implementing changes. Do not read other seats' reports/research decisions or invoke agents or recursively invoke this panel. The skill workflow is already running; do not launch it again. Never run Grok CLI or opencode. Do not execute delivery commands; those belong to the lead only. Use repository-relative paths in your response.

Map every explicit requirement to a plan location and acceptance criterion. Return findings with priority (blocking/improvement), plan location, source evidence or evidence gap, implementing-agent failure mode and proposed correction. Omit style-only preferences. If no material findings, say No material findings after the coverage map.

Selected rationale (provider identities intentionally omitted): extract one async domain coordinator over typed transactional repositories; separate /sqlite reference entry, host-owned active-owner/restore admission; durable signed selection/feed/cohorts; supervised offline restore with external E+1 authority; client signed identity migration; no new local revision owner. Core never imports shell. Hardware/native-loader publication gates stay open. Early reference executable closure probe must prevent pretending the existing multi-entry Vite app already meets signed format.

Request (verbatim):
You are writing the implementation plan for work package O3b of the OpenPane library plan. Work in this checkout (a git worktree) on branch plan/openpane-o3b-shell-server, based on origin/main 9499c292 (O3a merged as #153).

Use the implementation-plan skill at the installed implementation-plan skill (read it and its references) and the installed trusted-agent guide. One substitution to the skill: never use the Grok CLI or opencode. Use agy as the substitute for the Grok seat wherever the skill asks for Grok. If a seat fails, retry it once; if it still fails, the plan stays Status: Blocked and you record the failure. Standing application context (already decided, do not ask): no active users (has_active_users=false), no backward compatibility required (backward_compatibility_required=false), no feature flags.

Read the source plan on branch origin/plan/openpane-library-crew (git show origin/plan/openpane-library-crew:<path>): .agents/plans/openpane-library-crew/09-execution-handoff.md (O3b row: "OpenPane: shell-server/storage ports and local self-consumer"; acceptance "SQLite reference uses one coordinator; transaction/replay/recovery/paint tests"; and the H5 gate), 03-shell-contract-and-trust.md (create packages/shell-server/, ShellStore transactions, context/select/status/refresh/restoreBuiltin/acknowledge/watch/prune, recoveryEpoch ordering, AuthorityEpochPort, paint/placement receipts, prune retention, fault cases), 02-packages-and-distribution.md, 04-crew-gateway-and-state.md (storage/transaction port), 07-macos-shell.md and 08-qualification-and-demo.md where relevant. Also read what O3a delivered on main: packages/shell/ (signed formats, loader, contracts), docs/architecture/library-contracts.md, docs/review/o3a-known-issues.md, and the existing host UI storage in apps/host/src (ui-store and display storage). O3b must extract semantics from the existing local UI store rather than add a second local revision coordinator.

Write the plan under .agents/plans/openpane-o3b-shell-server/ in the numbered implementation-plan format. The plan must be executable by a separate implementation session: name files, types, ports, work order, tests, and exact verification commands, including live integration testing on this Spark where useful. Mark hardware-only checks (macOS/iOS) honestly as open. Include the standing assumptions and the process-safety rule: never use pkill or killall.

Deliver:
- Commit the plan directory on this branch as the configured author (already configured). Do not push, do not open a PR, do not switch/rebase/reset branches. Do not change any file outside .agents/plans/openpane-o3b-shell-server/.
- No IP addresses, hostnames, usernames or home directory paths in committed files or commit messages. Keep scratch files in /tmp.
- Never use pkill or killall (or pkill -f); stop only processes you started, by recorded PID. No sudo or apt. Never print secrets.
- Write the private completion report: plan summary, seat results, commit SHA, final HEAD, and end the file with a line PLAN-DONE.

Checkout: <checkout>
Revision: 9499c292596a607a404285ad00885f8aeda74b3f

Selected plan files (read all):
- .agents/plans/openpane-o3b-shell-server/00-overview.md SHA-256 00e3d99e7c7d985c8f15cec7f98211a369e6fdf3e72979669a6c3356a12b32bb
- .agents/plans/openpane-o3b-shell-server/01-contracts-and-transactions.md SHA-256 6958f920e545a25504be976f7396e06a8d567a654fde44107dbfa86b7f89c4b4
- .agents/plans/openpane-o3b-shell-server/02-service-and-display.md SHA-256 cf4fc72758f2cf27ad9b6248a3073aa8bf889bda298b9cf8439d3253776081ab
- .agents/plans/openpane-o3b-shell-server/03-sqlite-and-recovery.md SHA-256 edaee20d77c8aa3cfa54a2b1a701e20a3f42db73bcc1a88804809a89c1600fdc
- .agents/plans/openpane-o3b-shell-server/04-local-consumer-and-packaging.md SHA-256 d5edff20d719165b0adbe708ba2ca69dc40f238e5cc065b94c7ad52b7807f8f8
- .agents/plans/openpane-o3b-shell-server/05-verification.md SHA-256 f1206c178fe664e7b196b164ea6c94b3a8b4f91edf408e3843b6c2a1200d7326
- .agents/plans/openpane-o3b-shell-server/06-execution-handoff.md SHA-256 9d42f42c7c3c339d9b6685a1122507e9a5851a44d0c533e274f388551d9e0555

Source orientation (do not read proposals or other reviews):
# O3b research brief

Revision: 9499c292596a607a404285ad00885f8aeda74b3f (origin/main, O3a #153).
Branch: plan/openpane-o3b-shell-server. Initial index/worktree: clean (empty tracked/untracked inventory; SHA-256 of empty inventory e3b0c44298fc1c149afbf4c8996fb92427ae41e4649b934ca495991b7852b855). Planning additions only in this directory.

Request: produce executable numbered implementation plan for O3b shell-server/storage ports and local self-consumer. SQLite reference uses one coordinator; prove transaction, replay, recovery and paint semantics. No implementation now. All proposed files/types must be labeled. No external publication or provisioning.

Standing context supplied by owner: has_active_users=false; backward_compatibility_required=false; no feature flags. No pairing/device credentials/attestation/deadlines. Private overlay is trust boundary; provider/owner credentials remain protected. Shell/extensions are executable trusted React/TS; experiences bounded data; agent conversation surfaces A2UI 1.0 only. Never use broad process-name termination commands; stop only processes started by this session using recorded PID. No privileged package installation. No secrets. Committed evidence must contain no private machine identities or absolute personal filesystem paths. Scratch belongs in temporary storage.

Read source plan through git show origin/plan/openpane-library-crew:.agents/plans/openpane-library-crew/<file>: 09-execution-handoff.md O3b and H5, 03-shell-contract-and-trust.md, 02-packages-and-distribution.md, 04-crew-gateway-and-state.md, 07-macos-shell.md, 08-qualification-and-demo.md. This plan narrows to O3b, not Crew implementation/O4 publication.

Verified source map:
- packages/shell/src/contracts.ts: UiRevisionV1, ShellContext, ShellFeedEvent, AuthorityEpochPort.observeOwnership, ShellTransport. Shell codecs/identity/loader and README own signed canonical formats. No server coordinator exists there.
- packages/core/src/ui-state.ts and ui-receipt.ts: neutral recovery/revision/operation/ACK/cursor identity and receipt vocabulary. Do not rename existing request compaction epoch or builtin recoveryGeneration to recoveryEpoch.
- docs/architecture/library-contracts.md: H5 source/build slice passed, durable restored DB/cohort proof O3b/C2a pending.
- docs/review/o3a-known-issues.md: Mac loader/activation harness missing, hardware gates open; portable browser archive check is not live non-secure overlay or Mac proof.
- apps/host/src/ui-store.ts: UiStore constructor lines 63–117 owns one node:sqlite DatabaseSync and constructs UiDisplayStore and DisplayActions with same DB/transaction. transaction lines 137–158 restores memory on rollback. select lines 222–275 owns replay/body digest/CAS/bundle capacity/frozen cohort/supersession/receipt; execute lines 439 onward owns context/apply/refresh/restore/status/compact/prune/state/paint/ack and display delegation. In-memory change/listeners are not a durable outbox. sessions are transient; receipts/pins durable. Existing state revision and deliveryGeneration differ.
- apps/host/src/ui-display-store.ts Options.transaction, ui-display-db.ts DisplayDatabase, ui-display-actions.ts DisplayActions and ui-display-pages.ts: same SQLite transaction domain, independent A2UI scope/revisions/tombstones/actions. Extract to neutral storage ports without placing DatabaseSync in downstream Crew.
- apps/host/src/server.ts: UiStore import, construction near line 305; api.ts and ui-endpoint.ts consume it. ui-cli.ts/ui-protocol.ts/ui-display-cli.ts own existing authoring wire/CLI. Extract argv semantics once; retain host endpoint/owner/runtime policy.
- tests/host/ui-store.test.mjs proves rollback/replay/refresh/cohort/paint/placement/capacity/reserved builtin recovery; tests/host/ui-display*.test.mjs prove display retention/actions/socket behavior. tests/host/ui-endpoint.test.mjs and ui-control.test.mjs cover local integration. Check actual names before planning new commands.
- root package.json workspaces/build/verify, scripts/build-shell-package.mjs, scripts/verify-library-packages.mjs and scripts/lib/shell-package-inventory.mjs own emitted archives. Four-package closure awaits new shell-server package. Keep core -> shell -> shell-server -> host; React never imports Node server.

Required outcomes: context/select/status/refresh/restoreBuiltin/acknowledge/watch/prune service; storage transaction port usable by SQLite reference and future Crew Postgres; injected authorization/build/source/signing ports; externally retained epoch authority; signed epoch ordering, replay and durable outbox; actual paint and independent placement; prune protected references and reserved builtin recovery; local host consumes sole extracted coordinator, not parallel revisions; reusable conformance from packed public exports; exact local and Spark live verification; open hardware checks honestly labeled. H5 needs source-grounded contract review plus public-export build and restored DB E+1 reset rejecting old manifests/cursors/actions/ACKs without draft loss.

Evidence gaps: no implementation or live tests run in planning; actual Mac loader/native acceptance remains outside Linux capability. Local external authority storage does not yet exist. Decide explicit bootstrap, restore fencing and admission serialization. Avoid adding a second state authority or deriving authority from restored UI DB. Confirm await/transaction boundary for synchronous SQLite versus asynchronous Postgres.

Source-plan branch resolved to `997b56b586bdabc3c47f5b7348d0cd7b08900bba`. Source files read through git show; source checkout remained unchanged after all three proposals. Shared state verifier reports unchanged=true, no changed paths/fields. Raw verifier inventory remains private temporary evidence.
