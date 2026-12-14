export { BrowserApplication } from './shell/BrowserApplication.js';
export { ConversationView, ConversationStatus } from './application/ConversationView.js';
export type { ConversationDisplaySession } from './application/ConversationView.js';
export { Composer } from './application/Composer.js';
export { ConversationPermissions } from './application/ConversationPermissions.js';
export { ConversationSurface } from './application/a2ui/Surface.js';
export { HomeSurface } from './shell/HomeSurface.js';
export { AgentsPane, StatusPane } from './application/HomePanes.js';
export { ExperienceScope } from './application/ExperienceScope.js';
export { createApplicationController } from './application/application-controller.js';
export type { ApplicationController, ConversationActions, ApplicationSnapshot } from './application/application-controller.js';
export { WindowRuntime } from './application/window-runtime.js';
export { WindowCoordinator } from './application/window-coordinator.js';
export { WindowApplication } from './application/WindowApplication.js';
export { ThemeProvider, useTheme } from './theme.js';
export { ThemeScope } from './primitives/desktop.js';
export type { WindowPort, ShellTransport, NativeBridgeV1, VerifiedExperience } from '@openpane/shell';
export { CONVERSATION_FEATURES, createConversationSource, ConversationUnavailable } from './conversation-source.js';
export type { ConversationSource, ConversationSourcePort, ConversationAuthority, ConversationTarget, ConversationCapabilities, ConversationFeature } from './conversation-source.js';

export { browserWindowStorage } from './application/window-storage.js';
export type { WindowStoragePort, WindowViewStorage } from './application/window-storage.js';
export type { DesktopWindowPort, DesktopWindowContext } from './application/window-context.js';

export type { ExperienceStager } from './application/ExperienceScope.js';
export type { ComposerAgentControlsProps } from './application/ComposerAgentControls.js';
