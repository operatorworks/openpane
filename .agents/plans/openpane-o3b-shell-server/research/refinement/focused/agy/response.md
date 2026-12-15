### Boundary executability summary

1. **Core neutral `DeliveryEnvelope`/`ApplyReceipt`/`PlacementTransition` + shell signed UI wrappers + `installationId === hostId`**: **Executable.** packages/core/src/recovery.ts, packages/core/src/ui-state.ts, packages/core/src/ui-receipt.ts, packages/react/package.json, and apps/host/src/access-database.ts support this layering acyclically (`core → shell → react` / `shell-server → host`). No blocking findings.
2. **Portable experience parser/scoper in `@openpane/shell/experience`, bounded original bundle read, verified resources before paint, explicit pins/licensing gate, honest probe status**: **Executable.** packages/shell/src/loader.ts, apps/host/src/experience-bundle.ts, packages/host/src/image-input.ts, apps/host/src/static-assets.ts, and packages/react/src/application/ExperienceScope.tsx match the plan. S1 browser closure/parity and license inventory for `pako` 2.1.0, `pngjs` 7.0.0, `buffer` 6.0.3 (and transitive closure) remain open implementation gates. No blocking findings.
3. **Restricted startup/recovery marker reconciliation, fail-closed missing DB, fresh initialization and distinct signing roles, `/ui-bootstrap` caveat, stable offline `--restore-id`, no legacy adoption**: **Executable** (subject to the hostless `/ui-bootstrap` static-preview interaction noted under Finding 2 below). packages/shell/src/contracts.ts and apps/host/src/ownership.ts support this boundary cleanly.
4. **Shared SQLite read/write mutex, nested/escaped `tx` detection, `admission → connection` lock order, async `withAdmission` wrapping `store.admit` including blocker retry**: **Executable.** packages/host/src/local-host.ts, packages/host/src/local-host.ts, apps/host/src/api.ts, and apps/host/src/ui-display-actions.ts have only 4 `beforeAdmission` call sites and wrap cleanly with async `withAdmission`. No blocking findings.
5. **Independent request-compaction grammar/fence + reserved recovery replay, `ShellTransport` projection/cancel mapping, signed `afterContext` + independent `wakeToken` hint**: **Executable.** Matches packages/shell/src/contracts.ts, packages/adapter-tests/tests/library-contracts.test.mjs, and apps/host/src/ui-store.ts. No blocking findings.
6. **Native Rust recovery floor and TS relay epoch identity, portable featureless `ui_delivery.rs` helper tests, honest open desktop/Mac gates**: **Executable.** packages/shell/native/Cargo.toml, packages/shell/native/src/lib.rs, packages/shell/native/src/chat_windows.rs, packages/shell/native/src/chat_windows.rs, packages/shell/native/src/chat_windows/types.rs, and scripts/lib/shell-package-inventory.mjs match the plan. Desktop-feature broker compilation and Mac/iOS runtime checks remain open gates. No blocking findings.
7. **S1 reference build command, served-bytes identity, fresh key/test seam, closure/license realm partition, complete direct caller migration**: **Blocked by 2 concrete build/bootstrap seams below.**

---

### Remaining blocking findings

#### 1. `scripts/build-local-customization.mjs` and multi-entry `web-dist-browser` (`index.html` + `browser.html`) conflict with the closed single-module reference shell and break 9 existing `startBrowserHost` browser suites

- **Requirement locations**: 04-local-consumer-and-packaging.md, 04-local-consumer-and-packaging.md, 06-execution-handoff.md.
- **Source evidence**:
  - apps/desktop/vite.config.mjs builds `mode === 'browser'` as a multi-entry bundle (`input: ['index.html', 'browser.html']`), and scripts/lib/customization-plugin.mjs emits dynamic `load: () => import(...)`. Rollup/Vite forbids `inlineDynamicImports: true` with multiple inputs.
  - scripts/build-local-customization.mjs calls `desktopConfig('browser', merged)` directly without running `scripts/build-reference-shell.mjs`, emits multi-chunk code-split JS, and emits no signed fixed-shell descriptor or release public key.
  - tests/customization/build/local-build.test.mjs and scripts/desktop-customization-qualifier.mjs require both `index.html` and `browser.html` in the `browser-development` artifact, and tests/customization/build/local-build.test.mjs exercises a literal dynamic import (`() => import('./lazy.js')`).
  - Nine existing `npm test` suites call `buildCustom(...)` (tests/customization/build/support.mjs) and pass `assetsDirectory: join(custom.directory, 'browser')` directly to `startBrowserHost(...)` (e.g. tests/application/frontend-capture.browser.test.mjs, plus `selective-activity`, `content-layout-image`, `transcript-overrides`, `content-layout`, `journey`, `frontend-tools`, `customization-preview`, and `agent-routing`).
  - Under packages/shell/src/format.ts and packages/shell/src/executable.ts, a multi-chunk Vite output cannot be signed as a valid `ShellArtifactV1` (`Shell requires one executable entry` and `ImportDeclaration`/`ImportExpression` are rejected). Leaving `scripts/build-local-customization.mjs` out of the closed-shell build leaves all 9 suites with either an unsignable multi-chunk directory or a missing-descriptor build/install fault (`04:23`).
- **Concrete correction**:
  - In `04-local-consumer-and-packaging.md` (`#L29`, `#L69-L71`) and `06-execution-handoff.md` (`#L9`, `#L12`), specify that both `apps/desktop`'s `build:browser` and `scripts/build-local-customization.mjs` share one two-pass browser artifact builder: (a) build `browser.html` / `browser-main.tsx` as a single closed entry with `customizationPlugin(plan)` and `inlineDynamicImports: true` (inlining customization loaders and literal dynamic imports such as `local-build.test.mjs:215` into the one verified executable module), then verify and sign it with O3a `verifyShellAssets` / configured private release-key directory; (b) build `index.html` in a separate pass into the same output directory without sharing chunks with `browser.html`; then run `scripts/artifact-manifest.mjs browser-development` and `qualifyDesktopArtifact`.
  - Pass a disposable temporary release-key directory outside `fixture.directory` (e.g. in `tmpdir()`, preserving `readdirSync(f.directory)` assertions at tests/customization/build/local-build.test.mjs) from tests/customization/build/support.mjs to `scripts/build-local-customization.mjs` so customization-built `startBrowserHost` artifacts carry valid signed fixed-shell descriptors without placing any test signer inside the host.

#### 2. Hostless static `browser.html` qualification fails if `/ui-bootstrap` blocks initial app mount

- **Requirement location**: 04-local-consumer-and-packaging.md.
- **Source evidence**:
  - tests/desktop/shell/browser.test.mjs (Vite `preview` serving `/browser.html`) and scripts/desktop-customization-qualifier.mjs (bare static `serveAsset` server serving `/browser.html`) run `browser-main.tsx` with no host and no `/ui-bootstrap` route (HTTP 404).
  - apps/desktop/src/shell/browser-main.tsx currently mounts `<WindowApplication>` immediately after `loadWindowContext()` and replaces the entire UI with `<h1>Window unavailable</h1>` if that startup promise rejects.
  - Implementing `04:69` ("Browser bootstrap fetches it before constructing the verifier") inside `browser-main.tsx`'s startup chain before `root.render` causes HTTP 404 on `/ui-bootstrap` to fail both `tests/desktop/shell/browser.test.mjs` and `scripts/desktop-customization-qualifier.mjs` (which also gates `tests/customization/build/*.test.mjs` under `npm run verify`).
- **Concrete correction**:
  - Add an explicit requirement in `04-local-consumer-and-packaging.md` (`#L69`): fetch `/ui-bootstrap` lazily inside UI connection/verifier startup (never gating initial `<WindowApplication>` mount). When `/ui-bootstrap` is absent or unreachable (offline/static preview or `qualifyDesktopArtifact`), keep the disconnected builtin UI mounted and refuse all signed context/experience adoption until valid bootstrap keys are loaded from the same-origin host.

---

### Retained open implementation gates

None of the implementation or verification gates in 05-verification.md have run or passed (including S1 browser PNG/inflater/Buffer closure parity and license inventory, `node scripts/build-reference-shell.mjs --check`, H5 restored-SQL E+1 conformance, four-package `verify-library-packages.mjs`, Spark live browser integration, full local-first `npm run verify`, and open macOS/desktop-feature/iOS hardware gates).
