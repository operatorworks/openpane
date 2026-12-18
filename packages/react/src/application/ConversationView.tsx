import { commandFeature } from '../conversation-source.js';
import { useExperience } from './experience-state.js';
import { createTheme, palettes, type Appearance, type ThemeColors } from '@openpane/core/tokens';
import { ThemeProvider, useTheme } from '../theme.js';
import { toCssVariables } from '../primitives/desktop.js';
import type { CapabilityResult } from '@openpane/shell';
import type { ConversationScope, DisplayPublication, UiActionIdentity } from '@openpane/core';
import { canonicalJson, sameScope, canRetryObservation } from '@openpane/core';
import type { ConversationClosure, ObservationStopReason } from '@openpane/core';
import { useEffect, useRef, useState, useId, type DragEvent, type ReactNode } from 'react';
import { useConversation } from '../store/react.js';
import type { ConversationActions, ConversationContinuation, OpenConversation, ConversationObservation, PermissionState } from './application-controller.js';
import { ContinuationChoices, ContinuationHistory } from './ContinuationNotice.js';
import { ConversationPermissions, permissionsShown } from './ConversationPermissions.js';
import { CommandRecovery } from './CommandRecovery.js';
import { recoveryModel } from './recovery.js';
import { conversationResponding } from './responding.js';
import { FileActivity } from './FileActivity.js';
import { CommandActivity } from './CommandActivity.js';
import { AssistantReply } from './AssistantReply.js';
import { CustomizationActivity, CustomizationTranscript, type ActivitySelection, type ContentLayoutSelection, type TranscriptSelection } from './DesktopCustomizations.js';
import { CustomizationContent } from './CustomizationContent.js';
import { ImageAttachmentCard, imageSize } from './ImageAttachmentCard.js';
import { dragVerdict, intakeFile, type DropVerdict } from './image-intake.js';
import { SurfaceContent } from './a2ui/SurfaceContent.js';
import type { DispatchSurfaceAction } from './a2ui/Surface.js';
import { useDisplayView } from './display-state.js';
import { Composer } from './Composer.js';

const OBSERVATION_NOTICE: Record<ObservationStopReason, string> = {
  'unsupported': 'This provider does not support live updates.',
  'snapshot-unavailable': 'The provider could not refresh this conversation.',
  'invalid-projection': 'The provider’s saved state or updates could not be validated.',
  'recovery-failed': 'The provider could not resume updates.',
  'retry-exhausted': 'Updates stopped after repeated gaps without progress.',
  'provider-disconnected': 'The provider stopped delivering updates.',
  'original-provider-unavailable': 'Restore this conversation’s original provider configuration to resume updates.',
  'original-credentials-unavailable': 'Restore this conversation’s original provider credentials to resume updates.',
  'original-binding-unavailable': 'This conversation’s original provider binding is unavailable. Restore its original configuration.',
  'cleanup-failed': 'The previous observer could not close safely. Restart the host before resuming updates.',
};
const CLOSURE_NOTICE: Record<ConversationClosure, string> = {
  cancelled: 'it was stopped',
  failed: 'the provider reported a failure',
  exhausted: 'it reached its turn limit',
};

type DraftEditor =
  | { readonly kind: 'saved' | 'saving'; readonly text: string }
  | { readonly kind: 'failed'; readonly text: string; readonly message: string };

export function ConversationStatus({ active }: { readonly active: OpenConversation }) {
  const view = useConversation(active.store);
  return <span data-openpane-part="status" role="status">Conversation {view.connection.kind}{'reason' in view.connection ? ` · ${view.connection.reason}` : ''}</span>;
}

export interface ConversationDisplaySession {
  readonly scope: ConversationScope;
  readonly read: (signal: AbortSignal) => Promise<readonly DisplayPublication[]>;
  readonly action: CapabilityResult<DispatchSurfaceAction>;
}

function ConversationViewContent({ composerId: suppliedComposerId, contentPalette, displaySession, actions, active, enabled, storageFailure, observation = null, continuation = null, permissionState, composerControls, transcript = { kind: 'default' }, activity = { kind: 'default' }, contentLayout = { kind: 'default' }, modules = null, customizationNotices = false }: {
  readonly composerId?: string;
  readonly displaySession?: ConversationDisplaySession;
  readonly contentPalette?: Readonly<Record<Appearance, ThemeColors>>;
  readonly actions: ConversationActions; readonly active: OpenConversation; readonly enabled: boolean; readonly storageFailure: string;
  readonly permissionState?: PermissionState;
  readonly observation?: ConversationObservation | null;
  readonly continuation?: ConversationContinuation | null;
  readonly transcript?: TranscriptSelection;
  readonly activity?: ActivitySelection;
  readonly contentLayout?: ContentLayoutSelection;
  readonly modules?: ReactNode;
  /** A customization is loading or failed, so its notice renders in the column. */
  readonly customizationNotices?: boolean;
  readonly composerControls?: (canSwitch: boolean) => ReactNode;
}) {
  const generatedComposerId = useId();
  const composerId = suppliedComposerId ?? generatedComposerId;
  const readable = actions.capabilities.displayRead.kind === 'available' && (!displaySession || sameScope(displaySession.scope, active.scope));
  const session = displaySession && sameScope(displaySession.scope, active.scope) ? displaySession : null;
  const readDisplay = displaySession
    ? session ? (signal: AbortSignal) => session.read(signal) : undefined
    : actions.readDisplay ? (signal: AbortSignal) => actions.readDisplay!(signal) : undefined;
  const display = useDisplayView(active.scope, { readable, owner: displaySession ?? active, explicit: Boolean(displaySession), ...(readDisplay ? { read: readDisplay } : {}) });
  const surfaces = !readable || display.view.kind === 'none' ? [] : display.view.publications;
  const displaySubscription = readable && display.view.kind === 'ready' ? display.view.subscriptionId : null;
  const hasSurfaces = readable && (surfaces.length > 0 || display.view.kind === 'unavailable');
  const presentation = actions.presentation;
  const commandEnabled = (command: 'send' | 'approve' | 'cancel') => active.agent.commands.includes(command) && actions.capabilities[commandFeature(command)!].kind === 'available';
  const view = useConversation(active.store);
  const [editor, setEditor] = useState<DraftEditor>({ kind: 'saved', text: view.draft });
  const editVersion = useRef(0);
  const stopGuard = useRef<{ readonly store: OpenConversation['store']; readonly runId: string } | null>(null);
  const approvalGuards = useRef(new Map<OpenConversation['store'], Set<string>>());
  const [approving, setApproving] = useState<ReadonlySet<string>>(new Set());
  const [stopPending, setStopPending] = useState<typeof stopGuard.current>(null);
  const imageInput = useRef<HTMLInputElement>(null);
  const intaking = useRef<{ readonly store: OpenConversation['store']; readonly cancel: AbortController } | null>(null);
  const hoverExpiry = useRef<ReturnType<typeof setTimeout> | null>(null);
  const dragDepth = useRef(0);
  const [drop, setDrop] = useState<DropVerdict | null>(null);
  useEffect(() => {
    // dragend fires on the drag source, not on the panel; a cancelled drag must not leave the outline behind.
    const reset = () => { dragDepth.current = 0; setDrop(null); if (hoverExpiry.current) clearTimeout(hoverExpiry.current); };
    document.addEventListener('dragend', reset);
    document.addEventListener('drop', reset);
    return () => { document.removeEventListener('dragend', reset); document.removeEventListener('drop', reset); if (hoverExpiry.current) clearTimeout(hoverExpiry.current); };
  }, []);
  const composer = useRef<HTMLTextAreaElement>(null);
  const arrived = continuation?.arrived ?? null;
  useEffect(() => {
    // The click that led here removed its own control; focus the user moved elsewhere is left alone.
    if (arrived && (document.activeElement === null || document.activeElement === document.body)) composer.current?.focus();
  }, [arrived]);
  const [imageError, setImageError] = useState<{ readonly store: OpenConversation['store']; readonly message: string } | null>(null);
  useEffect(() => {
    setEditor(previous => previous.kind === 'saved' && previous.text !== view.draft ? { kind: 'saved', text: view.draft } : previous);
  }, [view.draft]);
  async function edit(value: string): Promise<void> {
    const version = ++editVersion.current;
    setEditor({ kind: 'saving', text: value });
    try {
      await active.store.setDraft(value);
      if (version === editVersion.current) setEditor({ kind: 'saved', text: active.store.getSnapshot().draft });
    } catch (error) {
      if (version === editVersion.current) setEditor({ kind: 'failed', text: value,
        message: error instanceof Error ? error.message : 'Your draft could not be saved.' });
    }
  }
  const observationStatus = observation?.status;
  const paused = observationStatus?.kind === 'stopped';
  const concluded = observationStatus?.kind === 'concluded';
  const available = active.agent.availability.kind === 'ready';
  const connected = enabled && available && view.connection.kind === 'connected';
  const actionIdentities = useRef(new Map<string, UiActionIdentity>());
  const displayWindowId = display.documentIncarnation;
  const dispatchSurfaceAction: DispatchSurfaceAction | undefined = connected && actions.capabilities.displayAction.kind === 'available'
    ? session ? session.action.kind === 'available' ? session.action.value : undefined
      : !displaySession && displayWindowId && displaySubscription && display.authority
        ? action => {
          const key = canonicalJson([active.scope, action.surfaceId, action.componentId]);
          let identity = actionIdentities.current.get(key);
          if (identity?.actionId !== action.requestId) {
            identity = { installationId: display.authority!.installationId, profileId: display.authority!.profileId, recoveryEpoch: display.authority!.recoveryEpoch,
              operationId: `${display.authority!.requestEpoch}:${action.requestId}`, scope: active.scope, surfaceId: action.surfaceId, surfaceRevision: action.revision, actionId: action.requestId };
            actionIdentities.current.set(key, identity);
          }
          return actions.a2uiAction({ ...action, identity, windowId: displayWindowId, subscriptionId: displaySubscription }).then(result => {
            if (result.kind === 'not-admitted') actionIdentities.current.set(key, result.retryIdentity);
            return result;
          });
        } : undefined
    : undefined;
  const live = presentation.live;
  const run = live ? view.document.domain.currentRun : null;
  const responding = conversationResponding(view.document.domain, presentation);
  const retainedCancel = run && view.outbox.some(entry => entry.command.body.kind === 'cancel' && entry.command.body.runId === run.runId);
  const stopping = run?.kind === 'stopping' || Boolean(retainedCancel) ||
    (stopPending?.store === active.store && stopPending.runId === run?.runId);
  function stop(): void {
    if (!connected || !commandEnabled('cancel') || run?.kind !== 'running' || stopping ||
      (stopGuard.current?.store === active.store && stopGuard.current.runId === run.runId)) return;
    const target = { store: active.store, runId: run.runId };
    stopGuard.current = target;
    setStopPending(target);
    void actions.submit(() => target.store.cancel(target.runId)).finally(() => {
      if (stopGuard.current === target) {
        stopGuard.current = null;
        setStopPending(null);
      }
    });
  }
  function approve(pendingId: string, choiceId: string): void {
    const store = active.store, decision = store.getSnapshot().document.decisions[pendingId];
    const guards = approvalGuards.current.get(store) ?? new Set<string>();
    if (!connected || !commandEnabled('approve') || !decision || decision.reserved || guards.has(pendingId)) return;
    guards.add(pendingId);
    approvalGuards.current.set(store, guards);
    setApproving(new Set(guards));
    void actions.submit(() => store.approve(pendingId, choiceId)).finally(() => {
      guards.delete(pendingId);
      setApproving(new Set(guards));
    });
  }
  const image = view.image;
  const acceptsImages = active.agent.imageInput.kind === 'supported' && commandEnabled('send');
  const canSend = connected && !concluded && commandEnabled('send') && !responding && editor.kind === 'saved' &&
    (image ? image.status === 'ready' && acceptsImages : Boolean(editor.text.trim()));
  const sentImages = view.document.domain.messages.flatMap(message => message.image ? [{ messageId: message.messageId, image: message.image }] : []);
  function imageAction(operation: () => Promise<void>): void {
    const store = active.store;
    setImageError(null);
    void operation().catch((error: unknown) => setImageError({ store, message: error instanceof Error ? error.message : 'The image could not be changed.' }));
  }
  // Why a new image cannot be attached right now; the same conditions disable "+".
  const blocked = !acceptsImages ? (active.agent.imageInput.kind === 'unsupported' ? active.agent.imageInput.reason : 'This agent cannot receive images.')
    : storageFailure ? 'Images can’t be attached while drafts can’t be saved.'
    : !enabled ? 'Connect to your host to attach an image.'
    : image?.status === 'uploading' ? 'Wait for the current upload to finish.' : null;
  /** The one path for picked and dropped files: eligibility, then intake, then the store. */
  function attach(files: readonly File[]): void {
    const store = active.store;
    setImageError(null);
    const refuse = (message: string) => setImageError({ store, message });
    if (blocked) return refuse(blocked);
    if (intaking.current?.store === store) return refuse('Wait for the current image to finish.');
    const result = intakeFile(files);
    if (result.kind === 'reject') return refuse(result.reason);
    // The store drains intake before close; this guard prevents another file choice while bytes are read.
    const token = { store, cancel: new AbortController() };
    intaking.current = token;
    const release = () => { if (intaking.current === token) intaking.current = null; };
    void (async () => {
      try {
        const bytes = result.file.arrayBuffer().then(value => { release(); return new Uint8Array(value); });
        await store.selectImage({ name: result.file.name, bytes }, token.cancel.signal);
      } catch (error) {
        if (!token.cancel.signal.aborted) refuse(error instanceof Error ? error.message : 'The image could not be changed.');
      } finally {
        release();
      }
    })();
  }
  function dragging(event: DragEvent): DropVerdict | null {
    const verdict = dragVerdict([...event.dataTransfer.types], event.dataTransfer.items, blocked);
    if (verdict === 'ignore') return null;
    // Always copy, so the drop event fires and a refusal can explain itself; the outline shows the verdict.
    event.preventDefault();
    event.dataTransfer.dropEffect = 'copy';
    return verdict;
  }
  function hover(verdict: DropVerdict): void {
    setDrop(previous => previous && previous.kind === verdict.kind && (previous.kind === 'accept' || (verdict.kind === 'reject' && previous.reason === verdict.reason)) ? previous : verdict);
  }
  const dropHandlers = {
    onDragEnter(event: DragEvent) { const verdict = dragging(event); if (verdict) { dragDepth.current++; hover(verdict); } },
    onDragOver(event: DragEvent) {
      const verdict = dragging(event);
      if (!verdict) return;
      hover(verdict);
      // dragover repeats while a drag stays over the panel; when it stops (some webviews send no usable leave), clear.
      if (hoverExpiry.current) clearTimeout(hoverExpiry.current);
      hoverExpiry.current = setTimeout(() => { dragDepth.current = 0; setDrop(null); }, 1000);
    },
    onDragLeave(event: DragEvent) {
      if (!event.dataTransfer.types.includes('Files')) return;
      dragDepth.current = Math.max(0, dragDepth.current - 1);
      // A child removed mid-drag never sends its leave; leaving for a node outside the panel ends the hover regardless.
      const into = event.relatedTarget;
      if (dragDepth.current === 0 || (into instanceof Node && !event.currentTarget.contains(into))) { dragDepth.current = 0; setDrop(null); }
    },
    onDrop(event: DragEvent) {
      if (!event.dataTransfer.types.includes('Files')) return;
      event.preventDefault();
      const files = [...event.dataTransfer.files];
      dragDepth.current = 0;
      setDrop(null);
      attach(files);
    },
  };
  const recovery = recoveryModel(view);
  const showPermissions = permissionState !== undefined && permissionsShown(permissionState);
  // Centre the composer only when nothing else can render in the column; when unsure, keep the normal layout.
  const empty = view.document.domain.messages.length === 0 && !view.document.domain.activities?.length && !continuation?.boundary &&
    Object.keys(view.document.decisions).length === 0 &&
    (!observationStatus || observationStatus.kind === 'not-applicable' || observationStatus.kind === 'observing') &&
    active.agent.availability.kind === 'ready' &&
    transcript.kind === 'default' && activity.kind === 'default' && contentLayout.kind === 'default' &&
    recovery.retained.length === 0 && recovery.uncertain.length === 0 && recovery.pending.length === 0 &&
    !customizationNotices && !showPermissions && !hasSurfaces;

  const experience = useExperience();
  const conversationKey = `${active.viewId}/${active.scope.hostId}/${active.scope.conversationId}`;
  const context = { conversation: active.scope, activity: view.document, commands: actions.commands, permissions: actions.permissions };
  const nativeMessages = <>
      {view.document.domain.messages.length === 0 && !view.document.domain.activities?.length && !continuation?.boundary && <p className="conversation-greeting">A conversation that stays with you.</p>}
      {view.document.domain.messages.map(message => <article data-openpane-part="transcript-row" data-openpane-state={message.role === 'user' ? 'local' : 'remote'} className={`message message-${message.role}`} key={message.messageId}>
        <strong data-openpane-part="message-author" data-openpane-state={message.role === 'user' ? 'local' : 'remote'}>{message.role === 'user' ? 'You' : presentation.assistant}{experience?.manifest.presentation.transcript === 'lines' ? ': ' : ''}</strong>
        <div data-openpane-part="message-body" data-openpane-state={message.role === 'user' ? 'local' : 'remote'}>{message.role === 'assistant' ? <AssistantReply text={message.text} /> : message.text && <p data-openpane-part="message-text" data-openpane-state={message.role === 'user' ? 'local' : 'remote'}>{message.text}</p>}</div>
        {message.image && <ImageAttachmentCard attachment={message.image} read={actions.readImage} />}
        {!message.complete && <span className="progress-label">{concluded ? 'Did not finish' : paused ? 'Updates paused' : presentation.progressLabel ?? 'Responding…'}</span>}
      </article>)}
    </>;
  const nativeActivity = <>
      <CommandActivity transcript={view.document.domain} connected={view.connection.kind === 'connected'} paused={paused} />
      <FileActivity transcript={view.document.domain} connected={view.connection.kind === 'connected'} paused={paused} />
    </>;
  const nativeTranscript = <div className="transcript" data-openpane-part="transcript" aria-label="Messages" aria-live="polite">{nativeMessages}{nativeActivity}</div>;
  const selectiveTranscript = <div className="transcript" data-openpane-part="transcript" aria-label="Messages" aria-live="polite">{nativeMessages}
    <CustomizationActivity selection={activity} conversationKey={conversationKey} fallback={nativeActivity}
      context={{ ...context, updates: paused ? 'paused' : view.connection.kind === 'connected' ? 'connected' : 'reconnecting' }} />
  </div>;

  const inherited = useTheme();
  const builtin = createTheme({ colors: contentPalette ? experience ? contentPalette[inherited.appearance] : palettes[inherited.appearance] : inherited.colors }, inherited);
  return <ThemeProvider colors={builtin.colors}><section style={toCssVariables(builtin)} className="aui-theme conversation-panel" data-openpane-part="chat-window" data-appearance={builtin.appearance} data-reduced-motion={builtin.reducedMotion} aria-label="Conversation" data-empty={empty ? 'true' : undefined} {...dropHandlers}>
    <header className="visually-hidden"><p className="eyebrow">{presentation.conversationLabel ?? 'CONVERSATION'}</p><h1>Your conversation</h1><p className="agent-label">{active.agent.label}</p><p className="scope-label">{active.scope.conversationId}</p></header>
    {active.agent.availability.kind === 'unavailable' && <p data-openpane-part="status" role="status">{active.agent.availability.reason} Saved history remains available.</p>}
    {observationStatus?.kind === 'unknown' && <p data-openpane-part="status" role="status">Observation status unavailable. Reconnect to check for updates.</p>}
    {observationStatus?.kind === 'recovering' && <p data-openpane-part="status" role="status">Resuming provider updates…</p>}
    {observationStatus?.kind === 'stopped' && <div data-openpane-part="status" role="status" className="observation-notice">
      <p>Updates paused. {OBSERVATION_NOTICE[observationStatus.reason]} Saved messages and your draft remain available.{run && run.kind !== 'ended' ? ' The provider may still be running.' : ''}</p>
      {canRetryObservation(observationStatus) && <>
        <p>Checking for updates does not restart this request or resend commands.</p>
        <button data-openpane-part="button" type="button" disabled={!enabled || observation?.retrying}
          onClick={() => void actions.retryObservation()}>{observation?.retrying ? 'Checking for updates…' : 'Check for updates'}</button>
      </>}
    </div>}
    {observationStatus?.kind === 'concluded' && <div data-openpane-part="status" role="status" className="observation-notice">
      <p>This conversation ended: {CLOSURE_NOTICE[observationStatus.cause]}. Earlier messages and your draft stay available.</p>
      {continuation && <ContinuationChoices continuation={continuation} actions={actions} enabled={enabled && available} />}
    </div>}
    <CustomizationContent {...(contentPalette ? { contentPalette } : {})} before={continuation && <ContinuationHistory continuation={continuation} actions={actions} enabled={enabled} assistant={presentation.assistant} />}
      after={hasSurfaces && <div className="a2ui-surfaces" role="region" aria-label="Conversation surfaces">
        {readable && display.view.kind === 'unavailable' && <div><p role="status">{display.view.reason}</p><button type="button" onClick={display.refresh}>Refresh surfaces</button></div>}
        {surfaces.length > 0 && actions.capabilities.displayAction.kind !== 'available' && <p role="status">{actions.capabilities.displayAction.reason}</p>}
        {surfaces.length > 0 && actions.capabilities.displayAction.kind === 'available' && !dispatchSurfaceAction && <p role="status">{session && session.action.kind !== 'available' ? session.action.reason : 'Surface actions require a connected, scoped display session.'}</p>}
        {surfaces.map(publication => <SurfaceContent key={JSON.stringify([active.scope.hostId, active.scope.conversationId, publication.surfaceId])}
          entry={{ kind: 'a2ui', publication }} dispatch={dispatchSurfaceAction} />)}
      </div>} selection={contentLayout} conversationKey={conversationKey} modules={modules} nativeTranscript={nativeTranscript}
      transcript={<CustomizationTranscript selection={transcript} conversationKey={conversationKey}
        context={context}
        fallback={transcript.kind === 'claimed' ? nativeTranscript : selectiveTranscript}
        appendix={sentImages.length > 0 && <section className="sent-images" aria-label="Sent images">
          <h2>Sent images</h2>{sentImages.map(sent => <ImageAttachmentCard key={sent.messageId} attachment={sent.image} read={actions.readImage} />)}
        </section>} />} />
    {Object.keys(view.document.decisions).length > 0 && <div className="conversation-approvals" role="region" aria-label="Pending approvals">{Object.values(view.document.decisions).map(decision => <section className="decision-card" data-openpane-part="approval-panel" key={decision.pendingId} aria-label="Approval required">
      <h2>Approval required</h2>{!commandEnabled('approve') && <p role="status">{actions.capabilities.decide.kind !== 'available' ? actions.capabilities.decide.reason : 'Approvals are unavailable for this agent.'}</p>}<p tabIndex={0} role="region" aria-label="Approval request details">{decision.prompt}</p><div className="action-row" data-openpane-part="action-row">
        {decision.choices.map(choice => <button data-openpane-essential="approval" data-openpane-part="button" data-openpane-role="approval" key={choice} disabled={!connected || !commandEnabled('approve') || decision.reserved || approving.has(decision.pendingId)} onClick={() => approve(decision.pendingId, choice)}>{decision.choiceLabels?.[choice] ?? presentation.decisionLabels?.[choice] ?? choice}</button>)}
      </div>
    </section>)}</div>}
    {permissionState && showPermissions && <ConversationPermissions retained={recovery.retained} state={permissionState} actions={actions} enabled={connected} />}
    <Composer id={composerId} text={editor.text} onText={value => void edit(value)} placeholder={presentation.placeholder} readOnly={Boolean(storageFailure)}
      canSend={canSend} onSend={() => void actions.submit(() => active.store.send())} textareaRef={composer} centred={empty} drop={drop?.kind}
      above={<>
        {!commandEnabled('send') && <p className="composer-note" role="status">{actions.capabilities.send.kind !== 'available' ? actions.capabilities.send.reason : 'This agent does not accept messages.'}</p>}
        {run && run.kind !== 'ended' && !commandEnabled('cancel') && <p className="composer-note" role="status">{actions.capabilities.cancel.kind !== 'available' ? actions.capabilities.cancel.reason : 'Stopping is unavailable for this agent.'}</p>}
        {drop && <p className="composer-drop-hint" aria-hidden="true">{drop.kind === 'reject' ? drop.reason : image ? `Drop to replace ${image.name}` : 'Drop to attach image'}</p>}
        {image && <div className="composer-image" aria-label="Attached image">
          <span>{image.name} · {imageSize(image.byteLength)}</span>
          <span data-openpane-part="status" role="status">{image.status === 'uploading' ? 'Uploading…' : image.status === 'ready' ? 'Ready' : image.status === 'interrupted' ? 'Upload interrupted' : image.reason}</span>
          {(image.status === 'failed' || image.status === 'interrupted') && <button data-openpane-part="button" type="button" disabled={!enabled}
            onClick={() => imageAction(() => active.store.retryImage())}>Retry</button>}
          <button data-openpane-part="button" type="button" className="composer-image-remove" aria-label="Remove" title="Remove image" disabled={Boolean(storageFailure)}
            onClick={() => { if (intaking.current?.store === active.store) { intaking.current.cancel.abort(); intaking.current = null; } imageAction(() => active.store.removeImage()); }}><svg viewBox="0 0 12 12" aria-hidden="true"><path d="m3 3 6 6M9 3 3 9" /></svg></button>
        </div>}
        {image && !acceptsImages && <p className="composer-note">{active.agent.imageInput.kind === 'unsupported' ? active.agent.imageInput.reason : 'This agent cannot receive images.'} Remove the image to send.</p>}
        {imageError?.store === active.store && <p className="composer-note" role="alert">{imageError.message}</p>}
      </>}
      below={editor.kind === 'failed' && <p role={storageFailure ? 'note' : 'alert'}>Draft not saved. {storageFailure ? 'Copy your text before reloading.' : editor.message}</p>}
      leading={acceptsImages && <>
        <input data-openpane-part="input" ref={imageInput} type="file" accept="image/png,image/jpeg" aria-label="Image file" hidden onChange={event => {
          const file = event.target.files?.[0];
          event.target.value = '';
          if (file) attach([file]);
        }} />
        <button data-openpane-part="button" type="button" className="composer-setting composer-add" aria-label={image ? 'Replace image' : 'Add image'} title={blocked ?? 'Add image, or drop a PNG or JPEG'}
          disabled={Boolean(blocked)} onClick={() => imageInput.current?.click()}><svg viewBox="0 0 16 16" aria-hidden="true"><path d="M8 3v10M3 8h10" /></svg></button>
      </>}
      controls={composerControls?.(enabled && editor.kind === 'saved' && !responding)}
      actions={run && run.kind !== 'ended' && !concluded && <button data-openpane-part="button" data-openpane-role="stop" type="button" className="composer-setting" disabled={!connected || !commandEnabled('cancel') || stopping} onClick={stop}>{stopping ? 'Stopping…' : 'Stop'}</button>} />
    <CommandRecovery view={view} actions={actions} enabled={enabled} canRetry={available} retry={id => active.store.retry(id)} />
  </section></ThemeProvider>;
}

const storeKeys = new WeakMap<OpenConversation['store'], number>();
let nextStoreKey = 0;
/** Editor and interaction state belong to one store, even when an embed reuses this component. */
export function ConversationView(props: import('react').ComponentProps<typeof ConversationViewContent>) {
  let key = storeKeys.get(props.active.store);
  if (key === undefined) { key = ++nextStoreKey; storeKeys.set(props.active.store, key); }
  return <ConversationViewContent key={key} {...props} />;
}
