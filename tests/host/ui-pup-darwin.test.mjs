import assert from 'node:assert/strict';
import test from 'node:test';
import { EventEmitter } from 'node:events';
import { PassThrough } from 'node:stream';
import childProcess from 'node:child_process';
import fs from 'node:fs/promises';
import { syncBuiltinESMExports } from 'node:module';
import { drainKilledGroup, runPup } from '../../apps/host/build/tsc/ui-pup-process.js';

function darwin(t) {
  const original = Object.getOwnPropertyDescriptor(process, 'platform');
  Object.defineProperty(process, 'platform', { value: 'darwin', configurable: true });
  t.after(() => { Object.defineProperty(process, 'platform', original); t.mock.restoreAll(); syncBuiltinESMExports(); });
  t.mock.method(fs, 'readdir', () => { throw new Error('Darwin must not scan procfs'); });
  syncBuiltinESMExports();
}
test('simulated Darwin drain requires ESRCH, never assumes departure from missing procfs', async t => {
  darwin(t);
  const calls = [];
  const kill = t.mock.method(process, 'kill', (pid, signal) => { calls.push([pid, signal]); return true; });
  assert.equal(await drainKilledGroup(987654, 25), false);
  assert(calls.every(([pid, signal]) => pid === -987654 && signal === 0));
  kill.mock.mockImplementation(() => { throw Object.assign(new Error('Denied'), { code: 'EPERM' }); });
  assert.equal(await drainKilledGroup(987654, 25), false);
  kill.mock.mockImplementation(() => { throw Object.assign(new Error('Gone'), { code: 'ESRCH' }); });
  assert.equal(await drainKilledGroup(987654, 25), true);
});
test('simulated Darwin drain remains cancellable', async t => {
  darwin(t); t.mock.method(process, 'kill', () => true);
  const abort = new AbortController();
  const drain = drainKilledGroup(987654, 1500, null, abort.signal); abort.abort();
  assert.equal(await drain, false);
});
test('simulated Darwin fallback signals only announced owned group and waits for departure', async t => {
  darwin(t);
  const signals = []; let departed = false;
  t.mock.method(process, 'kill', (pid, signal) => {
    signals.push([pid, signal]);
    if (signal === 'SIGKILL') { departed = true; return true; }
    if (departed) throw Object.assign(new Error('Gone'), { code: 'ESRCH' });
    return true;
  });
  t.mock.method(childProcess, 'spawn', () => {
    const child = Object.assign(new EventEmitter(), { stdin: new PassThrough(), stdout: new PassThrough(), stderr: new PassThrough(), stdio: [null, null, null, new PassThrough()], kill() { throw new Error('Already closed guardian'); } });
    queueMicrotask(() => { child.stdio[3].emit('data', Buffer.from('987654\n')); child.emit('close', null, 'SIGKILL'); });
    return child;
  });
  syncBuiltinESMExports();
  assert.deepEqual(await runPup('fixture', [], { signal: new AbortController().signal }), { kind: 'failed', reason: 'pup-failed' });
  assert.deepEqual(signals, [[-987654, 'SIGKILL'], [-987654, 0]]);
});
