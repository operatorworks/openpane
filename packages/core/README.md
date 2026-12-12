# @openpane/core

Environment-neutral OpenPane conversation contracts, decoders and reducers.
This package has no runtime dependencies and compiles with only ES2023 and
`types: []`. The client store owns its existing journal; core owns its pure
delivery reducer.

Public entries:

- `@openpane/core`: conversation scope, run authority, command/receipt vocabulary,
  feed decoders, delivery reducer, experiences, display contracts and recovery ordering.
- `@openpane/core/conversation`: transcript types, activity parsers and projection.
- `@openpane/core/decode`: bounded JSON field decoders.
- `@openpane/core/image`: image identities and wire validation.
- `@openpane/core/output`: output identities and descriptors.
- `@openpane/core/a2ui`: catalog documents, validator, surface reducer and action encoding.
- `@openpane/core/tokens`: token data, palette validation and pure theme construction.

A2UI schemas, catalog, fixtures, asset manifest, PNG and upstream license ship
in the archive under `a2ui/`. Default design tokens ship under `tokens/`.
The image resource has a public `@openpane/core/a2ui/assets/openpane-mark.png`
export for bundlers; it is a resource entry rather than a JavaScript module.
The validator is generated at build time; Ajv is not a runtime dependency.

Recovery identity is `(recoveryEpoch, sequence)`, ordered lexicographically.
`uiRevisionDisposition` reports `reset` on a higher epoch regardless of sequence;
callers must fetch an authoritative snapshot before adopting it. It does not
perform recovery or authorize effects. Comparisons refuse identities from different
installations/profiles. See `docs/architecture/library-contracts.md` in the source
repository for the O1 and future shell distinction.
