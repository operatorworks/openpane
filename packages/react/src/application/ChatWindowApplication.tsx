import type { ComponentProps, ReactNode } from 'react';
import { BrowserApplication } from '../shell/BrowserApplication.js';
import type { ApplicationController } from './application-controller.js';

type ChatWindowProps = Pick<ComponentProps<typeof BrowserApplication>, 'customizations' | 'AgentControls' | 'settingsExtras'> & {
  readonly suspended: boolean; readonly controller: ApplicationController; readonly notice: string | null; readonly recovery: ReactNode;
};
export function ChatWindowApplication({ controller, notice, recovery, suspended, customizations, AgentControls, settingsExtras }: ChatWindowProps) {
  return <BrowserApplication suspended={suspended} controller={controller} customizations={customizations} AgentControls={AgentControls} settingsExtras={settingsExtras}
    managedLifecycle fixedChat windowRecovery={recovery} placementNotice={notice} />;
}
