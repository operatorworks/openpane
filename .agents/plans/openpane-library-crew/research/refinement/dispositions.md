# Constructive refinement dispositions

Pass 1 uses the exact common selected-plan packet in `pass-1/prompt.md`. All claims below were checked against actual source or explicitly retained as implementation validation gates. This is planning, not test execution. Focused follow-up is required because native transport, early native qualification and checkpoint details materially changed the snapshot.

## Opus pass 1

| Finding | Disposition / evidence / final location |
| --- | --- |
| B1 fresh hint would change context/checkpoint | Accepted. `trusted-native.ts:41-45` hashes context/tools and rejects a mismatch; `trusted-context.ts:173-176` binds exact snapshot. 06 uses stable scope/prefix text reissued each turn, dynamic state via discovery, no rotation; two-turn history/generation test. |
| B2 schema/call budgets unproved | Accepted as concrete C4b gate, not claimed passed. 06 measures serialized discovery sizes/all pages, generic seed staging, ≤11/16 call target and exact byte-cap fixtures; preserve native limits. |
| B3 no native gateway transport | Accepted. 03/07 define separate ShellTransport with fixed-target Rust streaming proxy, origin policy, abort/backpressure and native send/observe/reconnect tests. No wildcard CORS. |
| B4 native probe too late | Accepted. 07 makes extraction/reference Mac smoke O3a before O4; H4 includes O3a/O4 in 00/09. O3/O7 typo removed. |
| B5 browser secure-context dependency unstated | Accepted. 03 picks bundled portable JS hash/signature verification and closed preverified ESM Blob loading; no Service Worker/WebCrypto prerequisite. Non-secure overlay browser gate explicit. |
| B6 prerequisites/PR boundaries | Accepted correction with one rejected subproposal. C1 requires merged O4 consistently (02/09); C2 CI repair gates Q1 only (04); C5 belongs to Crew, upstream native fixes use separate OpenPane release then Crew pin PRs (07/09). Do not introduce unmerged candidate-pin exceptions: they add a release state unnecessary for the quality-first request. |
| I1 parser/display ownership unclear | Accepted. 03 shell-server owns argv codec, experience/display semantics, directory ports and conformance; Crew owns adapters only. |
| I2 generic trusted instructions lose buddy identity | Accepted. `instructions.ts:38` supplies memberFixedContext. 06 attaches authorized member identity/instructions bounded to stable snapshot; oversize refuses; two-buddy test. |
| I3 rebinding/read origins | Accepted. 04 adds Host allowlist for all UI routes and exact origin/metadata checks for non-immutable reads/streams/writes, including no-Origin policy. |
| I4 executable release provenance | Accepted. 03 separates offline/owner release artifact signature and online selection signature; loader requires both. No device keys/attestation/deadlines. |
| I5 native dependency closure | Accepted. 02/03 include Cargo manifest/reference lock, exact Rust/Tauri versions and unpacked Mac Cargo build. |
| I6 requesting chat moves mid-turn | Accepted. 07 proves final reply/receipt once in relocated requesting window, draft ownership intact. |
| I7 live credentials land only in harness | Accepted. 08 makes wrapper-launched harness spawn gateway/workers/native runtime with private resolver; clients do not inherit keys. |
| I8 readiness/cross-feed order | Accepted. 06 defines no causal A2UI/experience feed-order dependency; 09 adds explicit readiness milestones (prose, avoiding another wide duplicate column). |
| I9 planning delivery/privacy | Accepted. 09 planning-only closure records exact pointer, author/branch/push and docs/privacy checks. Spark is a hardware-class label, not a private hostname. Actual delivery evidence recorded after committing/pushing. |

## Sol pass 1

| Finding | Disposition / evidence / final location |
| --- | --- |
| 1 C3/C4 acceptance cycle | Accepted. 05 gates C3 on compiled real reads/drafts/capability states; C4a owns canonical send/reply, C4b integrated real AIM. 06 consumes frozen C3 ports so no acceptance cycle. |
| 2 native extraction/release cycle | Accepted. 07 separates O3a extraction/reference Mac smoke from downstream Crew C5; O4 includes native artifact before C1. No patched vendor sources; native fixes release/pin together. |
| 3 joined-run live budget | Accepted. 08 budgets at most five successful turns total (AIM, unrelated restyle, ≤3 window smokes) + one diagnosed retry; authoring reply can count for its native window. |
| 4 refinement status pending | Accepted as planning closure, not architecture fault. All three fresh review responses and focused follow-up must be retained; final overview/snapshot updated after completion. |
| 5 two-repository delivery acceptance | Accepted. 09 separate planning closure, Crew README prepared; final delivery evidence follows actual docs-only commits/pushes. |

## Grok pass 1

Completed through the same Grok/Cursor model on one identical-packet retry with a 1200-second timeout, after the first attempt hit 600 seconds. Raw failure evidence retained.

| Finding | Disposition / evidence / final location |
| --- | --- |
| 1 browser bearer bootstrap | Accepted/clarified in 04: explicit pre-bearer `/ui` + app API dispatch, overlay Host/Origin policy, legacy `/v1` unchanged, no new browser credentials. |
| 2 C3 lane/circular acceptance | Accepted, consistent with earlier corrections. 05 now explicitly prohibits legacy fallback and freezes atomic create/attach port; controls unavailable before C4a. C4b owns real authoring integration. |
| 3 phase-0 digest/remount | Accepted. 05 binds fixed production descriptor hash before C6 and prohibits null/latest/Vite identity; code remount only on executable hash change. |
| 4 native CSP/network | Failure mode accepted; proposed direct network/CORS correction rejected in favor of the already selected 03/07 typed Rust streaming proxy. Page connect-src need not admit remote API, and OpenPane loopback parser remains intact. |
| 5 authoring allowlist/scope/signature | Accepted. 06 gives exact app allowlist and excludes compact/provider/admin/release commands, paths/keys; backend derives scope and signs. Shared broader CLI remains operator-only. Retain scoped display publication as required, not an accidental retirement. |
| 6 duplicate engine/cycle/keychain | Accepted/clarified in 03/04/07: shell-server owns all revision semantics, Crew only storage adapter; dependency direction acyclic, React receives verified experience; protected provider keychain stays app-side. |
| 7 pin scope/evidence/native changes | Accepted four-package pin, no vendor edits or accidental existing dependency upgrades. Reject deferring every Mac check to Q1: O3a reference smoke is independent of Crew and must precede O4; joined Crew/live Mac evidence stays Q1. 09 explicitly distinguishes both, so no pin cycle. |
| 8 refresh delivery generation | Accepted. 03 notifications and ACKs include delivery generation/hashes; feed cursor advances for refresh despite unchanged selection sequence. |
| 9 CI/live/Mac gates | H3 only Q1 was already corrected. Accepted consolidating paid live turns at Q1; C4b/C5 use controlled fixtures first (06/07/09). Reject moving early native format/loading smoke after release: it is explicit H4/O3a owner gate with useful O1/O2 work independent. |
| 10 receipt/observation vocabulary | Accepted. 04 has exhaustive core outcome map and unchanged legacy member/Apple observation; 06 transactional trusted projection and current-generation authorization remain mandatory. |

## Caller source verification before focused follow-up

Accepted two related boundary corrections after tracing actual source: `TrustedContextStore.result` at 441–451 hides prior-generation output, so 06 explicitly applies that authorization/generation fence to new canonical observations. PR148 `DisplayActions.currentCommand` encodes a real input and `a2uiCommandId` returns a non-UUID `a2ui:` string, while Crew trusted submit calls z.uuid(); 04 now requires a durable public-action→Crew-UUID map and later C4a admission acceptance. These refine the selected interfaces and must be included in the same all-seat follow-up.

All pass-1 findings have dispositions. Structural interface/sequencing changes go to the same fresh focused snapshot for all three seats. No implementation tests or live qualification is implied by acceptance of a finding.


## Focused pass 2 — bounded closure

All three fresh CLI sessions completed on common packet SHA-256 `5098c27a15b8a6fbbf07fbeb68306ae9830bcd3ff3a8a220544d6ed08c9193be`. There is no second follow-up loop.

| Seat / finding | Disposition / evidence / final location |
| --- | --- |
| Sol: no remaining material design findings | Recorded, not treated as a vote or test result. |
| Opus 1: signed identity lacks recovery epoch | Accepted. 03/04 add signed recoveryEpoch throughout ordering/feed/ACK/action fences and injected AuthorityEpochPort. Source verification found existing Crew RecoveryFence with external non-restored monotonic epoch (`recovery-fence.ts:14–35,55–85,103–109`); reuse rather than new authority. Before O3 freeze/C2a, H5 requires independent contract review and restore conformance; not claimed verified now. |
| Opus 2: shell type dependency precedes package creation | Accepted with early type-only shell contract foundation during O2a (02/03/09). Keeps NativeBridge/ShellTransport owned by shell as requested, no duplicate core declaration and no React→nonexistent package. H5 requires clean public-export build/order check before publication. |
| Opus 3: partial Spark then joined paid budget | Accepted. 08 requires connected Mac/offline preflight before any paid turn, counts any interrupted work against the same cap, no fresh automatic budget. |
| Opus minor: C5 pin says O3 instead of O4 | Corrected in 09. |
| Grok 1: contradictory live acceptance scheduling | Accepted ordinary consistency correction. 05/06/09 say C4b controlled fixtures only; first real AIM/non-AIM are Q1. Existing C5 fixture-first acceptance remains explicit. |
| Grok 2: experience outbox deferred to C6 | Accepted ordinary consistency correction. 04/07 require durable experience selection/feed/assets/epoch+generation ACK at C2, before C3/C4b. C6 adds executable assets/activation only, reusing one engine. |

The final numbered plan contains post-snapshot corrections. They were not sent through another review pass, in accordance with the bounded workflow. H5 leaves the signed recovery/type-contract corrections explicitly Blocked for source-grounded review plus conformance in the later execution session; owner and exact unblock evidence appear in 00/03/04/09. H1–H4 remain ordered implementation/external gates. Do not call this a fully qualified Ready plan or claim all reviews passed without findings. All proposals and refinements are complete; no code, fixture tests, native probes or live product turns were run.
