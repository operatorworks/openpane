import { canonicalJson, parseUiActionIdentity, parseReceipt, sameScope } from '@openpane/core';
import { identifier } from '@openpane/core/decode';
import type { ClientCommand, Receipt } from '@openpane/core';
import { A2uiError, a2uiBindingValue, a2uiCommandId, decodeA2uiSnapshot, encodeA2uiAction } from '@openpane/core/a2ui';
import type { ShellActionRequest, ShellConversationPort, ShellOperationResult, ShellServerOptions } from '../contracts.js';
import type { ShellProfileRow, ShellSnapshot, ShellTransaction } from '../storage.js';
import type { DisplayActionRow } from './storage.js';
import { livePresence } from '../delivery.js';
import { ShellInvalidInput, ShellRefusal } from '../errors.js';
import { bytes, digest } from '../requests.js';
import { capacity, replay } from '../selection.js';

export type ActionWrite = <T>(run: (tx: ShellTransaction, row: ShellProfileRow) => Promise<T>) => Promise<T>;
export type ActionRead = <T>(run: (tx: ShellSnapshot, row: ShellProfileRow) => Promise<T>) => Promise<T>;
async function checkPresence(tx: ShellSnapshot, request: ShellActionRequest, now: number) {
  const { identity } = request, presence = await tx.presence.get(request.documentId);
  if (!livePresence(presence, now) || !presence.visible || presence.incarnation !== request.incarnation || !presence.display || presence.display.subscriptionId !== request.subscriptionId || !sameScope(presence.display.scope, identity.scope) || presence.context.role === 'chat' && !sameScope(presence.context.scope, identity.scope)) throw new ShellRefusal('denied', 'Window is not subscribed to the action scope');
}
async function check(tx: ShellSnapshot, row: ShellProfileRow, request: ShellActionRequest, now: number) {
  if (request.identity.recoveryEpoch !== row.context.revision.recoveryEpoch) throw new ShellRefusal('stale', 'Recovery epoch changed');
  await checkPresence(tx, request, now);
  const { identity } = request;
  const publication = await tx.display.latest(identity.scope, identity.surfaceId);
  if (!publication || publication.publication.revision !== identity.surfaceRevision) throw new ShellRefusal('conflict', 'Surface revision changed');
  return publication.publication;
}
export async function action(options: ShellServerOptions, request: ShellActionRequest, conversation: ShellConversationPort, write: ActionWrite, read: ActionRead): Promise<ShellOperationResult> {
  parseUiActionIdentity(request.identity);
  const actor = await options.authorization.actionActor(options.profile, request.documentId, request.incarnation);
  identifier(actor, 200); identifier(request.componentId, 200);
  const { identity } = request, scope = identity.scope;
  await options.authorization.authorize(identity, 'action', scope);
  const requestDigest = digest({ kind: 'action', identity, componentId: request.componentId, value: request.value ?? null, actor });
  const semanticDigest = digest({ scope, surfaceId: identity.surfaceId, surfaceRevision: identity.surfaceRevision, componentId: request.componentId, value: request.value ?? null, actor });
  const reserved = await write(async (tx, row) => {
    if (identity.recoveryEpoch !== row.context.revision.recoveryEpoch) throw new ShellRefusal('stale', 'Recovery epoch changed');
    await checkPresence(tx, request, options.clock.now());
    const retainedIdentity = await options.actionJournal.action(options.profile, identity.actionId);
    if (retainedIdentity && (retainedIdentity.action.digest !== requestDigest || retainedIdentity.action.actor !== actor)) throw new ShellRefusal('conflict', 'Action identity has different input');
    if (retainedIdentity) {
      const operation = await tx.operations.get(identity.recoveryEpoch, identity.operationId);
      if (operation && (operation.kind !== 'action' || operation.requestDigest !== requestDigest || canonicalJson(operation.identity) !== canonicalJson(identity))) throw new ShellRefusal('conflict', 'Retained action operation changed');
      const result: ShellOperationResult = operation?.result ?? { receipt: { identity, sequence: row.context.revision.sequence, outcome: { kind: 'pending' } }, requestDigest, context: row.context, delivery: null, action: { kind: 'in-flight', requestId: identity.actionId }, removed: [] };
      return { result, action: retainedIdentity.action, replay: true };
    }
    const prior = await replay(options, tx, row, identity, requestDigest);
    if (prior) return { result: prior, action: await tx.display.action(scope, identity.actionId), replay: true };
    const publication = await check(tx, row, request, options.clock.now());
    const retainedControl = await options.actionJournal.control(options.profile, { scope, surfaceId: identity.surfaceId, publicationId: publication.publicationId, componentId: request.componentId, surfaceRevision: identity.surfaceRevision });
    if (retainedControl) {
      if (retainedControl.semanticDigest !== semanticDigest || retainedControl.action.actor !== actor) throw new ShellRefusal('conflict', 'Published control has different admitted input');
      return { result: { receipt: { identity, sequence: row.context.revision.sequence, outcome: { kind: 'pending' as const } }, requestDigest, context: row.context, delivery: null, action: { kind: 'in-flight' as const, requestId: retainedControl.action.actionId }, removed: [] }, action: retainedControl.action, replay: true };
    }
    const existing = await tx.display.action(scope, identity.actionId) ?? await tx.display.controlAction(scope, identity.surfaceId, request.componentId, identity.surfaceRevision);
    if (existing) {
      if (existing.recoveryEpoch !== identity.recoveryEpoch) throw new ShellRefusal('stale', 'Action belongs to retired authority');
      if (existing.actor !== actor || existing.actionId === identity.actionId && existing.digest !== requestDigest) throw new ShellRefusal('conflict', 'Action identity has different input');
      const action = existing.result ? { kind: 'prior' as const, requestId: existing.actionId, result: { kind: 'receipt' as const, receipt: existing.result } } : { kind: 'in-flight' as const, requestId: existing.actionId };
      return { result: { receipt: { identity, sequence: row.context.revision.sequence, outcome: { kind: 'committed' as const } }, requestDigest, context: row.context, delivery: null, action, removed: [] }, action: existing, replay: true };
    }
    const surface = decodeA2uiSnapshot(publication.event.content.a2ui_operations), source = surface.kind === 'live' ? surface.components.find(component => component.id === request.componentId) : undefined;
    if (surface.kind !== 'live' || source?.component !== 'Button' || (typeof source.disabled === 'object' ? a2uiBindingValue(surface.dataModel, source.disabled) : source.disabled) === true) throw new ShellRefusal('denied', 'Action control unavailable');
    if (await tx.display.actionCount(scope, options.clock.now() - 10_000) >= 10) throw new ShellRefusal('busy', 'Action rate exceeded');
    let encoded: string;
    try { encoded = encodeA2uiAction(surface.surfaceId, source, request.value, new Date(options.clock.now()).toISOString()); }
    catch (error) {
      if (error instanceof A2uiError) { if (error.reason === 'limit') throw new ShellRefusal('limit', error.message); throw new ShellInvalidInput(error.message); }
      throw error;
    }
    const command: ClientCommand = { version: 1, scope, clientCommandId: a2uiCommandId(identity.actionId), body: { kind: 'send', text: 'OpenPane A2UI interaction:\n' + encoded } };
    const action: DisplayActionRow = { operationIdentity: identity, recoveryEpoch: identity.recoveryEpoch, scope, actionId: identity.actionId, surfaceId: identity.surfaceId, componentId: request.componentId,
      revision: identity.surfaceRevision, actor, digest: requestDigest, command, result: null, bytes: bytes(command) + 2 * bytes(scope) + 4096, createdAt: options.clock.now() };
    const result: ShellOperationResult = { receipt: { identity, sequence: row.context.revision.sequence, outcome: { kind: 'pending' } }, requestDigest, context: row.context,
      delivery: null, action: { kind: 'in-flight', requestId: identity.actionId }, removed: [] };
    await capacity(tx, options, action.bytes + bytes(result));
    const retained = await options.actionJournal.reserve(options.profile, {
      control: { scope, surfaceId: identity.surfaceId, publicationId: publication.publicationId, componentId: request.componentId, surfaceRevision: identity.surfaceRevision },
      action, semanticDigest, admission: 'uncertain',
    });
    if (!retained.inserted) {
      if (retained.row.semanticDigest !== semanticDigest || retained.row.action.actor !== actor || retained.row.action.actionId === identity.actionId && retained.row.action.digest !== requestDigest) throw new ShellRefusal('conflict', 'Published control has different admitted input');
      return { result, action: retained.row.action, replay: true };
    }
    await tx.display.insertAction(action);
    await tx.operations.insert({ identity, kind: 'action', requestEpoch: row.requestEpoch, requestDigest, result, reservedBytes: bytes(result) + 4096 });
    return { result, action, replay: false };
  });
  if (!reserved.action) return reserved.result;
  // Only an explicit rejection can authorize a retry, only for the original
  // identity/body. Consuming that permission is durable before submit starts.
  const retry = reserved.replay && reserved.action.actionId === identity.actionId && reserved.action.digest === requestDigest
    && await write(async (_tx, row) => {
      if (identity.recoveryEpoch !== row.context.revision.recoveryEpoch) throw new ShellRefusal('stale', 'Recovery epoch changed');
      const retained = await options.actionJournal.action(options.profile, identity.actionId);
      if (retained?.admission !== 'not-admitted') return false;
      await check(_tx, row, request, options.clock.now());
      const current = await _tx.display.action(scope, identity.actionId);
      if (!current || current.recoveryEpoch !== identity.recoveryEpoch || canonicalJson(current.command) !== canonicalJson(reserved.action!.command)) throw new ShellRefusal('conflict', 'Action reservation changed');
      return options.actionJournal.claimRetry(options.profile, identity.actionId);
    });
  if (reserved.replay && !retry) {
    const observed = await conversation.receipt(reserved.action.command.clientCommandId);
    const receipt = observed ? parseReceipt(observed) : null;
    if (receipt && (!sameScope(receipt.scope, scope) || receipt.clientCommandId !== reserved.action.command.clientCommandId)) throw new TypeError('Action receipt identity changed');
    return write(async (tx, row) => {
      if (identity.recoveryEpoch !== row.context.revision.recoveryEpoch) throw new ShellRefusal('stale', 'Recovery epoch changed');
      const action = reserved.action!;
      const retained = await options.actionJournal.action(options.profile, action.actionId);
      const checked = receipt ? { ...receipt, state: 'reason' in receipt.state ? { ...receipt.state, reason: receipt.state.reason.slice(0, 256) } : receipt.state } : null;
      const result: ShellOperationResult = { ...reserved.result, receipt: { ...reserved.result.receipt, outcome: { kind: !checked || ['pending', 'uncertain'].includes(checked.state.kind) ? 'pending' : 'committed' } }, action: checked ? action.actionId === identity.actionId ? { kind: 'receipt', receipt: checked } : { kind: 'prior', requestId: action.actionId, result: { kind: 'receipt', receipt: checked } } : retained?.admission === 'not-admitted' ? { kind: 'not-admitted', requestId: action.actionId, retryIdentity: parseUiActionIdentity(action.operationIdentity) } : { kind: 'in-flight', requestId: action.actionId } };
      if (checked && action.recoveryEpoch === row.context.revision.recoveryEpoch && await tx.display.action(scope, action.actionId)) {
        await tx.display.bindAction(scope, action.actionId, checked);
        const operation = await tx.operations.get(action.recoveryEpoch, action.operationIdentity.operationId);
        if (operation) await tx.operations.updateDelivery(action.recoveryEpoch, action.operationIdentity.operationId, { ...operation.result,
          action: { kind: 'receipt', receipt: checked }, receipt: { ...operation.result.receipt, outcome: { kind: ['pending', 'uncertain'].includes(checked.state.kind) ? 'pending' : 'committed' } } });
      }
      return result;
    });
  }
  if (reserved.action.result && !['pending', 'uncertain'].includes(reserved.action.result.state.kind)) return reserved.result;
  const bind = (receipt: Receipt) => write(async (tx, row) => {
    const checked = parseReceipt(receipt), command = reserved.action!.command;
    if (!sameScope(checked.scope, scope) || checked.clientCommandId !== command.clientCommandId) throw new TypeError('Action receipt identity changed');
    const bounded = { ...checked, state: 'reason' in checked.state ? { ...checked.state, reason: checked.state.reason.slice(0, 256) } : checked.state };
    const operation = await tx.operations.get(identity.recoveryEpoch, identity.operationId);
    if (row.context.revision.recoveryEpoch !== identity.recoveryEpoch) throw new ShellRefusal('stale', 'Action authority changed');
    await tx.display.bindAction(scope, identity.actionId, bounded);
    const result: ShellOperationResult = { ...(operation?.result ?? reserved.result), action: { kind: 'receipt', receipt: bounded }, receipt: { ...(operation?.result ?? reserved.result).receipt,
      outcome: { kind: ['pending', 'uncertain'].includes(bounded.state.kind) ? 'pending' : 'committed' } } };
    if (operation) await tx.operations.updateDelivery(identity.recoveryEpoch, identity.operationId, result); return result;
  });
  const observed = await conversation.receipt(reserved.action.command.clientCommandId);
  if (observed) return bind(observed);
  if (reserved.action.result) return reserved.result;
  // This callback includes synchronous conversation reservation under the same
  // authority exclusion as the asynchronous surface/window recheck.
  let invoked = false;
  const reject = () => write(async (tx) => {
    await options.actionJournal.notAdmitted(options.profile, identity.actionId);
    const operation = await tx.operations.get(identity.recoveryEpoch, identity.operationId);
    if (operation) await tx.operations.updateDelivery(identity.recoveryEpoch, identity.operationId, { ...operation.result, action: { kind: 'not-admitted', requestId: identity.actionId, retryIdentity: identity } });
  });
  const result = await conversation.submit(reserved.action.command, { withAdmission: async admit => {
    try { return await read(async (tx, row) => {
    await options.authorization.authorize(identity, 'action', scope);
    await check(tx, row, request, options.clock.now());
    const retained = await options.actionJournal.action(options.profile, identity.actionId);
    if (!retained || canonicalJson(retained.action.command) !== canonicalJson(reserved.action!.command)) throw new ShellRefusal('conflict', 'Retained action admission changed');
    const current = await tx.display.action(scope, identity.actionId);
    if (!current || current.recoveryEpoch !== identity.recoveryEpoch || canonicalJson(current.command) !== canonicalJson(reserved.action!.command)) throw new ShellRefusal('conflict', 'Action reservation changed');
    invoked = true;
    const result = admit();
    // A synchronous explicit reservation refusal proves this attempt did not
    // admit. A later recheck can safely restore retry permission.
    if (result && typeof result === 'object' && 'kind' in result && result.kind === 'rejected') invoked = false;
    return result;
    }); } catch (error) {
      // A failed recheck proves non-admission only before the callback starts.
      if (!invoked) await reject();
      throw error;
    }
  } });
  if (result.kind === 'receipt') return bind(result.receipt);
  await reject();
  return { ...reserved.result, action: { kind: 'not-admitted', requestId: identity.actionId, retryIdentity: identity } };
}
