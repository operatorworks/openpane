import assert from 'node:assert/strict';
import test from 'node:test';
import { fixture, command, scope, installed, deferred, completed, empty } from './fixture.mjs';

test('asynchronous UI admission encloses reservation and releases before provider dispatch', async t => {
  const gate = deferred(), entered = deferred();
  let held = false, dispatches = 0;
  const f = fixture(t, { resolve: async () => {
    assert.equal(held, false);
    dispatches++;
    return completed(empty());
  } });
  const host = f.open();
  host.createConversation(scope, installed);
  const value = command('async-ui-admission');
  const port = host.conversation(scope, undefined, { async withAdmission(admit) {
    entered.resolve();
    await gate.promise;
    held = true;
    try { return admit(); } finally { held = false; }
  } });
  const pending = port.submit(value);
  await entered.promise;
  assert.equal(await host.conversation(scope).receipt(value.clientCommandId), null);
  assert.equal(dispatches, 0);
  gate.resolve();
  assert.equal((await pending).receipt.state.kind, 'completed');
  assert.equal(dispatches, 1);
});

test('scope revocation during asynchronous UI admission prevents reservation and dispatch', async t => {
  const gate = deferred(), entered = deferred();
  let allowed = true, dispatches = 0;
  const f = fixture(t, { resolve: async () => { dispatches++; return completed(empty()); } });
  const host = f.open({ authorize: () => allowed });
  host.createConversation(scope, installed);
  const value = command('revoked-ui-admission');
  const pending = host.conversation(scope, undefined, { async withAdmission(admit) {
    entered.resolve(); await gate.promise; return admit();
  } }).submit(value);
  await entered.promise;
  allowed = false;
  gate.resolve();
  await assert.rejects(pending, /Unauthorized/);
  allowed = true;
  assert.equal(await host.conversation(scope).receipt(value.clientCommandId), null);
  assert.equal(dispatches, 0);
});
