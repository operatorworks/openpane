import { canonicalJson } from '@openpane/core';
import type { ShellActionAdmission, ShellActionJournalPort, ShellAdmissionPort } from './contracts.js';
import type { UiProfileIdentity } from '@openpane/core';

/** Runner-neutral retained admission qualification. Use an empty, disposable
 * journal. reopen must close/reopen its durable owner, preserving retained state.
 * The supplied row must be a valid service-produced admission. */
export async function runActionJournalConformance(input: {
  readonly profile: UiProfileIdentity;
  readonly admission: ShellAdmissionPort;
  readonly journal: ShellActionJournalPort;
  readonly reopen: () => Promise<{ readonly admission: ShellAdmissionPort; readonly journal: ShellActionJournalPort }>;
}, row: ShellActionAdmission): Promise<void> {
  const equal = (actual: unknown, expected: unknown) => {
    if (canonicalJson(actual) !== canonicalJson(expected)) throw new Error('Retained action journal conformance failed');
  };
  await input.admission.run(input.profile, async () => {
    equal(await input.journal.action(input.profile, row.action.actionId), null);
    equal(await input.journal.control(input.profile, row.control), null);
    equal(await input.journal.reserve(input.profile, row), { row, inserted: true });
    equal(await input.journal.reserve(input.profile, row), { row, inserted: false });
    equal(await input.journal.reserve(input.profile, { ...row, action: { ...row.action, actionId: 'fresh-action' } }), { row, inserted: false });
    equal(await input.journal.reserve(input.profile, { ...row, control: { ...row.control, componentId: 'changed' } }), { row, inserted: false });
  });
  const reopened = await input.reopen();
  await reopened.admission.run(input.profile, async () => {
    equal(await reopened.journal.action(input.profile, row.action.actionId), row);
    equal(await reopened.journal.control(input.profile, row.control), row);
    equal(await reopened.journal.reserve(input.profile, row), { row, inserted: false });
    equal(await reopened.journal.claimRetry(input.profile, row.action.actionId), false);
    await reopened.journal.notAdmitted(input.profile, row.action.actionId);
  });
  const rejected = await input.reopen();
  await rejected.admission.run(input.profile, async () => {
    equal(await rejected.journal.action(input.profile, row.action.actionId), { ...row, admission: 'not-admitted' });
    equal(await rejected.journal.claimRetry(input.profile, row.action.actionId), true);
    equal(await rejected.journal.claimRetry(input.profile, row.action.actionId), false);
    equal(await rejected.journal.operation(input.profile, row.action.recoveryEpoch, row.action.operationIdentity.operationId), row);
  });
}

/** Service invariant qualification. The harness owns isolated adapter lifecycle,
 * clocks, authority and signed candidates. Every fixture must be fresh. */
export async function runShellServiceConformance(fixture: {
  readonly profile: UiProfileIdentity;
  readonly service: import('./contracts.js').ShellService;
  readonly candidate: import('./storage.js').ShellVerifiedCandidate;
  readonly identity: () => import('@openpane/core').UiOperationIdentity;
  readonly reopen: () => Promise<import('./contracts.js').ShellService>;
}): Promise<void> {
  const require = (condition: boolean) => { if (!condition) throw new Error('Shell service conformance failed'); };
  let service = fixture.service;
  const initial = await service.context(fixture.profile);
  const request = { identity: fixture.identity(), expectedSequence: initial.revision.sequence, candidate: fixture.candidate };
  const first = await service.select(request);
  require(first.context.revision.sequence === initial.revision.sequence + 1);
  require(canonicalJson(await service.select(request)) === canonicalJson(first));
  let conflicted = false;
  try { await service.refresh({ identity: request.identity, expectedSequence: first.context.revision.sequence }); }
  catch (error) { conflicted = typeof error === 'object' && error !== null && 'reason' in error && error.reason === 'conflict'; }
  require(conflicted);
  service = await fixture.reopen();
  require(canonicalJson(await service.select(request)) === canonicalJson(first));
  const abort = new AbortController();
  const watch = service.watch({ kind: 'resume', context: initial }, abort.signal);
  const iterator = watch[Symbol.asyncIterator]();
  const timer = setTimeout(() => abort.abort(), 2000);
  try {
  const snapshot = await iterator.next();
  require(!snapshot.done && canonicalJson(snapshot.value.context) === canonicalJson(first.context));
  const refresh = await service.refresh({ identity: fixture.identity(), expectedSequence: first.context.revision.sequence });
  require(canonicalJson(refresh.context.revision) === canonicalJson(first.context.revision));
  require(refresh.context.cursor.deliveryGeneration === first.context.cursor.deliveryGeneration + 1);
  const change = await iterator.next();
  require(!change.done && canonicalJson(change.value.context) === canonicalJson(refresh.context));
  abort.abort();
  require((await iterator.next()).done === true);
  } finally { clearTimeout(timer); abort.abort(); if (iterator.return) await iterator.return(); }
}

/** Runner-neutral display storage qualification. Supply two consecutive, valid
 * publications for one surface, and an isolated empty admitted store. */
export async function runDisplayStorageConformance(input: {
  readonly store: import('./storage.js').ShellStore;
  readonly profile: UiProfileIdentity;
  readonly admission: ShellAdmissionPort;
  readonly reopen: () => Promise<import('./storage.js').ShellStore>;
}, rows: readonly [import('./display/storage.js').DisplayPublicationRow, import('./display/storage.js').DisplayPublicationRow]): Promise<void> {
  const equal = (actual: unknown, expected: unknown) => {
    if (canonicalJson(actual) !== canonicalJson(expected)) throw new Error('Display storage conformance failed');
  };
  let store = input.store;
  const read = <T>(run: (view: import('./display/storage.js').DisplayStorageSnapshot) => Promise<T>) => input.admission.run(input.profile, () => store.readSnapshot(input.profile, tx => run(tx.display)));
  const write = <T>(run: (view: import('./display/storage.js').DisplayStorageTransaction) => Promise<T>) => input.admission.run(input.profile, () => store.transaction(input.profile, tx => run(tx.display)));
  const [first, second] = rows, { scope, surfaceId } = first.publication;
  const retained = (row: typeof first) => { const { event: _event, ...receipt } = row.publication; return { receipt, inputDigest: row.inputDigest }; };
  equal(await read(view => view.head()), 0);
  equal(await write(view => view.insertPublication(first, 0)), true);
  equal(await write(view => view.insertPublication(first, 0)), false);
  equal(await read(view => view.receipt(scope, first.publication.publicationId)), retained(first));
  equal(await write(view => view.insertPublication(second, 1)), true);
  equal(await read(view => view.publication(scope, 1)), first);
  equal(await read(view => view.after(scope, 0, 10)), rows);
  equal(await read(view => view.snapshot(scope, 1, 0, 10)), [first]);
  equal(await read(view => view.snapshot(scope, 2, 0, 10)), [second]);
  equal(await read(view => view.latest(scope, surfaceId)), second);
  store = await input.reopen();
  equal(await read(view => view.receipt(scope, first.publication.publicationId)), retained(first));
  equal(await read(view => view.latest(scope, surfaceId)), second);
  await write(view => view.compact());
  store = await input.reopen();
  equal(await read(view => view.head()), 2);
  equal(await read(view => view.receipt(scope, first.publication.publicationId)), null);
  equal(await read(view => view.receipt(scope, second.publication.publicationId)), retained(second));
  equal(await read(view => view.snapshot(scope, 2, 0, 10)), [second]);
}

/** Interaction qualification shared by independent adapters. No renderer is
 * fabricated: only the explicit recordPaint call can settle visible delivery. */
export async function runShellInteractionConformance(fixture: {
  readonly profile: UiProfileIdentity;
  readonly service: import('./contracts.js').ShellService;
  readonly identity: () => import('@openpane/core').UiOperationIdentity;
  readonly presence: (name: string, visible: boolean, sequence: number) => import('./contracts.js').ShellPresenceRequest;
  readonly reopen: () => Promise<import('./contracts.js').ShellService>;
}): Promise<void> {
  const require = (value: boolean) => { if (!value) throw new Error('Shell interaction conformance failed'); };
  const refuse = async (run: () => Promise<unknown>) => { let refused = false; try { await run(); } catch { refused = true; } require(refused); };
  let service = fixture.service;
  const start = await service.context(fixture.profile), visible = fixture.presence('visible', true, 1), hidden = fixture.presence('hidden', false, 1);
  await service.present(visible); await service.present(hidden);
  const request = { identity: fixture.identity(), expectedSequence: start.revision.sequence };
  const selected = await service.refresh(request);
  require(selected.delivery?.participants.length === 2);
  const revision = selected.context.revision;
  const acknowledgement = (presence: typeof visible) => ({ ...revision, deliveryGeneration: selected.context.cursor.deliveryGeneration, documentId: presence.documentId, incarnation: presence.incarnation, visual: 'painted' as const, placement: 'inline' as const });
  // Signed-only fields are not part of neutral acknowledgement admission.
  const ack = (presence: typeof visible) => { const { signature: _signature, version: _version, contractVersions: _versions, ...neutral } = acknowledgement(presence); return neutral; };
  await refuse(() => service.acknowledge(ack(visible)));
  await refuse(() => service.recordPaint({ context: selected.context, documentId: hidden.documentId, incarnation: hidden.incarnation }));
  await service.recordPaint({ context: selected.context, documentId: visible.documentId, incarnation: visible.incarnation });
  require((await service.acknowledge(ack(visible))).receipt.outcome.kind === 'pending');
  await service.present({ ...hidden, visible: true, presenceSequence: 2 });
  await service.recordPaint({ context: selected.context, documentId: hidden.documentId, incarnation: hidden.incarnation });
  require((await service.acknowledge(ack(hidden))).delivery?.participants.every(item => item.visual.kind === 'rendered') === true);
  const settled = await service.status(request.identity);
  service = await fixture.reopen();
  require(canonicalJson(await service.status(request.identity)) === canonicalJson(settled));
  const compacted = await service.compact({ expectedRecoveryEpoch: revision.recoveryEpoch, profile: fixture.profile, expectedRequestEpoch: 1, abandonWaits: false });
  require(compacted.requestEpoch === 2);
  await refuse(() => service.status(request.identity));
  const resumed = { ...fixture.identity(), operationId: fixture.identity().operationId.replace(/^1:/, '2:') };
  require((await service.refresh({ identity: resumed, expectedSequence: revision.sequence })).context.cursor.deliveryGeneration > selected.context.cursor.deliveryGeneration);
}

/** Coupled-write qualification with adapter-owned fault injection. A snapshot
 * must include every mutable repository affected by the supplied request. */
export async function runShellFaultConformance(input: {
  readonly service: import('./contracts.js').ShellService;
  readonly request: import('./contracts.js').ShellSelectionRequest;
  readonly snapshot: () => Promise<unknown>;
  readonly fail: (checkpoint: string | null) => void;
}, checkpoint: string): Promise<void> {
  const before = await input.snapshot();
  let refused = false;
  input.fail(checkpoint);
  try { await input.service.select(input.request); } catch { refused = true; }
  finally { input.fail(null); }
  if (!refused || canonicalJson(await input.snapshot()) !== canonicalJson(before)) throw new Error('Shell atomicity conformance failed');
  const selected = await input.service.select(input.request);
  if (canonicalJson(await input.service.select(input.request)) !== canonicalJson(selected)) throw new Error('Shell fault retry conformance failed');
}
