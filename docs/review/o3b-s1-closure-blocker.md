Historical O3b working note; superseded. See docs/review/o3b-known-issues.md.

# O3b S1 resource-contract resolution

The OpenPane maintainer resolved the resource-contract stop. Signed inventories
now declare `.txt` as `text/plain` and a final path segment with no dot as
`application/octet-stream`. All other unknown extensions remain refused. The
builder and parser use the same mapping, based on the final segment only.

Both types are inert. They cannot be the entry or satisfy the exactly-one
`text/javascript` requirement, and their bytes are not decoded as JavaScript,
CSS or JSON. Existing path, collision, byte/count, digest and signature checks
still apply. Runtime static serving and customization preview send the matching
MIME with `X-Content-Type-Options: nosniff`.

Stylesheet references resolve to the declared inventory path. A bounded literal
query/fragment suffix identifies the same bytes; it does not become part of the
path. Remote, escaping and undeclared references remain refused. No resources
are omitted, tests disabled, or feature flags introduced.

Resolution verification (after building):

```sh
node --test tests/desktop/shell/signed-format.test.mjs tests/customization/build/desktop-url-assets.test.mjs
```

All 99 tests pass, including both original regressions. Browser activation
fetches exact committed text and extensionless bytes and checks their MIME and
nosniff headers. Format cases accept both inert mappings, refuse unknown
extensions and inert entries, verify signatures/digests, and resolve declared
CSS references while rejecting missing/remote/escaping targets.

This resolves the resource stop only. Remaining S1 transaction/port qualification
and S2–S6 completion are separate gates. No native loader, hardware qualification,
O4 publication or downstream adoption is established by this result.
