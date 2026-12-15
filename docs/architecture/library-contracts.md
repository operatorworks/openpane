# Core extraction and shell contracts

O2a moves neutral contracts, transcript projection, delivery reducer, A2UI
catalog/schema/fixtures/validator and token data to `@openpane/core`.
The existing client store retains its draft/outbox/frontend journal. Qualified provider runtime values and service transport remain in internal
adapter contracts; neutral compatibility declarations, wire/SDK version constants
and service failure vocabulary now live in core.
`@openpane/react/theme` retains React context; pure token/theme construction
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
post-restore authority. `packages/react/src/store/store.ts` retains exact command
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

## React extraction (O2b)

`@openpane/react` owns the application/controller, conversation/composer,
approvals, A2UI renderer, theme, Home, experience application, draft/editor
storage and window coordination. The original store, outbox and frontend tool
journal moved with those consumers; there is one implementation. React SDK,
frontend-tool generations and DOM primitives share that package's module graph,
so extensions and the controller use the same tool registry and theme context.
The retained SDK is the server/provider contract consumer; the retained client
workspace contains browser/mac service adapters. The native primitive workspace
consumes the public theme. Obsolete entries are removed after caller migration.

The reference app supplies the source factory, qualified client compatibility,
provider presentation, composer agent picker, setup/settings content, resource
stager and native RPC adapter. `BrowserApplication` requires a controller;
`WindowRuntime` requires its source, UI request and window ports. Generic view
storage remains injectable at the controller. App entries retain local browser
and Tauri loading, provider setup and service identity. The shell-owned
WindowPort, ShellTransport, NativeBridgeV1 and VerifiedExperience types are
imported from the O2a package, without another declaration. The existing native
reservation protocol remains distinct from the future O3 bridge implementation.

`ConversationSource` requires explicit scope and execution-lane authority at its
conversation boundary. Its capabilities cover listing, opening, observing,
sending, decisions, cancellation, command status and display reads/actions.
The qualified service session exposes images, permission revocation, search,
continuation and extension operations. The source adapts the existing store
port and preserves command IDs/bodies, rather than owning another journal.
Aborting observation closes only that feed. Backend run identity and admission
remain authoritative. Unsupported operations return typed unavailability and
remove unavailable commands from source-supplied agent capabilities.

The build orders core → shell types → generic contracts/SDK → React → app
consumers. Package runtime and declaration closure folds required generic SDK
and renderer code into the archive, with licenses. The bundled Lit dependency closure
retains its browser/Node conditional entries; browser bundling selects the
browser entry and excludes the Node shim. React and React DOM are exact peers
with one installed instance. The archive verifier installs only core, shell,
React and declared peers in a disposable consumer outside the checkout. It
imports every runtime entry, compiles pure-ES core and strict DOM React types,
bundles and exercises the real controller, composer, A2UI action, theme and Home
in Chromium. It also verifies the public catalog image, resolved dependency
graph and allowlisted archive contents.

O3 still owns signed experience loading. This extraction injects the existing
local host's validated resource-loading path into ExperienceScope; it does not
claim signed revision or database-restore conformance. The remaining H5 gates
above are unchanged.

The source's `ConversationSourcePort.admit` checks local capability admission before
the single store reserves a command ID or creates an outbox/frontend capture entry.
Permission revocation remains distinct from approval decisions. Qualified sessions
apply the same listing/status capability checks as the explicit source methods.

`WindowStoragePort` and `WindowViewStorage` expose structural editor storage for
window runtime/coordinator composition; `browserWindowStorage` is the IndexedDB
reference implementation. `UiConnection` accepts `UiRecoveryStorage` separately
from its request transport. `DesktopWindowPort` is the retained native reservation
RPC/event port, publicly exported for composing the existing app protocol. It is
distinct from shell-owned `WindowPort.openWindow`, whose implementation is O3.
The runtime validates that its native context and injected port identify the same
document. `onReload`/runtime `reload` and preference `fileExport` let the embedding
app own document navigation and native download policy.

## Signed formats and native source (O3a)

Shell now emits portable runtime codecs as well as the original type owner.
`packages/shell/README.md` freezes the descriptor/selection domains, canonical
bytes, signature encoding, mandatory versions and asset capacities. The trusted
loader verifies separate release and selection authorities, exact profile/epoch
and content identities before exposing resources or branded experiences.
Recovery/context/feed and operation/action/ACK tests exercise missing/stale
epochs and higher-epoch reset. This closes the format-codec slice of H5;
external-authority database restore/durable cohort conformance stays O3b/C2a.

The reference desktop app consumes `openpane-shell-native` from the shell
package's native source. Existing window reservations, labels and origin-based
storage moved together. App keychain/provider setup and local supervision stay
in the desktop app. Portable Unix storage tests run both in the checkout and
from unpacked npm archives. The Mac loader origin/module/CSP/IPC and native
runtime smoke remains unqualified, so H5/O4 publication is still blocked.
No custom-protocol loader, server storage coordinator or new runtime transport
is claimed by this extraction.
