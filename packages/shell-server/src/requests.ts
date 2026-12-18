import { canonicalJson } from '@openpane/core';
import type { UiOperationIdentity, UiProfileIdentity } from '@openpane/core';
import { sha256, verifyShellAssets, verifyShellRelease } from '@openpane/shell';
import { parseExperienceBundle } from '@openpane/shell/experience';
import { count, identifier } from '@openpane/core/decode';
import type { ShellContentRow, ShellProfileRow, ShellVerifiedCandidate } from './storage.js';
import { ShellRefusal } from './errors.js';

export const digest = (value: unknown): string => sha256(canonicalJson(value));
export const bytes = (value: unknown): number => Buffer.byteLength(canonicalJson(value));
export function next(value: number): number {
  count(value);
  if (value === Number.MAX_SAFE_INTEGER) throw new ShellRefusal('limit', 'Shell counter exhausted');
  return value + 1;
}
export function sameProfile(left: UiProfileIdentity, right: UiProfileIdentity): boolean {
  return left.installationId === right.installationId && left.profileId === right.profileId;
}
export function identity(value: UiOperationIdentity, profile: UiProfileIdentity): void {
  identifier(value.installationId, 200); identifier(value.profileId, 200); identifier(value.operationId, 128); count(value.recoveryEpoch);
  if (!sameProfile(value, profile)) throw new ShellRefusal('denied', 'Foreign shell profile');
}
export function requestFence(row: ShellProfileRow, id: UiOperationIdentity, reserved: boolean): void {
  if (id.recoveryEpoch !== row.context.revision.recoveryEpoch) throw new ShellRefusal('stale', 'Recovery epoch changed');
  const uuid = '[\\da-f]{8}-[\\da-f]{4}-[\\da-f]{4}-[\\da-f]{4}-[\\da-f]{12}';
  const grammar = new RegExp(reserved ? `^recovery:(\\d+):${uuid}$` : `^(\\d+):${uuid}$`, 'i');
  const match = grammar.exec(id.operationId);
  if (!match) throw new TypeError('Invalid shell operation identity');
  // Reserved exact replay precedes its generation fence; ordinary IDs never do.
  if (!reserved && match[1] !== String(row.requestEpoch)) throw new ShellRefusal('stale', 'Request epoch expired; inspect ui context');
}
/** Never trust the candidate's claim of verification. Recompute every identity
 * from snapshotted release, resource and canonical experience bytes. */
export function verifyCandidate(candidate: ShellVerifiedCandidate, releasePublicKey: string, now: number): ShellVerifiedCandidate {
  const release = verifyShellRelease(candidate.release, releasePublicKey);
  const assets = verifyShellAssets(release.artifact, candidate.resources);
  if (release.artifactHash !== candidate.shellArtifactHash) throw new TypeError('Candidate executable identity mismatch');
  const experience = candidate.experience === null ? null : parseExperienceBundle(candidate.experience);
  if ((experience?.digest ?? null) !== candidate.experienceHash) throw new TypeError('Candidate experience identity mismatch');
  const resources = release.artifact.assets.map(asset => ({ path: asset.path, mime: asset.mime, bytes: assets.get(asset.path)!, kind: 'file' as const, redirected: false as const }));
  const contents: ShellContentRow[] = resources.map(resource => ({ hash: sha256(resource.bytes), kind: 'executable' as const, bytes: resource.bytes,
    dependencies: [] as readonly string[], createdAt: now }));
  contents.push({ hash: release.artifactHash, release, kind: 'executable', bytes: new TextEncoder().encode(canonicalJson(release.artifact)), dependencies: release.artifact.assets.map(asset => asset.sha256), createdAt: now });
  if (experience) contents.push({ hash: experience.digest, kind: 'experience', bytes: new TextEncoder().encode(canonicalJson(experience)), dependencies: [], createdAt: now });
  return { release, resources, shellArtifactHash: release.artifactHash, experienceHash: experience?.digest ?? null, experience, contents };
}
