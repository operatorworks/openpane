Two material design contradictions remain. H3 (Crew CI repair) and H4 (Mac access) stay external gates. Nothing below treats a planned test as having run.

## Affected-requirement coverage

Option A phase 0, then Option D, is intact: `@openpane/core`, `@openpane/react`, `@openpane/shell`, and `@openpane/shell-server`; tarball plus pin closure; Crew-owned browser and macOS Tauri client; agent `experience apply` through Crew; #148 reworked so A2UI and whole-app authoring coexist; AIM separate-chat behavior; auth-neutral library and unchanged pairing; overlay-and-single-owner trust; stackable O/C/Q packages; Matt-only questions limited to CI timing, Mac access, and recording/publication.

These prior failure modes are closed in the snapshot:

- **Stable trusted context.** The `<openpane-ui>` hint is fixed at attach; UI hashes and operation IDs are read with `ui context`, so a later turn keeps the Codex context/tools checkpoint.
- **Bounded authoring.** Staging, page caps, the 16-call/170-second turn, and the 11-call AIM budget stay inside the existing tool limits, with a smaller complete schema projection if discovery does not fit.
- **Sequencing.** O1 precedes extraction publication; C4a can follow frozen C3 ports; C4b needs the integrated app; C5 follows the published O4 pin via C1; native fixes are a new OpenPane release and a Crew pin bump.
- **Fixed phase-0 executable hash.** Experience apply changes the experience hash and sequence only, so the shell does not remount on a restyle.
- **Rust transport and browser loader.** Tauri uses a typed Rust stream proxy; the Option D browser loader is one closed module with portable SHA-256/Ed25519, checked before a blob import.
- **Signatures, generation fence, A2UI UUIDs, refresh ACKs.** Release and selection signatures are specified; trusted output is rechecked against the current generation; `a2ui:` ids are mapped to a Crew UUID before admit; refresh advances delivery generation and ACK identity includes it.
- **One revision engine and acyclic packages.** Crew implements the shell-server port; shell does not import React.
- **Overlay bootstrap.** `/ui` is served without a browser bearer token, with Host/Origin checks, and the deployment binds that listener to one owner.
- **Docs-only plan.** The snapshot states that no implementation, live turn, or package publish has run.

## Remaining blockers

**1. Live provider budget is scheduled twice**  
Evidence: `06-agent-authoring.md` requires a real Codex AIM apply through the normal composer, then later defers live provider acceptance to Q1. `09-execution-handoff.md` says C4b first proves the browser live restyle, while Q1 alone is recording readiness. `08-qualification-and-demo.md` allows at most five successful real turns and one diagnostic retry.  
Failure mode: C4b spends the AIM and non-AIM turns, so Q1 cannot repeat the joined browser/Mac journey inside the same budget, or C4b is left without a fixture-only exit.  
Correction: Make C4b acceptance the controlled dispatcher/authoring fixtures only. Count the first real AIM apply and the unrelated restyle only inside Q1’s five-turn budget.  
Owner: plan owner, in `06` and `09`.

**2. Phase-0 experience adoption and the C6 deferral disagree**  
Evidence: `04-crew-gateway-and-state.md` and C2a require an atomic selection/receipt/outbox, and both clients must adopt one selected experience across restart. `05-crew-workbench.md` requires two browsers to take a service-selected experience without reload. `03-shell-contract-and-trust.md` forbids an in-memory broadcast as the only delivery record and keys ACKs by delivery generation. `07-macos-shell.md` says to implement C2’s selection endpoints and durable notification outbox in C6 if phase 0 did not need them.  
Failure mode: C2 can ship CAS storage without a durable feed. C4b’s browser AIM restyle then has no generation-aware delivery path, or a volatile broadcast marks both clients adopted.  
Correction: Keep content-addressed `/ui/assets/<hash>/…` routes on C6. Require the experience selection read/watch, durable outbox, delivery generation, and generation-scoped ACK in C2, before C3/C4b.  
Owner: plan owner, in `04` and `07`.
