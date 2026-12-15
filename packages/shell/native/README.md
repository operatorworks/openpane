# Native shell source

The reference desktop app consumes this crate with the `desktop` feature.
Default features exercise portable Unix reservation records and private atomic
storage without a WebView. Random IDs use the operating system through pinned
getrandom; provider credentials, setup and host supervision stay in the app.
The desktop feature preserves the existing exact-origin admission, scoped labels,
single-editor reservation protocol and stable origin storage. It is not a
server-delivered custom-protocol loader or a new generic WebView creation API.

From unpacked shell package sources:

```
cargo check --locked --manifest-path native/Cargo.toml -j4
cargo test --locked --manifest-path native/Cargo.toml -j4
cargo check --locked --manifest-path native/Cargo.toml --features desktop -j4
cargo test --locked --manifest-path native/Cargo.toml --features desktop -j4
```

Cargo.lock records the reference closure (including optional Tauri 2.12.5).
The downstream application owns its lockfile and must compare resolved versions
with the qualified reference closure before release. The npm archive contains
sources and licenses, never a target directory or platform binaries.

Linux portable tests pass with Rust 1.99.0. Desktop compilation on the O3a
Linux machine stops at missing glib-2.0 development metadata; the complete
Tauri dependency closure and Mac runtime are not qualified by that result.
See docs/review/o3a-known-issues.md in the source repository for the remaining
Mac and loader gates. Publication remains blocked pending that qualification.

UI delivery ordering lives in portable `ui_delivery`: strict signed-context
syntax and matching snapshot projections, ordered by recovery epoch before
independent delivery generation. The trusted TypeScript loader verifies
signatures before dispatch. Native broker snapshots and restore confirmations
carry that context; no unsigned epoch can override it. Higher epochs retire old
floors, pending recovery, cached display pages and child reports. Default Cargo
tests qualify the portable parser/order only. Desktop-feature broker/runtime
qualification still requires the platform dependencies and real Mac procedure.
