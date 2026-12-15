import { canonicalJson, copyJson, parseDisplayPublication, sameScope } from '@openpane/core';
import type { DisplayReceipt } from '@openpane/core';
import { A2uiError, a2uiLimits, a2uiMessageSurface, a2uiSnapshot, applyA2uiBatch, decodeA2uiSnapshot } from '@openpane/core/a2ui';
import type { ShellDisplayRequest, ShellServerOptions } from '../contracts.js';
import type { ShellProfileRow, ShellTransaction } from '../storage.js';
import { ShellInvalidInput, ShellRefusal } from '../errors.js';
import { bytes, digest, next, requestFence } from '../requests.js';
import { capacity } from '../selection.js';

export async function publish(tx: ShellTransaction, row: ShellProfileRow, options: ShellServerOptions, request: ShellDisplayRequest): Promise<DisplayReceipt> {
  if (request.identity.recoveryEpoch !== row.context.revision.recoveryEpoch) throw new ShellRefusal('stale', 'Recovery epoch changed');
  const id = request.identity.operationId, scope = request.scope;
  if (!sameScope(scope, { hostId: options.profile.installationId, conversationId: scope.conversationId })) throw new ShellRefusal('denied', 'Foreign conversation scope');
  const inputDigest = digest({ expectedRevision: request.expectedRevision, operations: request.operations });
  const replay = await tx.display.receipt(scope, id);
  if (replay) {
    if (replay.inputDigest !== inputDigest) throw new ShellRefusal('conflict', 'Publication identity has different input');
    return replay.receipt;
  }
  requestFence(row, request.identity, false);
  const surfaceId = a2uiMessageSurface(request.operations[0]!);
  const previous = await tx.display.latest(scope, surfaceId);
  if ((previous?.publication.revision ?? 0) !== request.expectedRevision) throw new ShellRefusal('conflict', 'Surface revision changed');
  const prior = previous ? decodeA2uiSnapshot(previous.publication.event.content.a2ui_operations) : undefined;
  if (prior?.kind === 'deleted') throw new ShellRefusal('conflict', 'Display surface ID has already been retired');
  let surface;
  try { surface = applyA2uiBatch(request.operations, prior); }
  catch (error) {
    if (!(error instanceof A2uiError)) throw error;
    if (error.reason === 'limit') throw new ShellRefusal('limit', error.message);
    throw new ShellInvalidInput(error.message);
  }
  if (!previous) {
    const usage = await tx.display.usage(scope);
    if (usage.live >= a2uiLimits.liveSurfaces || usage.total >= a2uiLimits.lifetimeSurfaces) throw new ShellRefusal('limit', 'Surface capacity reached');
  }
  const sequence = next(await tx.display.head()), position = previous?.publication.position ?? sequence;
  const event = { type: 'ACTIVITY_SNAPSHOT', activityType: 'a2ui-surface', replace: true,
    messageId: 'a2ui:' + digest([scope, surfaceId]), content: { a2ui_operations: copyJson([a2uiSnapshot(surface)]) } } as const;
  const publication = parseDisplayPublication({ scope, publicationId: id, surfaceId, revision: next(request.expectedRevision), position, sequence,
    publishedAtMs: options.clock.now(), digest: digest(event), event });
  const { event: _event, ...receipt } = publication;
  const reserve = 2 * bytes(scope) + 1024;
  const reserveChange = previous ? (surface.kind === 'live' ? 0 : -reserve) : reserve;
  const usage = await tx.display.metadataUsage();
  if (usage.historyBytes + usage.tombstoneBytes + bytes(publication) + reserveChange > options.limits.historyBytes) throw new ShellRefusal('limit', 'Display history full; compact explicitly');
  await capacity(tx, options, bytes(receipt) + reserveChange, surface.kind === 'live' ? 1 : 0);
  if (!await tx.display.insertPublication({ publication, inputDigest, live: surface.kind === 'live', bytes: bytes(publication) }, request.expectedRevision)) throw new ShellRefusal('conflict', 'Surface changed');
  return receipt;
}
export function sameBody(left: unknown, right: unknown): boolean { return canonicalJson(left) === canonicalJson(right); }
