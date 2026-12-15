The browser runtime bundles the verification portions of @noble/curves 2.0.1
and @noble/hashes 2.0.1 (MIT, Paul Miller). The corresponding license texts
are in licenses/. These are exact build inputs; consumers need only core.
Ed25519 verification uses strict RFC8032 mode, with ZIP215 disabled.

The closed-module syntax validator bundles Acorn 8.19.0 (MIT). The license
is in licenses/acorn-LICENSE.

The closed stylesheet asset validator bundles PostCSS 8.5.33 and
postcss-value-parser 4.2.0 (MIT), with nanoid 3.3.20 (MIT) and picocolors
1.1.1 (ISC). Their licenses are in licenses/.
