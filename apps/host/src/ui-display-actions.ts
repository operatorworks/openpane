import type { DatabaseSync } from 'node:sqlite';
import { canonicalJson, parseCommand, sameScope } from '@openpane/contracts';
import type { ClientCommand, ConversationPort, Receipt, SubmitResult } from '@openpane/contracts';
import { a2uiBindingValue, a2uiLimits, decodeA2uiSnapshot } from '@openpane/contracts/a2ui';
import { count } from '@openpane/contracts/decode';
import { ServiceError, parseServiceResponse } from '@openpane/contracts/service';
import type { A2uiActionResult, ServiceRequest } from '@openpane/contracts/service';
import { displayDigest, displayScope, displayText } from './ui-display-db.js';
import type { UiDisplayStore } from './ui-display-store.js';

type Action = Extract<ServiceRequest, { op: 'a2ui-action' }>;
type Port = Pick<ConversationPort<unknown, unknown>, 'receipt' | 'submit'>;
interface Reservation {
  readonly id: string;
  readonly actor: string;
  readonly digest: string;
  readonly command: ClientCommand;
  readonly result: SubmitResult | null;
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

  async act(input: Action, actor: string, authorized: () => void, port: (actor: string) => Port): Promise<A2uiActionResult> {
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
      if (command.clientCommandId !== 'a2ui:' + id || !sameScope(command.scope, scope)) throw new Error('Invalid stored action command identity');
      const parsed = row.result === null ? null : parseServiceResponse({ op: 'submit' }, { ok: true, value: JSON.parse(displayText(row.result)) });
      const reservation = { id, actor, digest, command, result: parsed?.ok ? parsed.value : null };
      const outcome = (result: SubmitResult): A2uiActionResult => sameRequest ? result : { kind: 'prior', requestId: id, result };
      if (reservation.result) return outcome(reservation.result);
      const key = canonicalJson([scoped, id]);
      if (this.inFlight.has(key)) return { kind: 'in-flight', requestId: id };
      this.inFlight.add(key);
      try {
        const conversation = port(reservation.actor);
        const receipt = await conversation.receipt(command.clientCommandId);
        authorized();
        if (receipt) return outcome(this.bind(scoped, id, { kind: 'receipt', receipt }));
        if (!sameRequest) return { kind: 'not-admitted', requestId: id };
        this.currentCommand(input);
        return await this.dispatch(scoped, reservation, conversation);
      } finally { this.inFlight.delete(key); }
    }

    const reservation = this.transaction(() => {
      const command = this.currentCommand(input);
      const now = Date.now();
      const rate = this.db.prepare('SELECT count(*) AS amount FROM a2ui_display_actions WHERE scope=? AND created>?').get(scoped, now - 10_000)!;
      if (count(rate.amount) >= 10) throw new ServiceError('unavailable', 'Too many display interactions. Try again shortly');
      const encoded = canonicalJson(command), bytes = Buffer.byteLength(encoded) + Buffer.byteLength(scoped) + 2048;
      this.capacity(bytes, 1);
      this.db.prepare('INSERT INTO a2ui_display_actions VALUES (?,?,?,?,?,?,?,?,NULL,?,?)')
        .run(scoped, requestId, input.surfaceId, input.componentId, input.revision, actor, digest, encoded, bytes, now);
      return { id: requestId, actor, digest, command, result: null };
    });
    const key = canonicalJson([scoped, requestId]);
    this.inFlight.add(key);
    try { return await this.dispatch(scoped, reservation, port(actor)); }
    finally { this.inFlight.delete(key); }
  }

  private currentCommand(input: Action): ClientCommand {
    const publication = this.display.latest(input.scope, input.surfaceId);
    if (!publication || publication.revision !== input.revision) throw new ServiceError('invalid', 'Display revision changed');
    const surface = decodeA2uiSnapshot(publication.event.content.a2ui_operations);
    const source = surface.kind === 'live' ? surface.components.find(component => component.id === input.componentId) : undefined;
    if (surface.kind !== 'live' || source?.component !== 'Button' ||
      (typeof source.disabled === 'object' ? a2uiBindingValue(surface.dataModel, source.disabled) : source.disabled) === true) {
      throw new ServiceError('invalid', 'Display action is unavailable');
    }
    const { name, context } = source.action.event;
    if ((name === 'submit') !== (input.value !== undefined)) throw new ServiceError('invalid', 'Display action value does not match the control');
    const action = {
      version: '1.0',
      action: { name, surfaceId: surface.surfaceId, sourceComponentId: source.id,
        timestamp: new Date().toISOString(), context: name === 'submit' ? { value: input.value! } : context },
    };
    const encoded = canonicalJson(action);
    if (Buffer.byteLength(encoded) > a2uiLimits.actionBytes) throw new ServiceError('invalid', 'Display action exceeds its byte limit');
    return { version: 1, scope: input.scope, clientCommandId: 'a2ui:' + input.requestId,
      body: { kind: 'send', text: 'OpenPane A2UI interaction:\n' + encoded } };
  }
  private async dispatch(scope: string, reservation: Reservation, port: Port): Promise<SubmitResult> {
    const result = await port.submit(reservation.command);
    return this.bind(scope, reservation.id, result);
  }
  private bind(scope: string, id: string, result: SubmitResult): SubmitResult {
    const receipt: Receipt | null = result.kind === 'receipt' ? result.receipt : null;
    if (receipt && (receipt.clientCommandId !== 'a2ui:' + id || displayScope(receipt.scope) !== scope)) throw new Error('Display receipt identity mismatch');
    const value = canonicalJson(result);
    this.transaction(() => {
      const extra = Math.max(0, Buffer.byteLength(value) - 1024);
      if (extra) this.capacity(extra, 0);
      this.db.prepare('UPDATE a2ui_display_actions SET result=?,bytes=bytes+? WHERE scope=? AND id=?').run(value, extra, scope, id);
    });
    return result;
  }
}
