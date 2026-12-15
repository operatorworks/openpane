The browser runtime bundles the verification portions of @noble/curves 2.0.1
and @noble/hashes 2.0.1 (MIT, Paul Miller). The corresponding license texts
are in licenses/. These are exact build inputs; consumers need only core.
Ed25519 verification uses strict RFC8032 mode, with ZIP215 disabled.

The closed-module syntax validator bundles Acorn 8.19.0 (MIT). The license
is in licenses/acorn-LICENSE.

The closed stylesheet asset validator bundles PostCSS 8.5.33 and
postcss-value-parser 4.2.0 (MIT), with nanoid 3.3.20 (MIT) and picocolors
1.1.1 (ISC). Their licenses are in licenses/.

The portable experience parser bundles postcss-selector-parser 7.1.8 (MIT)
with util-deprecate 1.0.2 (MIT), buffer 6.0.3 (MIT) with base64-js 1.5.1
(MIT) and ieee754 1.2.1 (BSD-3-Clause), pako 2.1.0 (MIT and Zlib), and the
pngjs 7.0.0 browser distribution (MIT). The browser distribution contains its
own Buffer, streams, zlib, and browser compatibility closure; its embedded
copyright and license comments are retained separately in licenses/.
Pako's embedded Zlib notice is also retained separately. These are bundled
build inputs, not runtime dependencies for consumers.
