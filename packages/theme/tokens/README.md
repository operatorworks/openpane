# OpenPane color tokens

`default.tokens.json` supplies the built-in desktop and native colors. Run
`npm run tokens:generate` after editing it. `npm run tokens:check` compares the
generated TypeScript and CSS byte for byte with the source projection.

OpenPane imports a complete [DTCG 2025.10 color document](https://www.designtokens.org/tr/2025.10/color/)
with both `color.light` and `color.dark` groups, each declaring `"$type":"color"`.
Each mode supplies canvas, surface, raised, text, muted, border, controlBorder,
accent, onAccent, danger, onDanger and focus. Place namespace, name and label in
the root `org.operatorworks.openpane.palette` extension. Descriptions may use
`$description` on the document, groups and tokens.

Each token has an opaque sRGB object at `$value`. Supply exactly three finite
components in [0, 1]. Optional alpha must be 1, and optional six-digit hex must
match the channels rounded with `Math.round(channel * 255)`. The canonical
document writes those bytes divided by 255 in fixed order, omitting optional
hex, alpha and descriptions. OpenPane hashes the canonical UTF-8 for content
identity. Aliases, `$extends` and `$ref` are unsupported in this profile.

Desktop uses generated CSS defaults and runtime variables for selected palette
scopes. React Native uses the generated TypeScript colors. A future Flutter
adapter can map these same roles and modes to Flutter theme extensions and test
equality of resolved RGB bytes. Platform rendering can use native affordances.
