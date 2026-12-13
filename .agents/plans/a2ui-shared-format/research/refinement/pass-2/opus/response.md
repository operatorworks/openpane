# Focused review: action boundary, admission, reconciliation, bootstrap

**Verdict.** The revised action service boundary closes the routing gap. Actions now go through the existing conversation service with UiStore presence, subscription and scope checks, which matches how chat clients already submit. Snapshot reconciliation is also closed: full canonical snapshots, data-only `updateDataModel` at `/`, and a processor rebuild on graph change match the probe showing that a repeated createSurface is ignored. Three material issues remain.

## P1: Restart "uncertainty" causes avoidable double dispatch

**Evidence.** WP3 sets `clientCommandId` to the namespaced request ID. `SqliteStore.admit` runs before provider dispatch and returns the existing receipt for duplicates. `ConversationPort.receipt` looks up actor-owned commands. Despite this, WP3 says a reservation without a stored receipt "reports uncertainty and never auto-dispatches", and that the user "can click again with a fresh request ID."

The problem is the crash window after durable admission and before the receipt is bound. In that window the action has already been admitted and will run. The fresh-ID click then admits it a second time, and the agent receives the action twice.

The repo already has what is needed to resolve this deterministically:

- If `receipt(clientCommandId)` exists, the command was admitted.
- If it is absent, the command was not admitted, because admission is transactional.
- Resubmitting the stored normalized command under the same ID is idempotent.

**Correction.** Replace the uncertainty state:

1. On restart, or on a duplicate request ID, look up the conversation receipt by the reserved `clientCommandId`.
2. If found, bind it to the reservation and return it.
3. If absent, mark the reservation `not-admitted`. A same-ID client retry may resubmit the stored command verbatim, with no fresh revision checks because the reservation already passed them. A fresh-ID click then goes through normal validation.
4. Persist the exact submit actor in the reservation. Lookups for duplicates and recovery must use that same actor, not whichever window principal sent the retry.

Update the "after durable submit admission and before storing the resulting receipt" test. It should expect the original receipt to be recovered with no second admission, not an uncertainty result.

## P2: Bootstrap can drop CI comparison before baselines are proven

**Evidence.** WP4 says to remove the temporary feature-branch push trigger "after committing reviewed baselines." The handoff requires `npm run a2ui:screenshots` to pass "in the pinned WP4 container or Linux CI" before the gauntlet, and the local runtime may not be able to run the arm64 container.

There is a second problem. GitHub only dispatches `workflow_dispatch` for workflows present on the default branch. The new manual generation job therefore cannot be dispatched from this branch before merge. Bootstrap depends entirely on the push trigger.

**Correction.**

1. Push the baseline commit while the trigger is still present.
2. Require a green read-only comparison run on that commit and record its run ID.
3. Remove the trigger in a separate later commit.
4. In WP4, state that the `workflow_dispatch` generation job is for post-merge updates only, and that pre-merge bootstrap uses the push trigger.

## P2: Overview status and gates are stale

**Evidence.** `00-overview.md` still reads "Status: Blocked" and says that action route and admission design are "in focused panel refinement." The request requires a non-Blocked plan when there are no blocking questions, and the overview lists none.

**Correction.**

1. After applying the P1 change, set Status to Ready.
2. Replace the refinement sentence with a one-line summary of the selected design.
3. Keep "confirm native/browser action request and durable receipt behavior" as an implementation integration gate, not a planning blocker.
4. Add the restart receipt-recovery test to that gate's acceptance.

No other material findings on the action service boundary, snapshot reconciliation or screenshot determinism.
