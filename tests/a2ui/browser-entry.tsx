import { createRoot } from 'react-dom/client';
import { flushSync } from 'react-dom';
import { ThemeScope } from '@openpane/react/primitives';
import type { DisplayPublication } from '@openpane/core';
import { ServiceError } from '@openpane/core';
import { ConversationSurface } from '@openpane/react/application/a2ui/Surface';
import type { DispatchSurfaceAction } from '@openpane/react/application/a2ui/Surface';
import '@openpane/react/styles.css';
import './fixture.css';

const root = createRoot(document.querySelector('#fixture')!);
const actions: Parameters<DispatchSurfaceAction>[0][] = [];
let refuseNextAction = false;
let holdNextAction = false;
let finishHeldAction: (() => void) | undefined;
const dispatch: DispatchSurfaceAction = async action => {
  actions.push(action);
  if (refuseNextAction) {
    refuseNextAction = false;
    throw new ServiceError('invalid', 'Action value refused.');
  }
  if (holdNextAction) {
    holdNextAction = false;
    return new Promise(resolve => {
      finishHeldAction = () => resolve({ kind: 'rejected', reason: 'Fixture refusal' });
    });
  }
  return { kind: 'in-flight', requestId: action.requestId };
};
Object.assign(window, {
  actions,
  refuseNextAction() { refuseNextAction = true; },
  holdNextAction() { holdNextAction = true; },
  finishHeldAction() { finishHeldAction?.(); finishHeldAction = undefined; },
  draw(publication: DisplayPublication, enabled: boolean) {
    flushSync(() => root.render(<ThemeScope>
      <ConversationSurface key={publication.surfaceId} publication={publication} dispatch={enabled ? dispatch : undefined} />
    </ThemeScope>));
  },
});
