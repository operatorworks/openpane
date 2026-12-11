# OpenPane A2UI catalog

`catalog.json` identifies the OpenPane catalog for A2UI 1.0. An incompatible
change requires a new catalog URI. A catalog URI identifies a resource already
present in the consumer. The build loads the checked-in schemas, registers the
catalog under the upstream `catalog.json` resolution key and emits a standalone
ES module with Ajv 8.20.0. The validator does not fetch schemas or generate code
at runtime.

The upstream schemas and their original Apache-2.0 license are bundled here.
The source revision and SHA-256 for each unmodified schema are recorded in
[schemas/source.json](schemas/source.json). The OpenPane catalog, assets and
fixtures are repository-authored.

## Surface contract

Submit a batch of one to 32 A2UI messages, all using version `1.0` and the same
surface ID. A new surface specifies the catalog ID in `createSurface`. An empty
create can wait for its first component graph. For a populated graph use a
unique `root` component. Child IDs define order. Each reachable node has exactly
one parent, except the root. `updateComponents` replaces complete definitions
by ID. Unreachable definitions are pruned at the batch boundary and must be
resubmitted to reattach them. A deleted ID remains reserved.

`updateDataModel` with omitted path or `/` replaces the object model. Null at a
non-root path removes the entry. Paths use RFC 6901 token escaping and resolve
own properties. Prototype metaproperties are disallowed. Text and editable
field bindings resolve strings, and a Button disabled binding resolves a
boolean. Each Button emits either `submit` with a declared `/form/<field>`
binding or `select` with a literal item ID.

The contract bounds a complete batch or snapshot to 64 KiB, text to 2 KiB,
components to 128 and JSON and tree depth to 16. Components render plain text,
ordered layout, semantic controls and packaged images from the closed asset
manifest. Agents supply neither URLs nor renderer styles.

The contracts package exports `decodeA2uiBatch`, `applyA2uiBatch`,
`a2uiSnapshot` and `decodeA2uiSnapshot` at `@openpane/contracts/a2ui`. They
are usable without React. The portable renderer fixtures pair streams with
expected tree order, strings, semantic accessibility and event context. The
host-ingress fixture describes revision, scope, receipt and capacity cases for
the later host gate.

## SDK qualification

The React SDK integration is pending. The branch review report records the
pinned SDK qualification failures.
