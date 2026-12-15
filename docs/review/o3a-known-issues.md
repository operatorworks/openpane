# O3a known issues (accepted minor findings and open platform qualification)

Work package O3a (signed shell formats in `@openpane/shell` and extraction of native
chat window/storage primitives into `packages/shell/native`, branch
`feat/openpane-o3a-shell`) went through three correctness review-gauntlet rounds
with three seats (Opus, Sol, and agy as the Grok-seat substitute). That is the
project cap. Every real critical or important finding was reproduced by the
project lead and fixed. The minor findings that remained after the final
correctness round are recorded below as accepted known issues. The standing
defaults apply: no active users, no backward compatibility, no feature flags.

## Review history

| Round | Reviewed commit | Outcome |
| --- | --- | --- |
| Pass 1 (correctness) | `35a75fcd` | reproduced important findings fixed in `0aefa168` |
| Pass 1b (correctness) | `0aefa168` | reproduced important findings fixed in `608fd1a7`, `4df6735a` |
| Pass 1c (correctness, final) | `4df6735a` | four reproduced important findings fixed in `76a5ebef`; minor findings accepted below |

The four important findings fixed in `76a5ebef`: comments inside `URL(...)`
arguments (`URL(icon.png/**/)`), comment delimiters inside unquoted CSS
url-tokens hiding bad strings or imports, `Worker` reached through an alias,
and asset bytes that do not match the signed binary MIME type (for example GIF
bytes declared as `image/png`).

## Accepted minor findings

1. **`image()` string URLs are not checked by the stylesheet validator.**
   `packages/shell/src/stylesheet.ts` checks references in `url()`, `src()` and
   `image-set()`/`-webkit-image-set()`, but not the CSS Images 4 `image()`
   function, which also takes a string URL. A signed stylesheet containing
   `image("https://...")` passes verification. A lead probe in Chromium showed
   that Chromium did not request the remote URL for `image()`, so the practical
   impact is limited; still, the validator should cover every CSS function that
   takes a URL.
2. **`loader.feed` depends on its receiver.** `createTrustedLoader().feed` calls
   `this.context(...)`, while the other loader methods use only closure-captured
   helpers. Calling `feed` unbound, for example after destructuring
   `const { feed } = loader` or passing `loader.feed` as a callback, throws a
   `TypeError` instead of validating the event. Always call `loader.feed(...)`
   on the loader object.
3. **`licenses/acorn-LICENSE` is allowed but not required by the packed-archive
   gate.** `scripts/verify-library-packages.mjs` requires every other bundled
   third-party license in the `@openpane/shell` archive but only allows the Acorn
   license. The license is currently included; the gate would not catch its
   removal. Fixed in FIX4: the shared shell inventory now requires the Acorn
   license and every shipped native crate file.
4. **Desktop lock changed during the extraction.** The new native crate pins
   `getrandom = "=0.4.4"`, which moved the reference desktop lock from getrandom
   0.4.3 to 0.4.4 and r-efi from 6.0.0 to 7.2.0. The shared-crate versions in
   `packages/shell/native/Cargo.lock` and `apps/desktop/src-tauri/Cargo.lock`
   agree (checked by `tests/desktop/shell/native-lock.test.mjs`), but the
   extraction was not dependency-neutral for the desktop app.
5. **`packages/shell/native/target` is not gitignored.** Running the crate's
   default Cargo tests in a clean checkout leaves generated Rust output that
   enters source fingerprints, so later host or browser artifact checks can
   report dirty product source although no source changed.
6. **`parseShellArtifact` asset-count limit can be bypassed by a custom
   iterator.** It checks `input.assets.length` before converting the input with
   `Array.from`, and does not re-check the resulting array length. An array with
   `length === 1` and a custom `[Symbol.iterator]` can yield more than 256
   entries. Signed artifacts arrive as parsed JSON arrays, which have no custom
   iterator, and the byte and per-asset limits still apply.
7. **Executable checks are a format constraint, not a sandbox.** After FIX3,
   references to `Worker`, `SharedWorker`, `importScripts`, `serviceWorker` and
   worklet names are refused, but the check is syntactic and code is parsed as
   ES2023. Code that builds such names dynamically at runtime is outside what a
   static format check can prove; the shell format assumes trusted, reviewed
   experience code plus the runtime content security policy.
8. **A documented Mac qualification command runs Linux-only assertions.** The
   O3a documentation of the Mac check includes commands that rely on Linux
   `/proc` (procfs) process assertions and will not behave the same on Darwin.
   Use the platform qualification commands listed below instead.

## Platform qualification still open (needs hardware not reachable from Linux)

All results below are Linux aarch64 results. They are not Mac or iOS
runtime evidence.

| Item | Done on Linux | Remaining hardware/toolchain and qualification |
| --- | --- | --- |
| Darwin `drainKilledGroup` / `killOwnedGroup` | Existing Linux process suite plus three simulated-Darwin tests: 45/45 pass. Simulation checks group probes, ESRCH versus EPERM, bounded/cancelled drains, owned-group fallback signal and departure. All simulated signals/spawns are mocked. | A real Mac running Node 24.22.3/npm 11.19.1. Build with `npm run build`, then `node --test tests/host/ui-pup.test.mjs tests/host/ui-pup-darwin.test.mjs`. The former runs real guardian/launcher process groups on Darwin; the latter remains a simulation even on Mac. Record actual Darwin results, especially cancellation, killed guardian and surviving helpers. |
| iOS Metro/Hermes | Native npm lock installed with `npm ci --prefix apps/ios/native --ignore-scripts --no-audit --no-fund`. Real Metro 0.84.6 production iOS bundle built; public `@openpane/react/theme`, core tokens and native primitives resolved. `node scripts/verify-ios-javascript.cjs` repeats the resolution check after workspace build. Hermes podspec normalization ran twice successfully (idempotent). Packaged `linux64-bin/hermesc` is x86-64 and returns exec-format error on aarch64, so compiler/runtime was not exercised. | A Mac with Xcode and an installed iOS Simulator runtime, CocoaPods 1.16.2, Node 24.22.3/npm 11.19.1 (React Native 0.86.0/native lock). Run `npm run ios:prepare`, `npm run ios:run -- SIMULATOR_UDID`, `npm run ios:verify -- SIMULATOR_UDID`. This qualifies embedded Hermes compilation and offline simulator relaunch. The prior reference used Xcode 26.2/iOS 26.3.1; record actual versions for this candidate as described in `docs/qualification/ios-app.md`. No new simulator result exists. |
| Extracted native crate / Tauri | Rust 1.99.0, Cargo 1.99.0. Default-feature `cargo check --locked` and `cargo test --locked -j4` pass, 40 tests, both in checkout and unpacked shell archive. Window/storage source now belongs to the crate; reference app imports it. Desktop-feature crate and reference app `cargo check` and `cargo test` were attempted at four jobs: missing GLib/GObject development pkg-config metadata prevents compilation. No system packages were installed. Browser production build and archive Chromium verification pass separately. | A Mac with Xcode command-line tools, Rust >=1.90, the pinned Tauri 2.12.5 closure, Node 24.22.3/npm 11.19.1. From unpacked npm source run `cargo check --locked --manifest-path native/Cargo.toml --features desktop -j4` and `cargo test --locked --manifest-path native/Cargo.toml --features desktop -j4`. In the reference checkout run `cargo check --locked --manifest-path apps/desktop/src-tauri/Cargo.toml -j4`, `cargo test --locked --manifest-path apps/desktop/src-tauri/Cargo.toml -j4`, then `npm run desktop:bundle`. Launch and exercise production scoped windows, reservations, draft transfer, close/reopen and stable-origin storage per `docs/qualification/desktop-macos.md`. A Linux Tauri build would additionally need provisioned GTK3/GLib/WebKitGTK development libraries; the app also retains Apple framework dependencies. |

The O3a early Mac loader smoke is **not qualified**. Portable loader helpers
verify separate release/selection signatures and the closed byte inventory;
the packed browser check disables WebCrypto and Service Worker before import.
That is not an actual non-secure overlay delivery run or a Mac custom-protocol
loader test. No wildcard remote IPC permission or launcher URL relaxation was
added to bypass qualification. The native app still uses its existing loading
path; a manifest-backed custom-protocol adapter/activation harness is not
implemented by this source extraction. O4 native publication remains blocked.

For the early Mac loader gate, the Mac candidate must integrate that trusted
adapter/harness and record its exact runnable command before qualification.
There is currently no command that proves this missing integration. Required
observations: verified bundled module and digest-checked assets with correct
MIME/CSP; same app-owned IndexedDB origin across two signed revisions; rejected
foreign navigation/iframe/window/IPC; recovery reachable after a bad candidate;
scoped reservations and drafts retained. Actual notify/share/app-owned keychain
roundtrip and OS denial handling need the corresponding native bridge adapters,
which the portable bridge validators do not claim to implement. The existing
`experience-probe` fixture can supplement reference smoke (`cargo build
--manifest-path apps/desktop/src-tauri/Cargo.toml --features experience-probe
--bin experience-probe`, then `node tests/desktop/experience-probe/run.mjs`),
but its synthetic broker is not evidence for production editor or signed-loader
behavior. H5 format tests pass; O3b/C2a durable restore/cohort tests and the
Mac loader gate remain open before O4 publication.

Lead full npm run verify at 76a5ebef: exit 0; 5,361 tests, 5,341 passed, 0 failed, 20 skipped. The packed shell verification ran in Chromium with
WebCrypto and Service Worker disabled before the module loaded. No A2UI
renderer or AG-UI fork code changed, so their separate screenshot/fork gates
were not required for this work package.

## Accepted minor maintainability findings (pass-2)

The maintainability pass (pass-2, reviewed at `cb979a80`, three seats: Opus, Sol,
and agy) reported two important findings and a set of minor ones. The important
finding about the duplicated shell package inventory was fixed in `91d624b9`:
`scripts/lib/shell-package-inventory.mjs` is now the single declaration used by
the build and by both the archive allowlist and the required list, the required
list now includes `licenses/acorn-LICENSE` and every shipped native crate file,
and the build rejects undeclared bundled inputs. The duplicated platform
qualification table was also consolidated into this document. The Sol finding
that the iOS verifier could exceed four Metro workers was rejected: Metro's
`loadConfig` applies the `maxWorkers` argument after the config file, and
`apps/ios/native/metro.config.cjs` does not set `maxWorkers`. The minor findings
below are accepted as known issues and left for later work:

9. **Acknowledgement and action identity parsing is duplicated.**
   `parseAcknowledgement` in `packages/shell/src/identity.ts` re-decodes the same
   signed revision and content fields that `parseUiRevision` decodes, and
   `assertCurrentAcknowledgement` compares them field by field. The
   acknowledgement `visual`/`placement` unions are restated instead of coming
   from core's `UiAcknowledgement` type. `parseActionIdentity` and
   `assertCurrentOperation` rebuild a sub-object with `Object.fromEntries` to
   reuse `parseOperationIdentity`, and `assertCurrentOperation` ignores unknown
   extra properties while `assertCurrentAcknowledgement` parses strictly.
10. **Keychain slots are decided twice.** `APP_KEYCHAIN_SLOTS` lists the allowed
    application keychain slots, but `validateKeychainSlot` checks the literal
    `'shell.preferences'`. `validateKeychainWrite` also widens the narrowed slot
    back to `string`.
11. **Public format functions re-parse on every entry.** One trusted-loader
    `executable()` call parses the same artifact four times and the revision
    twice, and no type marks a value as already parsed.
12. **`UiRevisionV1.contractVersions` is typed too loosely.** It is
    `Readonly<Record<string, number>>`, while the codec accepts only
    `{ core: 1, shell: 1, bridge: 1 }`.
13. **`revisionSigningBytes` requires a placeholder signature.** It validates
    through `parseUiRevision`, which requires the 128-hex signature field and
    then discards it, so signers must supply a placeholder such as
    `'0'.repeat(128)` before computing the bytes to sign. This is an API
    ergonomics issue for future signers, not a verification gap.
14. **Stylesheet validation is split across overlapping layers.** A hand-written
    character scanner (`validateStringTokens`) runs before the
    PostCSS/postcss-value-parser pass, so several downstream checks for escaped
    names and comments are unreachable. The rules are correct but harder to
    maintain when CSS URL handling changes.
15. **`createTrustedLoader` does not validate its policy up front.** Malformed
    hex keys, empty installation/profile identifiers or a non-function
    `parseExperienceBundle` are accepted at construction and fail only when a
    method that uses that field is called.
16. **`@import` of a declared non-CSS asset passes.** A stylesheet can
    `@import` a declared JSON asset; verification accepts it and the browser
    drops the import because of the served MIME type.
17. **The simulated Darwin drain tests cannot detect procfs access on Darwin.**
    Their throwing mock is caught by the production fallback and is never
    asserted, so the tests would stay green if the drain started scanning
    `/proc` on Darwin.

## CI verify-time growth (not fixed in this change)

In CI, the `npm run verify` step of the `Linux package verification` job took
623 s on main at `79a32f0d` and 833 s on this branch (run attempt 2, 5,361 tests,
5,341 passed, 0 failed, 20 skipped). The job was cancelled both times by its
15-minute `timeout-minutes` limit, the second time during the post-job npm cache
save after the verify step had already succeeded. On the Spark, the full test
phase of `npm run verify` took about 270-295 s on the O2b follow-up branch and
255-267 s on this branch, so the branch is not slower there. The 57 new O3a tests
add under 1 s of test time in CI, and none of them waits on real timeouts (the
simulated Darwin drains use 25 ms and 1,500 ms budgets with mocked process
calls). The extra CI time is spread across many existing tests, each somewhat
slower, with no single slow new test or redundant build identified. The cause is
therefore not established; runner speed variation is the likely explanation.
The `Linux package verification` job limit is raised from 15 to 25 minutes to
leave headroom; earlier main and feature runs had also been cancelled at the
15-minute limit.
