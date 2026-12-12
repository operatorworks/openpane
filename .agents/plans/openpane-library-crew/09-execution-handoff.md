# 09 — Execution handoff

Implementation has not occurred. Execute later in isolated branches/worktrees, preserving unrelated edits. Re-read current instructions, source and baselines before starting. This plan authorizes no CI repair, deployment, release, PR or merge on its own. The later session uses review-gauntlet (opus, sol, grok); open implementation PRs after review, and Matt merges.

## Dependency-ordered stack

One row is a coherent work package; split the explicitly marked rows into the stated PRs. Estimates are focused engineering days, not deadlines; Mac access and owner decisions add waiting time.

| Order / ID | Repo / PR boundary | Prerequisites | Acceptance and verification | Effort |
| --- | --- | --- | --- | --- |
| O1 | OpenPane: rework existing #148 | Matt reviews changed policy; no merge as-is | [01](01-readiness-and-a2ui.md): positive experience/A2UI coexistence and `npm run verify` | 2–4 |
| O2a | OpenPane: core extraction + shell type contracts | O1 reviewed source | [02](02-packages-and-distribution.md): pure ES core, public imports, no service/ambient leaks | 2–3 |
| O2b | OpenPane: React extraction and reference consumers | O2a | Actual app/controller/composer/theme/surface behavior from packed exports; `npm run verify` | 2–4 |
| O3a | OpenPane: shell format/bridge/native source + early Mac smoke | O2a/b | [03](03-shell-contract-and-trust.md), [07](07-macos-shell.md): closed asset graph, signature/hash/version tests, extracted native crate | 4–6 |
| O3b | OpenPane: shell-server/storage ports and local self-consumer | O3a | SQLite reference uses one coordinator; transaction/replay/recovery/paint tests | 3–5 |
| O4 | OpenPane: qualified release artifact set | O1 merged by Matt, O2/O3 | Four same-source tarballs/native source with digest/integrity/notices and clean consumer proof | 1–2 |
| C1 | Crew: vendor pin + source adapter ownership | O4 published usable merged pin | [02](02-packages-and-distribution.md): offline install, client contract verification, no sibling paths | 2–3 |
| C2a | Crew: Postgres UI selection/receipt/feed adapter | C1 | [04](04-crew-gateway-and-state.md): atomic CAS/outbox/restart, injected auth, recovery/erasure tests | 2–3 |
| C2b | Crew: A2UI publications/actions/observation | C2a | Surface snapshot/reconnect/tombstones/action reservation conformance; API/schema checks; actual turn integration after C4a | 2–4 |
| C3 | Crew: compiled browser workbench | C1/C2 | [05](05-crew-workbench.md): real source, normal UI, drafts/approval capability states, two browsers | 3–5 |
| C4a | Crew: canonical trusted conversation output/admission | C2; C3 port definitions | [06](06-agent-authoring.md): same request/reply projected atomically, never dual lane | 2–3 |
| C4b | Crew: UI dispatcher/staging/per-turn hint | C4a, C3 | Actual dispatcher discovery/apply/status and budget/uncertainty tests with controlled fixture turns; paid live turns only Q1 | 2–4 |
| C5 | Crew: compiled Mac client (upstream fixes use separate release/pin PRs) | O4 qualified native pin, C3/C4 | [07](07-macos-shell.md): real Mac per-chat windows and single editor, standalone Mac install/build | 4–7 |
| C6 | Crew: Option D gateway artifacts + verified loaders | Working phase-0 C3–C5, O3/O4 | Signed/hash-checked server code, live revision adoption/checkpoint/recovery, Mac security gates | 3–5 |
| O5 | OpenPane: delete moved Crew integration + RN stub | C1 adapter qualified; reference consumers pass | Remove `extensions/crew`, `vendor/crew-client`, `apps/ios`, workspaces/build/CI/docs references; `--ssh` still launches local providers; `npm run verify` | 1–2 |
| Q1 | Both: qualification evidence/docs | All above; external CI repair; Mac | [08](08-qualification-and-demo.md): all relevant integration green, Spark real turns + real Mac demo checklist | 3–5 |

O3a/O3b combined effort is 7–11 days plus Mac access waiting; increase the budget if the early loader smoke finds native defects. Indicative total is 38–65 focused engineering days across roughly 16–18 reviewable implementation PRs plus the #148 rework; do not turn this into a rushed demo deadline. Integration failures or library seam discoveries can change effort. Quality gates determine readiness.

Parallelism: types/contracts first. After O2a, React and server extraction can be prepared in separate worktrees only against frozen port definitions; O3/public artifacts reconcile before release. After C1/C2 contracts settle, C3 view composition and C4 trusted projection can proceed independently, then integrate. Native contract/source extraction and the early reference Mac smoke belong to O3a before O4; full Crew Mac acceptance waits for C5. C6 starts only after a usable Option A phase-0 app exists. O5 cannot delete an adapter before Crew owns/test-consumes it. Do not interleave extraction and #148 semantic reversal in one review.

## External dependency/request map

These are proposed planning handoffs, not filed/accepted tracker requests. The repositories reference Beans; use their current canonical tracker for implementation status later, without creating hub files in source. No new repository is needed.

| Handoff / owner | Canonical planning location | Consumer, affected packages | Blocking status / exact unblock evidence |
| --- | --- | --- | --- |
| H1 OpenPane library release / OpenPane maintainer, Matt merges | [02 release contract](02-packages-and-distribution.md) | Crew explicitly requested first consumer (adoption prospective until qualified C1); C1–C6/Q1 | Blocks Crew adoption: reviewed merged source + four retained archives/native source + pin hashes/integrities/notices + clean consumer report |
| H2 #148 coexistence / OpenPane maintainer, Matt merges | [01](01-readiness-and-a2ui.md), [existing PR](https://github.com/operatorworks/openpane/pull/148) | OpenPane and Crew authoring; O2–O4/C4 | Blocks extraction publication: revised tested PR source/commit with no experience retirement, merged by Matt |
| H3 Crew CI repair / Matt authorization, separate Crew implementation owner | [01 gate G0](01-readiness-and-a2ui.md) (supplied audit retained privately) | Crew current integration baseline; Q1/release | Blocks final integration readiness: Matt's go-ahead, independently reviewed repair commit, relevant integration jobs green; excluded work here |
| H4 Mac qualification / Matt coordinates machine/access | [07](07-macos-shell.md), [08](08-qualification-and-demo.md) | OpenPane native artifact and Crew client; O3a/O4/C5/C6/Q1 | Blocks native artifact publication and demo readiness: early OpenPane reference loader/native smoke before O4; later exact Crew packaged candidate joined to live Spark with 2–3 native functioning chats and redacted evidence |

There is no demonstrated downstream OpenPane-library consumer at baseline. Crew is the confirmed intended first consumer. Flutter, SwiftUI/CrewKit and iOS WKWebView are future consumers/phases only. Creating a request later does not establish a usable pin or qualification.

## O5 cleanup and regression details

Remove the React Native stub at `apps/ios` and corresponding native project, primitive native entry usage, root workspace/scripts/lock/dependency references and stale iOS update claims. Keep native Apple CrewKit apps untouched. Remove old OpenPane Crew adapter/vendor assets and service-specific docs/fixtures/build hooks only after C1 migration. Update boundary tests to enforce no Crew imports in generic published packages; no old-name compatibility aliases. Keep `extensions/coworkers` working via public packages and keep provider-token protection. Keep local/SSH OpenPane launcher, browser fallback, builtin restore and shared native window implementation qualified. No pairing or attestation acceptance item may be added during cleanup.

## Stop/go rules and definition of done

Stop the affected package when a source assertion is false, package closure fails, canonical trusted output cannot share a transaction, effective native origin/security is unqualified, or an external blocker lacks evidence. Record owner and exact unblock action. Do not work around these gates with playback, manual activation, a second agent runtime or disabled tests.

Done means reviewed merged source/pins consumed in Crew; real browser and native clients share desired revisions; ordinary visible request triggers real agent authoring through Crew; independent native windows preserve drafts and intended chat identity; A2UI stays live; recovery/rollback retain work; fixture/integration/live/Mac evidence passes for the frozen candidate; all [demo checklist](08-qualification-and-demo.md) items are checked. Evidence reports hash/sequence/receipt/outcome and never credentials or private infrastructure. The implementation session may prepare PRs after the requested gauntlet; Matt controls merge and recording/publication.

Deferred: Option B native SwiftUI A2UI renderer/CrewKit adoption, iOS WKWebView shell, Flutter, Rust shared conversation core, browser pop-outs, Linux Tauri port, frontend-tools executor, arbitrary agent-authored executable JS, registry distribution and changes to Crew invitation pairing. No IaC required; any later listener/TLS/deployment infrastructure must ship Terraform and Pulumi Go parity in the same package with equivalent validation.


## Planning-only closure (this session)

- Primary numbered plan/research at OpenPane `.agents/plans/openpane-library-crew/`; Crew has only `.agents/plans/openpane-library-crew/README.md` linking to https://github.com/operatorworks/openpane/tree/plan/openpane-library-crew/.agents/plans/openpane-library-crew.
- Finish all three CLI proposals/refinements, evidence-backed dispositions and one focused follow-up for material changes; record final exact packet hash and later local corrections.
- Validate application-context digest, links/paths, work-order consistency, privacy and docs-only staged changes. Spark denotes the public hardware class, not a private hostname; no actual addresses/machine identity are committed.
- Commit both repositories as Matt Spurlin <mattsp1290@gmail.com> on `plan/openpane-library-crew` and run `git push -u origin plan/openpane-library-crew` in each. Never push main; open no PR. User explicitly authorized these documentation commits/pushes.
- Report both actual commit SHAs and push evidence. These documentation delivery steps are separate from future implementation definition of done.

Demo progression: O1–O4/C1/C2 establish reusable state/contracts (no first-party demo yet); C3 shows real compiled Crew reads/drafts but no authoring proof; C4a shows canonical trusted send/reply; C4b first proves fixture-driven browser authoring/restyle; Q1 alone runs the paid AIM/non-AIM turns; C5 first permits the complete compiled Mac native-window journey; C6 proves the required final Option D delivery; Q1 alone establishes recording readiness after every gate. Phase-0 footage is rehearsal, not final delivery evidence.

O4 evidence is OpenPane package/conformance/clean-consumer evidence plus the independent O3a reference Mac smoke. It does not require a Crew build or joined live run, so H1 has no downstream evidence cycle. C5 integrates the published artifact without vendor edits; native fixes follow the explicit separate upstream release/pin loop. Existing Crew Switchboard and AG-UI pins stay fixed during unrelated OpenPane adoption; any necessary change is its own explicitly reviewed and qualified dependency package.

Post-focused-review technical gate H5: OpenPane O2a/O3a maintainer and Crew C2a implementer verify the corrected signed recoveryEpoch/AuthorityEpochPort and early shell type-export ordering before O3 format freeze/O4 publication. Exact unblock evidence: source-grounded contract review in the later execution session, a clean core→shell-types→React build from public exports, and restore conformance proving higher-epoch reset plus stale-epoch manifest/cursor/action/ACK rejection without lost drafts. Q1 preflight must prove no paid turn starts before joined Mac connectivity and offline gates. These final corrections follow the bounded panel snapshot and were not sent through a second follow-up; they remain explicit verification blockers rather than a claim of complete review closure.
