import { generateKeyPairSync, sign } from 'node:crypto';
import { createTrustedLoader, deliveryIdentity, revisionSigningBytes } from '@openpane/shell';
import { parseExperienceBundle } from '@openpane/shell/experience';

/** Generated keys and finalized rendering projections for transport-only tests. */
export function signedUiFixture(hostId = 'host', profileId = 'profile') {
  const selection = generateKeyPairSync('ed25519'), release = generateKeyPairSync('ed25519');
  const publicKey = key => key.export({ type: 'spki', format: 'der' }).subarray(-32).toString('hex');
  const bootstrap = { installationId: hostId, profileId, selectionPublicKey: publicKey(selection.publicKey), releasePublicKey: publicKey(release.publicKey) };
  const loader = createTrustedLoader({ ...bootstrap, parseExperienceBundle });
  const snapshot = (value, epoch = 1) => {
    const revision = { version: 1, installationId: hostId, profileId, recoveryEpoch: epoch, sequence: value.selection.revision,
      shellArtifactHash: 'a'.repeat(64), experienceHash: value.selection.selected.kind === 'builtin' ? null : value.selection.selected.digest,
      contractVersions: { core: 1, shell: 1, bridge: 1 }, signature: '0'.repeat(128) };
    revision.signature = sign(null, revisionSigningBytes(revision), selection.privateKey).toString('hex');
    const { change = 0, ...rendering } = value;
    const context = { revision, cursor: { deliveryGeneration: value.selection.deliveryGeneration, position: value.selection.deliveryGeneration + 1 } };
    const envelope = item => item === null ? null : { ...item, identity: deliveryIdentity(context) };
    return { ...rendering, ...(Object.hasOwn(rendering, 'envelope') ? { envelope: envelope(rendering.envelope) } : {}),
      ...(rendering.transitions ? { transitions: rendering.transitions.map(item => ({ ...item, envelope: envelope(item.envelope) })) } : {}), context,
      requestEpoch: 1, recoveryGeneration: 1, wakeToken: { instance: 'signed-fixture', counter: change } };
  };
  return { bootstrap, snapshot, verify: value => loader.context(value), verification: async () => value => loader.context(value) };
}
