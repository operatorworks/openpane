import assert from 'node:assert/strict';
import test from 'node:test';
import { mkdtemp, rm } from 'node:fs/promises';
import { join } from 'node:path';
import { tmpdir } from 'node:os';
import { createTransactionStore } from '@openpane/shell-server';
import { memoryConnection } from '../library/memory-shell-connection.mjs';
import { createSqliteShellStore } from '@openpane/shell-server/sqlite';
import { runShellServiceConformance, runShellInteractionConformance, runShellFaultConformance } from '@openpane/shell-server/conformance';
import { serviceFixture } from '../support/shell-server.mjs';
import { experienceBundle } from '../application/experience-test-support.mjs';

for (const kind of ['async', 'sqlite']) test(`public service and interaction conformance / ${kind}`, async t => {
  const directory = await mkdtemp(join(tmpdir(), 'shell-matrix-'));
  t.after(() => rm(directory, { force: true, recursive: true }));
  const f = await serviceFixture({}, kind === 'sqlite' ? { storeFactory: admission => createSqliteShellStore(join(directory, 'ui.sqlite'), admission) } : {});
  t.after(() => f.close());
  const harness = { profile: f.profile, service: f.service, candidate: f.candidate(), identity: f.identity, presence: f.presence,
    async reopen() { await f.restart(); return f.service; } };
  await runShellServiceConformance(harness);
  await runShellInteractionConformance({ ...harness, service: f.service });
});

const boundaries = ['content.putVerified', 'profile.compareAndSet', 'operations.insert', 'deliveries.put', 'pins.put', 'outbox.append', 'beforeCommit'];
for (const kind of ['async', 'sqlite']) for (const boundary of boundaries) test(`${kind} coupled selection rolls back after ${boundary}`, async t => {
  const directory = await mkdtemp(join(tmpdir(), 'shell-fault-')); let fault = null;
  t.after(() => rm(directory, { force: true, recursive: true }));
  const independentState = new Map();
  const f = await serviceFixture({}, { storeFactory: admission => {
    const store = kind === 'async' ? createTransactionStore(memoryConnection(independentState), admission) : createSqliteShellStore(join(directory, 'ui.sqlite'), admission);
    return { ...store, transaction: (profile, run) => store.transaction(profile, async tx => {
      const ports = Object.fromEntries(Object.entries(tx).map(([name, port]) => [name, typeof port !== 'object' || port === null ? port : new Proxy(port, {
        get(target, key) { const method = target[key]; return typeof method !== 'function' ? method : async (...args) => {
          const value = await method.apply(target, args);
          if (fault === `${name}.${String(key)}`) throw new Error('Injected coupled write');
          return value;
        }; },
      })]));
      const value = await run(ports); if (fault === 'beforeCommit') throw new Error('Injected coupled write'); return value;
    }) };
  } });
  t.after(() => f.close());
  await f.service.present(f.presence());
  const inspect = () => f.options.admission.run(f.profile, () => f.options.store.readSnapshot(f.profile, async tx => ({
    profile: await tx.profile.get(), content: await tx.content.usage(), operations: await tx.operations.list(1, 100),
    deliveries: await tx.deliveries.list(1, 1), pins: await tx.pins.list(100), outbox: await tx.outbox.readAfter(1, 0, 100),
  })));
  const request = { identity: f.identity(), expectedSequence: 0, candidate: f.candidate(experienceBundle({ id: 'fault-candidate' })) };
  await runShellFaultConformance({ service: f.service, request, snapshot: inspect, fail: point => { fault = point; } }, boundary);
  await f.restart();
  assert.equal((await f.service.context(f.profile)).revision.sequence, 1);
});

for (const kind of ['async', 'sqlite']) for (const scenario of ['independent CAS clients', 'suspended rollback read', 'signer refusal', 'reserved full capacity', 'administrative epoch mismatch']) test(`${kind} / ${scenario}`, async t => {
  const directory = await mkdtemp(join(tmpdir(), 'shell-qualification-'));
  t.after(() => rm(directory, { force: true, recursive: true }));
  const path = join(directory, 'ui.sqlite');
  const f = await serviceFixture(scenario === 'reserved full capacity' ? { limits: { operations: 1, metadataBytes: 1048576, historyBytes: 1048576, contentBytes: 1048576, contents: 64, cohort: 32, outbox: 64, presence: 64, pins: 256 } } : {},
    kind === 'sqlite' ? { storeFactory: admission => createSqliteShellStore(path, admission) } : {});
  t.after(() => f.close());
  const before = await f.service.context(f.profile);
  if (scenario === 'independent CAS clients') {
    const { createShellService } = await import('@openpane/shell-server');
    const store = kind === 'sqlite' ? createSqliteShellStore(path, () => {}) : createTransactionStore(memoryConnection(f.state), () => {});
    const other = await createShellService({ ...f.options, store });
    t.after(() => other.close());
    const requests = [0, 1].map(() => ({ identity: f.identity(), expectedSequence: 0, candidate: f.candidate() }));
    const results = await Promise.allSettled([f.service.select(requests[0]), other.service.select(requests[1])]);
    assert.equal(results.filter(item => item.status === 'fulfilled').length, 1);
    const winner = results.findIndex(item => item.status === 'fulfilled');
    assert.deepEqual(await f.service.status(requests[winner].identity), await other.service.status(requests[winner].identity));
  } else if (scenario === 'suspended rollback read') {
    let enter, release;
    const entered = new Promise(resolve => { enter = resolve; }), held = new Promise(resolve => { release = resolve; });
    t.after(() => release());
    const store = f.options.store;
    f.options.store = { ...store, transaction: (profile, run) => store.transaction(profile, async tx => { await run(tx); enter(); await held; throw new Error('Injected rollback'); }) };
    const mutation = f.service.select({ identity: f.identity(), expectedSequence: 0, candidate: f.candidate() });
    const rejected = assert.rejects(mutation, /Injected rollback/);
    await entered;
    let observed = false;
    const reading = f.service.context(f.profile).then(context => { observed = true; return context; });
    await new Promise(resolve => setImmediate(resolve)); assert.equal(observed, false);
    release(); await rejected;
    assert.deepEqual(await reading, before);
    f.options.store = store;
  } else if (scenario === 'administrative epoch mismatch') {
    const main = f.presence(); await f.service.present(main);
    await assert.rejects(f.service.relay({ main: { ...main, recoveryEpoch: 2 }, children: [], departed: [main.documentId] }), error => error.reason === 'stale');
    await assert.rejects(f.service.compact({ profile: f.profile, expectedRecoveryEpoch: 2, expectedRequestEpoch: 1, abandonWaits: true }), error => error.reason === 'stale');
    const request = { profile: f.profile, expectedRecoveryEpoch: 1, expectedRequestEpoch: 1, abandonWaits: false };
    await f.service.compact(request);
    await assert.rejects(f.service.compact({ ...request, expectedRecoveryEpoch: 2 }), error => error.reason === 'stale');
    assert.deepEqual(await f.service.context(f.profile), before);
  } else if (scenario === 'signer refusal') {
    const sign = f.options.signer.sign;
    f.options.signer.sign = () => { throw new Error('Signer refused'); };
    await assert.rejects(f.service.select({ identity: f.identity(), expectedSequence: 0, candidate: f.candidate() }), /Signer refused/);
    f.options.signer.sign = sign;
    assert.deepEqual(await f.service.context(f.profile), before);
  } else {
    await f.service.refresh({ identity: f.identity(), expectedSequence: 0 });
    await assert.rejects(f.service.refresh({ identity: f.identity(), expectedSequence: 0 }), error => error.reason === 'limit');
    const reserved = { identity: { ...f.identity(), operationId: 'recovery:1:00000000-0000-0000-0000-000000000001' }, expectedSequence: 0, expectedBuiltinRecoveryGeneration: 1 };
    const selected = await f.service.restoreBuiltin(reserved);
    await f.service.compact({ expectedRecoveryEpoch: 1, profile: f.profile, expectedRequestEpoch: 1, abandonWaits: false });
    await f.restart();
    assert.deepEqual(await f.service.restoreBuiltin(reserved), selected);
  }
});
