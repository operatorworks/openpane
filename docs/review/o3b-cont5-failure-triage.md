Historical O3b working note; superseded. See docs/review/o3b-known-issues.md.

# Continuation 5 verifier triage

The saved interrupted run reports 5,378 tests: 4,885 pass, 464 fail,
9 cancelled and 20 skipped. Its final failure section contains 473 entries
across 37 files, including the cancellations. These are failure entries, not
473 independent defects. No stale fixture is itself a stop condition.

| Cluster | Evidence and root cause | Migration/action |
| --- | --- | --- |
| Native placement worker cascade | 165 `The service is no longer running` entries, all in `native-placement-policy.browser.test.mjs`; earlier failures in that worker access missing `context.revision` and old placement replies | Migrate the unsigned native/browser fixture envelopes and bound worker lifecycle; rerun before attributing the cascade to production |
| Unsigned transport requests | 80 top-level `Expected plain object` entries; additional nested instances make the raw occurrence count 109. Shared experience and surface publishers omit `authority`; direct display fixtures pass unsigned bodies through the new signed parser | Supply originating signed contexts, preserving exact retry/cursor identities; migrate direct fixtures to public owner |
| Native verifier/recovery fixtures | 12 explicit verifier-unavailable entries, 32 native/browser binding, cache, sequence or recovery gate timeout entries; concentrated in native recovery/display suites | Supply generated-key verifier/bootstrap and signed state, then migrate epoch and native floor/relay behavior; retain timing and refusal assertions |
| Verified resource stager fixtures | Lifetime/browser fixtures return the old stylesheet-only shape; production now reports `Verified experience resources are required` | Stage actual branded verified resources and retain stylesheet lifetime, composition and cleanup assertions |
| Async shutdown ordering | 36 `Host shutdown failed` entries; nested cause is authority file missing after fixture cleanup; extension options removes the owner directory before registered host close hooks run | Close the tracked host before removing owned state; migrate lifecycle's private UiStore close/DB hook to async facade completion and independent SQLite connection |
| Action identity/wire fixtures | Seven top-level unexpected-field failures, including protocol action vectors; client compile fixture lacks required neutral action `identity` | Propagate originating recovery identity and migrate native vectors/types without re-stamping retries |
| CLI and endpoint fixtures | Explicit context CLI argument absent in control/display/wait tests; endpoint state request omits signed authority | Supply explicit signed context to commands and socket mocks, then preserve deadline/error assertions |
| Bootstrap dependency injection | Source-read expects identity refusal but real bootstrap fetch receives a relative URL in Node | Inject generated-key bootstrap/verifier before testing mismatched display replies |
| Frontend authority/admission | Nine frontend-authority intent failures include unavailable owners and outdated timing assertions; asynchronous admission now resumes on a later turn | Migrate fixture admission/wait boundaries and verify original actor ownership; do not relax actor fences |
| Child terminal result | One migrated public-owner child failure case remains pending before relay; opposite ordering passes | Maintainer decision implemented in continuation 6; six ordering/identity/paint tests pass |
| Remaining assertions/cancellations | Final section includes 135 entries without a simple top-level Error string; examples are the unsigned `sameDelivery` TypeErrors, timeout/cancel entries, stager assertions and CLI/type expectations described above | Track by file and earliest error, not by raw message frequency; full caller regression remains required |

The four interrupted fixture workers from continuation 5 prevent treating its
aggregate counts as complete execution. Shared fixture fixes in continuation 6
are separately qualified; the final continuation verifier is a distinct run.

During actual migration of the existing display metadata integrity assertion,
the public service returned damaged metadata instead of refusing it. The
original owner passes the same corruption test. This is a new reproduced source
parity stop, documented in `o3b-display-integrity-blocker.md`, distinct from the
unsigned-request fixture cluster. The test remains enabled against the public
owner. Remaining migration and S4–S6 acceptance are open at that stop.
