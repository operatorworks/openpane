import { SOLO_CLIENT_COMPATIBILITY } from '@openpane/contracts/compatibility';
import { localAgentPresentation } from '../../apps/desktop/dist/application/agent-presentation.js';
import { WindowRuntime as Runtime, MainUiConnection as MainConnection } from '@openpane/react/application/window-runtime';
import { UiConnection as Connection } from '@openpane/react/application/ui-connection';
import { createBrowserConnection } from '@openpane/client/service';
import { DesktopWindowPort } from '../../apps/desktop/dist/application/window-context.js';
import { requestLocalUi } from '../../apps/desktop/dist/application/ui-request.js';
import { localConversationSource } from '../../apps/desktop/dist/application/conversation-source.js';
export { stageLocalExperience } from '../../apps/desktop/dist/application/experience-resources.js';
export class WindowRuntime extends Runtime {
  constructor(context) {
    super(context, { port: context.role === 'browser' ? null : new DesktopWindowPort(context), requestUi: requestLocalUi,
      compatibility: SOLO_CLIENT_COMPATIBILITY, presentation: localAgentPresentation, createSource: options => localConversationSource(createBrowserConnection(options)) });
  }
}
export class MainUiConnection extends MainConnection { constructor(port) { super(port, requestLocalUi); } }
export class UiConnection extends Connection { constructor(...args) { super(requestLocalUi, ...args); } }
