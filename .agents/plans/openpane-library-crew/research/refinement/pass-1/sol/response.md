Material findings:

1. **Blocking — C3/C4 have a circular acceptance dependency.**  
   **Location:** 05 C3 prerequisites/acceptance; 06 C4 prerequisites; 09 stack.  
   **Evidence:** C3 requires a visible request to produce real agent progress and an AIM restyle. That requires C4’s trusted admission, canonical output and dispatcher. C4b, however, requires C3.  
   **Implementing-agent failure mode:** Substitute a fixture or legacy turn path to finish C3, or leave an ostensibly stackable package permanently blocked.  
   **Correction:** Freeze C3’s source/composer interfaces first. Gate C3 on compiled composition, real reads, drafts and explicit capability states. Put canonical send/reply acceptance at C4a and the request-to-AIM browser journey at C4b. Keep C5 dependent on that integrated phase-0 result.

2. **Blocking — native extraction has conflicting ownership and release sequencing.**  
   **Location:** 02 O4/C1 release contract; 07 C5/O3-native; 09 O3a/O4/C5.  
   **Evidence:** O3a must deliver the extracted native crate, and O4 must publish its digest before C1. But 07 places the extraction inside work whose prerequisites include C3/C4—both downstream of C1.  
   **Implementing-agent failure mode:** Publish an incomplete native pin, copy Crew-specific native sources temporarily, or wait on a downstream consumer before producing its prerequisite.  
   **Correction:** Make OpenPane O3a explicitly own extraction, public Rust interfaces, reference-app migration and unpacked-source checks before O4. Make Crew C5 consume that immutable source and own Crew integration/Mac qualification. If C5 requires upstream corrections, publish a replacement qualified four-package set and update Crew’s pin and locks together; do not patch vendored sources.

3. **Improvement — the live budget does not account for the complete native acceptance journey.**  
   **Location:** 06 live acceptance; 07 Mac acceptance; 08 live procedure/checklist.  
   **Evidence:** The procedure budgets two successful authoring turns plus one diagnostic retry, while acceptance also requires every one of two or three native chats to send and receive a real turn. It does not say whether those smoke turns are included or separately budgeted.  
   **Implementing-agent failure mode:** Exceed the declared live-call cap or substitute protocol fixtures for required real chat behavior.  
   **Correction:** Define one bounded joined-run budget covering AIM authoring, the unrelated restyle and each native chat’s send/reply. State which existing turns may count toward window proof and reconcile uncertain requests before retries.

4. **Blocking planning completion — mandatory refinement remains explicitly unfinished.**  
   **Location:** 00 “Review coverage and snapshot.”  
   **Evidence:** Three proposals are reported complete, but “Constructive refinement pending,” with the reviewed inventory and snapshot deferred. The supplied packet contains no completed refinement disposition.  
   **Implementing-agent failure mode:** Treat proposal collection as completion of the requested independent proposal-and-refinement process.  
   **Correction:** Make completed Opus/Sol/Grok refinement, finding dispositions and the reviewed snapshot a planning completion gate. Record subsequent corrections separately so the reviewed packet remains identifiable. No implementation or live testing is needed for this gate.

5. **Blocking planning completion — the two-repository documentation delivery lacks an acceptance step.**  
   **Location:** Missing from the numbered plan’s completion workflow.  
   **Evidence:** The request specifies the primary plan directory, exact Crew README pointer, author identity, branch and pushes in both repositories. The plan’s definition of done addresses future implementation instead. No delivery evidence is supplied.  
   **Implementing-agent failure mode:** Finish the written plan without the Crew pointer, required commits or remote branches, or accidentally include read-only/private inputs.  
   **Correction:** Add a separate planning-only closure checklist: plan at `.agents/plans/openpane-library-crew`; Crew README links to the specified OpenPane branch URL; commits use `Matt Spurlin <mattsp1290@gmail.com>`; both repositories push `plan/openpane-library-crew`; no main changes or new PRs. Require committed-file/privacy inspection and commit/push evidence. This review does not authorize executing those steps.

Concise requirement coverage:

| Explicit requirement | Plan location | Acceptance / coverage |
|---|---|---|
| Planning only; no implementation, merges or PR creation; leave #148 untouched during planning | 00, 01, 09 | Planning-only changes; no runtime/release claims. Covered. |
| Full implementation-plan process; independent Opus/Sol/Grok proposals and refinement; never fable/astra | 00; 08–09 for execution review | Proposal completion reported; refinement incomplete—finding 4. Full skill compliance cannot be established from this packet alone. |
| Option A phase 0 → Option D; four publishable TypeScript packages | 02–03, 05, 07, 09 | Clean tarball consumer, compiled Crew app before verified dynamic delivery. Sequencing corrections in findings 1–2. |
| Crew owns application, transport, gateway and execution authority; generic OpenPane remains auth-neutral | 02, 04–06 | No Crew imports in generic packages, no second host/journal/turn lane. Covered. |
| Versioned content-addressed executable bundles; distinct shell/experience/A2UI revisions | 01, 03–04, 07 | Verified imports, independent surface state, revision adoption and recovery tests. Covered. |
| Rework #148 at supplied head; preserve experience apply/refresh/prune and A2UI; specify ordering | 01, 03, 09 | Positive coexistence, replay/action fencing; semantic correction precedes extraction publication. Covered. |
| Exact per-turn prefix/scope; read context and both schemas before authoring | 01, 06, 08 | Claim-bound discovery prerequisites, shared dispatcher semantics, wrong-scope refusal. Covered. |
| Ordinary visible Crew request performs real whole-app AIM restyle without manual activation or playback | 05–08 | Canonical request/effect/paint linkage plus unrelated restyle. Covered after finding 1. |
| Matt’s Mac; buddy list plus 2–3 real movable/tileable native chats; browser honestly inline | 05, 07–08 | Packaged Mac joined to Spark, intended-scope sends/replies and native-window proof. Budget gap in finding 3. |
| Thin browser/Tauri clients; bounded keychain/notify/openWindow/share bridge | 03, 07 | Native origin/IPC qualification, typed bridge restrictions and browser unsupported states. Covered. |
| Preserve drafts, approvals, surfaces, command identity and single editor ownership | 01, 03–07 | IME, handoff, restart, reconnect, duplicate-action and executable-remount checks. Covered. |
| Keep local `--ssh`, OpenPane name/repo and invitation pairing; retire RN stub | 00, 02, 09 O5 | Launcher regression, unchanged pairing, removal of stub/build references. Covered. |
| Defer SwiftUI/CrewKit, iOS WKWebView and Flutter | 00, 07, 09 | Explicit exclusions; existing Apple apps retained. Covered. |
| Tarballs plus provenance pin; no workspace leakage; cross-repository handoffs | 02, 09 H1/H2 | Merged immutable artifacts, integrity/notices, clean/offline consumer. Native sequencing gap in finding 2. |
| Five stale Crew CI failures are dependency-only; repair requires Matt’s separate authorization | 00–01, 09 H3 | Separate repair commit and green relevant workflows gate final qualification. Covered; H3 must not block independent extraction work. |
| No active users, backward shims or feature flags | 00, 02, 04, 07, 09 | Migrate callers, remove obsolete paths, visibly refuse unsupported versions. Covered. |
| Overlay/single-owner trust; protect credentials; no new device/pairing machinery or deadlines | 00, 03–04, 06 | Private listener, protected server credentials, bounded native capabilities; no enrollment/attestation. Covered. |
| Consider signing, content addressing and hash rollback | 03–04, 07–08 | Signed manifests, pre-execution verification, retained-hash rollback and fault tests. Covered. |
| Later Spark live testing through private `LIVE_KEYS_WRAPPER`; no secrets printed | 06, 08 | Isolated state, private profile mapping, bounded real calls and redacted evidence. Covered, subject to finding 3. |
| Stackable packages across both repositories with order, effort and demo readiness | 09; 08 | PR-sized stack and frozen-candidate checklist. Dependency corrections in findings 1–2. |
| Later review-gauntlet with opus/sol/grok before PRs; Matt merges | 08–09 | Explicit review/merge gates. Covered. |
| Only still-open Matt-only questions | 00 | CI authorization, Mac availability and recording/distribution choices identified. Covered. |
| Primary plan, Crew pointer, exact author/branches/pushes; private inputs excluded | Missing closure workflow | Finding 5. |
| Terraform and Pulumi Go parity for any IaC | 00, 09 | No IaC currently planned; equivalent implementations/validation required if introduced. Covered. |
