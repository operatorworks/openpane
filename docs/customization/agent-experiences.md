# Publish conversation surfaces with A2UI

OpenPane renders agent-authored conversation UI from A2UI 1.0 and the OpenPane
catalog. Use the running host's per-turn CLI prefix. It identifies the installed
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
"${UI[@]}" display schema
```

The context response gives the current request epoch. The schema returns the
catalog identity, offline schemas, packaged asset inventory and limits. The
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
"${UI[@]}" display publish \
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
position. `display status --scope-json "$CONVERSATION_SCOPE" --publication-id
"$PUBLICATION_ID"` retrieves the receipt. `display list` reads the scoped delivery
stream. Start with `display list --scope-json "$CONVERSATION_SCOPE"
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

## Customize the application

App and shell customization uses the [executable React and TypeScript extension
workflow](../extensions/customization-guide.md). Existing declarative appearance
bytes are archived locally and the application opens on builtin appearance.
For builtin recovery, read the current selection revision and recovery generation
from `ui context`. Use those values and a fresh UUID with the per-turn CLI prefix.

```sh
"${UI[@]}" experience restore --builtin --expected-revision "$REVISION" \
  --expected-recovery-generation "$GENERATION" --request-id "recovery:$GENERATION:$UUID"
```
