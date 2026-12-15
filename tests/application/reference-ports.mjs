import { browserWindowStorage } from '@openpane/react/application/window-storage';
import { SOLO_CLIENT_COMPATIBILITY } from '@openpane/contracts/compatibility';
import { localAgentPresentation } from '../../apps/desktop/dist/application/agent-presentation.js';
import { WindowRuntime as Runtime, MainUiConnection as MainConnection } from '@openpane/react/application/window-runtime';
import { UiConnection as Connection } from '@openpane/react/application/ui-connection';
import { createBrowserConnection } from '@openpane/client/service';
import { DesktopWindowPort } from '../../apps/desktop/dist/application/window-context.js';
import { localUiVerification } from '../../apps/desktop/dist/application/ui-verification.js';
import { requestLocalUi } from '../../apps/desktop/dist/application/ui-request.js';
import { localConversationSource } from '../../apps/desktop/dist/application/conversation-source.js';
export { stageLocalExperience } from '../../apps/desktop/dist/application/experience-resources.js';
export class WindowRuntime extends Runtime {
  constructor(context, dependencies = {}) {
    super({ reload: () => window.location.reload(), port: context.role === 'browser' ? null : new DesktopWindowPort(context), requestUi: requestLocalUi, uiVerification: localUiVerification,
      compatibility: SOLO_CLIENT_COMPATIBILITY, presentation: localAgentPresentation, createSource: options => localConversationSource(createBrowserConnection(options), requestLocalUi), ...dependencies });
  }
}
// Partial runtime spies bypass the constructor and still need the reference storage port.
Object.assign(WindowRuntime.prototype, { storage: browserWindowStorage, reload: () => window.location.reload() });
export class MainUiConnection extends MainConnection { constructor(port, verification) { super(port, requestLocalUi, undefined, verification); } }
export class UiConnection extends Connection { constructor(...args) { super(requestLocalUi, ...args); } }
