import assert from 'node:assert/strict';
import test from 'node:test';
import { mkdtemp, rm, copyFile } from 'node:fs/promises';
import { join } from 'node:path';
import { tmpdir } from 'node:os';
import { DatabaseSync } from 'node:sqlite';
import { createSqliteShellStore } from '@openpane/shell-server/sqlite';
import { runDisplayStorageConformance } from '@openpane/shell-server/conformance';
import { createTransactionStore } from '../../packages/shell-server/dist/transaction.js';
import { serviceFixture, memoryConnection } from '../support/shell-server.mjs';
import { create, update } from '../a2ui/transport-fixture.mjs';
const profile = { installationId: 'fixture', profileId: 'profile' };
const scope = { hostId: 'fixture', conversationId: 'conversation' };
async function rows(t, tombstone = false) {
  const f = await serviceFixture(); t.after(() => f.close());
  const result = [];
  for (const [expectedRevision, operation] of [create(), ...(tombstone ? [{ version: '1.0', deleteSurface: { surfaceId: 'survey' } }] : [update()])].entries()) {
    await f.service.publishDisplay({ identity: f.identity(), scope, expectedRevision, operations: [operation] });
    result.push(structuredClone([...f.state.values()][0].publications.get(expectedRevision + 1)));
  }
  return result;
}
async function fixture(t, kind) {
  const state = new Map(), directory = await mkdtemp(join(tmpdir(), 'display-integrity-')), path = join(directory, 'ui.sqlite');
  let fault = null, store;
  const open = () => kind === 'sqlite' ? createSqliteShellStore(path, () => {}) : createTransactionStore(memoryConnection(state, { fault(point) { if (point === fault) throw new Error('Injected write'); } }), () => {});
  store = open();
  t.after(async () => { await store.close(); await rm(directory, { force: true, recursive: true }); });
  return {
    profile, admission: { async run(_profile, run) { return run(); } }, get store() { return store; },
    async reopen() { await store.close(); store = open(); return store; },
    async restore() {
      await store.close();
      if (kind === 'sqlite') { const snapshot = join(directory, 'snapshot.sqlite'); await copyFile(path, snapshot); await copyFile(snapshot, path); }
      else { const snapshot = structuredClone(state); state.clear(); for (const [key, value] of snapshot) state.set(key, value); }
      store = open();
    },
    read: run => store.readSnapshot(profile, tx => run(tx.display)), write: run => store.transaction(profile, tx => run(tx.display)),
    async mutate(table, run) {
      if (kind === 'sqlite') {
        const db = new DatabaseSync(path);
        try { const value = JSON.parse(db.prepare(`SELECT value FROM shell_display_${table}`).get().value); run(value); db.prepare(`UPDATE shell_display_${table} SET value=?`).run(JSON.stringify(value)); }
        finally { db.close(); }
      } else {
        const current = [...state.values()][0];
        run(table === 'publications' ? current.publications.get(1) : [...current.surfaces.values()][0]);
      }
    },
    setFault(point) {
      if (kind === 'memory') { fault = point; return; }
      const tables = { publication: 'publications', displayReceipt: 'receipts', displaySurface: 'surfaces', displayHead: 'head' };
      const db = new DatabaseSync(path);
      try { db.exec('DROP TRIGGER IF EXISTS display_fault'); if (point) db.exec(`CREATE TRIGGER display_fault AFTER INSERT ON shell_display_${tables[point]} BEGIN SELECT RAISE(ABORT,'Injected write'); END`); }
      finally { db.close(); }
    },
  };
}
for (const kind of ['sqlite', 'memory']) {
  test(`${kind}: retained display conformance, replay, paging, compaction and restart`, async t => {
    const f = await fixture(t, kind); await runDisplayStorageConformance(f, await rows(t));
  });
  for (const damage of ['timestamp', 'digest', 'scope', 'sequence', 'surface', 'pointer']) test(`${kind}: ${damage} damage refuses delivery and preserves status through restart/restore`, async t => {
    const f = await fixture(t, kind), [first] = await rows(t);
    await f.write(view => view.insertPublication(first, 0));
    await f.mutate(damage === 'pointer' ? 'surfaces' : 'publications', row => {
      if (damage === 'pointer') row.surfaceId = 'changed';
      else if (damage === 'timestamp') row.publication.publishedAtMs++;
      else if (damage === 'digest') row.publication.event.content.a2ui_operations[0].createSurface.dataModel.changed = true;
      else if (damage === 'scope') row.publication.scope.conversationId = 'changed';
      else if (damage === 'sequence') row.publication.sequence++;
      else row.publication.surfaceId = 'changed';
    });
    const { event: _event, ...receipt } = first.publication;
    for (const lifecycle of ['initial', 'restart', 'restore']) {
      if (lifecycle === 'restart') await f.reopen();
      if (lifecycle === 'restore') await f.restore();
      assert.deepEqual(await f.read(view => view.receipt(scope, receipt.publicationId)), { receipt, inputDigest: first.inputDigest });
      for (const read of [view => view.publication(scope, 1), view => view.latest(scope, receipt.surfaceId), view => view.snapshot(scope, 1, 0, 10), view => view.after(scope, 0, 10)]) await assert.rejects(f.read(read));
      await assert.rejects(f.write(view => view.compact()));
    }
  });
  for (const point of ['publication', 'displayReceipt', 'displaySurface', 'displayHead', ...(kind === 'memory' ? ['publicationWritten', 'displayReceiptWritten', 'displaySurfaceWritten', 'displayHeadWritten', 'commit'] : [])]) test(`${kind}: ${point} coupled write rollback leaves no fragments`, async t => {
    const f = await fixture(t, kind), [first] = await rows(t);
    f.setFault(point);
    await assert.rejects(f.write(view => view.insertPublication(first, 0)), /Injected/);
    f.setFault(null); await f.reopen();
    assert.equal(await f.read(view => view.head()), 0);
    assert.equal(await f.read(view => view.receipt(scope, first.publication.publicationId)), null);
    assert.equal(await f.read(view => view.latest(scope, first.publication.surfaceId)), null);
    assert.equal(await f.write(view => view.insertPublication(first, 0)), true);
    assert.deepEqual(await f.read(view => view.publication(scope, 1)), first);
  });
}

for (const kind of ['sqlite', 'memory']) test(`${kind}: rollback after all coupled writes and tombstone restore preserve original receipt`, async t => {
  const f = await fixture(t, kind), [first, second] = await rows(t, true);
  await assert.rejects(f.write(async view => { await view.insertPublication(first, 0); throw new Error('After coupled writes'); }), /After coupled/);
  assert.equal(await f.read(view => view.head()), 0);
  await f.write(view => view.insertPublication(first, 0));
  await f.write(view => view.insertPublication(second, 1));
  await f.write(view => view.compact());
  const { event: _event, ...receipt } = second.publication;
  await f.restore();
  assert.deepEqual(await f.read(view => view.receipt(scope, receipt.publicationId)), { receipt, inputDigest: second.inputDigest });
  assert.equal(await f.read(view => view.head()), second.publication.sequence);
});
