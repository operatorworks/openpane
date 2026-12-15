import { canonicalJson, parseUiActionIdentity } from '@openpane/core';
import type { ExperienceBundle, UiProfileIdentity } from '@openpane/core';
import { count, hex } from '@openpane/core/decode';
import { parseAcknowledgement, verifyUiRevision } from '@openpane/shell';
import type { ShellContext } from '@openpane/shell';
import { parseExperienceBundle } from '@openpane/shell/experience';
import type { ShellServer, ShellServerOptions, ShellService, ShellPresenceRequest } from './contracts.js';
import type { ShellProfileRow, ShellSnapshot, ShellTransaction } from './storage.js';
import { ShellRefusal, ShellUnavailable } from './errors.js';
import { digest, identity, next, requestFence, sameProfile, verifyCandidate } from './requests.js';
import { replay, saveContent, select, signedContext } from './selection.js';
import { acknowledge, fence, livePresence, matchingContext, participantDocument, placement, presenceLifetime, resolvesPlacement, updateDelivery } from './delivery.js';
import { reconcileInstalledExecutable, validateStartupContent } from './content-recovery.js';
import { prune } from './retention.js';
import { publish } from './display/service.js';
import { readPage } from './display/pages.js';
import { action } from './display/actions.js';

export async function createShellService(options: ShellServerOptions): Promise<ShellServer> {
  const builtin = verifyCandidate(options.builtin, options.releasePublicKey, options.clock.now());
  if (builtin.experienceHash !== null) throw new TypeError('Builtin must not select an experience');
  for (const limit of Object.values(options.limits)) if (!Number.isSafeInteger(limit) || limit < 1) throw new TypeError('Invalid shell limit');
  let closed = false, watchers = 0;
  const orphanPins = new Map<string, number>();
  const wakeups = new Set<() => void>();
  const wake = () => { for (const listener of wakeups) listener(); };
  async function current(tx: ShellSnapshot, profile: UiProfileIdentity): Promise<ShellProfileRow> {
    const ownership = await options.authority.observeOwnership(profile), row = await tx.profile.get();
    if (!row) throw new ShellUnavailable('Shell profile is not initialized');
    const revision = verifyUiRevision(row.context.revision, options.signer.publicKey);
    if (!sameProfile(row.profile, profile) || !sameProfile(revision, profile) || revision.recoveryEpoch !== ownership.recoveryEpoch) throw new ShellRefusal('stale', 'External authority does not match shell state');
    return row;
  }
  function target(profile: UiProfileIdentity): void {
    if (!sameProfile(profile, options.profile)) throw new ShellRefusal('denied', 'Foreign shell profile');
    if (closed) throw new ShellUnavailable('Shell service is closed');
  }
  async function depart(tx: ShellTransaction, row: ShellProfileRow, documentId: string, incarnation: string): Promise<void> {
    await tx.presence.depart(documentId, incarnation);
    for (const pin of await tx.pins.list(options.limits.pins + 65)) if (pin.owner.startsWith(digest([documentId]) + ':')) await tx.pins.release(pin.owner, pin.hash);
    const deliveries = await tx.deliveries.list(row.context.revision.recoveryEpoch, row.context.cursor.deliveryGeneration);
    let changed = false;
    const updated = deliveries.map(item => {
      const slot = item.participant.slot;
      const owns = participantDocument(item.participant) === incarnation || slot.kind === 'transition' && !slot.resolved && slot.source.documentIncarnation === incarnation;
      if (!owns || item.participant.visual.kind !== 'pending') return item;
      changed = true;
      return { ...item, participant: { ...item.participant, visual: { kind: 'departed' as const }, placement: item.participant.placement.kind === 'pending'
        ? { kind: 'failed' as const, transitionId: item.participant.placement.transitionId, reason: 'Placement document departed' } : item.participant.placement } };
    });
    if (changed) await updateDelivery(tx, row, updated);
  }
  async function write<T>(profile: UiProfileIdentity, operation: string, run: (tx: ShellTransaction, row: ShellProfileRow) => Promise<T>): Promise<T> {
    target(profile); await options.authorization.authorize(profile, operation);
    const result = await options.admission.run(options.profile, () => options.store.transaction(options.profile, async tx => run(tx, await current(tx, options.profile))));
    wake(); return result;
  }
  async function read<T>(profile: UiProfileIdentity, operation: string, run: (tx: ShellSnapshot, row: ShellProfileRow) => Promise<T>): Promise<T> {
    target(profile); await options.authorization.authorize(profile, operation);
    return options.admission.run(options.profile, () => options.store.readSnapshot(options.profile, async tx => run(tx, await current(tx, options.profile))));
  }
  async function reconcileRecovery(profile: UiProfileIdentity): Promise<ShellContext> {
    target(profile);
    return options.recoveryAdmission.reconcile(profile, async ({ marker, tx }) => {
      if (!sameProfile(marker.profile, profile)) throw new ShellRefusal('denied', 'Foreign recovery marker');
      const previous = await tx.profile.get();
      if (previous?.completedRecovery?.restoreId === marker.restoreId && previous.completedRecovery.targetSnapshotDigest === marker.targetSnapshotDigest && previous.context.revision.recoveryEpoch === marker.targetRecoveryEpoch) return previous.context;
      if (previous && previous.context.revision.recoveryEpoch >= marker.targetRecoveryEpoch) throw new ShellRefusal('conflict', 'Recovery marker does not advance authority');
      await saveContent(tx, builtin, options, true);
      const context = signedContext(options, marker.targetRecoveryEpoch, 0, 1, 1, builtin.shellArtifactHash, null);
      const row: ShellProfileRow = { version: 2, profile, context, requestEpoch: next(previous?.requestEpoch ?? 0), builtinRecoveryGeneration: next(previous?.builtinRecoveryGeneration ?? 0),
        compaction: null, retentionFloor: 0, previousHealthy: previous?.healthy ?? context.revision, healthy: previous?.healthy ?? context.revision,
        completedRecovery: { restoreId: marker.restoreId, targetSnapshotDigest: marker.targetSnapshotDigest } };
      if (!await tx.profile.compareAndSet(previous ? fence(previous) : null, row)) throw new ShellRefusal('conflict', 'Recovery profile changed');
      if (previous) await tx.deliveries.retire(previous.context.revision.recoveryEpoch);
      for (const pin of await tx.pins.list(options.limits.pins + 65)) if (pin.recoveryEpoch < marker.targetRecoveryEpoch) await tx.pins.release(pin.owner, pin.hash);
      await tx.display.retireLeases();
      await tx.outbox.append({ recoveryEpoch: marker.targetRecoveryEpoch, position: 1, kind: 'reset', context });
      const operationIdentity = { ...profile, recoveryEpoch: marker.targetRecoveryEpoch, operationId: marker.restoreId };
      const result = { receipt: { identity: operationIdentity, sequence: 0, outcome: { kind: 'committed' as const } }, context,
        requestDigest: marker.targetSnapshotDigest, delivery: null, action: null, removed: [] };
      await tx.operations.insert({ identity: operationIdentity, kind: 'reset', requestEpoch: row.requestEpoch, requestDigest: marker.targetSnapshotDigest, result, reservedBytes: 4096 });
      return context;
    });
  }
  if (await options.recoveryAdmission.pending(options.profile)) await reconcileRecovery(options.profile);
  // No transient document from a previous process can supply current paint.
  await write(options.profile, 'startup', async (tx, row) => {
    row = await validateStartupContent(tx, row, builtin, options);
    const presence = await tx.presence.list(options.limits.presence + 1);
    if (presence.length > options.limits.presence) throw new ShellRefusal('limit', 'Presence capacity exceeded');
    for (const pin of await tx.pins.list(options.limits.pins + 65)) orphanPins.set(pin.owner, options.clock.now() + presenceLifetime);
    for (const item of presence) await tx.presence.depart(item.documentId, item.incarnation);
    const deliveries = await tx.deliveries.list(row.context.revision.recoveryEpoch, row.context.cursor.deliveryGeneration);
    if (deliveries.length) await updateDelivery(tx, row, deliveries.map(item => ({ ...item, paint: null, participant: { ...item.participant,
      visual: item.participant.visual.kind === 'pending' ? { kind: 'departed' as const } : item.participant.visual,
      placement: item.participant.placement.kind === 'pending' ? { kind: 'failed' as const, transitionId: item.participant.placement.transitionId, reason: 'Placement process departed before confirmation' } : item.participant.placement } })));
  });
  async function expire(tx: ShellTransaction, row: ShellProfileRow, retained = new Set<string>()): Promise<void> {
    const sessions = await tx.presence.list(options.limits.presence + 1);
    for (const pin of await tx.pins.list(options.limits.pins + 65)) {
      const deadline = orphanPins.get(pin.owner);
      const returned = sessions.some(session => pin.owner.startsWith(digest([session.documentId]) + ':'));
      if (deadline !== undefined && !returned && options.clock.now() > deadline) await tx.pins.release(pin.owner, pin.hash);
    }
    for (const session of sessions) if (!retained.has(session.documentId) && options.clock.now() - session.seenAt > presenceLifetime) await depart(tx, row, session.documentId, session.incarnation);
  }
  async function present(tx: ShellTransaction, row: ShellProfileRow, request: ShellPresenceRequest): Promise<void> {
    if (request.recoveryEpoch !== row.context.revision.recoveryEpoch || request.context.hostId !== row.profile.installationId || request.context.profileId !== row.profile.profileId || request.context.documentIncarnation !== request.incarnation) throw new ShellRefusal('stale', 'Presence identity changed');
    if (request.display && (request.display.identity.installationId !== row.profile.installationId || request.display.identity.profileId !== row.profile.profileId || request.display.identity.recoveryEpoch !== row.context.revision.recoveryEpoch)) throw new ShellRefusal('stale', 'Display subscription authority changed');
    const previous = await tx.presence.get(request.documentId), highest = await tx.presence.highest(request.context.brokerInstance, request.context.label);
    if (highest !== null && request.presenceSequence <= highest || previous && (canonicalJson(previous.context) !== canonicalJson(request.context) || previous.incarnation !== request.incarnation)) throw new ShellRefusal('conflict', 'Stale or conflicting presence');
    const sessions = await tx.presence.list(options.limits.presence + 1);
    if (!previous && sessions.length >= options.limits.presence) throw new ShellRefusal('limit', 'Presence capacity reached');
    for (const session of sessions) if (session.documentId !== request.documentId && session.context.brokerInstance === request.context.brokerInstance && session.context.label === request.context.label) await depart(tx, row, session.documentId, session.incarnation);
    await tx.presence.recordHighest(request.context.brokerInstance, request.context.label, request.presenceSequence);
    await tx.presence.put({ recoveryEpoch: request.recoveryEpoch, documentId: request.documentId, incarnation: request.incarnation, processId: 'active', context: request.context,
      visible: request.visible, nativePlacement: request.nativePlacement, display: request.visible ? request.display : null, presenceSequence: request.presenceSequence, seenAt: options.clock.now(), painted: previous?.painted ?? null });
  }
  const service: ShellService = {
    reconcileInstalledExecutable: profile => write(profile, 'startup', (tx, row) => reconcileInstalledExecutable(tx, row, builtin, options)),
    readUiState: profile => read(profile, 'state', async (tx, row) => {
      const rows = await tx.deliveries.list(row.context.revision.recoveryEpoch, row.context.cursor.deliveryGeneration);
      if (rows.length > 64) throw new ShellRefusal('limit', 'Delivery enumeration exceeded');
      const operations = await Promise.all([...new Set(rows.map(item => item.operationId))].map(id => tx.operations.get(row.context.revision.recoveryEpoch, id)));
      return { fault: row.fault ?? null, context: row.context, requestEpoch: row.requestEpoch, builtinRecoveryGeneration: row.builtinRecoveryGeneration,
        previousHealthy: row.previousHealthy, deliveries: operations.flatMap(operation => operation?.result.delivery ? [operation.result.delivery] : []) };
    }),
    context: profile => read(profile, 'context', async (_tx, row) => row.context),
    async select(request) {
      request = structuredClone(request);
      identity(request.identity, options.profile); count(request.expectedSequence);
      const intentDigest = 'candidate' in request ? undefined : digest({ kind: 'select-intent', ...request });
      // Authorize and reconcile the original opaque intent before touching sources.
      const prior = await read(request.identity, 'select', (tx, row) => replay(options, tx, row, request.identity, intentDigest));
      if (prior && intentDigest) return prior;
      let input;
      if ('candidate' in request) input = request.candidate;
      else if ('sourceReference' in request) input = await options.build.build(request.sourceReference, options.source);
      else {
        hex(request.shellArtifactHash, 64); if (request.experienceHash !== null) hex(request.experienceHash, 64);
        input = await read(request.identity, 'select', async tx => {
          const artifact = await tx.content.get(request.shellArtifactHash);
          if (!artifact?.release || artifact.release.artifactHash !== request.shellArtifactHash) throw new ShellRefusal('not_found', 'Retained shell release unavailable');
          const resources = [];
          for (const asset of artifact.release.artifact.assets) {
            const content = await tx.content.get(asset.sha256);
            if (!content) throw new ShellRefusal('not_found', 'Retained shell resource unavailable');
            resources.push({ path: asset.path, mime: asset.mime, bytes: content.bytes, kind: 'file' as const, redirected: false as const });
          }
          const content = request.experienceHash === null ? null : await tx.content.get(request.experienceHash);
          if (request.experienceHash !== null && (!content || content.kind !== 'experience')) throw new ShellRefusal('not_found', 'Retained experience unavailable');
          const experience = content ? parseExperienceBundle(JSON.parse(new TextDecoder('utf-8', { fatal: true }).decode(content.bytes))) : null;
          return { release: artifact.release, shellArtifactHash: request.shellArtifactHash, experienceHash: request.experienceHash, experience, resources, contents: [] };
        });
      }
      const candidate = verifyCandidate(input, options.releasePublicKey, options.clock.now());
      return write(request.identity, 'select', async (tx, row) => { await expire(tx, row); return select(tx, row, options, 'select', request.identity, request.expectedSequence, candidate, undefined, intentDigest); });
    },
    refresh(request) {
      identity(request.identity, options.profile); count(request.expectedSequence);
      return write(request.identity, 'refresh', (tx, row) => select(tx, row, options, 'refresh', request.identity, request.expectedSequence, null));
    },
    restoreBuiltin(request) {
      identity(request.identity, options.profile); count(request.expectedSequence); count(request.expectedBuiltinRecoveryGeneration);
      return write(request.identity, 'restoreBuiltin', (tx, row) => select(tx, row, options, 'restoreBuiltin', request.identity, request.expectedSequence, builtin, request.expectedBuiltinRecoveryGeneration));
    },
    status(operation) {
      identity(operation, options.profile);
      return write(operation, 'status', async (tx, row) => {
        await expire(tx, row);
        if (operation.recoveryEpoch !== row.context.revision.recoveryEpoch) throw new ShellRefusal('stale', 'Recovery epoch changed');
        const retained = await options.actionJournal.operation(options.profile, operation.recoveryEpoch, operation.operationId);
        if (retained) {
          const action = retained.action;
          await options.authorization.authorize(operation, 'action', action.scope);
          const original = await tx.operations.get(operation.recoveryEpoch, operation.operationId);
          if (original && (original.kind !== 'action' || original.requestDigest !== action.digest)) throw new ShellRefusal('conflict', 'Retained action operation changed');
          if (original?.result.action?.kind === 'receipt') return original.result;
          const stored = await tx.display.action(action.scope, action.actionId);
          const receipt = stored?.result ?? null;
          return { receipt: { identity: operation, sequence: row.context.revision.sequence, outcome: { kind: receipt && !['pending', 'uncertain'].includes(receipt.state.kind) ? 'committed' as const : 'pending' as const } }, requestDigest: action.digest, context: row.context,
            delivery: null, action: receipt ? { kind: 'receipt' as const, receipt } : retained.admission === 'not-admitted' ? { kind: 'not-admitted' as const, requestId: action.actionId, retryIdentity: parseUiActionIdentity(action.operationIdentity) } : { kind: 'in-flight' as const, requestId: action.actionId }, removed: [] };
        }
        const result = await replay(options, tx, row, operation);
        if (!result) throw new ShellRefusal('not_found', 'Operation not found; reconcile the original identity');
        return result;
      });
    },
    acknowledge(ack) {
      ack = parseAcknowledgement(ack);
      target(ack);
      return write(ack, 'acknowledge', (tx, row) => acknowledge(tx, row, ack, options.clock.now()));
    },
    prune(request) {
      identity(request.identity, options.profile); count(request.keep);
      if (request.keep > options.limits.contents) throw new TypeError('Prune keep exceeds limit');
      return write(request.identity, 'prune', async (tx, row) => { await expire(tx, row); return prune(tx, row, options, request); });
    },
    readExperienceBundle(profile, hash) {
      return read(profile, 'content', async (tx): Promise<ExperienceBundle> => {
        const content = await tx.content.get(hash);
        if (!content || content.kind !== 'experience') throw new ShellRefusal('not_found', 'Experience content missing');
        let bundle: ExperienceBundle;
        try { bundle = parseExperienceBundle(JSON.parse(new TextDecoder('utf-8', { fatal: true }).decode(content.bytes))); }
        catch { throw new ShellUnavailable('Stored experience is unsupported or unavailable'); }
        if (bundle.digest !== hash) throw new ShellUnavailable('Stored content identity changed');
        return bundle;
      });
    },
    present: request => write(request.profile, 'present', async (tx, row) => {
      await expire(tx, row, new Set([request.documentId, ...(request.context.role === 'main' && request.nativePlacement ? request.liveChildren ?? [] : [])]));
      await present(tx, row, request);
      if (request.context.role === 'main' && request.nativePlacement) {
        const children = new Set(request.liveChildren ?? []);
        if (children.size > 32) throw new ShellRefusal('limit', 'Native child inventory capacity reached');
        for (const child of await tx.presence.list(options.limits.presence + 1)) if (children.has(child.documentId) && child.context.role === 'chat' && child.context.brokerInstance === request.context.brokerInstance) await tx.presence.put({ ...child, seenAt: options.clock.now() });
      }
      await expire(tx, row);
    }),
    recordPaint(request) {
      const context = options.verifyContext(request.context);
      return write(context.revision, 'paint', async (tx, row) => {
        const presence = await tx.presence.get(request.documentId);
        if (!matchingContext(context, row.context) || !livePresence(presence, options.clock.now()) || !presence.visible || presence.incarnation !== request.incarnation) throw new ShellRefusal('conflict', 'Paint does not match current visible document');
        await tx.presence.put({ ...presence, painted: context });
        const pins = await tx.pins.list(options.limits.pins + 65);
        if (pins.length > options.limits.pins + 64) throw new ShellRefusal('limit', 'Pin enumeration exceeded');
        const released = pins.filter(pin => pin.owner.startsWith(digest([request.documentId]) + ':') && (pin.recoveryEpoch < context.revision.recoveryEpoch || pin.generation <= context.cursor.deliveryGeneration));
        if (pins.length - released.length + 1 > Math.max(options.limits.pins, pins.length)) throw new ShellRefusal('limit', 'Paint pin capacity reached');
        for (const pin of released) await tx.pins.release(pin.owner, pin.hash);
        await tx.pins.put({ owner: digest([request.documentId]) + ':cached', hash: context.revision.shellArtifactHash, kind: 'cached', recoveryEpoch: context.revision.recoveryEpoch,
          generation: context.cursor.deliveryGeneration, dependencies: context.revision.experienceHash ? [context.revision.experienceHash] : [], seenAt: options.clock.now() });
      });
    },
    reservePlacement: request => write(request.context.revision, 'placement', (tx, row) => placement(tx, row, request, options.clock.now(), { kind: 'reserve', target: request.target })),
    idlePlacement: request => write(request.context.revision, 'placement', (tx, row) => placement(tx, row, request, options.clock.now(), { kind: 'idle' })),
    failPlacement: request => write(request.context.revision, 'placement', (tx, row) => placement(tx, row, request, options.clock.now(), { kind: 'failed', reason: request.reason })),
    relay: request => write(request.main.profile, 'relay', async (tx, row) => {
      if (request.main.recoveryEpoch !== row.context.revision.recoveryEpoch) throw new ShellRefusal('stale', 'Native relay recovery authority changed');
      const main = await tx.presence.get(request.main.documentId);
      if (!main || main.recoveryEpoch !== row.context.revision.recoveryEpoch || main.context.role !== 'main' || main.incarnation !== request.main.incarnation || canonicalJson(main.context) !== canonicalJson(request.main.context)) throw new ShellRefusal('denied', 'Unregistered native main');
      await tx.presence.put({ ...main, seenAt: options.clock.now() });
      for (const id of request.departed) {
        const child = await tx.presence.get(id);
        if (child && child.context.brokerInstance !== main.context.brokerInstance) throw new ShellRefusal('denied', 'Foreign child departure');
        if (child) await depart(tx, row, id, child.incarnation);
      }
      for (const child of request.children) {
        if (child.context.role !== 'chat' || child.context.brokerInstance !== main.context.brokerInstance || !sameProfile(child.profile, row.profile)) throw new ShellRefusal('denied', 'Foreign relay child');
        try { await present(tx, row, child); } catch (error) { if (error instanceof ShellRefusal && error.reason === 'limit') continue; throw error; }
        if (child.placement) {
          const presence = (await tx.presence.get(child.documentId))!;
          const rows = await tx.deliveries.list(row.context.revision.recoveryEpoch, row.context.cursor.deliveryGeneration);
          const updated = rows.map(item => {
            if (!resolvesPlacement(item, presence, child.placement!) || item.participant.slot.kind !== 'transition' || !item.participant.slot.target || presence.context.role !== 'chat') return item;
            // Reconcile only this delivery's frozen document. A binding is not
            // paint, and an incarnation alone is not a frozen window identity.
            const acknowledged = rows.find(document => document.operationId === item.operationId &&
              document.participant.slot.kind === 'document' &&
              canonicalJson(document.participant.slot.context) === canonicalJson(presence.context) &&
              (document.participant.visual.kind === 'failed' || document.participant.visual.kind === 'rendered' &&
                presence.visible && presence.painted !== null && matchingContext(presence.painted, row.context)))?.participant.visual;
            return { ...item, participant: { ...item.participant, visual: acknowledged ?? item.participant.visual, slot: { ...item.participant.slot, resolved: presence.context },
              placement: { kind: 'ready' as const, transitionId: item.participant.slot.transitionId, bindingRevision: child.placement!.bindingRevision } } };
          });
          if (updated.length) await updateDelivery(tx, row, updated);
        }
      }
      await expire(tx, row);
      const operations = await tx.operations.list(row.context.revision.recoveryEpoch, options.limits.operations + 2);
      return { context: row.context, deliveries: operations.flatMap(operation => operation.result.delivery ? [operation.result.delivery] : []) };
    }),
    publishDisplay: async request => {
      identity(request.identity, options.profile); await options.authorization.authorize(request.identity, 'display', request.scope);
      return write(request.identity, 'display', (tx, row) => publish(tx, row, options, request));
    },
    displayStatus: async (operation, scope) => {
      await options.authorization.authorize(operation, 'displayStatus', scope);
      return read(operation, 'displayStatus', async (tx, row) => {
      if (operation.recoveryEpoch !== row.context.revision.recoveryEpoch) throw new ShellRefusal('stale', 'Recovery epoch changed');
      const result = await tx.display.receipt(scope, operation.operationId);
      if (result) return result.receipt;
      requestFence(row, operation, false);
      throw new ShellRefusal('not_found', 'Display publication missing');
    });
    },
    readDisplay: async (profile, recoveryEpoch, subscription, limits) => {
      await options.authorization.authorize(profile, 'display', subscription.scope);
      return write(profile, 'displayRead', (tx, row) => {
        if (recoveryEpoch !== row.context.revision.recoveryEpoch) throw new ShellRefusal('stale', 'Display authority changed');
        return readPage(tx, row, subscription, options.clock.now(), limits);
      });
    },
    latestDisplay: async (profile, scope, surfaceId) => {
      await options.authorization.authorize(profile, 'display', scope);
      return read(profile, 'display', async tx => (await tx.display.latest(scope, surfaceId))?.publication ?? null);
    },
    action: (request, conversation) => action(options, request, conversation, run => write(request.identity, 'action', run), run => read(request.identity, 'action', run)),
    compact: request => write(request.profile, 'compact', async (tx, row) => {
      count(request.expectedRecoveryEpoch);
      if (request.expectedRecoveryEpoch !== row.context.revision.recoveryEpoch) throw new ShellRefusal('stale', 'Compaction recovery authority changed');
      const prior = row.compaction;
      if (prior?.fromEpoch === request.expectedRequestEpoch) {
        if (prior.abandonWaits !== request.abandonWaits) throw new ShellRefusal('conflict', 'Compaction replay changed abandon-waits');
        return { requestEpoch: prior.toEpoch };
      }
      if (request.expectedRequestEpoch !== row.requestEpoch) throw new ShellRefusal('stale', 'Request epoch already advanced');
      const deliveries = await tx.deliveries.list(row.context.revision.recoveryEpoch, row.context.cursor.deliveryGeneration);
      const activeOperation = deliveries[0] ? await tx.operations.get(deliveries[0].recoveryEpoch, deliveries[0].operationId) : null;
      if (!request.abandonWaits && activeOperation?.kind !== 'restoreBuiltin' && deliveries.some(item => item.participant.visual.kind === 'pending' || item.participant.placement.kind === 'pending')) throw new ShellRefusal('conflict', 'Visual deliveries are pending. Wait for confirmation or explicitly use --abandon-waits.');
      if (request.abandonWaits && deliveries.length) await updateDelivery(tx, row, deliveries.map(item => ({ ...item, participant: { ...item.participant,
        visual: item.participant.visual.kind === 'pending' ? { kind: 'departed' as const } : item.participant.visual,
        placement: item.participant.placement.kind === 'pending' ? { kind: 'failed' as const, transitionId: item.participant.placement.transitionId, reason: 'Compaction abandoned placement' } : item.participant.placement } })));
      const requestEpoch = next(row.requestEpoch);
      for (const operation of await tx.operations.list(row.context.revision.recoveryEpoch, options.limits.operations + 2)) {
        if (operation.kind === 'restoreBuiltin' || operation.kind === 'reset' || !operation.result.delivery) continue;
        for (const delivery of await tx.deliveries.list(operation.identity.recoveryEpoch, operation.result.context.cursor.deliveryGeneration)) if (delivery.operationId === operation.identity.operationId) await tx.deliveries.remove(delivery.recoveryEpoch, delivery.generation, delivery.slotId);
      }
      await tx.operations.retireOrdinary(row.requestEpoch);
      await tx.display.compact(); await tx.display.retireLeases();
      await tx.outbox.compact(row.context.revision.recoveryEpoch, row.context.cursor.position);
      if (!await tx.profile.compareAndSet(fence(row), { ...row, requestEpoch, retentionFloor: row.context.cursor.position,
        compaction: { fromEpoch: row.requestEpoch, toEpoch: requestEpoch, abandonWaits: request.abandonWaits } })) throw new ShellRefusal('conflict', 'Profile changed');
      return { requestEpoch };
    }),
    async *watch(request, signal) {
      if (watchers >= options.limits.presence) throw new ShellRefusal('busy', 'Watch capacity reached');
      watchers++;
      try {
      let after = request.kind === 'resume' ? options.verifyContext(request.context) : null;
      const profile = after?.revision ?? (request.kind === 'current' ? request.profile : options.profile);
      target(profile);
      let first = true;
      while (!closed && !signal.aborted) {
        const events = await read(profile, 'watch', async (tx, row) => {
          const context = row.context;
          if (!after) return [{ kind: 'snapshot' as const, context }];
          if (after.revision.recoveryEpoch > context.revision.recoveryEpoch || after.revision.recoveryEpoch === context.revision.recoveryEpoch &&
            (after.cursor.position > context.cursor.position || after.cursor.deliveryGeneration > context.cursor.deliveryGeneration || after.revision.sequence > context.revision.sequence)) throw new ShellRefusal('conflict', 'Future watch cursor');
          if (after.revision.recoveryEpoch !== context.revision.recoveryEpoch || after.cursor.position < row.retentionFloor) return [{ kind: 'reset' as const, context }];
          if (after.revision.sequence === context.revision.sequence && canonicalJson(after.revision) !== canonicalJson(context.revision)) throw new ShellRefusal('conflict', 'Conflicting signed selection');
          if (first) return [{ kind: 'snapshot' as const, context }];
          const rows = await tx.outbox.readAfter(context.revision.recoveryEpoch, after.cursor.position, options.limits.outbox + 1);
          if (rows.length > options.limits.outbox) return [{ kind: 'reset' as const, context }];
          return rows.map(item => ({ kind: item.kind, context: item.context }));
        });
        first = false;
        for (const event of events) { if (closed || signal.aborted) return; after = event.context; yield event; }
        // Polling is the durable fallback. Register before the next read and bound
        // waits so adapters in other processes need no shared notification channel.
        if (closed || signal.aborted) return;
        await new Promise<void>(resolve => {
          const finish = () => { clearTimeout(timer); wakeups.delete(finish); signal.removeEventListener('abort', finish); resolve(); };
          const timer = setTimeout(finish, 100); wakeups.add(finish); signal.addEventListener('abort', finish, { once: true });
          if (closed || signal.aborted) finish();
        });
      }
      } finally { watchers--; }
    },
  };
  return { service, recovery: { reconcileRecovery }, async close() {
    if (closed) return; closed = true; wake(); await options.admission.run(options.profile, () => options.store.close());
  } };
}
