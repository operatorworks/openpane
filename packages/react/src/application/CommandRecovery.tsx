import { commandFeature } from '../conversation-source.js';
import type { ClientView } from '../store/index.js';
import type { SubmitResult } from '@openpane/core';
import type { ConversationActions } from './application-controller.js';
import { recoveryModel } from './recovery.js';

export function CommandRecovery({ view, actions, retry, enabled, canRetry = true }: {
  readonly view: Pick<ClientView<unknown>, 'outbox' | 'document' | 'submitting'>;
  readonly actions: ConversationActions;
  readonly enabled: boolean;
  readonly canRetry?: boolean;
  readonly retry: (id: string) => Promise<SubmitResult>;
}) {
  const canReadStatus = actions.capabilities.status.kind === 'available';
  const { retained: recoverable, uncertain, pending } = recoveryModel(view);
  return <>
    {(recoverable.length > 0 || uncertain.length > 0) && <section className="outbox" data-openpane-part="outbox" aria-label="Command recovery">
      {!canReadStatus && <p role="status">{actions.capabilities.status.reason}</p>}
      <h2>Command recovery</h2><p>Retry keeps the original command ID. Reconcile checks the host’s recorded result. An absent result or rejected retry cannot rule out an earlier submission; its saved command is kept. Stop waiting releases an unconfirmed message that is holding up new messages; it does not say whether that message ran.</p>
      {recoverable.map(entry => {
        const feature = commandFeature(entry.command.body.kind);
        const capability = feature === null ? null : actions.capabilities[feature];
        const available = capability === null || capability.kind === 'available';
        return <article key={entry.command.clientCommandId}>
        <p><strong>{entry.command.body.kind === 'send' ? entry.command.body.text : entry.command.body.kind}</strong></p>
        <code>{entry.command.clientCommandId}</code><p>{view.document.receipts[entry.command.clientCommandId]?.state.kind ?? 'Result unknown'}</p>
        {!available && <p role="status">{capability?.reason}</p>}
        <div className="action-row" data-openpane-part="action-row"><button data-openpane-part="button" disabled={!enabled || !canRetry || !available} onClick={() => void actions.submit(() => retry(entry.command.clientCommandId))}>Retry original command</button>
          <button data-openpane-part="button" disabled={!enabled || !canReadStatus} onClick={() => void actions.reconcile(entry.command.clientCommandId)}>Reconcile command</button>
          {entry.command.body.kind === 'send' &&
            <button data-openpane-part="button" disabled={!enabled} onClick={() => void actions.abandon(entry.command.clientCommandId)}>Stop waiting</button>}</div>
      </article>; })}
      {uncertain.map(receipt => <article key={receipt.clientCommandId}><code>{receipt.clientCommandId}</code><p>{receipt.state.kind}</p>
        <div className="action-row" data-openpane-part="action-row"><button data-openpane-part="button" disabled={!enabled || !canReadStatus} onClick={() => void actions.reconcile(receipt.clientCommandId)}>Reconcile command</button>
          <button data-openpane-part="button" disabled={!enabled} onClick={() => void actions.abandon(receipt.clientCommandId)}>Stop waiting</button></div>
      </article>)}
    </section>}
    {pending.length > 0 && <section className="outbox" data-openpane-part="outbox" aria-label="Pending commands">
      <h2>Pending commands</h2>{!canReadStatus && <p role="status">{actions.capabilities.status.reason}</p>}<p>These commands may still be running. Check their recorded result if progress has stopped. If a message stays unconfirmed and holds up new messages, Stop waiting releases it; it does not say whether that message ran.</p>
      {pending.map(receipt => <article key={receipt.clientCommandId}>
        <code>{receipt.clientCommandId}</code><p>{receipt.state.kind}</p>
        <div className="action-row" data-openpane-part="action-row"><button data-openpane-part="button" disabled={!enabled || !canReadStatus} onClick={() => void actions.reconcile(receipt.clientCommandId)}>Check pending command</button>
          <button data-openpane-part="button" disabled={!enabled} onClick={() => void actions.abandon(receipt.clientCommandId)}>Stop waiting</button></div>
      </article>)}
    </section>}
  </>;
}
