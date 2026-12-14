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

Capability checks are spread across individual call sites, so a declared-unavailable capability can still reach the backend on some paths.

| Severity  | Seat | File                                                       | Issue                                                                                                                                                                                                                                     |
| --------- | ---- | ---------------------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| important | agy  | `packages/react/src/conversation-source.ts`                | Continuation start and earlier-segment controls bypass the source's `open`/`observe` capabilities (`session().continuation` forwards `start` without gating).                                                                             |
| important | agy  | `packages/react/src/application/application-controller.ts` | `open()`, `install()`, `search()` and `reconcile()` do not consistently enforce capability policy and cancellation before backend calls and local side effects.                                                                           |
| important | Opus | `packages/react/src/conversation-source.ts`                | With `open` declared unavailable/denied/unsupported, a concluded provider conversation still offers "Continue" (or similar) actions.                                                                                                      |
| important | Sol  | `packages/react/src/application/application-controller.ts` | Direct calls to the public controller search API can reach a structural source's session despite a declared `list` denial; an already-aborted search also reaches the backend and aborting a pending search can leave the caller waiting. |
| important | Sol  | `packages/react/src/application/continuation-session.ts`   | If the source denies opening after a concluded chat is active, Continue still asks the provider to start a successor; opening policy is checked only when installing the successor.                                                       |
| important | agy  | `packages/react/src/store/store.ts`                        | `submit()` and `retry()` do not re-check that the store is open inside the `enqueue()` callback, so a call made while an earlier draft save is in flight and `dispose()` runs can proceed.                                                |
| important | agy  | `packages/react/src/application/application-controller.ts` | An asynchronous `ServiceConnectionLost` arriving during `start()` while awaiting prior disposal or acquisition is silently wiped out by `refresh(owner)`; `start()` sets `ready = true` early.                                            |
| minor     | Sol  | `packages/react/src/application/CustomizationModules.tsx`  | A structural source can expose an agent that supports sending while denying sends in the current session; the composer honors the denial but a template action stays enabled and reports a recovery error.                                |

## 2. Display and continuation isolation

| Severity  | Seat | File                                                     | Issue                                                                                                                                                                                                |
| --------- | ---- | -------------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| important | Sol  | `packages/react/src/application/continuation-session.ts` | When an injected source delivers a snapshot for a different conversation on an earlier-segment feed, "Show earlier messages" displays that transcript as the requested predecessor's history.        |
| important | Sol  | `packages/react/src/application/display-state.ts`        | An injected ambient display transport can return a view labelled with the active conversation's scope but containing another conversation's publications; `ConversationView` renders those surfaces. |
| important | Sol  | `packages/react/src/application/display-state.ts`        | If a standalone display reader throws synchronously while checking its connection, the effect throws and React removes the entire conversation, including the composer.                              |
| minor     | agy  | `packages/react/src/application/ExperienceScope.tsx`     | `ExperienceScope` reads `document.visibilityState` during render, so server-side rendering (`renderToStaticMarkup`) throws `ReferenceError: document is not defined`.                                |

## 3. Guardian pending-group bookkeeping

| Severity  | Seat | File                              | Issue                                                                                                                                                                 |
| --------- | ---- | --------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| important | agy  | `apps/host/src/ui-pup-process.ts` | Capturing the Linux leader start time asynchronously in `ownership.on('data')` races with `guardian.once('close')` and `terminate()`.                                 |
| important | agy  | `apps/host/src/ui-pup-process.ts` | `pendingGroups` is keyed only by numeric PGID and cleared unconditionally, without checking that the deleted entry still belongs to the draining group.               |
| minor     | Sol  | `apps/host/src/ui-pup-process.ts` | If the caller aborts after a successful guardian exit while process-group cleanup is still pending, `runPup` can resolve with usable stdout despite the cancellation. |

## 4. Packaging and stylesheet

| Severity  | Seat | File                                             | Issue                                                                                                                                                                                                      |
| --------- | ---- | ------------------------------------------------ | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| important | Sol  | `packages/react/src/application/application.css` | Importing the packed stylesheet can restyle an embedding app's own composer, notifications and action rows when they use matching class names; the rules apply even when no OpenPane component is mounted. |
| minor     | agy  | `scripts/lib/verify-react-consumer.mjs`          | The packed SSR verification fixture supplies a malformed `TranscriptMessage` (`id` instead of `messageId`) and asserts only a static heading, so it does not check the bundled Markdown decoder path.      |

## 5. Documentation and other minor issues

| Severity | Seat | File                                | Issue                                                                                                                                                                                  |
| -------- | ---- | ----------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| minor    | Opus | `packages/react/licenses/README.md` | The build ships two pinned license texts, but the README explains only one of them (the cfworker MIT text).                                                                            |
| minor    | Sol  | `packages/react/README.md`          | The README says Vite handles the renderer's PNG imports directly (including in the SSR guidance); a consumer using Vite's default SSR build can build and then fail at server startup. |

## Coverage-gap entries reported by reviewers (Opus)

| Gap                                                                                                                                   | Disposition                                                     |
| ------------------------------------------------------------------------------------------------------------------------------------- | --------------------------------------------------------------- |
| Unit A: `window-runtime.ts`, `ui-connection.ts` and the a2ui/theme/store subtrees were only partly reviewed at the effort level used. | Accepted known limitation of the review coverage.               |
| Unit A: no targeted tests were run by the reviewer; its finding rests on static inspection.                                           | Accepted; the full gate (`npm run verify`) passed at this head. |
| Unit C: Darwin behaviour of `drainKilledGroup` and `killOwnedGroup` was only read, not run (no macOS host).                           | Deferred to platform qualification in O3a and later.            |
| Unit C: `apps/ios` (Metro resolution of `@openpane/react/theme`, prepare script inventories) was checked by reading only.             | Deferred to O3a (iOS Metro/Hermes qualification).               |
| Unit C: reviewer ran `tests/host/ui-pup.test.mjs` on Linux at this head: 39 tests, 39 pass.                                           | Informational, not a gap.                                       |
| Unit C: static checks with no finding (public export specifiers, one ServiceError class, single Zod realm).                           | Informational, not a gap.                                       |

Tauri runtime checks were also deferred to O3a in earlier rounds.

## Suggested structural follow-up

Replace per-call-site capability checks with **one capability gate in the source session**: every backend-facing operation (open, install, search, reconcile, continuation start, earlier segments, store submit/retry) passes through a single wrapper that enforces declared capabilities, cancellation and disposal before dispatch. Similarly, validate that a returned display or continuation snapshot belongs to the requested scope at that same boundary. The guardian bookkeeping should key pending groups by process identity rather than numeric PGID alone.

## Verification at the shipped head

Full `npm run verify` at `49bdc806`: 5225 tests, 5205 passed, 0 failed, 20 pre-existing skips; packed consumer checks passed; A2UI screenshots matched.
