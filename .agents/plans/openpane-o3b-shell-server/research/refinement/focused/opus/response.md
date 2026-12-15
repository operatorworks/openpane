I found three blocking problems in the plan and three smaller corrections. Five of the seven changed boundaries hold up against the code at `9499c292`; boundaries 3 and 7 each have a gap, below. I made no edits and spawned no other agents. All seven file hashes match the ones you listed. No build or test was run, so every gate in 05 is still to be run.

## Blocking findings

**B1. The startup/recovery reset has no named way in through the shared package (boundary 3).**
- **Where:** 03 lines 40, 42 and 56; port list in 01 line 9; definition of done in 06 line 27.
- **Problem:** The plan says three things that don't connect:
  - the factory finishes "any permitted marker reconciliation", and the reset logic must live in the service, not the SQLite adapter (03:56);
  - reconciliation runs through a host-only `reconcileOwnership(marker, run)` that is separate from `ShellAdmissionPort.run` (03:40);
  - the offline `ui maintenance restore` command "reconcile[s] to target epoch in one transaction" (03:42).
- **Evidence:** No port or service method carries that path. 01's list has `ShellAdmissionPort` with only `run`. `ShellService` has the eight operations, and 06's definition of done counts only those eight. `AuthorityEpochPort.observeOwnership` at `packages/shell/src/contracts.ts:26-30` must fail closed when the profile isn't active, so it can't be reused here.
- **Effect:** S1 can't freeze the ports S3 needs. Crew couldn't plug its own recovery admission in without copying the reset logic.
- **Fix:** Add a restricted recovery path to 01's port list. For example:
  - `ShellRecoveryAdmissionPort.reconcile(profile, (marker, tx) => Promise<T>)`, where the marker carries target epoch, restore ID, snapshot digest and phase;
  - a matching service step, such as `reconcileRecovery(marker)`, that only `createShellService` and the offline maintenance command call. It must not be available on the transport, argv or socket.

  Add a contract test showing that ordinary `run` is refused while a marker is pending, and that `reconcile` is refused once the profile is active.

**B2. The exact build-mode command and signing-key input for the reference shell aren't specified (boundary 7).**
- **Where:** 04 lines 21, 29 and 71; 05 line 13.
- **Problem:** Only `--check` is an exact command. The build mode, the name of the "private configured key-directory input" (environment variable and/or flag), what happens when it isn't set, and where `npm run build` calls it are all left open.
- **Evidence:** Today `apps/desktop/package.json:21` runs `vite build --mode browser && node ../../scripts/artifact-manifest.mjs browser-development`. 04:71 requires the full local-first command to stay unchanged, so CI's `npm run verify` has to pass without any extra input.
- **Fix:**
  - Name the input, for example the variable `OPENPANE_RELEASE_KEY_DIR` plus a `--key-dir` flag.
  - Say what happens when it is unset: either create the key in a named per-user config location outside the repo, build output and host data, or fail with instructions. Using a CI temporary directory is also an option.
  - Give the exact build-mode argv.
  - Place it in `build:browser` between the Vite build and `artifact-manifest.mjs`, so the manifest covers the signed descriptor.

**B3. The list of direct callers to migrate is incomplete (boundary 7).**
- **Where:** 04 line 67.
- **Problem:** Several files the list leaves out break once host experience parsing moves to shell `/experience` and the unsigned `parseUiContext` admission is removed.
- **Evidence (from `rg`):**
  - Production code: `apps/desktop/src/application/conversation-source.ts:3,18` uses `parseUiContext`.
  - Tests importing `apps/host/build/tsc/experience-bundle.js`:
    - `tests/application/experience-test-support.mjs`
    - `a2ui-cutover.browser.test.mjs`
    - `experience-example.browser.test.mjs`
    - `experience-interaction.browser.test.mjs`
    - `experience-live.browser.test.mjs`
    - `home-composition.browser.test.mjs`
    - `native-approval-layout.browser.test.mjs` (which also uses `scopeExperienceCss`)
    - `tests/desktop/shell/signed-format.test.mjs:157`
    - `tests/desktop/experience-probe/home.mjs:13,64` (which also hashes `experience-bundle.js` as `bundleValidator`)
- **Why it matters:** `npm test` matches `tests/application/*.test.mjs`, which includes the `*.browser.test.mjs` files, and 05's fast loop runs `signed-format.test.mjs`.
- **Fix:** Add these files to the list. Also say which exports stay in host and which move: `readExperienceDirectory` is the Node directory reader and stays host-side, while `createExperienceBundle`, `parseExperienceBundle` and `scopeExperienceCss` move to `/experience`. Then the "no shims" rule and these imports can't conflict.

## Smaller corrections

These should be fixed before the S1 port freeze, but they don't block the plan on their own.

**C1. Every write must go through one admission (boundary 4).**
- **Problem:** `withAdmission` only gives the promised surface/epoch exclusion if every UI write runs inside `ShellAdmissionPort.run` with the same mutex. That includes display publish, compaction, paint/presence and reconcile. 01:49 says this only about authority advance.
- **Fix:** State the invariant that `ShellStore.transaction` is called only inside admission, and have the adapter assert it.
- **Also:** 03:56 makes nested transactions fail fast, but the plan has no equivalent for nested admission. An implementation that holds admission across `DisplayActions.act` through `port.submit` would deadlock against `withAdmission`. Add an AsyncLocalStorage-based check so nested admission fails fast too, plus a test.

**C2. The authority file needs the pinned selection key.**
- **Problem:** The field list at 03:28 has no selection public key or key digest. But 04:21 pins that key in the authority file, and 03:35 refuses to start when the key is missing or doesn't match.
- **Fix:** Add the field.

**C3. New HTTP routes need the server dispatch updated.**
- **Problem:** `apps/host/src/server.ts:361` only sends `/api/ui/v1` and `/ui-assets/` to `uiHandler`. 04:47 and 04:69 add `/ui-bundles/<digest>` and `/ui-bootstrap` but only name `ui-endpoint.ts` and `static-assets.ts` as changes.
- **Fix:** Name the `server.ts:361` dispatch change as well.

## Boundaries that hold up against the code

1. **Core delivery identity:** `UiDeliveryIdentity` is in `core/src/recovery.ts:29`. `DeliveryEnvelope`, `ApplyReceipt` and `PlacementTransition` are in `ui-state.ts:17/57/117`, and `parsePlacementTransition` is in `ui-receipt.ts:59`. Core can carry the identity without importing shell. `hostId` comes from `host.sqlite` `service_identity` (`access-database.ts:24-29`) and is passed into the UI store at `server.ts:304-305`.
2. **Portable experience parser:** `TrustedLoaderPolicy.parseExperienceBundle` is synchronous (`loader.ts:12-18`), and so is `verifyImageUpload` (`image-input.ts:139`). The postcss and pngjs pins match the lockfile. `pako` and `buffer` are not in the lockfile yet: they are new pins, and qualifying them stays an S1 gate as the plan says. The inflater probe is correctly labeled as not browser proof.
3. **Startup and recovery:** Holds apart from B1 and C2. The current `profileId` is minted inside UI state (`ui-store.ts:47`), so recording it in the authority file is needed and is planned. Keeping `maintenance compact` in the shared argv (`ui-cli.ts:45`) while `restore` stays host-only is consistent.
4. **Admission wrapper:** `beforeAdmission`, `admit`, `settleSendBlocker` and the retry are at `local-host.ts:63/437-474`. The only caller is `api.ts:161` through `ui-display-actions.ts:34-89`, so `withAdmission` can be swapped in there (subject to C1).
5. **Request grammar and transport:** `EPOCH:UUID` is enforced at `ui-protocol.ts:20-27`. The `recovery:` prefix is at `core/src/ui-receipt.ts:6`, and the `recovery:GENERATION:UUID` form is documented in the per-turn hint at `server.ts:280`. The `ShellTransport` request/observe/cancel shapes at `contracts.ts:64-84` match 01's mapping table.
6. **Native relay:** The named Rust files exist. `lib.rs` gates `chat_windows` behind the `desktop` feature, so an ungated `ui_delivery.rs` can be tested with default features. `Cargo.lock` is present. The inventory list is at `shell-package-inventory.mjs:17-23`. Mac and desktop-feature checks are honestly left open.
7. **Reference build:** Holds apart from B2 and B3. `BrowserHostOptions` (`server.ts:53`), `browser-main.tsx`, the `web-dist-browser` pipeline and the three-package verifier (`verify-library-packages.mjs:16`) all exist.

Some blocking findings remain, so the plan should stay `Status: Blocked` until B1–B3 are corrected. Every gate in 05/06 (build, fast loop, packed archive consumer, the restored-database recovery proof, Spark live host and browser runs, the full local-first gate) is still pending, and the macOS and iOS hardware checks stay open.
