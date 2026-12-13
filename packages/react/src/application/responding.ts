import type { Transcript } from '@openpane/core/conversation';
import { genericAgentPresentation, type AgentPresentationPort } from './agent-presentation.js';
export function conversationResponding(agent: string, transcript: Transcript, presentation: AgentPresentationPort = genericAgentPresentation): boolean {
  const run = transcript.currentRun;
  return presentation.isLive(agent) && (Boolean(run && run.kind !== 'ended') ||
    (!run && transcript.messages.some(message => message.role === 'assistant' && !message.complete)));
}
