The live AIM restyle is an experience revision committed by Crew inside the existing member turn. A content-addressed executable shell stays loaded underneath it. Conversations, drafts, approvals, native-window reservations, and A2UI surfaces keep separate revision domains and survive that restyle.

Option A then Option D stays fixed. This proposal only settles the two open axes: which Crew lane authors the restyle, and how shell digests differ from experience revisions.

## Central idea

Publish four OpenPane libraries. Crew’s gateway mounts the shell server and is the only store of adopted shell bytes and experience selection. The thin browser and the existing macOS Tauri host render that shell. They do not embed a second copy of the app.

The AIM turn does not deploy JavaScript and does not switch the conversation into Trusted Context. `src/service/codex.ts` already builds member-lane `tools` for a hold. For a shell-bound conversation, the same member turn also receives an `<openpane-ui>` prefix and a fixed `openpane_*` tool manifest. New server-side dispatch runs those tools in the Crew process, in the same turn, and returns their results to that turn. The user’s request and the assistant’s reply stay on the normal conversation path. The Temporal member turn remains the only execution authority.

`examples/experiences/aim-classic` is the quality target: `presentation.chats` is `"separate"`, with a 600×660 native titlebar window. Applying that shape bumps an experience revision. Every connected shell client swaps stylesheet and presentation in place. The Tauri main window then opens real child windows through the existing reservation machine in `chat_windows.rs`. A browser client, which has no native target, stays inline and shows an honest notice.

## Data and state ownership

| State | Owner | Survives experience apply | Survives shell adopt |
|---|---|---|---|
| Conversation messages, approvals, member-turn identity | Existing Crew Postgres / Temporal member turn | Yes | Yes |
| Drafts | Existing conversation command path | Yes, in place | Yes, after a flush before document reload |
| Shell bytes and adopted shell generation | Crew Postgres, content-addressed | Yes | Pointer moves forward to a chosen digest |
| Experience bundles, selection revision, delivery generation, recovery generation | Crew Postgres via `@openpane/shell-server` | New revision; old bundles kept until prune | Yes |
| A2UI display sequence per scope and surface | Crew Postgres, display tables | Yes | Yes |
| Native reservation phases and `writerGeneration` | Tauri client, existing `NativeReservation` | Yes; geometry change defers existing chat placement | In-flight reservations fail closed, then retry on the new document |
| Connected shell sessions used for cohort limits | Gateway memory, reattached by client hello | Rebuilt | Rebuilt |
| Owner bearer token and provider credentials | Existing Crew owner map and host credential files | Never written into bundles or receipts | Never written into bundles or receipts |
| Local `--ssh` launcher state | OpenPane host SQLite adapter implementing the same storage port | Same rules, local only | Same rules, local only |

Crew owns service credentials and transport. The libraries stay auth-neutral: handlers receive an already authenticated owner id, and the webview never sees the bearer token.

One owner and one shell profile match the overlay trust boundary. `hostId` in `ConversationScope` is the stable shell profile for that owner. There is no new pairing, device list, revocation, or attestation.

## Revision domains and ordering

Three counters never share a sequence:

```ts
interface RevisionManifest {
  shell: { digest: string; generation: number; schemaVersion: 1; adoptedAtMs: number };
  experience: {
    revision: number;
    deliveryGeneration: number;
    digest: string | null; // null means builtin
    recoveryGeneration: number;
  };
  compatibility: { experienceSchema: string; displaySchema: string; minShellSchema: 1 };
}
```

Display revisions stay on the PR #148 display receipt: per `ConversationScope`, `surfaceId`, `sequence`, `position`, and `revision`. They are not fields of `RevisionManifest`.

Invariants:

1. Shell generation changes only through owner adopt of an already stored digest. Clients reload the document only after flushing drafts. Reload rehydrates display cursors and reservations from Crew.
2. Experience apply, refresh, restore, and prune never reload the document and never delete conversation rows, drafts, approvals, or display rows.
3. Display publish never changes `shell` or `experience`.
4. Composite order in the page is shell document, then experience stylesheet and presentation, then A2UI for the active scope.
5. A geometry change keeps the current `ui-store.ts` rule: existing chat placements become `deferred-for-existing-windows`. In-flight `NativeReservation` phases stay on their current writer. New chats still walk `assigned` → `requested` → `source-saved` → `transfer-committed` → `source-released` → `target-ready`, or `inline-ready` / `failed`.
6. `presentation.chats === "separate"` opens an OS window only when the native host has a verified shell target. Otherwise the chat stays inline and the UI states that native windows are unavailable.
7. Experience schema version on the bundle must match `compatibility.experienceSchema` for the adopted shell. A mismatch refuses the apply. Rollback is a newer experience revision whose digest is an older bundle, or a newer shell generation whose digest is an older shell. Counters do not run backwards, so `expectedRevision` checks stay meaningful.

The AIM recording uses only invariant 2 plus native open. It does not depend on shell hot-reload.

## Module boundaries

`@openpane/core`, `@openpane/shell`, `@openpane/react`, and `@openpane/shell-server` do not import Crew. Crew depends on the published tarballs of core, shell, and shell-server. React ships inside the shell bundle; the gateway does not render it. Switchboard stays a Crew server-side pin. The local host remains optional.

```
@openpane/core
  scope, canonical JSON, experience manifest, display publication, receipts, refusal codes
@openpane/shell
  shell bundle format, RevisionManifest, client protocol, NativeBridge
@openpane/shell-server
  apply / refresh / restore / prune / display / adopt
  ShellStorage port
  HTTP handlers with auth injected by the mounter
apps/host
  SQLite ShellStorage, local UI CLI, local Codex prefix, mounts shell-server
apps/desktop
  thin browser build + Tauri loader, chat windows, NativeBridge implementation
crew src/service
  bearer auth, Postgres ShellStorage, member-turn tool dispatch
crew vendor/openpane
  tarballs + pin file
```

`NativeBridge` is injected by the host. Browser methods that need an OS fail closed.

```ts
interface NativeBridge {
  keychain: { get(service: string, account: string): Promise<string | null> };
  notify(title: string, body: string): Promise<void>;
  openWindow(request: ChatWindowRequest): Promise<OpenWindowResult>;
  share(payload: SharePayload): Promise<void>;
}
```

`keychain` is a host capability. Its results are not logged, not copied into experience bundles, and not copied into receipts.

## Authoring control flow

A conversation is shell-bound only when the thin client has registered its `ConversationScope`. Unbound member turns keep today’s instructions, tools, read-only sandbox, and built-ins.

For a bound conversation the member Codex request gains three changes and no others:

- Instructions stay the coworker text, with `openPaneUiPrefix(scope)` appended.
- `tools` is the existing hold tool, if any, plus the OpenPane manifest.
- `sandbox` stays `"read-only"`, `subagents` stays `"off"`, and member `builtInTools` stay `view_image` and `request_user_input`.

Prefix, Crew path only:

```text
<openpane-ui version="1">
This Crew turn can author OpenPane UI only through registered tools.
ConversationScope: <canonical JSON of this turn’s scope>
Call openpane_ui_context, openpane_experience_schema, and openpane_display_schema before authoring.
Apply visual data with openpane_experience_apply using expectedRevision from context and a schema-valid bundle.
Publish display data only with openpane_display_publish to this exact ConversationScope.
Do not write provider credentials into UI data or receipts.
</openpane-ui>
```

There is no `argvPrefix` and no shell CLI on this path. Crew Codex cannot execute one. The local host in `apps/host/src/server.ts` keeps the CLI prefix, extended so it still names experience schema, display schema, experience apply, and display publish.

Tool names:

- reads: `openpane_ui_context`, `openpane_experience_schema`, `openpane_display_schema`, `openpane_display_status`, `openpane_display_list`
- effects: `openpane_experience_apply`, `openpane_experience_refresh`, `openpane_experience_restore`, `openpane_experience_prune`, `openpane_display_publish`, `openpane_display_remove`

`dispatchMemberUiTool` runs only when the tool name starts with `openpane_`. It calls `@openpane/shell-server` in-process. It does not call `TrustedContextStore.begin`, does not enqueue a frontend-tool batch, and does not start a workflow. Hold tools keep their current behavior. Dispatch splits on the name prefix.

`openpane_experience_apply` copies the current `ui-store.ts` `select` rules: request-id replay by digest, conflict on reuse, `stale-revision` when `expectedRevision` does not match, capacity and cohort checks, bundle stored by digest, revision and `deliveryGeneration` advanced, receipt participants pending until paint. Display publish keeps the PR #148 scope check: wrong host or unknown conversation refuses; the scope must equal the turn scope.

Server-side schema validation is the gate. A same-turn “did you read the schema” cookie is not required, because a later turn may apply against an unchanged schema. `expectedRevision` still forces a context read.

Apply commits in one Postgres transaction before the tool result returns. The revision stream then wakes every shell client. The assistant text commits on the existing reply path after the tool result. The recording shows that real sequence. Nothing pre-activates AIM.

Client adoption:

1. Native host, holding the existing owner bearer outside the page, downloads the revision manifest and shell bytes.
2. It checks sha256 against `shell.digest`.
3. It serves the verified bytes to the main webview and to child webviews on one app-owned origin.
4. The page calls the gateway only through `NativeBridge`. The token stays in the native host.
5. On an experience event, the page fetches the experience digest, swaps CSS and presentation, and lets `window-runtime.ts` call `setPresentation`.
6. On `chats: "separate"`, the main window with `liveRelay` continues the current coordinator path into `chat_windows.rs`.
7. Paint acknowledgements complete receipt participants. Database commit alone leaves visual state `pending`.

Child navigation allows only the verified shell origin. `on_new_window` stays deny. Tauri capabilities name that origin and the gateway API origin used by the native proxy. CSP on the shell document is `default-src 'self'; script-src 'self'`, with experience CSS applied through a per-document nonce. A gateway HTML response is not treated as safe just because a local build was safe.

The browser client loads the shell same-origin from the host that already serves `browser.html`. It uses the same manifest and the same React composite. `openWindow` returns unavailable, so separate chats stay inline with the notice.

## Exact change points

Existing OpenPane edits:

- `apps/host/src/server.ts` — local `<openpane-ui>` text keeps experience schema and display schema, and names both apply and display publish.
- `apps/host/src/ui-cli.ts` — keep `experience apply`, `experience refresh`, `experience prune`, and `experience restore` beside the display commands. Do not take the PR #148 retirement branch that throws `RETIRED_EXPERIENCE`.
- `apps/host/src/ui-store.ts` — shrink to the SQLite `ShellStorage` adapter. Receipt, replay, cohort, geometry deferral, and recovery-generation behavior stay.
- `apps/host/src/ui-display-store.ts` — re-land the display store from PR `789dc02` as a storage adapter, not by merging that PR.
- `packages/contracts/src/display.ts` — re-land display parsers into `@openpane/core` and leave contracts as the compatibility re-export surface until the workspace cut, then delete the duplicate.
- `apps/desktop/src/application/window-runtime.ts` — after presentation updates, paint A2UI from the display snapshot for the active scope without clearing it when `deliveryGeneration` changes.
- `apps/desktop/src/application/window-context.ts` — keep `NativeReservation` and `sameNativeAttempt`.
- `apps/desktop/src-tauri/src/chat_windows.rs` — admit only the verified shell origin; keep `bundled-inline-only` when no native target exists; keep size, title, and macOS titlebar behavior driven by experience `chatWindow`.
- `extensions/crew/run.mjs` — keep the local launcher and its token-file read. Crew workspace layout and adapter ownership move out of this extension’s generic path.
- Root `package.json` — add the four workspaces. `verify` remains the gate.

Existing Crew edits:

- `src/service/codex.ts` — member-lane tool list and prefix, only when a binding row exists. Application-lane policy, `codexSandbox`, and `codexSubagents` stay as they are.
- `src/service/gateway.ts` — after the existing bearer check, mount OpenPane routes on the owner gateway only. `createDeviceGateway` stays unchanged.
- `apps/apple/Mac/CrewMacApp.swift` — no edit. The single `WindowGroup` is not the AIM surface.
- `package.json` and `scripts/generate-openapi.mjs` consumer spec — tarball dependency and the new `/v1/openpane/*` routes, or `check:openapi` fails.
- `docs/frontend-tools.md` — no implementation. That contract stays proposed.

Explicit non-use: Trusted Context (`trusted-context.ts`, `trusted-runner.ts`, application lane in `codex.ts`) is not the authoring lane. Frontend tools are not the transport.

New OpenPane paths and symbols:

- `packages/core` — `@openpane/core`
- `packages/shell/src/revision-manifest.ts` — `RevisionManifest`, `parseRevisionManifest`
- `packages/shell/src/native-bridge.ts` — `NativeBridge`
- `packages/shell/src/bundle.ts` — `ShellBundleManifest`
- `packages/shell-server/src/storage.ts` — `ShellStorage`
- `packages/shell-server/src/apply.ts` — `applyExperience`, `refreshExperience`, `restoreExperience`, `pruneExperiences`, `adoptShell`, `adoptExperienceDigest`
- `packages/shell-server/src/display.ts` — `publishDisplay`
- `packages/shell-server/src/http.ts` — handler factory, auth callback injected
- `packages/react` — experience mount, A2UI slot, inline notice
- `apps/desktop/src/application/native-bridge.ts` — Tauri `invoke` implementation
- `vendor` pin published from OpenPane as `openpane-packages.json` (source repo, revision, tree, archive sha256, npm integrity)

New Crew paths and symbols:

- `src/service/openpane-store.ts` — Postgres `ShellStorage`
- `src/service/openpane-ui.ts` — `createOpenPaneUi`, `openPaneUiPrefix`, tool manifest
- `src/service/openpane-ui-dispatch.ts` — `dispatchMemberUiTool`
- `src/service/openpane-binding.ts` — binding row for owner, conversation, scope
- `vendor/openpane/openpane.json` plus commit-named `.tgz` archives
- `docs/openpane.md` — pointer only to `https://github.com/operatorworks/openpane/tree/plan/openpane-library-crew/.agents/plans/openpane-library-crew`
- Gateway routes: `GET /v1/openpane/revision`, `GET /v1/openpane/revision/stream`, `GET /v1/openpane/shell/:digest`, `GET /v1/openpane/experience/:digest`, `POST /v1/openpane/shell/adopt`, `POST /v1/openpane/experience/adopt`
- Agent writes go through tools to the same functions, not a second HTTP apply entrance

Refusal codes preserved: `wrong-host`, `conflict`, `invalid-input`, `expired`, `stale-revision`, `capacity`, `forbidden-scope`, `unavailable`.

Tables are new migrations at the next Crew migration head. The v41 fixture’s mention of migration 145 is not evidence of the current head. No feature flags and no compatibility shims. Local SQLite and Crew Postgres are two adapters of `ShellStorage`, not two protocols.

## Dependency-ordered units

Estimates are planning judgments, not measurements. Each unit is one reviewable PR. Later execution uses review-gauntlet with Opus, Sol, and Grok, then PRs. Matt merges. This session does not implement, commit, or push.

| Order | Repo | Unit | Effort | Acceptance | Demo |
|---|---|---|---|---|---|
| 1 | openpane | Extract `@openpane/core` | 2–3 d | `npm run verify` | No |
| 2 | openpane | `@openpane/shell` manifest, bundle format, `NativeBridge` | 2 d | `npm run verify` | No |
| 3 | openpane | `@openpane/shell-server` plus host SQLite adapter; re-land display beside apply | 5–8 d | `npm run verify`; host tests cover stale revision, replay, scope refusal, and “display rows remain after apply” | No |
| 4 | openpane | `@openpane/react` composite and honest inline notice | 5–8 d | `npm run verify`; customization and desktop tests cover chrome-then-surface order | No |
| 5 | openpane | Thin Tauri loader and verified-origin child windows | 3–5 d | `npm run verify` on Linux. Mac package evidence is a separate check of real windows | Local Mac only, not Crew |
| 6 | openpane | Tarballs, `openpane-packages.json`, retire the React Native iOS stub, keep `--ssh` | 2 d | `npm run verify`. Clean consumer install resolves the four packages from the pin, not workspace paths | No |
| 7 | crew | Gateway mount, Postgres adapter, OpenAPI, binding row | 4–6 d | `npm run build`, `npm test`, `npm run test:api`, `npm run check:openapi` | Clients can load a shell; no agent restyle |
| 8 | crew | Member-turn prefix and `dispatchMemberUiTool` | 5–8 d | `npm run test:codex`, `npm run test:trusted`, plus new `tests/service/openpane-ui.test.ts`. Trusted-lane tests still show mutual exclusion with legacy turns | Protocol-ready |
| 9 | crew | Two-client adoption, browser notice, AIM fixture apply | 3–4 d | Commands above, plus a fixture that applies `aim-classic` and observes one experience revision, intact display sequence, and separate-chat presentation | Ready for Mac recording once unit 5’s Mac evidence exists |

Units 3 and 4 can proceed in parallel after unit 2. Crew units start after unit 6 so the dependency closes on tarballs.

Demo-ready means: a real member turn can apply a schema-valid AIM experience, both clients adopt it, the browser stays inline with a notice, and a Mac Tauri build opens two or three movable native chat windows. It does not mean the five known Crew integration fixtures are green.

Out of this sequence: Option B SwiftUI, iOS WKWebView, Flutter, frontend-tools implementation, Trusted Context as the UI lane, new pairing or attestation, IaC, and the five-fixture CI repair. No infrastructure change is required, so Terraform and Pulumi Go are not touched. Any later infrastructure change ships both.

The React Native iOS stub’s path is an evidence gap. Unit 6 deletes it once located and adds no replacement.

## Migration, failure, and recovery

No active users. Replace the host UI protocol in place. Do not merge PR #148. Cherry-pick its display behavior onto main `739814af7147e6fb303003a593d72eecf0982fab` while experience apply, refresh, and prune remain.

Failure behavior:

- Stale `expectedRevision`, digest-mismatched request id, or scope mismatch: refuse, no pointer change.
- Cohort or bundle capacity: refuse with `capacity`, same as the host store. The numeric `receiptCohortLimit` body is not in the packet. Port it, then confirm it allows one main window plus three chats. Raise that constant only if the ported limit cannot hold the demo.
- Tool result lost after commit: the same request id replays the same receipt.
- Gateway restart: manifests and bundles are in Postgres; clients hello again and fetch by digest.
- Missing adopted shell bytes: OpenPane revision health is unavailable; clients keep the last verified document. Experience apply remains allowed when the running shell’s schema matches.
- Missing adopted experience bytes: new paint refuses; `experience restore` returns to builtin and advances `recoveryGeneration`, including the existing `recovery:GENERATION:UUID` request-id rule.
- `window-load-failed` or `bundled-inline-only`: that participant’s placement fails. The UI stays inline with the notice. No composited stand-in.
- Shell digest mismatch at the native host: do not display the bytes; download the manifest digest or keep the last verified shell.
- Draft flush fails before a shell reload: defer the reload and keep the current document. Experience-only AIM apply never enters this path.
- Rollback: owner `adopt` of a stored hash writes a forward generation. Conversations are untouched.

Signing: content-addressing plus owner-bearer adopt is the integrity control. Gateway auth in the packet is a bearer SHA-256 compare, with no signing key. A detached signature is not part of these packages. If implementation finds an existing owner signing key outside this packet, add a signature column on the adopt row in unit 7. That does not merge the revision domains. Signing still would not protect a compromised owner or gateway.

## User-visible acceptance

On the Mac recording client, pointed at Crew:

- The session starts as a normal Crew conversation in the shell, with the request visible in the transcript.
- The user asks to turn the app into AOL Instant Messenger.
- The whole chrome restyles from the applied experience, including the buddy list (`home` panes `agents` and `conversations` in the AIM example).
- Two or three real chats open as native windows at the experience’s 600×660 native titlebar geometry, and those windows can be moved and tiled.
- Wide landscape desktop, highest available resolution, cursor visible, UI readable.
- Raw takes, two or three, up to 60 fps when practical. A 6–11 second reveal is an editorial target, not a reason to skip tool latency or paint acknowledgements.
- No manual theme switch, no playback, no fake windows.
- A connected browser shows the same experience inline and states that native windows are unavailable.
- Logs and receipts contain no provider credentials, bearer tokens, or keychain values.

Linux Spark can prove gateway, protocol, browser bundle, and multi-client adoption. It cannot prove macOS windows. Mac package evidence is required before calling unit 5 or the recording done. Live turns later use `LIVE_KEYS_WRAPPER` on Spark for small real applies through Crew, with no secrets printed. The wrapper’s invocation script is not in the packet.

Commands grounded in the package scripts:

OpenPane, every OpenPane unit:

```text
npm run verify
```

That script is `npm run build && npm run check && npm run lint && npm test`. Build is `npm run clean && npm run build --workspaces && npm run build:browser --workspace=@openpane/desktop`.

Crew, units 7–9:

```text
npm run build
npm test
npm run test:codex
npm run test:trusted
npm run test:api
npm run check:openapi
```

`npm run build` is `npm run build:client && scripts/build-native && npm run typecheck`. `npm run check:openapi` is `node scripts/generate-openapi.mjs --check`.

`npm run test:integration` and `scripts/verify --mode fixture` stay red on baseline `9d6aea13f42ec101a850b5037344e893c977b6c0` because of the five known fixtures. They are not acceptance for these units. Do not add a recovery barrier to `recovery_github_reviews`.

The root scripts do not name a Tauri build command. Mac acceptance uses the desktop package’s Tauri build entry once implementation reads `apps/desktop/package.json`. That script name is an evidence gap.

## Fit, tradeoff, rejected alternative, uncertain fact

This fits A→D because the gateway serves immutable shell bundles, the agent’s live edit is an experience revision every client adopts, and native windows stay in the Tauri host that already knows `chats: "separate"`. It also fits the instruction to rework PR #148 without merging it: display publications return, and experience apply does not disappear. Local `--ssh`, the OpenPane name, Switchboard-style pins, and auth-neutral libraries stay in place.

The tradeoff is a larger member-lane tool list and a Postgres appearance store. The host SQLite store becomes an adapter. Shell reload is heavier than an experience swap, and the AIM demo is deliberately the cheaper path. Cohort accounting moves from one process’s window list to connected shell clients.

Rejected alternative: register the UI tools on Trusted Context. That lane can run server-side tools, and Codex there disables shell, which is attractive. It is also mutually exclusive with legacy member turns, buffers output, caps replies at 64 KiB, and would be a second authority beside `submitTurn`. The recording needs the visible canonical conversation on the normal member path. A second rejected shape is publishing a new executable shell for AIM itself. That turns a stylesheet and presentation manifest into model-authored JavaScript, reloads webviews, and resets live surfaces. `aim-classic` is already experience data.

Uncertain fact that would change this recommendation: the packet shows member-lane `tools` only in the `member.hold` branch, and it does not show the supervisor that returns those tool results. If that path cannot return a server-executed result inside the legacy turn, unit 8 cannot be implemented as specified. The fallback is a small server-side return branch on that same member supervisor, still without starting another workflow and without moving the conversation onto Trusted Context. If no return path can exist on the legacy turn, stop and ask Matt. Do not open a second execution authority to finish the demo.

A second fact would change the client package: if the on-camera product must be the SwiftUI process in `CrewMacApp.swift`, Tauri-as-the-Crew-window no longer matches the recording. Option B was deferred, so this plan treats the OpenPane Tauri shell, attached to Crew, as the recorded Mac app.

## Constraints preserved

Overlay network and single owner are the trust boundary. No new pairing, invites, device credentials, device lists, revocation, attestation, or deadlines. Existing Crew invitation pairing is unchanged. Provider credentials stay out of bundles and receipts. No backward compatibility and no feature flags. PR #148 is not modified or merged. The five Crew fixture failures are not fixed here. Live later work uses `LIVE_KEYS_WRAPPER` and prints no secrets. Plan docs, when a later session writes them, go to `.agents/plans/openpane-library-crew` in OpenPane and a short Crew pointer at the GitHub path above, on `plan/openpane-library-crew`, with no commit to main and no PR. Committed plan text excludes private hostnames, IPs, tokens, and home paths. Context inputs stay outside the committed packet.

## Evidence gaps

- Member-turn tool-result supervisor symbol is not in the packet. Unit 8 has to locate the hold-tool return path before adding `dispatchMemberUiTool`.
- `receiptCohortLimit` and `MAX_BUNDLE_BYTES` values are not in the packet. AIM `experience.json`’s full byte size is not in the packet. If the Codex member tool-argument ceiling is below that bundle, unit 8 adds chunked `begin` / `chunk` / `commit` tools that still bump one revision in one commit. Chunking waits on that measurement.
- `display datadog` stays on the local host CLI. Assumption: the Crew AIM path does not need it.
- Draft durability beyond “flush through the conversation command path” is not fully shown. Experience apply does not depend on it. Shell reload does.
- OpenPane Node version is not in the packet. Assumption: build the tarballs with the Switchboard pin’s Node 24.22.3 and npm 11.19.1 unless the repo already pins another version.
- No Mac run and no live call were made in planning. Tauri remote-capability behavior is inferred from current `WebviewUrl::External` code plus the Tauri capability and CSP docs checked 2026-12-12, and still needs a Mac package check.
- No published four-package pin exists yet. Crew unit 7 is blocked until unit 6 produces immutable archives.
- Integration CI cannot pass on the Crew baseline until Matt authorizes a separate fixture repair. Scratch verification of three fixes, and the unverified maintenance fix, were not reproduced here.

## Matt-only question

Authorize a separate repair of the five known integration fixtures before anyone treats `npm run test:integration` or `scripts/verify --mode fixture` as a release gate. That repair is not part of these packages, and the maintenance-admission fixture still needs its own verification. Do not fold a recovery barrier into `recovery_github_reviews`.
