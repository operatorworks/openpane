import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { test } from 'node:test';
import { compareUiRevision, uiRevisionDisposition } from '@openpane/core';
import { assertCompileCases } from '../../../tests/support/compile.mjs';

test('recovery epochs dominate selection sequences and force snapshot reset', () => {
  const profile = { installationId: 'installation', profileId: 'profile' };
  const painted = { ...profile, recoveryEpoch: 7, sequence: 100 };
  const restored = { ...profile, recoveryEpoch: 8, sequence: 2 };
  assert.equal(compareUiRevision(restored, painted), 1);
  assert.equal(uiRevisionDisposition(painted, restored), 'reset');
  assert.equal(uiRevisionDisposition(restored, painted), 'stale');
  assert.equal(uiRevisionDisposition(restored, { ...profile, recoveryEpoch: 7, sequence: Number.MAX_SAFE_INTEGER }), 'stale');
  assert.equal(uiRevisionDisposition(restored, { ...profile, recoveryEpoch: 8, sequence: 3 }), 'advance');
  assert.equal(uiRevisionDisposition(restored, { ...profile, recoveryEpoch: 8, sequence: 1 }), 'stale');
  assert.equal(uiRevisionDisposition(restored, restored), 'same');
  assert.throws(() => uiRevisionDisposition(restored, { ...restored, installationId: 'foreign' }), /profile mismatch/);
  assert.throws(() => compareUiRevision(restored, { ...restored, profileId: 'foreign' }), /profile mismatch/);
  for (const invalid of [-1, NaN, Infinity, 1.5, Number.MAX_SAFE_INTEGER + 1]) {
    assert.throws(() => compareUiRevision({ ...profile, recoveryEpoch: invalid, sequence: 0 }, restored));
    assert.throws(() => compareUiRevision(restored, { ...profile, recoveryEpoch: 8, sequence: invalid }));
  }
});

test('public shell contracts require epoch fencing throughout and verified experience provenance', async () => {
  await assertCompileCases({
    config: 'packages/shell/tsconfig.json',
    prefix: `import type { UiAcknowledgement, UiActionIdentity, UiFeedCursor, UiOperationIdentity, UiOperationReceipt, UiProfileIdentity, ExperienceBundle } from '@openpane/core';
import type { AuthorityEpochPort, NativeBridgeV1, ShellContext, ShellFeedEvent, ShellObservation, ShellTransport, UiRevisionV1, VerifiedExperience, WindowPort } from '@openpane/shell';
export type Ports = [AuthorityEpochPort, NativeBridgeV1, ShellTransport, WindowPort, ExperienceBundle, ShellObservation, UiAcknowledgement, UiActionIdentity, UiFeedCursor, UiOperationIdentity, UiOperationReceipt, ShellContext, ShellFeedEvent, UiRevisionV1, VerifiedExperience, UiProfileIdentity];
export declare const transport: ShellTransport;
export declare const profile: UiProfileIdentity;
`,
    cases: [
      [`export type Epochs = [UiRevisionV1['recoveryEpoch'], ShellContext['revision']['recoveryEpoch'], ShellFeedEvent['context']['revision']['recoveryEpoch'], UiFeedCursor['recoveryEpoch'], UiOperationIdentity['recoveryEpoch'], UiAcknowledgement['recoveryEpoch'], UiActionIdentity['recoveryEpoch'], UiOperationReceipt['identity']['recoveryEpoch']];
export type Verified = VerifiedExperience;
declare const context: ShellContext, receipt: UiOperationReceipt, signal: Parameters<ShellTransport['observe']>[1];
export const current = transport.observe({ kind: 'current', profile }, signal);
export const resumed = transport.observe({ kind: 'resume', context }, signal);
export const handlers: ShellTransport['request'] = { context: async () => context, status: async () => receipt, acknowledge: async () => receipt, action: async () => receipt };
export const contextReply: Promise<ShellContext> = transport.request.context(profile);
export const statusReply: Promise<UiOperationReceipt> = transport.request.status({ ...profile, recoveryEpoch: 1, operationId: 'op' });`, null],
      ...['UiRevisionV1', 'UiFeedCursor', 'UiOperationIdentity', 'UiAcknowledgement', 'UiActionIdentity'].map(type => [
        `declare const missing: Omit<${type}, 'recoveryEpoch'>; export const invalid: ${type} = missing;`, /Property 'recoveryEpoch' is missing/,
      ]),
      [`declare const missing: Omit<VerifiedExperience, never>; export const invalid: VerifiedExperience = { bundle: missing.bundle, revision: missing.revision };`, /Property 'verifiedExperience' is missing/],
      [`declare const route: 'context' | 'status'; transport.request[route](profile);`, /missing the following properties from type 'UiOperationIdentity'/],
      [`declare const original: VerifiedExperience, replacement: ExperienceBundle; export const forged: VerifiedExperience = { ...original, bundle: replacement };`, /Property 'verifiedExperience' is missing/],
      [`declare const context: ShellContext; export const invalid: ShellFeedEvent = { kind: 'reset', context, recoveryEpoch: 2 };`, /'recoveryEpoch' does not exist/],
      [`declare const context: ShellContext; export const invalid: ShellContext = { ...context, cursor: { ...context.cursor, recoveryEpoch: 2 } };`, /not assignable/],
      [`declare const revision: UiRevisionV1, cursor: UiFeedCursor; export const invalid: ShellContext = { revision, cursor };`, /not assignable/],
      [`declare const context: ShellContext, signal: Parameters<ShellTransport['observe']>[1]; transport.observe({ kind: 'resume', context, profile }, signal);`, /'profile' does not exist/],
      [`declare const original: ShellTransport; export const invalid: ShellTransport = { ...original, observe: async function* (request: Extract<ShellObservation, { kind: 'resume' }>) { yield { kind: 'snapshot', context: request.context }; } };`, /not assignable/],
      [`declare const original: ShellTransport, receipt: UiOperationReceipt; export const invalid: ShellTransport['request'] = { ...original.request, context: async () => receipt };`, /not assignable/],
      [`declare const receipt: UiOperationReceipt; export const invalid: UiOperationReceipt = { ...receipt, revision: { recoveryEpoch: 2, sequence: 0 } };`, /'revision' does not exist/],
    ],
  });
});

test('workspace order builds core then shell types before UI consumers', async () => {
  const root = new URL('../../../', import.meta.url);
  const { workspaces } = JSON.parse(await readFile(new URL('package.json', root), 'utf8'));
  assert(workspaces.indexOf('packages/core') < workspaces.indexOf('packages/shell'));
  for (const workspace of workspaces) {
    const manifest = JSON.parse(await readFile(new URL(`${workspace}/package.json`, root), 'utf8'));
    for (const [dependency, owner] of [['@openpane/core', 'packages/core'], ['@openpane/shell', 'packages/shell']]) {
      if (manifest.dependencies?.[dependency]) assert(workspaces.indexOf(owner) < workspaces.indexOf(workspace), `${owner} must precede ${workspace}`);
    }
  }
  const core = JSON.parse(await readFile(new URL('packages/core/package.json', root), 'utf8'));
  const shell = JSON.parse(await readFile(new URL('packages/shell/package.json', root), 'utf8'));
  assert.equal(core.dependencies, undefined);
  assert.deepEqual(shell.dependencies, { '@openpane/core': core.version });
});
