import type { Root } from 'react-dom/client';
import type { ConversationModule } from '@openpane/react/sdk';

export const clientPlatform = 'desktop';

export interface DesktopMount {
  readonly container: HTMLElement;
  readonly root: Root;
  readonly module: ConversationModule;
}
