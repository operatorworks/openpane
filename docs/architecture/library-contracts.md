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

## UI service and recovery authority (O3b)

`@openpane/shell-server` owns selection CAS, retained replay, frozen cohorts,
paint/placement, content retention, durable feed, A2UI publication and action
admission. The host composes `createShellService` with one SQLite store,
authorization, release/selection keys, immutable source/build ports, clock,
external authority/admission and the retained action journal. `UiService` is an
asynchronous transport projection. The embedded UiStore and display engines have
been deleted; host routes and CLI call the public service.

`ShellStore.transaction` and `readSnapshot` both run under the external admission
lock before acquiring the adapter connection. `createTransactionStore` can wrap
a custom `ShellConnection`; escaped calls, nested transactions and mutations in
read snapshots refuse. `@openpane/shell-server/sqlite` implements the public
repositories. Schema 5 retains publication history, original receipts, current
surfaces and the head independently in one transaction. Reads validate all four
and refuse damaged publication metadata while status retains the original
receipt. No corruption repair or automatic layout migration occurs.

Recovery epoch is retained outside restorable UI SQL and signed with profile,
sequence and content hashes. Offline restore stages the chosen SQL or builtin
reset, advances authority before replacement, commits one signed reset and
activates authority only after the reset commits. Crash reconciliation completes
that marker exactly once. Missing authority, keys, journal or active-owner SQL
refuses startup. Missing/unsupported selected content uses the qualified signed
builtin fallback with a durable visible fault notice and preserves older rows.

Relay carries the originating recovery epoch, and compaction requires
expectedRecoveryEpoch before replay or mutation in its admitted transaction.
Request compaction epoch and reserved builtin recovery generation remain separate
from recovery epoch, selection sequence, delivery generation, feed position,
surface revision and native binding revision. Exact replay uses the original
operation identity; ordinary compacted IDs expire, while the current reserved
builtin replay remains available. Compaction does not delete drafts, current
surfaces/tombstones, external action reservations or native intents. Pending
ordinary waits require explicit abandonment. Prune protects selected, healthy,
cached and potentially visible content.

Core delivery receipts and placement envelopes carry `UiDeliveryIdentity`.
Display subscriptions, cursors and pages carry profile/recovery identity.
Shell-owned context/snapshot admission verifies the signed context before
checking every neutral identity and rendering projection. Higher epoch requires
an authoritative snapshot even with smaller sequence/generation. Clients retire
pending appearance/ACK/cohort/subscription authority while retaining the
conversation's editor, draft, attachment and command stores. Generation/position
cannot override signed selection. Unsigned UI context/snapshot admission exports
are removed.

A2UI action admission retains its original command, actor and control identity in
an external journal before dispatch. Conversation reservation runs inside the
caller's asynchronous admission exclusion. Restored UI SQL cannot redispatch an
already admitted control; uncertain original reservation remains uncertain until
original receipt evidence resolves it. No host-side coordinator or second
mutable head is introduced.

The four-archive offline consumer imports every public entry, checks pure/Node
and DOM types, and runs shared service/interaction conformance against SQLite
and a separate asynchronous adapter. Exported conformance also qualifies display
storage, coupled-write rollback and retained action journals. Portable tests do
not close the separate Mac native loader/runtime, iOS, private-overlay origin,
Crew/Postgres or O4 publication gates. No pairing or attestation is required.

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
O3b adds the local SQLite/external-authority restore and durable cohort proof.
Crew/Postgres restore remains a separate C2a gate.

The reference desktop app consumes `openpane-shell-native` from the shell
package's native source. Existing window reservations, labels and origin-based
storage moved together. App keychain/provider setup and local supervision stay
in the desktop app. Portable Unix storage tests run both in the checkout and
from unpacked npm archives. The Mac loader origin/module/CSP/IPC and native
runtime smoke remains unqualified, so H5/O4 publication is still blocked.
No custom-protocol loader or new native executable activation transport is
claimed. The Node storage service described above is the O3b self-consumer.
