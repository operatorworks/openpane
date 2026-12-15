# O3b stopped at S1: customization resource closure

O3b is incomplete. S1 has provisional server/storage types, portable experience
validation, and a signed two-pass reference browser builder. S2–S6 have not
started. The ports are not frozen; no service, SQLite adapter, external recovery
authority or local coordinator migration is implemented.

The S1 build gate found a conflict between existing customization behavior and
the O3a signed artifact contract. The default reference application closes and
its actual fetched module/resources match the signed descriptor. Two existing
customization regressions do not close:

- `contained URL and CSS assets fetch exact committed bytes during browser activation`
  in `tests/customization/build/desktop-url-assets.test.mjs` emits `asset.txt`.
- `CSS assets retain string browser entries and explicit local Vite-named assets`
  in that file emits an extensionless inert resource named `client`.

Both require preserving exact committed bytes and URL/CSS resolution. The
existing `parseShellArtifact` extension/MIME allowlist in
`packages/shell/src/format.ts` has no plain-text or extensionless resource
representation. The builder refuses these resources with
`Unsupported fixed shell resource type`, before signing or publishing custom
output. Existing cleanup assertions remain enabled. No resource was dropped
from the signed inventory, no MIME was guessed, and no test was disabled.

Reproduce after a successful workspace build:

```sh
node --test tests/customization/build/desktop-url-assets.test.mjs
```

The broader prescribed build/static-preview/browser command ran 444 tests:
442 passed, 2 failed, none skipped. This is the S1 package-closure stop condition
from the execution handoff, rather than a passing S1 qualification.

Owner: OpenPane maintainer. Unblock by specifying an approved signed resource
contract for these existing inert resources, including path/MIME handling and
URL rewriting while preserving fetched bytes. Add format/resource conformance
for that decision and make both existing regressions pass. A deliberate product
restriction would also need an explicit plan correction; it is not inferred
from the current allowlist. Resume S1, including asynchronous adapter/lifetime
proofs, before implementing S2.

The existing UiStore remains the sole local revision coordinator. Its imports
now use the portable validator; no second local mutable revision head exists.
The three-package archive check passes, but four-package server conformance,
transaction/replay/recovery/paint acceptance and H5 restored-database proof
remain unimplemented. macOS loader/native and iOS runtime qualification remain
open. This work does not qualify O4 publication or native delivery.
