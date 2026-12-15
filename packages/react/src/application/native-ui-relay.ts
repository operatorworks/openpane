import { deliveryIdentity, parseShellUiClientSnapshot } from '@openpane/shell';
import type { ShellContext, ShellContextVerifier } from '@openpane/shell';
import type { ShellUiClientSnapshot as UiClientSnapshot } from '@openpane/shell';
import { validatedDelivery, matchesValidatedDelivery, sameDelivery, sameFailureDelivery } from './ui-connection.js';
import { canonicalJson, parseDelivery, parseUiSelection, parseWindowContext, parseDisplaySubscription, parseDisplayReply, sameScope } from '@openpane/core';
import type { ConversationScope, DisplaySubscription, DeliveryEnvelope, WindowContext } from '@openpane/core';
import { count, hex, identifier, record } from '@openpane/core/decode';
import type { NativeUiRelayPort, UiConnectionSnapshot, UiTransport } from './ui-connection.js';
import { DisplayClient, displayPageNeedsFollowUp, NO_DISPLAY } from './display-client.js';
import { type DesktopWindowPort } from './window-context.js';
import type { UiRecoveryHost } from './ui-recovery.js';

function nativeChildren(value: unknown, main: WindowContext): readonly { readonly context: WindowContext; readonly visible: boolean; readonly presenceSequence: number; readonly display: DisplaySubscription | null; readonly placement: { readonly nativeTransitionId: string; readonly bindingRevision: number } | null }[] {
  if (!Array.isArray(value) || value.length > 32) throw new Error('Invalid native child presence');
  return value.map(value => {
    const child = record(value, ['context', 'visible', 'presenceSequence', 'placement', 'display']), context = parseWindowContext(child.context);
    if (context.role !== 'chat' || context.brokerInstance !== main.brokerInstance || context.hostId !== main.hostId || context.profileId !== main.profileId || typeof child.visible !== 'boolean') throw new Error('Foreign native child presence');
    const placement = child.placement === null ? null : record(child.placement, ['nativeTransitionId', 'bindingRevision']);
    const bindingRevision = placement === null ? null : count(placement.bindingRevision);
    if (bindingRevision === 0) throw new Error('Invalid native placement revision');
    const display = child.display === null ? null : parseDisplaySubscription(child.display);
    if (display && !sameScope(display.scope, context.scope)) throw new Error('Foreign native display subscription');
    return { context, display, visible: child.visible, presenceSequence: count(child.presenceSequence), placement: placement === null || bindingRevision === null ? null : { nativeTransitionId: identifier(placement.nativeTransitionId, 200), bindingRevision } };
  });
}
function paintedReport(value: unknown, verify: ShellContextVerifier): {
  readonly authority: ShellContext;
  readonly kind: 'rendered' | 'failed'; readonly deliveryGeneration: number; readonly selectionRevision: number; readonly digest: string | null;
  readonly envelope: DeliveryEnvelope | null; readonly reason: string | null;
} {
  const input = record(value, ['authority', 'kind', 'deliveryGeneration', 'selectionRevision', 'digest', 'envelope', 'reason']);
  if (input.kind !== 'rendered' && input.kind !== 'failed') throw new Error('Invalid child appearance report');
  if (input.kind === 'rendered' && input.reason !== null) throw new Error('Unexpected child paint failure');
  const envelope = input.envelope === null ? null : parseDelivery(input.envelope);
  const deliveryGeneration = count(input.deliveryGeneration), selectionRevision = count(input.selectionRevision), digest = input.digest === null ? null : hex(input.digest, 64);
  if (envelope && (envelope.deliveryGeneration !== deliveryGeneration || envelope.selectionRevision !== selectionRevision || envelope.digest !== digest)) throw new Error('Child report envelope mismatch');
  const authority = verify(input.authority);
  if (envelope && canonicalJson(envelope.identity) !== canonicalJson(deliveryIdentity(authority))) throw new Error('Child report authority differs from envelope');
  return { authority, kind: input.kind, deliveryGeneration, selectionRevision, digest, envelope, reason: input.reason === null ? null : identifier(input.reason, 500) };
}

export class NativeMainUiRelay implements NativeUiRelayPort {
  private previousChildren = new Set<string>();
  constructor(private readonly port: DesktopWindowPort, private readonly verification: () => Promise<ShellContextVerifier> = async () => { throw new Error('Trusted UI verifier is unavailable'); }) {}
  async liveChildren(main: WindowContext): Promise<readonly string[]> {
    const drained = record(await this.port.request({ kind: 'drain-ui' }), ['children', 'reports', 'localBuiltin']);
    return nativeChildren(drained.children, main).map(child => child.context.documentIncarnation);
  }
  async publish(snapshot: UiClientSnapshot, main: WindowContext, post: (request: unknown) => Promise<unknown>): Promise<boolean> {
    const drained = record(await this.port.request({ kind: 'drain-ui' }), ['children', 'reports', 'localBuiltin']);
    const children = nativeChildren(drained.children, main);
    const live = new Set(children.map(child => child.context.documentIncarnation));
    const departed = [...this.previousChildren].filter(id => !live.has(id));
    const reply = record(await post({ op: 'relay', authority: snapshot.context, main, children, departed }), ['context', 'selection', 'children']);
    const authority = (await this.verification())(reply.context);
    const selection = parseUiSelection(reply.selection);
    if (canonicalJson(authority) !== canonicalJson(snapshot.context)) return true;
    if (!Array.isArray(reply.children) || reply.children.length !== children.length) throw new Error('Invalid scoped UI relay state');
    const scoped = reply.children.map(value => {
      const child = record(value, ['incarnation', 'envelope', 'display']), incarnation = identifier(child.incarnation, 200);
      if (!live.has(incarnation)) throw new Error('Unregistered scoped UI state');
      const expected = children.find(child => child.context.documentIncarnation === incarnation)?.display ?? null;
      const display = child.display === null ? null : parseDisplayReply(child.display, expected);
      const identity = display?.kind === 'page' ? display.page : display;
      if (identity && (!expected || !sameScope(identity.scope, expected.scope) || identity.subscriptionId !== expected.subscriptionId)) throw new Error('Foreign native display delivery');
      return { incarnation, envelope: child.envelope === null ? null : parseDelivery(child.envelope), display };
    });
    this.previousChildren = live;
    if (selection.deliveryGeneration !== snapshot.selection.deliveryGeneration || selection.revision !== snapshot.selection.revision || (selection.selected.kind === 'experience' ? selection.selected.digest : null) !== (snapshot.bundle?.digest ?? null)) return true;
    if (scoped.some(child => child.envelope && (canonicalJson(child.envelope.identity) !== canonicalJson(deliveryIdentity(snapshot.context)) || child.envelope.deliveryGeneration !== snapshot.selection.deliveryGeneration || child.envelope.selectionRevision !== snapshot.selection.revision || child.envelope.digest !== (snapshot.bundle?.digest ?? null)))) return true;
    await this.port.request({ kind: 'publish-ui', snapshot: { ...snapshot, display: null }, children: scoped });
    if (!Array.isArray(drained.reports) || drained.reports.length > 64) throw new Error('Invalid child report queue');
    for (const value of drained.reports) {
      const entry = record(value, ['id', 'context', 'report']), id = identifier(entry.id, 200);
      let context: WindowContext, report: ReturnType<typeof paintedReport>;
      try { context = parseWindowContext(entry.context); report = paintedReport(entry.report, await this.verification()); }
      catch { await this.port.request({ kind: 'confirm-ui', ids: [id] }); continue; }
      if (!live.has(context.documentIncarnation)) { await this.port.request({ kind: 'confirm-ui', ids: [id] }); continue; }
      // Old generations are explicitly retired, never counted as a paint of the current delivery.
      if (report.authority.revision.recoveryEpoch !== snapshot.context.revision.recoveryEpoch || report.deliveryGeneration !== snapshot.selection.deliveryGeneration) { await this.port.request({ kind: 'confirm-ui', ids: [id] }); continue; }
      if (!children.some(child => child.context.documentIncarnation === context.documentIncarnation && child.visible)) continue;
      try {
      if (report.kind === 'rendered') await post({ op: 'paint', authority: report.authority, session: context.documentIncarnation,
        deliveryGeneration: report.deliveryGeneration, selectionRevision: report.selectionRevision, digest: report.digest });
      if (report.envelope) await post({ op: 'ack', authority: report.authority, session: context.documentIncarnation, envelope: report.envelope,
        result: report.kind === 'rendered' ? { kind: 'rendered' } : { kind: 'failed', reason: report.reason ?? 'Appearance failed' } });
      } catch (error) {
        // Compaction may retire a receipt without changing its delivery generation.
        if (!(error instanceof Error && 'code' in error && ['not-found', 'expired', 'conflict'].includes(String(error.code)))) throw error;
      }
      await this.port.request({ kind: 'confirm-ui', ids: [id] });
    }
    return children.some(child => {
      if (!child.visible || !child.display) return false;
      const delivery = scoped.find(value => value.incarnation === child.context.documentIncarnation)?.display;
      if (!delivery) return true;
      if (delivery.kind === 'unavailable') return false;
      return displayPageNeedsFollowUp(delivery.page);
    });
  }
  close(): void {}
}

/** A child reads only its caller-checked native cache. Conversation traffic remains on its normal service connection. */
export class ChildUiConnection implements UiTransport {
  private snapshot: UiConnectionSnapshot = { state: null, diagnostic: null, localBuiltin: false, deliveryContext: null, validatedVisual: { kind: 'none' }, confirmedGeneration: null, displayView: NO_DISPLAY };
  private readonly displayClient = new DisplayClient();
  private readonly listeners = new Set<() => void>();
  private readonly unlisten: (() => void)[] = [];
  private started = false;
  private closed = false;
  private reading = false;
  private requested = false;
  private confirmed: string | null = null;
  private presencePending = false;
  private presenceTask: Promise<void> | null = null;
  private painted: { readonly state: UiClientSnapshot; readonly context: string | null; readonly localBuiltin: boolean } | null = null;
  private restoring: { readonly status: 'pending' | 'failed'; readonly context: string | null; readonly baseline: ShellContext | null } | null = null;
  private failure: { readonly state: UiClientSnapshot; readonly context: string | null; readonly reason: string } | null = null;
  constructor(private readonly port: DesktopWindowPort, private readonly verification: () => Promise<ShellContextVerifier> = async () => { throw new Error('Trusted UI verifier is unavailable'); }) {
    if (port.context.role !== 'chat') throw new Error('A chat UI cache requires a registered child context');
  }
  getSnapshot = (): UiConnectionSnapshot => this.snapshot;
  subscribe = (listener: () => void): (() => void) => { this.listeners.add(listener); return () => this.listeners.delete(listener); };
  private update(patch: Partial<UiConnectionSnapshot>): void {
    if (this.closed) return;
    this.snapshot = { ...this.snapshot, ...patch }; for (const listener of this.listeners) listener();
  }
  start(): void {
    if (this.started) return; this.started = true;
    for (const event of ['openpane-ui-wakeup', 'openpane-ui-cache'] as const) void this.port.listen(event, this.refresh).then(unlisten => { if (this.closed) unlisten(); else { this.unlisten.push(unlisten); this.refresh(); } }, error => this.update({ diagnostic: this.restoreDiagnostic() ?? (error instanceof Error ? error.message : 'Native UI relay unavailable') }));
    document.addEventListener('visibilitychange', this.visibility);
  }
  private visibility = (): void => { void this.presence().then(this.refresh, () => this.update({ diagnostic: this.restoreDiagnostic() ?? 'Native presence could not be confirmed' })); };
  private presence(): Promise<void> {
    this.presencePending = true;
    return this.presenceTask ??= (async () => {
      while (this.presencePending && !this.closed) {
        this.presencePending = false;
        try { await this.port.request({ kind: 'presence', visible: document.visibilityState === 'visible', display: this.displayClient.subscription() }); }
        catch (error) { this.presencePending = true; throw error; }
      }
    })().finally(() => { this.presenceTask = null; });
  }
  selectScope(scope: ConversationScope | null): void {
    if (scope && (this.port.context.role !== 'chat' || !sameScope(scope, this.port.context.reservation.scope))) throw new Error('A child may only read its assigned surfaces');
    if (this.displayClient.select(scope)) { this.update({ displayView: this.displayClient.getSnapshot() }); this.visibility(); }
  }
  refreshDisplay(): void { if (this.displayClient.refresh()) { this.update({ displayView: this.displayClient.getSnapshot() }); this.visibility(); } }
  refresh = (): void => {
    this.requested = true;
    if (this.reading || this.closed) return;
    this.reading = true;
    void (async () => {
      while (this.requested && !this.closed) {
        this.requested = false;
        try {
          const attempt = this.restoring;
          const value = record(await this.port.request({ kind: 'read-ui' }), ['state', 'localBuiltin', 'recoveryFloor', 'context']);
          if (attempt !== this.restoring) { this.requested = true; continue; }
          if (typeof value.localBuiltin !== 'boolean') throw new Error('Invalid native recovery state');
          const recoveryFloor = value.recoveryFloor === null ? null : record(value.recoveryFloor, ['recoveryEpoch', 'deliveryGeneration']);
          if (recoveryFloor) { count(recoveryFloor.recoveryEpoch); count(recoveryFloor.deliveryGeneration); }
          const state = value.state === null ? null : parseShellUiClientSnapshot(value.state, await this.verification());
          let deliveryContext = this.snapshot.deliveryContext, profileChanged = false;
          if (value.context !== null) {
            const context = parseWindowContext(value.context);
            if (context.role !== 'chat' || context.documentIncarnation !== this.port.context.documentIncarnation || context.viewId !== this.port.context.viewId) throw new Error('Native relay changed window identity');
            deliveryContext = JSON.stringify(context);
            if (state && (context.profileId !== state.context.revision.profileId || context.hostId !== state.context.revision.installationId)) throw new Error('Native document differs from signed UI authority');
          }
          if (state) profileChanged = this.displayClient.profile(state.context.revision.profileId, state.context.revision.installationId, state.context.revision.recoveryEpoch);
          const priorEpoch = this.snapshot.state?.context.revision.recoveryEpoch;
          if (state && priorEpoch !== undefined && state.context.revision.recoveryEpoch < priorEpoch) throw new Error('Stale native UI authority');
          const epochAdvanced = state !== null && priorEpoch !== undefined && state.context.revision.recoveryEpoch > priorEpoch;
          if (epochAdvanced) { this.confirmed = null; this.painted = null; this.failure = null; this.restoring = null; }
          if (state && recoveryFloor && (state.context.revision.recoveryEpoch < count(recoveryFloor.recoveryEpoch) || state.context.revision.recoveryEpoch === recoveryFloor.recoveryEpoch && state.selection.deliveryGeneration < count(recoveryFloor.deliveryGeneration))) throw new Error('Stale native UI recovery floor');
          const advanced = this.displayClient.accept(state?.display ?? null);
          const matches = (saved: { readonly state: UiClientSnapshot; readonly context: string | null }) => this.current(saved.state, saved.context, { state, deliveryContext });
          if (this.failure && (this.failure.context !== deliveryContext || !state || !sameFailureDelivery(this.failure.state, state))) this.failure = null;
          let validation: Partial<UiConnectionSnapshot> = epochAdvanced ? { validatedVisual: { kind: 'none' } as const, confirmedGeneration: null } : {};
          if (this.painted && !matches(this.painted)) {
            this.painted = null; this.confirmed = null;
            validation = { validatedVisual: this.snapshot.validatedVisual.kind === 'local-builtin' ? this.snapshot.validatedVisual : { kind: 'none' } as const, confirmedGeneration: null };
          }
          if (this.restoring?.status === 'failed' && this.restoring.baseline !== null && !value.localBuiltin && state?.selection.selected.kind === 'builtin' && (state.context.revision.recoveryEpoch > this.restoring.baseline.revision.recoveryEpoch || state.context.revision.recoveryEpoch === this.restoring.baseline.revision.recoveryEpoch && state.selection.deliveryGeneration > Math.max(this.restoring.baseline.cursor.deliveryGeneration, recoveryFloor && recoveryFloor.recoveryEpoch === state.context.revision.recoveryEpoch ? count(recoveryFloor.deliveryGeneration) : 0))) this.restoring = null;
          this.update({ state, deliveryContext, displayView: this.displayClient.getSnapshot(), localBuiltin: value.localBuiltin || this.restoring !== null,
            diagnostic: this.restoreDiagnostic() ?? state?.fault ?? null, ...validation });
          if (profileChanged || advanced || this.presencePending) await this.presence();
          const reportError = (error: unknown) => this.update({
            diagnostic: this.restoreDiagnostic() ?? (error instanceof Error ? error.message : 'Appearance report unavailable'),
          });
          if (this.failure && document.visibilityState === 'visible') await this.reportFailure().catch(reportError);
          const painted = this.painted;
          if (state && painted && document.visibilityState === 'visible') await this.rendered(state, painted.localBuiltin, painted.context).catch(reportError);
        } catch (error) { this.displayClient.disconnected(); this.update({ displayView: this.displayClient.getSnapshot(), diagnostic: this.restoreDiagnostic() ?? (error instanceof Error ? error.message : 'Native UI relay unavailable') }); }
      }
      this.reading = false;
    })();
  };
  private async report(state: UiClientSnapshot, reason: string | null): Promise<void> {
    if (this.snapshot.localBuiltin && state.selection.selected.kind !== 'builtin') return;
    await this.port.request({ kind: 'report-ui', report: { authority: state.context, kind: reason === null ? 'rendered' : 'failed', deliveryGeneration: state.selection.deliveryGeneration,
      selectionRevision: state.selection.revision, digest: state.bundle?.digest ?? null, envelope: state.envelope, reason } });
  }
  private current(state: UiClientSnapshot, context: string | null, incoming: Pick<UiConnectionSnapshot, 'state' | 'deliveryContext'> = this.snapshot): boolean {
    return context === incoming.deliveryContext && incoming.state !== null && sameDelivery(state, incoming.state);
  }
  async rendered(state: UiClientSnapshot | null, localBuiltin = false, context = this.snapshot.deliveryContext): Promise<void> {
    if (context !== this.snapshot.deliveryContext || state && !this.current(state, context)) return;
    if (localBuiltin) {
      if (!this.painted?.localBuiltin) { this.painted = null; this.confirmed = null; this.update({ confirmedGeneration: null }); }
      this.update({ validatedVisual: { kind: 'local-builtin' } });
    }
    if (!state || this.snapshot.localBuiltin && state.selection.selected.kind !== 'builtin' || !localBuiltin && this.snapshot.localBuiltin) return;
    const painted = { state, context, localBuiltin }; this.painted = painted;
    if (!localBuiltin) this.update({ validatedVisual: validatedDelivery(state, context) });
    const key = JSON.stringify([context, state.context.revision.recoveryEpoch, state.selection.deliveryGeneration, state.selection.revision, state.bundle?.digest, state.envelope?.requestId, localBuiltin]);
    if (this.confirmed === key) return;
    await this.report(state, null);
    if (this.painted !== painted || !this.current(state, context)
      || !(matchesValidatedDelivery(this.snapshot.validatedVisual, state, context)
        || localBuiltin && this.snapshot.localBuiltin && state.selection.selected.kind === 'builtin' && this.snapshot.validatedVisual.kind === 'local-builtin')) return;
    this.confirmed = key; this.update({ confirmedGeneration: state.selection.deliveryGeneration });
  }
  async failed(state: UiClientSnapshot, reason: string, context = this.snapshot.deliveryContext): Promise<void> {
    if (context !== this.snapshot.deliveryContext || !this.snapshot.state || !sameFailureDelivery(state, this.snapshot.state)) return;
    this.confirmed = null;
    this.update({ validatedVisual: { kind: 'none' }, confirmedGeneration: null });
    this.painted = null; this.failure = { state: { ...state, envelope: this.snapshot.state.envelope }, context, reason: reason.slice(0, 500) || 'Appearance failed' };
    await this.reportFailure();
  }
  private async reportFailure(): Promise<void> {
    const failure = this.failure;
    if (!failure || failure.context !== this.snapshot.deliveryContext || !this.snapshot.state || !sameFailureDelivery(failure.state, this.snapshot.state)) return;
    await this.report({ ...failure.state, envelope: this.snapshot.state.envelope }, failure.reason);
    if (this.failure === failure) this.failure = null;
  }
  private restoreDiagnostic(): string | null {
    return this.restoring?.status === 'pending' ? 'Restoring OpenPane appearance. Main will save builtin selection.'
      : this.restoring?.status === 'failed' ? 'OpenPane appearance is visible locally. Saving failed; retry Restore appearance.' : null;
  }
  async restore(expectedHost?: UiRecoveryHost): Promise<void> {
    const host = expectedHost === undefined || this.snapshot.deliveryContext === null ? null : parseWindowContext(JSON.parse(this.snapshot.deliveryContext));
    if (expectedHost && (host?.hostId !== expectedHost.hostId || host.profileId !== expectedHost.profileId)) throw new Error('Appearance recovery belongs to a different host profile');
    this.painted = null; this.failure = null; this.confirmed = null;
    const attempt = { status: 'pending' as const, context: this.snapshot.deliveryContext, baseline: this.snapshot.state?.context ?? null }; this.restoring = attempt;
    this.update({ localBuiltin: true, validatedVisual: this.snapshot.validatedVisual.kind === 'local-builtin' ? this.snapshot.validatedVisual : { kind: 'none' }, confirmedGeneration: null, diagnostic: this.restoreDiagnostic() });
    try {
      await this.port.request({ kind: 'restore-builtin', ...(host ? { expectedContext: { hostId: host.hostId, profileId: host.profileId } } : {}) });
      if (this.restoring === attempt && (attempt.context === null || attempt.context === this.snapshot.deliveryContext)) { this.restoring = null; this.refresh(); }
    } catch {
      if (this.restoring === attempt && (attempt.context === null || attempt.context === this.snapshot.deliveryContext)) { this.restoring = { ...attempt, status: 'failed', baseline: attempt.baseline ?? this.snapshot.state?.context ?? null }; this.update({ diagnostic: this.restoreDiagnostic() }); }
    }
  }
  close(): void {
    this.closed = true;
    for (const unlisten of this.unlisten) unlisten();
    document.removeEventListener('visibilitychange', this.visibility); this.listeners.clear();
  }
}
