import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { test } from 'node:test';
import { compareUiRevision, uiRevisionDisposition } from '@openpane/core';
import { assertCompileCases } from '../../../tests/support/compile.mjs';

test('recovery epochs dominate selection sequences and force snapshot reset', () => {
  const painted = { recoveryEpoch: 7, sequence: 100 };
  const restored = { recoveryEpoch: 8, sequence: 2 };
  assert.equal(compareUiRevision(restored, painted), 1);
  assert.equal(uiRevisionDisposition(painted, restored), 'reset');
  assert.equal(uiRevisionDisposition(restored, painted), 'stale');
  assert.equal(uiRevisionDisposition(restored, { recoveryEpoch: 7, sequence: Number.MAX_SAFE_INTEGER }), 'stale');
  assert.equal(uiRevisionDisposition(restored, { recoveryEpoch: 8, sequence: 3 }), 'advance');
  assert.equal(uiRevisionDisposition(restored, { recoveryEpoch: 8, sequence: 1 }), 'stale');
  assert.equal(uiRevisionDisposition(restored, restored), 'same');
  for (const invalid of [-1, NaN, Infinity, 1.5, Number.MAX_SAFE_INTEGER + 1]) {
    assert.throws(() => compareUiRevision({ recoveryEpoch: invalid, sequence: 0 }, restored));
    assert.throws(() => compareUiRevision(restored, { recoveryEpoch: 8, sequence: invalid }));
  }
});

test('public shell contracts require epoch fencing throughout and verified experience provenance', async () => {
  await assertCompileCases({
    config: 'packages/shell/tsconfig.json',
    prefix: `import type { UiAcknowledgement, UiActionIdentity, UiFeedCursor, UiOperationIdentity, UiOperationReceipt } from '@openpane/core';
import type { AuthorityEpochPort, NativeBridgeV1, ShellContext, ShellFeedEvent, ShellTransport, UiRevisionV1, VerifiedExperience, WindowPort } from '@openpane/shell';
export type Ports = [AuthorityEpochPort, NativeBridgeV1, ShellTransport, WindowPort];
`,
    cases: [
      [`export type Epochs = [UiRevisionV1['recoveryEpoch'], ShellContext['recoveryEpoch'], ShellFeedEvent['recoveryEpoch'], UiFeedCursor['recoveryEpoch'], UiOperationIdentity['recoveryEpoch'], UiAcknowledgement['recoveryEpoch'], UiActionIdentity['recoveryEpoch'], UiOperationReceipt['identity']['recoveryEpoch']];
export type Verified = VerifiedExperience;`, null],
      ...['UiRevisionV1', 'ShellContext', 'UiFeedCursor', 'UiOperationIdentity', 'UiAcknowledgement', 'UiActionIdentity'].map(type => [
        `declare const missing: Omit<${type}, 'recoveryEpoch'>; export const invalid: ${type} = missing;`, /Property 'recoveryEpoch' is missing/,
      ]),
      [`declare const missing: Omit<VerifiedExperience, never>; export const invalid: VerifiedExperience = { bundle: missing.bundle, digest: missing.digest, revision: missing.revision };`, /Property '\[verifiedExperience\]' is missing/],
    ],
  });
});

test('workspace order builds core then shell types before UI consumers', async () => {
  const root = new URL('../../../', import.meta.url);
  const { workspaces } = JSON.parse(await readFile(new URL('package.json', root), 'utf8'));
  assert(workspaces.indexOf('packages/core') < workspaces.indexOf('packages/shell'));
  for (const consumer of ['packages/theme', 'packages/client', 'apps/desktop']) {
    assert(workspaces.indexOf('packages/shell') < workspaces.indexOf(consumer));
  }
  const core = JSON.parse(await readFile(new URL('packages/core/package.json', root), 'utf8'));
  const shell = JSON.parse(await readFile(new URL('packages/shell/package.json', root), 'utf8'));
  assert.equal(core.dependencies, undefined);
  assert.deepEqual(shell.dependencies, { '@openpane/core': core.version });
});
