import { A2uiSurface } from '@a2ui/react';
import { MessageProcessor } from '@a2ui/web_core';
import { a2uiBindingValue, a2uiSnapshot, decodeA2uiSnapshot, encodeA2uiAction } from '@openpane/core/a2ui';
import type { A2uiSurface as SurfaceState } from '@openpane/core/a2ui';
import { canonicalJson } from '@openpane/core';
import type { DisplayPublication } from '@openpane/core';
import { ServiceError } from '@openpane/core';
import type { A2uiActionRequest, A2uiActionResult } from '@openpane/contracts/service';
import { Component, useLayoutEffect, useRef, useState } from 'react';
import type { ComponentProps, ReactNode } from 'react';
import { SurfaceControls, a2uiCatalog } from './catalog.js';

type Active = Extract<SurfaceState, { kind: 'live' }>;
type Action = Pick<A2uiActionRequest, 'surfaceId' | 'revision' | 'componentId' | 'requestId' | 'value'>;
export type DispatchSurfaceAction = (action: Action) => Promise<A2uiActionResult>;
type CatalogComponent = typeof a2uiCatalog.components extends ReadonlyMap<string, infer Api> ? Api : never;
interface Rendered {
  readonly processor: MessageProcessor<CatalogComponent>;
  readonly surface: ComponentProps<typeof A2uiSurface>['surface'];
  readonly state: Active;
  readonly revision: number;
}

function apply(processor: Rendered['processor'], operations: unknown): void {
  if (processor.processMessagesWithErrors(operations).length) throw new Error('Renderer rejected the surface');
}
function drafts(current: Rendered, next: Active): readonly (readonly [string, string])[] {
  const result: [string, string][] = [];
  for (const field of next.components) {
    if (field.component !== 'TextField') continue;
    const original = current.state.components.find(entry => entry.id === field.id);
    if (original?.component !== 'TextField' || original.value['@path'] !== field.value['@path']) continue;
    const previous = a2uiBindingValue(current.state.dataModel, original.value);
    if (previous !== a2uiBindingValue(next.dataModel, field.value)) continue;
    const value = current.surface.dataModel.get(field.value['@path']);
    if (typeof value === 'string' && value !== previous) result.push([field.value['@path'], value]);
  }
  return result;
}
function focusControl(section: HTMLElement, id: string): HTMLElement | undefined {
  return [...section.querySelectorAll<HTMLElement>('[data-a2ui-control]')].find(element => element.dataset.a2uiControl === id && !element.matches(':disabled'));
}
interface BoundaryProps { readonly children: ReactNode; readonly revision: number }
interface BoundaryState { readonly failed: boolean; readonly revision: number }
class SurfaceErrorBoundary extends Component<BoundaryProps, BoundaryState> {
  override state = { failed: false, revision: this.props.revision };
  static getDerivedStateFromError() { return { failed: true }; }
  static getDerivedStateFromProps(props: BoundaryProps, state: BoundaryState) {
    return props.revision === state.revision ? null : { failed: false, revision: props.revision };
  }
  override render() { return this.state.failed ? <p role="status">Surface unavailable</p> : this.props.children; }
}

type FinishedInteraction = {
  readonly action: Action;
  readonly kind: 'retryable' | 'settled';
  readonly message: string;
};
type Interaction = { readonly kind: 'sending'; readonly action: Action } | FinishedInteraction;

function outcome(action: Action, result: A2uiActionResult): FinishedInteraction {
  switch (result.kind) {
    case 'in-flight':
      return { action, kind: result.requestId === action.requestId ? 'retryable' : 'settled', message: 'Interaction is still pending.' };
    case 'not-admitted':
      return { action: { ...action, requestId: result.requestId }, kind: 'retryable', message: 'Interaction was not admitted.' };
    case 'prior': return { ...outcome(action, result.result), kind: 'settled' };
    case 'rejected': return { action, kind: 'settled', message: 'The host refused this interaction.' };
    case 'receipt':
      switch (result.receipt.state.kind) {
        case 'pending': return { action, kind: 'retryable', message: 'Interaction is pending.' };
        case 'uncertain': return { action, kind: 'retryable', message: 'Interaction status is uncertain.' };
        case 'rejected':
        case 'not-dispatched': return { action, kind: 'settled', message: 'The host refused this interaction.' };
        case 'accepted':
        case 'completed': return { action, kind: 'settled', message: 'Interaction sent.' };
        case 'abandoned': return { action, kind: 'settled', message: 'Stopped checking this interaction.' };
      }
  }
}

function SurfaceLifetime({ publication, dispatch }: { readonly publication: DisplayPublication; readonly dispatch?: DispatchSurfaceAction | undefined }) {
  const section = useRef<HTMLElement>(null), heading = useRef<HTMLHeadingElement>(null);
  const current = useRef<Rendered | null>(null);
  const lastRevision = useRef(0);
  const send = useRef<DispatchSurfaceAction | undefined>(dispatch);
  const focus = useRef<{ readonly id: string | null; readonly tag: string; readonly selection?: readonly [number, number, 'forward' | 'backward' | 'none'] } | null>(null);
  const [rendered, setRendered] = useState<Rendered | null>(null);
  const [status, setStatus] = useState<'loading' | 'live' | 'unavailable' | 'deleted'>('loading');
  const [actionError, setActionError] = useState('');
  const interactions = useRef(new Map<string, Interaction>());
  const [, refresh] = useState(0);

  useLayoutEffect(() => { send.current = dispatch; }, [dispatch]);
  useLayoutEffect(() => () => {
    current.current?.processor.dispose();
    current.current = null;
    lastRevision.current = 0;
    interactions.current.clear();
  }, []);

  async function interact(action: Action) {
    const handler = send.current;
    const live = current.current;
    if (!handler || !live) return;
    const previous = interactions.current.get(action.componentId);
    if (!previous) {
      if (live.revision !== action.revision) return;
      const source = live.state.components.find(component => component.id === action.componentId);
      if (source?.component !== 'Button') return;
      try { encodeA2uiAction(live.state.surfaceId, source, action.value, new Date().toISOString()); }
      catch { setActionError('This interaction is too long. Shorten the field and try again.'); return; }
    }
    setActionError('');
    if (previous && (previous.kind !== 'retryable' || previous.action.requestId !== action.requestId)) return;
    const sending = { kind: 'sending', action } as const;
    interactions.current.set(action.componentId, sending);
    refresh(value => value + 1);
    let result: FinishedInteraction;
    try {
      result = outcome(action, await handler(action));
    }
    catch (error) {
      if (error instanceof ServiceError && (error.kind === 'invalid' || error.kind === 'forbidden')) {
        if (interactions.current.get(action.componentId) !== sending) return;
        interactions.current.delete(action.componentId);
        setActionError(error.message);
        refresh(value => value + 1);
        return;
      }
      result = { action, kind: 'retryable', message: error instanceof ServiceError ? error.message : 'Interaction could not be confirmed.' };
    }
    if (interactions.current.get(action.componentId) !== sending) return;
    if (result.kind === 'settled' && current.current?.revision !== action.revision) interactions.current.delete(action.componentId);
    else interactions.current.set(action.componentId, result);
    refresh(value => value + 1);
  }

  useLayoutEffect(() => {
    const prior = current.current;
    if (publication.revision <= lastRevision.current) return;
    lastRevision.current = publication.revision;
    const active = document.activeElement;
    if (active instanceof HTMLElement && section.current?.contains(active)) {
      const selection = active instanceof HTMLInputElement && active.selectionStart !== null && active.selectionEnd !== null
        ? [active.selectionStart, active.selectionEnd, active.selectionDirection ?? 'none'] as const
        : undefined;
      focus.current = { id: active.dataset.a2uiControl ?? null, tag: active.tagName, ...(selection ? { selection } : {}) };
    }
    for (const [id, interaction] of interactions.current) {
      if (interaction.kind === 'settled') interactions.current.delete(id);
    }
    setActionError('');
    try {
      const state = decodeA2uiSnapshot(publication.event.content.a2ui_operations);
      if (state.surfaceId !== publication.surfaceId) throw new Error('Foreign surface snapshot');
      if (state.kind === 'deleted') {
        prior?.processor.dispose();
        current.current = null;
        interactions.current.clear();
        setRendered(null);
        setStatus('deleted');
        return;
      }
      const retained = prior ? drafts(prior, state) : [];
      let next: Rendered;
      if (prior && canonicalJson(prior.state.components) === canonicalJson(state.components)) {
        apply(prior.processor, [{ version: '1.0', updateDataModel: { surfaceId: state.surfaceId, path: '/', value: state.dataModel } }]);
        next = { ...prior, state, revision: publication.revision };
      } else {
        const processor = new MessageProcessor([a2uiCatalog], action => {
          const live = current.current;
          if (live?.processor !== processor || action.surfaceId !== state.surfaceId ||
            (action.name !== 'submit' && action.name !== 'select')) return;
          const value = action.context.value;
          if (action.name === 'submit' && typeof value !== 'string') return;
          void interact({ surfaceId: state.surfaceId, revision: live.revision, componentId: action.sourceComponentId,
            requestId: crypto.randomUUID(), ...(action.name === 'submit' && typeof value === 'string' ? { value } : {}) });
        });
        try {
          apply(processor, [a2uiSnapshot(state)]);
          const surface = processor.model.surfacesMap.get(state.surfaceId);
          if (!surface) throw new Error('Missing renderer surface');
          next = { processor, surface, state, revision: publication.revision };
        } catch (error) {
          processor.dispose();
          throw error;
        }
        prior?.processor.dispose();
      }
      for (const [path, value] of retained) next.surface.dataModel.set(path, value);
      current.current = next;
      setRendered(next);
      setStatus('live');
    } catch {
      prior?.processor.dispose();
      current.current = null;
      interactions.current.clear();
      setRendered(null);
      setStatus('unavailable');
    }
  }, [publication]);

  useLayoutEffect(() => {
    const previous = focus.current;
    if (!previous || !section.current) return;
    focus.current = null;
    const target = previous.id ? focusControl(section.current, previous.id) : undefined;
    if (target?.tagName === previous.tag) {
      target.focus();
      if (target instanceof HTMLInputElement && previous.selection) target.setSelectionRange(...previous.selection);
    } else heading.current?.focus();
  }, [rendered, status]);

  return <section ref={section} className="a2ui-surface" aria-label={publication.surfaceId} data-a2ui-surface={publication.surfaceId}>
    <h2 ref={heading} tabIndex={-1}>{publication.surfaceId}</h2>
    {status === 'deleted' ? <p role="status">Surface removed</p>
      : status === 'unavailable' ? <p role="status">Surface unavailable</p>
        : !rendered?.state.components.length ? <p role="status">Waiting for surface content…</p>
          : <SurfaceErrorBoundary revision={rendered.revision}>
            <SurfaceControls value={id => dispatch !== undefined && !interactions.current.has(id)}>
              <A2uiSurface surface={rendered.surface} />
            </SurfaceControls>
          </SurfaceErrorBoundary>}
    {actionError && <p role="status">{actionError}</p>}
    {[...interactions.current.values()].map(interaction => <div key={interaction.action.componentId}>
      <p role="status">{interaction.kind === 'sending' ? 'Sending interaction…' : interaction.message}</p>
      {interaction.kind === 'retryable' && dispatch && <button type="button" onClick={() => void interact(interaction.action)}>Retry interaction</button>}
    </div>)}
  </section>;
}

export function ConversationSurface(props: { readonly publication: DisplayPublication; readonly dispatch?: DispatchSurfaceAction | undefined }) {
  const { scope, surfaceId } = props.publication;
  return <SurfaceLifetime key={JSON.stringify([scope.hostId, scope.conversationId, surfaceId])} {...props} />;
}
