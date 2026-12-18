Historical O3b working note; superseded. See docs/review/o3b-known-issues.md.

# Frontend actor ordering during asynchronous admission

The admission extraction added an unconditional actor check before the original
store admission. Nine existing authority regressions then failed: blocked sends
were rejected before private blocker settlement could apply its original actor
policy. The original source checks requester authority at provider capture,
after blocker settlement and at dispatch, with separate evidence authorization.

Remove the extra early check, keeping those existing checks and the new
asynchronous admission exclusion around store reservation. No ownership is
transferred and no refused requester dispatches. All 49 frontend authority
intent tests pass against this ordering; revoked, foreign-platform and malformed
actors retain their original refusal and evidence semantics.

The complete gate also preserves scope revocation while asynchronous admission
is held. Scope authorization is rechecked inside the admitted callback before
store reservation. Actor policy remains at its original capture/settlement/
dispatch boundaries. Both scope revocation and original actor tests stay enabled.
