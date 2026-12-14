import type { Transcript } from '@openpane/core/conversation';
import type { AgentPresentation } from './agent-presentation.js';
export function conversationResponding(transcript: Transcript, presentation: Pick<AgentPresentation, 'live'>): boolean {
  const run = transcript.currentRun;
  return presentation.live && (Boolean(run && run.kind !== 'ended') ||
    (!run && transcript.messages.some(message => message.role === 'assistant' && !message.complete)));
}
