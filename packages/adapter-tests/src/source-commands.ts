import type { ClientCommand } from '@openpane/core';
import type { ConversationSource, ConversationTarget } from '@openpane/react/source';
import type { CancellationSignal } from '@openpane/shell';

export function commandContracts(source: ConversationSource, target: ConversationTarget, signal: CancellationSignal, approval: ClientCommand & { readonly body: { readonly kind: 'approve'; readonly pendingId: string; readonly choiceId: string } }) {
  void source.decide(target, approval, signal);
  // @ts-expect-error an approval cannot be sent as a message
  void source.send(target, approval, signal);
  // @ts-expect-error an approval cannot cancel a run
  void source.cancel(target, approval, signal);
}
