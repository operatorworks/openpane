# Constructive refinement dispositions

The [first pass](pass-1/manifest.json) completed all three CLI seats. It reviewed a draft marked Blocked during panel work. The application-context record was confirmed throughout.

| Finding | Sources | Disposition |
| --- | --- | --- |
| Undefined action JSON and draft boundary | Opus F2, Sol 1, Grok 3 | Accepted in WP2–WP4. Use upstream action.event.context, with exactly the submit field binding or the select literal ID. The host resolves selection and only accepts bounded submitted text for a declared binding. Rejected custom keys inside event, which conflict with the upstream Action schema. |
| Durable action admission and native routing | Sol 2, supported by Opus F2 and Grok 3 | Accepted in WP3. UiStore transaction reserves against the current revision. Existing LocalHost submit durably admits before dispatch and exposes scoped receipt lookup. A separate UI reservation binds exact input and permits uncertain recovery without redispatch. Use one conversation service operation so both browser and native child use existing authorized service routing. This route and reservation are the material refinements under focused review. |
| Repeated create snapshot, stale IDs and drafts | Opus F6, Sol 3, Grok 2 | Accepted in WP4 with behavior qualified by disposable probes. Use official processor updates for model-only revisions and a fresh processor for graph changes. Rejected transmitting two representations and nonstandard explicit component removal. Focus/field compatibility controls draft retention. |
| Stable inline placement and history | Opus F3 | Accepted stable ordering test and explicit region semantics. Rejected journal anchors. Requirement is inline within the conversation, which a labeled region before the composer provides. Sequence is durable within that region and text history stays independently ordered. |
| Initial screenshot baseline bootstrap | Opus F1, Sol 4, Grok 5 | Accepted pinned Linux arm64 image and matching Node/npm. Add scoped feature push bootstrap with candidate artifacts and exact local container invocation. Keep comparison fail-closed and remove temporary trigger after reviewed baseline commit. The real root script desktop:build is present and retained. |
| Validator location, provenance, Zod and sequencing | Opus F6/F7/F10, Grok 4 | Accepted standalone contracts-owned validation, desktop peer checks and early WP2 SDK gate. Fixed the reserved Surface name after checking the upstream meta-schema. |
| Palette encoding and raw recovery | Opus F8 | Accepted 24 existing RGB checks, generated public export, new IndexedDB store with raw legacy export only, and preserved origin-local limits. |
| Fixture portability and image inventory | Opus F9, Grok 7 | Accepted distinct portable and host fixtures, and one portable fixed asset manifest. |
| Page limits, state recovery, tombstones | Opus F11, Sol 5, Grok 6/7 | Accepted explicit caps, cursor reset behavior, legacy DB namespace isolation and tombstone limits. Host diagnostics use categorical outcomes, with no payloads. |
| Provider-native activity path | Opus F5 | Documented exclusion. Existing local CLI and validated AG-UI projection suffice. No second renderer or adapter route. |
| Overview status, gates, questions and publication | Opus F4, Sol coverage, Grok 1 | Accepted explicit gates and open-question classification. Ready requires focused pass closure and local artifact verification. |
| Hub replacement evidence and follow-ups | Opus F12, Grok 7 | Accepted original sentence plus exact owner replacement, no hub edits. Explicit follow-up work packages preserve executable customization and defer MCP Apps execution. |

## Focused follow-up closure

All three [focused seats](pass-2/manifest.json) completed SHA-256 `41473cc9034ea0e3b3df6412f36ee6755f99182409732ebf3da78723a791211a`. Sol reported no material findings. Opus and Grok confirmed the routing or snapshot reconciliation and identified the same restart duplicate risk. The underlying architecture remains selected.

| Finding | Disposition |
| --- | --- |
| A crash after durable send admission but before UI receipt binding allows a new ID to bypass command deduplication | Accepted from Opus and Grok. WP3 binds the original actor and command ID, recovers the receipt after restart before permitting an overlapping submission, and surfaces the admitted/pending/uncertain status without dispatch. With a proven absent receipt, only an explicit same-ID retry of the stored command can proceed, after scope and revision checks. A focused failure test verifies one provider command after the receipt-bind crash. |
| First comparison must run before removing the bootstrap trigger | Accepted from Opus. WP4 requires a green comparison on the pushed baseline commit before removing the temporary feature push trigger. The manual generation job is for post-merge maintenance. |
| Provisional overview status | Closed. All seats completed and there is no unresolved material finding. Named SDK, live action and screenshot acceptance remain implementation gates. |

Local source confirmations after the focused packet include UiStore.present session fields, the root-model replacement probe, the official release announcement date, and existing HomeSurface/homeLayout fallback. WP3 records subscription identity in the existing per-window session path and retains the exact scope checks. No implementation checks requiring changed production code or committed PNGs were run.
