import { randomUUID } from 'node:crypto';
import { canonicalJson, DISPLAY_PAGE_LIMITS, experienceSchema, EXPERIENCE_STYLE_DISCOVERY, HOME_PANE_KINDS, EXPERIENCE_DENSITIES, EXPERIENCE_TRANSCRIPTS } from '@openpane/core';
import type { ConversationScope, DisplayDelivery, DeliveryEnvelope, DisplaySubscription, ExperienceBundle, UiAppearance, UiOperationIdentity, WindowContext } from '@openpane/core';
import { deliveryIdentity } from '@openpane/shell';
import type { ShellContext, ShellUiClientSnapshot, ShellUiContext } from '@openpane/shell';
import type { ShellOperationResult, ShellUiState } from '@openpane/shell-server';
import { ShellRefusal, ShellUnavailable, receiptStatus } from '@openpane/shell-server';
import { A2UI_CATALOG_ID, a2uiLimits, a2uiDocuments } from '@openpane/core/a2ui';
import type { UiAuthorizedRequest } from './ui-protocol.js';
import { UiRefusal } from './ui-protocol.js';
import { openUiShell } from './ui-shell.js';

export type LocalUiShell = Awaited<ReturnType<typeof openUiShell>>;
export interface UiWakeToken { readonly instance: string; readonly counter: number }
const appearance = (hash: string | null): UiAppearance => hash === null ? { kind: 'builtin' } : { kind: 'experience', digest: hash };
const envelope = (result: NonNullable<ShellOperationResult['delivery']>): DeliveryEnvelope => ({ identity: result.identity, requestId: result.requestId, selectionRevision: result.selectionRevision, deliveryGeneration: result.deliveryGeneration, digest: result.digest });

/** Transport projection only. All mutable UI state belongs to shell.service;
 * this nonce/counter is an observation hint and never a revision authority. */
export class UiService {
  private readonly instance = randomUUID();
  private counter = 0;
  private relayOffset = 0;
  private cachedBundle: ExperienceBundle | null = null;
  private closed = false;
  private readonly listeners = new Set<() => void>();
  constructor(readonly shell: LocalUiShell, private readonly targets: (after: string | null) => unknown) {}
  private wake(): void { this.counter++; for (const listener of this.listeners) listener(); }
  wakeToken(): UiWakeToken { return { instance: this.instance, counter: this.counter }; }
  private async mutation<T>(run: () => Promise<T>): Promise<T> {
    if (this.closed) throw new Error('UI service is closed');
    const result = await run(); this.wake(); return result;
  }
  identity(context: ShellContext, operationId: string): UiOperationIdentity {
    const verified = this.shell.loader.context(context);
    return { installationId: verified.revision.installationId, profileId: verified.revision.profileId, recoveryEpoch: verified.revision.recoveryEpoch, operationId };
  }
  private selection(state: ShellUiState) {
    return { revision: state.context.revision.sequence, deliveryGeneration: state.context.cursor.deliveryGeneration,
      selected: appearance(state.context.revision.experienceHash), previousHealthy: appearance(state.previousHealthy.experienceHash) };
  }
  async context(): Promise<ShellUiContext> {
    const state = await this.shell.service.readUiState(this.shell.profile);
    return { version: 1, context: state.context, hostId: state.context.revision.installationId, profileId: state.context.revision.profileId,
      requestEpoch: state.requestEpoch, recoveryGeneration: state.builtinRecoveryGeneration, revision: state.context.revision.sequence,
      selection: this.selection(state), capabilities: ['experiences-v2', 'display-a2ui-v1'], fault: state.fault };
  }
  schema() { return { manifest: experienceSchema, ...EXPERIENCE_STYLE_DISCOVERY, panes: HOME_PANE_KINDS, density: EXPERIENCE_DENSITIES, transcript: EXPERIENCE_TRANSCRIPTS }; }
  listTargets(after: string | null) { return this.targets(after); }
  bundle(digest: string) { return this.shell.service.readExperienceBundle(this.shell.profile, digest); }
  async apply(context: ShellContext, requestId: string, expectedRevision: number, bundle: ExperienceBundle) {
    return this.mutation(() => this.shell.service.select({ identity: this.identity(context, requestId), expectedSequence: expectedRevision,
      candidate: { ...this.shell.fixed.candidate, experience: bundle, experienceHash: bundle.digest, contents: [] } })).then(result => { this.cachedBundle = bundle; return result; });
  }
  refresh(context: ShellContext, requestId: string, expectedRevision: number) {
    return this.mutation(() => this.shell.service.refresh({ identity: this.identity(context, requestId), expectedSequence: expectedRevision }));
  }
  restore(context: ShellContext, requestId: string, expectedRevision: number, expectedRecoveryGeneration: number) {
    return this.mutation(() => this.shell.service.restoreBuiltin({ identity: this.identity(context, requestId), expectedSequence: expectedRevision, expectedBuiltinRecoveryGeneration: expectedRecoveryGeneration }));
  }
  status(context: ShellContext, requestId: string) { return this.shell.service.status(this.identity(context, requestId)); }
  prune(context: ShellContext, requestId: string, keep: number) { return this.mutation(() => this.shell.service.prune({ identity: this.identity(context, requestId), keep })); }
  compact(expectedRecoveryEpoch: number, expectedEpoch: number, abandonWaits: boolean) { return this.mutation(() => this.shell.service.compact({ expectedRecoveryEpoch, profile: this.shell.profile, expectedRequestEpoch: expectedEpoch, abandonWaits })).then(result => ({ previousEpoch: expectedEpoch, epoch: result.requestEpoch, abandonedWaits: abandonWaits, retained: 'Drafts, current surfaces and tombstones, action reservations, native intents and the reserved recovery replay are retained' })); }
  async present(authority: ShellContext, context: WindowContext, visible: boolean, presenceSequence: number, nativePlacement: boolean, display: DisplaySubscription | null, liveChildren: readonly string[] = []) {
    const verified = this.shell.loader.context(authority);
    await this.shell.service.present({ profile: this.shell.profile, recoveryEpoch: verified.revision.recoveryEpoch, documentId: context.documentIncarnation,
      incarnation: context.documentIncarnation, context, visible, presenceSequence, nativePlacement, display, liveChildren, placement: null });
  }
  recordPaint(context: ShellContext, session: string) {
    return this.mutation(() => this.shell.service.recordPaint({ context: this.shell.loader.context(context), documentId: session, incarnation: session }));
  }
  acknowledge(context: ShellContext, session: string, visual: 'painted' | 'failed') {
    const verified = this.shell.loader.context(context);
    return this.mutation(() => this.shell.service.acknowledge({ ...deliveryIdentity(verified), documentId: session, incarnation: session, visual, placement: 'inline' }));
  }
  publishDisplay(context: ShellContext, request: { readonly publicationId: string; readonly scope: ConversationScope; readonly expectedRevision: number; readonly operations: readonly import('@openpane/core/a2ui').A2uiMessage[] }) {
    return this.mutation(() => this.shell.service.publishDisplay({ identity: this.identity(context, request.publicationId), scope: request.scope, expectedRevision: request.expectedRevision, operations: request.operations }));
  }
  readDisplay(context: ShellContext, subscription: DisplaySubscription, limits?: { readonly items?: number; readonly bytes?: number }) {
    const verified = this.shell.loader.context(context);
    return this.shell.service.readDisplay(this.shell.profile, verified.revision.recoveryEpoch, subscription, limits);
  }
  private async displayDelivery(context: ShellContext, subscription: DisplaySubscription, limits?: { readonly items: number; readonly bytes: number }, defer = false): Promise<DisplayDelivery | null> {
    try { return { kind: 'page', page: await this.readDisplay(context, subscription, limits) }; }
    catch (error) {
      if (error instanceof ShellRefusal) {
        if (error.reason !== 'limit') throw error;
        if (defer) return null;
      }
      // Corrupt publications stay unavailable within their own conversation.
      // Infrastructure and admission failures must reach the caller.
      if (error instanceof ShellUnavailable && !/Stored (publication|surface|receipt|display head)/.test(error.message)) throw error;
      return { identity: subscription.identity, kind: 'unavailable', scope: subscription.scope, subscriptionId: subscription.subscriptionId, from: subscription.cursor, reason: 'Conversation display is unavailable; retry this subscription.' }; }
  }
  async snapshot(session: string): Promise<ShellUiClientSnapshot> {
    const state = await this.shell.service.readUiState(this.shell.profile);
    const hash = state.context.revision.experienceHash;
    const bundle = hash === null ? null : this.cachedBundle?.digest === hash ? this.cachedBundle : await this.bundle(hash);
    this.cachedBundle = bundle;
    const pending = state.deliveries.find(receipt => receipt.participants.some(participant => participant.visual.kind === 'pending' &&
      (participant.slot.kind === 'document' ? participant.slot.context.documentIncarnation === session : participant.slot.resolved?.documentIncarnation === session)));
    return { version: 1, requestEpoch: state.requestEpoch, recoveryGeneration: state.builtinRecoveryGeneration, context: state.context, wakeToken: this.wakeToken(), selection: this.selection(state), fault: state.fault,
      bundle: bundle === null ? null : { manifest: bundle.manifest, digest: bundle.digest }, envelope: pending ? envelope(pending) : null,
      transitions: state.deliveries.flatMap(receipt => receipt.participants.flatMap(participant => participant.slot.kind === 'transition' &&
        participant.slot.source.documentIncarnation === session && participant.placement.kind === 'pending' ? [{ envelope: envelope(receipt), slot: participant.slot }] : [])), display: null };
  }
  async wait(afterContext: ShellContext | null, token: UiWakeToken | null, waitMs: number): Promise<void> {
    const after = afterContext === null ? null : this.shell.loader.context(afterContext);
    const current = await this.shell.service.context(this.shell.profile);
    if (this.closed || after === null || canonicalJson(current) !== canonicalJson(after) || token?.instance !== this.instance || token.counter !== this.counter || waitMs === 0) return;
    await new Promise<void>(resolve => {
      const finish = () => { clearTimeout(timer); this.listeners.delete(finish); resolve(); };
      const timer = setTimeout(finish, waitMs); this.listeners.add(finish);
      if (this.closed || token.counter !== this.counter) finish();
    });
  }
  async displayAction(request: import('@openpane/core').A2uiActionRequest, conversation: import('@openpane/shell-server').ShellConversationPort) {
    const result = await this.shell.service.action({ identity: request.identity, componentId: request.componentId, value: request.value,
      documentId: request.windowId, incarnation: request.windowId, subscriptionId: request.subscriptionId }, conversation);
    if (!result.action) throw new Error('Action result is missing');
    return result.action;
  }
  async execute(request: UiAuthorizedRequest): Promise<unknown> {
    if (this.closed) throw new UiRefusal('unavailable', 'UI service is closed');
    if (request.op === 'context') return this.context();
    if (request.op === 'schema') return this.schema();
    if (request.op === 'targets') return this.listTargets(request.after);
    if (request.op === 'display-schema') return { version: '1.0', catalogId: A2UI_CATALOG_ID, scope: 'Exact ConversationScope from the turn or targets', limits: a2uiLimits, ...a2uiDocuments };
    if (!request.authority) throw new UiRefusal('invalid-input', 'Supply the original signed authority');
    const authority = this.shell.loader.context(request.authority);
    if ('envelope' in request && canonicalJson(request.envelope.identity) !== canonicalJson(deliveryIdentity(authority))) throw new UiRefusal('conflict', 'Delivery envelope differs from signed context');
    const result = (value: ShellOperationResult) => value.delivery ? { receipt: value.delivery, outcome: receiptStatus(value.delivery), context: value.context } : value;
    switch (request.op) {
      case 'apply': return result(await this.apply(authority, request.requestId, request.expectedRevision, request.bundle));
      case 'refresh': return result(await this.refresh(authority, request.requestId, request.expectedRevision));
      case 'restore':
        if (request.expectedContext && (request.expectedContext.hostId !== authority.revision.installationId || request.expectedContext.profileId !== authority.revision.profileId)) throw new UiRefusal('wrong-host', 'Appearance recovery belongs to a different host profile');
        return result(await this.restore(authority, request.requestId, request.expectedRevision, request.expectedRecoveryGeneration));
      case 'status': return result(await this.status(authority, request.requestId));
      case 'prune': return { removed: (await this.prune(authority, request.requestId, request.keep)).removed };
      case 'compact': return this.compact(authority.revision.recoveryEpoch, request.expectedEpoch, request.abandonWaits === true);
      case 'display-publish': return this.publishDisplay(authority, request);
      case 'display-remove': return this.publishDisplay(authority, { ...request, operations: [{ version: '1.0', deleteSurface: { surfaceId: request.surfaceId } }] });
      case 'display-status': return this.shell.service.displayStatus(this.identity(authority, request.publicationId), request.scope);
      case 'display-list': return this.readDisplay(authority, request.subscription);
      case 'paint': {
        if (request.deliveryGeneration !== authority.cursor.deliveryGeneration || request.selectionRevision !== authority.revision.sequence || request.digest !== authority.revision.experienceHash) throw new UiRefusal('conflict', 'Paint projection differs from signed context');
        await this.recordPaint(authority, request.session); return { observed: true };
      }
      case 'ack': {
        if (request.envelope.deliveryGeneration !== authority.cursor.deliveryGeneration || request.envelope.selectionRevision !== authority.revision.sequence || request.envelope.digest !== authority.revision.experienceHash) throw new UiRefusal('conflict', 'Acknowledgement projection differs from signed context');
        const state = await this.shell.service.readUiState(this.shell.profile);
        if (!state.deliveries.some(delivery => delivery.requestId === request.envelope.requestId)) throw new UiRefusal('conflict', 'Unknown or superseded acknowledgement operation');
        const admitted = await this.acknowledge(authority, request.session, request.result.kind === 'rendered' ? 'painted' : 'failed');
        if (admitted.receipt.identity.operationId !== request.envelope.requestId) throw new UiRefusal('conflict', 'Unknown or superseded acknowledgement operation');
        return result(admitted);
      }
      case 'placement-reserve': case 'placement-idle': case 'placement-failed': {
        const placement = { context: authority, documentId: request.session, incarnation: request.session, operationId: request.envelope.requestId, transitionId: request.transitionId };
        return result(await this.mutation(() => request.op === 'placement-reserve' ? this.shell.service.reservePlacement({ ...placement, target: request.target }) : request.op === 'placement-idle' ? this.shell.service.idlePlacement(placement) : this.shell.service.failPlacement({ ...placement, reason: request.reason })));
      }
      case 'state': {
        await this.present(authority, request.context, request.visible, request.presenceSequence, request.nativePlacement === true, request.display ?? null, request.liveChildren ?? []);
        await this.wait(request.afterContext, request.wakeToken, request.waitMs);
        const snapshot = await this.snapshot(request.context.documentIncarnation);
        return { ...snapshot, display: request.display && request.visible ? await this.displayDelivery(snapshot.context, request.display) : null };
      }
      case 'relay': {
        const childrenRequest = request.children.map(child => {
          const display = child.display, prior = display?.identity;
          return prior && prior.installationId === authority.revision.installationId && prior.profileId === authority.revision.profileId && prior.recoveryEpoch < authority.revision.recoveryEpoch
            ? { ...child, display: null } : child;
        });
        const relayed = await this.mutation(() => this.shell.service.relay({ main: { profile: this.shell.profile, recoveryEpoch: authority.revision.recoveryEpoch, documentId: request.main.documentIncarnation, incarnation: request.main.documentIncarnation, context: request.main },
          children: childrenRequest.map(child => ({ profile: this.shell.profile, recoveryEpoch: authority.revision.recoveryEpoch, documentId: child.context.documentIncarnation, incarnation: child.context.documentIncarnation,
            context: child.context, visible: child.visible, presenceSequence: child.presenceSequence, nativePlacement: false, placement: child.placement ?? null, display: child.display ?? null })), departed: request.departed }));
        const children: { incarnation: string; envelope: DeliveryEnvelope | null; display: DisplayDelivery | null }[] = [];
        let remainingBytes: number = DISPLAY_PAGE_LIMITS.bytes, remainingItems: number = DISPLAY_PAGE_LIMITS.items;
        const count = childrenRequest.length, offset = count ? this.relayOffset++ % count : 0;
        for (let index = 0; index < count; index++) {
          const childIndex = (index + offset) % count, child = childrenRequest[childIndex]!;
          const snapshot = await this.snapshot(child.context.documentIncarnation);
          const display = child.display && child.visible ? await this.displayDelivery(relayed.context, child.display, { items: remainingItems, bytes: remainingBytes }, index > 0) : null;
          if (display?.kind === 'page') {
            remainingBytes = Math.max(0, remainingBytes - Buffer.byteLength(JSON.stringify(display)));
            const page = display.page;
            remainingItems -= page.kind === 'snapshot' ? page.publications.length : page.kind === 'changes' ? page.changes.length : 0;
          }
          children[childIndex] = { incarnation: child.context.documentIncarnation, envelope: snapshot.envelope, display };
        }
        const latest = await this.shell.service.readUiState(this.shell.profile);
        return { context: latest.context, selection: this.selection(latest), children };
      }
    }
  }
  async close(): Promise<void> { if (this.closed) return; this.closed = true; this.wake(); await this.shell.close(); }
}
