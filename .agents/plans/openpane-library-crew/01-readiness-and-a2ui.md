# 01 — Readiness and preserve experience authoring

## Gate G0: independent prerequisites

Owner: Matt. This is a plan, not permission to repair Crew CI or merge #148. Initial OpenPane packages can proceed after planning review; Crew adoption/release is blocked by the handoffs in [the overview](00-overview.md).

Baseline Crew integration failures come from the supplied CI audit, not from an experiment in this session:

| Check | Drift | Required external evidence |
| --- | --- | --- |
| consumer-contract | `tests/service/integration-api.test.ts` omits notification routes | Correct coverage or deliberate exclusion, passing contract check |
| native-service | `tests/service/content-erasure.test.ts` expects a recovery barrier on `recovery_github_reviews` | Correct exemption; never add the barrier that would prevent valid restored-phase writes |
| text-members | `tests/service/text-member-contract.test.ts` v41 fixture reaches maintenance admission requiring migration 145 | Deliberately chosen fixture repair or justified production change; isolated migration test passes |
| actual-service | Aggregates native-service | Upstream job and aggregator green |
| codex fixture | `tests/service/codex-registration.test.ts` expects `conflict` instead of `command_conflict` | Updated contract assertion passes |

CI repair is separate owner-authorized work, excluded from every implementation PR here. Do not quietly copy a scratch patch or waive these failures. Record the authorized repair commit and the actual green integration workflow URL when available. A flaky Temporal startup from a different run is not proof the five failures are environmental. Baseline reports may distinguish pre-existing failures; release still requires green relevant checks.

## O1: rework PR #148 before extraction (2–4 engineering days)

Existing source: OpenPane `739814a`; PR head `789dc02`; destructive policy change `7bde5a4`. Future work revises the existing PR under review; this session changes neither its branch nor metadata. Matt merges only after its revised behavior is qualified. No dependency pin may point at #148 as currently written.

Keep A2UI catalog, schemas, validator/reducer, forked SDK pin, action fences, terminal inertness and snapshot recovery. Rework retirement in `apps/host/src/ui-cli.ts`, `ui-protocol.ts`, `ui-store.ts`, `ui-endpoint.ts`, `server.ts`; frontend `ExperienceScope.tsx`, `experience-state.ts`, `personalization-storage.ts`, `use-personalization.tsx`, window policy and affected tests. Restore experience assets and discovery in addition to command acceptance. Replace tests whose expected result is inert archived styling or `RETIRED_EXPERIENCE` with positive coexistence tests. Do not broadly revert later A2UI correctness fixes.

Coexistence has three explicit domains:

- A shell bundle is full-trust executable React/TypeScript, built from pinned libraries. It supplies application components and fixed backend integration.
- An experience is bounded visual/layout data: theme, scoped stylesheet, local assets and Home/transcript/window policy. `experience apply`, `refresh`, `prune`, builtin restore, status/wait remain real. Applying a revised experience does not require arbitrary JavaScript execution by a conversation surface.
- An A2UI surface is scoped conversation data rendered inside that shell. Its surface revision, actions and terminal state are independent of the profile-wide desired appearance. A2UI cannot mutate window policy or publish executable shell code.

Revised `docs/architecture/ui-format-decisions.md` must state that A2UI is the conversation surface format, while whole-app experiences remain an agent authoring path. Revise `docs/customization/agent-experiences.md`, examples and `<openpane-ui>` hint to teach both paths. Agent reads `ui context`, `experience schema`, `display schema` first, uses exact per-turn scope/prefix, and preserves idempotency/expected revision. Keep recovery controls outside authored styles.

Acceptance: a real browser test applies AIM Classic and another non-AIM experience, sees actual Home/layout/CSS change, preserves an existing A2UI card and its action revision, then refreshes, restores builtin, and prunes safely. Test stale revision, exact replay, conflicting body, restart and lost response. A surface action admitted before restyle cannot execute twice after it. A hostile surface cannot change app appearance. Existing main experience tests are restored, not blanket-skipped.

Run `npm ci`, `npm run verify` using Node 24.22.3/npm 11.19.1. Extend existing `tests/host/ui-control.test.mjs`, `tests/host/ui-store.test.mjs`, `tests/protocol/experience.test.mjs`, `tests/application/experience-live.browser.test.mjs`, `tests/application/window-runtime.browser.test.mjs`; retain #148's `tests/application/a2ui-cutover.browser.test.mjs` for revised coexistence semantics. Full `npm run verify` is authoritative; do not invoke browser files directly without their existing harness setup. Mac qualification is additionally required in [07](07-macos-shell.md).

Ordering: O1 revised source and tests settle before O2 moves modules, so reviewers can distinguish policy correction from extraction. O2 may be prepared against O1's frozen reviewed head but must not publish until Matt merges it. If main advances, rebase/research affected paths; never treat old line numbers as current APIs.
