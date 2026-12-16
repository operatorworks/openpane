Historical O3b working note; superseded. See docs/review/o3b-known-issues.md.

# Display scope refusal parity

The migrated packaged CLI regression expects foreign scope to return
`forbidden-scope`, as the original owner does. The extracted argv decoder instead
classified a syntactically valid foreign scope as malformed input. Kept scope
syntax decoding in argv and left authorization to the public service, whose
profile/scope check refuses before any publication write. The original CLI
assertion remains enabled; no Host/Origin, signature or conversation-scope fence
was removed. The signed socket/CLI fixtures now carry originating contexts.
