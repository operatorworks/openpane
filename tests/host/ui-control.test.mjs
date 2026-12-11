import assert from 'node:assert/strict';
import test from 'node:test';
import { spawn } from 'node:child_process';
import { once } from 'node:events';
import { cp, mkdtemp, mkdir, readdir, rm } from 'node:fs/promises';
import { join } from 'node:path';
import { root } from '../application/browser-support.mjs';
const cli = join(root, 'apps/host/dist/main.js');
async function command(entry, args) {
  const child = spawn(process.execPath, [entry, ...args], { stdio: 'pipe' }); let stdout = '', stderr = '';
  child.stdout.on('data', chunk => { stdout += chunk; }); child.stderr.on('data', chunk => { stderr += chunk; });
  const [code] = await once(child, 'close'); return { code, stdout, stderr };
}
test('bundled UI dispatch touches no data directory when no owner socket exists', async t => {
  const directory = await mkdtemp('/tmp/op-cli-'); t.after(() => rm(directory, { recursive: true, force: true }));
  const missing = join(directory, 'missing');
  const failed = await command(cli, ['ui', '--data-dir', missing, 'context']);
  assert.equal(failed.code, 1); assert.match(failed.stderr, /Host unavailable/);
  assert.deepEqual(await readdir(directory), []);
  const empty = join(directory, 'empty'); await mkdir(empty, { mode: 0o700 });
  assert.equal((await command(cli, ['ui', '--data-dir', empty, 'context'])).code, 1);
  assert.deepEqual(await readdir(empty), []);
});
test('installed CLI and raw socket retire declarative authoring without reading authored files', async t => {
  const { startBrowserHost } = await import('./extensions/fixtures.mjs');
  const { requestUi } = await import('../../apps/host/build/tsc/ui-control.js');
  const directory = await mkdtemp('/tmp/op-ui-retired-');
  const host = await startBrowserHost({ directory, port: 0, assetsDirectory: join(root, 'apps/desktop/web-dist-browser'), agentStartup: { kind: 'recorded' } });
  t.after(async () => { await host.close(); await rm(directory, { recursive: true, force: true }); });
  const installed = join(directory, 'installed');
  await cp(join(root, 'apps/host/dist'), installed, { recursive: true });
  const entry = join(installed, 'main.js');
  const socket = join(directory, 'ui.sock'), before = await requestUi(socket, { op: 'context' });
  const diagnosis = await command(entry, ['ui', '--data-dir', directory, 'experience', 'schema']);
  assert.equal(diagnosis.code, 0);
  assert.equal(JSON.parse(diagnosis.stdout).kind, 'retired');
  assert.deepEqual(JSON.parse(diagnosis.stdout), await requestUi(socket, { op: 'schema' }));
  const refused = await command(entry, ['ui', '--data-dir', directory, 'experience', 'apply', '--directory', 'absent']);
  assert.equal(refused.code, 1);
  assert.match(JSON.parse(refused.stderr).error, /Declarative experiences are retired/);
  for (const op of ['apply', 'refresh', 'prune']) {
    await assert.rejects(requestUi(socket, { op, bundle: {} }), error => error.code === 'invalid-input' && /retired/.test(error.message));
  }
  await assert.rejects(requestUi(socket, { op: 'restore',
    requestId: `${before.requestEpoch}:12345678-1234-1234-1234-123456789abc`,
    expectedRevision: before.revision, expectedRecoveryGeneration: before.recoveryGeneration,
    expectedContext: { hostId: before.hostId, profileId: 'different-profile' },
  }), { code: 'wrong-host' });
  assert.equal((await requestUi(socket, { op: 'display-schema' })).version, '1.0');
  assert.deepEqual(await requestUi(socket, { op: 'context' }), before);
  const archived = await fetch(host.origin + '/ui-assets/' + 'a'.repeat(64) + '/style.css');
  assert.equal(archived.status, 404);
});

test('an unavailable UI socket leaves the conversation host and builtin recovery available', async t => {
  const { writeFile, readFile } = await import('node:fs/promises');
  const { startBrowserHost } = await import('../../apps/host/build/tsc/server.js');
  const directory = await mkdtemp('/tmp/op-ui-optional-'); let host;
  t.after(async () => { await host?.close(); await rm(directory, { recursive: true, force: true }); });
  await writeFile(join(directory, 'ui.sock'), 'preserve this regular file', { mode: 0o600 });
  host = await startBrowserHost({ directory, port: 0, hostArtifactDirectory: join(root, 'apps/host/dist'), hostSdkDirectory: join(root, 'apps/host/dist'), assetsDirectory: join(root, 'apps/desktop/web-dist-browser'), agentStartup: { kind: 'recorded' } });
  const api = async input => {
    const response = await fetch(`${host.origin}/api/v1`, { method: 'POST', headers: { Origin: host.origin, 'Content-Type': 'application/json' }, body: JSON.stringify(input) });
    const result = await response.json(); assert.equal(result.ok, true, JSON.stringify(result)); return result.value;
  };
  const metadata = await api({ op: 'metadata' });
  const scope = { hostId: metadata.hostId, conversationId: 'ui-fallback-conversation' };
  await api({ op: 'create', scope, agentId: metadata.defaultAgentId });
  await api({ op: 'submit', command: { version: 1, scope, clientCommandId: 'ui-fallback-send', body: { kind: 'send', text: 'Conversation service remains usable.' } } });
  assert.equal(await readFile(join(directory, 'ui.sock'), 'utf8'), 'preserve this regular file');
  const response = await fetch(`${host.origin}/api/ui/v1`, { method: 'POST', headers: { Origin: host.origin, 'Content-Type': 'application/json' }, body: JSON.stringify({ op: 'context' }) });
  const result = await response.json(); assert.equal(result.ok, false); assert.match(result.error, /UI control socket unavailable/);
});


test('native relay rejects duplicate conversation or saved-view ownership',async()=>{
  const {parseUiRequest}=await import('../../apps/host/build/tsc/ui-protocol.js');
  const main={role:'main',hostId:'host',profileId:'profile',brokerInstance:'broker',label:'main',documentIncarnation:'main-doc',viewId:'catalog'};
  const children=['a','b'].map(id=>({context:{...main,role:'chat',label:id,documentIncarnation:`doc-${id}`,viewId:`view-${id}`,scope:{hostId:'host',conversationId:id}},visible:true,presenceSequence:1}));
  assert.equal(parseUiRequest({op:'relay',main,children,departed:[]}).children.length,2);
  for(const key of ['scope','viewId']){const duplicate=structuredClone(children);duplicate[1].context[key]=duplicate[0].context[key];assert.throws(()=>parseUiRequest({op:'relay',main,children:duplicate,departed:[]}),/Duplicate relay child/);}
});


test('wait deadline bounds a final stalled status socket and returns its last pending receipt', { timeout: 5000 }, async t => {
  const { createServer } = await import('node:net'), { chmod } = await import('node:fs/promises');
  const directory = await mkdtemp('/tmp/op-wait-budget-'), sockets = new Set(); let polls = 0;
  const server = createServer(socket => { sockets.add(socket); socket.on('close', () => sockets.delete(socket)); socket.on('data', () => { if (++polls === 1) socket.end(JSON.stringify({ ok: true, value: { outcome: 'pending', receipt: { requestId: '1:wait-fixture' } } }) + '\n'); }); });
  await new Promise(resolve => server.listen(join(directory, 'ui.sock'), resolve)); await chmod(join(directory, 'ui.sock'), 0o600);
  t.after(async () => { for (const socket of sockets) socket.destroy(); await new Promise(resolve => server.close(resolve)); await rm(directory, { recursive: true, force: true }); });
  const started = performance.now(), result = await command(cli, ['ui', '--data-dir', directory, 'wait', '--request-id', '1:wait-fixture', '--wait-ms', '1500']);
  assert.equal(result.code, 0, result.stderr); assert.ok(performance.now() - started < 3000); assert.ok(polls >= 2);
  assert.deepEqual(JSON.parse(result.stdout), { outcome: 'pending', receipt: { requestId: '1:wait-fixture' }, waitEnded: true });
});

test('packaged UI argument validation reports invalid-input refusal codes', async () => {
  for (const args of [[], ['--unknown'], ['--data-dir','/unreachable-fixture','display','list','--scope-json','not-json']]) {
    const result = await command(cli, ['ui', ...args]);
    assert.equal(result.code,1);
    assert.equal(JSON.parse(result.stderr).code,'invalid-input');
  }
});

test('zero-duration wait performs one ordinary status read before ending pending', async t => {
  const { startUiControl } = await import('../../apps/host/build/tsc/ui-control.js');
  const directory = await mkdtemp('/tmp/op-zero-wait-');
  const requests = [];
  const server = await startUiControl(join(directory, 'ui.sock'), async request => {
    requests.push(request);
    assert.equal(request.op, 'status');
    await new Promise(resolve => setTimeout(resolve, 40));
    return { outcome: 'pending' };
  });
  t.after(async () => { await server.close(); await rm(directory, { recursive: true, force: true }); });
  const result = await command(cli, ['ui', '--data-dir', directory, 'wait', '--request-id', '1:11111111-1111-4111-8111-111111111111', '--wait-ms', '0']);
  assert.equal(result.code, 0, result.stderr);
  assert.deepEqual(JSON.parse(result.stdout), { outcome: 'pending', waitEnded: true });
  assert.equal(requests.length, 1);
});
