import type { DatabaseSync } from 'node:sqlite';
import { canonicalJson, parseCommand, sameScope } from '@openpane/core';
import type { ClientCommand, ConversationPort, Receipt, SubmitResult } from '@openpane/core';
import { a2uiBindingValue, a2uiCommandId, A2uiError, decodeA2uiSnapshot, encodeA2uiAction } from '@openpane/core/a2ui';
import { count } from '@openpane/core/decode';
import { parseServiceResponse } from '@openpane/contracts/service';
import { ServiceError } from '@openpane/core';
import type { A2uiActionResult, ServiceRequest } from '@openpane/contracts/service';
import { displayDigest, displayScope, displayText } from './ui-display-db.js';
import type { UiDisplayStore } from './ui-display-store.js';

type Action = Extract<ServiceRequest, { op: 'a2ui-action' }>;
type Port = Pick<ConversationPort<unknown, unknown>, 'receipt' | 'submit'>;
type ReceiptResult = Extract<SubmitResult, { kind: 'receipt' }>;
export const DISPLAY_ACTION_LIMITS = Object.freeze({ actions: 10, actionWindowMs: 10_000 });
interface Reservation {
  readonly id: string;
  readonly command: ClientCommand;
}

export class DisplayActions {
  private readonly inFlight = new Set<string>();
  constructor(private readonly db: DatabaseSync, private readonly display: UiDisplayStore,
    private readonly transaction: <T>(run: () => T) => T,
    private readonly capacity: (bytes: number, entries: number) => void) {
    db.exec(`CREATE TABLE IF NOT EXISTS a2ui_display_actions (
      scope TEXT NOT NULL, id TEXT NOT NULL, surface_id TEXT NOT NULL, component_id TEXT NOT NULL,
      revision INTEGER NOT NULL, actor TEXT NOT NULL, digest TEXT NOT NULL, command TEXT NOT NULL,
      result TEXT, bytes INTEGER NOT NULL, created INTEGER NOT NULL, PRIMARY KEY(scope,id),
      UNIQUE(scope,surface_id,component_id,revision));
      CREATE INDEX IF NOT EXISTS a2ui_action_rate ON a2ui_display_actions(scope,created);`);
  }

  async act(input: Action, actor: string, authorized: () => void, port: (actor: string, beforeAdmission: () => void) => Port): Promise<A2uiActionResult> {
    const beforeAdmission = () => {
      authorized();
      this.currentPublication(input);
    };
    authorized();
    const { requestId, scope, windowId: _window, subscriptionId: _subscription, ...candidate } = input;
    const scoped = displayScope(scope), digest = displayDigest([scope, requestId, candidate]);
    const row = this.db.prepare(`SELECT * FROM a2ui_display_actions WHERE scope=?
      AND (id=? OR (surface_id=? AND component_id=? AND revision=?)) ORDER BY CASE WHEN id=? THEN 0 ELSE 1 END LIMIT 1`)
      .get(scoped, requestId, input.surfaceId, input.componentId, input.revision, requestId);
    if (row) {
      const id = displayText(row.id), sameRequest = id === requestId;
      if (sameRequest && (row.actor !== actor || row.digest !== digest)) throw new ServiceError('invalid', 'Display request ID has different input');
      if (row.actor !== actor) throw new ServiceError('forbidden', 'Display interaction belongs to another actor');
      const command = parseCommand(JSON.parse(displayText(row.command)));
      if (command.clientCommandId !== a2uiCommandId(id) || !sameScope(command.scope, scope)) throw new Error('Invalid stored action command identity');
      const parsed = row.result === null ? null : parseServiceResponse({ op: 'submit' }, { ok: true, value: JSON.parse(displayText(row.result)) });
      const result = parsed?.ok ? parsed.value : null;
      if (result?.kind === 'rejected') throw new Error('Stored display action result must be a receipt');
      const reservation = { id, command };
      const outcome = (result: SubmitResult): A2uiActionResult => sameRequest ? result : { kind: 'prior', requestId: id, result };
      if (result && !['pending', 'uncertain'].includes(result.receipt.state.kind)) return outcome(result);
      const key = canonicalJson([scoped, id]);
      if (this.inFlight.has(key)) return { kind: 'in-flight', requestId: id };
      this.inFlight.add(key);
      try {
        const conversation = port(actor, beforeAdmission);
        const receipt = await conversation.receipt(command.clientCommandId);
        authorized();
        if (receipt) return outcome(this.bind(scoped, id, receipt));
        if (result) return outcome(result);
        if (!sameRequest) {
          return row.digest === displayDigest([scope, id, candidate])
            ? { kind: 'not-admitted', requestId: id }
            : { kind: 'prior', requestId: id, result: { kind: 'rejected', reason: 'An earlier interaction reserved this control with different input' } };
        }
        this.currentPublication(input);
        return await this.dispatch(scoped, reservation, conversation);
      } finally { this.inFlight.delete(key); }
    }

    const reservation = this.transaction(() => {
      const command = this.currentCommand(input);
      const now = Date.now();
      const rate = this.db.prepare('SELECT count(*) AS amount FROM a2ui_display_actions WHERE scope=? AND created>?').get(scoped, now - DISPLAY_ACTION_LIMITS.actionWindowMs)!;
      if (count(rate.amount) >= DISPLAY_ACTION_LIMITS.actions) throw new ServiceError('unavailable', 'Too many display interactions. Try again shortly');
      const encoded = canonicalJson(command), bytes = Buffer.byteLength(encoded) + 2 * Buffer.byteLength(scoped) + 4096;
      this.capacity(bytes, 1);
      this.db.prepare('INSERT INTO a2ui_display_actions VALUES (?,?,?,?,?,?,?,?,NULL,?,?)')
        .run(scoped, requestId, input.surfaceId, input.componentId, input.revision, actor, digest, encoded, bytes, now);
      return { id: requestId, command };
    });
    const key = canonicalJson([scoped, requestId]);
    this.inFlight.add(key);
    try { return await this.dispatch(scoped, reservation, port(actor, beforeAdmission)); }
    finally { this.inFlight.delete(key); }
  }

  private currentPublication(input: Action) {
    const publication = this.display.latest(input.scope, input.surfaceId);
    if (!publication || publication.revision !== input.revision) throw new ServiceError('invalid', 'Display revision changed');
    return publication;
  }

  private currentCommand(input: Action): ClientCommand {
    const surface = decodeA2uiSnapshot(this.currentPublication(input).event.content.a2ui_operations);
    const source = surface.kind === 'live' ? surface.components.find(component => component.id === input.componentId) : undefined;
    if (surface.kind !== 'live' || source?.component !== 'Button' ||
      (typeof source.disabled === 'object' ? a2uiBindingValue(surface.dataModel, source.disabled) : source.disabled) === true) {
      throw new ServiceError('invalid', 'Display action is unavailable');
    }
    let encoded: string;
    try { encoded = encodeA2uiAction(surface.surfaceId, source, input.value, new Date().toISOString()); }
    catch (error) {
      if (!(error instanceof A2uiError)) throw error;
      throw new ServiceError('invalid', error.reason === 'limit' ? 'Display action exceeds its byte limit' : 'Display action value does not match the control');
    }
    return { version: 1, scope: input.scope, clientCommandId: a2uiCommandId(input.requestId),
      body: { kind: 'send', text: 'OpenPane A2UI interaction:\n' + encoded } };
  }
  private async dispatch(scope: string, reservation: Reservation, port: Port): Promise<A2uiActionResult> {
    const result = await port.submit(reservation.command);
    if (result.kind === 'rejected') {
      return { kind: 'not-admitted', requestId: reservation.id };
    }
    return this.bind(scope, reservation.id, result.receipt);
  }
  private bind(scope: string, id: string, receipt: Receipt): ReceiptResult {
    if (receipt.clientCommandId !== a2uiCommandId(id) || displayScope(receipt.scope) !== scope) throw new Error('Display receipt identity mismatch');
    const state = 'reason' in receipt.state ? { ...receipt.state, reason: receipt.state.reason.slice(0, 256) } : receipt.state;
    const bounded: ReceiptResult = { kind: 'receipt', receipt: { ...receipt, state } };
    this.transaction(() => {
      this.db.prepare('UPDATE a2ui_display_actions SET result=? WHERE scope=? AND id=?').run(canonicalJson(bounded), scope, id);
    });
    return bounded;
  }
}
