import { createRoot } from 'react-dom/client';
import { flushSync } from 'react-dom';
import { ThemeScope } from '@openpane/ui-primitives/desktop';
import type { DisplayPublication } from '@openpane/contracts';
import { ConversationSurface } from '../../apps/desktop/src/application/a2ui/Surface.js';
import type { DispatchSurfaceAction } from '../../apps/desktop/src/application/a2ui/Surface.js';
import '@openpane/ui-primitives/styles.css';
import '../../apps/desktop/src/application/a2ui/surface.css';
import './fixture.css';

const root = createRoot(document.querySelector('#fixture')!);
const actions: Parameters<DispatchSurfaceAction>[0][] = [];
const dispatch: DispatchSurfaceAction = async action => {
  actions.push(action);
  return { kind: 'in-flight', requestId: action.requestId };
};
Object.assign(window, {
  actions,
  draw(publication: DisplayPublication, enabled: boolean) {
    flushSync(() => root.render(<ThemeScope>
      <ConversationSurface key={publication.surfaceId} publication={publication} dispatch={enabled ? dispatch : undefined} />
    </ThemeScope>));
  },
});
