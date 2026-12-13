import { createContext, useContext } from 'react';
import type { AgentDescriptor } from '@openpane/contracts/service';
import type { NativeRuntimeIdentity } from '@openpane/core';
export interface AgentPresentation {
  readonly assistant: string; readonly placeholder: string; readonly footer: string;
  readonly decisionLabels?: Readonly<Record<string, string>>; readonly progressLabel?: string; readonly conversationLabel?: string;
  readonly live: boolean; readonly hostLabel: string; readonly buildLabel: string; readonly settings: string;
}
export type Agent = string;
export type PresentedAgent = NativeRuntimeIdentity | Extract<AgentDescriptor, { kind: 'provider' }> | null;
export interface AgentPresentationPort {
  agentPresentation(runtime: PresentedAgent): { readonly agent: string; readonly presentation: AgentPresentation };
  conversationPresentation(agent: AgentDescriptor, fallback: string): AgentPresentation;
  isLive(agent: string): boolean;
}
const DEFAULT: AgentPresentation = { assistant: 'Assistant', placeholder: 'Write a message…', footer: 'Conversation', live: true,
  hostLabel: 'Conversation source', buildLabel: 'Application', settings: 'Your conversation source manages saved conversations and approvals.' };
export const genericAgentPresentation: AgentPresentationPort = {
  agentPresentation(runtime) { return { agent: runtime && 'kind' in runtime ? 'provider' : runtime?.engine ?? 'local',
    presentation: runtime && 'kind' in runtime ? { ...DEFAULT, assistant: runtime.label, hostLabel: runtime.label, buildLabel: runtime.label,
      ...(!runtime.commands.includes('send') ? { placeholder: 'Messaging is unavailable', footer: 'Messaging is unavailable for this conversation' } : {}) } : DEFAULT }; },
  conversationPresentation(agent) { return genericAgentPresentation.agentPresentation('kind' in agent ? agent : agent.runtime).presentation; },
  isLive() { return true; },
};
export const AgentPresentationContext = createContext<AgentPresentationPort>(genericAgentPresentation);
export const useAgentPresentation = () => useContext(AgentPresentationContext);
export function agentPresentation(runtime: PresentedAgent, port = genericAgentPresentation) { return port.agentPresentation(runtime); }
export function conversationPresentation(agent: AgentDescriptor, fallback: string, port = genericAgentPresentation) { return port.conversationPresentation(agent, fallback); }
