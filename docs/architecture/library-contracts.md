# Core extraction and shell contracts

O2a moves neutral contracts, transcript projection, delivery reducer, A2UI
catalog/schema/fixtures/validator and token data to `@openpane/core`.
The existing client store retains its draft/outbox/frontend journal. Provider
runtime identities and service transport remain in `@openpane/contracts`.
`@openpane/theme/react` retains React context; pure token/theme construction
is `@openpane/core/tokens`. Repository consumers use public exports directly,
with no old-entry re-export shims.

`@openpane/shell` initially exports types only. `src/contracts.ts` is the single
owner of WindowPort, ShellTransport, NativeBridgeV1 and VerifiedExperience.
It imports only public core types. O2b consumes these ports; O3 extends this
package with codecs/loader/native source. AuthorityEpochPort is a type for the
injected shell-server authority, not a second authority implementation.

## H5 disposition

Source review against reviewed O1 head `2862f72` found several distinct counters:
`apps/host/src/ui-store.ts` stores the request `epoch` and builtin
`recoveryGeneration` beside UI selection state; `ui-protocol.ts` validates
EPOCH:UUID request IDs and delivery envelopes. Neither is the proposed external
post-restore authority. `packages/client/src/store.ts` retains exact command
identity; its delivery reducer (now core) rejects regressing conversation
cursors and gaps. `window-runtime.ts` uses native reservation/binding and
recovery sequences. A2UI display live cursors use the store request-compaction epoch; their
sequence and surface revision/publication/action identities remain
conversation-scoped. UI selection revision and delivery generation track
appearance independently; native own-intents history has another epoch. None of
these counters should be silently renamed to recoveryEpoch.

The plan describes signed shell revisions and external recovery authority as
new work, rather than existing O1 behavior. No contradictory source assertion
was found in the O2a prerequisite. O1 runtime formats and behavior remain
unchanged during extraction. New core shell vocabulary requires recoveryEpoch
on revision, operation, receipt identity, cursor, action and ACK. The signed
UiRevisionV1 is the sole identity in each shell context/feed event; feed
position and delivery generation are independent metadata with identity keys
excluded even on pretyped cursors. Observation resumes from the signed context;
a fresh subscription carries only its target profile. Operation receipts take
epoch from their operation identity and carry only the resulting sequence. Shell types expose
AuthorityEpochPort.observeOwnership for active-owner admission. The future
implementation must sign that epoch with profile/sequence/content identities,
reject missing authority, and never derive it from restored UI state.

Core's pure ordering helper validates safe nonnegative counters, orders by
`(recoveryEpoch, sequence)`, refuses cross-profile comparisons, rejects stale
epochs even with larger sequences,
and requires reset for a higher epoch. Unit and compile tests cover these
rules and required epoch fields. These are contract tests, not evidence of
database restore conformance.

The root clean build orders core → shell public type exports → existing UI
consumers. The packaging verifier installs only emitted core/shell archives in
a disposable external consumer, imports every documented entry and compiles
shell types through core public exports under ES2023 without platform ambient
types. O2b must extend this evidence to the extracted React package; that
package does not exist in O2a.

O3b/C2a own restore conformance: advance externally retained authority after
restoring older state; admit/sign the active epoch; force authoritative
snapshot/reset; reject old manifests/cursors/actions/ACKs despite larger
sequence or matching generation; retire pre-restore cohorts and preserve local
drafts. O3a owns signed-format codecs and native loader qualification. H5 stays
open for those proofs before format publication/O4. O2a satisfies the
source-grounded review and clean core → shell-types public-export build slice.
