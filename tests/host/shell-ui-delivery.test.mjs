import assert from 'node:assert/strict';
import test from 'node:test';
import { parseShellUiContext, parseShellUiClientSnapshot, deliveryIdentity } from '@openpane/shell';
import { serviceFixture } from '../support/shell-server.mjs';

async function fixture(t) {
  const f = await serviceFixture(); t.after(() => f.close());
  const state = await f.service.readUiState(f.profile), context = state.context;
  const selection = { revision: context.revision.sequence, deliveryGeneration: context.cursor.deliveryGeneration, selected: { kind: 'builtin' }, previousHealthy: { kind: 'builtin' } };
  return { ...f, state, context, selection, verify: value => f.loader.context(value) };
}
test('signed UI context derives authority and rejects unsigned projection overrides', async t => {
  const f = await fixture(t);
  const value = { version: 1, hostId: f.profile.installationId, profileId: f.profile.profileId, requestEpoch: f.state.requestEpoch,
    recoveryGeneration: f.state.builtinRecoveryGeneration, revision: 0, selection: f.selection, capabilities: [], fault: null, context: f.context };
  assert.deepEqual(parseShellUiContext(value, f.verify), value);
  for (const changed of [{ hostId: 'foreign' }, { profileId: 'foreign' }, { revision: 3 }, { selection: { ...f.selection, revision: 1 } }, { selection: { ...f.selection, selected: { kind: 'experience', digest: 'a'.repeat(64) } } }, { context: { ...f.context, revision: { ...f.context.revision, recoveryEpoch: 2 } } }]) {
    assert.throws(() => parseShellUiContext({ ...value, ...changed }, f.verify));
  }
  const { context: _context, ...unsigned } = value;
  assert.throws(() => parseShellUiContext(unsigned, f.verify));
});
test('signed snapshot rejects conflicting appearance, generation and unknown identity fields', async t => {
  const f = await fixture(t);
  const value = { version: 1, requestEpoch: 1, recoveryGeneration: 1, wakeToken: { instance: 'fixture', counter: 0 }, selection: f.selection, bundle: null, envelope: null, fault: null, transitions: [], display: null, context: f.context };
  assert.deepEqual(parseShellUiClientSnapshot(value, f.verify), value);
  assert.throws(() => parseShellUiClientSnapshot({ ...value, recoveryEpoch: 2 }, f.verify));
  assert.throws(() => parseShellUiClientSnapshot({ ...value, selection: { ...f.selection, deliveryGeneration: 99 } }, f.verify));
  assert.deepEqual(deliveryIdentity(f.context), { ...f.profile, recoveryEpoch: 1, sequence: 0, shellArtifactHash: f.context.revision.shellArtifactHash, experienceHash: null, deliveryGeneration: 1 });
});
test('coherent UI state keeps compaction and recovery generations independent from signed revision', async t => {
  const f = await fixture(t);
  await f.service.refresh({ identity: f.identity(), expectedSequence: 0 });
  await f.service.compact({ expectedRecoveryEpoch: 1, profile: f.profile, expectedRequestEpoch: 1, abandonWaits: false });
  const current = await f.service.readUiState(f.profile);
  assert.equal(current.requestEpoch, 2);
  assert.equal(current.builtinRecoveryGeneration, 1);
  assert.equal(current.context.revision.recoveryEpoch, 1);
  assert.equal(current.context.revision.sequence, 0);
  assert.equal(current.context.cursor.deliveryGeneration, 2);
});

test('neutral delivery identity cannot override the signed snapshot authority', async t => {
  const f = await fixture(t);
  const selected = await f.service.refresh({ identity: f.identity(), expectedSequence: 0 });
  const { requestDigest: _digest, participants: _participants, ...envelope } = selected.delivery;
  const value = { version: 1, requestEpoch: 1, recoveryGeneration: 1, wakeToken: { instance: 'fixture', counter: 1 },
    selection: { ...f.selection, deliveryGeneration: selected.context.cursor.deliveryGeneration }, bundle: null, envelope, fault: null, transitions: [], display: null, context: selected.context };
  assert.deepEqual(parseShellUiClientSnapshot(value, f.verify), value);
  for (const changed of [{ recoveryEpoch: 2 }, { profileId: 'foreign' }, { shellArtifactHash: 'f'.repeat(64) }]) {
    assert.throws(() => parseShellUiClientSnapshot({ ...value, envelope: { ...envelope, identity: { ...envelope.identity, ...changed } } }, f.verify), /identity differs/);
  }
  const { identity: _identity, ...unsigned } = envelope;
  assert.throws(() => parseShellUiClientSnapshot({ ...value, envelope: unsigned }, f.verify));
});
