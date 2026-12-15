import { canonicalJson, parseExperience, uiRevisionDisposition } from '@openpane/core';
import type { ExperienceBundle } from '@openpane/core';
import { count, record } from '@openpane/core/decode';
import type { ShellContext, ShellFeedEvent, UiRevisionV1, VerifiedExperience } from './contracts.js';
import { sha256 } from './crypto.js';
import { verifyShellAssets, verifyShellRelease, verifyUiRevision } from './format.js';
import type { ShellResource } from './format.js';

/** Public keys and the bounded experience parser come from the trusted bootstrap,
 * never the candidate bundle. The parser must validate CSS and image resources
 * using the existing experience rules before any resource can be used. */
export interface TrustedLoaderPolicy {
  readonly releasePublicKey: string;
  readonly selectionPublicKey: string;
  readonly installationId: string;
  readonly profileId: string;
  readonly parseExperienceBundle: (value: unknown) => ExperienceBundle;
}
const verifiedExperiences = new WeakSet<object>();
export function isVerifiedExperience(value: unknown): value is VerifiedExperience {
  return typeof value === 'object' && value !== null && verifiedExperiences.has(value);
}
function freeze<T>(value: T): T {
  if (value !== null && typeof value === 'object') {
    Object.values(value).forEach(freeze);
    Object.freeze(value);
  }
  return value;
}
/** This is the only construction path. Keep the instance in the trusted loader;
 * executable candidates receive results, not policy or unverified resources. */
export function createTrustedLoader(policy: TrustedLoaderPolicy) {
  // Snapshot configuration so a caller cannot change trust roots mid-verification.
  const config = { ...policy };
  if (config.releasePublicKey === config.selectionPublicKey) throw new Error('Shell release and selection keys must differ');
  const revision = (value: unknown): UiRevisionV1 => {
    const next = verifyUiRevision(value, config.selectionPublicKey);
    if (next.installationId !== config.installationId || next.profileId !== config.profileId) throw new Error('Foreign shell profile');
    return next;
  };
  return Object.freeze({
    context(value: unknown): ShellContext {
      const input = record(value, ['revision', 'cursor']), cursor = record(input.cursor, ['position', 'deliveryGeneration']);
      return freeze({ revision: revision(input.revision), cursor: { position: count(cursor.position), deliveryGeneration: count(cursor.deliveryGeneration) } });
    },
    feed(value: unknown, current: ShellContext): ShellFeedEvent {
      const input = record(value, ['kind', 'context']);
      if (input.kind !== 'snapshot' && input.kind !== 'reset' && input.kind !== 'change') throw new Error('Unsupported shell event');
      const position = count(current.cursor.position), generation = count(current.cursor.deliveryGeneration);
      const context = this.context(input.context), disposition = uiRevisionDisposition(current.revision, context.revision);
      if (disposition === 'stale' || disposition === 'reset' && input.kind === 'change') throw new Error('Stale revision or missing authoritative reset');
      if (disposition !== 'reset' && (context.cursor.position < position || context.cursor.deliveryGeneration < generation ||
        (disposition === 'advance' || context.cursor.deliveryGeneration > generation) && context.cursor.position <= position)) throw new Error('Stale shell cursor');
      if (disposition === 'same' && canonicalJson(context.revision) !== canonicalJson(current.revision)) throw new Error('Conflicting shell selection');
      return freeze({ kind: input.kind, context });
    },
    executable(revisionValue: unknown, releaseValue: unknown, resources: readonly ShellResource[]) {
      const selected = revision(revisionValue), release = verifyShellRelease(releaseValue, config.releasePublicKey);
      if (release.artifactHash !== selected.shellArtifactHash) throw new Error('Selected executable mismatch');
      const assets = verifyShellAssets(release.artifact, resources);
      return { revision: freeze(selected), release: freeze(release), assets };
    },
    experience(revisionValue: unknown, value: unknown): VerifiedExperience {
      const selected = revision(revisionValue);
      if (selected.experienceHash === null) throw new Error('Builtin selection has no experience bundle');
      // Clone before invoking a trusted parser; never retain caller-owned objects.
      const bundle = config.parseExperienceBundle(JSON.parse(canonicalJson(value)));
      const manifest = parseExperience(bundle.manifest);
      const content = { manifest, stylesheet: bundle.stylesheet, assets: bundle.assets };
      if (bundle.digest !== selected.experienceHash || sha256(canonicalJson(content)) !== bundle.digest) throw new Error('Selected experience mismatch');
      const result = freeze({ bundle: JSON.parse(canonicalJson({ ...content, digest: bundle.digest })) as ExperienceBundle, revision: selected });
      verifiedExperiences.add(result);
      return result as VerifiedExperience;
    },
  });
}
