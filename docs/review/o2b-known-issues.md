# O2b known issues (accepted)

Work package O2b (React extraction into `@openpane/react`, branch `feat/openpane-react-extraction`) went through repeated review gauntlet rounds. Every earlier round's findings were fixed or dispositioned. The final correctness pass (pass 1c, reviewed at `49bdc806`, three seats: Opus, Sol, agy) still reported 19 findings (13 important, 6 minor) and 6 coverage-gap entries. On Dec 14 the project owner decided to **document the remaining findings and ship**, with no further fix or review rounds. The items below are therefore **accepted known issues**, not claims that the reports are wrong.

Most important items depend on unusual or adversarial custom `ConversationSource` / transport implementations (denied capabilities, mismatched scopes, throwing readers) or on host process edge cases. The project's standing defaults apply: no active users, no backward compatibility, no feature flags.

## Review history

| Round                                | Reviewed commit | Findings          | Outcome                                                        |
| ------------------------------------ | --------------- | ----------------- | -------------------------------------------------------------- |
| First round on older commit          | `899b1eb4`      | 142               | dispositioned (59 roots fixed, 17 rejected, 1 deferred to O3a) |
| Second round on older commit         | `8d53665d`      | 100               | dispositioned (36 roots fixed, 11 rejected)                    |
| Pass 1 (correctness, new skill flow) | `b3292f16`      | 28 (17 important) | all 21 roots fixed                                             |
| Pass 1b (correctness)                | `0e35a61c`      | 18 (11 important) | all 12 roots fixed                                             |
| Pass 1c (correctness, final)         | `49bdc806`      | 19 (13 important) | accepted as known issues (this document)                       |

The maintainability pass was not run, by the same decision.

## 1. Source-capability enforcement at call sites

Capability checks were previously spread across individual call sites. Resolved structurally in `c2f0c518` via a unified `SourceSessionGate` (`createSourceSessionGate` in `packages/react/src/conversation-source.ts`) that gates backend-facing session operations on live capabilities, cancellation, disposal and response scope identity.

| Severity  | Seat | File                                                       | Issue                                                                                                                                                                                                                                     | Resolution                                                                                                                                                        |
| --------- | ---- | ---------------------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| important | agy  | `packages/react/src/conversation-source.ts`                | Continuation start and earlier-segment controls bypass the source's `open`/`observe` capabilities (`session().continuation` forwards `start` without gating).                                                                             | Fixed in `c2f0c518`: gated `continuation` `start` on `open`, gated earlier-segment snapshots on `open`+`observe`, and updated `ContinuationNotice.tsx` controls.  |
| important | agy  | `packages/react/src/application/application-controller.ts` | `open()`, `install()`, `search()` and `reconcile()` do not consistently enforce capability policy and cancellation before backend calls and local side effects.                                                                           | Fixed in `c2f0c518`: routed `open`, `install`, `search`, `reconcile`, `list`, `create`, `displayRead` and `displayAction` through `SourceSessionGate`.            |
| important | Opus | `packages/react/src/conversation-source.ts`                | With `open` declared unavailable/denied/unsupported, a concluded provider conversation still offers "Continue" (or similar) actions.                                                                                                      | Fixed in `c2f0c518`: gated `continuation` `start` on `open` and disabled opening choices (`Continue`, `Try again`, `Start a new chat`) with refusal notice.       |
| important | Sol  | `packages/react/src/application/application-controller.ts` | Direct calls to the public controller search API can reach a structural source's session despite a declared `list` denial; an already-aborted search also reaches the backend and aborting a pending search can leave the caller waiting. | Fixed in `c2f0c518`: `SourceSessionGate.search()` enforces `list` capability and abort signals before dispatch and races pending waits against cancellation.      |
| important | Sol  | `packages/react/src/application/continuation-session.ts`   | If the source denies opening after a concluded chat is active, Continue still asks the provider to start a successor; opening policy is checked only when installing the successor.                                                       | Fixed in `c2f0c518`: `act()` enforces `open` capability before carry mutation or dispatch; status-only `check` lookup is preserved.                               |
| important | agy  | `packages/react/src/store/store.ts`                        | `submit()` and `retry()` do not re-check that the store is open inside the `enqueue()` callback, so a call made while an earlier draft save is in flight and `dispose()` runs can proceed.                                                | Fixed in `c2f0c518`: `submit()` and `retry()` call `requireOpen()` inside `enqueue()` before admission, capture, persistence or reservation.                      |
| important | agy  | `packages/react/src/application/application-controller.ts` | An asynchronous `ServiceConnectionLost` arriving during `start()` while awaiting prior disposal or acquisition is silently wiped out by `refresh(owner)`; `start()` sets `ready = true` early.                                            | Fixed in `c2f0c518`: `start()` tracks startup connection loss across closing/acquire and skips `refresh(owner)` when loss occurred or host is unavailable.        |
| minor     | Sol  | `packages/react/src/application/CustomizationModules.tsx`  | A structural source can expose an agent that supports sending while denying sends in the current session; the composer honors the denial but a template action stays enabled and reports a recovery error.                                | Fixed in `c2f0c518`: `ConversationModules` gates custom-tool availability on `actions.capabilities.send` and renders the source's refusal reason.                 |

## 2. Display and continuation isolation

| Severity  | Seat | File                                                     | Issue                                                                                                                                                                                                | Resolution                                                                                                                                                        |
| --------- | ---- | -------------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| important | Sol  | `packages/react/src/application/continuation-session.ts` | When an injected source delivers a snapshot for a different conversation on an earlier-segment feed, "Show earlier messages" displays that transcript as the requested predecessor's history.        | Fixed in `c2f0c518`: `SourceSessionGate.readTranscriptSnapshot()` validates snapshots with `@openpane/core` `applyDelivery` against requested scope and projection. |
| important | Sol  | `packages/react/src/application/display-state.ts`        | An injected ambient display transport can return a view labelled with the active conversation's scope but containing another conversation's publications; `ConversationView` renders those surfaces. | Fixed in `acd5c807`: `scopedDisplayView()` validates every publication scope on both ambient and standalone views (plus defense-in-depth in `DisplayClient`).     |
| important | Sol  | `packages/react/src/application/display-state.ts`        | If a standalone display reader throws synchronously while checking its connection, the effect throws and React removes the entire conversation, including the composer.                              | Fixed in `acd5c807`: `useDisplayView()` captures and invokes the reader inside an async `try/catch`, routing synchronous throws to the unavailable display state. |
| minor     | agy  | `packages/react/src/application/ExperienceScope.tsx`     | `ExperienceScope` reads `document.visibilityState` during render, so server-side rendering (`renderToStaticMarkup`) throws `ReferenceError: document is not defined`.                                | Fixed in `acd5c807`: guarded initial visibility state against `typeof document === 'undefined'` and synced visibility in the mount effect.                        |

## 3. Guardian pending-group bookkeeping

| Severity  | Seat | File                              | Issue                                                                                                                                                                 | Resolution                                                                                                                                                 |
| --------- | ---- | --------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------- |
| important | agy  | `apps/host/src/ui-pup-process.ts` | Capturing the Linux leader start time asynchronously in `ownership.on('data')` races with `guardian.once('close')` and `terminate()`.                                 | Fixed in `503915be`: `PUP_GUARDIAN` announces `${pid} ${leaderStart}\n` synchronously on fd 3, with synchronous `readFileSync` fallback in `ui-pup-process.ts`. |
| important | agy  | `apps/host/src/ui-pup-process.ts` | `pendingGroups` is keyed only by numeric PGID and cleared unconditionally, without checking that the deleted entry still belongs to the draining group.               | Fixed in `503915be`: replaced `Map<number, string \| null>` with `Set<PendingGroup>` keyed by distinct per-attempt identity objects.                       |
| minor     | Sol  | `apps/host/src/ui-pup-process.ts` | If the caller aborts after a successful guardian exit while process-group cleanup is still pending, `runPup` can resolve with usable stdout despite the cancellation. | Fixed in `503915be`: kept mandatory group drainage and checked `options.signal.aborted` before returning `{ kind: 'completed', stdout }`.                  |

## 4. Packaging and stylesheet

| Severity  | Seat | File                                             | Issue                                                                                                                                                                                                      | Resolution                                                                                                                                                        |
| --------- | ---- | ------------------------------------------------ | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| important | Sol  | `packages/react/src/application/application.css` | Importing the packed stylesheet can restyle an embedding app's own composer, notifications and action rows when they use matching class names; the rules apply even when no OpenPane component is mounted. | Fixed in `de7f832d`: scoped `.composer`, `.message*`, `.transcript` and `.action-row` with zero-specificity `:where(...)` OpenPane markers and added Chromium check. |
| minor     | agy  | `scripts/lib/verify-react-consumer.mjs`          | The packed SSR verification fixture supplies a malformed `TranscriptMessage` (`id` instead of `messageId`) and asserts only a static heading, so it does not check the bundled Markdown decoder path.      | Fixed in `de7f832d`: updated fixture to `{ messageId, revision: 1, ... }` and asserted decoded `SSR © fixture` output.                                            |

## 5. Documentation and other minor issues

| Severity | Seat | File                                | Issue                                                                                                                                                                                  | Resolution                                                                                                                                      |
| -------- | ---- | ----------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------- |
| minor    | Opus | `packages/react/licenses/README.md` | The build ships two pinned license texts, but the README explains only one of them (the cfworker MIT text).                                                                            | Fixed in `de7f832d`: documented `lit-labs-ssr-dom-shim-LICENSE` provenance, SPDX header copyright years and paired `1.6.0` build-script pins.   |
| minor    | Sol  | `packages/react/README.md`          | The README says Vite handles the renderer's PNG imports directly (including in the SSR guidance); a consumer using Vite's default SSR build can build and then fail at server startup. | Fixed in `de7f832d`: documented `ssr: { noExternal: ['@openpane/react'] }` for Vite SSR builds alongside the PNG import loader guidance.        |

## Coverage-gap entries reported by reviewers (Opus)

| Gap                                                                                                                                   | Disposition                                                                                                                                                                                  |
| ------------------------------------------------------------------------------------------------------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Unit A: `window-runtime.ts`, `ui-connection.ts` and the a2ui/theme/store subtrees were only partly reviewed at the effort level used. | Audited in follow-up: fixed background `refreshCatalog()` `list`-capability guard in `window-runtime.ts` (`c2f0c518`) and publication scope checks in `DisplayClient.accept()` (`acd5c807`); no additional capability/SSR/disposal defects found in `ui-connection.ts`, `a2ui/`, `theme.tsx` or `store/`. |
| Unit A: no targeted tests were run by the reviewer; its finding rests on static inspection.                                           | Resolved in `c2f0c518`: reproduced and covered with targeted regression tests in `tests/application/source-capability-gate.test.mjs`, plus full `npm run verify`.                            |
| Unit C: Darwin behaviour of `drainKilledGroup` and `killOwnedGroup` was only read, not run (no macOS host).                           | O3a: 45 Linux/process tests pass, including 3 simulated-Darwin cases; actual Darwin runtime remains open (see O3a status below).                                                                                                                |
| Unit C: `apps/ios` (Metro resolution of `@openpane/react/theme`, prepare script inventories) was checked by reading only.             | O3a: actual Metro production bundling/resolution checked on Linux; Hermes and simulator runtime remain open (see O3a status below).                                                                                                                               |
| Unit C: reviewer ran `tests/host/ui-pup.test.mjs` on Linux at this head: 39 tests, 39 pass.                                           | Informational, not a gap (now 42 tests, 42 pass after adding guardian regression tests in `503915be`).                                                                                       |
| Unit C: static checks with no finding (public export specifiers, one ServiceError class, single Zod realm).                           | Informational, not a gap.                                                                                                                                                                    |

Tauri runtime: see the O3a platform qualification status below.

## Suggested structural follow-up

Implemented in `c2f0c518`, `acd5c807`, `503915be` and `de7f832d`.

## Verification at the shipped head

Full `npm run verify` at `49bdc806`: 5225 tests, 5205 passed, 0 failed, 20 pre-existing skips; packed consumer checks passed; A2UI screenshots matched.

## Follow-up branch: fix/openpane-o2b-known-issues

This branch resolves the accepted issues above. After the follow-up implementation, correctness reviews ran on it, followed by fix rounds:

| Round | Reviewed commit | Findings | Outcome |
| ----- | --------------- | -------- | ------- |
| Follow-up pass 1 (correctness) | `7f7c2471` | important and minor findings, including a proof-screenshot locator regression and gate cancellation gaps | fixed (FIX5, `15f61cff`) |
| Follow-up pass 1b (correctness) | `15f61cff` | 6 real defects (creation recovery record loss, saved draft recovery, install after revoked open, send denied during outbox write, successor notice choices, remaining unscoped stylesheet selectors) | fixed (FIX6, `40cf827c`) |
| Follow-up pass 1c (correctness, final) | `40cf827c` | 5 important: install activates after open is revoked during placement; refused continuation start keeps draft-carry consent; disposal during a fresh outbox write leaves an undispatched command; refused creation leaves catalog navigation on the uncreated conversation; foreign display action receipt returned | fixed (FIX7, `9db56299`), each with regression tests |

The correctness review cap (3 rounds on this follow-up) is reached after pass 1c. No further correctness rounds are planned.

Verification at `9db56299`: full `npm run verify` exit 0, 5286 tests, 5266 passed, 0 failed, 20 pre-existing skips; packed-library proof run exit 0 with 4 screenshots; lead probes for the FIX5, FIX6 and FIX7 findings all show the fixed behavior; stylesheet isolation probes show host elements unstyled and OpenPane-owned elements styled.

O3a Linux checks and remaining Darwin, Hermes and Tauri runtime gates are recorded below.

### Maintainability pass 2 (reviewed at `c78e2224`)

All three seats (Opus, Sol, agy) completed. The lead reproduced the findings that describe observable defects and fixed the confirmed important ones in `cc890ae4`:

| Severity | Seat | File | Issue | Resolution |
| -------- | ---- | ---- | ----- | ---------- |
| important | Sol, agy | `packages/react/src/store/store.ts` | A fresh command's preparation was released before the gate accepted dispatch, so disposal could finish while the undispatched outbox removal was still pending. | Fixed in `cc890ae4`: the gated port reports when backend dispatch starts, and a refused preparation stays tracked until its durable cleanup finishes. |
| important | Sol | `packages/react/src/application/application-controller.ts` | Open revoked during the catalog navigation write still activated the destination and started its watch. | Fixed in `cc890ae4`: activation rechecks open after the navigation write, restores the previous catalog route and placement on refusal. |
| important | agy | `packages/react/src/conversation-source.ts` | The public `createConversationSource` adapter returned display action receipts without scope or command identity checks. | Fixed in `cc890ae4`: the adapter and the gate share one display-action receipt validator. |

Verification at `cc890ae4`: full `npm run verify` exit 0, 5304 tests, 5284 passed, 0 failed, 20 pre-existing skips; packed-library proof run exit 0 with 4 screenshots; lead probes for the FIX5, FIX6, FIX7 and FIX8 findings all show the fixed behavior.

### Remaining known issues (maintainability, not fixed)

These are structural or duplication findings from the maintainability pass. None describes a reproduced user-visible defect at the shipped head. They are recorded for later cleanup.

| Severity | Seat | File | Issue |
| -------- | ---- | ---- | ----- |
| important | Opus, agy | `packages/react/src/application/application.css` | Stylesheet isolation relies on a `:where([data-openpane-part], ...)` suffix pasted by hand into each rule (about 278 occurrences). No check covers the whole file, so a future unscoped rule would not fail a gate. A build-time scoping pass or a whole-file selector check would remove this risk. |
| important | agy | `packages/react/src/**/*.tsx` | The isolation markers reuse `data-openpane-part` with 17 values outside the closed `EXPERIENCE_PARTS` vocabulary used for experience authoring. A dedicated marker attribute would keep the two uses separate. |
| important | Opus | `packages/react/src/application/application-controller.ts` | Open admission is rechecked by hand-placed `gate.require('open')` calls after individual awaits, and a few sites read `capabilities.open.kind` directly instead of through the gate. A single post-await admission helper would make the rule structural. |
| important | agy | `packages/react/src/application/application-controller.ts` | `place()` exports its rollback through a one-caller callback parameter, and that rollback can run after `place()` has left its `recovery.suspend(true)` section. |
| important | Sol | `packages/react/src/conversation-source.ts` | The service adapter and the session gate implement port wrapping separately. A port opened directly through `source.open` does not apply the call-signal cancellation that the gated port applies. The application controller always uses the gate. |
| minor | Opus, agy | `packages/react/src/conversation-source.ts` | `CommandNotDispatched` extends `ConversationUnavailable` and uses the presence of `originalError` to distinguish cancellation from capability refusal. |
| minor | Opus | `packages/react/src/conversation-source.ts` | `readTranscriptSnapshot` puts transcript delivery logic inside the generic gate; the gate and `gate.connection` expose some operations twice with different cancellation behavior. |
| minor | Opus | `packages/react/src/application/application-controller.ts` | `place()` has many positional parameters; `completeCreation` has two similar pending-creation cleanup blocks. |
| minor | agy | `packages/react/src/application/application-controller.ts` | `exposeUnsentDraft` has two branches; the create-rejected and missing-conversation callers do not pass the local storage, so draft recovery there can depend on opening a gated port. |
| minor | Opus | `apps/host/src/ui-pup-process.ts`, `ui-pup-guardian.ts` | The `/proc/<pid>/stat` start-time parsing is repeated in six places. |
| minor | Opus | `packages/react/src` | Identity and scope checks are repeated across layers on the standard path. |
| minor | agy | `packages/react/src/application/continuation-session.ts` | `ContinuationOwner.connection` is declared but unused. |

O3a Linux checks and remaining Darwin, Hermes and Tauri runtime gates are recorded below.


## O3a platform qualification status

These are Linux aarch64 results, not Mac/iOS runtime evidence. No platform
success is inferred from a simulated branch or a failed native build.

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

O3a full `npm run verify`: exit 0; 5,343 tests, 5,323 passed, zero failed,
20 pre-existing skips. The packed shell verification ran in Chromium with
WebCrypto and Service Worker disabled before the module loaded. No A2UI
renderer or AG-UI fork code changed, so their separate screenshot/fork gates
were not required for this work package.
