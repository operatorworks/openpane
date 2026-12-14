# @openpane/react

Conversation application components and coordination for a trusted React shell.
Install the packed core, shell and React archives together, with React and
React DOM **19.3.1**. TypeScript DOM consumers also use the optional exact peers
`@types/react` **19.3.0** and `@types/react-dom` **19.3.0**. Import
`@openpane/react/styles.css` once in the application entry. Renderer consumers,
including SSR builds, need a bundler that handles PNG imports (for example,
esbuild with a `.png` file loader). Vite handles these imports directly in
client builds; for Vite SSR builds, add `@openpane/react` to `ssr.noExternal`
(for example, `ssr: { noExternal: ['@openpane/react'] }`) so Vite processes the
renderer's `?no-inline` PNG import instead of leaving `@openpane/react`
external to Node at server startup.

The root exports `BrowserApplication`, `ConversationView`, `ConversationStatus`,
`Composer`, `ConversationPermissions`, `ConversationSurface`, `HomeSurface`,
`AgentsPane`, `StatusPane`, `ExperienceScope`, `ThemeScope`, `ThemeProvider`,
`useTheme`, `createApplicationController`, `createConversationSource`,
`ConversationUnavailable`, `WindowRuntime`, `WindowCoordinator` and
`WindowApplication`, plus their controller/source/storage contracts and the shell-owned
`WindowPort`, `ShellTransport`, `NativeBridgeV1` and `VerifiedExperience` types.

Focused entries:

- `/source`: `ConversationSource`, its factory, target, authority, capabilities
  and typed unavailability.
- `/store`: the single conversation store and its draft/outbox/frontend journal
  contracts, plus compatibility checking.
- `/store-react`: the store subscription hook.
- `/theme`: inherited theme context.
- `/primitives`: DOM controls and `ThemeScope`.
- `/sdk`, `/tools`, `/react-tools`: React extension contracts and the shared frontend-tool registry.
- `/styles.css`: foundation, application, experience, Home and A2UI styles.

The explicit `/application/<module>` and `/shell/<module>` exports in the
manifest support application composition and isolated testing of the extracted
modules. They contain the implementation, rather than importing another app.
They include controller, storage/editor/recovery, experience/display,
personalization, extension, window and transcript components. The reference
app consumes these same exports. There are no private source aliases.

Create a `ConversationSource` with the service adapter, explicit execution-lane
`ConversationAuthority` and declared capabilities. Every `ConversationTarget`
contains scope and authority. The authority identifies the backend lane before
a run exists; it is not a credential or a replacement for core `RunIdentity`.
The qualified `session(authority)` exposes the retained service operations
(images, permissions, continuation, search, extension operations and recovery).
`open` returns the existing store's scoped port. `send`, `decide`, `cancel`,
`status`, `list`, `displayRead` and `displayAction` report typed unavailability.
Observation cancellation only closes that feed. Commands retain their exact
identity/body, and only the backend admits execution. No second journal exists.

Pass a source factory, view-storage factory and ID factory to
`createApplicationController`. Pass that controller to `BrowserApplication`.
The browser/Tauri entry owns service loading, branding, native IPC and resource
loading. `WindowRuntime` requires source, UI-request and native-window ports;
its native reservation adapter preserves the existing single-editor handoff.
`ExperienceScope` takes a UI delivery transport and an application-owned
resource staging function. That loader must validate resources before returning
a staged stylesheet. O3 supplies signed `VerifiedExperience` loading; this
extraction preserves the existing local host validation and delivery protocol.

Standalone `ConversationView` inherits its surrounding theme unless `contentPalette`
is supplied. For interactive surfaces, pass a `ConversationDisplaySession` as
`displaySession`: its explicit `scope` must match the conversation, `read(signal)`
returns that session's publications, and `action` is a capability result containing
an available dispatch callback or an unavailability reason. The callback owns the
backend's display subscription/window identity. Without a session or a live UI
transport, surfaces remain readable and explain why actions are unavailable.

The conditional Lit dependency closure is bundled with its licenses. Runtime dependencies and declarations from generic internal contracts, SDK and
pinned third-party renderers are folded into the build. React/core/shell stay
external. `THIRD_PARTY_NOTICES.md` contains bundled dependency licenses. No
service-specific adapter, provider credential, native transcript or Node runtime
is included. Run `node scripts/verify-library-packages.mjs` from the repository
to install archives outside the checkout and exercise the application in Chromium.

Window composition accepts structural `WindowStoragePort`/`WindowViewStorage`;
`browserWindowStorage` is the IndexedDB reference adapter. `DesktopWindowPort`
and `DesktopWindowContext` name the retained reservation RPC protocol and are
public types, distinct from the O3 shell `WindowPort.openWindow` contract. The
embedding app supplies `onReload`/runtime `reload` and preference `fileExport`
policy. Source display-read capabilities gate both subscription and rendering.
The opened `ConversationSourcePort.admit` prevents unsupported commands from
creating journal or captured-tool entries. Neutral service errors/options are
owned by `@openpane/core`, so service-only consumers do not install React.
