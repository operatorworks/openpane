Historical O3b working note; superseded. See docs/review/o3b-known-issues.md.

# O3b stop: selected-content startup recovery was not extracted

Status: maintainer decision implemented for startup content recovery; caller and package gates remain separate.
Owner: OpenPane maintainer.
Condition: **false source assertion** in startup source parity.

Plan 03 requires current-schema corruption recovery tests to continue exercising
signed builtin fallback. The existing source's `UiStore.validateSelection`
checks selected, healthy and previous-healthy experience references at startup;
unavailable selected content becomes builtin with an advanced selection and a
visible fault. `tests/host/ui-store.test.mjs` records this behavior in its
repairable-content and unsupported-selected/healthy regression cases.

The extracted startup does not validate selected content. It verifies the
selection signature, departs old presence and updates existing deliveries. The
local facade projects `fault: null` unconditionally. S1's broad selection/state
source-parity mapping therefore does not establish this part of S2/S3 parity.

After building, reproduce through the public service and SQLite composition:

```sh
node --test tests/host/shell-server-content-recovery.test.mjs
```

The two enabled tests initialize disposable current-schema storage, select a
valid experience and publish an A2UI surface. They stop the owner, then use a
fresh SQLite connection to delete that experience content row or invalidate its
stored value. SQLite integrity still passes. They reopen with the same retained
authority, profile and selection key, and verify the returned signature and
retained publication identity before checking fallback. No signature is edited;
no database snapshot or authority is restored, and no live database is replaced.

Observed in both cases: startup succeeds and context still names the unavailable
experience hash, at the old sequence, with no diagnostic. Expected: the
source-preserving signed builtin fallback and visible fault. Both fail the
assertion that selected `experienceHash` is null. This is not evidence of a
falsely healthy hidden window or uncertain action replay; those other stop
conditions are not claimed.

Unblock by correcting the startup content-validation/recovery contract and
implementation in the extracted owner. Validate selected and fallback dependency
closures under authority admission. Define the durable signed fallback result,
its one-time replay/sequence/generation behavior and persistent diagnostic. Keep
profile/recovery authority stable for ordinary content repair, preserve display,
retained action admissions and saved work, and keep repair-by-reapplying fully
verified bytes available. Do not repair signatures, silently overwrite a corrupt
schema, rotate authority, delete publications or put another coordinator in the
host facade. Qualify missing, invalid and unsupported selected/fallback content,
restart idempotence, reapply repair and signer/transaction failure before
resuming the remaining caller migration and removing the old test owner.

The current-schema storage failure policy and recoverable content-reference
policy must be explicit and consistent with plan 03. An intended product change
to refuse this historical fallback requires the maintainer to correct the plan
and affected acceptance assertions explicitly; it must not be hidden by deleting
or weakening these tests.

The live host has been cut over to the public service, with passing local
socket/HTTP and actual Chromium paint/draft fixtures. The old embedded files and
legacy fixtures are still present and are not runtime owners. S4's deletion,
complete caller/native migration and regression gate remain unfinished. S5/S6
acceptance is not established by those two live fixtures.

## Additional observed stop: unsatisfied package closure

The required full verifier also fails in the existing external three-archive
React Chromium consumer, before `npm test`. Reproduce after building:

```sh
node scripts/verify-library-packages.mjs
```

Offline install, Node imports, public pure-ES/DOM type checks and server rendering
finish. `verifyReactConsumer` then times out at its committed-experience phase
assertion after the consumer's theme operation. The packed reference consumer
has not been migrated to the signed snapshot and verified-resource stager
contract. This is an observed failed package gate, not a qualified four-package
server consumer and not proof that all other legacy callers work.

Unblock by migrating `tests/library/reference-consumer.jsx` and its verifier to
real generated test keys, signed contexts and verified experience resources,
then pass the external browser consumer and the planned four-archive Node set.
Do not accept an unverified stylesheet, bypass the branded verifier or weaken
the committed-frame assertion to make archive qualification green. Complete the
remaining direct callers and native/host fixture migrations before deleting the
old test-only embedded files. The final private continuation report records the
verifier exit and absence of an aggregate test count when this earlier gate
fails.

## Maintainer decision and startup resolution

Preserve `UiStore.validateSelection` behavior. Under the same authority admission
and SQL transaction as startup departure, the extracted owner validates selected,
healthy and previous-healthy content and their bounded dependency closures.
Missing, invalid or unsupported selected content selects the installed signed
builtin at the next sequence, delivery generation and outbox position. The
recovery epoch, profile, request epoch, display publications and retained effect
admissions do not change. Unavailable fallback references normalize independently;
a valid selected context keeps its counters. The persistent profile fault is
projected by both service state and facade context/snapshot. A subsequent verified
selection clears it; refresh and ordinary restart retain it.

The fallback and its notice commit atomically. Repeated restarts do not advance
again. Signing, profile, outbox and commit failures leave the original state and
retry the same single fallback. No signature repair, schema overwrite, authority
rotation or display deletion occurs. Reapply can replace damaged content only
through the normal candidate verifier. Unsupported database schema/integrity and
unrelated database/admission errors still refuse startup.

Evidence: `shell-server-content-recovery.test.mjs` retains the original two
reproductions and adds unsupported selected data, missing executable dependency,
missing/invalid/unsupported healthy and previous-healthy content, restart
idempotence, verified reapply repair and signer/profile/outbox/commit rollback.
The focused content/service/SQLite recovery command passes 48 tests. This is
content-recovery evidence; it does not establish S4 deletion or S5/S6 acceptance.

## Packed-consumer resolution

The packed React consumer now receives a fixture generated with separate real
Ed25519 key roles. It verifies the signed snapshot with `createTrustedLoader`
and the shell envelope decoder, then stages the canonical verified experience
and scopes its verified original CSS. The committed-frame assertion remains.
Chromium runs without WebCrypto or Service Worker. No private key is written to
the consumer or archive; the verifier generates keys in memory per run.

`node scripts/verify-library-packages.mjs` passes the offline four-archive set
(core, shell, React and shell-server). The installed Node consumer imports the
root, SQLite and conformance entries and runs service conformance through a real
SQLite close/reopen. Separate Node type checks leave the browser/pure-ES checks
free of Node ambient types. The browser still imports only browser-safe entries.
This resolves the recorded packed-consumer stop; full S5 conformance and S4
caller/deletion acceptance remain separate.
