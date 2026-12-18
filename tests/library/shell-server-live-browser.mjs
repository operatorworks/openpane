// Standalone real-host integration entry. The imported node:test harness owns
// the listener, independent browser contexts, generated keys and cleanup.
await import('../application/shell-server-recovery.test.mjs');
