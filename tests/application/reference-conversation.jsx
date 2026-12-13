import { CONVERSATION_FEATURES } from '@openpane/react/source';
import React from 'react';
import { ConversationView as View } from '@openpane/react/application/ConversationView';
import { AgentPresentationContext } from '@openpane/react/application/agent-presentation';
import { localAgentPresentation } from '../../apps/desktop/dist/application/agent-presentation.js';
export function ConversationView(props) {
  return <AgentPresentationContext value={localAgentPresentation}><View {...props} actions={{ presentation: localAgentPresentation.conversationPresentation(props.active.agent, props.agent ?? 'recorded'), ...props.actions }} agent={props.agent ?? 'recorded'} /></AgentPresentationContext>;
}

export const fixtureCapabilities = Object.freeze(Object.fromEntries(CONVERSATION_FEATURES.map(feature => [feature,
  Object.freeze(feature === 'displayAction' ? { kind: 'unsupported', reason: 'Fixture has no display actions' } : { kind: 'available', value: true })])));

export function fixturePresentation(agent = 'recorded') {
  return localAgentPresentation.conversationPresentation({ id: 'fixture', runtime: null }, agent);
}
