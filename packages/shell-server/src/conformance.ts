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
