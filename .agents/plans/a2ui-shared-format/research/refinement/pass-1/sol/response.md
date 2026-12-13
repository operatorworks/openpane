The selected architecture remains viable. Keep the existing display transport, portable contracts and official renderer. The main corrections are to finish the action interface, make action admission durable, and specify how persisted snapshots become renderer updates.

Coverage below distinguishes planned acceptance from verification actually demonstrated in the packet.

| Explicit requirement | Plan location | Acceptance criterion and coverage |
|---|---|---|
| Planning only; three subscription seats; no Fable/Astra; OAuth token unset; required research artifacts | Overview; handoff; supplied skill | No implementation; three usable proposals and refinements with dispositions and reviewed snapshot identity. **Not verifiable:** decision/proposal/refinement artifacts are referenced but absent from this packet. Blocked status is appropriate during refinement. |
| Confirmed application context; no feature flags | Overview, Application context | Both booleans false, policy recorded beside JSON, confirmation timestamp and digest valid. **Covered except digest verification:** the referenced digest specification is absent. |
| Repository, branch, output directory, plan-only commit/push, no PR/main push | Request; handoff | Plan files alone committed and pushed to `feat/a2ui-shared-format`; final report includes SHA and file list. **Partial:** handoff covers implementation branch discipline; the overview lacks the final planning publication checklist, including the documented force-add requirement. |
| No questions, secrets, provisioning, other-repository changes, hub mutations, pairing/invites/credentials/attestation | Overview; WP3; handoff | No prohibited actions or artifacts; hub remains owner-only. **Covered**, though the handoff abbreviates some overview exclusions. |
| DTCG decision, stable specification, 12 roles/light-dark, validation, persistence/recovery, generated desktop/native output | WP1 | Original 24 resolved colors unchanged; canonical imports, explicit selection, failed writes preserve last-good state; generated drift fails verification; RN consumes shared maps. **Covered.** |
| Portable, versioned custom catalog; exact components/props, bindings/actions, accessibility and conformance fixtures | WP2 | React-free artifacts validate positive/negative streams and expected trees, roles and actions; offline catalog identity; semantic styling. **Partial:** action declarations and local-input behavior need a complete interface. |
| Exact official React pins, licenses/provenance, public custom mapping | WP4; upstream probes | Exact packages resolve without duplicated React; notices recorded; every catalog component renders through allowed mappings. **Covered as planned:** probe qualified only bound Text and updates. |
| Agent→host→AG-UI→client→inline React; validation, limits, streaming, persistence, replay and vendor qualification | WP3–WP4 | CLI batches survive SQLite/page/relay round trips; scope/revision conflicts fail safely; restart/reconnect preserve state; vendored encoder passes. **Partial:** snapshot reconciliation remains underspecified. Provider reducers are explicitly bypassed through the existing display carrier. |
| Host-controlled actions; no code/network/navigation/credentials; bounded URLs/images and errors | WP2–WP4 | Closed asset inventory; unauthorized/stale actions rejected; redacted diagnostics; accepted actions enter normal submit authorization once. **Partial:** durable action admission and retry semantics need specification. |
| Deterministic Linux screenshots for catalog fixtures; pinned browser/fonts, themes, motion, baseline updates and CI | WP4; handoff | Identical capture environment; committed reviewed baselines; read-only CI comparison and failure artifacts. **Partial:** initial baseline production and container execution commands are missing. |
| Sole declarative format; both decisions verbatim; reconcile experiences/cards/CLI/executable customization; local docs | WP3; WP5; WP-F1/F2 | All legacy declarative admission/activation refused; executable customization still works; required docs agree; deferred deletion has explicit follow-up. **Covered**, including the intentional Datadog workflow interruption. |
| MCP Apps policy/minimal hook versus implementation; relationship to tools and experiences | WP5; WP-F3 | Unavailable boundary renders without iframe/network; later sandbox policy defines origin, CSP, credentials and channel restrictions. **Covered:** working renderer explicitly deferred. |
| Exact owner-only hub replacement text and sibling references, overview and handoff | Overview; handoff | Matt receives replacement bullets/sentence and sibling alignment instructions; implementer makes no hub writes. **Covered.** |
| Flutter prospective contract; no desktop migration/pixel parity; RN scope; no IaC/publication | WP1; overview; handoff | Flutter consumes pinned portable artifacts later; RN receives colors only; no infrastructure or publishing. **Covered.** |
| Ordered packages, real checks, one session plus gauntlet, fresh implementation session and final delivery summary | WP1–WP5; handoff | Per-package checks pass; specified gauntlet runs; no implementer PR/merge; final summary names manual step. **Partial:** runtime pins/bootstrap commands and actionable blocker recovery need completion. |

Material findings follow.

1. **Blocking — WP2 action contract; WP3 action request; WP4 TextField adapter**

   **Evidence:** WP2 permits only `submit` and `select`, but the component table specifies only `Button.action.event`. Submit refers to “a declared /form field”; select refers to “accepted component context,” without defining where either declaration lives. WP3 accepts a local field value, while WP4 preserves pending edits.

   **Implementing-agent failure mode:** The schema author, renderer author and host author invent different action shapes. A TextField may update renderer state without producing the value the host expects, or a select action may require client-supplied context the host cannot independently derive.

   **Correction:** Define one complete action union in WP2: exact upstream event envelope, permitted context entries, submit field-path declaration, select literal identifier and bounds. Define the browser request separately: request ID, surface ID, revision, source component ID and the sole permitted submitted value. Specify where unsent edits live, how they reach submit, and how server field changes resolve pending edits. Include end-to-end submit/select fixtures.

2. **Blocking — WP3 durable action admission**

   **Evidence:** WP3 requires stale/repeated requests to be rejected, uses a stable request ID and existing durable send receipts, and forbids retrying ambiguous outcomes. The packet does not establish whether those receipts durably bind the action identity and payload before conversation submission.

   **Implementing-agent failure mode:** A crash between action validation, submission and receipt persistence can lose an accepted interaction or permit duplicate submission. A retry after a surface revision changes could be rejected even though its original request succeeded.

   **Correction:** Specify the admission sequence and ownership. Persist or reuse a durable binding between scope, request ID, canonical action digest and resulting submit receipt. Resolve an existing identical request before applying fresh-action revision checks; reject reuse with different content. Identify the existing submit guarantee to reuse, or make proving it a pre-integration gate. Test crashes or injected failures at each boundary and receipt lookup after restart.

3. **Blocking — WP3 canonical snapshots; WP4 processor reconciliation**

   **Evidence:** Host delivery contains self-contained snapshots. WP4 says to reconcile later revisions, preserve edits and identity, and potentially project snapshots into lifecycle operations. The successful probe established only bound Text creation and a data update; stale component/data removal and action wiring remain unqualified.

   **Implementing-agent failure mode:** Feeding another create snapshot may retain removed nodes, reject a duplicate surface, remount controls or preserve model keys that disappeared from the canonical state. Different adapters may interpret the same persisted snapshot differently.

   **Correction:** Add a small renderer integration gate before host/desktop integration. Define accepted revision handling, duplicate suppression, skipped revisions, removed component/model entries and editable-field conflicts. Choose one deterministic snapshot-to-processor reconciliation algorithm after probing the pinned SDK. Require fixtures covering removal, reordered children, a focused edited field and reconnect directly to a later snapshot. Keep the host’s canonical state authoritative.

4. **Improvement — WP4 screenshot bootstrap and execution**

   **Evidence:** Baseline generation relies on a manual workflow artifact round trip, while acceptance runs `npm run a2ui:screenshots`. The plan names an image digest but no complete container invocation or exact Node/npm pins. Image execution was not probed.

   **Implementing-agent failure mode:** The implementation reaches its final gate without committed baselines or compares images generated on a different architecture/runtime. Running the listed command alone does not establish the promised capture environment.

   **Correction:** Provide one exact command or repository wrapper used by both CI and baseline generation, with architecture, image digest, Node/npm versions, mounts and artifact paths. Define the initial-baseline bootstrap route and reviewer inspection step. State that unavailable matching execution infrastructure leaves screenshot qualification incomplete.

5. **Improvement — WP3 paging errors and storage exhaustion**

   **Evidence:** The plan preserves existing budgets/backpressure, introduces immutable revisions and permanent surface-ID reservations, and says corrupted deliveries are locally isolated. Cursor advancement, recovery from rejected deliveries and exhaustion behavior are unspecified.

   **Implementing-agent failure mode:** One corrupt revision repeatedly blocks a page, or clients silently diverge after skipping it. Repeated updates/deletions can exhaust retained storage without a defined user recovery path.

   **Correction:** Specify whether delivery rejection advances the cursor, when a fresh snapshot is requested, and how last-good state is displayed. Define budget-exhaustion responses, recoverability and any permitted compaction while preserving idempotency. Add observable rejection/recovery counters without payloads or identifiers, plus tests for a corrupt entry between valid revisions and a full store.
