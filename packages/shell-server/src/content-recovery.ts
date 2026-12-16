import { canonicalJson } from '@openpane/core';
import { artifactHash, parseShellArtifact, sha256, verifyShellRelease, SHELL_LIMITS } from '@openpane/shell';
import { parseExperienceBundle } from '@openpane/shell/experience';
import type { ShellContext } from '@openpane/shell';
import type { ShellServerOptions } from './contracts.js';
import type { ShellProfileRow, ShellTransaction, ShellVerifiedCandidate } from './storage.js';
import { ShellContentDamaged, ShellRefusal } from './errors.js';
import { collectProtectedContent } from './retention.js';
import { next } from './requests.js';
import { saveContent, signedContext } from './selection.js';
import { fence, updateDelivery } from './delivery.js';

/** Content damage is repairable; database/admission failures still abort startup.
 * Check every root and its bounded dependency closure before publishing state. */
export async function validateStartupContent(tx: ShellTransaction, row: ShellProfileRow, builtin: ShellVerifiedCandidate, options: ShellServerOptions): Promise<ShellProfileRow> {
  const read = async (hash: string) => {
    try { return await tx.content.get(hash); }
    catch (error) {
      if (error instanceof ShellContentDamaged) return null;
      throw error;
    }
  };
  const valid = async (reference: ShellProfileRow['healthy']): Promise<boolean> => {
    const roots = [reference.shellArtifactHash, ...(reference.experienceHash ? [reference.experienceHash] : [])];
    const seen = new Set<string>();
    const visit = async (hash: string): Promise<boolean> => {
      if (seen.has(hash)) return true;
      seen.add(hash);
      if (seen.size > options.limits.contents) return false;
      const content = await read(hash);
      if (!content) return false;
      try {
        if (content.hash !== hash || !(content.bytes instanceof Uint8Array) || !Array.isArray(content.dependencies)) return false;
        if (hash === reference.experienceHash) {
          if (content.kind !== 'experience') return false;
          const bundle = parseExperienceBundle(JSON.parse(new TextDecoder('utf-8', { fatal: true }).decode(content.bytes)));
          if (bundle.digest !== hash || content.dependencies.length !== 0) return false;
        } else if (hash === reference.shellArtifactHash) {
          if (content.kind !== 'executable') return false;
          const artifact = parseShellArtifact(JSON.parse(new TextDecoder('utf-8', { fatal: true }).decode(content.bytes)));
          const release = verifyShellRelease(content.release, options.releasePublicKey);
          if (release.artifactHash !== hash || canonicalJson(release.artifact) !== canonicalJson(artifact) || artifactHash(artifact) !== hash || canonicalJson(content.dependencies) !== canonicalJson(artifact.assets.map(asset => asset.sha256))) return false;
        } else if (content.kind !== 'executable' || sha256(content.bytes) !== hash || content.dependencies.length !== 0) return false;
      } catch { return false; }
      for (const dependency of content.dependencies) if (typeof dependency !== 'string' || !await visit(dependency)) return false;
      return true;
    };
    for (const hash of roots) if (!await visit(hash)) return false;
    return true;
  };
  const selectedValid = await valid(row.context.revision), healthyValid = await valid(row.healthy), previousValid = await valid(row.previousHealthy);
  if (selectedValid && healthyValid && previousValid) return row;
  // The installed signed builtin is independently verified at factory entry.
  // Reinstall only those verified bytes; never edit signatures or publications.
  await saveContent(tx, builtin, options, true);
  const reference = { shellArtifactHash: builtin.shellArtifactHash, experienceHash: null };
  const context = selectedValid ? row.context : signedContext(options, row.context.revision.recoveryEpoch, next(row.context.revision.sequence),
    next(row.context.cursor.deliveryGeneration), next(row.context.cursor.position), builtin.shellArtifactHash, null);
  const updated = { ...row, context, healthy: healthyValid ? row.healthy : reference, previousHealthy: previousValid ? row.previousHealthy : reference,
    fault: selectedValid ? 'An unsupported or unavailable fallback appearance reference was reset to builtin; the selected appearance is unchanged. Saved conversations and surfaces are unchanged.'
      : 'A missing or invalid experience reference (including unsupported versions) was restored to builtin. Reapply verified content to repair; saved conversations and surfaces are unchanged.' };
  if (!await tx.profile.compareAndSet(fence(row), updated)) throw new ShellRefusal('conflict', 'Startup content recovery selection changed');
  if (!selectedValid) {
    const older = await tx.deliveries.list(row.context.revision.recoveryEpoch, row.context.cursor.deliveryGeneration);
    if (older.length) await updateDelivery(tx, updated, older.map(item => ({ ...item, participant: { ...item.participant,
      visual: item.participant.visual.kind === 'pending' ? { kind: 'superseded' as const } : item.participant.visual,
      placement: item.participant.placement.kind === 'pending' ? { kind: 'failed' as const, transitionId: item.participant.placement.transitionId, reason: 'Startup fallback superseded placement' } : item.participant.placement } })));
    await tx.outbox.append({ recoveryEpoch: context.revision.recoveryEpoch, position: context.cursor.position, kind: 'change', context });
  }
  return updated;
}

/** The HTTP host serves the installed executable. This lifecycle reconciliation
 * has recovery capacity and never consumes an ordinary operation identity. */
export async function reconcileInstalledExecutable(tx: ShellTransaction, row: ShellProfileRow, builtin: ShellVerifiedCandidate, options: ShellServerOptions): Promise<ShellContext> {
  let updated = row;
  if (row.context.revision.shellArtifactHash !== builtin.shellArtifactHash) {
    await saveContent(tx, builtin, options, true);
    const previous = row.context;
    const context = signedContext(options, previous.revision.recoveryEpoch, next(previous.revision.sequence), next(previous.cursor.deliveryGeneration),
      next(previous.cursor.position), builtin.shellArtifactHash, previous.revision.experienceHash);
    updated = { ...row, context };
    if (!await tx.profile.compareAndSet(fence(row), updated)) throw new ShellRefusal('conflict', 'Installed executable selection changed');
    const older = await tx.deliveries.list(previous.revision.recoveryEpoch, previous.cursor.deliveryGeneration);
    if (older.length) await updateDelivery(tx, updated, older.map(item => ({ ...item, participant: { ...item.participant,
      visual: item.participant.visual.kind === 'pending' ? { kind: 'superseded' as const } : item.participant.visual,
      placement: item.participant.placement.kind === 'pending' ? { kind: 'failed' as const, transitionId: item.participant.placement.transitionId, reason: 'Installed executable superseded placement' } : item.participant.placement } })));
    await tx.outbox.append({ recoveryEpoch: context.revision.recoveryEpoch, position: context.cursor.position, kind: 'change', context });
    const floor = Math.max(row.retentionFloor, context.cursor.position - options.limits.outbox);
    if (floor > row.retentionFloor) {
      await tx.outbox.compact(context.revision.recoveryEpoch, floor);
      if (!await tx.profile.compareAndSet(fence(updated), { ...updated, retentionFloor: floor })) throw new ShellRefusal('conflict', 'Installed executable outbox changed');
    }
  }
  const { hashes: protectedHashes, complete } = await collectProtectedContent(tx, updated, builtin.shellArtifactHash, options);
  if (!complete) return updated.context;
  const candidates = await tx.content.listUnreferenced([...protectedHashes], options.limits.contents + SHELL_LIMITS.assets + 2);
  if (candidates.length > options.limits.contents + SHELL_LIMITS.assets + 1) throw new ShellRefusal('limit', 'Content enumeration exceeds limit');
  for (const content of candidates) if (content.kind === 'executable') await tx.content.remove(content.hash);
  return updated.context;
}
