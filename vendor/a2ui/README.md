# A2UI desktop SDK pin

Desktop uses a local fork of `@a2ui/web_core@0.17.0` from upstream commit
[`f30d0c1bf36cdb69e6ed3ed412c17737b7b8575f`](https://github.com/a2ui-project/a2ui/tree/f30d0c1bf36cdb69e6ed3ed412c17737b7b8575f).
Both upstream npm release tags identify this commit. The
[pin record](f30d0c1bf36cdb69e6ed3ed412c17737b7b8575f/pin.json) records the
SHA-256 and verified npm integrity of both upstream archives, the fork
archive, the patch files and the build lock. The adjacent JSON manifests
are byte copies from the three archives.

- `pointer-segments.patch` preserves empty JSON Pointer segments in reads, writes,
  signal identities and relative context resolution. A2UI's `/` root convention
  still applies.
- `strict-declarations.patch` initializes RPC call identity through the base error
  context so the inherited optional property works with
  `exactOptionalPropertyTypes`. It also adds the two missing ESM file extensions
  to the legacy type-only import paths.
- `strict-build.patch` enables dependency declaration checks in the source build.

The registry `@a2ui/react@0.17.0` renderer uses Web Core for binding resolution.
The registry artifact passes the strict type check and the Chromium probe with
the fork installed. The root lockfile places the A2UI packages and the
Zod 3 consumer `zod-to-json-schema` under desktop so the catalog, renderer
and core share one Zod 3.25.76 copy. Existing root Zod 4 consumers retain their
versions. The installed gate checks these resolutions after `npm ci`.

## License and notices

Both SDK packages are Apache-2.0. The fork includes upstream's LICENSE and
retains source copyright notices in the emitted code and source maps. The
tag and registry artifacts carry no separate upstream NOTICE file. The three
patches above identify the OpenPane modifications. No package was published.

## Rebuild in scratch space

Extract the upstream source archive for the pinned commit into an empty
directory and apply the three patches with `git apply` from that directory.
Use the Node and npm versions from the pin record. The local source build
uses the retained npm lock for the Web Core workspace, with Prettier added
at 3.8.4. Temporarily move the upstream root `package.json` aside to install
that workspace in isolation. From `typescript/core/web_core`, copy the retained
lock to `package-lock.json`, run `npm pkg set devDependencies.prettier=3.8.4`
and `npm ci --ignore-scripts`, and restore the root manifest. Run the upstream build and publish preparation locally:

```sh
npm run build
node ../../scripts/prepare-publish.mjs
cd dist
npm pack
```

Compare the resulting archive digest with the recorded pin. Downstream
installs use the committed archive directly. Qualify the installed consumer
with `npm ci`, `npm run setup:browser`, and
`node --test tests/protocol/a2ui-sdk-pin.test.mjs tests/application/a2ui-sdk.browser.test.mjs`.
