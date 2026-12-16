Historical O3b working note; superseded. See docs/review/o3b-known-issues.md.

# Recovery epoch fences for relay and compaction

A disposable contract probe found that relay's main request and compaction
omitted recovery epoch at the public service boundary. Both accepted a
mismatched supplied epoch because it was ignored. Request compaction counters
and document identity cannot replace the externally retained recovery epoch.

Relay now requires the main's originating recovery epoch. Compaction requires
expectedRecoveryEpoch independently of expectedRequestEpoch. Both compare it
inside the same admitted transaction, before replay, presence mutation,
departure or compaction writes. The host facade forwards the epoch from the
original verified context. It never refreshes it at admission. There is no
read-then-write epoch race and no second coordinator.

Regressions cover mismatched epochs with otherwise matching counters/documents
on both adapters, and actual older-SQL E+1 restore with old administrative
requests. Existing replay and terminal visual assertions remain enabled.
