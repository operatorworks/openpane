# User request, verbatim except private-path substitutions

Private local paths are replaced with portable placeholders; no requirements are added or removed. The original context remains in the private conversation. This record supplements the common portable transcription used for the independent proposals.

You are writing an IMPLEMENTATION PLAN only. Do NOT implement any code, do NOT merge anything, and do NOT open any pull requests.

Use the $implementation-plan skill (at <skill-directory>; follow its SKILL.md fully).

## Paths
- openpane clone (your working dir, primary plan home): ${OPENPANE_REPO} (branch plan/openpane-library-crew, off origin/main 739814a)
- crew clone (read it thoroughly): ${CREW_REPO} (branch plan/openpane-library-crew, off origin/main 9d6aea13)
- Context files (read ALL of them in full): ${CONTEXT_DIR}
  - openpane-library-options.md (read all, especially section 7 Options A and D, and section 11)
  - demo-recording-spec.md (what must be on screen, e.g. 2-3 popped-out chats)
  - crew-aim-demo-feasibility.md
  - crew-ci-savant-audit.md
- openpane PR #148 (A2UI) is open on branch at commit 789dc02; inspect it with gh pr view 148 / gh pr diff 148 -R operatorworks/openpane, or git fetch origin pull/148/head. Do not modify the PR.

## Goal
Make openpane (github.com/operatorworks/openpane) the library that crew (github.com/operatorworks/crew) uses. The flagship proof is a demo Matt will record himself on his Mac:
- In crew's own app, the user asks the agent to "turn yourself into AOL Instant Messenger".
- The agent restyles the whole app live, with no off-camera steps.
- Each chat pops out into its own native window, like the original AIM.
Matt: "I'd prefer we make something awesome than rush the demo." Optimize for quality and real behavior, not speed. Nothing faked.

## Decisions already made (state them in the plan; do not re-ask)
- Architecture: Option A phase 0, then Option D (from the options doc).
  - First extract publishable TypeScript packages from openpane: @openpane/core, @openpane/react, plus @openpane/shell (bundle format, revision manifest, and a NativeBridge with keychain, notify, openWindow and share) and @openpane/shell-server.
  - Crew's gateway serves versioned, content-addressed shell bundles. Thin clients are a browser and a Tauri shell on macOS; the Tauri shell opens native per-chat windows.
  - The agent authoring loop (openpane's "experience apply": a new revision that every connected client adopts) runs through crew.
  - Option B (native SwiftUI A2UI renderer and CrewKit adoption) and an iOS WKWebView shell are LATER phases: note them as out of scope.
- openpane PR #148 (A2UI, at 789dc02) must NOT merge as-is: commit 7bde5a4 retires experience apply/refresh/prune, which the demo depends on. The plan must include reworking #148 so agent-driven experience restyling survives alongside A2UI surfaces, explain how they coexist, and note ordering constraints with the rest of the plan.
- Demo assets to build on:
  - openpane main has examples/experiences/aim-classic/ whose manifest sets chats: "separate".
  - Native pop-outs live in apps/desktop/src-tauri/src/chat_windows.rs.
  - The browser build shows "Separate chat windows require a supported desktop launcher" (window-runtime.ts, window-context.ts).
  - Each Codex turn gets an <openpane-ui> CLI hint (apps/host/src/server.ts ~line 280); flow documented in docs/customization/agent-experiences.md.
- Crew today (main 9d6aea13): no web UI. Native Apple apps in apps/apple; apps/apple/Mac/CrewMacApp.swift has a single WindowGroup. Crew uses switchboard and AG-UI tarballs pinned by commit. Crew's integration CI is currently red on PRs from 5 stale tests/fixtures (see crew-ci-savant-audit.md). Note that dependency in the plan; that fix waits on Matt's go-ahead and is NOT part of this work to perform.
- Defaults: keep openpane's --ssh local launcher; retire the React Native iOS stub; keep crew's invitation pairing unchanged (library stays auth-neutral); openpane keeps its name and repo; distribute as tarballs plus a pin file like crew's switchboard pattern; Flutter stays deferred.
- Standing prerequisites for operatorworks: no active users, no backward compatibility, no feature flags. State this assumption; don't ask.
- Any IaC must have both Terraform and Pulumi (Go) at parity.
- Security: address the trust boundary of serving executable UI bundles. The overlay network and a single owner are the trust boundary; consider signing, content addressing, and rollback by hash.
- Live testing: include live integration testing on the Spark (this machine), which has provider credentials. Real agent turns that apply the AIM experience through crew, plus multi-window verification. Keep live calls small, never print secrets. Live-key wrapper: ${LIVE_KEYS_WRAPPER}.
- Split into stackable work packages and PRs across openpane and crew, each reviewable on its own, with ordering, acceptance criteria, rough effort, and a demo-readiness checklist. Implementation will later run in a separate session with the review-gauntlet skill (opus, sol, grok seats); PRs are opened afterwards and Matt merges.
- List any open questions only Matt can answer in a clearly labeled section.

## Output and git
- Primary plan in openpane under .agents/plans/openpane-library-crew/ (follow the skill's file layout).
- A short pointer plan in crew under .agents/plans/openpane-library-crew/ (README.md summarizing crew-side work packages and linking to the openpane plan: https://github.com/operatorworks/openpane/tree/plan/openpane-library-crew/.agents/plans/openpane-library-crew).
- Commit in both repos as Matt Spurlin <mattsp1290@gmail.com> (git config is already set). Keep private details (personal names other than Matt as author, hostnames, IPs, tokens, home paths) out of committed files.
- Push branch plan/openpane-library-crew to origin in BOTH repos (git push -u origin plan/openpane-library-crew). No PR. Do not touch main.
- Do not use the fable or astra models.
- Finish by printing the two commit SHAs and a short summary.
