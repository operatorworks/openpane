import type { AgentDescriptor } from '@openpane/contracts/service';
export interface ComposerAgentControlsProps {
  readonly agents: readonly AgentDescriptor[]; readonly agent: AgentDescriptor | null;
  readonly hasConversation: boolean; readonly enabled: boolean;
  readonly onStartConversation: (agentId: string) => void;
  readonly onSetupAgent?: () => void;
}
export function ComposerAgentControls({ agents, agent, hasConversation, enabled, onStartConversation }: ComposerAgentControlsProps) {
  return <label>Agent<select aria-label="Agent" value={agent?.id ?? ''} disabled={!enabled}
    onChange={event => onStartConversation(event.target.value)}>
    {!agent && <option value="">Select agent</option>}
    {agents.map(choice => <option key={choice.id} value={choice.id} disabled={choice.availability.kind !== 'ready'}>{choice.label}{hasConversation && choice.id !== agent?.id ? ' · New chat' : ''}</option>)}
  </select></label>;
}
