import React from 'react';
import { ConversationView as View } from '@openpane/react/application/ConversationView';
import { AgentPresentationContext } from '@openpane/react/application/agent-presentation';
import { localAgentPresentation } from '../../apps/desktop/dist/application/agent-presentation.js';
export function ConversationView(props) {
  return <AgentPresentationContext value={localAgentPresentation}><View {...props} agent={props.agent ?? 'recorded'} /></AgentPresentationContext>;
}
