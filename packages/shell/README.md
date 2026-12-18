# @openpane/shell

Browser-safe signed format codecs, trusted-loader helpers and native bridge
contracts. The only runtime package dependency is public `@openpane/core`.
Pinned crypto and syntax verification code is bundled with license notices;
verification needs neither WebCrypto nor a Service Worker. Native Rust source,
Cargo metadata, reference lock and license ship under `native/`.

`ShellArtifactV1` contains version 1, an entry path, an ordered asset inventory
`{path,mime,bytes,sha256}`, `libraryPinDigest` and `bridgeAbi: 1`. The inventory
order is significant. `artifactSigningBytes` is UTF-8 of the literal domain
`OpenPane/ShellArtifactV1` followed by one NUL and core `canonicalJson` of the
validated descriptor. `artifactHash` is lowercase SHA-256 of exactly those
bytes. The detached release signature signs those bytes directly using Ed25519.
`ShellReleaseV1` wraps the artifact, artifactHash and detached signature.

`revisionSigningBytes` uses `OpenPane/UiRevisionV1` plus NUL and core canonical
JSON of the validated revision excluding only `signature`. All other fields,
including installation/profile, recoveryEpoch, sequence, exact executable and
experience hashes, and mandatory `{core:1,shell:1,bridge:1}` contracts are signed.
`experienceHash: null` selects builtin appearance. Keys are 32-byte lowercase
hex and signatures are 64-byte lowercase hex; verification uses RFC8032 strict
mode. The release and selection public keys are separate trusted configuration.
Signing stays outside this package and never needs private keys in the client.

The format caps shell bytes at 32 MiB, 256 assets, 8 MiB each. Paths are bounded
relative ASCII paths without empty/dot/traversal segments, escape syntax or
case aliases. MIME and extensions must agree. One bundled ES2023 module is the
sole executable. `validateClosedExecutable` parses real syntax and refuses
imports/reexports, dynamic imports and worker creation; it is a build constraint
for trusted code, not a sandbox. Other assets are inert resources. No execution
or resource fetch occurs during verification. Transport/archive adapters must
cap compressed input and streaming decompression, report accurate file/response
metadata, refuse redirects before reads and never follow symlinks. The byte
verifier checks the complete decompressed inventory, lengths, MIME and hashes,
then copies verified bytes. It does not implement an archive parser or network.

Keep `createTrustedLoader` in the trusted bootstrap. Supply configured public
keys, installation/profile and the existing bounded experience bundle parser,
including CSS and image validation. Its `experience` method verifies selection,
canonical bundle digest and manifest, then returns an immutable branded
`VerifiedExperience`. `isVerifiedExperience` recognizes only objects constructed
by that module instance. Candidate code receives results, never verifier policy.
`executable` verifies both signature authorities, selected hash and every asset
before returning bytes. The host still owns activation, candidate supersession,
checkpointing, last-healthy storage and recovery UI; these helpers do not mount
or navigate. The reference app's existing experience path is not silently
changed to signed server delivery by this package.

Context/feed identity comes exclusively from its signed revision; cursor
metadata carries only position and delivery generation. Higher recoveryEpoch
requires an authoritative snapshot/reset; old epochs refuse despite higher
sequence. Operation/action/ACK codecs require epoch, with admission helpers for
current authority and exact delivery/document identity. Durable authority,
cohort/replay/restore and shell-server storage remain O3b/C2a responsibilities.

`NativeBridgeV1` validates closed app-owned slots (currently
`shell.preferences`), bounded notification/share data and typed scoped window
requests. The caller never supplies URLs or keychain services. Native adapters
must additionally enforce actual caller/window authority and use the existing
single-editor reservation coordinator. Provider/owner credentials remain app
private. `browserBridge()` truthfully returns unsupported for every native
capability. These helpers do not claim OS notification, share or keychain
integration. The extracted Rust window/storage coordinator is the reference
native implementation; see `native/README.md` for feature and platform limits.

Build order is core → shell → UI consumers. The package verifier installs the
archives outside the checkout, checks pure ES declarations and verifies signed
code in Chromium with WebCrypto and Service Worker absent. Mac loader/runtime
qualification and actual non-secure overlay delivery remain explicit release
gates; see the source repository's O3a platform notes.

The `/experience` entry owns canonical experience bundle creation/parsing,
strict bounded PNG decoding, and scoped CSS transformation for browser and Node
consumers. `scopeExperienceCss(css, digest, images, assetUrl)` takes an app-owned
resolver for validated local asset names. It never grants authored CSS URL
construction authority. `verifyPng(bytes)` validates chunk structure, CRCs,
formats, bounded exact scanline output and consumed compressed input before
fully decoding pixels. Filesystem source policy remains in the local host.
