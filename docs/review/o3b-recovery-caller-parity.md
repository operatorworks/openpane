Historical O3b working note; superseded. See docs/review/o3b-known-issues.md.

# Signed recovery caller parity

Migrating the native recovery regressions to the public service exposed clear
caller/source gaps. The original assertions remain enabled with generated trust
keys, independent real public owners, original signed request authority and
awaited close before retained state cleanup.

- A held older state could overwrite counters advanced by a restore receipt.
  Same-epoch snapshots below the known sequence/generation are now ignored. A
  receipt older than a newer polled selection retains that selection's signed
  context as well as its rendering projection. Epoch comparison comes first.
- Signature verification adds an asynchronous boundary after a context reply.
  Binding-in-flight now covers verification after receipt of that reply through
  native binding completion. Restore's existing binding checks therefore cannot
  report success while a newly received identity is awaiting native acceptance.
  An unanswered/offline context fetch does not hold the binding gate.
- The original host distinguishes a stale expected selection revision from a
  replay body conflict. Public ShellSelectionConflict preserves neutral
  `conflict` while carrying the current sequence; the local transport retains
  `stale-revision` and its original bounded diagnostic.
- Inline-only desktop connections no longer invoke child relay publication.
  They retain native restore controls without declaring native child support.

The recovery fixtures use the real async facade and public SQLite service;
transport errors use the host's actual failure projection. Multi-owner fixtures
explicitly register their separately generated trust roots. They neither infer
trust from request syntax nor re-stamp saved requests. Native confirmation tests
read generation from the signed authority envelope and verify it. Portable
native qualification remains distinct from real desktop runtime qualification.
