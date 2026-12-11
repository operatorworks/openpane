# Publish conversation surfaces with A2UI

OpenPane renders agent-authored conversation UI from A2UI 1.0 and the OpenPane
catalog. Use the running host's per-turn CLI prefix. It identifies the installed
Node executable, host bundle and profile data directory. Commands that publish,
read or remove a surface take the exact ConversationScope supplied with the
turn. Local socket access and workspace edits follow the agent's existing
approval rules.

## Discover the catalog and current scope

Represent the supplied prefix as an argument array. Use the three supplied
paths and exact scope from the running turn.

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
stream. `display remove` takes a new publication ID, surface ID and expected
revision. A deleted surface ID stays reserved within that conversation.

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
`ui experience restore --builtin` is available for builtin recovery.
