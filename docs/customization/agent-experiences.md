# Author experiences and A2UI conversation surfaces

OpenPane accepts bounded experiences to restyle the whole app and A2UI 1.0
conversation surfaces rendered through the OpenPane catalog. Experiences control
theme, scoped CSS, local assets and Home/transcript/window policy; surfaces
cannot change those settings or publish shell code. Use the running host's per-turn CLI prefix. It identifies the installed
Node executable, host bundle and profile data directory. Commands that publish,
read or remove a surface take the exact ConversationScope supplied with the
turn. Local socket access and workspace edits follow the agent's existing
approval rules.

## Discover the catalog and current scope

Represent the supplied prefix as an argument array. Use the three supplied
paths and exact scope from the running turn. The direct Codex driver supplies
this prefix when the host enables the local UI CLI. A Codex SDK turn or another
session without the prefix can use the exact Node executable, host bundle and
profile directory from its launcher or host operator.

```sh
UI=( '/absolute/path/to/node' '/absolute/path/to/main.js' ui
     --data-dir '/absolute/path/to/profile' )
"${UI[@]}" context
"${UI[@]}" experience schema
"${UI[@]}" display schema
```

The context response includes the signed `context`, request epoch and appearance
revision. Save that response and extract its `context` object as `UI_CONTEXT_JSON`
for the operation. Every authoring, status, wait and display read command requires
`--ui-context-json "$UI_CONTEXT_JSON"`. Keep the originating signed context with
the request/publication ID and exact body for retries and status; do not fetch a
new context to re-stamp an ambiguous operation. A deliberate new operation reads
a fresh context. A higher recovery epoch retires old-authority requests.
`experience schema` returns the v2 manifest schema, semantic parts/roles/states
and experience limits. `display schema` returns the A2UI catalog identity, offline
schemas, packaged asset inventory and surface limits. The
scope is supplied separately in the turn. For an operator-directed publication,
`ui targets` lists committed conversations with their complete scopes. Follow
the cursor and choose the intended conversation explicitly.

## Publish and revise a surface

Use an `EPOCH:UUID` publication ID. Create with expected revision zero. Use a
fresh publication ID and the current revision for each update or deletion.
Reuse the original ID and input together when retrying an unconfirmed publish.
Use component ID `root` for the top of the tree. The host keeps components
reachable from that ID at the end of the batch.

```sh
"${UI[@]}" display publish --ui-context-json "$UI_CONTEXT_JSON" \
  --scope-json "$CONVERSATION_SCOPE" \
  --publication-id "$PUBLICATION_ID" --expected-revision 0 --stdin <<'JSON'
[{
  "version": "1.0",
  "createSurface": {
    "surfaceId": "summary",
    "catalogId": "https://operatorworks.github.io/openpane/a2ui/catalog/v1/catalog.json",
    "components": [
      {"id": "root", "component": "Text", "text": "Review the conversation summary.", "variant": "heading"}
    ]
  }
}]
JSON
```

A successful response identifies the surface, revision and first publication
position. `display status --ui-context-json "$UI_CONTEXT_JSON" --scope-json "$CONVERSATION_SCOPE" --publication-id
"$PUBLICATION_ID"` retrieves the receipt. `display list` reads the scoped delivery
stream. Start with `display list --ui-context-json "$UI_CONTEXT_JSON" --scope-json "$CONVERSATION_SCOPE"
--subscription-id "$SUBSCRIPTION_ID"`. For each subsequent page, pass the
returned `next` cursor as `--cursor-json` with the same scope and subscription
ID. A page carries up to eight publications and 512 KiB. Continue until the
initial snapshot returns a live cursor. On a reset response, restart without
a cursor. `display remove` takes a new
publication ID, surface ID and expected revision. A deleted surface ID stays reserved within that conversation.

Publish a single surface's ordered batch as JSON. OpenPane commits the whole
batch after validation. Use `updateComponents` for complete component upserts
and `updateDataModel` for model changes. The catalog uses plain text, packaged
images and semantic roles. It permits `submit` and `select` buttons. The host
checks the active window scope, surface revision and source control, then
continues the conversation with the approved action. Keep provider credentials
and private data out of surfaces, model values and receipts.

## Make one visible edit

Copy [Messenger 2002](../../examples/experiences/messenger-2002/) into the
requested authoring workspace, or create an `experience.json` using the schema.
Change `theme.light.colors.accent` to `#4a3678` and its dark counterpart to a
readable color. The title strips and accents change when applied. Tokens alone
do not require editing the stylesheet.

Read `context` immediately before a new operation. In the following commands,
replace `REVISION`, `EPOCH`, `UUID` and `DIRECTORY` with the returned revision,
request epoch, a fresh UUID and the absolute source directory. Quote them as
individual arguments. Save the chosen request ID before sending the command.

```sh
"${UI[@]}" experience apply --ui-context-json "$UI_CONTEXT_JSON" --directory 'DIRECTORY' \
  --expected-revision REVISION --request-id 'EPOCH:UUID'
"${UI[@]}" wait --ui-context-json "$UI_CONTEXT_JSON" --request-id 'EPOCH:UUID' --wait-ms 30000
"${UI[@]}" status --ui-context-json "$UI_CONTEXT_JSON" --request-id 'EPOCH:UUID'
```

`apply` validates all bytes before selecting an immutable, content-addressed
bundle. An exact retry of the same request ID returns its original receipt.
Different input under that ID conflicts. A stale revision requires reading
context and making a new deliberate operation. Never turn an ambiguous outcome
into another request ID without checking the original status.

A receipt identifies each window, visual result and placement result. Pending,
failed, departed and superseded windows remain explicit. A 30-second wait ending
with pending is not a successful paint. Hidden windows acknowledge when visible.
An interrupted wait can be resumed with the same ID. Selection is distinct from
an actual painted-window acknowledgement.

To redeliver the selected bytes, use a new ID and current revision:

```sh
"${UI[@]}" experience refresh --ui-context-json "$UI_CONTEXT_JSON" --expected-revision REVISION --request-id 'EPOCH:UUID'
"${UI[@]}" experience restore --ui-context-json "$UI_CONTEXT_JSON" --builtin --expected-revision REVISION \
  --expected-recovery-generation GENERATION --request-id 'recovery:GENERATION:UUID'
```

`GENERATION` is `recoveryGeneration` from context. Builtin restore uses the
reserved `recovery:GENERATION:UUID` request ID. The persistent **Restore
OpenPane appearance** control and Command/Control–Shift–Backspace also work
locally during an outage. They reconcile with the host when connected. If a
newer selection conflicts, retry restore explicitly. Existing child windows
retain their editor owners; builtin policy puts future new chats inline.

## Author tokens, styles and assets

`experience schema` returns the version-2 manifest schema, pane choices, semantic parts, applicable roles/states, supported declarations and limits. Version 1 experience bundles must be reauthored; signed selection authority accompanies the rendering projection.

Every v2 manifest adds `theme.density` (`comfortable` or `compact`) and these presentation fields:

```json
{
  "home": { "kind": "stack", "panes": ["agents", "conversations"] },
  "transcript": "lines"
}
```

Alternatively, use `{"kind":"columns","primary":["conversation"],"secondary":["extensions","status"],"balance":"primary-wide"}` for Home. Regions are nonempty and pane kinds are unique across the entire composition. Other balance values are `even` and `secondary-wide`; `transcript` can also be `bubbles`. Panes show actual host data and keep ordinary routes to omitted capabilities. A separate-chat main's conversation pane shows placement status; browser fallback can show the real inline editor.

[AIM Classic](../../examples/experiences/aim-classic/) demonstrates the directory/lines look. [Messenger 2002](../../examples/experiences/messenger-2002/) demonstrates the contrasting workbench. Both are optional. A cold v2 startup chooses Home; live apply preserves your current destination. Chats reveals the editor even when Home omits it.

Compact density uses smaller desktop targets only for fine-pointer environments without coarse input. Coarse/hybrid targets remain at least 44px. The same inherited theme reaches main and detached windows. The authoring CSS changes appearance; the manifest owns layout and application actions remain unchanged.

`[data-openpane-part="button"][data-openpane-role="navigation"][data-openpane-state="selected"]` styles selected navigation. Action roles include send, stop, approval and ordinary tones. Use only combinations returned by discovery; role/state attributes must be in the same compound as their applicable part. Native `:active`, `:disabled`, `:checked` and other discovered states remain functional. Bounded gradients and bevel shadows are available; arbitrary layout, imports and remote resources are rejected.

Structural changes wait for active text composition to finish. A visible document's pending receipt can mean this deferral; the protected status says “Appearance waiting for text input to finish”. It is neither a render success nor a failed apply. A newer apply or restore cancels the older candidate. No theme operation sends a message or queries a provider. The local builtin restore can also wait for composition; its notice distinguishes saving the selection from completing the visible restore.

Web CSS cannot repaint native OS window controls. The [reference sheet](references/aim-classic.md) explains the visual target and platform differences.

The theme has system/light/dark mode and separate light/dark token sets: colors,
spacing, radius, typography, system font stacks, border/shadow treatments and
chart colors. Presentation selects labeled page navigation or a rail, inline or
separate native chats, and bounded child geometry/title treatment. A browser
reports its inline placement fallback.

The stylesheet is restricted to `[data-openpane-part="…"]` selectors and visual
properties. Use the complete part inventory and exact hyphenated names from
`experience schema`. Styles cannot add executable
controls, hide recovery, reposition protected approvals or fetch arbitrary URLs.
Use the [extension guide](../extensions/customization-guide.md) for new behavior.

Every asset declares its filename, byte count and SHA-256. Use the UTF-8
encoded length for CSS and the original binary file length for PNGs.
After changing the example CSS, run `node update-assets.mjs` in its directory.
The directory loader computes the complete bundle digest. `--stdin` instead of
`--directory` accepts a complete bundle containing manifest, stylesheet, base64
PNG assets and canonical digest. Do not pipe a partial manifest to that mode.

Limits are 64 KiB manifest, 128 KiB stylesheet, 16 PNGs totaling 2 MiB and 2048 px
per image dimension. Assets stay local to the bundle. Remote fonts, images,
imports and scripts are rejected. Invalid bundles leave the selected experience
and drafts intact. Failed painting keeps the last usable appearance in the running document. After reload, if the selected bundle cannot load, builtin recovery remains available.

## Prune unused experiences

Read current context and use a fresh `EPOCH:UUID`:

```sh
"${UI[@]}" experience prune --keep 2 --request-id 'EPOCH:UUID'
```

Prune reclaims unselected, unreferenced bundles. Selected, healthy, previous
healthy and pending delivery bytes remain protected. It leaves surfaces, action
reservations and drafts intact. Exact replay returns the original result.
Delivery references are conservative until a replacement paints or the window
departs. If rejected candidates fill bundle capacity, restore builtin, wait for
it to render, then prune before applying a corrected bundle.

## Three authoring domains

The shell is trusted executable React/TypeScript, built through the
[extension workflow](../extensions/customization-guide.md). Experiences are
bounded visual/layout data for the whole app. A2UI is conversation-scoped data
inside the shell and inherits its theme. A surface cannot set CSS, window policy,
app appearance or shell code. Experience selection and surface revisions are
independent: restyling cannot republish, reactivate or execute a surface action.
Read `ui context`, `experience schema` and `display schema` before authoring
with the exact per-turn prefix and ConversationScope. Keep provider credentials
out of bundles, surfaces and receipts. Recovery controls stay outside authored
styles. Datadog publication is deferred until it uses A2UI.
