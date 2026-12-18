import { SHELL_LIMITS } from '@openpane/shell';
import type { ShellPruneRequest, ShellServerOptions, ShellOperationResult } from './contracts.js';
import type { ShellProfileRow, ShellTransaction } from './storage.js';
import { ShellContentDamaged, ShellRefusal } from './errors.js';
import { bytes, digest } from './requests.js';
import { capacity, replay } from './selection.js';

/** Reserved deliveries may retain at most this many pins beyond ordinary capacity. */
export const deliveryPinReserve = 64;
export async function listPins(tx: ShellTransaction, options: ShellServerOptions) {
  const pins = await tx.pins.list(options.limits.pins + deliveryPinReserve + 1);
  if (pins.length > options.limits.pins + deliveryPinReserve) throw new ShellRefusal('limit', 'Pin capacity exceeded');
  return pins;
}

/** Complete protected closure shared by explicit and startup collection. Unknown
 * dependencies forbid deletion, including when the protected row is absent. */
export async function collectProtectedContent(tx: ShellTransaction, row: ShellProfileRow, builtinHash: string, options: ShellServerOptions): Promise<{ hashes: Set<string>; complete: boolean }> {
  const protectedHashes = new Set<string>([builtinHash]);
  const roots = [row.context.revision, row.healthy, row.previousHealthy];
  for (const root of roots) { protectedHashes.add(root.shellArtifactHash); if (root.experienceHash) protectedHashes.add(root.experienceHash); }
  const pins = await listPins(tx, options);
  for (const pin of pins) { protectedHashes.add(pin.hash); pin.dependencies.forEach(hash => protectedHashes.add(hash)); }
  const operations = await tx.operations.list(row.context.revision.recoveryEpoch, options.limits.operations + 3);
  if (operations.length > options.limits.operations + 2) throw new ShellRefusal('limit', 'Operation capacity exceeded');
  for (const operation of operations) if (operation.result.delivery?.participants.some(participant => participant.visual.kind === 'pending' || participant.placement.kind === 'pending')) {
    protectedHashes.add(operation.result.context.revision.shellArtifactHash);
    if (operation.result.context.revision.experienceHash) protectedHashes.add(operation.result.context.revision.experienceHash);
  }
  // Traverse all dependency roots before asking the adapter to enumerate candidates.
  const queue = [...protectedHashes];
  let damagedProtectedRoot = false;
  for (let index = 0; index < queue.length; index++) {
    if (queue.length > options.limits.contents + options.limits.pins + SHELL_LIMITS.assets + 1) throw new ShellRefusal('limit', 'Dependency graph exceeds limit');
    let content;
    try { content = await tx.content.get(queue[index]!); }
    catch (error) {
      if (!(error instanceof ShellContentDamaged)) throw error;
      // Unknown dependencies of a still-pinned damaged root cannot be deleted.
      damagedProtectedRoot = true; continue;
    }
    if (!content) { damagedProtectedRoot = true; continue; }
    for (const hash of content.dependencies) if (!protectedHashes.has(hash)) { protectedHashes.add(hash); queue.push(hash); }
  }
  return { hashes: protectedHashes, complete: !damagedProtectedRoot };
}

export async function prune(tx: ShellTransaction, row: ShellProfileRow, options: ShellServerOptions, request: ShellPruneRequest): Promise<ShellOperationResult> {
  const requestDigest = digest({ kind: 'prune', ...request });
  const prior = await replay(options, tx, row, request.identity, requestDigest);
  if (prior) return prior;
  const { hashes: protectedHashes, complete } = await collectProtectedContent(tx, row, options.builtin.shellArtifactHash, options);
  const candidates = await tx.content.listUnreferenced([], options.limits.contents + SHELL_LIMITS.assets + 2);
  if (candidates.length > options.limits.contents + SHELL_LIMITS.assets + 1) throw new ShellRefusal('limit', 'Content enumeration exceeds limit');
  const removed = !complete ? [] : [...candidates.filter(content => content.kind === 'executable'), ...candidates.filter(content => content.kind === 'experience').slice(request.keep)].filter(content => !protectedHashes.has(content.hash)).map(content => content.hash);
  const result: ShellOperationResult = { receipt: { identity: request.identity, sequence: row.context.revision.sequence, outcome: { kind: 'committed' } }, requestDigest, context: row.context, delivery: null, action: null, removed };
  const reservedBytes = bytes(result);
  await capacity(tx, options, reservedBytes);
  for (const hash of removed) await tx.content.remove(hash);
  await tx.operations.insert({ identity: request.identity, kind: 'prune', requestEpoch: row.requestEpoch, requestDigest, result, reservedBytes });
  return result;
}
