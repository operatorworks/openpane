import { Fragment } from 'react';
import type { ConversationActions, ConversationContinuation } from './application-controller.js';
import { AssistantReply } from './AssistantReply.js';
import { useExperience } from './experience-state.js';
import { BEFORE_CONTINUE, NEW_CHAT_NOTE, boundaryNote, continuationNotice, earlierLabel, type ContinuationChoice } from './continuation-copy.js';

/** The choices under a closed conversation's notice. Nothing starts until one of them is clicked. */
export function ContinuationChoices({ continuation, actions, enabled }: {
  readonly continuation: ConversationContinuation; readonly actions: ConversationActions; readonly enabled: boolean;
}) {
  const notice = continuationNotice(continuation);
  if (!notice) return null;
  const ready = enabled && continuation.action === null;
  const openUnavailable = actions.capabilities.open.kind !== 'available' ? actions.capabilities.open.reason : null;
  const hasOpeningChoice = notice.choices.some(choice => choice !== 'Check again');
  const run: Record<ContinuationChoice, () => Promise<void>> = { Continue: actions.continueConversation, 'Try again': actions.continueConversation,
    'Check again': actions.checkContinuation, 'Start a new chat': actions.startNewChat };
  // The persistent region above the view announces the state line, so this part of the notice stays quiet.
  return <div className="continuation-choices" data-openpane-part="continuation-choices" aria-live="off">
    {notice.status && <p>{notice.status}</p>}
    {notice.disclosure && <p className="continuation-disclosure">{BEFORE_CONTINUE}</p>}
    {openUnavailable !== null && hasOpeningChoice && <p role="status">{openUnavailable}</p>}
    {notice.choices.length > 0 && <div className="action-row" data-openpane-part="action-row">{notice.choices.map(choice =>
      <button data-openpane-part="button" key={choice} type="button" disabled={!ready || (choice !== 'Check again' && openUnavailable !== null)} onClick={() => void run[choice]()}>{choice}</button>)}</div>}
    {notice.choices.includes('Start a new chat') && <p>{NEW_CHAT_NOTE}</p>}
    {continuation.error && continuation.error !== notice.status && <p role="alert">{continuation.error}</p>}
  </div>;
}

/** Earlier segments loaded on request, then the boundary above the open segment's own messages. */
export function ContinuationHistory({ continuation, actions, enabled, assistant }: {
  readonly continuation: ConversationContinuation; readonly actions: ConversationActions; readonly enabled: boolean; readonly assistant: string;
}) {
  const experience = useExperience();
  if (!continuation.boundary) return null;
  const earlier = earlierLabel(continuation);
  const earlierUnavailable = actions.capabilities.open.kind !== 'available'
    ? actions.capabilities.open.reason
    : actions.capabilities.observe.kind !== 'available'
      ? actions.capabilities.observe.reason
      : null;
  return <div className="continuation-history" data-openpane-part="continuation-history">
    {earlier && <button data-openpane-part="button" type="button" disabled={!enabled || continuation.action !== null || earlierUnavailable !== null}
      onClick={() => void actions.loadEarlierSegment()}>{earlier}</button>}
    {earlier && earlierUnavailable !== null && <p role="status">{earlierUnavailable}</p>}
    {continuation.earlierError && <p role="alert">{continuation.earlierError}</p>}
    {continuation.earlier.map(segment => <Fragment key={segment.scope.conversationId}>
      {segment.boundary && <p className="continuation-boundary" role="note">{boundaryNote(segment.boundary)}</p>}
      <section className="transcript earlier-segment" data-openpane-part="transcript" aria-label="Earlier messages">
        {segment.messages.map(message => <article data-openpane-part="transcript-row" data-openpane-state={message.role === 'user' ? 'local' : 'remote'} className={`message message-${message.role}`} key={message.messageId}>
          <strong data-openpane-part="message-author" data-openpane-state={message.role === 'user' ? 'local' : 'remote'}>{message.role === 'user' ? 'You' : assistant}{experience?.manifest.presentation.transcript === 'lines' ? ': ' : ''}</strong>
          <div data-openpane-part="message-body" data-openpane-state={message.role === 'user' ? 'local' : 'remote'}>{message.role === 'assistant' ? <AssistantReply text={message.text} /> : message.text && <p data-openpane-part="message-text" data-openpane-state={message.role === 'user' ? 'local' : 'remote'}>{message.text}</p>}</div>
          {!message.complete && <span className="progress-label">Did not finish</span>}
        </article>)}
      </section>
    </Fragment>)}
    <p className="continuation-boundary" role="note">{boundaryNote(continuation.boundary)}</p>
  </div>;
}
