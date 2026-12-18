Historical O3b working note; superseded. See docs/review/o3b-known-issues.md.

# Retained publication replay before request retirement

While qualifying receipt restoration, the public service refused status for a
retained publication because it checked the request compaction epoch before
looking up the receipt. Original UiDisplayStore.execute checks retained receipts
first for both status and exact publication replay, then checks the request
epoch only for missing records. Compaction preserves current surface receipts.

Preserved the original ordering in the public owner. Recovery epoch validation
still precedes lookup and refuses old-authority operations. A current-authority
read may query the original publication ID without inventing a new ID. Changed
input conflicts. Missing superseded receipts expire normally. Tests cover
current receipt replay/status after compaction, changed input, missing expired
receipt and stale recovery identity; the real authority-fenced restore suite
also checks the original restored receipt under current authority. No recovery
fence, signature or action admission contract changed.
