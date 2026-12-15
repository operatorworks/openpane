import { randomUUID } from 'node:crypto';
import { join } from 'node:path';
import { createShellService } from '@openpane/shell-server';
import type { ShellAuthorizationPort, ShellVerifiedCandidate } from '@openpane/shell-server';
import { createSqliteShellStore } from '@openpane/shell-server/sqlite';
import { createTrustedLoader, verifyShellAssets, verifyShellRelease } from '@openpane/shell';
import { parseExperienceBundle } from '@openpane/shell/experience';
import { openUiAuthority } from './ui-authority.js';

/** Installed build bytes are the trust root. No runtime release signer. */
export function fixedShellCandidate(files: ReadonlyMap<string, Uint8Array>): { readonly candidate: ShellVerifiedCandidate; readonly releasePublicKey: string } {
  const json = (name: string) => {
    const bytes = files.get('browser-shell/' + name);
    if (!bytes) throw new Error('Signed fixed shell is missing; rebuild the installed application');
    return JSON.parse(new TextDecoder('utf-8', { fatal: true }).decode(bytes));
  };
  const { releasePublicKey } = json('release-public.json');
  const release = verifyShellRelease(json('release.json'), releasePublicKey);
  const resources = release.artifact.assets.map(asset => {
    const bytes = files.get('browser-shell/' + asset.path);
    if (!bytes) throw new Error('Signed fixed shell resource is missing');
    return { path: asset.path, mime: asset.mime, bytes, kind: 'file' as const, redirected: false as const };
  });
  verifyShellAssets(release.artifact, resources);
  return { releasePublicKey, candidate: { release, resources, shellArtifactHash: release.artifactHash, experienceHash: null, experience: null, contents: [] } };
}
/** Caller holds ownDirectory for the entire lifetime. One service, one SQL
 * adapter, and one external authority/admission owner. */
export async function openUiShell(input: {
  readonly directory: string;
  readonly installationId: string;
  readonly fixed: ReturnType<typeof fixedShellCandidate>;
  readonly authorization: ShellAuthorizationPort;
  readonly restore?: { readonly snapshot: string | null; readonly restoreId: string };
}) {
  const owner = openUiAuthority(input.directory, input.installationId, input.restore ? 'maintenance' : 'startup');
  let store, server;
  try {
    if (input.restore) await owner.beginRestore(input.restore.snapshot, input.restore.restoreId);
    await owner.prepareDatabase();
    store = createSqliteShellStore(join(input.directory, 'ui.sqlite'), owner.assertAdmission); owner.attachStore(store);
    const loader = createTrustedLoader({ ...owner.profile, releasePublicKey: input.fixed.releasePublicKey, selectionPublicKey: owner.signer.publicKey, parseExperienceBundle });
    server = await createShellService({ profile: owner.profile, store, authority: owner.authority, admission: owner.admission, recoveryAdmission: owner.recoveryAdmission,
      actionJournal: owner.actionJournal, signer: owner.signer, releasePublicKey: input.fixed.releasePublicKey, builtin: input.fixed.candidate,
      authorization: input.authorization, build: { async build() { throw new Error('Executable release replacement is unavailable'); } }, source: { async read() { throw new Error('Opaque source is unavailable'); } },
      clock: { now: () => Date.now() }, verifyContext: value => loader.context(value),
      limits: { operations: 4096, metadataBytes: 32 * 1024 * 1024, historyBytes: 32 * 1024 * 1024, contentBytes: 64 * 1024 * 1024, contents: 256, cohort: 64, outbox: 1024, presence: 64, pins: 1024 } });
    // The local HTTP host always serves the installed executable. Publish that
    // exact identity before any client can acknowledge a painted selection.
    const state = await server.service.readUiState(owner.profile);
    if (state.context.revision.shellArtifactHash !== input.fixed.candidate.shellArtifactHash) {
      const experience = state.context.revision.experienceHash === null ? null : await server.service.readExperienceBundle(owner.profile, state.context.revision.experienceHash);
      await server.service.select({ identity: { ...owner.profile, recoveryEpoch: state.context.revision.recoveryEpoch,
        operationId: `${state.requestEpoch}:${randomUUID()}` }, expectedSequence: state.context.revision.sequence,
        candidate: { ...input.fixed.candidate, experience, experienceHash: experience?.digest ?? null } });
    }
    const active = server;
    return { profile: owner.profile, service: active.service, loader, fixed: input.fixed,
      bootstrap: { ...owner.profile, releasePublicKey: input.fixed.releasePublicKey, selectionPublicKey: owner.signer.publicKey },
      async close() { try { await active.close(); } finally { await owner.close(); } } };
  } catch (error) { try { if (server) await server.close(); else if (store) await store.close(); } finally { await owner.close(); } throw error; }
}
