import { randomUUID } from 'node:crypto';
import { canonicalJson, experienceSchema, EXPERIENCE_STYLE_DISCOVERY, HOME_PANE_KINDS, EXPERIENCE_DENSITIES, EXPERIENCE_TRANSCRIPTS } from '@openpane/core';
import type { ConversationScope, DeliveryEnvelope, DisplaySubscription, ExperienceBundle, UiAppearance, UiOperationIdentity, WindowContext } from '@openpane/core';
import { deliveryIdentity } from '@openpane/shell';
import type { ShellContext, ShellUiClientSnapshot, ShellUiContext } from '@openpane/shell';
import type { ShellOperationResult, ShellUiState } from '@openpane/shell-server';
import { openUiShell } from './ui-shell.js';

export type LocalUiShell = Awaited<ReturnType<typeof openUiShell>>;
export interface UiWakeToken { readonly instance: string; readonly counter: number }
const appearance = (hash: string | null): UiAppearance => hash === null ? { kind: 'builtin' } : { kind: 'experience', digest: hash };
const envelope = (result: NonNullable<ShellOperationResult['delivery']>): DeliveryEnvelope => ({ requestId: result.requestId, selectionRevision: result.selectionRevision, deliveryGeneration: result.deliveryGeneration, digest: result.digest });

/** Transport projection only. All mutable UI state belongs to shell.service;
 * this nonce/counter is an observation hint and never a revision authority. */
export class UiService {
  private readonly instance = randomUUID();
  private counter = 0;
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
      selection: this.selection(state), capabilities: ['experiences-v2', 'display-a2ui-v1'], fault: null };
  }
  schema() { return { manifest: experienceSchema, ...EXPERIENCE_STYLE_DISCOVERY, panes: HOME_PANE_KINDS, density: EXPERIENCE_DENSITIES, transcript: EXPERIENCE_TRANSCRIPTS }; }
  listTargets(after: string | null) { return this.targets(after); }
  bundle(digest: string) { return this.shell.service.readExperienceBundle(this.shell.profile, digest); }
  async apply(context: ShellContext, requestId: string, expectedRevision: number, bundle: ExperienceBundle) {
    return this.mutation(() => this.shell.service.select({ identity: this.identity(context, requestId), expectedSequence: expectedRevision,
      candidate: { ...this.shell.fixed.candidate, experience: bundle, experienceHash: bundle.digest, contents: [] } }));
  }
  refresh(context: ShellContext, requestId: string, expectedRevision: number) {
    return this.mutation(() => this.shell.service.refresh({ identity: this.identity(context, requestId), expectedSequence: expectedRevision }));
  }
  restore(context: ShellContext, requestId: string, expectedRevision: number, expectedRecoveryGeneration: number) {
    return this.mutation(() => this.shell.service.restoreBuiltin({ identity: this.identity(context, requestId), expectedSequence: expectedRevision, expectedBuiltinRecoveryGeneration: expectedRecoveryGeneration }));
  }
  status(context: ShellContext, requestId: string) { return this.shell.service.status(this.identity(context, requestId)); }
  prune(context: ShellContext, requestId: string, keep: number) { return this.mutation(() => this.shell.service.prune({ identity: this.identity(context, requestId), keep })); }
  compact(expectedEpoch: number, abandonWaits: boolean) { return this.mutation(() => this.shell.service.compact({ profile: this.shell.profile, expectedRequestEpoch: expectedEpoch, abandonWaits })); }
  async present(authority: ShellContext, context: WindowContext, visible: boolean, presenceSequence: number, nativePlacement: boolean, display: DisplaySubscription | null) {
    const verified = this.shell.loader.context(authority);
    await this.shell.service.present({ profile: this.shell.profile, recoveryEpoch: verified.revision.recoveryEpoch, documentId: context.documentIncarnation,
      incarnation: context.documentIncarnation, context, visible, presenceSequence, nativePlacement, display, placement: null });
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
  readDisplay(context: ShellContext, subscription: DisplaySubscription) {
    const verified = this.shell.loader.context(context);
    return this.shell.service.readDisplay(this.shell.profile, verified.revision.recoveryEpoch, subscription);
  }
  async snapshot(session: string): Promise<ShellUiClientSnapshot> {
    const state = await this.shell.service.readUiState(this.shell.profile);
    const bundle = state.context.revision.experienceHash === null ? null : await this.bundle(state.context.revision.experienceHash);
    const pending = state.deliveries.find(receipt => receipt.participants.some(participant => participant.visual.kind === 'pending' &&
      (participant.slot.kind === 'document' ? participant.slot.context.documentIncarnation === session : participant.slot.resolved?.documentIncarnation === session)));
    return { version: 1, context: state.context, change: this.counter, selection: this.selection(state), fault: null,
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
  async close(): Promise<void> { if (this.closed) return; this.closed = true; this.wake(); await this.shell.close(); }
}
