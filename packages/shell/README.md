# @openpane/shell

O2a type-contract foundation. Import types from `@openpane/shell`:
`WindowPort`, `ShellTransport`, `NativeBridgeV1`, `VerifiedExperience`,
`AuthorityEpochPort`, `UiRevisionV1`, `ShellContext` and `ShellFeedEvent`.
All declarations live in `src/contracts.ts` and depend only on public core
exports. The runtime entry is intentionally empty. Loader codecs, native
implementation and shell-server storage integration follow in O3.

The trusted loader constructs `VerifiedExperience` after resource verification.
A declaration alone supplies no verifier. Implementations must enforce bounds,
capabilities, exact conversation/window identity and fixed transport authority.
`AuthorityEpochPort` observes active ownership outside restored UI state and
fails closed when authority is missing. Revision, context, feed, operation,
action and acknowledgement identities carry `recoveryEpoch`. Context/feed
events take identity exclusively from their signed revision; their cursor
metadata contains only position and delivery generation. Observation starts
with a profile or resumes from one signed context, never two profile copies.
`ShellTransport.request` groups route-specific functions so inputs and results
are checked for both callers and transport implementations. A higher epoch
requires authoritative reset and retires earlier cursors and delivery cohorts.

Build order is core → shell types → UI consumers. The package has no React,
DOM, Node, provider or service dependency. `node scripts/verify-library-packages.mjs`
in the source checkout proves installation, runtime entries and pure ES types
from the emitted core/shell archives outside that checkout.
