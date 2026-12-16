import assert from 'node:assert/strict';
import test from 'node:test';
import { execFileSync } from 'node:child_process';
import { assertCompileCases } from '../support/compile.mjs';

test('public asynchronous storage ports exclude mutation from coherent reads', async () => {
  await assertCompileCases({ config: 'packages/shell-server/tsconfig.json', prefix: `
import type { ShellService, ShellStore, ShellTransaction, ShellSnapshot, ShellServer, ShellServerOptions, ShellRecoveryAdmissionPort } from '@openpane/shell-server';
import type { UiProfileIdentity } from '@openpane/core';
import type { ShellTransport } from '@openpane/shell';
declare const store: ShellStore, profile: UiProfileIdentity, service: ShellService;
export type Ports = [ShellService, ShellStore, ShellTransaction, ShellSnapshot, ShellServer, ShellServerOptions, ShellRecoveryAdmissionPort, ShellTransport];
`, cases: [
    [`export const read = store.readSnapshot(profile, async tx => await tx.profile.get());
export const write = store.transaction(profile, async tx => {
  const row = await tx.profile.get();
  if (row) return await tx.profile.compareAndSet({ recoveryEpoch: row.context.revision.recoveryEpoch, sequence: row.context.revision.sequence, deliveryGeneration: row.context.cursor.deliveryGeneration }, row);
  return false;
});
export const requests: Pick<ShellTransport['request'], 'context' | 'status' | 'acknowledge'> = {
 context: input => service.context(input), status: async input => (await service.status(input)).receipt,
 acknowledge: async input => (await service.acknowledge(input)).receipt,
};`, null],
    [`store.readSnapshot(profile, async tx => tx.profile.compareAndSet(null, undefined));`, /compareAndSet/],
    [`store.readSnapshot(profile, async tx => tx.display.putLease(undefined));`, /putLease/],
    [`store.readSnapshot(profile, async tx => tx.presence.recordHighest('broker', 'main', 1));`, /recordHighest/],
    [`export const restart = store.transaction(profile, async tx => {
      const operations = await tx.operations.list(1, 4097);
      const leases = await tx.display.leases({hostId: 'fixture', conversationId: 'conversation'}, 'subscription', 129);
      const highest = await tx.presence.highest('broker', 'main');
      return {operations, leases, highest};
    });`, null],
    [`store.transaction(profile, tx => tx.profile.get);`, /not assignable/],
    [`export const invalid: Promise<unknown> = store.transaction(profile, async tx => tx.exec('DELETE'));`, /exec/],
  ] });
});
test('root runtime import does not load SQLite', () => {
  assert.doesNotThrow(() => execFileSync(process.execPath, ['--input-type=module', '-e', `
    import { registerHooks } from 'node:module';
    registerHooks({ resolve(specifier, context, next) {
      if (specifier === 'node:sqlite') throw new Error('Root imported SQLite');
      return next(specifier, context);
    } });
    await import('@openpane/shell-server');
  `], { cwd: process.cwd(), stdio: 'pipe' }));
});

const deferred = () => {
  let resolve;
  const promise = new Promise(done => { resolve = done; });
  return { promise, resolve };
};
async function fakeStore() {
  const { createTransactionStore } = await import('../../packages/shell-server/dist/transaction.js');
  let committed = null, working, connections = 0, admitted = true, closed = false;
  const boundary = {
    async begin(_profile, readOnly) {
      assert.equal(connections++, 0, 'one connection is shared by reads and writes');
      working = structuredClone(committed);
      return { profile: {
        get: async () => structuredClone(working),
        compareAndSet: async (_expected, row) => { assert(!readOnly); working = structuredClone(row); return true; },
      } };
    },
    async commit() { committed = working; connections--; },
    async rollback() { working = undefined; connections--; },
    async close() { assert.equal(connections, 0); closed = true; },
  };
  const store = createTransactionStore(boundary, () => { if (!admitted) throw new Error('Admission required'); });
  return { store, committed: () => committed, closed: () => closed, deny: () => { admitted = false; } };
}
const profile = { installationId: 'fixture', profileId: 'profile' };
test('awaited asynchronous repositories roll back and coherent reads wait for completion', async () => {
  const { store, committed } = await fakeStore(), written = deferred(), resume = deferred();
  try {
    const write = store.transaction(profile, async tx => {
      await tx.profile.compareAndSet(null, { value: 'uncommitted' });
      written.resolve(); await resume.promise;
      throw new Error('injected rollback');
    });
    const rejected = assert.rejects(write, /injected rollback/);
    await written.promise;
    let readStarted = false;
    const read = store.readSnapshot(profile, async tx => { readStarted = true; assert.equal(tx.profile.compareAndSet, undefined); return await tx.profile.get(); });
    await new Promise(resolve => setImmediate(resolve));
    assert.equal(readStarted, false);
    assert.equal(committed(), null);
    resume.resolve(); await rejected;
    assert.equal(await read, null);
    await store.transaction(profile, async tx => { await tx.profile.compareAndSet(null, { value: 'committed' }); });
    assert.deepEqual(await store.readSnapshot(profile, tx => tx.profile.get()), { value: 'committed' });
  } finally { resume.resolve(); await store.close(); }
});
test('transaction objects expire; nesting refuses immediately; close drains owned callbacks', async () => {
  const { store, closed } = await fakeStore();
  let escaped;
  await store.transaction(profile, async tx => {
    escaped = tx;
    await assert.rejects(store.transaction(profile, async () => {}), /Nested/);
    await assert.rejects(store.readSnapshot(profile, async () => {}), /Nested/);
    await assert.rejects(store.close(), /within/);
    await tx.profile.compareAndSet(null, { value: 1 });
  });
  await assert.rejects(escaped.profile.get(), /ended/);
  await assert.rejects(escaped.profile.compareAndSet(null, {}), /ended/);
  const entered = deferred(), resume = deferred();
  const active = store.transaction(profile, async tx => { entered.resolve(); await resume.promise; await tx.profile.get(); });
  await entered.promise;
  const closing = store.close();
  assert.equal(closed(), false);
  await assert.rejects(store.transaction(profile, async () => {}), /closed/);
  resume.resolve(); await active; await closing;
  assert.equal(closed(), true);
  await store.close();
});
test('unawaited delayed repository work rolls back before releasing the connection', async () => {
  const { createTransactionStore } = await import('../../packages/shell-server/dist/transaction.js');
  const entered = deferred(), resume = deferred();
  let committed = 0, working = 0, rolledBack = false;
  const store = createTransactionStore({
    async begin() { return { profile: { get: async () => working, compareAndSet: async () => {
      entered.resolve(); await resume.promise; working = 99; return true;
    } } }; },
    async commit() { committed = working; },
    async rollback() { working = committed; rolledBack = true; },
    async close() {},
  }, () => {});
  try {
    const write = store.transaction(profile, async tx => { void tx.profile.compareAndSet(null, {}); await entered.promise; });
    const rejected = assert.rejects(write, /must be awaited/);
    await entered.promise;
    let read = false;
    const snapshot = store.readSnapshot(profile, async tx => { read = true; return await tx.profile.get(); });
    await new Promise(resolve => setImmediate(resolve));
    assert.equal(read, false);
    resume.resolve(); await rejected;
    assert.equal(await snapshot, 0); assert(rolledBack); assert.equal(committed, 0);
  } finally { resume.resolve(); await store.close(); }
});
test('connection cannot be touched without admission', async () => {
  const { store, deny } = await fakeStore();
  deny();
  await assert.rejects(store.transaction(profile, async () => {}), /Admission required/);
  await assert.rejects(store.readSnapshot(profile, async () => {}), /Admission required/);
  await store.close();
});

test('class repository methods retain their receiver and transaction guards', async () => {
  const { createTransactionStore } = await import('@openpane/shell-server');
  class ProfileRepository {
    value = null;
    async get() { return this.value; }
    async compareAndSet(_expected, value) { this.value = value; return true; }
  }
  const repository = new ProfileRepository();
  const store = createTransactionStore({ async begin() { return { profile: repository }; }, async commit() {}, async rollback() {}, async close() {} }, () => {});
  try {
    let escaped;
    await store.transaction(profile, async tx => {
      escaped = tx.profile;
      assert.equal(await tx.profile.get(), null);
      await tx.profile.compareAndSet(null, { value: 42 });
    });
    await store.readSnapshot(profile, async tx => {
      assert.equal(tx.profile.compareAndSet, undefined);
      assert.deepEqual(await tx.profile.get(), { value: 42 });
    });
    await assert.rejects(escaped.get(), /ended/);
  } finally { await store.close(); }
});
