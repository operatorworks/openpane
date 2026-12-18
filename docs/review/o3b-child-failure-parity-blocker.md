Historical O3b working note; superseded. See docs/review/o3b-known-issues.md.

# O3b stop: native relay drops an existing child's failed visual result

Status: reproduced during S4 source-port regression migration; S4 is not accepted.
Owner: OpenPane maintainer.
Condition: **false source assertion** in native placement/receipt parity.

The original `UiStore.resolvePlacement` carries a matching existing document's
terminal `rendered` **or** `failed` visual result into the transition slot when
its exact native binding resolves. The existing regression requires either
ordering (failure before relay, or relay before failure) to settle to a failed
transition and a partial delivery. The extracted service's relay path searches
only for `rendered`. Failure before relay leaves the transition visual pending
although its placement is ready. Status continues to report pending.

## Reproduction

After building:

```sh
node --test --test-name-pattern='existing child failure settles' tests/host/ui-store.test.mjs
```

Both existing order variants now construct the public service through
`openUiShell` and `UiService` with real disposable current-schema SQLite and
retained authority. They no longer exercise the embedded owner. The rest of the
legacy suite remains unmigrated; it is not deleted or counted as S4 acceptance.

1. Register a native main and an existing visible chat child.
2. Apply a verified experience selecting separate chat windows.
3. Record and acknowledge the main's actual paint.
4. Reserve the transition for that child's exact scope, view, label, native
   transition ID and binding revision.
5. Record the child's rendering failure, then relay that exact ready binding.
6. Read status through the facade and inspect the transition slot.

Observed: transition visual `pending`; expected: `failed`. The opposite ordering
passes. Result: two tests, one pass and one failure. The same original variants
passed against the embedded source before their migration. No false rendered
health, action replay, authority race or new mutable head is claimed here.
This is a source/contract assertion failure, not a hardware-only limitation.

## Exact unblock action

Correct the extracted placement/visual reconciliation contract to preserve the
existing terminal document result for the exact frozen context and resolved
binding, including failure recorded before binding resolution. Qualify both
order variants against the public owner, plus mismatched binding/context and
hidden/unpainted refusal controls. Do not invent paint, weaken the terminal
assertion, route this test back through UiStore or add a host coordinator.
Resume the remaining direct caller/native fixture migration and delete the old
embedded files only after the complete S4 gate passes. S5's complete shared
conformance matrix and S6 integration/recovery proof remain outstanding.

## Maintainer decision and resolution

Preserve the original terminal result, rendered or failed, in either ordering.
The public owner's relay now looks up the same operation's exact frozen document
context before reconciling the reserved transition. Binding transition ID and
revision, target scope/view/label, source broker/profile and document incarnation
remain mandatory. A rendered result additionally requires current visible,
matching paint; binding resolution alone cannot report rendering.

The migrated regression runs both failure orderings and wrong-binding,
wrong-context, hidden and unpainted controls against public service composition
with disposable SQLite and retained authority. All six pass. Wrong context
refuses the relay; wrong binding leaves placement unresolved; hidden/unpainted
ACKs refuse and resolving their bindings leaves visual pending. No embedded
owner, fabricated paint or host coordinator is involved. Remaining S4 migration
and S5/S6 acceptance are separate gates.
